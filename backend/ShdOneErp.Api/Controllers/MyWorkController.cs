using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.MyWork;

namespace ShdOneErp.Api.Controllers;

/// <summary>Việc của người đăng nhập (màn Tổng quan). Mỗi loại việc tự kiểm quyền / phạm vi ở service tương ứng.</summary>
[Route("api/v1/me")]
[Authorize]
public class MyWorkController : ApiControllerBase
{
    private readonly ITodayTasksService _today;
    private readonly IHomeOverviewService _overview;

    public MyWorkController(ITodayTasksService today, IHomeOverviewService overview)
    {
        _today = today;
        _overview = overview;
    }

    [HttpGet("today-tasks")]
    public async Task<IActionResult> TodayTasks(CancellationToken ct) => FromResult(await _today.GetAsync(ct));

    /// <summary>
    /// Số liệu "Tình hình hoạt động" trên trang chủ (nhân sự, CRM). Không cần quyền riêng: service chỉ trả khối người dùng
    /// có quyền xem phân hệ, SP lọc theo phạm vi dữ liệu.
    /// </summary>
    [HttpGet("home-overview")]
    public async Task<IActionResult> HomeOverview(CancellationToken ct) => FromResult(await _overview.GetAsync(ct));
}
