using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.EOffice.Overview;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Văn phòng số — Tổng quan (EO-15). Mở cho người có ít nhất một quyền xem của các phân hệ đã có màn hình;
/// từng ô đếm kiểm quyền riêng trong SP (không có quyền thì 0 và cờ Can* = false).
/// </summary>
[Route("api/v1/eoffice/overview")]
[Authorize]
[RequireAnyPermission("eoffice.meeting.view", "eoffice.newsfeed_post.view", "eoffice.stationery_request.view",
    "eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit", "eoffice.incoming_doc.approve",
    "eoffice.outgoing_doc.view", "eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit", "eoffice.outgoing_doc.approve", "eoffice.outgoing_doc.manage")]
public class EOfficeOverviewController : ApiControllerBase
{
    private readonly IEOfficeOverviewService _overview;

    public EOfficeOverviewController(IEOfficeOverviewService overview) => _overview = overview;

    [HttpGet("counts")]
    public async Task<IActionResult> GetCounts(CancellationToken ct) => ApiOk(await _overview.GetCountsAsync(ct));
}
