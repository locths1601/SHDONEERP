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

    public MyWorkController(ITodayTasksService today) => _today = today;

    [HttpGet("today-tasks")]
    public async Task<IActionResult> TodayTasks(CancellationToken ct) => FromResult(await _today.GetAsync(ct));
}
