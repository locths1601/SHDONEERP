using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Đợt 3 hồ sơ học viên (migration 20261113_0041):
///   - Tài chính bảo lãnh (G20/G06): student.directory.view / manage (+ Data Scope)
///   - Invoice học phí trường (G25): student.invoice.view / manage / confirm_payment (+ Data Scope ở service)
///   - Tên file chuẩn & ZIP (G21): tải 1 file = student.directory.view; ZIP = student.directory.export
/// Controller mỏng — business logic & kiểm tra quyền fail-closed nằm ở Application service.
/// </summary>
[Route("api/v1/students")]
[Authorize]
public class StudentFinanceController : ApiControllerBase
{
    private readonly IStudentFinanceReadService _readService;
    private readonly IStudentFinanceWriteService _writeService;
    private readonly IStudentDossierExportService _exportService;

    public StudentFinanceController(
        IStudentFinanceReadService readService,
        IStudentFinanceWriteService writeService,
        IStudentDossierExportService exportService)
    {
        _readService = readService;
        _writeService = writeService;
        _exportService = exportService;
    }

    // ---------------- Tài chính bảo lãnh ----------------

    [HttpGet("{partyId:guid}/sponsorships")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> GetSponsorships([FromRoute] Guid partyId, CancellationToken cancellationToken)
        => ApiOk(await _readService.GetSponsorshipsAsync(partyId, cancellationToken));

    [HttpPut("{partyId:guid}/sponsorships/{purpose}")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> SaveSponsorship([FromRoute] Guid partyId, [FromRoute] string purpose, [FromBody] SaveStudentSponsorshipRequest request, CancellationToken cancellationToken)
        => Respond(await _writeService.SaveSponsorshipAsync(partyId, purpose, request, cancellationToken));

    [HttpDelete("{partyId:guid}/sponsorships/{purpose}")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    public async Task<IActionResult> DeleteSponsorship([FromRoute] Guid partyId, [FromRoute] string purpose, CancellationToken cancellationToken)
        => Respond(await _writeService.DeleteSponsorshipAsync(partyId, purpose, cancellationToken));

    /// <summary>Đính kèm file dựng thu nhập – cam kết bảo lãnh (multipart, field "file").</summary>
    [HttpPost("{partyId:guid}/sponsorships/{purpose}/document")]
    [Authorize(Policy = "Permission:student.directory.manage")]
    [RequestSizeLimit(20 * 1024 * 1024)]
    public async Task<IActionResult> AttachSponsorshipDocument([FromRoute] Guid partyId, [FromRoute] string purpose, IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            return ApiError("INVALID_FILE", "Không có tệp nào được tải lên.");
        return Respond(await _writeService.AttachSponsorshipDocumentAsync(partyId, purpose, new FormFileStudentDocumentUpload(file), cancellationToken));
    }

    // ---------------- Invoice học phí trường ----------------

    /// <summary>Danh sách invoice toàn phạm vi (thay sheet "Invoice &amp; Thanh toán" của Excel SHD).</summary>
    [HttpGet("invoices")]
    [Authorize(Policy = "Permission:student.invoice.view")]
    public async Task<IActionResult> GetInvoices([FromQuery] StudentInvoiceQuery query, CancellationToken cancellationToken)
        => ApiOk(await _readService.GetInvoicesAsync(query, cancellationToken));

    [HttpGet("{partyId:guid}/invoices")]
    [Authorize(Policy = "Permission:student.invoice.view")]
    public async Task<IActionResult> GetStudentInvoices([FromRoute] Guid partyId, CancellationToken cancellationToken)
        => ApiOk(await _readService.GetInvoicesAsync(new StudentInvoiceQuery { PartyId = partyId, PageSize = 200 }, cancellationToken));

    [HttpPost("{partyId:guid}/invoices")]
    [Authorize(Policy = "Permission:student.invoice.manage")]
    public async Task<IActionResult> CreateInvoice([FromRoute] Guid partyId, [FromBody] SaveStudentInvoiceRequest request, CancellationToken cancellationToken)
        => Respond(await _writeService.CreateInvoiceAsync(partyId, request, cancellationToken));

    [HttpPut("invoices/{invoiceId:guid}")]
    [Authorize(Policy = "Permission:student.invoice.manage")]
    public async Task<IActionResult> UpdateInvoice([FromRoute] Guid invoiceId, [FromBody] SaveStudentInvoiceRequest request, CancellationToken cancellationToken)
        => Respond(await _writeService.UpdateInvoiceAsync(invoiceId, request, cancellationToken));

    /// <summary>
    /// Đổi trạng thái. Cổng endpoint (deny-by-default): student.invoice.view VÀ (student.invoice.manage HOẶC
    /// student.invoice.confirm_payment). Quyền chính xác theo trạng thái đích/hiện tại (Đã thanh toán / Trường đã
    /// xác nhận cần confirm_payment) và Data Scope của học viên được kiểm fail-closed ở service.
    /// </summary>
    [HttpPost("invoices/{invoiceId:guid}/status")]
    [Authorize(Policy = "Permission:student.invoice.view")]
    [RequireAnyPermission("student.invoice.manage", "student.invoice.confirm_payment")]
    public async Task<IActionResult> ChangeInvoiceStatus([FromRoute] Guid invoiceId, [FromBody] ChangeStudentInvoiceStatusRequest request, CancellationToken cancellationToken)
        => Respond(await _writeService.ChangeInvoiceStatusAsync(invoiceId, request, cancellationToken));

    [HttpDelete("invoices/{invoiceId:guid}")]
    [Authorize(Policy = "Permission:student.invoice.manage")]
    public async Task<IActionResult> DeleteInvoice([FromRoute] Guid invoiceId, CancellationToken cancellationToken)
        => Respond(await _writeService.DeleteInvoiceAsync(invoiceId, cancellationToken));

    /// <summary>
    /// Đính kèm file invoice (kind = invoice, cần manage) hoặc chứng từ chuyển tiền (kind = payment-proof, cần confirm_payment).
    /// Cổng endpoint: student.invoice.view VÀ (manage HOẶC confirm_payment); quyền theo kind + Data Scope kiểm ở service.
    /// </summary>
    [HttpPost("invoices/{invoiceId:guid}/documents/{kind}")]
    [Authorize(Policy = "Permission:student.invoice.view")]
    [RequireAnyPermission("student.invoice.manage", "student.invoice.confirm_payment")]
    [RequestSizeLimit(20 * 1024 * 1024)]
    public async Task<IActionResult> AttachInvoiceDocument([FromRoute] Guid invoiceId, [FromRoute] string kind, IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            return ApiError("INVALID_FILE", "Không có tệp nào được tải lên.");
        return Respond(await _writeService.AttachInvoiceDocumentAsync(invoiceId, kind, new FormFileStudentDocumentUpload(file), cancellationToken));
    }

    // ---------------- Tên file chuẩn & ZIP ----------------

    /// <summary>Tải bản scan của hạng mục checklist với tên file chuẩn Phụ lục 4A.</summary>
    [HttpGet("checklist-items/{itemId:guid}/document/download")]
    [Authorize(Policy = "Permission:student.directory.view")]
    public async Task<IActionResult> DownloadItemDocument([FromRoute] Guid itemId, CancellationToken cancellationToken)
    {
        var result = await _exportService.GetItemFileAsync(itemId, cancellationToken);
        if (!result.Success || result.Data is null)
            return Respond(result);
        return File(result.Data.Content, result.Data.ContentType, result.Data.FileName);
    }

    /// <summary>Xuất ZIP bộ hồ sơ của học viên (thư mục theo giai đoạn, tên file chuẩn).</summary>
    [HttpGet("{partyId:guid}/checklist/export-zip")]
    [Authorize(Policy = "Permission:student.directory.export")]
    public async Task<IActionResult> ExportChecklistZip([FromRoute] Guid partyId, [FromQuery] string? stageCode, [FromQuery] bool passedOnly, CancellationToken cancellationToken)
    {
        var result = await _exportService.BuildZipAsync(partyId, stageCode, passedOnly, cancellationToken);
        if (!result.Success || result.Data is null)
            return Respond(result);
        Response.Headers["X-File-Count"] = result.Data.FileCount.ToString();
        return File(result.Data.Content, result.Data.ContentType, result.Data.FileName);
    }

    private IActionResult Respond<T>(Result<T> result) =>
        result.Success
            ? ApiOk(result.Data, result.Message)
            : ApiError(result.ErrorCode ?? "BAD_REQUEST", result.Message ?? "Đã xảy ra lỗi.", MapStatus(result.ErrorCode), result.Details);

    private static int MapStatus(string? errorCode) => errorCode switch
    {
        "NO_FILES" or "SPONSORSHIP_NOT_FOUND" => StatusCodes.Status404NotFound,
        _ => ChecklistErrorStatus.Map(errorCode)
    };
}

/// <summary>
/// Cổng phân quyền "một trong các mã quyền" (OR) ở tầng endpoint — bổ sung cho policy <c>Permission:{code}</c>
/// (chỉ hỗ trợ một mã). Chạy ở giai đoạn authorization filter (trước model binding/validation), cùng ngữ nghĩa
/// với PermissionAuthorizationHandler: có mã quyền ở bất kỳ scope nào; scope cụ thể kiểm ở service.
/// Không cần đăng ký DI (resolve dịch vụ qua RequestServices).
/// TODO: chuyển sang ShdOneErp.Api/Authorization nếu module khác cần dùng.
/// </summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class, AllowMultiple = false)]
public sealed class RequireAnyPermissionAttribute : Attribute, IAsyncAuthorizationFilter
{
    public IReadOnlyList<string> PermissionCodes { get; }

    public RequireAnyPermissionAttribute(params string[] permissionCodes)
    {
        if (permissionCodes is null || permissionCodes.Length == 0)
            throw new ArgumentException("Phải khai báo ít nhất một mã quyền.", nameof(permissionCodes));
        PermissionCodes = permissionCodes;
    }

    public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
    {
        // Filter khác (AuthorizeFilter) đã từ chối / challenge => giữ nguyên kết quả.
        if (context.Result is not null) return;

        var httpContext = context.HttpContext;
        if (httpContext.User.Identity?.IsAuthenticated != true)
        {
            context.Result = new ChallengeResult();
            return;
        }

        var services = httpContext.RequestServices;
        var currentUser = services.GetRequiredService<ICurrentUser>();
        var resolver = services.GetRequiredService<IPermissionResolver>();

        if (currentUser.UserId is { } userId)
        {
            foreach (var code in PermissionCodes)
            {
                if (await resolver.HasAnyScopePermissionAsync(userId, code, httpContext.RequestAborted))
                    return;
            }
        }

        context.Result = new ObjectResult(new
        {
            success = false,
            error = new
            {
                code = "FORBIDDEN",
                message = "Bạn không có quyền thực hiện thao tác này.",
                details = (object?)null
            },
            traceId = System.Diagnostics.Activity.Current?.Id ?? httpContext.TraceIdentifier
        })
        { StatusCode = StatusCodes.Status403Forbidden };
    }
}
