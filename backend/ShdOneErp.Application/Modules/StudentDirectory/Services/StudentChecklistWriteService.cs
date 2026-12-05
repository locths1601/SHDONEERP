using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.StudentDirectory;

namespace ShdOneErp.Application.Modules.StudentDirectory.Services;

/// <summary>
/// Cấu hình checklist hồ sơ học viên & áp checklist cho học viên.
///
/// Quy tắc nghiệp vụ (nguồn: SHD-KR-HS-01/02, quyết định PO 12/11/2026):
///   CK01 Chỉ bản Draft được sửa; bản Published bất biến -> thay đổi bằng phiên bản mới.
///   CK02 Hai bộ Published cùng thị trường & cùng phạm vi pháp nhân không được chồng hiệu lực.
///        Ban hành phiên bản mới cùng mã => phiên bản cũ tự kết thúc hiệu lực trước ngày bắt đầu bản mới.
///   CK03 Checklist chỉ áp THỦ CÔNG; học viên giữ snapshot phiên bản tại thời điểm áp.
///   CK04 Chọn bộ checklist theo ngày nhập học (hoặc ngày tạo hồ sơ) và phạm vi pháp nhân của học viên.
///   CK05 Hạng mục bắt buộc không được "Không áp dụng"; "Cần bổ sung" phải ghi rõ nội dung.
///   CK06 Phân quyền: cấu hình = student.checklist_template.manage/approve;
///        áp & cập nhật checklist học viên = student.directory.manage theo Data Scope (fail-closed).
/// </summary>
public class StudentChecklistWriteService : IStudentChecklistWriteService
{
    public const string PermissionTemplateManage = "student.checklist_template.manage";
    public const string PermissionTemplateApprove = "student.checklist_template.approve";
    public const string PermissionStudentManage = "student.directory.manage";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly IStudentDirectoryWriteService? _studentWriteService;

    public const string MilestoneCatalogCode = "STUDENT_DOSSIER_MILESTONE";
    public const string TrainingStatusCatalogCode = "STUDENT_TRAINING_STATUS";

