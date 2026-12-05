using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Party360.Duplicates;
using ShdOneErp.Application.Modules.Privacy;
using ShdOneErp.Application.Modules.StudentDirectory.Services;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Entities.Privacy;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>Bất biến nhóm gia đình (BR-CRM-031) — thuần logic.</summary>
public static class CrmHouseholdRules
{
    /// <summary>Trả thông báo lỗi đầu tiên hoặc null.</summary>
    public static string? Validate(IReadOnlyCollection<CrmLeadParticipant> active)
    {
        var students = active.Count(p => p.IsStudent);
        if (students != 1)
            return students == 0 ? "Gia đình phải có đúng 1 học sinh." : "Mỗi lead chỉ có 1 học sinh.";
        var primaries = active.Count(p => p.IsPrimaryContact);
        if (primaries != 1)
            return primaries == 0 ? "Chọn 1 người liên hệ chính (có số điện thoại)." : "Chỉ được 1 người liên hệ chính.";
        if (active.Count(p => p.RelationToStudent == CrmLeadParticipant.Relations.Father) > 1)
            return "Gia đình chỉ có 1 người quan hệ Bố.";
        if (active.Count(p => p.RelationToStudent == CrmLeadParticipant.Relations.Mother) > 1)
            return "Gia đình chỉ có 1 người quan hệ Mẹ.";
        return null;
    }

    public static int? AgeOn(DateTime? dateOfBirth, DateTime today)
    {
        if (dateOfBirth is not { } dob) return null;
        var age = today.Year - dob.Year;
        if (dob.Date > today.AddYears(-age)) age--;
        return age;
    }

    /// <summary>Họ tên đủ để tạo Person (họ + tên, ít nhất 2 từ).</summary>
    public static (string LastName, string FirstName)? SplitName(string? fullName)
    {
        if (string.IsNullOrWhiteSpace(fullName)) return null;
        var parts = fullName.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length < 2) return null;
        return (string.Join(' ', parts[..^1]), parts[^1]);
    }

    /// <summary>Loại quan hệ Party (Party_PartyRelationships.RelationshipType) từ quan hệ với học sinh.</summary>
    public static string RelationshipType(CrmLeadParticipant p) => p.RelationToStudent switch
    {
        CrmLeadParticipant.Relations.Father => "Father",
        CrmLeadParticipant.Relations.Mother => "Mother",
        CrmLeadParticipant.Relations.Guardian => "Guardian",
        CrmLeadParticipant.Relations.Sibling => "Sibling",
        _ => p.IsPayer ? "Sponsor" : "Other"
    };

    /// <summary>BR-CRM-032: học sinh, giám hộ, người chi trả bắt buộc hiện thực hóa thành Party khi Won.</summary>
    public static bool IsRealizeRequired(CrmLeadParticipant p) => p.IsStudent || p.IsLegalGuardian || p.IsPayer;
}

