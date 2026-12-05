using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.Hrm.Offboarding;

/// <summary>
/// E5 — hồ sơ nghỉ việc (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md): nhân viên tự tạo đơn → chuỗi duyệt → ghi nhận nghỉ việc vào hồ sơ;
/// HR tạo trực tiếp (không qua duyệt).
/// </summary>
public interface IOffboardingService
{
    // Nhân viên tự phục vụ
    Task<Result<MyOffboardingContextDto>> GetMyContextAsync(CancellationToken ct = default);
    Task<Result<OffboardingCaseDto>> SaveMyAsync(Guid? caseId, SaveMyOffboardingRequest request, CancellationToken ct = default);
    Task<Result> WithdrawMyAsync(Guid caseId, string? reason, CancellationToken ct = default);
    Task<Result> AttachLetterAsync(Guid caseId, IUploadedFile file, CancellationToken ct = default);
    Task<Result<DownloadedFile>> GetLetterAsync(Guid caseId, CancellationToken ct = default);

    // Người duyệt / HR
    Task<Result<List<OffboardingListItemDto>>> GetInboxAsync(CancellationToken ct = default);
    Task<Result<OffboardingCaseDto>> GetAsync(Guid caseId, CancellationToken ct = default);
    Task<Result<OffboardingCaseDto>> ApproveAsync(Guid caseId, DecideOffboardingRequest request, CancellationToken ct = default);
    Task<Result> RejectAsync(Guid caseId, DecideOffboardingRequest request, CancellationToken ct = default);
    Task<Result<OffboardingCaseDto>> CreateDirectAsync(CreateOffboardingDirectRequest request, CancellationToken ct = default);
    /// <summary>Một dòng nhập Excel: cùng luồng HR tạo trực tiếp nhưng kiểm quyền hrm.offboarding.import (Rule 40 — độc lập với .manage).</summary>
    Task<Result<OffboardingCaseDto>> CreateFromImportAsync(CreateOffboardingDirectRequest request, CancellationToken ct = default);
    Task<Result<PagedResult<OffboardingListItemDto>>> ListAsync(OffboardingListQuery query, CancellationToken ct = default);
    Task<Result<List<OffboardingReasonOptionDto>>> GetReasonsAsync(Guid legalEntityId, bool voluntaryOnly, CancellationToken ct = default);
    /// <summary>Lý do nghỉ theo pháp nhân của quan hệ lao động đang hiệu lực của nhân sự (hộp HR ghi nhận nghỉ việc).</summary>
    Task<Result<List<OffboardingReasonOptionDto>>> GetReasonsForEmployeeAsync(Guid employeeId, CancellationToken ct = default);

    // E5.2
    /// <summary>Hủy nghỉ việc đã ghi nhận (trước ngày làm việc cuối): trả lại phân công / HĐ / gói lương / tài khoản theo ảnh chụp.</summary>
    Task<Result<OffboardingCaseDto>> CancelRecordedAsync(Guid caseId, CancelOffboardingRequest request, CancellationToken ct = default);
    /// <summary>HR đổi người duyệt cho một bước chưa xử lý.</summary>
    Task<Result<OffboardingCaseDto>> ReassignAsync(Guid caseId, ReassignApprovalRequest request, CancellationToken ct = default);
}

public class OffboardingService : IOffboardingService
{
    public const string SelfPermission = "hrm.self.offboarding.create";
    public const string ViewPermission = "hrm.offboarding.view";
    public const string ManagePermission = "hrm.offboarding.manage";
    public const string ApprovePermission = "hrm.offboarding.approve";
    public const string ImportPermission = "hrm.offboarding.import";
    public const string NumberPattern = "{LE}/{YYYY}/NV-{SEQ:4}";
    private const string EntityType = "HrmOffboardingCase";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IApprovalChainService _chains;
    private readonly IEmployeeWriteService _employees;
    private readonly IEmailQueue _email;
    private readonly IDocumentStorageService? _storage;
    private readonly IHrActionService? _hrActions;
    private readonly IOffboardingReadService _read;
    private readonly ExitInterviewIssuer _exitInterviews;

    private readonly ShdOneErp.Application.Modules.Identity.Accounts.IUserAccountLockService _accountLocks;

