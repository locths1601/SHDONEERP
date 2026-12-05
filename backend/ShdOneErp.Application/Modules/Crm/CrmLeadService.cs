using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>Sinh mã lead LD-YYYYMM-NNNNN (SEQUENCE seq_Crm_LeadCode).</summary>
public interface ICrmLeadCodeGenerator
{
    Task<string> NextAsync(CancellationToken ct = default);
}

/// <summary>
/// Lõi lead v1 cho Phase A — A1 (CRM-FEAT-02 rút gọn, FEAT-05 gán tay, FEAT-06 nhật ký tư vấn).
/// Vòng đời lead chạy trên workflow hệ thống CRM_LEAD_LIFECYCLE; Crm_Leads.Status là bản chiếu, cập nhật cùng transaction.
/// Phân quyền:
/// - Xem/sửa/ghi nhật ký: quyền theo phạm vi (crm.lead.view / crm.lead.edit / crm.consultation.create) HOẶC
///   lead đang giao cho mình + crm.lead.own.
/// - Tạo: crm.lead.create trong phạm vi lead. Giao cho người khác: crm.lead.assign trong phạm vi.
/// Trùng lặp (FEAT-34, A4): quy tắc Party_DuplicateRules ngữ cảnh CRM_LEAD_CREATE / CRM_LEAD_INGEST (ICrmDuplicateService);
/// chưa cấu hình quy tắc CRM thì dùng bộ mặc định = hành vi v1 (cùng số E.164, cùng khối, lead còn mở, tương tác trong 60 ngày).
/// </summary>
public class CrmLeadService : ICrmLeadService
{
    public const string LeadWorkflowCode = "CRM_LEAD_LIFECYCLE";
    public const string LeadEntityType = "CrmLead";
    /// <summary>Cửa sổ mặc định của quy tắc trùng cùng khối (đặt trong Criteria "Phone@60d", xem CrmDuplicateDefaults).</summary>
    public const int DuplicateWindowDays = CrmDuplicateDefaults.WindowDays;

    private static readonly HashSet<string> ActionsNeedingLostReason = new() { CrmLeadActions.MarkLost, CrmLeadActions.Disqualify };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IWorkflowExecutionService _workflow;
    private readonly ICrmLeadCodeGenerator _codes;
    private readonly ICrmLeadReadService _read;
    private readonly ICrmDuplicateService _duplicates;
    private readonly ICrmHouseholdService? _household;
    private readonly ShdOneErp.Application.Common.Scheduling.ITimerService? _timers;

