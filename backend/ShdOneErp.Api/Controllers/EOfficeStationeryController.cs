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

    private readonly IStationeryService _stationery;

    public EOfficeStationeryController(IStationeryService stationery) => _stationery = stationery;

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
}
