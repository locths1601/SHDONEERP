using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.AdmissionVisa.DTOs;
using ShdOneErp.Application.Modules.AdmissionVisa.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.AdmissionVisa;

namespace ShdOneErp.Application.Modules.AdmissionVisa.Services;

/// <summary>
/// Hồ sơ visa (PO-3 06/12/2026, US-KR-11 — phần lõi).
///   - Quyền theo phạm vi LE/BU/Branch của hồ sơ du học: manage cho lần nộp và tiến trình, approve cho kết quả.
///   - Mỗi thay đổi đẩy kết quả visa mới nhất sang hồ sơ học viên qua <see cref="IStudentVisaOutcomeSync"/>, cùng một SaveChanges.
///   TBD (chưa có quyết định PO): SLA (AC04), giao việc khi có yêu cầu bổ sung (AC02), minh chứng tệp, trạng thái riêng KVAC.
/// </summary>
public class VisaCaseWriteService : IVisaCaseWriteService
{
    public const string ViewPermission = "admission.visa.view";
    public const string ManagePermission = "admission.visa.manage";
    public const string ApprovePermission = "admission.visa.approve";

    /// <summary>Hồ sơ du học ở các trạng thái này chưa / không còn đi tới bước visa (TBD: PO xác nhận).</summary>
    private static readonly HashSet<string> BlockedApplicationStatuses =
        new(StringComparer.OrdinalIgnoreCase) { "Draft", "Rejected", "Withdrawn" };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly IStudentVisaOutcomeSync _outcomeSync;
    private readonly TimeProvider _clock;

