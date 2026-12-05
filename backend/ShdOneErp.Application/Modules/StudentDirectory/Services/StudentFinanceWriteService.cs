using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.Validators;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.StudentDirectory;

namespace ShdOneErp.Application.Modules.StudentDirectory.Services;

/// <summary>
/// Tài chính bảo lãnh (G20/G06) và invoice học phí trường (G25) — migration 0041.
///
/// Phân quyền (fail-closed, theo Data Scope của học viên):
///   Hồ sơ tài chính bảo lãnh : student.directory.manage
///   Ghi nhận / sửa invoice   : student.invoice.manage
///   Đã thanh toán / Trường đã xác nhận (và hoàn tác): student.invoice.confirm_payment
/// Giả định PO-018: Phòng Hồ sơ ghi nhận invoice; Kế toán xác nhận thanh toán.
/// </summary>
public class StudentFinanceWriteService : IStudentFinanceWriteService
{
    public const string PermissionStudentManage = "student.directory.manage";
    public const string PermissionInvoiceManage = "student.invoice.manage";
    public const string PermissionInvoiceConfirm = "student.invoice.confirm_payment";
    public const string TargetSchoolCatalogCode = "STUDENT_TARGET_SCHOOL";
    public const string IntakeTermCatalogCode = "STUDENT_INTAKE_TERM";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly IStudentDirectoryWriteService? _studentWriteService;

