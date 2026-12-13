using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.EOffice.Stationery;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Văn phòng số — Hành chính: văn phòng phẩm (EO-13, EO-14). Policy trên từng action là cổng ngoài; service kiểm lại quyền tại
/// pháp nhân của mặt hàng / đề nghị, SP đọc lọc theo quyền trong SQL. Hai người cấp cùng một mặt hàng → người sau nhận 409.
/// Cổng chung của màn hình là <c>eoffice.stationery_request.view</c> (mọi vai trò VPP đều có quyền này).
/// </summary>
[Route("api/v1/eoffice/stationery")]
[Authorize]
public class EOfficeStationeryController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:eoffice.stationery_request.view";
    private const string CreatePolicy = "Permission:eoffice.stationery_request.create";
    private const string ApprovePolicy = "Permission:eoffice.stationery_request.approve";
    private const string ManagePolicy = "Permission:eoffice.stationery.manage";
    private const string ImportPolicy = "Permission:eoffice.stationery.import";
    private const long ImportRequestBytes = 6 * 1024 * 1024;

    private readonly IStationeryService _stationery;
    private const string ExportPolicy = "Permission:eoffice.stationery.export";

    private readonly IStationeryItemImportService _import;
    private readonly IStationeryReportService _reports;

    public EOfficeStationeryController(IStationeryService stationery, IStationeryItemImportService import, IStationeryReportService reports)
    {
        _stationery = stationery;
        _import = import;
        _reports = reports;
    }

    // ---------------------------------------------------------------- Ô chọn
    /// <summary>Pháp nhân theo mục đích: Request (lập đề nghị), Approve (duyệt cấp), Manage (kho), Any.</summary>
    [HttpGet("legal-entity-options")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetLegalEntityOptions([FromQuery] string? purpose, CancellationToken ct)
        => ApiOk(await _stationery.GetLegalEntityOptionsAsync(purpose, ct));

    // ---------------------------------------------------------------- EO-13 danh mục và kho
    [HttpGet("items")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetItems([FromQuery] StationeryItemQuery query, CancellationToken ct)
        => ApiOk(await _stationery.GetItemsAsync(query, ct));

    [HttpGet("groups")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetGroups([FromQuery] Guid legalEntityId, CancellationToken ct)
        => ApiOk(await _stationery.GetGroupsAsync(legalEntityId, ct));

    [HttpGet("items/{id:guid}/movements")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetMovements(Guid id, [FromQuery] int pageNumber = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default)
        => ApiOk(await _stationery.GetMovementsAsync(id, pageNumber, pageSize, ct));

    [HttpPost("items")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateItem([FromBody] SaveStationeryItemRequest request, CancellationToken ct)
        => FromResult(await _stationery.CreateItemAsync(request, ct));

    [HttpPut("items/{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateItem(Guid id, [FromBody] SaveStationeryItemRequest request, CancellationToken ct)
        => FromResult(await _stationery.UpdateItemAsync(id, request, ct));

    [HttpPost("items/{id:guid}/receipts")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> Receive(Guid id, [FromBody] StationeryReceiptRequest request, CancellationToken ct)
        => FromResult(await _stationery.ReceiveAsync(id, request, ct));

    [HttpPost("items/{id:guid}/adjustments")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> Adjust(Guid id, [FromBody] StationeryAdjustmentRequest request, CancellationToken ct)
        => FromResult(await _stationery.AdjustAsync(id, request, ct));

    // ---------------------------------------------------------------- EO-14 đề nghị
    /// <summary>Đề nghị của tôi (view=Mine) hoặc đề nghị cần duyệt cấp (view=All — SP chỉ trả pháp nhân người gọi có quyền duyệt).</summary>
    [HttpGet("requests")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetRequests([FromQuery] StationeryRequestQuery query, CancellationToken ct)
        => ApiOk(await _stationery.GetRequestsAsync(query, ct));

    [HttpGet("requests/{id:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetRequest(Guid id, CancellationToken ct)
        => FromResult(await _stationery.GetRequestAsync(id, ct));

    [HttpPost("requests")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> CreateRequest([FromBody] CreateStationeryRequestRequest request, CancellationToken ct)
        => FromResult(await _stationery.CreateRequestAsync(request, ct));

    [HttpPost("requests/{id:guid}/cancel")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> CancelRequest(Guid id, [FromBody] DecideStationeryRequestRequest request, CancellationToken ct)
        => FromResult(await _stationery.CancelRequestAsync(id, request, ct));

    [HttpPost("requests/{id:guid}/reject")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> RejectRequest(Guid id, [FromBody] DecideStationeryRequestRequest request, CancellationToken ct)
        => FromResult(await _stationery.RejectRequestAsync(id, request, ct));

    [HttpPost("requests/{id:guid}/issue")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> IssueRequest(Guid id, [FromBody] IssueStationeryRequestRequest request, CancellationToken ct)
        => FromResult(await _stationery.IssueRequestAsync(id, request, ct));

    // ---------------------------------------------------------------- HC-V01 nhập danh mục từ Excel
    /// <summary>File mẫu .xlsx (sheet nhập + hướng dẫn).</summary>
    [HttpGet("items/import/template")]
    [Authorize(Policy = ImportPolicy)]
    public async Task<IActionResult> ImportTemplate(CancellationToken ct)
    {
        var result = await _import.TemplateAsync(ct);
        return result.Success ? File(result.Data!.Content, result.Data.ContentType, result.Data.FileName) : FromResult(result);
    }

    /// <summary>Đọc và kiểm tra tệp cho kho của một pháp nhân; trả từng dòng kèm lỗi, không ghi gì.</summary>
    [HttpPost("items/import/preview")]
    [Authorize(Policy = ImportPolicy)]
    [RequestSizeLimit(ImportRequestBytes)]
    public async Task<IActionResult> ImportPreview([FromQuery] Guid legalEntityId, IFormFile? file, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _import.PreviewAsync(legalEntityId, new FormFileUpload(file), ct));

    /// <summary>Lưu chính tệp đã xem trước: kiểm tra lại toàn bộ, còn dòng lỗi thì không ghi dòng nào.</summary>
    [HttpPost("items/import/commit")]
    [Authorize(Policy = ImportPolicy)]
    [RequestSizeLimit(ImportRequestBytes)]
    public async Task<IActionResult> ImportCommit([FromQuery] Guid legalEntityId, IFormFile? file, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _import.CommitAsync(legalEntityId, new FormFileUpload(file), ct));

    // ---------------------------------------------------------------- HC-V06 báo cáo cấp phát
    /// <summary>Số lượng thực cấp theo tháng × phòng ban × mặt hàng (tối đa 12 tháng). SP lọc quyền tại pháp nhân.</summary>
    [HttpGet("reports/issues")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetIssueReport([FromQuery] StationeryIssueReportQuery query, CancellationToken ct)
        => FromResult(await _reports.GetIssueReportAsync(query, ct));

    /// <summary>Xuất báo cáo cấp phát ra Excel (cần eoffice.stationery.export tại pháp nhân).</summary>
    [HttpGet("reports/issues/export")]
    [Authorize(Policy = ExportPolicy)]
    public async Task<IActionResult> ExportIssueReport([FromQuery] StationeryIssueReportQuery query, CancellationToken ct)
    {
        var result = await _reports.ExportIssueReportAsync(query, ct);
        return result.Success ? File(result.Data!.Content, result.Data.ContentType, result.Data.FileName) : FromResult(result);
    }

    private sealed class FormFileUpload : ShdOneErp.Application.Modules.Hrm.Legal.IUploadedFile
    {
        private readonly IFormFile _file;
        public FormFileUpload(IFormFile file) => _file = file;
        public string FileName => _file.FileName;
        public string ContentType => string.IsNullOrWhiteSpace(_file.ContentType) ? "application/octet-stream" : _file.ContentType;
        public long Length => _file.Length;
        public Stream OpenReadStream() => _file.OpenReadStream();
    }
}
