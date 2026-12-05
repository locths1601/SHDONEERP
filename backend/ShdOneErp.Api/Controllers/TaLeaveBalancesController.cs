using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Quỹ phép — đường HR (TA_CORE_SPEC_V1 §3.4, §6, gói TA-4, ticket T21): số dư, khai báo / sửa quỹ, nhập từ Excel.
/// Ba quyền độc lập <c>ta.leave_balance.view</c> / <c>.edit</c> / <c>.import</c>: mỗi endpoint có policy riêng và service
/// kiểm lại quyền theo pháp nhân của nhân viên. Nhân viên xem quỹ của mình qua <see cref="MyTaLeaveBalanceController"/>.
/// </summary>
[Route("api/v1/ta/leave-balances")]
[Authorize]
public class TaLeaveBalancesController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.leave_balance.view";
    private const string EditPolicy = "Permission:ta.leave_balance.edit";
    private const string ImportPolicy = "Permission:ta.leave_balance.import";

    /// <summary>Tệp tối đa 5 MB (kiểm ở service) + phần bao multipart.</summary>
    private const long ImportRequestBytes = 6 * 1024 * 1024;

    private readonly ITaLeaveBalanceReadService _read;
    private readonly ITaLeaveEntitlementWriteService _write;
    private readonly ITaLeaveEntitlementImportService _import;

    public TaLeaveBalancesController(ITaLeaveBalanceReadService read, ITaLeaveEntitlementWriteService write, ITaLeaveEntitlementImportService import)
    {
        _read = read;
        _write = write;
        _import = import;
    }

    // ---------------------------------------------------------------- Số dư

    /// <summary>Mỗi dòng một nhân viên × loại nghỉ có trừ quỹ của một năm, trong các pháp nhân người dùng được xem.</summary>
    [HttpGet]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetPaged([FromQuery] TaLeaveBalanceQuery q, CancellationToken ct)
        => ApiOk(await _read.GetPagedAsync(q, ct)); // Kiểm tra đầu vào: TaLeaveBalanceQueryValidator

    /// <summary>Loại nghỉ có trừ quỹ trong phạm vi được xem (bộ lọc, form khai báo).</summary>
    [HttpGet("leave-types")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetLeaveTypes([FromQuery] Guid? legalEntityId, CancellationToken ct)
        => ApiOk(await _read.GetLeaveTypesAsync(legalEntityId, forImport: false, ct));

    // ---------------------------------------------------------------- Khai báo quỹ

    /// <summary>Các dòng khai báo của một nhân viên, một loại nghỉ, một năm.</summary>
    [HttpGet("entitlements")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetEntitlements([FromQuery] TaLeaveEntitlementQuery q, CancellationToken ct)
        => ApiOk(await _read.GetEntitlementsAsync(q, ct)); // Kiểm tra đầu vào: TaLeaveEntitlementQueryValidator

    [HttpPost("entitlements")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> CreateEntitlement([FromBody] CreateTaLeaveEntitlementRequest r, CancellationToken ct)
        => FromResult(await _write.CreateAsync(r, ct));

    [HttpPut("entitlements/{id:guid}")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> UpdateEntitlement(Guid id, [FromBody] UpdateTaLeaveEntitlementRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateAsync(id, r, ct));

    // ---------------------------------------------------------------- Nhập quỹ từ Excel

    /// <summary>File mẫu .xlsx: sheet nhập + danh mục loại nghỉ có trừ quỹ + hướng dẫn.</summary>
    [HttpGet("entitlements/import/template")]
    [Authorize(Policy = ImportPolicy)]
    public async Task<IActionResult> ImportTemplate(CancellationToken ct)
    {
        var result = await _import.TemplateAsync(ct);
        return result.Success ? File(result.Data!.Content, result.Data.ContentType, result.Data.FileName) : FromResult(result);
    }

    /// <summary>Đọc và kiểm tra tệp, trả từng dòng kèm lỗi; không ghi gì.</summary>
    [HttpPost("entitlements/import/preview")]
    [Authorize(Policy = ImportPolicy)]
    [RequestSizeLimit(ImportRequestBytes)]
    public async Task<IActionResult> ImportPreview(IFormFile? file, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _import.PreviewAsync(new FormFileUpload(file), ct));

    /// <summary>Lưu chính tệp đã xem trước: kiểm tra lại toàn bộ, còn dòng lỗi thì không ghi dòng nào.</summary>
    [HttpPost("entitlements/import/commit")]
    [Authorize(Policy = ImportPolicy)]
    [RequestSizeLimit(ImportRequestBytes)]
    public async Task<IActionResult> ImportCommit(IFormFile? file, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _import.CommitAsync(new FormFileUpload(file), ct));

    private sealed class FormFileUpload : IUploadedFile
    {
        private readonly IFormFile _file;
        public FormFileUpload(IFormFile file) => _file = file;
        public string FileName => _file.FileName;
        public string ContentType => string.IsNullOrWhiteSpace(_file.ContentType) ? "application/octet-stream" : _file.ContentType;
        public long Length => _file.Length;
        public Stream OpenReadStream() => _file.OpenReadStream();
    }
}

/// <summary>
/// Quỹ phép của tôi — tự phục vụ (TA_CORE_SPEC_V1 §6): chỉ cần đăng nhập, không cần quyền <c>ta.*</c>. Endpoint không nhận
/// mã nhân viên: stored procedure suy ra nhân viên từ tài khoản đăng nhập nên chỉ trả quỹ của chính người gọi.
/// </summary>
[Route("api/v1/me/ta")]
[Authorize]
public class MyTaLeaveBalanceController : ApiControllerBase
{
    private readonly ITaLeaveBalanceReadService _read;

    public MyTaLeaveBalanceController(ITaLeaveBalanceReadService read) => _read = read;

    [HttpGet("leave-balance")]
    public async Task<IActionResult> GetMyLeaveBalance([FromQuery] MyTaLeaveBalanceQuery q, CancellationToken ct)
        => ApiOk(await _read.GetMineAsync(q, ct)); // Kiểm tra đầu vào: MyTaLeaveBalanceQueryValidator
}