    public OffboardingService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IApprovalChainService chains, IEmployeeWriteService employees, IEmailQueue email, IOffboardingReadService read,
        IDocumentStorageService? storage = null, IHrActionService? hrActions = null,
        ShdOneErp.Application.Modules.Identity.Accounts.IUserAccountLockService? accountLocks = null)
    {
        _accountLocks = accountLocks ?? ShdOneErp.Application.Modules.Identity.Accounts.UserAccountLockService.WithoutCache(context);
        _hrActions = hrActions;
        _read = read;
        _exitInterviews = new ExitInterviewIssuer(context, email);
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _chains = chains;
        _employees = employees;
        _email = email;
        _storage = storage;
    }

    private Guid? UserId => _currentUser.UserId;
    private static DateTime Today => DateTime.UtcNow.Date;

    // =====================================================================================
    // Nhân viên tự phục vụ
    // =====================================================================================

    public async Task<Result<MyOffboardingContextDto>> GetMyContextAsync(CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<MyOffboardingContextDto>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var me = await _read.GetMyContextAsync(UserId.Value, ct);
        if (me == null) return Result<MyOffboardingContextDto>.Ok(new MyOffboardingContextDto { HasEmployeeProfile = false });

        var dto = new MyOffboardingContextDto
        {
            HasEmployeeProfile = true, EmployeeId = me.EmployeeId, EmployeeCode = me.EmployeeCode, EmployeeName = me.EmployeeName,
            IsEmployed = me.Employment != null,
        };
        if (me.Employment is { } info)
        {
            dto.EmployeeName = info.EmployeeName; dto.PositionName = info.PositionName; dto.Department = info.Department;
            dto.LegalEntityName = info.LegalEntityName; dto.ManagerName = info.ManagerName; dto.JoinedDate = info.JoinedDate;
            dto.ManagerEmployeeId = info.ManagerEmployeeId; dto.ManagerEmployeeCode = info.ManagerEmployeeCode;
            dto.CurrentContractTypeName = info.CurrentContractTypeName; dto.CurrentContractTo = info.CurrentContractTo;
            dto.Reasons = (await _read.GetReasonOptionsAsync(info.LegalEntityId, voluntaryOnly: true, ct)).ToList();
            var preview = await _chains.ResolveAsync(OffboardingCase.ProcessCode, me.EmployeeId, info.EmploymentId, info.LegalEntityId, ct);
            if (preview.Success) dto.ApprovalPreview = preview.Data!;
        }
        var open = me.Cases.FirstOrDefault(c => OffboardingStatuses.Open.Contains(c.Status));
        if (open != null) dto.OpenCase = await DtoAsync(open.Id, ct);
        dto.History = me.Cases.Where(c => c.Id != open?.Id).ToList();
        return Result<MyOffboardingContextDto>.Ok(dto);
    }

    public async Task<Result<OffboardingCaseDto>> SaveMyAsync(Guid? caseId, SaveMyOffboardingRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Fail<OffboardingCaseDto>("UNAUTHORIZED", "Không xác định được người dùng.");
        if (!await _permissions.HasAnyScopePermissionAsync(UserId.Value, SelfPermission, ct))
            return Fail<OffboardingCaseDto>("FORBIDDEN", "Tài khoản chưa được cấp quyền tạo đơn nghỉ việc.");
        var me = await MyEmployeeAsync(ct);
        if (me == null) return Fail<OffboardingCaseDto>("NO_EMPLOYEE_PROFILE", "Tài khoản của bạn chưa được gắn với hồ sơ nhân sự. Hãy liên hệ Phòng Nhân sự.");
        var employment = await CurrentEmploymentAsync(me.Id, ct);
        if (employment == null) return Fail<OffboardingCaseDto>("NOT_EMPLOYED", "Bạn không còn quan hệ lao động đang hiệu lực.");

        var reason = await ReasonAsync(request.TerminationReasonId, employment.LegalEntityId, ct);
        if (reason == null) return Fail<OffboardingCaseDto>("REASON_NOT_FOUND", "Hãy chọn lý do nghỉ việc.");
        if (reason.Value.Nature != "Voluntary") return Fail<OffboardingCaseDto>("REASON_NOT_ALLOWED", "Đơn tự nộp chỉ chọn được lý do thuộc nhóm Tự nguyện.");
        var check = ValidateDates(Today, request.RequestedLastDay.Date, employment);
        if (check != null) return Fail<OffboardingCaseDto>(check.Value.Code, check.Value.Message);

        OffboardingCase entity;
        if (caseId.HasValue)
        {
            var found = await _context.OffboardingCases.FirstOrDefaultAsync(c => c.Id == caseId && c.EmployeeId == me.Id, ct);
            if (found == null) return Fail<OffboardingCaseDto>("NOT_FOUND", "Không tìm thấy đơn nghỉ việc.");
            if (!RowVersionMatches(found.RowVersion, request.RowVersionBase64))
                return Fail<OffboardingCaseDto>("CONCURRENCY_CONFLICT", "Đơn vừa được cập nhật ở nơi khác. Vui lòng tải lại.");
            try
            {
                found.UpdateDraft(Today, request.RequestedLastDay, reason.Value.Id, request.ReasonNote, reason.Value.DefaultRehire, reason.Value.RequiresExitInterview);
            }
            catch (BusinessRuleViolationException ex) { return Fail<OffboardingCaseDto>(ex.Code, ex.Message); }
            entity = found;
        }
        else
        {
            if (await HasOpenCaseAsync(employment.Id, ct))
                return Fail<OffboardingCaseDto>("OPEN_CASE_EXISTS", "Bạn đang có một đơn nghỉ việc chưa xử lý xong.");
            entity = new OffboardingCase(await NextNumberAsync(employment.LegalEntityId, ct), employment.LegalEntityId, me.Id, employment.Id,
                OffboardingChannels.SelfService, Today, request.RequestedLastDay, reason.Value.Id, request.ReasonNote,
                reason.Value.DefaultRehire, reason.Value.RequiresExitInterview, UserId);
            _context.OffboardingCases.Add(entity);
        }

        if (request.Submit)
        {
            var submitted = await SubmitAsync(entity, me.Id, ct);
            if (submitted != null) return Fail<OffboardingCaseDto>(submitted.Value.Code, submitted.Value.Message);
        }
        await _context.SaveChangesAsync(ct);
        return Result<OffboardingCaseDto>.Ok(await DtoAsync(entity.Id, ct), request.Submit ? "Đã gửi đơn nghỉ việc." : "Đã lưu nháp đơn nghỉ việc.");
    }

    /// <summary>Giải người duyệt, tạo các bước, kích hoạt bước đầu tiên cần duyệt (bước bỏ qua được đánh dấu luôn).</summary>
    private async Task<(string Code, string Message)?> SubmitAsync(OffboardingCase entity, Guid employeeId, CancellationToken ct)
    {
        var resolved = await _chains.ResolveAsync(OffboardingCase.ProcessCode, employeeId, entity.EmploymentId, entity.LegalEntityId, ct);
        if (!resolved.Success) return (resolved.ErrorCode!, resolved.Message!);
        var tasks = resolved.Data!.Select(r => new ApprovalTask(OffboardingCase.ProcessCode, entity.Id, entity.LegalEntityId, r.StepNo, r.StepName,
            r.ApproverType, r.ApproverUserId, r.ApproverPermission, r.ApproverDisplay, r.CanAdjustOutcome, r.DueDays, r.Note)).ToList();
        foreach (var t in tasks.Where((_, i) => resolved.Data![i].Skipped)) t.Skip(t.Note ?? "Bỏ qua.");
        var first = tasks.FirstOrDefault(t => t.Status == ApprovalTaskStatuses.Waiting);
        if (first == null) return ("APPROVAL_CHAIN_EMPTY", "Không có bước duyệt nào cần thực hiện — hãy kiểm tra thiết lập quy trình duyệt.");
        _context.ApprovalTasks.AddRange(tasks);
        try { entity.Submit(UserId!.Value, first.StepNo, null); }
        catch (BusinessRuleViolationException ex) { return (ex.Code, ex.Message); }
        first.Activate();
        await NotifyApproversAsync(entity, first, ct);
        return null;
    }

    public async Task<Result> WithdrawMyAsync(Guid caseId, string? reason, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var me = await MyEmployeeAsync(ct);
        var entity = me == null ? null : await _context.OffboardingCases.FirstOrDefaultAsync(c => c.Id == caseId && c.EmployeeId == me.Id, ct);
        if (entity == null) return Result.Fail("NOT_FOUND", "Không tìm thấy đơn nghỉ việc.");
        var active = await ActiveTaskAsync(entity, ct);
        try { entity.Withdraw(UserId.Value, reason); }
        catch (BusinessRuleViolationException ex) { return Result.Fail(ex.Code, ex.Message); }
        foreach (var t in await TasksAsync(entity.Id, tracked: true, ct)) t.Cancel();
        if (active != null)
            await NotifyTaskRecipientsAsync(entity, active, new EmailContent($"Đơn nghỉ việc {entity.CaseNumber} đã được rút",
                $"<p>{EmailLayout.Encode(await EmployeeNameAsync(entity.EmployeeId, ct))} đã rút đơn nghỉ việc. Bạn không cần duyệt đơn này nữa.</p>",
                "OFFBOARDING_WITHDRAWN", EntityType, entity.Id), ct);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã rút đơn nghỉ việc.");
    }

    public async Task<Result> AttachLetterAsync(Guid caseId, IUploadedFile file, CancellationToken ct = default)
    {
        if (_storage == null) return Result.Fail("STORAGE_UNAVAILABLE", "Chưa cấu hình lưu file.");
        var entity = await _context.OffboardingCases.FirstOrDefaultAsync(c => c.Id == caseId, ct);
        if (entity == null) return Result.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nghỉ việc.");
        var isOwner = await IsRequesterAsync(entity, ct);
        if (!(isOwner && entity.Status is OffboardingStatuses.Draft or OffboardingStatuses.InApproval)
            && !await CanAtAsync(ManagePermission, entity.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", "Bạn không được đính kèm file cho hồ sơ này.");
        if (file.Length <= 0 || file.Length > 10 * 1024 * 1024) return Result.Fail("INVALID_FILE_SIZE", "File phải nhỏ hơn 10 MB.");
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext is not (".pdf" or ".jpg" or ".jpeg" or ".png")) return Result.Fail("INVALID_FILE_TYPE", "Chỉ nhận file PDF, JPG hoặc PNG.");
        var partyId = await _context.Employees.AsNoTracking().Where(e => e.Id == entity.EmployeeId).Select(e => e.PartyId).FirstAsync(ct);
        await using var stream = file.OpenReadStream();
        var stored = await _storage.StoreDocumentAsync(stream, file.FileName, file.ContentType, DataClassification.Confidential, entity.LegalEntityId,
            UserId!.Value, partyId, "ResignationLetter", ct);
        entity.AttachLetter(stored.DocumentId, file.FileName);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã đính kèm đơn.");
    }

    public async Task<Result<DownloadedFile>> GetLetterAsync(Guid caseId, CancellationToken ct = default)
    {
        var entity = await _context.OffboardingCases.AsNoTracking().FirstOrDefaultAsync(c => c.Id == caseId, ct);
        if (entity?.LetterDocumentId == null || _storage == null) return Result<DownloadedFile>.Fail("NOT_FOUND", "Hồ sơ chưa có file đơn.");
        if (!await CanViewAsync(entity, ct)) return Result<DownloadedFile>.Fail("FORBIDDEN", "Bạn không được xem hồ sơ này.");
        var stream = await _storage.GetDocumentStreamAsync(entity.LetterDocumentId.Value, UserId!.Value, ct);
        if (stream == null) return Result<DownloadedFile>.Fail("NOT_FOUND", "Không đọc được file.");
        var name = entity.LetterFileName ?? "don-nghi-viec.pdf";
        return Result<DownloadedFile>.Ok(new DownloadedFile
        {
            Content = stream, FileName = name,
            ContentType = Path.GetExtension(name).ToLowerInvariant() switch { ".png" => "image/png", ".jpg" or ".jpeg" => "image/jpeg", _ => "application/pdf" },
        });
    }

    // =====================================================================================
    // Duyệt
    // =====================================================================================

    public async Task<Result<List<OffboardingListItemDto>>> GetInboxAsync(CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<List<OffboardingListItemDto>>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var scope = await LegalEntityScope.ForAsync(_permissions, UserId, ApprovePermission, ct);
        // SP: bước đang chờ giao đích danh cho tôi, hoặc giao "theo quyền" tại pháp nhân tôi có quyền duyệt; bỏ đơn của chính tôi
        return Result<List<OffboardingListItemDto>>.Ok((await _read.GetInboxAsync(UserId.Value, ApprovePermission, scope, ct)).ToList());
    }

    public async Task<Result<OffboardingCaseDto>> GetAsync(Guid caseId, CancellationToken ct = default)
    {
        var row = await _read.GetByIdAsync(caseId, ct);
        if (row == null) return Fail<OffboardingCaseDto>("NOT_FOUND", "Không tìm thấy hồ sơ nghỉ việc.");
        if (!await CanViewAsync(row, ct)) return Fail<OffboardingCaseDto>("FORBIDDEN", "Bạn không được xem hồ sơ này.");
        return Result<OffboardingCaseDto>.Ok(await BuildDtoAsync(row, ct));
    }

    public async Task<Result<OffboardingCaseDto>> ApproveAsync(Guid caseId, DecideOffboardingRequest request, CancellationToken ct = default)
    {
        var (entity, task, error) = await LoadForDecisionAsync(caseId, request.RowVersionBase64, ct);
        if (error != null) return Fail<OffboardingCaseDto>(error.Value.Code, error.Value.Message);

        if (task!.CanAdjustOutcome)
        {
            try
            {
                if (request.ApprovedLastDay.HasValue) entity!.SetApprovedLastDay(request.ApprovedLastDay.Value);
                if (request.RehireEligible.HasValue) entity!.SetRehireEligible(request.RehireEligible.Value);
                if (request.ExitInterviewRequired.HasValue)
                {
                    if (!request.ExitInterviewRequired.Value && string.IsNullOrWhiteSpace(request.ExitInterviewWaiverReason) && entity!.ExitInterviewRequired)
                        return Fail<OffboardingCaseDto>("WAIVER_REASON_REQUIRED", "Hãy ghi lý do miễn phỏng vấn nghỉ việc.");
                    entity!.SetExitInterview(request.ExitInterviewRequired.Value, request.ExitInterviewWaiverReason);
                }
            }
            catch (BusinessRuleViolationException ex) { return Fail<OffboardingCaseDto>(ex.Code, ex.Message); }
            var employment = await _context.Employments.AsNoTracking().FirstAsync(m => m.Id == entity!.EmploymentId, ct);
            var dateCheck = ValidateDates(entity!.SubmittedDate, entity.LastDay, employment);
            if (dateCheck != null) return Fail<OffboardingCaseDto>(dateCheck.Value.Code, dateCheck.Value.Message);
        }

        var tasks = await TasksAsync(entity!.Id, tracked: true, ct);
        var next = tasks.Where(t => t.StepNo > task.StepNo && t.Status == ApprovalTaskStatuses.Waiting).OrderBy(t => t.StepNo).FirstOrDefault();
        if (next == null)
        {
            // Bước cuối: phải chốt thời điểm khóa tài khoản (PO: HR chọn mỗi lần) — kiểm tra trước khi ghi gì
            var lockMode = await ResolveLockModeAsync(entity, request.AccountLockMode, ct);
            if (lockMode.Error != null)
            {
                _context.ChangeTracker.Clear();
                return Fail<OffboardingCaseDto>("ACCOUNT_LOCK_MODE_REQUIRED", lockMode.Error);
            }
            var done = await AtomicAsync(async () =>
            {
                task.Decide(UserId!.Value, approve: true, request.Comment);
                var recorded = await RecordAsync(entity, lockMode.Mode!, request.Comment, ct);
                if (!recorded.Success) return Result<string>.Fail(recorded.ErrorCode!, recorded.Message!);
                return Result<string>.Ok("Đã duyệt xong và ghi nhận nghỉ việc vào hồ sơ nhân sự.");
            }, ct);
            return await AfterCommitAsync(done, entity.Id, ct);
        }

        task.Decide(UserId!.Value, approve: true, request.Comment);
        next.Activate();
        entity.MoveToStep(next.StepNo);
        await NotifyApproversAsync(entity, next, ct);
        await _context.SaveChangesAsync(ct);
        return Result<OffboardingCaseDto>.Ok(await DtoAsync(entity.Id, ct), $"Đã duyệt. Đơn chuyển sang bước \"{next.StepName}\".");
    }

    public async Task<Result> RejectAsync(Guid caseId, DecideOffboardingRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Comment)) return Result.Fail("REJECT_REASON_REQUIRED", "Hãy ghi lý do từ chối.");
        var (entity, task, error) = await LoadForDecisionAsync(caseId, request.RowVersionBase64, ct);
        if (error != null) return Result.Fail(error.Value.Code, error.Value.Message);
        task!.Decide(UserId!.Value, approve: false, request.Comment);
        foreach (var t in await TasksAsync(entity!.Id, tracked: true, ct)) t.Cancel();
        entity.Reject(UserId.Value, request.Comment!);
        await _email.EnqueueToEmployeeAsync(entity.EmployeeId, new EmailContent($"Đơn nghỉ việc {entity.CaseNumber} không được duyệt",
            $"<p>Đơn nghỉ việc của bạn không được duyệt ở bước <b>{EmailLayout.Encode(task.StepName)}</b>.</p>" +
            EmailLayout.Facts(("Lý do", request.Comment)), "OFFBOARDING_REJECTED", EntityType, entity.Id), ct);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã từ chối đơn nghỉ việc.");
    }

    private async Task<(OffboardingCase? Case, ApprovalTask? Task, (string Code, string Message)? Error)> LoadForDecisionAsync(
        Guid caseId, string? rowVersionBase64, CancellationToken ct)
    {
        if (!UserId.HasValue) return (null, null, ("UNAUTHORIZED", "Không xác định được người dùng."));
        var entity = await _context.OffboardingCases.FirstOrDefaultAsync(c => c.Id == caseId, ct);
        if (entity == null) return (null, null, ("NOT_FOUND", "Không tìm thấy hồ sơ nghỉ việc."));
        if (!RowVersionMatches(entity.RowVersion, rowVersionBase64))
            return (null, null, ("CONCURRENCY_CONFLICT", "Hồ sơ vừa được cập nhật. Vui lòng tải lại."));
        if (entity.Status != OffboardingStatuses.InApproval) return (null, null, ("OFFBOARDING_STATUS", "Đơn không còn chờ duyệt."));
        var task = await _context.ApprovalTasks.FirstOrDefaultAsync(t => t.ProcessCode == OffboardingCase.ProcessCode && t.EntityId == entity.Id
            && t.Status == ApprovalTaskStatuses.Pending, ct);
        if (task == null || !await CanDecideAsync(entity, task, ct))
            return (null, null, ("FORBIDDEN", "Bạn không phải người duyệt của bước đang chờ."));
        return (entity, task, null);
    }

    // =====================================================================================
    // HR tạo trực tiếp
    // =====================================================================================

    public Task<Result<OffboardingCaseDto>> CreateDirectAsync(CreateOffboardingDirectRequest request, CancellationToken ct = default)
        => CreateDirectCoreAsync(request, ManagePermission, request.Channel is OffboardingChannels.QuickGrid ? OffboardingChannels.QuickGrid : OffboardingChannels.HrDirect, ct);

    public Task<Result<OffboardingCaseDto>> CreateFromImportAsync(CreateOffboardingDirectRequest request, CancellationToken ct = default)
        => CreateDirectCoreAsync(request, ImportPermission, OffboardingChannels.Import, ct);

    private async Task<Result<OffboardingCaseDto>> CreateDirectCoreAsync(CreateOffboardingDirectRequest request, string permission, string channel,
        CancellationToken ct)
    {
        if (!UserId.HasValue) return Fail<OffboardingCaseDto>("UNAUTHORIZED", "Không xác định được người dùng.");
        var employee = await _context.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == request.EmployeeId, ct);
        if (employee == null) return Fail<OffboardingCaseDto>("NOT_FOUND", "Không tìm thấy nhân sự.");
        var employment = request.EmploymentId.HasValue
            ? await _context.Employments.AsNoTracking().FirstOrDefaultAsync(m => m.Id == request.EmploymentId && m.EmployeeId == employee.Id, ct)
            : await CurrentEmploymentAsync(employee.Id, ct);
        if (employment == null || !employment.IsEffective || employment.IsTerminationScheduled)
            return Fail<OffboardingCaseDto>("NOT_EMPLOYED", "Nhân sự không có quan hệ lao động đang hiệu lực (hoặc đã có ngày nghỉ việc).");
        if (!await CanAtAsync(permission, employment.LegalEntityId, ct))
            return Fail<OffboardingCaseDto>("FORBIDDEN", $"Cần quyền {permission} tại pháp nhân này.");
        if (await HasOpenCaseAsync(employment.Id, ct))
            return Fail<OffboardingCaseDto>("OPEN_CASE_EXISTS", "Nhân sự đang có hồ sơ nghỉ việc chưa xử lý xong — hãy xử lý hồ sơ đó.");
        var reason = await ReasonAsync(request.TerminationReasonId, employment.LegalEntityId, ct);
        if (reason == null) return Fail<OffboardingCaseDto>("REASON_NOT_FOUND", "Hãy chọn lý do nghỉ việc.");
        var submitted = request.SubmittedDate == default ? Today : request.SubmittedDate.Date;
        var check = ValidateDates(submitted, request.LastDay.Date, employment);
        if (check != null) return Fail<OffboardingCaseDto>(check.Value.Code, check.Value.Message);
        var exitRequired = request.ExitInterviewRequired ?? reason.Value.RequiresExitInterview;
        if (!exitRequired && reason.Value.RequiresExitInterview && string.IsNullOrWhiteSpace(request.ExitInterviewWaiverReason))
            return Fail<OffboardingCaseDto>("WAIVER_REASON_REQUIRED", "Lý do này bắt buộc phỏng vấn nghỉ việc — hãy ghi lý do miễn.");

        OffboardingCase entity;
        try
        {
            entity = new OffboardingCase(await NextNumberAsync(employment.LegalEntityId, ct), employment.LegalEntityId, employee.Id, employment.Id,
                channel, submitted, request.LastDay, reason.Value.Id, request.ReasonNote, request.RehireEligible ?? reason.Value.DefaultRehire,
                exitRequired, UserId);
            if (!exitRequired) entity.SetExitInterview(false, request.ExitInterviewWaiverReason);
        }
        catch (BusinessRuleViolationException ex) { return Fail<OffboardingCaseDto>(ex.Code, ex.Message); }

        var lockMode = await ResolveLockModeAsync(entity, request.AccountLockMode, ct);
        if (lockMode.Error != null)
        {
            _context.ChangeTracker.Clear(); // bỏ số hồ sơ đã cấp
            return Fail<OffboardingCaseDto>("ACCOUNT_LOCK_MODE_REQUIRED", lockMode.Error);
        }
        var created = await AtomicAsync(async () =>
        {
            _context.OffboardingCases.Add(entity);
            var recorded = await RecordAsync(entity, lockMode.Mode!, null, ct);
            if (!recorded.Success) return Result<string>.Fail(recorded.ErrorCode!, recorded.Message!);
            return Result<string>.Ok($"Đã ghi nhận nghỉ việc (hồ sơ {entity.CaseNumber}).");
        }, ct);
        return await AfterCommitAsync(created, entity.Id, ct);
    }

    // =====================================================================================
    // Ghi nhận về hồ sơ nhân sự
    // =====================================================================================

    private async Task<(string? Mode, string? Error)> ResolveLockModeAsync(OffboardingCase entity, string? requested, CancellationToken ct)
    {
        var hasUser = await _context.Employees.AsNoTracking().Where(e => e.Id == entity.EmployeeId).Select(e => e.UserId).FirstOrDefaultAsync(ct) != null;
        if (!hasUser) return (AccountLockModes.None, null);
        if (requested is AccountLockModes.Immediate or AccountLockModes.AtLastDay) return (requested, null);
        return (null, "Hãy chọn thời điểm khóa tài khoản đăng nhập: khóa ngay hoặc cuối ngày làm việc cuối.");
    }

    /// <summary>Ghi nhận nghỉ việc vào hồ sơ (dùng luồng nghỉ việc hiện có) + ảnh chụp để hủy nghỉ việc + email.</summary>
    private async Task<Result> RecordAsync(OffboardingCase entity, string lockMode, string? comment, CancellationToken ct)
    {
        // Quyết định có hiệu lực sau ngày làm việc cuối tự hủy TRƯỚC khi chụp trạng thái — "Hủy nghỉ việc" trả về đúng trạng thái
        // ngay trước khi chấm dứt (quyết định đã hủy không tự khôi phục; số lượng ghi trong ảnh chụp để báo cho HR).
        var voided = 0;
        if (_hrActions != null)
            voided = await _hrActions.VoidActionsAfterAsync(entity.EmploymentId, entity.LastDay,
                $"Tự hủy do nghỉ việc từ {entity.LastDay.AddDays(1):dd/MM/yyyy} (hồ sơ {entity.CaseNumber})", ct);
        await _context.SaveChangesAsync(ct);
        var undo = await CaptureUndoAsync(entity, voided, ct);
        try
        {
            entity.SetAccountLockMode(lockMode);
            entity.MarkRecorded(UserId, comment, undo);
        }
        catch (BusinessRuleViolationException ex) { return Result.Fail(ex.Code, ex.Message); }
        if (lockMode == AccountLockModes.Immediate) entity.MarkAccountLocked();
        if (entity.LastDay < Today) entity.MarkLeft();

        var reasonName = await _context.TerminationReasons.AsNoTracking().Where(r => r.Id == entity.TerminationReasonId).Select(r => r.Name).FirstAsync(ct);
        var managerId = await _context.Employees.AsNoTracking().Where(e => e.Id == entity.EmployeeId).Select(e => e.DirectManagerEmployeeId).FirstOrDefaultAsync(ct);
        var name = await EmployeeNameAsync(entity.EmployeeId, ct);
        var facts = EmailLayout.Facts(("Số hồ sơ", entity.CaseNumber), ("Ngày làm việc cuối", entity.LastDay.ToString("dd/MM/yyyy")),
            ("Lý do", reasonName));
        await _email.EnqueueToEmployeeAsync(entity.EmployeeId, new EmailContent($"Nghỉ việc đã được ghi nhận — {entity.CaseNumber}",
            $"<p>Nghỉ việc của bạn đã được ghi nhận.</p>{facts}" +
            (entity.ExitInterviewRequired ? "<p>Phòng Nhân sự sẽ gửi phiếu phỏng vấn nghỉ việc để bạn điền trên hệ thống.</p>" : ""),
            "OFFBOARDING_RECORDED", EntityType, entity.Id), ct);
        if (managerId.HasValue)
            await _email.EnqueueToEmployeeAsync(managerId.Value, new EmailContent($"Nhân sự nghỉ việc: {name}",
                $"<p><b>{EmailLayout.Encode(name)}</b> nghỉ việc.</p>{facts}", "OFFBOARDING_RECORDED_MANAGER", EntityType, entity.Id), ct);

        var result = await _employees.TerminateEmploymentAsync(entity.EmployeeId, new TerminateEmploymentRequest
        {
            EmploymentId = entity.EmploymentId,
            EndDate = entity.LastDay,
            Reason = string.IsNullOrWhiteSpace(entity.ReasonNote) ? reasonName : $"{reasonName} — {entity.ReasonNote}",
            RevokeUserAccessImmediately = lockMode == AccountLockModes.Immediate,
            TerminationReasonId = entity.TerminationReasonId,
            RehireEligible = entity.RehireEligible,
            OffboardingCaseId = entity.Id,
        }, UserId, ct);
        // E5.3: phát phiếu phỏng vấn nghỉ việc (chỉ nhân viên tự điền) — cùng giao dịch
        if (result.Success && entity.ExitInterviewRequired)
        {
            await _exitInterviews.IssueAsync(entity, ct);
            await _context.SaveChangesAsync(ct);
        }
        return result;
    }

    /// <summary>Ảnh chụp những gì việc ghi nhận nghỉ việc sẽ đóng — để "Hủy nghỉ việc" trả lại (E5.2).</summary>
    private async Task<string> CaptureUndoAsync(OffboardingCase entity, int voidedActions, CancellationToken ct)
    {
        var employment = await _context.Employments.AsNoTracking().FirstAsync(m => m.Id == entity.EmploymentId, ct);
        var employee = await _context.Employees.AsNoTracking().FirstAsync(e => e.Id == entity.EmployeeId, ct);
        var assignments = await _context.WorkAssignments.AsNoTracking().Where(w => w.EmploymentId == entity.EmploymentId && (w.EffectiveTo == null || w.EffectiveTo > entity.LastDay))
            .Select(w => new { w.Id, w.EffectiveTo, w.IsPrimary }).ToListAsync(ct);
        var contracts = await _context.EmploymentContracts.AsNoTracking().Where(c => c.EmploymentId == entity.EmploymentId && ContractStatuses.Open.Contains(c.Status))
            .Select(c => new { c.Id, c.Status, c.EffectiveTo }).ToListAsync(ct);
        var packages = await _context.CompensationPackages.AsNoTracking().Where(p => p.EmploymentId == entity.EmploymentId
                && (CompensationPackageStatuses.InForce.Contains(p.Status) || p.Status == CompensationPackageStatuses.Draft))
            .Select(p => new { p.Id, p.Status, p.EffectiveTo }).ToListAsync(ct);
        bool? userActive = employee.UserId.HasValue
            ? await _context.Users.AsNoTracking().Where(u => u.Id == employee.UserId).Select(u => (bool?)u.IsActive).FirstOrDefaultAsync(ct)
            : null;
        return JsonSerializer.Serialize(new
        {
            employment = new { employment.Status, employment.IsPrimary },
            employee = new { employee.Status, employee.IsSalesman, employee.MaxActiveLeads, employee.IsAutoLeadAssigned, employee.DirectManagerEmployeeId },
            userActive, assignments, contracts, packages, voidedActions,
        }, Json);
    }

    private sealed record UndoEmployment(string Status, bool IsPrimary);
    private sealed record UndoAssignment(Guid Id, DateTime? EffectiveTo, bool IsPrimary);
    private sealed record UndoStatusRow(Guid Id, string Status, DateTime? EffectiveTo);
    private sealed record UndoSnapshot(UndoEmployment Employment, bool? UserActive, List<UndoAssignment>? Assignments,
        List<UndoStatusRow>? Contracts, List<UndoStatusRow>? Packages, int VoidedActions);

    private static UndoSnapshot? ReadUndo(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<UndoSnapshot>(json, Json); }
        catch (JsonException) { return null; }
    }

    /// <summary>
    /// Đọc lại hồ sơ (SP, kết nối riêng) SAU khi giao dịch đã commit — đọc trong giao dịch sẽ bị chính giao dịch đó chặn khóa.
    /// </summary>
    private async Task<Result<OffboardingCaseDto>> AfterCommitAsync(Result<string> done, Guid caseId, CancellationToken ct)
        => done.Success
            ? Result<OffboardingCaseDto>.Ok(await DtoAsync(caseId, ct), done.Data)
            : Fail<OffboardingCaseDto>(done.ErrorCode!, done.Message!);

    /// <summary>Ghi nhận / hủy chạm nhiều bảng và lưu nhiều lần → một transaction; lỗi thì bỏ mọi thay đổi đang theo dõi.</summary>
    private async Task<Result<T>> AtomicAsync<T>(Func<Task<Result<T>>> run, CancellationToken ct)
    {
        var inMemory = (_context.Database.ProviderName ?? string.Empty).Contains("InMemory", StringComparison.OrdinalIgnoreCase);
        if (inMemory || _context.Database.CurrentTransaction != null)
        {
            var direct = await run();
            if (!direct.Success) _context.ChangeTracker.Clear();
            return direct;
        }
        var strategy = _context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var tx = await _context.Database.BeginTransactionAsync(ct);
            var result = await run();
            if (result.Success) await tx.CommitAsync(ct);
            else
            {
                await tx.RollbackAsync(ct);
                _context.ChangeTracker.Clear();
            }
            return result;
        });
    }

    // =====================================================================================
    // E5.2 — Hủy nghỉ việc / đổi người duyệt
    // =====================================================================================

    public async Task<Result<OffboardingCaseDto>> CancelRecordedAsync(Guid caseId, CancelOffboardingRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Fail<OffboardingCaseDto>("UNAUTHORIZED", "Không xác định được người dùng.");
        var entity = await _context.OffboardingCases.FirstOrDefaultAsync(c => c.Id == caseId, ct);
        if (entity == null) return Fail<OffboardingCaseDto>("NOT_FOUND", "Không tìm thấy hồ sơ nghỉ việc.");
        if (!await CanAtAsync(ManagePermission, entity.LegalEntityId, ct))
            return Fail<OffboardingCaseDto>("FORBIDDEN", $"Cần quyền {ManagePermission} tại pháp nhân này.");
        if (!RowVersionMatches(entity.RowVersion, request.RowVersionBase64))
            return Fail<OffboardingCaseDto>("CONCURRENCY_CONFLICT", "Hồ sơ vừa được cập nhật. Vui lòng tải lại.");
        if (entity.Status != OffboardingStatuses.Recorded)
            return Fail<OffboardingCaseDto>("CANCEL_NOT_ALLOWED", "Chỉ hủy được nghỉ việc đã ghi nhận và chưa qua ngày làm việc cuối.");
        if (entity.LastDay < Today)
            return Fail<OffboardingCaseDto>("CANCEL_TOO_LATE",
                $"Đã qua ngày làm việc cuối ({entity.LastDay:dd/MM/yyyy}) — không hủy được. Nếu nhân sự quay lại, hãy tiếp nhận lại.");
        if (string.IsNullOrWhiteSpace(request.Reason))
            return Fail<OffboardingCaseDto>("CANCEL_REASON_REQUIRED", "Hãy ghi lý do hủy nghỉ việc.");
        var employment = await _context.Employments.FirstOrDefaultAsync(m => m.Id == entity.EmploymentId, ct);
        if (employment == null || employment.Status == EmploymentStatuses.Terminated || employment.OffboardingCaseId != entity.Id)
            return Fail<OffboardingCaseDto>("CANCEL_NOT_ALLOWED", "Quan hệ lao động đã thay đổi sau khi ghi nhận nghỉ việc — không hoàn tác tự động được.");
        var undo = ReadUndo(entity.UndoJson);
        if (undo == null) return Fail<OffboardingCaseDto>("UNDO_MISSING", "Hồ sơ không có dữ liệu để hoàn tác.");

        var cancelled = await AtomicAsync(async () =>
        {
            employment.ReinstateTermination(undo.Employment.Status, undo.Employment.IsPrimary);

            var assignmentIds = (undo.Assignments ?? new()).Select(a => a.Id).ToList();
            var assignments = await _context.WorkAssignments.Where(w => assignmentIds.Contains(w.Id)).ToDictionaryAsync(w => w.Id, ct);
            foreach (var a in undo.Assignments ?? new())
                if (assignments.TryGetValue(a.Id, out var row)) row.Restore(a.EffectiveTo, a.IsPrimary);

            var contractIds = (undo.Contracts ?? new()).Select(c => c.Id).ToList();
            var contracts = await _context.EmploymentContracts.Where(c => contractIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, ct);
            foreach (var c in undo.Contracts ?? new())
                if (contracts.TryGetValue(c.Id, out var row)) row.Restore(c.EffectiveTo, c.Status);

            var packageIds = (undo.Packages ?? new()).Select(p => p.Id).ToList();
            var packages = await _context.CompensationPackages.Where(p => packageIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);
            foreach (var pk in undo.Packages ?? new())
                if (packages.TryGetValue(pk.Id, out var row)) row.Restore(pk.EffectiveTo, pk.Status);

            var userId = await _context.Employees.AsNoTracking().Where(e => e.Id == entity.EmployeeId).Select(e => e.UserId).FirstOrDefaultAsync(ct);
            var reopened = false;
            if (userId.HasValue && undo.UserActive == true && entity.AccountLockedAtUtc.HasValue)
            {
                // Không mở tài khoản do admin khóa (thiết kế 2026-11-27 §5.3)
                reopened = await _accountLocks.UnlockForHrmAsync(userId.Value, ct);
            }

            try { entity.CancelRecorded(UserId.Value, request.Reason!); }
            catch (BusinessRuleViolationException ex) { return Result<string>.Fail(ex.Code ?? "VALIDATION_ERROR", ex.Message); }
            await _exitInterviews.CancelAsync(entity.Id, "Hủy nghỉ việc", ct);
            var reason = request.Reason!.Trim();
            _context.EmploymentEvents.Add(new EmploymentEvent(entity.EmployeeId, employment.Id, "EMPLOYMENT_TERMINATION_CANCELLED", Today,
                entity.CaseNumber, reason: $"Hủy nghỉ việc (hồ sơ {entity.CaseNumber}, ngày làm việc cuối {entity.LastDay:dd/MM/yyyy}): {reason}",
                actorUserId: UserId));

            var name = await EmployeeNameAsync(entity.EmployeeId, ct);
            var facts = EmailLayout.Facts(("Số hồ sơ", entity.CaseNumber), ("Ngày làm việc cuối (đã hủy)", entity.LastDay.ToString("dd/MM/yyyy")),
                ("Lý do hủy", reason));
            await _email.EnqueueToEmployeeAsync(entity.EmployeeId, new EmailContent($"Đã hủy nghỉ việc — {entity.CaseNumber}",
                $"<p>Phòng Nhân sự đã hủy nghỉ việc của bạn. Bạn tiếp tục làm việc như bình thường.</p>{facts}",
                "OFFBOARDING_CANCELLED", EntityType, entity.Id), ct);
            var managerId = await _context.Employees.AsNoTracking().Where(e => e.Id == entity.EmployeeId).Select(e => e.DirectManagerEmployeeId).FirstOrDefaultAsync(ct);
            if (managerId.HasValue)
                await _email.EnqueueToEmployeeAsync(managerId.Value, new EmailContent($"Hủy nghỉ việc: {name}",
                    $"<p><b>{EmailLayout.Encode(name)}</b> tiếp tục làm việc (đã hủy nghỉ việc).</p>{facts}", "OFFBOARDING_CANCELLED_MANAGER", EntityType, entity.Id), ct);

            await _context.SaveChangesAsync(ct);
            var notes = new List<string> { "Đã hủy nghỉ việc. Phân công, hợp đồng và lương được trả lại như trước khi ghi nhận." };
            if (reopened) notes.Add("Tài khoản đăng nhập đã được mở lại.");
            if (undo.VoidedActions > 0)
                notes.Add($"{undo.VoidedActions} quyết định nhân sự đã tự hủy khi ghi nhận nghỉ việc không được khôi phục — hãy lập lại nếu cần.");
            return Result<string>.Ok(string.Join(" ", notes));
        }, ct);
        return await AfterCommitAsync(cancelled, entity.Id, ct);
    }

    public async Task<Result<OffboardingCaseDto>> ReassignAsync(Guid caseId, ReassignApprovalRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Fail<OffboardingCaseDto>("UNAUTHORIZED", "Không xác định được người dùng.");
        var entity = await _context.OffboardingCases.FirstOrDefaultAsync(c => c.Id == caseId, ct);
        if (entity == null) return Fail<OffboardingCaseDto>("NOT_FOUND", "Không tìm thấy hồ sơ nghỉ việc.");
        if (!await CanAtAsync(ManagePermission, entity.LegalEntityId, ct))
            return Fail<OffboardingCaseDto>("FORBIDDEN", $"Cần quyền {ManagePermission} tại pháp nhân này.");
        if (entity.Status != OffboardingStatuses.InApproval) return Fail<OffboardingCaseDto>("OFFBOARDING_STATUS", "Đơn không còn chờ duyệt.");
        var task = await _context.ApprovalTasks.FirstOrDefaultAsync(t => t.Id == request.TaskId && t.ProcessCode == OffboardingCase.ProcessCode
            && t.EntityId == entity.Id, ct);
        if (task == null || task.Status is not (ApprovalTaskStatuses.Pending or ApprovalTaskStatuses.Waiting))
            return Fail<OffboardingCaseDto>("APPROVAL_NOT_PENDING", "Bước duyệt này đã xử lý xong.");
        var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == request.UserId && u.IsActive, ct);
        if (user == null) return Fail<OffboardingCaseDto>("USER_NOT_FOUND", "Không tìm thấy người dùng đang hoạt động.");
        var requesterUserId = await _context.Employees.AsNoTracking().Where(e => e.Id == entity.EmployeeId).Select(e => e.UserId).FirstOrDefaultAsync(ct);
        if (requesterUserId == user.Id) return Fail<OffboardingCaseDto>("SELF_APPROVER", "Không thể giao cho chính người nghỉ việc duyệt.");
        var display = string.IsNullOrWhiteSpace(user.FullName) ? user.Username : user.FullName;
        try { task.Reassign(user.Id, null, display); }
        catch (BusinessRuleViolationException ex) { return Fail<OffboardingCaseDto>(ex.Code, ex.Message); }
        if (task.Status == ApprovalTaskStatuses.Pending) await NotifyApproversAsync(entity, task, ct);
        await _context.SaveChangesAsync(ct);
        return Result<OffboardingCaseDto>.Ok(await DtoAsync(entity.Id, ct), $"Đã giao bước \"{task.StepName}\" cho {display}.");
    }

    // =====================================================================================
    // Danh sách
    // =====================================================================================

    public async Task<Result<PagedResult<OffboardingListItemDto>>> ListAsync(OffboardingListQuery query, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<PagedResult<OffboardingListItemDto>>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var scope = await LegalEntityScope.ForAsync(_permissions, UserId, ViewPermission, ct);
        if (scope.IsEmpty) return Result<PagedResult<OffboardingListItemDto>>.Fail("FORBIDDEN", $"Cần quyền {ViewPermission}.");
        return Result<PagedResult<OffboardingListItemDto>>.Ok(await _read.GetPagedAsync(query, UserId.Value, scope, ct));
    }

    public async Task<Result<List<OffboardingReasonOptionDto>>> GetReasonsAsync(Guid legalEntityId, bool voluntaryOnly, CancellationToken ct = default)
        => Result<List<OffboardingReasonOptionDto>>.Ok((await _read.GetReasonOptionsAsync(legalEntityId, voluntaryOnly, ct)).ToList());

    public async Task<Result<List<OffboardingReasonOptionDto>>> GetReasonsForEmployeeAsync(Guid employeeId, CancellationToken ct = default)
    {
        var employment = await CurrentEmploymentAsync(employeeId, ct);
        if (employment == null) return Result<List<OffboardingReasonOptionDto>>.Fail("NOT_EMPLOYED", "Nhân sự không có quan hệ lao động đang hiệu lực.");
        return Result<List<OffboardingReasonOptionDto>>.Ok((await _read.GetReasonOptionsAsync(employment.LegalEntityId, false, ct)).ToList());
    }

    // =====================================================================================
    // Quyền
    // =====================================================================================

    private async Task<bool> CanDecideAsync(OffboardingCase entity, ApprovalTask task, CancellationToken ct)
    {
        if (!UserId.HasValue || await IsRequesterAsync(entity, ct)) return false; // không tự duyệt đơn của mình
        if (task.ApproverUserId.HasValue) return task.ApproverUserId == UserId;
        return await CanAtAsync(task.ApproverPermission ?? ApprovePermission, entity.LegalEntityId, ct);
    }

    private async Task<bool> CanViewAsync(OffboardingCaseRow row, CancellationToken ct)
    {
        if (!UserId.HasValue) return false;
        if (row.EmployeeUserId == UserId) return true;
        if (await CanAtAsync(ViewPermission, row.LegalEntityId, ct)) return true;
        if (row.Steps.Any(t => t.ApproverUserId == UserId || t.DecidedByUserId == UserId)) return true;
        return row.Steps.Any(t => t.ApproverUserId == null && t.Status != ApprovalTaskStatuses.Skipped)
               && await CanAtAsync(ApprovePermission, row.LegalEntityId, ct);
    }

    private async Task<bool> CanViewAsync(OffboardingCase entity, CancellationToken ct)
    {
        if (!UserId.HasValue) return false;
        if (await IsRequesterAsync(entity, ct)) return true;
        if (await CanAtAsync(ViewPermission, entity.LegalEntityId, ct)) return true;
        var tasks = await TasksAsync(entity.Id, tracked: false, ct);
        if (tasks.Any(t => t.ApproverUserId == UserId || t.DecidedByUserId == UserId)) return true;
        return tasks.Any(t => t.ApproverUserId == null && t.Status != ApprovalTaskStatuses.Skipped)
               && await CanAtAsync(ApprovePermission, entity.LegalEntityId, ct);
    }

    private async Task<bool> IsRequesterAsync(OffboardingCase entity, CancellationToken ct)
        => UserId.HasValue && await _context.Employees.AsNoTracking().AnyAsync(e => e.Id == entity.EmployeeId && e.UserId == UserId, ct);

    private async Task<bool> CanAtAsync(string permission, Guid legalEntityId, CancellationToken ct)
        => UserId.HasValue && await _permissions.HasPermissionAsync(UserId.Value, permission, legalEntityId, cancellationToken: ct);

    // =====================================================================================
    // Email
    // =====================================================================================

    private async Task NotifyApproversAsync(OffboardingCase entity, ApprovalTask task, CancellationToken ct)
    {
        var name = await EmployeeNameAsync(entity.EmployeeId, ct);
        await NotifyTaskRecipientsAsync(entity, task, new EmailContent($"Đơn nghỉ việc chờ bạn duyệt: {name}",
            $"<p>Đơn nghỉ việc của <b>{EmailLayout.Encode(name)}</b> đang chờ bạn duyệt ở bước <b>{EmailLayout.Encode(task.StepName)}</b>.</p>" +
            EmailLayout.Facts(("Số hồ sơ", entity.CaseNumber), ("Ngày nộp", entity.SubmittedDate.ToString("dd/MM/yyyy")),
                ("Ngày làm việc cuối đề xuất", entity.RequestedLastDay.ToString("dd/MM/yyyy")),
                ("Hạn xử lý", task.DueAtUtc?.ToString("dd/MM/yyyy"))) +
            "<p>Vào SHD OneERP → <b>Chờ tôi duyệt</b> để xử lý.</p>",
            "OFFBOARDING_APPROVAL_REQUEST", EntityType, entity.Id), ct);
    }

    /// <summary>Người nhận của một bước: người duyệt cụ thể, hoặc mọi người có quyền duyệt tại pháp nhân (trừ người nghỉ).</summary>
    private async Task NotifyTaskRecipientsAsync(OffboardingCase entity, ApprovalTask task, EmailContent content, CancellationToken ct)
    {
        if (task.ApproverUserId.HasValue)
        {
            await _email.EnqueueToUserAsync(task.ApproverUserId.Value, content, ct);
            return;
        }
        var permission = task.ApproverPermission ?? ApprovePermission;
        var requesterUserId = await _context.Employees.AsNoTracking().Where(e => e.Id == entity.EmployeeId).Select(e => e.UserId).FirstOrDefaultAsync(ct);
        var userIds = await (from m in _context.UserGroupMembers.AsNoTracking()
                             join gp in _context.UserGroupPermissions.AsNoTracking() on m.UserGroupId equals gp.UserGroupId
                             join p in _context.Permissions.AsNoTracking() on gp.PermissionId equals p.Id
                             join u in _context.Users.AsNoTracking() on m.UserId equals u.Id
                             where p.Code == permission && u.IsActive && (m.ScopeLegalEntityId == null || m.ScopeLegalEntityId == entity.LegalEntityId)
                             select m.UserId).Distinct().ToListAsync(ct);
        foreach (var id in userIds.Where(id => id != requesterUserId).Take(20))
            await _email.EnqueueToUserAsync(id, content, ct);
    }

    // =====================================================================================
    // Dữ liệu dùng chung
    // =====================================================================================

    private async Task<Employee?> MyEmployeeAsync(CancellationToken ct)
        => UserId.HasValue ? await _context.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.UserId == UserId && !e.IsDeleted, ct) : null;

    private async Task<Employment?> CurrentEmploymentAsync(Guid employeeId, CancellationToken ct)
        => await _context.Employments.AsNoTracking()
            .Where(m => m.EmployeeId == employeeId && EmploymentStatuses.Effective.Contains(m.Status))
            .OrderByDescending(m => m.IsPrimary).ThenByDescending(m => m.StartDate).FirstOrDefaultAsync(ct);

    private async Task<bool> HasOpenCaseAsync(Guid employmentId, CancellationToken ct)
        => await _context.OffboardingCases.AnyAsync(c => c.EmploymentId == employmentId && OffboardingStatuses.Open.Contains(c.Status), ct);

    internal static (string Code, string Message)? ValidateDates(DateTime submitted, DateTime lastDay, Employment employment)
    {
        if (lastDay == default) return ("LAST_DAY_REQUIRED", "Hãy chọn ngày làm việc cuối.");
        if (lastDay < submitted) return ("LAST_DAY_BEFORE_SUBMIT", "Ngày làm việc cuối không thể trước ngày nộp đơn.");
        if (lastDay < employment.StartDate) return ("LAST_DAY_BEFORE_START", $"Ngày làm việc cuối không thể trước ngày vào làm ({employment.StartDate:dd/MM/yyyy}).");
        if (lastDay > submitted.AddYears(1)) return ("LAST_DAY_TOO_FAR", "Ngày làm việc cuối quá xa (hơn 1 năm kể từ ngày nộp đơn).");
        return null;
    }

    private async Task<(Guid Id, string Nature, bool DefaultRehire, bool RequiresExitInterview)?> ReasonAsync(Guid reasonId, Guid legalEntityId, CancellationToken ct)
    {
        var r = await (from reason in _context.TerminationReasons.AsNoTracking()
                       join g in _context.TerminationReasonGroups.AsNoTracking() on reason.GroupId equals g.Id
                       where reason.Id == reasonId && reason.IsActive && (reason.LegalEntityId == null || reason.LegalEntityId == legalEntityId)
                       select new { reason.Id, g.Nature, reason.DefaultRehireEligible, reason.RequiresExitInterview }).FirstOrDefaultAsync(ct);
        return r == null ? null : (r.Id, r.Nature, r.DefaultRehireEligible, r.RequiresExitInterview);
    }

    private async Task<string> NextNumberAsync(Guid legalEntityId, CancellationToken ct)
    {
        var year = Today.Year;
        var seq = await _context.DocumentNumberSequences.FirstOrDefaultAsync(s => s.LegalEntityId == legalEntityId && s.Series == "OFFBOARDING" && s.Year == year, ct);
        if (seq == null)
        {
            seq = new DocumentNumberSequence(legalEntityId, "OFFBOARDING", year);
            _context.DocumentNumberSequences.Add(seq);
        }
        var code = await _context.LegalEntities.AsNoTracking().Where(l => l.Id == legalEntityId).Select(l => l.Code).FirstOrDefaultAsync(ct) ?? "LE";
        return DecisionNumberPattern.Render(NumberPattern, seq.Next(), Today, code);
    }

    private async Task<List<ApprovalTask>> TasksAsync(Guid caseId, bool tracked, CancellationToken ct)
    {
        var q = _context.ApprovalTasks.Where(t => t.ProcessCode == OffboardingCase.ProcessCode && t.EntityId == caseId);
        if (!tracked) q = q.AsNoTracking();
        return await q.OrderBy(t => t.StepNo).ToListAsync(ct);
    }

    private async Task<ApprovalTask?> ActiveTaskAsync(OffboardingCase entity, CancellationToken ct)
        => await _context.ApprovalTasks.AsNoTracking().FirstOrDefaultAsync(t => t.ProcessCode == OffboardingCase.ProcessCode
            && t.EntityId == entity.Id && t.Status == ApprovalTaskStatuses.Pending, ct);

    private async Task<string> PersonNameAsync(Guid partyId, string fallback, CancellationToken ct)
    {
        var p = await _context.Persons.AsNoTracking().Where(x => x.PartyId == partyId).Select(x => new { x.LastName, x.FirstName }).FirstOrDefaultAsync(ct);
        return p == null ? fallback : $"{p.LastName} {p.FirstName}".Trim();
    }

    private async Task<string> EmployeeNameAsync(Guid employeeId, CancellationToken ct)
    {
        var e = await _context.Employees.AsNoTracking().Where(x => x.Id == employeeId).Select(x => new { x.PartyId, x.EmployeeCode }).FirstAsync(ct);
        return await PersonNameAsync(e.PartyId, e.EmployeeCode, ct);
    }

    private async Task<OffboardingCaseDto> DtoAsync(Guid caseId, CancellationToken ct)
    {
        var row = await _read.GetByIdAsync(caseId, ct) ?? throw new InvalidOperationException($"Không đọc lại được hồ sơ nghỉ việc {caseId}.");
        return await BuildDtoAsync(row, ct);
    }

    /// <summary>Gắn "người đang xem được làm gì" vào hồ sơ đọc từ SP.</summary>
    private async Task<OffboardingCaseDto> BuildDtoAsync(OffboardingCaseRow c, CancellationToken ct)
    {
        var active = c.Steps.FirstOrDefault(t => t.Status == ApprovalTaskStatuses.Pending);
        var isRequester = UserId.HasValue && c.EmployeeUserId == UserId;
        var canDecide = active != null && c.Status == OffboardingStatuses.InApproval && UserId.HasValue && !isRequester
                        && (active.ApproverUserId.HasValue
                            ? active.ApproverUserId == UserId
                            : await CanAtAsync(active.ApproverPermission ?? ApprovePermission, c.LegalEntityId, ct));
        var canManage = (c.Status is OffboardingStatuses.Recorded or OffboardingStatuses.InApproval) && await CanAtAsync(ManagePermission, c.LegalEntityId, ct);
        var lastDay = c.ApprovedLastDay ?? c.RequestedLastDay;
        return new OffboardingCaseDto
        {
            Id = c.Id, CaseNumber = c.CaseNumber, EmployeeId = c.EmployeeId, EmployeeCode = c.EmployeeCode, EmployeeName = c.EmployeeName,
            PositionName = c.PositionName, Department = c.Department, LegalEntityId = c.LegalEntityId, LegalEntityName = c.LegalEntityName,
            ManagerName = c.ManagerName, ManagerEmployeeId = c.ManagerEmployeeId, ManagerEmployeeCode = c.ManagerEmployeeCode, JoinedDate = c.JoinedDate, CurrentContractTypeName = c.CurrentContractTypeName, CurrentContractTo = c.CurrentContractTo,
            Channel = c.Channel, Status = c.Status, SubmittedDate = c.SubmittedDate, RequestedLastDay = c.RequestedLastDay, ApprovedLastDay = c.ApprovedLastDay,
            NoticeDays = (int)(lastDay - c.SubmittedDate).TotalDays,
            TerminationReasonId = c.TerminationReasonId, ReasonName = c.ReasonName, ReasonGroupName = c.ReasonGroupName, ReasonNote = c.ReasonNote,
            RehireEligible = c.RehireEligible, ExitInterviewRequired = c.ExitInterviewRequired, ExitInterviewWaiverReason = c.ExitInterviewWaiverReason,
            AccountLockMode = c.AccountLockMode, HasUserAccount = c.EmployeeUserId.HasValue, AccountLockedAtUtc = c.AccountLockedAtUtc,
            LetterFileName = c.LetterFileName, CurrentStepNo = c.CurrentStepNo, CreatedByName = c.CreatedByName,
            CreatedAtUtc = c.CreatedAtUtc, SubmittedAtUtc = c.SubmittedAtUtc, DecisionComment = c.DecisionComment, CancelReason = c.CancelReason,
            ExitInterviewId = c.ExitInterviewId, ExitInterviewStatus = c.ExitInterviewStatus, ExitInterviewDueDate = c.ExitInterviewDueDate,
            Steps = c.Steps.Select(t => new ApprovalTaskDto
            {
                Id = t.Id, StepNo = t.StepNo, StepName = t.StepName, ApproverType = t.ApproverType, ApproverDisplay = t.ApproverDisplay,
                ApproverUserId = t.ApproverUserId, DecidedByUserId = t.DecidedByUserId,
                Status = t.Status, CanAdjustOutcome = t.CanAdjustOutcome, ActivatedAtUtc = t.ActivatedAtUtc, DueAtUtc = t.DueAtUtc,
                DecidedByName = t.DecidedByName, DecidedAtUtc = t.DecidedAtUtc, Comment = t.Comment, Note = t.Note,
            }).ToList(),
            CanEdit = isRequester && c.Status == OffboardingStatuses.Draft,
            CanSubmit = isRequester && c.Status == OffboardingStatuses.Draft,
            CanWithdraw = isRequester && c.Status is OffboardingStatuses.Draft or OffboardingStatuses.InApproval,
            CanDecide = canDecide,
            CanAdjustOutcome = canDecide && active!.CanAdjustOutcome,
            CanCancel = canManage && c.Status == OffboardingStatuses.Recorded && lastDay >= Today,
            CanReassign = canManage && c.Status == OffboardingStatuses.InApproval,
            VoidedActionCount = ReadUndo(c.UndoJson)?.VoidedActions ?? 0,
            RowVersionBase64 = c.RowVersion is { Length: > 0 } rv ? Convert.ToBase64String(rv) : null,
        };
    }

    private static bool RowVersionMatches(byte[] current, string? base64)
    {
        if (string.IsNullOrWhiteSpace(base64)) return true;
        try { return current.SequenceEqual(Convert.FromBase64String(base64)); }
        catch (FormatException) { return false; }
    }

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);
}