/// <summary>
/// FEAT-23 gia đình học sinh + FEAT-22 đồng ý liên lạc phía CRM (Sprint A5).
/// Quyền:
/// - Xem gia đình: theo phạm vi xem lead (SP fn_Crm_VisibleLeads). Sửa: crm.lead.edit theo phạm vi / lead của mình,
///   hoặc sửa được một cơ hội của lead (crm.opportunity.edit theo phạm vi / cơ hội của mình).
/// - Đồng ý: xem crm.consent.view, ghi crm.consent.manage — theo phạm vi lead, hoặc lead của mình + quyền ở bất kỳ phạm vi.
/// - Hiện thực hóa Party: như sửa cơ hội.
/// </summary>
public class CrmHouseholdService : ICrmHouseholdService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IPrivacyConsentLedger _ledger;
    private readonly ICrmHouseholdReadService? _read;
    private readonly IPartyDuplicateService? _partyDuplicates;
    private readonly ICrmDuplicateService? _leadDuplicates;
    private readonly IDocumentStorageService? _documents;

    public const long MaxEvidenceBytes = 10 * 1024 * 1024;
    private static readonly HashSet<string> EvidenceContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "application/pdf", "image/jpeg", "image/png", "image/webp"
    };

    public CrmHouseholdService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IPermissionResolver permissions,
        IPrivacyConsentLedger ledger,
        ICrmHouseholdReadService? read = null,
        IPartyDuplicateService? partyDuplicates = null,
        ICrmDuplicateService? leadDuplicates = null,
        IDocumentStorageService? documents = null)
    {
        _documents = documents;
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _ledger = ledger;
        _read = read;
        _partyDuplicates = partyDuplicates;
        _leadDuplicates = leadDuplicates;
    }

    // =================================================================== GIA ĐÌNH

    public async Task<Result<CrmHouseholdDto>> GetAsync(Guid leadId, CancellationToken ct = default)
    {
        var lead = await LoadLeadAsync(leadId, tracking: false, ct);
        if (lead is null || !await CanViewLeadAsync(lead, ct))
            return Fail<CrmHouseholdDto>("NOT_FOUND", "Không tìm thấy lead hoặc bạn không có quyền xem.");
        return Result<CrmHouseholdDto>.Ok(await BuildHouseholdAsync(lead, ct));
    }

    public async Task<Result<CrmParticipantSaveResultDto>> AddParticipantAsync(Guid leadId, SaveCrmParticipantRequest request, CancellationToken ct = default)
    {
        var lead = await LoadLeadAsync(leadId, tracking: true, ct);
        if (lead is null || !await CanViewLeadAsync(lead, ct))
            return Fail<CrmParticipantSaveResultDto>("NOT_FOUND", "Không tìm thấy lead hoặc bạn không có quyền xem.");
        if (!await CanEditHouseholdAsync(lead, ct))
            return Fail<CrmParticipantSaveResultDto>("FORBIDDEN", "Bạn không có quyền sửa thông tin gia đình của lead này.");
        if (request.RelationToStudent == CrmLeadParticipant.Relations.Self)
            return Fail<CrmParticipantSaveResultDto>("VALIDATION_ERROR", "Học sinh đã có trong gia đình; sửa thông tin học sinh thay vì thêm mới.");

        var active = await ActiveParticipantsAsync(lead.Id, tracking: true, ct);
        var data = ToData(request, isStudent: false);
        if (data.Error is not null)
            return Fail<CrmParticipantSaveResultDto>("VALIDATION_ERROR", data.Error);

        CrmLeadParticipant participant;
        try
        {
            participant = new CrmLeadParticipant(lead.Id, data.Data!, active.Count == 0 ? 0 : active.Max(p => p.DisplayOrder) + 1, _currentUser.UserId);
            if (participant.IsPrimaryContact)
                foreach (var other in active.Where(p => p.IsPrimaryContact))
                    other.SetPrimaryContact(false);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<CrmParticipantSaveResultDto>("VALIDATION_ERROR", ex.Message);
        }

        var error = CrmHouseholdRules.Validate(active.Append(participant).ToList());
        if (error is not null)
            return Fail<CrmParticipantSaveResultDto>("CRM_HOUSEHOLD_INVALID", error);

        _context.CrmLeadParticipants.Add(participant);
        if (participant.IsPrimaryContact)
            SyncLeadFromPrimary(lead, participant);
        lead.MarkUpdated();

        var warnings = await DuplicateWarningsAsync(lead, participant, ct);
        var saved = await SaveAsync(ct);
        if (!saved.Success)
            return Fail<CrmParticipantSaveResultDto>(saved.ErrorCode!, saved.Message!);

        return Result<CrmParticipantSaveResultDto>.Ok(new CrmParticipantSaveResultDto
        {
            Household = await BuildHouseholdAsync(lead, ct),
            ParticipantId = participant.Id,
            DuplicateWarnings = warnings
        }, "Đã thêm người vào gia đình.");
    }

    public async Task<Result<CrmParticipantSaveResultDto>> UpdateParticipantAsync(Guid leadId, Guid participantId, SaveCrmParticipantRequest request,
        CancellationToken ct = default)
    {
        var lead = await LoadLeadAsync(leadId, tracking: true, ct);
        if (lead is null || !await CanViewLeadAsync(lead, ct))
            return Fail<CrmParticipantSaveResultDto>("NOT_FOUND", "Không tìm thấy lead hoặc bạn không có quyền xem.");
        if (!await CanEditHouseholdAsync(lead, ct))
            return Fail<CrmParticipantSaveResultDto>("FORBIDDEN", "Bạn không có quyền sửa thông tin gia đình của lead này.");

        var active = await ActiveParticipantsAsync(lead.Id, tracking: true, ct);
        var participant = active.FirstOrDefault(p => p.Id == participantId);
        if (participant is null)
            return Fail<CrmParticipantSaveResultDto>("NOT_FOUND", "Không tìm thấy người này trong gia đình.");
        if (!CrmProgramService.RowVersionMatches(participant.RowVersion, request.RowVersion))
            return Fail<CrmParticipantSaveResultDto>("CONCURRENCY_CONFLICT", "Thông tin đã bị người khác sửa, vui lòng tải lại.");
        if (participant.PartyId is not null && !IsMasked(request.IdNumber) && !string.Equals(participant.IdNumber ?? "", (request.IdNumber ?? "").Trim(), StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(participant.IdNumber))
            return Fail<CrmParticipantSaveResultDto>("VALIDATION_ERROR", "Người này đã có hồ sơ Party; sửa CCCD trên hồ sơ Party.");

        // Người không có quyền xem PII nhận số / CCCD đã che: giá trị còn che (chứa '*') giữ nguyên dữ liệu đã lưu
        if (IsMasked(request.PhoneNumber)) request.PhoneNumber = participant.PhoneNumber ?? participant.PhoneE164;
        if (IsMasked(request.ZaloPhone)) request.ZaloPhone = participant.ZaloPhoneE164;
        if (IsMasked(request.IdNumber)) request.IdNumber = participant.IdNumber;
        if (IsMasked(request.Email)) request.Email = participant.Email;

        var data = ToData(request, participant.IsStudent);
        if (data.Error is not null)
            return Fail<CrmParticipantSaveResultDto>("VALIDATION_ERROR", data.Error);
        var wasPrimary = participant.IsPrimaryContact;
        try
        {
            participant.Update(data.Data!, _currentUser.UserId);
            if (participant.IsPrimaryContact && !wasPrimary)
                foreach (var other in active.Where(p => p.Id != participant.Id && p.IsPrimaryContact))
                    other.SetPrimaryContact(false);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<CrmParticipantSaveResultDto>("VALIDATION_ERROR", ex.Message);
        }

        var error = CrmHouseholdRules.Validate(active);
        if (error is not null)
            return Fail<CrmParticipantSaveResultDto>("CRM_HOUSEHOLD_INVALID", error);
        if (participant.IsPrimaryContact)
            SyncLeadFromPrimary(lead, participant);
        lead.MarkUpdated();

        var warnings = await DuplicateWarningsAsync(lead, participant, ct);
        var saved = await SaveAsync(ct);
        if (!saved.Success)
            return Fail<CrmParticipantSaveResultDto>(saved.ErrorCode!, saved.Message!);
        return Result<CrmParticipantSaveResultDto>.Ok(new CrmParticipantSaveResultDto
        {
            Household = await BuildHouseholdAsync(lead, ct),
            ParticipantId = participant.Id,
            DuplicateWarnings = warnings
        }, "Đã cập nhật.");
    }

    public async Task<Result<CrmHouseholdDto>> RemoveParticipantAsync(Guid leadId, Guid participantId, string? rowVersion, CancellationToken ct = default)
    {
        var lead = await LoadLeadAsync(leadId, tracking: true, ct);
        if (lead is null || !await CanViewLeadAsync(lead, ct))
            return Fail<CrmHouseholdDto>("NOT_FOUND", "Không tìm thấy lead hoặc bạn không có quyền xem.");
        if (!await CanEditHouseholdAsync(lead, ct))
            return Fail<CrmHouseholdDto>("FORBIDDEN", "Bạn không có quyền sửa thông tin gia đình của lead này.");
        var active = await ActiveParticipantsAsync(lead.Id, tracking: true, ct);
        var participant = active.FirstOrDefault(p => p.Id == participantId);
        if (participant is null)
            return Fail<CrmHouseholdDto>("NOT_FOUND", "Không tìm thấy người này trong gia đình.");
        if (!CrmProgramService.RowVersionMatches(participant.RowVersion, rowVersion))
            return Fail<CrmHouseholdDto>("CONCURRENCY_CONFLICT", "Thông tin đã bị người khác sửa, vui lòng tải lại.");
        if (participant.IsStudent)
            return Fail<CrmHouseholdDto>("CRM_HOUSEHOLD_INVALID", "Không xóa học sinh khỏi gia đình.");
        if (participant.IsPrimaryContact)
            return Fail<CrmHouseholdDto>("CRM_HOUSEHOLD_INVALID", "Chọn người liên hệ chính khác trước khi xóa người này.");

        participant.Remove(_currentUser.UserId);
        lead.MarkUpdated();
        var saved = await SaveAsync(ct);
        return saved.Success ? Result<CrmHouseholdDto>.Ok(await BuildHouseholdAsync(lead, ct), "Đã xóa khỏi gia đình.")
            : Fail<CrmHouseholdDto>(saved.ErrorCode!, saved.Message!);
    }

    // =================================================================== ĐỒNG Ý

    public async Task<Result<CrmLeadConsentsDto>> GetConsentsAsync(Guid leadId, CancellationToken ct = default)
    {
        var lead = await LoadLeadAsync(leadId, tracking: false, ct);
        if (lead is null || !await CanViewLeadAsync(lead, ct))
            return Fail<CrmLeadConsentsDto>("NOT_FOUND", "Không tìm thấy lead hoặc bạn không có quyền xem.");
        if (!await HasLeadPermissionAsync(lead, PrivacyPermissions.CrmConsentView, ct))
            return Fail<CrmLeadConsentsDto>("FORBIDDEN", "Xem đồng ý liên lạc cần quyền crm.consent.view.");
        return Result<CrmLeadConsentsDto>.Ok(await BuildConsentsAsync(lead, ct));
    }

    public async Task<Result<CrmLeadConsentsDto>> RecordConsentsAsync(Guid leadId, RecordCrmConsentRequest request, CancellationToken ct = default)
    {
        var lead = await LoadLeadAsync(leadId, tracking: true, ct);
        if (lead is null || !await CanViewLeadAsync(lead, ct))
            return Fail<CrmLeadConsentsDto>("NOT_FOUND", "Không tìm thấy lead hoặc bạn không có quyền xem.");
        if (!await HasLeadPermissionAsync(lead, PrivacyPermissions.CrmConsentManage, ct))
            return Fail<CrmLeadConsentsDto>("FORBIDDEN", "Ghi nhận đồng ý cần quyền crm.consent.manage.");
        if (request.Events.Count == 0)
            return Fail<CrmLeadConsentsDto>("VALIDATION_ERROR", "Chọn ít nhất một mục đích.");

        var active = await ActiveParticipantsAsync(lead.Id, tracking: false, ct);
        var subject = active.FirstOrDefault(p => p.Id == request.ParticipantId);
        if (subject is null)
            return Fail<CrmLeadConsentsDto>("NOT_FOUND", "Không tìm thấy người này trong gia đình.");

        var built = await BuildSubjectAsync(lead, subject, active, request.ContactPointType, request.Events, ct);
        if (built.Error is not null)
            return Fail<CrmLeadConsentsDto>(built.Error.Value.Code, built.Error.Value.Message);

        var staged = await _ledger.StageEventsAsync(built.Subject!, request.Events, _currentUser.UserId, ct);
        if (!staged.Success)
            return Fail<CrmLeadConsentsDto>(staged.ErrorCode!, staged.Message!);
        await RefreshConsentSummaryAsync(lead, active, ct);

        var saved = await SaveAsync(ct);
        return saved.Success
            ? Result<CrmLeadConsentsDto>.Ok(await BuildConsentsAsync(lead, ct), $"Đã ghi {staged.Data!.Count} sự kiện đồng ý.")
            : Fail<CrmLeadConsentsDto>(saved.ErrorCode!, saved.Message!);
    }

    public async Task<Result<CrmConsentEvidenceDto>> UploadConsentEvidenceAsync(Guid leadId, Stream content, string fileName, string contentType,
        long length, CancellationToken ct = default)
    {
        var lead = await LoadLeadAsync(leadId, tracking: false, ct);
        if (lead is null || !await CanViewLeadAsync(lead, ct))
            return Fail<CrmConsentEvidenceDto>("NOT_FOUND", "Không tìm thấy lead hoặc bạn không có quyền xem.");
        if (!await HasLeadPermissionAsync(lead, PrivacyPermissions.CrmConsentManage, ct))
            return Fail<CrmConsentEvidenceDto>("FORBIDDEN", "Ghi nhận đồng ý cần quyền crm.consent.manage.");
        if (_documents is null || _currentUser.UserId is not { } uid)
            return Fail<CrmConsentEvidenceDto>("NOT_SUPPORTED", "Chưa cấu hình kho tài liệu.");
        if (length <= 0 || length > MaxEvidenceBytes)
            return Fail<CrmConsentEvidenceDto>("INVALID_FILE", "Tệp bằng chứng phải lớn hơn 0 và tối đa 10 MB.");
        if (!EvidenceContentTypes.Contains(contentType))
            return Fail<CrmConsentEvidenceDto>("INVALID_FILE", "Chỉ nhận PDF hoặc ảnh (JPG, PNG, WEBP).");

        var stored = await _documents.StoreDocumentAsync(content, fileName, contentType, DataClassification.Confidential,
            lead.ScopeLegalEntityId, uid, partyId: null, documentType: "ConsentEvidence", ct);
        return Result<CrmConsentEvidenceDto>.Ok(new CrmConsentEvidenceDto
        {
            DocumentId = stored.DocumentId, FileName = fileName, FileSizeBytes = stored.FileSizeBytes
        }, "Đã tải bằng chứng.");
    }

    // =================================================================== HIỆN THỰC HÓA PARTY

    public async Task<Result<CrmRealizePreviewDto>> PreviewRealizeAsync(Guid opportunityId, CancellationToken ct = default)
    {
        var opp = await _context.CrmOpportunities.AsNoTracking().FirstOrDefaultAsync(o => o.Id == opportunityId && !o.IsDeleted, ct);
        if (opp is null || !await CanViewOpportunityAsync(opp, ct))
            return Fail<CrmRealizePreviewDto>("NOT_FOUND", "Không tìm thấy cơ hội hoặc bạn không có quyền xem.");
        return Result<CrmRealizePreviewDto>.Ok(await PlanRealizeAsync(opportunityId, ct));
    }

    public async Task<Result<CrmRealizeResultDto>> RealizeAsync(Guid opportunityId, CrmRealizePartiesRequest request, CancellationToken ct = default)
    {
        var opp = await _context.CrmOpportunities.FirstOrDefaultAsync(o => o.Id == opportunityId && !o.IsDeleted, ct);
        if (opp is null || !await CanViewOpportunityAsync(opp, ct))
            return Fail<CrmRealizeResultDto>("NOT_FOUND", "Không tìm thấy cơ hội hoặc bạn không có quyền xem.");
        if (!await CanEditOpportunityAsync(opp, ct))
            return Fail<CrmRealizeResultDto>("FORBIDDEN", "Bạn không có quyền sửa cơ hội này.");
        if (!CrmProgramService.RowVersionMatches(opp.RowVersion, request.RowVersion))
            return Fail<CrmRealizeResultDto>("CONCURRENCY_CONFLICT", "Cơ hội đã bị thay đổi, vui lòng tải lại.");
        if (opp.StageCategory == "Lost")
            return Fail<CrmRealizeResultDto>("VALIDATION_ERROR", "Cơ hội đã thất bại, không tạo hồ sơ khách hàng.");

        var staged = await StageRealizeAsync(opportunityId, request, ct);
        if (!staged.Success)
            return staged;
        opp.MarkUpdated();
        var saved = await SaveAsync(ct);
        if (!saved.Success)
            return Fail<CrmRealizeResultDto>(saved.ErrorCode!, saved.Message!);
        var data = staged.Data!;
        data.Participants = (await PlanRealizeAsync(opportunityId, ct)).Participants;
        return Result<CrmRealizeResultDto>.Ok(data,
            $"Đã tạo {data.CreatedCount} hồ sơ mới, dùng {data.LinkedExistingCount} hồ sơ có sẵn.");
    }

    public async Task<CrmRealizePreviewDto> PlanRealizeAsync(Guid opportunityId, CancellationToken ct = default)
    {
        var opp = await _context.CrmOpportunities.AsNoTracking().FirstAsync(o => o.Id == opportunityId, ct);
        var lead = await _context.CrmLeads.AsNoTracking().FirstAsync(l => l.Id == opp.LeadId, ct);
        var active = await ActiveParticipantsAsync(lead.Id, tracking: false, ct);
        var partyCodes = await PartyCodesAsync(active, ct);

        var preview = new CrmRealizePreviewDto { OpportunityId = opp.Id, StudentPartyId = opp.StudentPartyId };
        foreach (var p in active.OrderBy(p => p.IsStudent ? 0 : 1).ThenBy(p => p.DisplayOrder))
        {
            var row = new CrmRealizeParticipantDto
            {
                ParticipantId = p.Id,
                FullName = p.FullName,
                RelationToStudent = p.RelationToStudent,
                IsStudent = p.IsStudent,
                IsLegalGuardian = p.IsLegalGuardian,
                IsPayer = p.IsPayer,
                IsRequired = CrmHouseholdRules.IsRealizeRequired(p),
                PartyId = p.PartyId,
                PartyCode = p.PartyId is { } pid ? partyCodes.GetValueOrDefault(pid) : null
            };
            if (p.PartyId is not null)
            {
                row.Status = CrmRealizeStatuses.Linked;
            }
            else if (CrmHouseholdRules.SplitName(p.FullName) is null)
            {
                row.Status = row.IsRequired ? CrmRealizeStatuses.Invalid : CrmRealizeStatuses.Skipped;
                row.Issues.Add(p.IsStudent
                    ? "Nhập đầy đủ họ và tên học sinh (bắt buộc trước khi chốt — BR-CRM-031)."
                    : "Nhập đầy đủ họ và tên để tạo hồ sơ.");
            }
            else
            {
                var candidates = await FindPartyCandidatesAsync(lead.ScopeLegalEntityId, p, ct);
                row.Candidates = candidates.ToList();
                row.Status = candidates.Count == 0 ? CrmRealizeStatuses.WillCreate : CrmRealizeStatuses.NeedsDecision;
            }
            preview.Participants.Add(row);
        }
        if (!active.Any(p => p.IsStudent))
            preview.Participants.Insert(0, new CrmRealizeParticipantDto
            {
                IsStudent = true, IsRequired = true, Status = CrmRealizeStatuses.Invalid,
                Issues = { "Lead chưa có học sinh trong mục Gia đình." }
            });
        return preview;
    }

    public async Task<Result<CrmRealizeResultDto>> StageRealizeAsync(Guid opportunityId, CrmRealizePartiesRequest request, CancellationToken ct = default)
    {
        var opp = await _context.CrmOpportunities.FirstAsync(o => o.Id == opportunityId, ct);
        var lead = await _context.CrmLeads.FirstAsync(l => l.Id == opp.LeadId, ct);
        var active = await ActiveParticipantsAsync(lead.Id, tracking: true, ct);
        var student = active.FirstOrDefault(p => p.IsStudent);
        if (student is null)
            return Fail<CrmRealizeResultDto>("CRM_HOUSEHOLD_INVALID", "Lead chưa có học sinh trong mục Gia đình.");

        var result = new CrmRealizeResultDto();
        var actor = _currentUser.UserId;
        var reason = string.IsNullOrWhiteSpace(request.Reason) ? null : request.Reason.Trim();
        var newParties = new Dictionary<Guid, Party>();
        var usedCodes = new HashSet<string>();

        foreach (var p in active.OrderBy(p => p.IsStudent ? 0 : 1).ThenBy(p => p.DisplayOrder))
        {
            if (p.PartyId is not null) continue;
            var name = CrmHouseholdRules.SplitName(p.FullName);
            if (name is null)
            {
                if (CrmHouseholdRules.IsRealizeRequired(p))
                    return Fail<CrmRealizeResultDto>("CRM_PARTY_DATA_REQUIRED", p.IsStudent
                        ? "Nhập đầy đủ họ và tên học sinh trước khi chốt (BR-CRM-031)."
                        : $"Nhập đầy đủ họ và tên của {RoleLabel(p)} để tạo hồ sơ khách hàng (BR-CRM-032).");
                continue;
            }

            var decision = request.Decisions.FirstOrDefault(d => d.ParticipantId == p.Id);
            var input = ToCheckInput(p);
            if (decision?.Decision == DuplicateDecisionTypes.UseExisting)
            {
                if (decision.PartyId is not { } existingId)
                    return Fail<CrmRealizeResultDto>("VALIDATION_ERROR", $"Chọn hồ sơ có sẵn cho {Label(p)}.");
                var candidates = await FindPartyCandidatesAsync(lead.ScopeLegalEntityId, p, ct);
                if (candidates.All(c => c.PartyId != existingId))
                    return Fail<CrmRealizeResultDto>("VALIDATION_ERROR", $"Hồ sơ đã chọn không nằm trong danh sách trùng của {Label(p)}.");
                p.LinkParty(existingId, actor);
                _context.PartyDuplicateDecisions.Add(new PartyDuplicateDecision(DuplicateContexts.CrmConvert, DuplicateDecisionTypes.UseExisting,
                    existingId, existingId, candidates.First(c => c.PartyId == existingId).Rules.Select(r => r.Code), reason, actor));
                result.LinkedExistingCount++;
                continue;
            }

            // Tạo mới: engine Party kiểm tra lại quy tắc (Chặn cần quyền vượt + lý do; Cảnh báo cần xác nhận "không phải người này")
            IReadOnlyList<PendingDuplicateDecision> pending = Array.Empty<PendingDuplicateDecision>();
            if (_partyDuplicates is not null)
            {
                var candidates = await FindPartyCandidatesAsync(lead.ScopeLegalEntityId, p, ct);
                var ignored = decision?.Decision == "CreateNew" ? candidates.Select(c => c.PartyId).ToList() : new List<Guid>();
                var enforce = await _partyDuplicates.EnforceAsync(DuplicateContexts.CrmConvert, lead.ScopeLegalEntityId, input,
                    new DuplicateResolution { IgnoredPartyIds = ignored, Reason = reason }, Array.Empty<Guid>(), ct);
                if (!enforce.Success)
                    return Fail<CrmRealizeResultDto>(enforce.ErrorCode == "DUPLICATE_REASON_REQUIRED" ? enforce.ErrorCode : "CRM_PARTY_DECISION_REQUIRED",
                        $"{Label(p)}: {enforce.Message}");
                pending = enforce.Data!;
            }

            var code = await NextPartyCodeAsync(p.IsStudent, usedCodes, ct);
            if (code is null)
                return Fail<CrmRealizeResultDto>("CRM_PARTY_CODE_EXHAUSTED", "Không sinh được mã hồ sơ, vui lòng thử lại.");
            Party party;
            try
            {
                party = new Party(PartyType.Person, code);
                party.AttachPerson(new Person(party.Id, name.Value.FirstName, name.Value.LastName, p.DateOfBirth));
                if (p.IsStudent)
                    party.AddRole("Student", lead.ScopeLegalEntityId);
                if (!string.IsNullOrWhiteSpace(p.PhoneE164))
                    party.AddContactMethod(ContactType.Phone, p.PhoneE164, isPrimary: true);
                if (!string.IsNullOrWhiteSpace(p.Email))
                    party.AddContactMethod(ContactType.Email, p.Email, isPrimary: true);
                if (!string.IsNullOrWhiteSpace(p.ZaloPhoneE164))
                    party.AddContactMethod(ContactType.Zalo, p.ZaloPhoneE164);
                if (!string.IsNullOrWhiteSpace(p.IdNumber))
                    party.AddIdentification("CitizenId", p.IdNumber);
            }
            catch (BusinessRuleViolationException ex)
            {
                return Fail<CrmRealizeResultDto>("VALIDATION_ERROR", $"{Label(p)}: {ex.Message}");
            }
            _context.Parties.Add(party);
            newParties[p.Id] = party;
            p.LinkParty(party.Id, actor);
            foreach (var d in pending)
                _context.PartyDuplicateDecisions.Add(new PartyDuplicateDecision(DuplicateContexts.CrmConvert, d.Decision, d.MatchedPartyId, party.Id,
                    d.RuleCodes, reason, actor));
            result.CreatedCount++;
        }

        // Quan hệ học sinh → người thân (Party_PartyRelationships), cờ giám hộ / chi trả
        var studentPartyId = student.PartyId!.Value;
        var studentParty = newParties.GetValueOrDefault(student.Id)
                           ?? await _context.Parties.Include(x => x.Relationships).Include(x => x.Roles).FirstAsync(x => x.Id == studentPartyId, ct);
        if (!newParties.ContainsKey(student.Id))
            studentParty.AddRole("Student", lead.ScopeLegalEntityId);
        foreach (var rel in active.Where(p => !p.IsStudent && p.PartyId is not null && p.PartyId != studentPartyId))
        {
            var type = CrmHouseholdRules.RelationshipType(rel);
            studentParty.AddRelationship(rel.PartyId!.Value, type);
            var link = studentParty.Relationships.First(r => r.ToPartyId == rel.PartyId && r.RelationshipType == type);
            link.SetSupportRoles(rel.IsLegalGuardian, rel.IsPayer);
        }
        if (opp.StudentPartyId != studentPartyId)
            opp.SetStudentParty(studentPartyId, actor);

        // Đồng ý của participant được gắn thêm chủ thể Party (không chép lịch sử)
        // Điểm liên lạc của cả gia đình: đồng ý của học sinh có thể được ghi trên SĐT của người giám hộ
        var householdCps = new List<Guid>();
        foreach (var p in active)
            foreach (var (type, value) in ContactPointsOf(p))
                if (await _ledger.FindContactPointAsync(type, value, ct) is { } cpId && !householdCps.Contains(cpId))
                    householdCps.Add(cpId);
        foreach (var cpId in householdCps)
            foreach (var p in active.Where(p => p.PartyId is not null))
                await _ledger.StageSubjectLinkAsync(cpId, PrvSubjectTypes.CrmLeadParticipant, p.Id, PrvSubjectTypes.Party, p.PartyId!.Value,
                    lead.ScopeLegalEntityId, actor, ct);

        result.StudentPartyId = studentPartyId;
        return Result<CrmRealizeResultDto>.Ok(result);
    }

    // =================================================================== NỘI BỘ (lead / cơ hội / hợp nhất)

    public async Task<Result> StageInitialHouseholdAsync(CrmLead lead, CrmInitialHouseholdInput input, Guid? actorUserId, CancellationToken ct = default)
    {
        var participants = new List<CrmLeadParticipant>();
        try
        {
            var contact = new CrmParticipantData(lead.FullName, lead.PhoneNumber, lead.PhoneE164, lead.Email, null, null, null,
                CrmLeadParticipant.Relations.Self, IsStudent: true, IsPrimaryContact: true, false, false, false);
            switch (lead.SubmitterRelation)
            {
                case "Self":
                    participants.Add(new CrmLeadParticipant(lead.Id, contact with { DateOfBirth = input.StudentDateOfBirth }, 0, actorUserId));
                    break;
                default:
                    var isParent = lead.SubmitterRelation == "Parent";
                    var relation = isParent
                        ? input.SubmitterParentRelation is CrmLeadParticipant.Relations.Father or CrmLeadParticipant.Relations.Mother
                            ? input.SubmitterParentRelation : CrmLeadParticipant.Relations.Guardian
                        : CrmLeadParticipant.Relations.Other;
                    participants.Add(new CrmLeadParticipant(lead.Id, contact with
                    {
                        RelationToStudent = relation, IsStudent = false,
                        // Phụ huynh để lại thông tin: mặc định là người giám hộ hợp pháp và người quyết định (sửa được ở tab Gia đình)
                        IsLegalGuardian = isParent, IsDecisionMaker = isParent
                    }, 0, actorUserId));
                    participants.Add(new CrmLeadParticipant(lead.Id, new CrmParticipantData(input.StudentName, null, null, null, null,
                        input.StudentDateOfBirth, null, CrmLeadParticipant.Relations.Self, IsStudent: true, IsPrimaryContact: false, false, false, false), 1, actorUserId));
                    break;
            }
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail("VALIDATION_ERROR", ex.Message);
        }

        foreach (var p in participants)
            _context.CrmLeadParticipants.Add(p);

        if (input.Consents.Count > 0)
        {
            var primary = participants.First(p => p.IsPrimaryContact);
            var built = await BuildSubjectAsync(lead, primary, participants, null, input.Consents, ct);
            if (built.Error is not null)
                return Result.Fail(built.Error.Value.Code, built.Error.Value.Message);
            var staged = await _ledger.StageEventsAsync(built.Subject!, input.Consents, actorUserId, ct);
            if (!staged.Success)
                return Result.Fail(staged.ErrorCode!, staged.Message!);
            await RefreshConsentSummaryAsync(lead, participants, ct);
        }
        return Result.Ok();
    }

    public async Task SyncPrimaryContactAsync(CrmLead lead, CancellationToken ct = default)
    {
        var primary = (await ActiveParticipantsAsync(lead.Id, tracking: true, ct)).FirstOrDefault(p => p.IsPrimaryContact);
        primary?.SyncContact(lead.FullName, lead.Email, lead.PhoneNumber, lead.PhoneE164);
    }

    public async Task<CrmHouseholdGateFacts> GetGateFactsAsync(Guid leadId, string? brandCode, CancellationToken ct = default)
    {
        var active = await ActiveParticipantsAsync(leadId, tracking: false, ct);
        var cpIds = new List<Guid>();
        foreach (var p in active)
            foreach (var (type, value) in ContactPointsOf(p))
                if (await _ledger.FindContactPointAsync(type, value, ct) is { } id)
                    cpIds.Add(id);
        var states = await _ledger.GetStatesAsync(cpIds.Distinct().ToList(), ct);
        var granted = states.Select(s => s.PurposeCode).Distinct()
            .Where(code => cpIds.Distinct().Any(cp => PrvConsentEvaluator.Resolve(states.Where(s => s.ContactPointId == cp), code, null, brandCode)?.Status
                                                      == PrvConsentStatuses.Granted))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        return new CrmHouseholdGateFacts(active, granted, active.FirstOrDefault(p => p.IsStudent)?.DateOfBirth);
    }

    public async Task<Result> StageConsentsForPrimaryAsync(CrmLead lead, IReadOnlyList<ConsentEventInput> consents, Guid? actorUserId, CancellationToken ct = default)
    {
        if (consents.Count == 0) return Result.Ok();
        var household = await ActiveParticipantsAsync(lead.Id, tracking: false, ct);
        var primary = household.FirstOrDefault(p => p.IsPrimaryContact);
        if (primary is null) return Result.Ok(); // lead cũ chưa có gia đình: bỏ qua (migration 0089 đã tạo cho lead hiện có)
        var built = await BuildSubjectAsync(lead, primary, household, null, consents, ct);
        if (built.Error is not null)
            return Result.Fail(built.Error.Value.Code, built.Error.Value.Message);
        var staged = await _ledger.StageEventsAsync(built.Subject!, consents, actorUserId, ct);
        if (!staged.Success)
            return Result.Fail(staged.ErrorCode!, staged.Message!);
        await RefreshConsentSummaryAsync(lead, household, ct);
        return Result.Ok();
    }

    // =================================================================== helpers

    private async Task<CrmHouseholdDto> BuildHouseholdAsync(CrmLead lead, CancellationToken ct)
    {
        var threshold = await _ledger.GetMinorAgeThresholdAsync(lead.ScopeLegalEntityId, ct);
        IReadOnlyList<CrmParticipantDto> rows;
        if (_read is not null)
        {
            rows = await _read.GetParticipantsAsync(lead.Id, ct);
        }
        else
        {
            var active = await ActiveParticipantsAsync(lead.Id, tracking: false, ct);
            var codes = await PartyCodesAsync(active, ct);
            rows = active.OrderBy(p => p.IsStudent ? 0 : 1).ThenBy(p => p.DisplayOrder).Select(p => new CrmParticipantDto
            {
                Id = p.Id, LeadId = p.LeadId, FullName = p.FullName, PhoneNumber = p.PhoneNumber, PhoneE164 = p.PhoneE164, Email = p.Email,
                ZaloPhoneE164 = p.ZaloPhoneE164, DateOfBirth = p.DateOfBirth, IdNumber = p.IdNumber, RelationToStudent = p.RelationToStudent,
                IsStudent = p.IsStudent, IsPrimaryContact = p.IsPrimaryContact, IsDecisionMaker = p.IsDecisionMaker, IsPayer = p.IsPayer,
                IsLegalGuardian = p.IsLegalGuardian, PartyId = p.PartyId, PartyCode = p.PartyId is { } pid ? codes.GetValueOrDefault(pid) : null,
                DisplayOrder = p.DisplayOrder, RowVersion = CrmProgramService.ToBase64(p.RowVersion)
            }).ToList();
        }

        var canPii = await CanSeePiiAsync(lead, ct);
        var today = DateTime.UtcNow.AddHours(7).Date;
        foreach (var r in rows)
        {
            r.Age = CrmHouseholdRules.AgeOn(r.DateOfBirth, today);
            r.IsMinor = r.IsStudent && r.Age is { } age && age < threshold;
            if (!canPii)
            {
                r.PhoneNumber = PhoneNormalizer.Mask(r.PhoneNumber);
                r.PhoneE164 = PhoneNormalizer.Mask(r.PhoneE164);
                r.ZaloPhoneE164 = PhoneNormalizer.Mask(r.ZaloPhoneE164);
                r.IdNumber = PartyDuplicateService.MaskIdNumber(r.IdNumber);
                r.IsPhoneMasked = true;
            }
        }

        var dto = new CrmHouseholdDto
        {
            LeadId = lead.Id,
            SubmitterRelation = lead.SubmitterRelation,
            MinorAgeThreshold = threshold,
            Participants = rows.ToList(),
            CanEdit = await CanEditHouseholdAsync(lead, ct)
        };
        var student = rows.FirstOrDefault(r => r.IsStudent);
        if (student is null)
            dto.Warnings.Add("Chưa có học sinh trong gia đình.");
        else if (CrmHouseholdRules.SplitName(student.FullName) is null)
            dto.Warnings.Add("Chưa có họ tên đầy đủ của học sinh — bắt buộc trước khi chốt hợp đồng.");
        if (student is { IsMinor: true } && !rows.Any(r => r.IsLegalGuardian))
            dto.Warnings.Add($"Học sinh dưới {threshold} tuổi — cần thông tin người giám hộ hợp pháp để ghi nhận đồng ý.");
        return dto;
    }

    private async Task<CrmLeadConsentsDto> BuildConsentsAsync(CrmLead lead, CancellationToken ct)
    {
        var purposes = await _context.PrvConsentPurposes.AsNoTracking().Where(p => p.IsActive).OrderBy(p => p.DisplayOrder).ThenBy(p => p.Code)
            .ToListAsync(ct);
        var canPii = await CanSeePiiAsync(lead, ct);

        // Read-side: SP sp_Crm_Lead_GetConsents (điểm liên lạc + trạng thái + lịch sử); test InMemory dùng EF
        CrmLeadConsentReadModel model = _read is not null ? await _read.GetLeadConsentsAsync(lead.Id, ct) : await BuildConsentModelEfAsync(lead.Id, ct);

        var contacts = new List<CrmConsentContactDto>();
        foreach (var row in model.Contacts.OrderBy(r => r.IsPrimaryContact ? 0 : 1).ThenBy(r => r.DisplayOrder))
        {
            var existing = contacts.FirstOrDefault(c => c.ContactPointType == row.ContactPointType && c.ContactValue == row.ContactValue);
            if (existing is null)
            {
                existing = new CrmConsentContactDto { ContactPointType = row.ContactPointType, ContactValue = row.ContactValue, ContactPointId = row.ContactPointId };
                contacts.Add(existing);
            }
            if (!existing.ParticipantIds.Contains(row.ParticipantId))
            {
                existing.ParticipantIds.Add(row.ParticipantId);
                var label = !string.IsNullOrWhiteSpace(row.ParticipantName) ? row.ParticipantName : row.IsStudent ? "Học sinh" : row.RelationToStudent;
                existing.ParticipantNames = string.Join(", ", new[] { existing.ParticipantNames, label }.Where(x => !string.IsNullOrEmpty(x)));
            }
        }

        foreach (var c in contacts)
        {
            var mine = model.States.Where(s => s.ContactPointId == c.ContactPointId)
                .Select(s => new { s.PurposeCode, s.Channel, s.BrandCode, s.Status, s.LastEventId, s.LastEventAtUtc }).ToList();
            foreach (var purpose in purposes)
            {
                var brand = purpose.RequiresBrand ? lead.BrandCode : null;
                var channels = new string?[] { null }.Concat(mine.Where(s => s.PurposeCode == purpose.Code && s.Channel != null).Select(s => s.Channel).Distinct());
                foreach (var channel in channels)
                {
                    var hit = mine.Where(s => s.PurposeCode == purpose.Code
                                              && (s.Channel is null || channel is null || s.Channel == channel)
                                              && (s.BrandCode is null || brand is null || s.BrandCode == brand))
                        .OrderByDescending(s => s.LastEventAtUtc).FirstOrDefault();
                    c.Cells.Add(new CrmConsentCellDto
                    {
                        PurposeCode = purpose.Code,
                        Channel = channel,
                        Status = hit?.Status ?? PrvConsentStatuses.Unknown,
                        LastEventId = hit?.LastEventId,
                        DecidedAtUtc = hit?.LastEventAtUtc
                    });
                }
            }
            if (!canPii)
            {
                c.ContactValue = MaskContact(c.ContactPointType, c.ContactValue);
                c.IsMasked = true;
            }
        }

        var events = model.Events.ToList();
        if (!canPii)
            foreach (var e in events)
                e.ContactValue = MaskContact(e.ContactPointType, e.ContactValue);

        return new CrmLeadConsentsDto
        {
            LeadId = lead.Id,
            ConsentSummary = lead.ConsentSummary,
            BrandCode = lead.BrandCode,
            Purposes = purposes.Select(PrivacyAdminService.Map).ToList(),
            Contacts = contacts,
            Events = events,
            CanManage = await HasLeadPermissionAsync(lead, PrivacyPermissions.CrmConsentManage, ct)
        };
    }

    private static bool IsMasked(string? value) => !string.IsNullOrEmpty(value) && value.Contains('*');

    private static string MaskContact(string type, string value) =>
        type == PrvChannels.Email ? PartyDuplicateService.MaskEmail(value) ?? "" : PhoneNormalizer.Mask(value);

    /// <summary>Bản EF của sp_Crm_Lead_GetConsents (dùng khi không có read service — kiểm thử).</summary>
    private async Task<CrmLeadConsentReadModel> BuildConsentModelEfAsync(Guid leadId, CancellationToken ct)
    {
        var active = await ActiveParticipantsAsync(leadId, tracking: false, ct);
        var rows = new List<CrmConsentContactRow>();
        foreach (var p in active)
            foreach (var (type, value) in ContactPointsOf(p))
                rows.Add(new CrmConsentContactRow
                {
                    ParticipantId = p.Id, ParticipantName = p.FullName, IsStudent = p.IsStudent, IsPrimaryContact = p.IsPrimaryContact,
                    RelationToStudent = p.RelationToStudent, DisplayOrder = p.DisplayOrder, ContactPointType = type, ContactValue = value,
                    ContactPointId = await _ledger.FindContactPointAsync(type, value, ct)
                });
        var cpIds = rows.Where(r => r.ContactPointId.HasValue).Select(r => r.ContactPointId!.Value).Distinct().ToList();
        var states = (await _ledger.GetStatesAsync(cpIds, ct)).Select(s => new ConsentStateDto
        {
            ContactPointId = s.ContactPointId, PurposeCode = s.PurposeCode, Channel = s.Channel, BrandCode = s.BrandCode, Status = s.Status,
            LastEventId = s.LastEventId, LastEventAtUtc = s.LastEventAtUtc
        }).ToList();
        var events = await _context.PrvConsentEvents.AsNoTracking().Where(e => cpIds.Contains(e.ContactPointId))
            .OrderByDescending(e => e.OccurredAtUtc).Take(200)
            .Select(e => new ConsentEventDto
            {
                Id = e.Id, ContactPointId = e.ContactPointId, SubjectType = e.SubjectType, SubjectId = e.SubjectId, PurposeCode = e.PurposeCode,
                Channel = e.Channel, BrandCode = e.BrandCode, Action = e.Action, CaptureMethod = e.CaptureMethod, EvidenceStrength = e.EvidenceStrength,
                PrivacyNoticeId = e.PrivacyNoticeId, EvidenceJson = e.EvidenceJson, EvidenceDocumentId = e.EvidenceDocumentId,
                GuardianParticipantId = e.GuardianParticipantId, CapturedByUserId = e.CapturedByUserId, OccurredAtUtc = e.OccurredAtUtc
            }).ToListAsync(ct);
        return new CrmLeadConsentReadModel(rows, states, events);
    }

    /// <summary>Chủ thể + điểm liên lạc cho lần ghi: SĐT/email của chủ thể; học sinh không có thì dùng của người giám hộ / liên hệ chính.</summary>
    private async Task<(ConsentSubject? Subject, (string Code, string Message)? Error)> BuildSubjectAsync(CrmLead lead, CrmLeadParticipant subject,
        IReadOnlyCollection<CrmLeadParticipant> household, string? contactPointType, IReadOnlyList<ConsentEventInput> events, CancellationToken ct)
    {
        var wantsEmail = contactPointType == PrvChannels.Email || (contactPointType is null && events.All(e => e.Channel == PrvChannels.Email));
        string? Pick(CrmLeadParticipant p) => wantsEmail ? p.Email : p.PhoneE164;

        var value = Pick(subject);
        if (string.IsNullOrWhiteSpace(value))
        {
            var guardianId = events.Select(e => e.GuardianParticipantId).FirstOrDefault(g => g.HasValue);
            var fallback = household.FirstOrDefault(p => p.Id == guardianId) ?? household.FirstOrDefault(p => p.IsPrimaryContact);
            value = fallback is null ? null : Pick(fallback);
        }
        if (string.IsNullOrWhiteSpace(value))
            return (null, ("VALIDATION_ERROR", wantsEmail
                ? "Người này (và người giám hộ / liên hệ chính) chưa có email để ghi đồng ý."
                : "Người này (và người giám hộ / liên hệ chính) chưa có số điện thoại để ghi đồng ý."));

        var threshold = await _ledger.GetMinorAgeThresholdAsync(lead.ScopeLegalEntityId, ct);
        var age = CrmHouseholdRules.AgeOn(subject.DateOfBirth, DateTime.UtcNow.AddHours(7).Date);
        var isMinor = subject.IsStudent && age is { } a && a < threshold;
        var guardians = household.Where(p => p.IsLegalGuardian && p.Id != subject.Id).Select(p => p.Id).ToHashSet();
        return (new ConsentSubject(PrvSubjectTypes.CrmLeadParticipant, subject.Id, lead.ScopeLegalEntityId,
            wantsEmail ? PrvChannels.Email : PrvChannels.Phone, value, isMinor, guardians, lead.BrandCode), null);
    }

    private async Task RefreshConsentSummaryAsync(CrmLead lead, IReadOnlyCollection<CrmLeadParticipant> household, CancellationToken ct)
    {
        var cpIds = new List<Guid>();
        foreach (var p in household)
            foreach (var (type, value) in ContactPointsOf(p))
                if (await _ledger.FindContactPointAsync(type, value, ct) is { } id)
                    cpIds.Add(id);
        var states = await _ledger.GetStatesAsync(cpIds.Distinct().ToList(), ct);
        var purposes = await _context.PrvConsentPurposes.AsNoTracking().Where(p => p.IsActive).Select(p => p.Code).ToListAsync(ct);
        lead.SetConsentSummary(PrvConsentEvaluator.Summarize(states, purposes));
    }

    private static IEnumerable<(string Type, string Value)> ContactPointsOf(CrmLeadParticipant p)
    {
        if (!string.IsNullOrWhiteSpace(p.PhoneE164)) yield return (PrvChannels.Phone, p.PhoneE164);
        if (!string.IsNullOrWhiteSpace(p.Email)) yield return (PrvChannels.Email, p.Email);
    }

    private static (CrmParticipantData? Data, string? Error) ToData(SaveCrmParticipantRequest r, bool isStudent)
    {
        string? phone = null;
        if (!string.IsNullOrWhiteSpace(r.PhoneNumber))
        {
            phone = PhoneNormalizer.ToE164(r.PhoneNumber);
            if (phone is null) return (null, "Số điện thoại không hợp lệ (ví dụ 0912345678 hoặc +82101234567).");
        }
        string? zalo = null;
        if (!string.IsNullOrWhiteSpace(r.ZaloPhone))
        {
            zalo = PhoneNormalizer.ToE164(r.ZaloPhone);
            if (zalo is null) return (null, "Số Zalo không hợp lệ.");
        }
        if (!string.IsNullOrWhiteSpace(r.Email) && !r.Email.Contains('@'))
            return (null, "Email không hợp lệ.");
        var relation = isStudent ? CrmLeadParticipant.Relations.Self : (r.RelationToStudent ?? "Other").Trim();
        return (new CrmParticipantData(r.FullName, r.PhoneNumber, phone, r.Email, zalo, r.DateOfBirth, r.IdNumber, relation, isStudent,
            r.IsPrimaryContact, r.IsDecisionMaker, r.IsPayer, r.IsLegalGuardian), null);
    }

    private static void SyncLeadFromPrimary(CrmLead lead, CrmLeadParticipant primary)
    {
        if (!string.IsNullOrWhiteSpace(primary.FullName))
            lead.UpdateProfile(primary.FullName!, primary.Email ?? lead.Email, lead.SubmitterRelation, lead.ProgramId, lead.TargetProgram,
                lead.PriorityTier, lead.ScopeBranchId, lead.BrandCode, lead.UpdatedByUserId);
        if (!string.IsNullOrWhiteSpace(primary.PhoneE164) && primary.PhoneE164 != lead.PhoneE164)
            lead.ChangePhone(primary.PhoneNumber ?? primary.PhoneE164!, primary.PhoneE164!, lead.UpdatedByUserId);
    }

    private async Task<List<string>> DuplicateWarningsAsync(CrmLead lead, CrmLeadParticipant p, CancellationToken ct)
    {
        var warnings = new List<string>();
        if (_leadDuplicates is not null && (!string.IsNullOrWhiteSpace(p.PhoneE164) || !string.IsNullOrWhiteSpace(p.Email)))
        {
            var outcome = await _leadDuplicates.EvaluateAsync(DuplicateContexts.CrmParticipant, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId,
                p.PhoneE164, p.Email, lead.Id, ct);
            foreach (var m in outcome.Matches.Take(3))
                warnings.Add(m.Group == DuplicatePersonGroups.CrmLead
                    ? $"SĐT / email của {Label(p)} trùng lead {m.Candidate.LeadCode}."
                    : $"SĐT / email của {Label(p)} đã có ở một lead khối khác.");
        }
        if (_partyDuplicates is not null && CrmHouseholdRules.SplitName(p.FullName) is not null)
        {
            var check = await _partyDuplicates.CheckAsync(new DuplicateCheckRequest
            {
                Context = DuplicateContexts.CrmParticipant, LegalEntityId = lead.ScopeLegalEntityId,
                FullName = p.FullName, DateOfBirth = p.DateOfBirth, Phone = p.PhoneE164, Email = p.Email, IdNumber = p.IdNumber
            }, ct);
            if (check.Success)
                foreach (var m in check.Data!.Matches.Take(3))
                    warnings.Add($"{Label(p)} có thể đã có hồ sơ: {m.FullName} ({string.Join(", ", m.MatchedFields)}).");
        }
        return warnings;
    }

    private async Task<IReadOnlyList<DuplicateMatchDto>> FindPartyCandidatesAsync(Guid legalEntityId, CrmLeadParticipant p, CancellationToken ct)
    {
        if (_partyDuplicates is null) return Array.Empty<DuplicateMatchDto>();
        var input = ToCheckInput(p);
        var check = await _partyDuplicates.CheckAsync(new DuplicateCheckRequest
        {
            Context = DuplicateContexts.CrmConvert, LegalEntityId = legalEntityId,
            IdNumber = input.IdNumber, FullName = input.FullName, DateOfBirth = input.DateOfBirth, Phone = input.Phone, Email = input.Email
        }, ct);
        return check.Success ? check.Data!.Matches : Array.Empty<DuplicateMatchDto>();
    }

    private static DuplicateCheckInput ToCheckInput(CrmLeadParticipant p) => new()
    {
        IdNumber = p.IdNumber, FullName = p.FullName, DateOfBirth = p.DateOfBirth, Phone = p.PhoneE164, Email = p.Email
    };

    /// <summary>Mã Party: học sinh STU-yyyyMMdd-NNNN (cùng định dạng Hồ sơ học viên), người thân REL-yyyyMMdd-NNNN.</summary>
    private async Task<string?> NextPartyCodeAsync(bool isStudent, HashSet<string> used, CancellationToken ct)
    {
        var prefix = isStudent
            ? StudentDirectoryWriteService.BuildStudentCodePrefix(DateTime.UtcNow)
            : $"REL-{DateTime.UtcNow.AddHours(7):yyyyMMdd}-";
        var taken = await _context.Parties.AsNoTracking().Where(p => p.Code.StartsWith(prefix)).Select(p => p.Code).ToListAsync(ct);
        for (var seq = 1; seq <= 9999; seq++)
        {
            var candidate = $"{prefix}{seq:0000}";
            if (!taken.Contains(candidate) && used.Add(candidate))
                return candidate;
        }
        return null;
    }

    private async Task<Dictionary<Guid, string>> PartyCodesAsync(IEnumerable<CrmLeadParticipant> participants, CancellationToken ct)
    {
        var ids = participants.Where(p => p.PartyId.HasValue).Select(p => p.PartyId!.Value).Distinct().ToList();
        return ids.Count == 0 ? new Dictionary<Guid, string>()
            : await _context.Parties.AsNoTracking().Where(p => ids.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Code, ct);
    }

    private static string Label(CrmLeadParticipant p) =>
        !string.IsNullOrWhiteSpace(p.FullName) ? p.FullName! : RoleLabel(p);

    private static string RoleLabel(CrmLeadParticipant p) => p.IsStudent ? "học sinh" : p.RelationToStudent switch
    {
        CrmLeadParticipant.Relations.Father => "bố",
        CrmLeadParticipant.Relations.Mother => "mẹ",
        CrmLeadParticipant.Relations.Guardian => "người giám hộ",
        _ => p.IsPayer ? "người chi trả" : "người thân"
    };

    private Task<CrmLead?> LoadLeadAsync(Guid leadId, bool tracking, CancellationToken ct)
    {
        var q = tracking ? _context.CrmLeads : _context.CrmLeads.AsNoTracking();
        return q.FirstOrDefaultAsync(l => l.Id == leadId && !l.IsDeleted && l.MergedIntoLeadId == null, ct);
    }

    private async Task<List<CrmLeadParticipant>> ActiveParticipantsAsync(Guid leadId, bool tracking, CancellationToken ct)
    {
        var q = tracking ? _context.CrmLeadParticipants : _context.CrmLeadParticipants.AsNoTracking();
        var stored = await q.Where(p => p.LeadId == leadId && !p.IsDeleted).ToListAsync(ct);
        // participant vừa thêm trong cùng lần lưu (tạo lead)
        var pending = _context.CrmLeadParticipants.Local.Where(p => p.LeadId == leadId && !p.IsDeleted && stored.All(s => s.Id != p.Id));
        return stored.Concat(pending).ToList();
    }

    // ------------------------------------------------------------------ quyền

    private async Task<bool> HasScopedAsync(string permission, Guid le, Guid bu, Guid? br, CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasPermissionAsync(uid, permission, le, bu, br, ct));

    private async Task<bool> HasAnyAsync(string permission, CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasAnyScopePermissionAsync(uid, permission, ct));

    private async Task<bool> IsOwnLeadAsync(CrmLead lead, CancellationToken ct) =>
        _currentUser.UserId is { } uid && lead.AssignedToUserId == uid && await HasAnyAsync(CrmPermissions.LeadOwn, ct);

    private async Task<bool> CanViewLeadAsync(CrmLead lead, CancellationToken ct) =>
        await HasScopedAsync(CrmPermissions.LeadView, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct)
        || await IsOwnLeadAsync(lead, ct)
        || await _context.CrmOpportunities.AsNoTracking().Where(o => o.LeadId == lead.Id && !o.IsDeleted).AnyAsync(ct)
           && await AnyOpportunityAsync(lead.Id, CanViewOpportunityAsync, ct);

    private async Task<bool> CanEditHouseholdAsync(CrmLead lead, CancellationToken ct) =>
        await HasScopedAsync(CrmPermissions.LeadEdit, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct)
        || await IsOwnLeadAsync(lead, ct)
        || await AnyOpportunityAsync(lead.Id, CanEditOpportunityAsync, ct);

    private async Task<bool> HasLeadPermissionAsync(CrmLead lead, string permission, CancellationToken ct) =>
        await HasScopedAsync(permission, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct)
        || (_currentUser.UserId is { } uid && lead.AssignedToUserId == uid && await HasAnyAsync(permission, ct));

    private async Task<bool> CanSeePiiAsync(CrmLead lead, CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && (lead.AssignedToUserId == uid
            || await _permissions.HasPermissionAsync(uid, CrmPermissions.PiiView, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct)));

    private async Task<bool> AnyOpportunityAsync(Guid leadId, Func<CrmOpportunity, CancellationToken, Task<bool>> check, CancellationToken ct)
    {
        var opps = await _context.CrmOpportunities.AsNoTracking().Where(o => o.LeadId == leadId && !o.IsDeleted).ToListAsync(ct);
        foreach (var o in opps)
            if (await check(o, ct))
                return true;
        return false;
    }

    private async Task<bool> IsOwnOpportunityAsync(CrmOpportunity o, CancellationToken ct) =>
        _currentUser.UserId is { } uid && o.AssignedToUserId == uid && await HasAnyAsync(CrmPermissions.LeadOwn, ct);

    private async Task<bool> CanViewOpportunityAsync(CrmOpportunity o, CancellationToken ct) =>
        await HasScopedAsync(CrmOpportunityPermissions.View, o.OwningLegalEntityId, o.OwningBusinessUnitId, o.OwningBranchId, ct)
        || await IsOwnOpportunityAsync(o, ct);

    private async Task<bool> CanEditOpportunityAsync(CrmOpportunity o, CancellationToken ct) =>
        await HasScopedAsync(CrmOpportunityPermissions.Edit, o.OwningLegalEntityId, o.OwningBusinessUnitId, o.OwningBranchId, ct)
        || await IsOwnOpportunityAsync(o, ct);

    private async Task<Result> SaveAsync(CancellationToken ct)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
            return Result.Ok();
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đã bị người khác thay đổi, vui lòng tải lại.");
        }
    }

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);
}