    public StudentFinanceWriteService(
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
    // TÀI CHÍNH BẢO LÃNH
    // =====================================================================

    public async Task<Result<Guid>> SaveSponsorshipAsync(Guid partyId, string purpose, SaveStudentSponsorshipRequest request, CancellationToken cancellationToken = default)
    {
        var purposeNorm = NormalizePurpose(purpose);
        if (purposeNorm is null)
            return Result<Guid>.Fail("INVALID_PURPOSE", "Mục đích chỉ nhận School (hồ sơ trường) hoặc Visa (hồ sơ visa).");

        var denied = await EnsureScopeAsync(partyId, PermissionStudentManage, cancellationToken);
        if (denied is not null) return denied;

        var invalid = await ValidateAsync(new SaveStudentSponsorshipRequestValidator(), request, "Dữ liệu hồ sơ tài chính bảo lãnh không hợp lệ.", cancellationToken);
        if (invalid is not null) return invalid;

        if (request.SponsorFamilyMemberId.HasValue && request.SponsorFamilyMemberId.Value != Guid.Empty)
        {
            var memberId = request.SponsorFamilyMemberId.Value;
            var belongs = await _context.StudentFamilyMembers
                .AnyAsync(f => f.Id == memberId && f.PartyId == partyId && !f.IsDeleted, cancellationToken);
            if (!belongs)
                return Result<Guid>.Fail("INVALID_SPONSOR", "Người bảo lãnh phải là thành viên gia đình của chính học viên này.");
        }
        else if (string.IsNullOrWhiteSpace(request.SponsorName))
        {
            return Result<Guid>.Fail("SPONSOR_REQUIRED", "Vui lòng chọn người bảo lãnh trong gia đình hoặc nhập tên người bảo lãnh.");
        }

        if (request.PreparedByEmployeeId.HasValue && request.PreparedByEmployeeId.Value != Guid.Empty)
        {
            var employeeId = request.PreparedByEmployeeId.Value;
            if (!await _context.Employees.AnyAsync(e => e.Id == employeeId, cancellationToken))
                return Result<Guid>.Fail("INVALID_EMPLOYEE", "Người thực hiện không tồn tại.");
        }

        var entity = await _context.StudentSponsorshipFiles
            .FirstOrDefaultAsync(x => x.PartyId == partyId && x.Purpose == purposeNorm && !x.IsDeleted, cancellationToken);
        var isNew = entity is null;
        entity ??= new StudentSponsorshipFile(partyId, purposeNorm, _currentUser.UserId);

        try
        {
            entity.Update(
                request.SponsorFamilyMemberId,
                request.SponsorName,
                request.IncomeSource,
                ToDateOnly(request.PreparedDate),
                request.PreparedByEmployeeId,
                request.Note,
                TodayLocal,
                _currentUser.UserId);

            if (isNew) _context.StudentSponsorshipFiles.Add(entity);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(entity.Id, purposeNorm == StudentSponsorshipFile.PurposeSchool
                ? "Đã lưu hồ sơ tài chính bảo lãnh (hồ sơ trường)."
                : "Đã lưu hồ sơ tài chính bảo lãnh (hồ sơ visa).");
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

    public async Task<Result<Guid>> DeleteSponsorshipAsync(Guid partyId, string purpose, CancellationToken cancellationToken = default)
    {
        var purposeNorm = NormalizePurpose(purpose);
        if (purposeNorm is null)
            return Result<Guid>.Fail("INVALID_PURPOSE", "Mục đích chỉ nhận School hoặc Visa.");

        var denied = await EnsureScopeAsync(partyId, PermissionStudentManage, cancellationToken);
        if (denied is not null) return denied;

        var entity = await _context.StudentSponsorshipFiles
            .FirstOrDefaultAsync(x => x.PartyId == partyId && x.Purpose == purposeNorm && !x.IsDeleted, cancellationToken);
        if (entity is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ tài chính bảo lãnh.");

        entity.SoftDelete(_currentUser.UserId);
        await _context.SaveChangesAsync(cancellationToken);
        return Result<Guid>.Ok(entity.Id, "Đã xoá hồ sơ tài chính bảo lãnh.");
    }

    public async Task<Result<Guid>> AttachSponsorshipDocumentAsync(Guid partyId, string purpose, IStudentDocumentUpload file, CancellationToken cancellationToken = default)
    {
        var purposeNorm = NormalizePurpose(purpose);
        if (purposeNorm is null)
            return Result<Guid>.Fail("INVALID_PURPOSE", "Mục đích chỉ nhận School hoặc Visa.");

        var denied = await EnsureScopeAsync(partyId, PermissionStudentManage, cancellationToken);
        if (denied is not null) return denied;

        var entity = await _context.StudentSponsorshipFiles
            .FirstOrDefaultAsync(x => x.PartyId == partyId && x.Purpose == purposeNorm && !x.IsDeleted, cancellationToken);
        if (entity is null)
            return Result<Guid>.Fail("SPONSORSHIP_NOT_FOUND", "Vui lòng lưu thông tin người bảo lãnh trước khi đính kèm file dựng.");

        var documentId = await UploadAsync(partyId, file, cancellationToken);
        if (!documentId.Success) return documentId;

        entity.AttachDocument(documentId.Data, TodayLocal, _currentUser.UserId);
        await _context.SaveChangesAsync(cancellationToken);
        return Result<Guid>.Ok(documentId.Data, "Đã đính kèm file dựng thu nhập – cam kết bảo lãnh.");
    }

    // =====================================================================
    // INVOICE HỌC PHÍ TRƯỜNG
    // =====================================================================

    public async Task<Result<Guid>> CreateInvoiceAsync(Guid partyId, SaveStudentInvoiceRequest request, CancellationToken cancellationToken = default)
    {
        var denied = await EnsureScopeAsync(partyId, PermissionInvoiceManage, cancellationToken);
        if (denied is not null) return denied;

        var invalid = await ValidateAsync(new SaveStudentInvoiceRequestValidator(), request, "Dữ liệu invoice không hợp lệ.", cancellationToken);
        if (invalid is not null) return invalid;

        var initialStatus = string.IsNullOrWhiteSpace(request.Status) ? StudentSchoolInvoice.StatusNotReceived : request.Status.Trim();
        if (!StudentSchoolInvoice.Statuses.Contains(initialStatus) || StudentSchoolInvoice.IsPaymentStatus(initialStatus))
            return Result<Guid>.Fail("INVALID_STATUS", "Khi tạo mới chỉ chọn Chưa nhận / Đã nhận / Chờ thanh toán. Thanh toán được xác nhận ở bước riêng.");

        // Mặc định trường & kỳ nhập học theo hồ sơ học viên.
        var profile = await _context.StudentProfiles
            .Where(p => p.PartyId == partyId && !p.IsDeleted)
            .Select(p => new { p.TargetSchoolItemId, p.IntakeTermItemId })
            .FirstAsync(cancellationToken);
        request.TargetSchoolItemId ??= profile.TargetSchoolItemId;
        request.IntakeTermItemId ??= profile.IntakeTermItemId;

        var refError = await ValidateInvoiceReferencesAsync(partyId, null, request, cancellationToken);
        if (refError is not null) return refError;

        var invoice = new StudentSchoolInvoice(partyId, _currentUser.UserId);
        try
        {
            ApplyDetails(invoice, request);
            if (initialStatus != StudentSchoolInvoice.StatusNotReceived)
                invoice.ChangeStatus(initialStatus, null, TodayLocal, _currentUser.UserId);

            _context.StudentSchoolInvoices.Add(invoice);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(invoice.Id, "Đã ghi nhận invoice học phí trường.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result<Guid>> UpdateInvoiceAsync(Guid invoiceId, SaveStudentInvoiceRequest request, CancellationToken cancellationToken = default)
    {
        var invoice = await _context.StudentSchoolInvoices.FirstOrDefaultAsync(x => x.Id == invoiceId && !x.IsDeleted, cancellationToken);
        if (invoice is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy invoice.");

        var denied = await EnsureScopeAsync(invoice.PartyId, PermissionInvoiceManage, cancellationToken);
        if (denied is not null) return denied;

        var invalid = await ValidateAsync(new SaveStudentInvoiceRequestValidator(), request, "Dữ liệu invoice không hợp lệ.", cancellationToken);
        if (invalid is not null) return invalid;

        if (!string.IsNullOrWhiteSpace(request.RowVersion) && !RowVersionMatches(invoice.RowVersion, request.RowVersion))
            return ConcurrencyConflict();

        var refError = await ValidateInvoiceReferencesAsync(invoice.PartyId, invoice.Id, request, cancellationToken);
        if (refError is not null) return refError;

        try
        {
            ApplyDetails(invoice, request);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(invoice.Id, "Đã cập nhật invoice.");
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

    public async Task<Result<Guid>> ChangeInvoiceStatusAsync(Guid invoiceId, ChangeStudentInvoiceStatusRequest request, CancellationToken cancellationToken = default)
    {
        var invoice = await _context.StudentSchoolInvoices.FirstOrDefaultAsync(x => x.Id == invoiceId && !x.IsDeleted, cancellationToken);
        if (invoice is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy invoice.");

        var target = (request.Status ?? string.Empty).Trim();
        if (!StudentSchoolInvoice.Statuses.Contains(target))
            return Result<Guid>.Fail("INVALID_STATUS", "Trạng thái invoice không hợp lệ.");
        if (target == invoice.Status && target != StudentSchoolInvoice.StatusPaid)
            return Result<Guid>.Fail("INVALID_STATUS", "Invoice đã ở trạng thái này.");

        // Xác nhận thanh toán hoặc hoàn tác trạng thái đã thanh toán: quyền Kế toán (IV04).
        var touchesPayment = StudentSchoolInvoice.IsPaymentStatus(target) || StudentSchoolInvoice.IsPaymentStatus(invoice.Status);
        var denied = await EnsureScopeAsync(invoice.PartyId, touchesPayment ? PermissionInvoiceConfirm : PermissionInvoiceManage, cancellationToken);
        if (denied is not null)
        {
            return denied.ErrorCode == "FORBIDDEN" && touchesPayment
                ? Result<Guid>.Fail("FORBIDDEN", "Chỉ người có quyền xác nhận thanh toán học phí (Kế toán) được đánh dấu hoặc hoàn tác trạng thái đã thanh toán.")
                : denied;
        }

        var invalid = await ValidateAsync(new ChangeStudentInvoiceStatusRequestValidator(), request, "Dữ liệu đổi trạng thái invoice không hợp lệ.", cancellationToken);
        if (invalid is not null) return invalid;

        if (!string.IsNullOrWhiteSpace(request.RowVersion) && !RowVersionMatches(invoice.RowVersion, request.RowVersion))
            return ConcurrencyConflict();

        try
        {
            invoice.ChangeStatus(target, ToDateOnly(request.TransferDate), TodayLocal, _currentUser.UserId);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(invoice.Id, $"Đã chuyển trạng thái invoice: {StatusLabel(target)}.");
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

    public async Task<Result<Guid>> DeleteInvoiceAsync(Guid invoiceId, CancellationToken cancellationToken = default)
    {
        var invoice = await _context.StudentSchoolInvoices.FirstOrDefaultAsync(x => x.Id == invoiceId && !x.IsDeleted, cancellationToken);
        if (invoice is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy invoice.");

        var denied = await EnsureScopeAsync(invoice.PartyId, PermissionInvoiceManage, cancellationToken);
        if (denied is not null) return denied;

        try
        {
            invoice.SoftDelete(_currentUser.UserId);
            await _context.SaveChangesAsync(cancellationToken);
            return Result<Guid>.Ok(invoice.Id, "Đã xoá invoice.");
        }
        catch (DomainException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
    }

    public async Task<Result<Guid>> AttachInvoiceDocumentAsync(Guid invoiceId, string kind, IStudentDocumentUpload file, CancellationToken cancellationToken = default)
    {
        var isProof = string.Equals(kind, "payment-proof", StringComparison.OrdinalIgnoreCase);
        if (!isProof && !string.Equals(kind, "invoice", StringComparison.OrdinalIgnoreCase))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Loại tệp chỉ nhận invoice hoặc payment-proof.");

        var invoice = await _context.StudentSchoolInvoices.FirstOrDefaultAsync(x => x.Id == invoiceId && !x.IsDeleted, cancellationToken);
        if (invoice is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy invoice.");

        // Chứng từ chuyển tiền là bằng chứng thanh toán => cùng quyền xác nhận thanh toán.
        var denied = await EnsureScopeAsync(invoice.PartyId, isProof ? PermissionInvoiceConfirm : PermissionInvoiceManage, cancellationToken);
        if (denied is not null) return denied;

        var documentId = await UploadAsync(invoice.PartyId, file, cancellationToken);
        if (!documentId.Success) return documentId;

        if (isProof) invoice.AttachPaymentProof(documentId.Data, _currentUser.UserId);
        else invoice.AttachInvoiceDocument(documentId.Data, _currentUser.UserId);
        await _context.SaveChangesAsync(cancellationToken);
        return Result<Guid>.Ok(documentId.Data, isProof ? "Đã đính kèm chứng từ chuyển tiền." : "Đã đính kèm file invoice.");
    }

    // =====================================================================
    // HELPERS
    // =====================================================================

    private void ApplyDetails(StudentSchoolInvoice invoice, SaveStudentInvoiceRequest request) =>
        invoice.UpdateDetails(
            request.TargetSchoolItemId,
            request.IntakeTermItemId,
            request.InvoiceNumber,
            ToDateOnly(request.ReceivedDate),
            ToDateOnly(request.DueDate),
            request.Currency,
            request.Amount,
            request.ExchangeRate,
            ToDateOnly(request.ExchangeRateDate),
            request.ExchangeRateSource,
            request.Note,
            TodayLocal,
            _currentUser.UserId);

    private async Task<Result<Guid>?> ValidateInvoiceReferencesAsync(Guid partyId, Guid? invoiceId, SaveStudentInvoiceRequest request, CancellationToken cancellationToken)
    {
        if (request.TargetSchoolItemId is { } schoolId && schoolId != Guid.Empty
            && !await CatalogItemExistsAsync(schoolId, TargetSchoolCatalogCode, cancellationToken))
            return Result<Guid>.Fail("INVALID_REFERENCE_DATA", "Trường không hợp lệ hoặc đã ngừng sử dụng.");

        if (request.IntakeTermItemId is { } intakeId && intakeId != Guid.Empty
            && !await CatalogItemExistsAsync(intakeId, IntakeTermCatalogCode, cancellationToken))
            return Result<Guid>.Fail("INVALID_REFERENCE_DATA", "Kỳ nhập học không hợp lệ hoặc đã ngừng sử dụng.");

        var number = request.InvoiceNumber?.Trim();
        if (!string.IsNullOrEmpty(number))
        {
            var schoolId2 = request.TargetSchoolItemId;
            var duplicate = await _context.StudentSchoolInvoices.AnyAsync(x =>
                    !x.IsDeleted
                    && x.Id != (invoiceId ?? Guid.Empty)
                    && x.InvoiceNumber == number
                    && (x.PartyId == partyId || (schoolId2 != null && x.TargetSchoolItemId == schoolId2)),
                cancellationToken);
            if (duplicate)
                return Result<Guid>.Fail("DUPLICATE_INVOICE", $"Số invoice '{number}' đã được ghi nhận (cùng học viên hoặc cùng trường).");
        }

        return null;
    }

    private Task<bool> CatalogItemExistsAsync(Guid itemId, string catalogCode, CancellationToken cancellationToken) =>
        _context.MasterDataItems.AnyAsync(i => i.Id == itemId && i.IsActive && i.Catalog != null && i.Catalog.Code == catalogCode, cancellationToken);

    private async Task<Result<Guid>> UploadAsync(Guid partyId, IStudentDocumentUpload file, CancellationToken cancellationToken)
    {
        if (_studentWriteService is null)
            return Result<Guid>.Fail("NOT_SUPPORTED", "Chưa cấu hình dịch vụ lưu trữ tài liệu.");

        // Tái sử dụng luồng tải tài liệu học viên: kiểm tra định dạng/chữ ký tệp, lưu trữ, liên kết, nhật ký.
        var upload = await _studentWriteService.UploadDocumentsAsync(partyId, new[] { file }, cancellationToken);
        if (!upload.Success || upload.Data is null || upload.Data.Count == 0)
            return Result<Guid>.Fail(upload.ErrorCode ?? "INVALID_FILE", upload.Message ?? "Không tải được tệp.");
        return Result<Guid>.Ok(upload.Data[0].DocumentId);
    }

    private async Task<Result<Guid>?> EnsureScopeAsync(Guid partyId, string permissionCode, CancellationToken cancellationToken)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<Guid>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var scope = await _context.StudentProfiles
            .Where(p => p.PartyId == partyId && !p.IsDeleted)
            .Select(p => new { p.LegalEntityId, p.BusinessUnitId, p.BranchId })
            .FirstOrDefaultAsync(cancellationToken);
        if (scope is null)
            return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ học viên.");

        var userId = _currentUser.UserId.Value;
        if (await _permissionResolver.HasGlobalPermissionAsync(userId, permissionCode, cancellationToken))
            return null;
        if (await _permissionResolver.HasPermissionAsync(userId, permissionCode, scope.LegalEntityId, scope.BusinessUnitId, scope.BranchId, cancellationToken))
            return null;

        return Result<Guid>.Fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này với hồ sơ học viên.");
    }

    internal static string? NormalizePurpose(string? purpose) =>
        StudentSponsorshipFile.Purposes.FirstOrDefault(p => string.Equals(p, purpose?.Trim(), StringComparison.OrdinalIgnoreCase));

    internal static string StatusLabel(string status) => status switch
    {
        StudentSchoolInvoice.StatusNotReceived => "Chưa nhận invoice",
        StudentSchoolInvoice.StatusReceived => "Đã nhận invoice",
        StudentSchoolInvoice.StatusAwaitingPayment => "Chờ thanh toán",
        StudentSchoolInvoice.StatusPaid => "Đã thanh toán",
        StudentSchoolInvoice.StatusSchoolConfirmed => "Trường đã xác nhận",
        _ => status
    };

    private static async Task<Result<Guid>?> ValidateAsync<T>(FluentValidation.IValidator<T> validator, T request, string message, CancellationToken cancellationToken)
    {
        var result = await validator.ValidateAsync(request, cancellationToken);
        return result.IsValid
            ? null
            : Result<Guid>.Fail("VALIDATION_ERROR", message,
                result.Errors.Select(e => new ErrorDetail(e.PropertyName, e.ErrorMessage)).ToList());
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