    public StudentChecklistWriteService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IPermissionResolver permissionResolver,
        IStudentDirectoryWriteService? studentWriteService = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _studentWriteService = studentWriteService;
    }

    private static DateOnly TodayLocal => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));

    // =====================================================================
    // CẤU HÌNH BỘ CHECKLIST
    // =====================================================================

    public async Task<Result<Guid>> CreateTemplateAsync(SaveChecklistTemplateRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await EnsureAnyScopeAsync(PermissionTemplateManage, cancellationToken);
        if (denied is not null) return denied;

        var code = (request.Code ?? string.Empty).Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(code) || code.Length > 50)
            return Result<Guid>.Fail("VALIDATION_ERROR", "Mã bộ checklist không được để trống và tối đa 50 ký tự.");

        if (await _context.ChecklistTemplates.AnyAsync(t => t.Code == code, cancellationToken))
            return Result<Guid>.Fail("DUPLICATE_CODE",
                $"Mã '{code}' đã tồn tại. Hãy dùng chức năng 'Tạo phiên bản mới' trên bộ checklist hiện có.");

        var legalEntityError = await ValidateLegalEntityAsync(request.LegalEntityId, cancellationToken);
        if (legalEntityError is not null) return legalEntityError;

        try
        {
            var template = new ChecklistTemplate(code, 1, _currentUser.UserId);
            ApplyRequest(template, request);
            _context.ChecklistTemplates.Add(template);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(template.Id, "Đã tạo bản nháp bộ checklist.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result<Guid>> UpdateTemplateAsync(Guid id, SaveChecklistTemplateRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await EnsureAnyScopeAsync(PermissionTemplateManage, cancellationToken);
        if (denied is not null) return denied;

        var template = await LoadTemplateAsync(id, cancellationToken);
        if (template is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy bộ checklist.");
        if (!RowVersionMatches(template.RowVersion, request.RowVersion))
            return ConcurrencyConflict();

        var legalEntityError = await ValidateLegalEntityAsync(request.LegalEntityId, cancellationToken);
        if (legalEntityError is not null) return legalEntityError;

        try
        {
            ApplyRequest(template, request);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(template.Id, "Đã lưu bản nháp bộ checklist.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
    }

    public async Task<Result<Guid>> CreateNewVersionAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var denied = await EnsureAnyScopeAsync(PermissionTemplateManage, cancellationToken);
        if (denied is not null) return denied;

        var source = await LoadTemplateAsync(id, cancellationToken);
        if (source is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy bộ checklist.");

        var hasDraft = await _context.ChecklistTemplates
            .AnyAsync(t => t.Code == source.Code && !t.IsDeleted && t.Status == ChecklistTemplateStatus.Draft, cancellationToken);
        if (hasDraft)
            return Result<Guid>.Fail("DRAFT_EXISTS",
                $"Mã '{source.Code}' đang có một bản nháp. Hãy hoàn tất hoặc xoá bản nháp đó trước khi tạo phiên bản mới.");

        var nextVersion = await _context.ChecklistTemplates
            .Where(t => t.Code == source.Code)
            .MaxAsync(t => t.VersionNo, cancellationToken) + 1;

        try
        {
            var effectiveFrom = TodayLocal > source.EffectiveFrom ? TodayLocal : source.EffectiveFrom;
            var copy = new ChecklistTemplate(source.Code, nextVersion, _currentUser.UserId);
            copy.SetHeader(source.Name, source.MarketCode, source.LegalEntityId, source.Description, source.SourceDocument,
                effectiveFrom, null, _currentUser.UserId);
            CopyDefinition(source, copy);

            _context.ChecklistTemplates.Add(copy);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(copy.Id, $"Đã tạo bản nháp phiên bản {nextVersion}.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result<Guid>> CopyTemplateAsync(Guid id, CopyChecklistTemplateRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await EnsureAnyScopeAsync(PermissionTemplateManage, cancellationToken);
        if (denied is not null) return denied;

        var source = await LoadTemplateAsync(id, cancellationToken);
        if (source is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy bộ checklist.");

        var code = (request.Code ?? string.Empty).Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(code) || code.Length > 50)
            return Result<Guid>.Fail("VALIDATION_ERROR", "Mã bộ checklist mới không được để trống và tối đa 50 ký tự.");
        if (await _context.ChecklistTemplates.AnyAsync(t => t.Code == code, cancellationToken))
            return Result<Guid>.Fail("DUPLICATE_CODE",
                $"Mã '{code}' đã tồn tại. Hãy chọn mã khác, hoặc dùng 'Tạo phiên bản mới' nếu muốn sửa bộ checklist cùng mã.");

        var name = string.IsNullOrWhiteSpace(request.Name) ? $"{source.Name} (bản sao)" : request.Name.Trim();

        try
        {
            // Bản sao mặc định hiệu lực từ hôm nay (hoặc ngày bắt đầu của bộ gốc nếu muộn hơn); người dùng chỉnh lại trong bản nháp.
            var effectiveFrom = TodayLocal > source.EffectiveFrom ? TodayLocal : source.EffectiveFrom;
            var effectiveTo = source.EffectiveTo.HasValue && source.EffectiveTo.Value >= effectiveFrom ? source.EffectiveTo : null;

            var copy = new ChecklistTemplate(code, 1, _currentUser.UserId);
            copy.SetHeader(name, source.MarketCode, source.LegalEntityId, source.Description, source.SourceDocument,
                effectiveFrom, effectiveTo, _currentUser.UserId);
            CopyDefinition(source, copy);

            _context.ChecklistTemplates.Add(copy);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(copy.Id, $"Đã sao chép thành bản nháp mã {code}.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    /// <summary>Chép toàn bộ giai đoạn và hạng mục của bộ gốc sang bản nháp đích.</summary>
    private static void CopyDefinition(ChecklistTemplate source, ChecklistTemplate target)
    {
        var stageCodeById = source.Stages.ToDictionary(s => s.Id, s => s.Code);
        target.ReplaceDefinition(
            source.Stages.Select(s => new ChecklistTemplate.StageDefinition(
                s.Code, s.Name, s.Description, s.DisplayOrder, s.StartOffsetDays, s.DueOffsetDays)).ToList(),
            source.Items.Select(i => new ChecklistTemplate.ItemDefinition(
                stageCodeById[i.StageId], i.DocumentCode, i.DocumentName, i.Requirement, i.RequirementLevel,
                i.SubmissionTiming, i.DueOffsetDays, i.ValidityDays, i.FileNamePattern, i.DisplayOrder)).ToList());
    }

    public async Task<Result<Guid>> PublishTemplateAsync(Guid id, ChecklistTemplateActionRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await EnsureAnyScopeAsync(PermissionTemplateApprove, cancellationToken);
        if (denied is not null) return denied;

        var template = await LoadTemplateAsync(id, cancellationToken);
        if (template is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy bộ checklist.");
        if (!RowVersionMatches(template.RowVersion, request.RowVersion))
            return ConcurrencyConflict();
        if (!template.IsDraft)
            return Result<Guid>.Fail("INVALID_STATUS", "Chỉ bản nháp mới có thể ban hành.");

        // CK02: kiểm tra chồng hiệu lực với các bộ đang ban hành cùng thị trường & cùng phạm vi pháp nhân.
        var published = await _context.ChecklistTemplates
            .Where(t => !t.IsDeleted
                        && t.Id != template.Id
                        && t.Status == ChecklistTemplateStatus.Published
                        && t.MarketCode == template.MarketCode
                        && t.LegalEntityId == template.LegalEntityId)
            .ToListAsync(cancellationToken);

        try
        {
            foreach (var other in published.Where(o => o.OverlapsWith(template.EffectiveFrom, template.EffectiveTo)))
            {
                if (other.Code == template.Code && other.EffectiveFrom < template.EffectiveFrom)
                {
                    // Phiên bản trước cùng mã: tự động kết thúc hiệu lực ngay trước bản mới.
                    other.CloseEffectivePeriod(template.EffectiveFrom.AddDays(-1), _currentUser.UserId);
                    continue;
                }

                return Result<Guid>.Fail("TEMPLATE_PERIOD_OVERLAP",
                    $"Khoảng hiệu lực bị chồng với '{other.Name}' (mã {other.Code}, phiên bản {other.VersionNo}: " +
                    $"{other.EffectiveFrom:dd/MM/yyyy} – {(other.EffectiveTo.HasValue ? other.EffectiveTo.Value.ToString("dd/MM/yyyy") : "không thời hạn")}). " +
                    "Hãy điều chỉnh ngày hiệu lực hoặc ngừng áp dụng bộ kia.");
            }

            template.Publish(_currentUser.UserId);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(template.Id, "Đã ban hành bộ checklist.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
    }

    public async Task<Result<Guid>> RetireTemplateAsync(Guid id, ChecklistTemplateActionRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await EnsureAnyScopeAsync(PermissionTemplateApprove, cancellationToken);
        if (denied is not null) return denied;

        var template = await _context.ChecklistTemplates.FirstOrDefaultAsync(t => t.Id == id && !t.IsDeleted, cancellationToken);
        if (template is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy bộ checklist.");
        if (!RowVersionMatches(template.RowVersion, request.RowVersion))
            return ConcurrencyConflict();

        try
        {
            template.Retire(TodayLocal, _currentUser.UserId);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(template.Id, "Đã ngừng áp dụng bộ checklist. Học viên đã áp vẫn giữ nguyên checklist.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
    }

    public async Task<Result<Guid>> DeleteTemplateAsync(Guid id, ChecklistTemplateActionRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await EnsureAnyScopeAsync(PermissionTemplateManage, cancellationToken);
        if (denied is not null) return denied;

        var template = await _context.ChecklistTemplates.FirstOrDefaultAsync(t => t.Id == id && !t.IsDeleted, cancellationToken);
        if (template is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy bộ checklist.");
        if (!RowVersionMatches(template.RowVersion, request.RowVersion))
            return ConcurrencyConflict();

        try
        {
            template.SoftDelete(_currentUser.UserId);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(template.Id, "Đã xoá bản nháp.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
    }

    // =====================================================================
    // CHECKLIST HỒ SƠ CỦA HỌC VIÊN
    // =====================================================================

    public async Task<Result<Guid>> ApplyToStudentAsync(Guid partyId, ApplyStudentChecklistRequest request, CancellationToken cancellationToken = default)
    {
        var result = await ApplyCoreAsync(partyId, request.TemplateId, ToDateOnly(request.EnrollmentDate), overrideEnrollmentDate: true, cancellationToken);
        return result;
    }

    public async Task<Result<BulkOperationResultDto>> BulkApplyAsync(BulkApplyStudentChecklistRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await EnsureAnyScopeAsync(PermissionStudentManage, cancellationToken);
        if (denied is not null)
            return Result<BulkOperationResultDto>.Fail(denied.ErrorCode!, denied.Message!);

        var partyIds = (request.PartyIds ?? new List<Guid>()).Where(x => x != Guid.Empty).Distinct().ToList();
        if (partyIds.Count == 0)
            return Result<BulkOperationResultDto>.Fail("VALIDATION_ERROR", "Vui lòng chọn ít nhất một học viên.");
        if (partyIds.Count > 500)
            return Result<BulkOperationResultDto>.Fail("BATCH_TOO_LARGE", "Mỗi lần áp tối đa 500 học viên.");

        var summary = new BulkOperationResultDto { Total = partyIds.Count };
        foreach (var partyId in partyIds)
        {
            var row = await ApplyCoreAsync(partyId, request.TemplateId, ToDateOnly(request.EnrollmentDate), overrideEnrollmentDate: false, cancellationToken);
            summary.Results.Add(new BulkOperationRowResultDto
            {
                PartyId = partyId,
                Success = row.Success,
                ErrorCode = row.ErrorCode,
                Message = row.Success ? "Đã áp checklist." : row.Message
            });
        }

        summary.Succeeded = summary.Results.Count(r => r.Success);
        summary.Failed = summary.Total - summary.Succeeded;
        return Result<BulkOperationResultDto>.Ok(summary, $"Đã áp checklist cho {summary.Succeeded}/{summary.Total} học viên.");
    }

    public async Task<Result<Guid>> UpdateItemAsync(Guid itemId, UpdateStudentChecklistItemRequest request, CancellationToken cancellationToken = default)
    {
        var item = await _context.StudentChecklistItems.FirstOrDefaultAsync(i => i.Id == itemId, cancellationToken);
        if (item is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hạng mục hồ sơ.");

        var checklist = await _context.StudentChecklists.FirstOrDefaultAsync(c => c.Id == item.StudentChecklistId, cancellationToken);
        if (checklist is null || checklist.Status != StudentChecklist.StatusActive)
            return Result<Guid>.Fail("CHECKLIST_CLOSED", "Checklist của học viên đã đóng, không thể cập nhật.");

        var scopeError = await EnsureStudentScopeAsync(checklist.PartyId, cancellationToken);
        if (scopeError is not null) return scopeError;

        if (!RowVersionMatches(item.RowVersion, request.RowVersion))
            return ConcurrencyConflict();

        try
        {
            item.UpdateProgress(
                (request.Status ?? string.Empty).Trim(),
                ToDateOnly(request.IssuedDate),
                ToDateOnly(request.ReceivedDate),
                request.Note,
                _currentUser.UserId,
                TodayLocal);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(item.Id, "Đã cập nhật hạng mục hồ sơ.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
    }

    public async Task<Result<Guid>> UpdateEnrollmentDateAsync(Guid partyId, UpdateEnrollmentDateRequest request, CancellationToken cancellationToken = default)
    {
        var scopeError = await EnsureStudentScopeAsync(partyId, cancellationToken);
        if (scopeError is not null) return scopeError;

        var date = ToDateOnly(request.EnrollmentDate);
        if (date is null)
            return Result<Guid>.Fail("VALIDATION_ERROR", "Vui lòng nhập ngày nhập học.");
        if (date.Value > TodayLocal.AddYears(1) || date.Value < new DateOnly(2000, 1, 1))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Ngày nhập học không hợp lệ.");

        var profile = await _context.StudentProfiles.FirstOrDefaultAsync(p => p.PartyId == partyId && !p.IsDeleted, cancellationToken);
        if (profile is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ học viên.");

        var checklist = await _context.StudentChecklists
            .Include(c => c.Items)
            .FirstOrDefaultAsync(c => c.PartyId == partyId && c.Status == StudentChecklist.StatusActive, cancellationToken);

        try
        {
            profile.SetEnrollmentDate(date, _currentUser.UserId);
            checklist?.ChangeEnrollmentDate(date.Value);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(partyId, checklist is null
                ? "Đã cập nhật ngày nhập học."
                : "Đã cập nhật ngày nhập học và tính lại hạn nộp các hạng mục hồ sơ.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
    }

    // =====================================================================
    // MỐC TIẾN ĐỘ HỒ SƠ & TRẠNG THÁI HỌC VIÊN (migration 0039)
    // =====================================================================

    public async Task<Result<Guid>> ChangeDossierMilestoneAsync(Guid partyId, ChangeDossierMilestoneRequest request, CancellationToken cancellationToken = default)
    {
        var scopeError = await EnsureStudentScopeAsync(partyId, cancellationToken);
        if (scopeError is not null) return scopeError;
        return await ChangeMilestoneCoreAsync(partyId, request.MilestoneItemId, request.Note, cancellationToken);
    }

    public async Task<Result<BulkOperationResultDto>> BulkChangeDossierMilestoneAsync(BulkChangeDossierMilestoneRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await EnsureAnyScopeAsync(PermissionStudentManage, cancellationToken);
        if (denied is not null)
            return Result<BulkOperationResultDto>.Fail(denied.ErrorCode!, denied.Message!);

        var partyIds = (request.PartyIds ?? new List<Guid>()).Where(x => x != Guid.Empty).Distinct().ToList();
        if (partyIds.Count == 0)
            return Result<BulkOperationResultDto>.Fail("VALIDATION_ERROR", "Vui lòng chọn ít nhất một học viên.");
        if (partyIds.Count > 500)
            return Result<BulkOperationResultDto>.Fail("BATCH_TOO_LARGE", "Mỗi lần cập nhật tối đa 500 học viên.");

        var summary = new BulkOperationResultDto { Total = partyIds.Count };
        foreach (var partyId in partyIds)
        {
            var scopeError = await EnsureStudentScopeAsync(partyId, cancellationToken);
            var row = scopeError ?? await ChangeMilestoneCoreAsync(partyId, request.MilestoneItemId, request.Note, cancellationToken);
            summary.Results.Add(new BulkOperationRowResultDto
            {
                PartyId = partyId,
                Success = row.Success,
                ErrorCode = row.ErrorCode,
                Message = row.Success ? "Đã chuyển mốc." : row.Message
            });
        }

        summary.Succeeded = summary.Results.Count(r => r.Success);
        summary.Failed = summary.Total - summary.Succeeded;
        return Result<BulkOperationResultDto>.Ok(summary, $"Đã chuyển mốc cho {summary.Succeeded}/{summary.Total} học viên.");
    }

    public async Task<Result<Guid>> ChangeTrainingStatusAsync(Guid partyId, ChangeTrainingStatusRequest request, CancellationToken cancellationToken = default)
    {
        var scopeError = await EnsureStudentScopeAsync(partyId, cancellationToken);
        if (scopeError is not null) return scopeError;

        var item = await FindCatalogItemAsync(request.TrainingStatusItemId, TrainingStatusCatalogCode, cancellationToken);
        if (item is null)
            return Result<Guid>.Fail("INVALID_REFERENCE_DATA", "Trạng thái học viên không hợp lệ hoặc đã ngừng sử dụng.");

        var profile = await _context.StudentProfiles.FirstAsync(p => p.PartyId == partyId && !p.IsDeleted, cancellationToken);
        profile.SetTrainingStatus(item.Value.Id, _currentUser.UserId);
        await _context.SaveChangesAsync(cancellationToken);
        return Result<Guid>.Ok(partyId, $"Đã cập nhật trạng thái học viên: {item.Value.Name}.");
    }

    public async Task<Result<Guid>> AttachItemDocumentAsync(Guid itemId, IStudentDocumentUpload file, CancellationToken cancellationToken = default)
    {
        if (_studentWriteService is null)
            return Result<Guid>.Fail("NOT_SUPPORTED", "Chưa cấu hình dịch vụ lưu trữ tài liệu.");

        var item = await _context.StudentChecklistItems.FirstOrDefaultAsync(i => i.Id == itemId, cancellationToken);
        if (item is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hạng mục hồ sơ.");

        var checklist = await _context.StudentChecklists.FirstOrDefaultAsync(c => c.Id == item.StudentChecklistId, cancellationToken);
        if (checklist is null || checklist.Status != StudentChecklist.StatusActive)
            return Result<Guid>.Fail("CHECKLIST_CLOSED", "Checklist của học viên đã đóng, không thể cập nhật.");

        var scopeError = await EnsureStudentScopeAsync(checklist.PartyId, cancellationToken);
        if (scopeError is not null) return scopeError;

        // Tái sử dụng luồng tải tài liệu học viên: kiểm tra định dạng/chữ ký tệp, lưu trữ, liên kết, nhật ký.
        var upload = await _studentWriteService.UploadDocumentsAsync(checklist.PartyId, new[] { file }, cancellationToken);
        if (!upload.Success || upload.Data is null || upload.Data.Count == 0)
            return Result<Guid>.Fail(upload.ErrorCode ?? "INVALID_FILE", upload.Message ?? "Không tải được tệp.");

        var documentId = upload.Data[0].DocumentId;
        try
        {
            item.AttachDocument(documentId, _currentUser.UserId, TodayLocal);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(documentId, "Đã đính kèm bản scan cho hạng mục.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
    }

    private async Task<Result<Guid>> ChangeMilestoneCoreAsync(Guid partyId, Guid milestoneItemId, string? note, CancellationToken cancellationToken)
    {
        var target = await FindCatalogItemAsync(milestoneItemId, MilestoneCatalogCode, cancellationToken);
        if (target is null)
            return Result<Guid>.Fail("INVALID_REFERENCE_DATA", "Mốc tiến độ không hợp lệ hoặc đã ngừng sử dụng.");

        var profile = await _context.StudentProfiles.FirstOrDefaultAsync(p => p.PartyId == partyId && !p.IsDeleted, cancellationToken);
        if (profile is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ học viên.");

        int? fromOrder = null;
        if (profile.DossierMilestoneItemId.HasValue)
        {
            var currentId = profile.DossierMilestoneItemId.Value;
            fromOrder = await _context.MasterDataItems
                .Where(i => i.Id == currentId)
                .Select(i => (int?)i.DisplayOrder)
                .FirstOrDefaultAsync(cancellationToken);
        }

        // G06 (SHD-KR-HS-01): không chuyển TIẾN sang "Nộp trường" trở đi khi chưa xác định nguồn tài chính bảo lãnh.
        var isForward = !fromOrder.HasValue || target.Value.Order > fromOrder.Value;
        if (isForward)
        {
            var gateOrder = await _context.MasterDataItems
                .Where(i => i.Code == SponsorGateMilestoneCode && i.Catalog != null && i.Catalog.Code == MilestoneCatalogCode)
                .Select(i => (int?)i.DisplayOrder)
                .FirstOrDefaultAsync(cancellationToken);
            if (gateOrder.HasValue && target.Value.Order >= gateOrder.Value
                && !await IsSchoolSponsorIdentifiedAsync(partyId, cancellationToken))
            {
                return Result<Guid>.Fail("SPONSOR_NOT_IDENTIFIED",
                    "Chưa xác định nguồn tài chính bảo lãnh cho hồ sơ trường (người bảo lãnh và nguồn thu nhập/nghề nghiệp). " +
                    "Vui lòng cập nhật mục Tài chính bảo lãnh trước khi chuyển sang giai đoạn nộp trường.");
            }
        }

        try
        {
            var history = profile.ChangeDossierMilestone(target.Value.Id, target.Value.Order, fromOrder, note, _currentUser.UserId);
            _context.StudentDossierMilestoneHistories.Add(history);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(partyId, $"Đã chuyển mốc tiến độ: {target.Value.Name}.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ConcurrencyConflict();
        }
    }

    /// <summary>Mốc bắt đầu yêu cầu đã xác định nguồn tài chính bảo lãnh (G06).</summary>
    public const string SponsorGateMilestoneCode = "NOP_TRUONG";

    private async Task<bool> IsSchoolSponsorIdentifiedAsync(Guid partyId, CancellationToken cancellationToken)
    {
        var row = await (
            from sf in _context.StudentSponsorshipFiles
            where sf.PartyId == partyId && !sf.IsDeleted && sf.Purpose == StudentSponsorshipFile.PurposeSchool
            join fm in _context.StudentFamilyMembers.Where(f => !f.IsDeleted) on sf.SponsorFamilyMemberId equals fm.Id into fmj
            from fm in fmj.DefaultIfEmpty()
            select new
            {
                HasSponsor = fm != null || (sf.SponsorName != null && sf.SponsorName != ""),
                IncomeSource = sf.IncomeSource ?? (fm != null ? fm.Occupation : null)
            })
            .FirstOrDefaultAsync(cancellationToken);
        return row is not null && StudentSponsorshipFile.IsSponsorIdentified(row.HasSponsor, row.IncomeSource);
    }

    private async Task<(Guid Id, string Name, int Order)?> FindCatalogItemAsync(Guid itemId, string catalogCode, CancellationToken cancellationToken)
    {
        if (itemId == Guid.Empty)
            return null;

        var item = await _context.MasterDataItems
            .Where(i => i.Id == itemId && i.IsActive && i.Catalog != null && i.Catalog.Code == catalogCode)
            .Select(i => new { i.Id, i.Name, i.DisplayOrder })
            .FirstOrDefaultAsync(cancellationToken);
        return item is null ? null : (item.Id, item.Name, item.DisplayOrder);
    }

    // =====================================================================
    // HELPERS
    // =====================================================================

    private async Task<Result<Guid>> ApplyCoreAsync(
        Guid partyId,
        Guid? templateId,
        DateOnly? requestedEnrollmentDate,
        bool overrideEnrollmentDate,
        CancellationToken cancellationToken)
    {
        var profile = await _context.StudentProfiles.FirstOrDefaultAsync(p => p.PartyId == partyId && !p.IsDeleted, cancellationToken);
        if (profile is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ học viên.");

        if (!await HasScopePermissionAsync(PermissionStudentManage, profile.LegalEntityId, profile.BusinessUnitId, profile.BranchId, cancellationToken))
            return Result<Guid>.Fail("FORBIDDEN", "Bạn không có quyền cập nhật hồ sơ học viên này.");

        if (await _context.StudentChecklists.AnyAsync(c => c.PartyId == partyId && c.Status == StudentChecklist.StatusActive, cancellationToken))
            return Result<Guid>.Fail("CHECKLIST_ALREADY_APPLIED", "Học viên đã có checklist hồ sơ đang áp dụng.");

        var enrollmentDate = overrideEnrollmentDate
            ? requestedEnrollmentDate ?? profile.EnrollmentDate
            : profile.EnrollmentDate ?? requestedEnrollmentDate;
        enrollmentDate ??= DateOnly.FromDateTime(profile.CreatedAtUtc.AddHours(7));

        ChecklistTemplate? template;
        if (templateId.HasValue)
        {
            template = await LoadTemplateAsync(templateId.Value, cancellationToken);
            if (template is null)
                return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy bộ checklist.");
            if (template.LegalEntityId.HasValue && template.LegalEntityId != profile.LegalEntityId)
                return Result<Guid>.Fail("TEMPLATE_SCOPE_MISMATCH", $"Bộ checklist '{template.Name}' không áp dụng cho pháp nhân của học viên.");
        }
        else
        {
            var date = enrollmentDate.Value;
            var candidates = await _context.ChecklistTemplates
                .Where(t => !t.IsDeleted
                            && t.Status == ChecklistTemplateStatus.Published
                            && t.EffectiveFrom <= date
                            && (t.EffectiveTo == null || t.EffectiveTo >= date)
                            && (t.LegalEntityId == null || t.LegalEntityId == profile.LegalEntityId))
                .Select(t => new { t.Id, t.LegalEntityId, t.Name })
                .ToListAsync(cancellationToken);

            // Ưu tiên bộ dành riêng cho pháp nhân của học viên.
            var preferred = candidates.Any(c => c.LegalEntityId.HasValue)
                ? candidates.Where(c => c.LegalEntityId.HasValue).ToList()
                : candidates;

            if (preferred.Count == 0)
                return Result<Guid>.Fail("NO_APPLICABLE_TEMPLATE",
                    $"Không có bộ checklist nào đã ban hành và có hiệu lực tại ngày nhập học {date:dd/MM/yyyy}.");
            if (preferred.Count > 1)
                return Result<Guid>.Fail("MULTIPLE_APPLICABLE_TEMPLATES",
                    "Có nhiều bộ checklist cùng hiệu lực: " + string.Join(", ", preferred.Select(p => p.Name)) + ". Vui lòng chọn bộ cần áp.");

            template = await LoadTemplateAsync(preferred[0].Id, cancellationToken);
            if (template is null)
                return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy bộ checklist.");
        }

        try
        {
            if (profile.EnrollmentDate != enrollmentDate)
                profile.SetEnrollmentDate(enrollmentDate, _currentUser.UserId);

            var checklist = StudentChecklist.ApplyFrom(template, partyId, enrollmentDate.Value, _currentUser.UserId);
            _context.StudentChecklists.Add(checklist);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(checklist.Id, $"Đã áp '{template.Name}' (phiên bản {template.VersionNo}).");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateException)
        {
            // Unique index UX_Std_StudentChecklists_ActiveParty: request song song đã áp trước.
            return Result<Guid>.Fail("CHECKLIST_ALREADY_APPLIED", "Học viên đã có checklist hồ sơ đang áp dụng.");
        }
    }

    private static void ApplyRequest(ChecklistTemplate template, SaveChecklistTemplateRequest request)
    {
        var effectiveFrom = ToDateOnly(request.EffectiveFrom)
            ?? throw new BusinessRuleViolationException("VALIDATION_ERROR", "Vui lòng nhập ngày bắt đầu hiệu lực.");

        template.SetHeader(
            request.Name,
            string.IsNullOrWhiteSpace(request.MarketCode) ? "KOREA" : request.MarketCode,
            request.LegalEntityId,
            request.Description,
            request.SourceDocument,
            effectiveFrom,
            ToDateOnly(request.EffectiveTo),
            null);

        template.ReplaceDefinition(
            (request.Stages ?? new()).Select(s => new ChecklistTemplate.StageDefinition(
                s.Code ?? string.Empty, s.Name ?? string.Empty, s.Description, s.DisplayOrder, s.StartOffsetDays, s.DueOffsetDays)).ToList(),
            (request.Items ?? new()).Select(i => new ChecklistTemplate.ItemDefinition(
                i.StageCode ?? string.Empty, i.DocumentCode ?? string.Empty, i.DocumentName ?? string.Empty, i.Requirement,
                (i.RequirementLevel ?? string.Empty).Trim(), (i.SubmissionTiming ?? string.Empty).Trim(),
                i.DueOffsetDays, i.ValidityDays, i.FileNamePattern, i.DisplayOrder)).ToList());
    }

    private Task<ChecklistTemplate?> LoadTemplateAsync(Guid id, CancellationToken cancellationToken) =>
        _context.ChecklistTemplates
            .Include(t => t.Stages)
            .Include(t => t.Items)
            .FirstOrDefaultAsync(t => t.Id == id && !t.IsDeleted, cancellationToken);

    private async Task<Result<Guid>?> ValidateLegalEntityAsync(Guid? legalEntityId, CancellationToken cancellationToken)
    {
        if (!legalEntityId.HasValue)
            return null;

        var exists = await _context.LegalEntities.AnyAsync(le => le.Id == legalEntityId.Value, cancellationToken);
        return exists ? null : Result<Guid>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân áp dụng không tồn tại.");
    }

    private async Task<Result<Guid>?> EnsureAnyScopeAsync(string permissionCode, CancellationToken cancellationToken)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<Guid>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (!await _permissionResolver.HasAnyScopePermissionAsync(_currentUser.UserId.Value, permissionCode, cancellationToken))
            return Result<Guid>.Fail("FORBIDDEN", $"Bạn không có quyền thực hiện thao tác này ({permissionCode}).");
        return null;
    }

    private async Task<Result<Guid>?> EnsureStudentScopeAsync(Guid partyId, CancellationToken cancellationToken)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<Guid>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var scope = await _context.StudentProfiles
            .Where(p => p.PartyId == partyId && !p.IsDeleted)
            .Select(p => new { p.LegalEntityId, p.BusinessUnitId, p.BranchId })
            .FirstOrDefaultAsync(cancellationToken);
        if (scope is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ học viên.");

        if (!await HasScopePermissionAsync(PermissionStudentManage, scope.LegalEntityId, scope.BusinessUnitId, scope.BranchId, cancellationToken))
            return Result<Guid>.Fail("FORBIDDEN", "Bạn không có quyền cập nhật hồ sơ học viên này.");
        return null;
    }

    private async Task<bool> HasScopePermissionAsync(
        string permissionCode, Guid legalEntityId, Guid? businessUnitId, Guid? branchId, CancellationToken cancellationToken)
    {
        if (!_currentUser.UserId.HasValue)
            return false;

        var userId = _currentUser.UserId.Value;
        if (await _permissionResolver.HasGlobalPermissionAsync(userId, permissionCode, cancellationToken))
            return true;

        return await _permissionResolver.HasPermissionAsync(userId, permissionCode, legalEntityId, businessUnitId, branchId, cancellationToken);
    }

    private static Result<Guid> ConcurrencyConflict() =>
        Result<Guid>.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đã được người khác cập nhật. Vui lòng tải lại trước khi lưu.");

    private static DateOnly? ToDateOnly(DateTime? value) =>
        value.HasValue ? DateOnly.FromDateTime(value.Value.Kind == DateTimeKind.Utc ? value.Value.AddHours(7) : value.Value) : null;

    private static bool RowVersionMatches(byte[]? current, string? requestedBase64)
    {
        if (string.IsNullOrWhiteSpace(requestedBase64) || current is null || current.Length == 0)
            return false;

        try
        {
            return Convert.FromBase64String(requestedBase64).AsSpan().SequenceEqual(current);
        }
        catch (FormatException)
        {
            return false;
        }
    }
}
