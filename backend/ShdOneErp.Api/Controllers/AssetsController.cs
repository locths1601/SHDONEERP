using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Asset;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Quản lý Tài sản & Cấp phát (AST-01):
/// - Danh mục, Hồ sơ tài sản 360, Cấp phát / Thu hồi / Điều chuyển
/// - Nhân viên tự xem & ký nhận điện tử ("Tài sản của tôi")
/// - Kiểm soát thu hồi tài sản nhân sự nghỉ việc (HRM Offboarding Clearance)
/// </summary>
[Route("api/v1")]
[Authorize]
public class AssetsController : ApiControllerBase
{
    private readonly IAssetWriteService _service;

    public AssetsController(IAssetWriteService service)
    {
        _service = service;
    }

    // =========================================================================
    // Categories
    // =========================================================================

    [HttpGet("assets/categories")]
    [Authorize(Policy = "Permission:asset.catalog.view")]
    public async Task<IActionResult> GetCategories([FromQuery] bool includeInactive = false, CancellationToken ct = default)
        => FromResult(await _service.GetCategoriesAsync(includeInactive, ct));

    [HttpPost("assets/categories")]
    [Authorize(Policy = "Permission:asset.catalog.manage")]
    public async Task<IActionResult> CreateCategory([FromBody] SaveAssetCategoryRequest request, CancellationToken ct = default)
        => FromResult(await _service.CreateCategoryAsync(request, ct));

    [HttpPut("assets/categories/{id:guid}")]
    [Authorize(Policy = "Permission:asset.catalog.manage")]
    public async Task<IActionResult> UpdateCategory([FromRoute] Guid id, [FromBody] SaveAssetCategoryRequest request, CancellationToken ct = default)
        => FromResult(await _service.UpdateCategoryAsync(id, request, ct));

    // =========================================================================
    // Assets Registry & Dashboard
    // =========================================================================

    [HttpGet("assets/dashboard")]
    [Authorize(Policy = "Permission:asset.item.view")]
    public async Task<IActionResult> GetDashboard([FromQuery] Guid? legalEntityId, CancellationToken ct = default)
        => FromResult(await _service.GetDashboardSummaryAsync(legalEntityId, ct));

    [HttpGet("assets")]
    [Authorize(Policy = "Permission:asset.item.view")]
    public async Task<IActionResult> List([FromQuery] AssetListQuery query, CancellationToken ct = default)
        => FromResult(await _service.GetPagedAsync(query, ct));

    [HttpGet("assets/{id:guid}")]
    [Authorize(Policy = "Permission:asset.item.view")]
    public async Task<IActionResult> GetById([FromRoute] Guid id, CancellationToken ct = default)
        => FromResult(await _service.GetByIdAsync(id, ct));

    [HttpPost("assets")]
    [Authorize(Policy = "Permission:asset.item.create")]
    public async Task<IActionResult> Create([FromBody] CreateAssetRequest request, CancellationToken ct = default)
        => FromResult(await _service.CreateAssetAsync(request, ct));

    [HttpPut("assets/{id:guid}")]
    [Authorize(Policy = "Permission:asset.item.edit")]
    public async Task<IActionResult> Update([FromRoute] Guid id, [FromBody] UpdateAssetRequest request, CancellationToken ct = default)
        => FromResult(await _service.UpdateAssetAsync(id, request, ct));

    [HttpPost("assets/{id:guid}/status")]
    [Authorize(Policy = "Permission:asset.item.edit")]
    public async Task<IActionResult> ChangeStatus([FromRoute] Guid id, [FromBody] ChangeAssetStatusRequest request, CancellationToken ct = default)
        => FromResult(await _service.ChangeAssetStatusAsync(id, request, ct));

    // =========================================================================
    // Operations: Allocate / Return / Transfer
    // =========================================================================

    [HttpPost("assets/allocate")]
    [Authorize(Policy = "Permission:asset.allocation.execute")]
    public async Task<IActionResult> Allocate([FromBody] AllocateAssetRequest request, CancellationToken ct = default)
        => FromResult(await _service.AllocateAsync(request, ct));

    [HttpPost("assets/return")]
    [Authorize(Policy = "Permission:asset.allocation.execute")]
    public async Task<IActionResult> Return([FromBody] ReturnAssetRequest request, CancellationToken ct = default)
        => FromResult(await _service.ReturnAsync(request, ct));

    [HttpPost("assets/transfer")]
    [Authorize(Policy = "Permission:asset.allocation.execute")]
    public async Task<IActionResult> Transfer([FromBody] TransferAssetRequest request, CancellationToken ct = default)
        => FromResult(await _service.TransferAsync(request, ct));