/// <summary>Hợp nhất lead (FEAT-34 + FEAT-23): chuyển / gộp participant của lead bị hợp nhất sang lead giữ lại (không lưu).</summary>
public static class CrmHouseholdMerge
{
    public static async Task<(int Participants, int ConsentEvents)> StageAsync(IShdOneErpDbContext context, Guid survivorLeadId, Guid mergedLeadId, Guid? actorUserId, CancellationToken ct = default)
    {
        var survivor = await context.CrmLeadParticipants.Where(p => p.LeadId == survivorLeadId && !p.IsDeleted).ToListAsync(ct);
        var merged = await context.CrmLeadParticipants.Where(p => p.LeadId == mergedLeadId && !p.IsDeleted).ToListAsync(ct);
        var order = survivor.Count == 0 ? 0 : survivor.Max(p => p.DisplayOrder) + 1;
        var touched = new List<Guid>();
        foreach (var m in merged)
        {
            // Gộp vào người đã có: cùng vai trò học sinh, cùng SĐT, hoặc trùng quan hệ Bố / Mẹ
            var target = m.IsStudent ? survivor.FirstOrDefault(s => s.IsStudent)
                : survivor.FirstOrDefault(s => !string.IsNullOrEmpty(m.PhoneE164) && s.PhoneE164 == m.PhoneE164)
                  ?? survivor.FirstOrDefault(s => m.RelationToStudent is CrmLeadParticipant.Relations.Father or CrmLeadParticipant.Relations.Mother
                                                  && s.RelationToStudent == m.RelationToStudent);
            if (target is not null)
            {
                FillMissing(target, m);
                m.Remove(actorUserId, target.Id);
            }
            else
            {
                if (m.IsPrimaryContact) m.SetPrimaryContact(false);
                m.MoveToLead(survivorLeadId, order++);
                survivor.Add(m);
            }
            touched.Add(m.Id);
        }
        var consentEvents = touched.Count == 0 ? 0 : await context.PrvConsentEvents.AsNoTracking()
            .CountAsync(e => e.SubjectType == PrvSubjectTypes.CrmLeadParticipant && touched.Contains(e.SubjectId), ct);
        return (touched.Count, consentEvents);
    }


    private static void FillMissing(CrmLeadParticipant target, CrmLeadParticipant from)
    {
        if (!string.IsNullOrWhiteSpace(target.FullName) && target.DateOfBirth.HasValue && !string.IsNullOrWhiteSpace(target.IdNumber)
            && !string.IsNullOrWhiteSpace(target.Email)) return;
        target.Update(new CrmParticipantData(
            target.FullName ?? from.FullName,
            target.PhoneNumber ?? from.PhoneNumber,
            target.PhoneE164 ?? from.PhoneE164,
            target.Email ?? from.Email,
            target.ZaloPhoneE164 ?? from.ZaloPhoneE164,
            target.DateOfBirth ?? from.DateOfBirth,
            target.IdNumber ?? from.IdNumber,
            target.RelationToStudent, target.IsStudent, target.IsPrimaryContact,
            target.IsDecisionMaker || from.IsDecisionMaker, target.IsPayer || from.IsPayer, target.IsLegalGuardian || from.IsLegalGuardian), null);
    }
}