    public VisaCaseWriteService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IPermissionResolver permissionResolver,
        IStudentVisaOutcomeSync outcomeSync,
        TimeProvider? clock = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _outcomeSync = outcomeSync;
        _clock = clock ?? TimeProvider.System;
    }

    public async Task<Result<Guid>> CreateAttemptAsync(Guid applicationId, CreateVisaAttemptRequest request, CancellationToken cancellationToken = default)
    {
        var application = await _context.StudentApplications
            .FirstOrDefaultAsync(a => a.Id == applicationId && !a.IsDeleted, cancellationToken);
        if (application is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ du học.");

        if (!await HasPermissionAsync(ManagePermission, application.LegalEntityId, application.BusinessUnitId, application.BranchId, cancellationToken))
            return Result<Guid>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền cập nhật hồ sơ visa của hồ sơ du học này.");

        if (BlockedApplicationStatuses.Contains(application.Status))
            return Result<Guid>.Fail("VISA_APPLICATION_NOT_READY",
                "Hồ sơ du học đang ở trạng thái nháp, bị từ chối hoặc đã rút nên chưa ghi được lần nộp visa.");

        if (await ReceiptTakenAsync(request.ReceiptNumber, null, cancellationToken))
            return Result<Guid>.Fail("DUPLICATE_RECEIPT", "Số biên nhận này đã được ghi cho một lần nộp visa khác.");

        var visaCase = await _context.VisaCases
            .Include(c => c.Attempts)
            .FirstOrDefaultAsync(c => c.StudentApplicationId == application.Id, cancellationToken);
        var userId = _currentUser.UserId;
        if (visaCase is null)
        {
            visaCase = new VisaCase(application.Id, application.StudentPartyId, application.LegalEntityId,
                application.BusinessUnitId, application.BranchId, userId);
            _context.VisaCases.Add(visaCase);
        }

        VisaAttempt attempt;
        try
        {
            attempt = visaCase.OpenAttempt(request.SubmissionChannel, request.SubmittedOn, request.ReceiptNumber, request.Notes, userId, Today());
            _context.VisaAttempts.Add(attempt);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }

        await SyncProfileAsync(visaCase, cancellationToken);
        var saved = await SaveAsync(cancellationToken);
        return saved is null
            ? Result<Guid>.Ok(attempt.Id, $"Đã ghi lần nộp visa thứ {attempt.AttemptNo}.")
            : Result<Guid>.Fail(saved.ErrorCode!, saved.Message!);
    }

    public async Task<Result> UpdateProgressAsync(Guid attemptId, UpdateVisaAttemptProgressRequest request, CancellationToken cancellationToken = default)
    {
        var loaded = await LoadAttemptAsync(attemptId, ManagePermission, cancellationToken);
        if (loaded.Error is not null) return loaded.Error;
        var (visaCase, attempt) = (loaded.Case!, loaded.Attempt!);

        if (!VerifyRowVersion(attempt.RowVersion, request.RowVersion))
            return Result.Fail("CONCURRENCY_CONFLICT", "Lần nộp visa đã được người khác cập nhật. Vui lòng tải lại.");

        if (await ReceiptTakenAsync(request.ReceiptNumber, attempt.Id, cancellationToken))
            return Result.Fail("DUPLICATE_RECEIPT", "Số biên nhận này đã được ghi cho một lần nộp visa khác.");

        try
        {
            attempt.UpdateProgress(request.Status, request.ReceiptNumber, request.SupplementNote, request.SupplementDueDate,
                request.InterviewOn, request.Notes, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }

        await SyncProfileAsync(visaCase, cancellationToken);
        return await SaveAsync(cancellationToken) ?? Result.Ok("Đã cập nhật tiến trình visa.");
    }

    public async Task<Result> RecordResultAsync(Guid attemptId, RecordVisaResultRequest request, CancellationToken cancellationToken = default)
    {
        var loaded = await LoadAttemptAsync(attemptId, ApprovePermission, cancellationToken);
        if (loaded.Error is not null) return loaded.Error;
        var (visaCase, attempt) = (loaded.Case!, loaded.Attempt!);

        if (!VerifyRowVersion(attempt.RowVersion, request.RowVersion))
            return Result.Fail("CONCURRENCY_CONFLICT", "Lần nộp visa đã được người khác cập nhật. Vui lòng tải lại.");

        try
        {
            attempt.RecordResult(request.Status, request.ResultOn, request.ResultSource, request.Notes, _currentUser.UserId, Today());
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }

        await SyncProfileAsync(visaCase, cancellationToken);
        return await SaveAsync(cancellationToken)
            ?? Result.Ok(attempt.Status == VisaAttemptStatus.Granted ? "Đã ghi kết quả: Đậu visa." : "Đã ghi kết quả: Trượt visa.");
    }

    /// <summary>
    /// Kết quả visa trên hồ sơ học viên = lần nộp mới nhất chưa bị rút. Không còn lần nào → để trống.
    /// Submitted / Interview → Pending; SupplementRequested → Supplement; Granted / Refused kèm ngày có kết quả.
    /// </summary>
    internal static (string? Result, DateOnly? Date) ProfileOutcome(IEnumerable<VisaAttempt> attempts)
    {
        var latest = attempts
            .Where(a => a.Status != VisaAttemptStatus.Withdrawn)
            .OrderByDescending(a => a.AttemptNo)
            .FirstOrDefault();
        return latest?.Status switch
        {
            null => (null, null),
            VisaAttemptStatus.Granted => ("Granted", latest.ResultOn),
            VisaAttemptStatus.Refused => ("Refused", latest.ResultOn),
            VisaAttemptStatus.SupplementRequested => ("Supplement", null),
            _ => ("Pending", null),
        };
    }

    private async Task SyncProfileAsync(VisaCase visaCase, CancellationToken cancellationToken)
    {
        var (result, date) = ProfileOutcome(visaCase.Attempts);
        await _outcomeSync.ApplyAsync(visaCase.StudentPartyId, result, date, _currentUser.UserId, cancellationToken);
    }

    private sealed record LoadedAttempt(VisaCase? Case, VisaAttempt? Attempt, Result? Error);

    private async Task<LoadedAttempt> LoadAttemptAsync(Guid attemptId, string permission, CancellationToken cancellationToken)
    {
        var caseId = await _context.VisaAttempts
            .Where(a => a.Id == attemptId)
            .Select(a => (Guid?)a.VisaCaseId)
            .FirstOrDefaultAsync(cancellationToken);
        if (caseId is null)
            return new(null, null, Result.Fail("NOT_FOUND", "Không tìm thấy lần nộp visa."));

        var visaCase = await _context.VisaCases
            .Include(c => c.Attempts)
            .FirstAsync(c => c.Id == caseId.Value, cancellationToken);

        var message = permission == ApprovePermission
            ? "Bạn không có quyền ghi kết quả visa cho hồ sơ này."
            : "Bạn không có quyền cập nhật hồ sơ visa của hồ sơ du học này.";
        if (!await HasPermissionAsync(permission, visaCase.LegalEntityId, visaCase.BusinessUnitId, visaCase.BranchId, cancellationToken))
            return new(null, null, Result.Fail("UNAUTHORIZED_SCOPE", message));

        return new(visaCase, visaCase.Attempts.First(a => a.Id == attemptId), null);
    }

    private async Task<bool> ReceiptTakenAsync(string? receiptNumber, Guid? exceptAttemptId, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(receiptNumber)) return false;
        var normalized = receiptNumber.Trim().ToUpperInvariant();
        return await _context.VisaAttempts
            .AnyAsync(a => a.ReceiptNumber == normalized && a.Id != exceptAttemptId, cancellationToken);
    }

    /// <summary>Lưu; trả null khi thành công, hoặc lỗi 409 khi đụng phiên bản / trùng số biên nhận.</summary>
    private async Task<Result?> SaveAsync(CancellationToken cancellationToken)
    {
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Hồ sơ visa đã được người khác cập nhật. Vui lòng tải lại.");
        }
        catch (DbUpdateException ex) when (ex.InnerException?.Message.Contains("UX_Adm_VisaAttempts_ReceiptNumber", StringComparison.Ordinal) == true)
        {
            return Result.Fail("DUPLICATE_RECEIPT", "Số biên nhận này đã được ghi cho một lần nộp visa khác.");
        }
        catch (DbUpdateException ex) when (ex.InnerException?.Message.Contains("UX_Adm_VisaAttempts_Case_AttemptNo", StringComparison.Ordinal) == true
                                          || ex.InnerException?.Message.Contains("UX_Adm_VisaCases_StudentApplicationId", StringComparison.Ordinal) == true)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Hồ sơ visa vừa được người khác cập nhật. Vui lòng tải lại.");
        }
    }

    private DateOnly Today()
    {
        var tz = CalendarSnapshot.ResolveTimeZone("SE Asia Standard Time");
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(_clock.GetUtcNow(), tz).DateTime);
    }

    private async Task<bool> HasPermissionAsync(string permissionCode, Guid legalEntityId, Guid? businessUnitId, Guid? branchId, CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId;
        if (!userId.HasValue) return false;
        return await _permissionResolver.HasPermissionAsync(userId.Value, permissionCode, legalEntityId, businessUnitId, branchId, cancellationToken);
    }

    private static bool VerifyRowVersion(byte[] currentRowVersion, string requestRowVersionBase64)
    {
        if (currentRowVersion == null || currentRowVersion.Length == 0) return true;
        if (string.IsNullOrWhiteSpace(requestRowVersionBase64)) return false;
        try
        {
            return currentRowVersion.SequenceEqual(Convert.FromBase64String(requestRowVersionBase64));
        }
        catch (FormatException)
        {
            return false;
        }
    }
}