    public CrmLeadService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IPermissionResolver permissions,
        IWorkflowExecutionService workflow,
        ICrmLeadCodeGenerator codes,
        ICrmLeadReadService read,
        ICrmDuplicateService? duplicates = null,
        ICrmHouseholdService? household = null,
        ShdOneErp.Application.Common.Scheduling.ITimerService? timers = null)
    {
        _household = household;
        _timers = timers;
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _workflow = workflow;
        _codes = codes;
        _read = read;
        _duplicates = duplicates ?? new CrmDuplicateService(context, currentUser, permissions);
    }

    // =================================================================== TẠO

    public async Task<Result<CrmLeadDetailDto>> CreateAsync(CreateCrmLeadRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } actorId)
            return Fail<CrmLeadDetailDto>("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var scope = await ValidateScopeAsync(request.LegalEntityId, request.BusinessUnitId, request.BranchId, ct);
        if (scope is not null)
            return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", scope);

        if (!await HasScopedAsync(CrmPermissions.LeadCreate, request.LegalEntityId, request.BusinessUnitId, request.BranchId, ct))
            return Fail<CrmLeadDetailDto>("UNAUTHORIZED_SCOPE", "Bạn không có quyền tạo lead trong phạm vi này.");

        var phone = PhoneNormalizer.ToE164(request.PhoneNumber);
        if (phone is null)
            return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", "Số điện thoại không hợp lệ (ví dụ 0912345678 hoặc +82101234567).");

        var programError = await ValidateProgramAsync(request.ProgramId, request.BusinessUnitId, ct);
        if (programError is not null)
            return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", programError);

        Guid? assignee = request.LeaveUnassigned ? null : request.AssignToUserId ?? actorId;
        if (assignee is { } target)
        {
            var assignError = await CheckAssignAsync(actorId, target, request.LegalEntityId, request.BusinessUnitId, request.BranchId, ct);
            if (assignError is not null)
                return Fail<CrmLeadDetailDto>(assignError.Value.Code, assignError.Value.Message);
        }

        // FEAT-34: quy tắc trùng cấu hình (Party_DuplicateRules, ngữ cảnh CRM_LEAD_CREATE)
        var dup = await _duplicates.EvaluateAsync(DuplicateContexts.CrmLeadCreate, request.LegalEntityId, request.BusinessUnitId,
            phone, request.Email, null, ct);
        var overridden = false;
        if (dup.SameBusinessUnitAction == DuplicateActions.Block)
        {
            var hit = dup.PrimarySameBusinessUnit!.Candidate;
            var canOverride = await _duplicates.CanOverrideAsync(dup, request.LegalEntityId, request.BusinessUnitId, request.BranchId, ct);
            if (!canOverride || string.IsNullOrWhiteSpace(request.DuplicateOverrideReason))
            {
                var owner = hit.AssignedToUserId is { } o
                    ? await _context.Users.AsNoTracking().Where(u => u.Id == o).Select(u => u.FullName).FirstOrDefaultAsync(ct)
                    : null;
                return Fail<CrmLeadDetailDto>("DUPLICATE_LEAD",
                    $"Số điện thoại đã có ở lead {hit.LeadCode}" + (owner is null ? " (chưa giao)." : $" do {owner} phụ trách.")
                    + (canOverride ? " Nếu chắc chắn là người khác, nhập lý do để vẫn tạo." : ""));
            }
            overridden = true;
        }

        // AS-B-11: thương hiệu nhập mới phải thuộc danh mục Comm_Brands
        if (await ShdOneErp.Application.Modules.Communication.CommBrandRules.ValidateBrandCodeAsync(_context, request.BrandCode, ct) is { } brandError)
            return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", brandError);

        var previous = await FindPreviousLeadAsync(phone, request.BusinessUnitId, ct);

        CrmLead lead;
        try
        {
            lead = new CrmLead(await _codes.NextAsync(ct), request.FullName, request.PhoneNumber, phone, request.Email,
                request.LegalEntityId, request.BusinessUnitId, request.BranchId, request.SubmitterRelation,
                request.ProgramId, request.TargetProgram, request.CampaignId, request.ReferralCode, request.BrandCode,
                request.PriorityTier, actorId, previous?.Id);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", ex.Message);
        }

        var touchpoint = new CrmLeadTouchpoint(lead.Id, "manual", null, null, null, null, null, actorId);
        AddDuplicateLinks(lead, dup, DuplicateContexts.CrmLeadCreate, overridden ? request.DuplicateOverrideReason : null, actorId);
        var household = await StageHouseholdAsync(lead, request.StudentName, request.StudentDateOfBirth, request.SubmitterParentRelation, request.Consents, actorId, ct);
        if (!household.Success)
            return Fail<CrmLeadDetailDto>(household.ErrorCode!, household.Message!);
        var created = await PersistNewLeadAsync(lead, touchpoint, assignee, actorId, "Tạo lead thủ công", ct);
        if (!created.Success)
            return Fail<CrmLeadDetailDto>(created.ErrorCode!, created.Message!);

        return await LoadDetailAsync(lead.Id, "Đã tạo lead.", ct);
    }

    public async Task<Result<IngestCrmLeadResult>> IngestAsync(IngestCrmLeadRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } actorId)
            return Fail<IngestCrmLeadResult>("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var bu = await _context.BusinessUnits.AsNoTracking().FirstOrDefaultAsync(b => b.Id == request.BusinessUnitId, ct);
        if (bu is null)
            return Fail<IngestCrmLeadResult>("VALIDATION_ERROR", "Khối nhận lead không tồn tại.");
        var scope = await ValidateScopeAsync(bu.LegalEntityId, bu.Id, request.BranchId, ct);
        if (scope is not null)
            return Fail<IngestCrmLeadResult>("VALIDATION_ERROR", scope);
        if (!await HasScopedAsync(CrmPermissions.LeadCreate, bu.LegalEntityId, bu.Id, request.BranchId, ct))
            return Fail<IngestCrmLeadResult>("UNAUTHORIZED_SCOPE", "Không có quyền nhập lead vào khối này.");

        var phone = PhoneNormalizer.ToE164(request.PhoneNumber);
        if (phone is null)
            return Fail<IngestCrmLeadResult>("VALIDATION_ERROR", "Số điện thoại không hợp lệ.");

        Guid? programId = null;
        if (!string.IsNullOrWhiteSpace(request.ProgramCode))
        {
            var code = request.ProgramCode.Trim().ToUpperInvariant();
            programId = await _context.CrmPrograms.AsNoTracking()
                .Where(p => p.Code == code && p.Status == "Active" && p.OwningBusinessUnitId == bu.Id)
                .Select(p => (Guid?)p.Id).FirstOrDefaultAsync(ct);
        }

        Guid? campaignId = null;
        if (!string.IsNullOrWhiteSpace(request.CampaignCode))
        {
            var campaignCode = request.CampaignCode.Trim();
            campaignId = await _context.CrmCampaigns.AsNoTracking()
                .Where(c => c.Code == campaignCode && !c.IsDeleted)
                .Select(c => (Guid?)c.Id).FirstOrDefaultAsync(ct);
        }

        var dup = await _duplicates.EvaluateAsync(DuplicateContexts.CrmLeadIngest, bu.LegalEntityId, bu.Id, phone, request.Email, null, ct);
        if (dup.SameBusinessUnitAction == DuplicateActions.Block)
        {
            // BR-CRM-030 (thay BR-CRM-001): không tạo lead mới, ghi touchpoint, giữ người phụ trách
            var match = dup.PrimarySameBusinessUnit!;
            var tracked = await _context.CrmLeads.FirstAsync(l => l.Id == match.Candidate.LeadId, ct);
            tracked.RecordRepeatTouch(DateTime.UtcNow);
            tracked.MarkReinteracted(DateTime.UtcNow);
            tracked.AddDomainEvent(new CrmLeadReinteractedEvent
            {
                LeadId = tracked.Id, LeadCode = tracked.LeadCode, Channel = "Form", AssignedToUserId = tracked.AssignedToUserId, ActorUserId = actorId
            });
            _context.CrmLeadTouchpoints.Add(new CrmLeadTouchpoint(tracked.Id, request.UtmSource, request.UtmMedium,
                request.UtmCampaign, request.UtmContent, request.LandingPageUrl, null, actorId));
            _context.PartyDuplicateDecisions.Add(PartyDuplicateDecision.ForLead(DuplicateContexts.CrmLeadIngest,
                DuplicateDecisionTypes.LinkTouchpoint, tracked.Id, tracked.Id, match.Rules.Select(r => r.Code), null, actorId));
            if (_household is not null && request.Consents.Count > 0)
            {
                var consents = await _household.StageConsentsForPrimaryAsync(tracked, request.Consents, actorId, ct);
                if (!consents.Success)
                    return Fail<IngestCrmLeadResult>(consents.ErrorCode!, consents.Message!);
            }
            await _context.SaveChangesAsync(ct);

            return Result<IngestCrmLeadResult>.Ok(new IngestCrmLeadResult
            {
                LeadId = tracked.Id,
                LeadCode = tracked.LeadCode,
                Status = tracked.Status,
                IsDuplicate = true,
                AssignedToUserId = tracked.AssignedToUserId
            }, "Lead đã tồn tại, đã ghi nhận lần tương tác mới.");
        }

        var previous = await FindPreviousLeadAsync(phone, bu.Id, ct);

        CrmLead lead;
        try
        {
            lead = new CrmLead(await _codes.NextAsync(ct), request.FullName, request.PhoneNumber, phone, request.Email,
                bu.LegalEntityId, bu.Id, request.BranchId, request.SubmitterRelation, programId, request.ProgramOfInterest,
                campaignId, request.ReferralCode, request.BrandCode, "Warm", actorId, previous?.Id);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<IngestCrmLeadResult>("VALIDATION_ERROR", ex.Message);
        }

        var touchpoint = new CrmLeadTouchpoint(lead.Id, request.UtmSource, request.UtmMedium, request.UtmCampaign,
            request.UtmContent, request.LandingPageUrl, null, actorId);
        AddDuplicateLinks(lead, dup, DuplicateContexts.CrmLeadIngest, null, actorId);
        var household = await StageHouseholdAsync(lead, request.StudentName, request.StudentDateOfBirth, request.SubmitterParentRelation, request.Consents, actorId, ct);
        if (!household.Success)
            return Fail<IngestCrmLeadResult>(household.ErrorCode!, household.Message!);
        var created = await PersistNewLeadAsync(lead, touchpoint, assignee: null, actorId, "Tiếp nhận lead từ form / API", ct);
        if (!created.Success)
            return Fail<IngestCrmLeadResult>(created.ErrorCode!, created.Message!);

        return Result<IngestCrmLeadResult>.Ok(new IngestCrmLeadResult
        {
            LeadId = lead.Id,
            LeadCode = lead.LeadCode,
            Status = lead.Status,
            IsDuplicate = false,
            IsRecycled = lead.IsRecycled,
            IsPossibleDuplicate = dup.SameBusinessUnit.Any(),
            LinkedOtherBusinessUnit = dup.OtherBusinessUnits.Any()
        }, "Đã tiếp nhận lead.");
    }

    // =================================================================== SỬA / GÁN / HÀNH ĐỘNG

    public async Task<Result<CrmLeadDetailDto>> UpdateAsync(Guid id, UpdateCrmLeadRequest request, CancellationToken ct = default)
    {
        var (lead, error) = await LoadForWriteAsync(id, request.RowVersion, ct);
        if (lead is null)
            return Fail<CrmLeadDetailDto>(error!.Value.Code, error.Value.Message);
        if (!await CanEditAsync(lead, ct))
            return Fail<CrmLeadDetailDto>("FORBIDDEN", "Bạn không có quyền sửa lead này.");

        var scope = await ValidateScopeAsync(lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, request.BranchId, ct);
        if (scope is not null)
            return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", scope);
        var programError = await ValidateProgramAsync(request.ProgramId, lead.ScopeBusinessUnitId, ct);
        if (programError is not null)
            return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", programError);
        // AS-B-11: chỉ kiểm khi đổi thương hiệu — dữ liệu cũ không khớp danh mục vẫn sửa được các trường khác
        if (!string.Equals(request.BrandCode?.Trim(), lead.BrandCode, StringComparison.OrdinalIgnoreCase)
            && await ShdOneErp.Application.Modules.Communication.CommBrandRules.ValidateBrandCodeAsync(_context, request.BrandCode, ct) is { } brandError)
            return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", brandError);

        try
        {
            lead.UpdateProfile(request.FullName, request.Email, request.SubmitterRelation, request.ProgramId, request.TargetProgram,
                request.PriorityTier, request.BranchId, request.BrandCode, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", ex.Message);
        }
        if (_household is not null)
            await _household.SyncPrimaryContactAsync(lead, ct);

        var saved = await SaveAsync(ct);
        return saved.Success ? await LoadDetailAsync(id, "Đã cập nhật lead.", ct) : Fail<CrmLeadDetailDto>(saved.ErrorCode!, saved.Message!);
    }

    public async Task<Result<CrmLeadDetailDto>> AssignAsync(Guid id, AssignCrmLeadRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } actorId)
            return Fail<CrmLeadDetailDto>("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var (lead, error) = await LoadForWriteAsync(id, request.RowVersion, ct);
        if (lead is null)
            return Fail<CrmLeadDetailDto>(error!.Value.Code, error.Value.Message);

        if (!await HasScopedAsync(CrmPermissions.LeadAssign, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct))
            return Fail<CrmLeadDetailDto>("FORBIDDEN", "Gán lead cần quyền crm.lead.assign trong phạm vi lead.");

        var assignError = await CheckAssignableAsync(request.AssignToUserId, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct);
        if (assignError is not null)
            return Fail<CrmLeadDetailDto>(assignError.Value.Code, assignError.Value.Message);
        if (lead.AssignedToUserId == request.AssignToUserId)
            return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", "Lead đã giao cho người này.");

        if (lead.Status is CrmLeadStatuses.New or CrmLeadStatuses.Recycled)
        {
            var step = await PrepareLeadActionAsync(lead, CrmLeadActions.Assign, request.Reason, ct);
            if (!step.Success)
                return Fail<CrmLeadDetailDto>(step.ErrorCode!, step.Message!);
            lead.ApplyStatus(step.Data!.ToState, actorId);
        }
        else if (lead.Status is CrmLeadStatuses.Converted or CrmLeadStatuses.Lost or CrmLeadStatuses.Disqualified)
        {
            return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", $"Không giao lại lead ở trạng thái {lead.Status}.");
        }

        var previousOwner = lead.AssignedToUserId;
        lead.AssignTo(request.AssignToUserId, actorId);
        RaiseAssigned(lead, previousOwner, "Manual", actorId);
        var saved = await SaveAsync(ct);
        return saved.Success ? await LoadDetailAsync(id, "Đã giao lead.", ct) : Fail<CrmLeadDetailDto>(saved.ErrorCode!, saved.Message!);
    }

    public async Task<Result<CrmLeadDetailDto>> ExecuteActionAsync(Guid id, CrmLeadActionRequest request, CancellationToken ct = default)
    {
        var action = (request.Action ?? string.Empty).Trim().ToUpperInvariant();
        if (!CrmLeadActions.UserInvocable.Contains(action))
            return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", $"Hành động '{request.Action}' không hợp lệ.");

        var (lead, error) = await LoadForWriteAsync(id, request.RowVersion, ct);
        if (lead is null)
            return Fail<CrmLeadDetailDto>(error!.Value.Code, error.Value.Message);
        if (!await CanEditAsync(lead, ct))
            return Fail<CrmLeadDetailDto>("FORBIDDEN", "Bạn không có quyền thao tác lead này.");

        if (ActionsNeedingLostReason.Contains(action))
        {
            if (request.LostReasonId is not { } reasonId
                || !await _context.CrmLostReasons.AnyAsync(r => r.Id == reasonId && r.IsActive && !r.IsDeleted, ct))
                return Fail<CrmLeadDetailDto>("VALIDATION_ERROR", "Chọn lý do từ danh mục lý do thất bại.");
            lead.SetLostReason(request.LostReasonId, request.Comment);
        }

        var step = await PrepareLeadActionAsync(lead, action, request.Comment, ct);
        if (!step.Success)
            return Fail<CrmLeadDetailDto>(step.ErrorCode!, step.Message!);

        lead.ApplyStatus(step.Data!.ToState, _currentUser.UserId);
        if (action == CrmLeadActions.Recycle)
            lead.SetLostReason(null, null);

        var saved = await SaveAsync(ct);
        return saved.Success ? await LoadDetailAsync(id, "Đã cập nhật trạng thái lead.", ct) : Fail<CrmLeadDetailDto>(saved.ErrorCode!, saved.Message!);
    }

    public async Task<Result<CrmConsultationLogDto>> AddConsultationLogAsync(Guid leadId, CreateConsultationLogRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } actorId)
            return Fail<CrmConsultationLogDto>("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var lead = await _context.CrmLeads.FirstOrDefaultAsync(l => l.Id == leadId && !l.IsDeleted && l.MergedIntoLeadId == null, ct);
        if (lead is null)
            return Fail<CrmConsultationLogDto>("NOT_FOUND", "Không tìm thấy lead.");

        var canLog = await HasScopedAsync(CrmPermissions.ConsultationCreate, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct)
                     || await IsOwnLeadAsync(lead, ct);
        if (!canLog)
            return Fail<CrmConsultationLogDto>("FORBIDDEN", "Bạn không có quyền ghi nhật ký cho lead này.");
        if (lead.Status == CrmLeadStatuses.New || lead.AssignedToUserId is null)
            return Fail<CrmConsultationLogDto>("LEAD_NOT_ASSIGNED", "Lead chưa có người phụ trách. Giao lead trước khi ghi nhật ký.");
        if (lead.Status == CrmLeadStatuses.Converted)
            return Fail<CrmConsultationLogDto>("VALIDATION_ERROR", "Lead đã chuyển đổi; ghi nhật ký trên cơ hội.");

        CrmConsultationLog log;
        try
        {
            log = new CrmConsultationLog(lead.Id, actorId, request.Channel, request.CallOutcome, request.Notes,
                request.FollowUpDateUtc, request.DurationSeconds);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<CrmConsultationLogDto>("VALIDATION_ERROR", ex.Message);
        }

        // Phase B: nhật ký đầu tiên kể từ lần giao gần nhất → dừng SLA phản hồi (CrmLeadContacted). Ghi chú (Note) không tính (B6).
        if (!log.IsNote && lead.AssignedAtUtc is { } assignedAt
            && !await _context.CrmConsultationLogs.AnyAsync(c => c.LeadId == lead.Id && !c.IsDeleted && c.Channel != CrmConsultationLog.NoteChannel
                                                                && c.CreatedAtUtc >= assignedAt, ct))
            lead.AddDomainEvent(new CrmLeadContactedEvent
            {
                LeadId = lead.Id, UserId = actorId, ConsultationLogId = log.Id, ContactedAtUtc = DateTime.UtcNow, ActorUserId = actorId
            });
        _context.CrmConsultationLogs.Add(log);
        lead.MarkUpdated();
        if (log.FollowUpDateUtc is { } followUp && _timers is not null && followUp > DateTime.UtcNow)
        {
            // FEAT-15 / NTF-CRM-05: nhắc trước 30 phút
            var remindAt = followUp.AddMinutes(-30) > DateTime.UtcNow ? followUp.AddMinutes(-30) : DateTime.UtcNow;
            await _timers.ScheduleAsync(ShdOneErp.Application.Modules.Crm.CrmSlaTimers.FollowUp, "CrmConsultationLog", log.Id, remindAt,
                new { leadId = lead.Id }, "remind", ct);
        }

        // Lần liên hệ được đầu tiên: Assigned → Contacted (CRM_STATE_MACHINES §1.2, LOG_CONTACT)
        if (log.IsConnected)
        {
            lead.RecordContact(DateTime.UtcNow);
            if (lead.Status == CrmLeadStatuses.Assigned)
            {
                var step = await PrepareLeadActionAsync(lead, CrmLeadActions.LogContact, null, ct);
                if (!step.Success)
                    return Fail<CrmConsultationLogDto>(step.ErrorCode!, step.Message!);
                lead.ApplyStatus(step.Data!.ToState, actorId);
            }
        }

        var saved = await SaveAsync(ct);
        if (!saved.Success)
            return Fail<CrmConsultationLogDto>(saved.ErrorCode!, saved.Message!);

        var counselorName = await _context.Users.AsNoTracking().Where(u => u.Id == actorId).Select(u => u.FullName).FirstOrDefaultAsync(ct);
        return Result<CrmConsultationLogDto>.Ok(new CrmConsultationLogDto
        {
            Id = log.Id,
            LeadId = log.LeadId,
            CounselorUserId = log.CounselorUserId,
            CounselorName = counselorName,
            Channel = log.Channel,
            CallOutcome = log.CallOutcome,
            Notes = log.Notes,
            FollowUpDateUtc = log.FollowUpDateUtc,
            DurationSeconds = log.DurationSeconds,
            CreatedAtUtc = log.CreatedAtUtc
        }, "Đã ghi nhật ký tư vấn.");
    }

    // =================================================================== ĐỌC (trang trí)

    public async Task<CrmLeadDetailDto> DecorateAsync(CrmLeadDetailDto detail, CancellationToken ct = default)
    {
        var lead = await _context.CrmLeads.AsNoTracking().FirstOrDefaultAsync(l => l.Id == detail.Id, ct);
        if (lead is null)
            return detail;

        var canEdit = await CanEditAsync(lead, ct);
        var canPii = await CanSeePiiAsync(lead, ct);
        detail.Capabilities = new CrmLeadCapabilitiesDto
        {
            CanEdit = canEdit,
            // Lead đã đóng không giao lại được (AssignAsync từ chối) → không hiện nút
            CanAssign = lead.Status is not (CrmLeadStatuses.Lost or CrmLeadStatuses.Disqualified or CrmLeadStatuses.Converted)
                        && await HasScopedAsync(CrmPermissions.LeadAssign, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct),
            CanLogConsultation = await HasScopedAsync(CrmPermissions.ConsultationCreate, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct)
                                 || await IsOwnLeadAsync(lead, ct),
            CanViewPii = canPii
        };

        if (!canPii)
        {
            detail.Phone = PhoneNormalizer.Mask(detail.Phone);
            detail.PhoneE164 = PhoneNormalizer.Mask(detail.PhoneE164);
            detail.IsPhoneMasked = true;
        }

        detail.AvailableActions = new List<CrmLeadAvailableActionDto>();
        if (canEdit && lead.WfInstanceId is { } wfId)
        {
            var transitions = await _workflow.GetAvailableTransitionsAsync(wfId, ct);
            detail.AvailableActions = transitions
                .Where(t => CrmLeadActions.UserInvocable.Contains(t.Action))
                .Select(t => new CrmLeadAvailableActionDto
                {
                    Action = t.Action,
                    ToState = t.ToState,
                    RequiresComment = t.RequiresComment,
                    RequiresLostReason = ActionsNeedingLostReason.Contains(t.Action)
                })
                .ToList();
        }

        return detail;
    }

    /// <summary>Che số điện thoại trong danh sách (BR-CRM-015).</summary>
    public async Task MaskListAsync(IEnumerable<CrmLeadListItemDto> rows, CancellationToken ct = default)
    {
        var globalPii = _currentUser.IsAdmin
                        || (_currentUser.UserId is { } uid && await _permissions.HasAnyScopePermissionAsync(uid, CrmPermissions.PiiView, ct));
        if (globalPii)
            return;
        foreach (var row in rows.Where(r => r.AssignedToUserId != _currentUser.UserId))
        {
            row.Phone = PhoneNormalizer.Mask(row.Phone);
            row.IsPhoneMasked = true;
        }
    }

    // =================================================================== helpers

    private async Task<Result> PersistNewLeadAsync(CrmLead lead, CrmLeadTouchpoint touchpoint, Guid? assignee, Guid actorId, string initialComment, CancellationToken ct)
    {
        // Hai lần lưu (tạo + giao) trong một transaction: lần giao cần instance workflow đã có trong DB.
        var strategy = _context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            var ownsTx = assignee.HasValue && _context.Database.CurrentTransaction == null
                         && _context.Database.ProviderName != "Microsoft.EntityFrameworkCore.InMemory";
            await using var tx = ownsTx ? await _context.Database.BeginTransactionAsync(ct) : null;

            _context.CrmLeads.Add(lead);
            _context.CrmLeadTouchpoints.Add(touchpoint);

            var start = await _workflow.PrepareStartAsync(new StartWorkflowRequest
            {
                WorkflowCode = LeadWorkflowCode,
                LegalEntityId = lead.ScopeLegalEntityId,
                BusinessUnitId = lead.ScopeBusinessUnitId,
                EntityType = LeadEntityType,
                EntityId = lead.Id.ToString(),
                InitialComment = initialComment
            }, ct);
            if (!start.Success)
                return Result.Fail(start.ErrorCode!, start.Message!);

            lead.AttachWorkflow(start.Data!.InstanceId);
            lead.ApplyStatus(start.Data.ToState, actorId);
            lead.AddDomainEvent(new CrmLeadCreatedEvent
            {
                LeadId = lead.Id, LeadCode = lead.LeadCode, AssignedToUserId = assignee, LegalEntityId = lead.ScopeLegalEntityId,
                BusinessUnitId = lead.ScopeBusinessUnitId, BranchId = lead.ScopeBranchId, ActorUserId = actorId
            });
            await _context.SaveChangesAsync(ct);

            if (assignee is { } target)
            {
                var step = await PrepareLeadActionAsync(lead, CrmLeadActions.Assign, null, ct);
                if (!step.Success)
                    return Result.Fail(step.ErrorCode!, step.Message!);
                lead.ApplyStatus(step.Data!.ToState, actorId);
                lead.AssignTo(target, actorId);
                RaiseAssigned(lead, null, "OnCreate", actorId);
                await _context.SaveChangesAsync(ct);
            }

            if (tx is not null)
                await tx.CommitAsync(ct);
            return Result.Ok();
        });
    }

    /// <summary>Phase B (FEAT-15/16): sự kiện giao lead qua outbox — SLA + thông báo NTF-CRM-01/02.</summary>
    private static void RaiseAssigned(CrmLead lead, Guid? previousUserId, string source, Guid? actorId)
    {
        if (lead.AssignedToUserId is not { } to) return;
        lead.AddDomainEvent(new CrmLeadAssignedEvent
        {
            LeadId = lead.Id,
            LeadCode = lead.LeadCode,
            AssignedToUserId = to,
            PreviousUserId = previousUserId,
            AssignedAtUtc = lead.AssignedAtUtc ?? DateTime.UtcNow,
            PriorityTier = lead.PriorityTier,
            Source = source,
            LegalEntityId = lead.ScopeLegalEntityId,
            BusinessUnitId = lead.ScopeBusinessUnitId,
            BranchId = lead.ScopeBranchId,
            ActorUserId = actorId
        });
    }

    private async Task<Result> StageHouseholdAsync(CrmLead lead, string? studentName, DateTime? studentDob, string? parentRelation,
        List<ShdOneErp.Application.Modules.Privacy.ConsentEventInput> consents, Guid actorId, CancellationToken ct)
    {
        if (_household is null)
            return Result.Ok();
        return await _household.StageInitialHouseholdAsync(lead, new CrmInitialHouseholdInput
        {
            StudentName = studentName,
            StudentDateOfBirth = studentDob,
            SubmitterParentRelation = parentRelation,
            Consents = consents ?? new()
        }, actorId, ct);
    }

    private Task<Result<WorkflowPreparedStep>> PrepareLeadActionAsync(CrmLead lead, string action, string? comment, CancellationToken ct)
    {
        if (lead.WfInstanceId is not { } wfId)
            return Task.FromResult(Result<WorkflowPreparedStep>.Fail("WORKFLOW_INSTANCE_NOT_FOUND", "Lead chưa gắn quy trình vòng đời."));
        return _workflow.PrepareActionAsync(wfId, new ExecuteWorkflowActionRequest { Action = action, Comments = comment }, ct);
    }

    private async Task<(CrmLead? Lead, (string Code, string Message)? Error)> LoadForWriteAsync(Guid id, string? rowVersion, CancellationToken ct)
    {
        var lead = await _context.CrmLeads.FirstOrDefaultAsync(l => l.Id == id && !l.IsDeleted && l.MergedIntoLeadId == null, ct);
        if (lead is null)
            return (null, ("NOT_FOUND", "Không tìm thấy lead."));
        if (!CrmProgramService.RowVersionMatches(lead.RowVersion, rowVersion))
            return (null, ("CONCURRENCY_CONFLICT", "Lead đã bị thay đổi bởi người khác, vui lòng tải lại."));
        return (lead, null);
    }

    private async Task<Result> SaveAsync(CancellationToken ct)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
            return Result.Ok();
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Lead đã bị thay đổi bởi người khác, vui lòng tải lại.");
        }
    }

    private async Task<Result<CrmLeadDetailDto>> LoadDetailAsync(Guid id, string message, CancellationToken ct)
    {
        var detail = await _read.GetByIdAsync(id, ct);
        if (detail is null)
            return Fail<CrmLeadDetailDto>("NOT_FOUND", "Không tìm thấy lead hoặc bạn không còn quyền xem.");
        return Result<CrmLeadDetailDto>.Ok(await DecorateAsync(detail, ct), message);
    }

    /// <summary>
    /// Ghi liên kết + quyết định cho lead mới tạo (FEAT-34): nghi trùng cùng khối (Warn hoặc vượt chặn có lý do)
    /// và cùng người ở khối khác (AS-A-11). Thêm vào context để lưu cùng lần lưu lead.
    /// </summary>
    private void AddDuplicateLinks(CrmLead lead, CrmDuplicateOutcome dup, string context, string? overrideReason, Guid actorId)
    {
        var createdBy = actorId.ToString();
        foreach (var m in dup.SameBusinessUnit.GroupBy(m => m.Candidate.LeadId).Select(g => g.First()))
        {
            var codes = m.Rules.Select(r => r.Code).ToList();
            _context.CrmLeadLinks.Add(new CrmLeadLink(lead.Id, m.Candidate.LeadId, CrmLeadLink.LinkTypes.PossibleDuplicate, createdBy, codes));
            var decision = m.Action == DuplicateActions.Block ? DuplicateDecisionTypes.OverrideBlock : DuplicateDecisionTypes.FlagPossibleDuplicate;
            _context.PartyDuplicateDecisions.Add(PartyDuplicateDecision.ForLead(context, decision, m.Candidate.LeadId, lead.Id, codes,
                m.Action == DuplicateActions.Block ? overrideReason : null, actorId));
        }
        foreach (var m in dup.OtherBusinessUnits.GroupBy(m => m.Candidate.BusinessUnitId).Select(g => g.First()))
        {
            var codes = m.Rules.Select(r => r.Code).ToList();
            _context.CrmLeadLinks.Add(new CrmLeadLink(lead.Id, m.Candidate.LeadId, CrmLeadLink.LinkTypes.SamePersonOtherBu, "System", codes));
            _context.PartyDuplicateDecisions.Add(PartyDuplicateDecision.ForLead(context, DuplicateDecisionTypes.LinkOtherBu,
                m.Candidate.LeadId, lead.Id, codes, null, actorId));
        }
    }

    /// <summary>Lead cũ cùng số, cùng khối (hết cửa sổ hoặc đã Lost/Disqualified) → lead mới là tái tiếp cận.</summary>
    private Task<CrmLead?> FindPreviousLeadAsync(string phoneE164, Guid businessUnitId, CancellationToken ct) =>
        _context.CrmLeads.AsNoTracking()
            .Where(l => l.PhoneE164 == phoneE164 && l.ScopeBusinessUnitId == businessUnitId && !l.IsDeleted && l.MergedIntoLeadId == null)
            .OrderByDescending(l => l.CreatedAtUtc)
            .FirstOrDefaultAsync(ct);

    private async Task<string?> ValidateScopeAsync(Guid legalEntityId, Guid businessUnitId, Guid? branchId, CancellationToken ct)
    {
        var bu = await _context.BusinessUnits.AsNoTracking().FirstOrDefaultAsync(b => b.Id == businessUnitId, ct);
        if (bu is null || bu.LegalEntityId != legalEntityId)
            return "Khối kinh doanh không thuộc pháp nhân đã chọn.";
        if (branchId is { } brId)
        {
            var br = await _context.Branches.AsNoTracking().FirstOrDefaultAsync(b => b.Id == brId, ct);
            if (br is null || br.LegalEntityId != legalEntityId || (br.BusinessUnitId.HasValue && br.BusinessUnitId != businessUnitId))
                return "Chi nhánh không thuộc khối kinh doanh đã chọn.";
        }
        return null;
    }

    private async Task<string?> ValidateProgramAsync(Guid? programId, Guid businessUnitId, CancellationToken ct)
    {
        if (programId is not { } pid)
            return null;
        var program = await _context.CrmPrograms.AsNoTracking().FirstOrDefaultAsync(p => p.Id == pid, ct);
        if (program is null || program.Status != "Active")
            return "Chương trình không tồn tại hoặc đã ngừng.";
        if (program.OwningBusinessUnitId != businessUnitId)
            return "Chương trình không thuộc khối của lead.";
        return null;
    }

    private async Task<(string Code, string Message)?> CheckAssignAsync(Guid actorId, Guid target, Guid le, Guid bu, Guid? br, CancellationToken ct)
    {
        if (target != actorId && !await HasScopedAsync(CrmPermissions.LeadAssign, le, bu, br, ct))
            return ("FORBIDDEN", "Giao lead cho người khác cần quyền crm.lead.assign.");
        return await CheckAssignableAsync(target, le, bu, br, ct);
    }

    /// <summary>Người nhận phải còn hoạt động và có crm.lead.own hoặc crm.lead.edit trong phạm vi lead.</summary>
    private async Task<(string Code, string Message)?> CheckAssignableAsync(Guid target, Guid le, Guid bu, Guid? br, CancellationToken ct)
    {
        var active = await _context.Users.AsNoTracking().AnyAsync(u => u.Id == target && u.IsActive, ct);
        if (!active)
            return ("VALIDATION_ERROR", "Người nhận không tồn tại hoặc đã ngừng hoạt động.");
        var eligible = await _permissions.HasPermissionAsync(target, CrmPermissions.LeadOwn, le, bu, br, ct)
                       || await _permissions.HasPermissionAsync(target, CrmPermissions.LeadEdit, le, bu, br, ct);
        return eligible ? null : ("VALIDATION_ERROR", "Người nhận không có quyền làm việc với lead trong phạm vi này.");
    }

    private async Task<bool> HasScopedAsync(string permission, Guid le, Guid bu, Guid? br, CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasPermissionAsync(uid, permission, le, bu, br, ct));

    private async Task<bool> IsOwnLeadAsync(CrmLead lead, CancellationToken ct) =>
        _currentUser.UserId is { } uid
        && lead.AssignedToUserId == uid
        && await _permissions.HasAnyScopePermissionAsync(uid, CrmPermissions.LeadOwn, ct);

    private async Task<bool> CanEditAsync(CrmLead lead, CancellationToken ct) =>
        await HasScopedAsync(CrmPermissions.LeadEdit, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct)
        || await IsOwnLeadAsync(lead, ct);

    private async Task<bool> CanSeePiiAsync(CrmLead lead, CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && (lead.AssignedToUserId == uid
            || await _permissions.HasPermissionAsync(uid, CrmPermissions.PiiView, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct)));

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);
}