    // =========================================================================
    // Employee Self-Service ("Tài sản của tôi")
    // =========================================================================

    [HttpGet("my-assets")]
    public async Task<IActionResult> GetMyAssets(CancellationToken ct = default)
        => FromResult(await _service.GetMyOverviewAsync(ct));

    [HttpPost("my-assets/allocations/{allocationId:guid}/confirm")]
    public async Task<IActionResult> ConfirmMyAllocation([FromRoute] Guid allocationId, [FromBody] ConfirmMyAssetRequest request, CancellationToken ct = default)
        => FromResult(await _service.ConfirmMyAllocationAsync(allocationId, request, ct));

    [HttpPost("my-assets/allocations/{allocationId:guid}/dispute")]
    public async Task<IActionResult> DisputeMyAllocation([FromRoute] Guid allocationId, [FromBody] DisputeMyAssetRequest request, CancellationToken ct = default)
        => FromResult(await _service.DisputeMyAllocationAsync(allocationId, request, ct));

    // =========================================================================
    // Offboarding Clearances
    // =========================================================================

    [HttpGet("assets/clearances")]
    [Authorize(Policy = "Permission:asset.clearance.manage")]
    public async Task<IActionResult> GetClearances([FromQuery] AssetClearanceQuery query, CancellationToken ct = default)
        => FromResult(await _service.GetClearancesPagedAsync(query, ct));

    [HttpPost("assets/clearances/sync")]
    [Authorize(Policy = "Permission:asset.clearance.manage")]
    public async Task<IActionResult> SyncClearances([FromQuery] Guid? legalEntityId, CancellationToken ct = default)
        => FromResult(await _service.SyncOffboardingClearancesAsync(legalEntityId, ct));

    [HttpPost("assets/clearances/{id:guid}/resolve")]
    [Authorize(Policy = "Permission:asset.clearance.manage")]
    public async Task<IActionResult> ResolveClearance([FromRoute] Guid id, [FromBody] ResolveClearanceRequest request, CancellationToken ct = default)
        => FromResult(await _service.ResolveClearanceAsync(id, request, ct));

    // =========================================================================
    // Asset Requisition & Approval Workflow
    // =========================================================================

    [HttpGet("assets/requests")]
    [Authorize(Policy = "Permission:asset.request.view")]
    public async Task<IActionResult> GetRequests([FromQuery] AssetRequestListQuery query, CancellationToken ct = default)
        => FromResult(await _service.GetRequestsPagedAsync(query, ct));

    [HttpGet("assets/requests/{id:guid}")]
    public async Task<IActionResult> GetRequestById([FromRoute] Guid id, CancellationToken ct = default)
        => FromResult(await _service.GetRequestByIdAsync(id, ct));

    [HttpPost("assets/requests")]
    public async Task<IActionResult> CreateRequest([FromBody] CreateAssetRequestDto request, CancellationToken ct = default)
        => FromResult(await _service.CreateRequestAsync(request, ct));

    [HttpPost("assets/requests/{id:guid}/submit")]
    public async Task<IActionResult> SubmitRequest([FromRoute] Guid id, [FromBody] DecideAssetRequestDto request, CancellationToken ct = default)
        => FromResult(await _service.SubmitRequestAsync(id, request.RowVersionBase64, ct));

    [HttpPost("assets/requests/{id:guid}/approve")]
    [Authorize(Policy = "Permission:asset.request.approve")]
    public async Task<IActionResult> ApproveRequest([FromRoute] Guid id, [FromBody] DecideAssetRequestDto request, CancellationToken ct = default)
        => FromResult(await _service.ApproveRequestAsync(id, request, ct));

    [HttpPost("assets/requests/{id:guid}/reject")]
    [Authorize(Policy = "Permission:asset.request.approve")]
    public async Task<IActionResult> RejectRequest([FromRoute] Guid id, [FromBody] DecideAssetRequestDto request, CancellationToken ct = default)
        => FromResult(await _service.RejectRequestAsync(id, request, ct));

    [HttpPost("assets/requests/{id:guid}/cancel")]
    public async Task<IActionResult> CancelRequest([FromRoute] Guid id, [FromBody] DecideAssetRequestDto request, CancellationToken ct = default)
        => FromResult(await _service.CancelRequestAsync(id, request, ct));

    [HttpPost("assets/requests/{id:guid}/fulfill")]
    [Authorize(Policy = "Permission:asset.allocation.execute")]
    public async Task<IActionResult> FulfillRequest([FromRoute] Guid id, [FromBody] FulfillAssetRequestDto request, CancellationToken ct = default)
        => FromResult(await _service.FulfillRequestItemAsync(id, request, ct));
}
