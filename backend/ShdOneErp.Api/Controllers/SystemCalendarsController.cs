using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Scheduling;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// FND-CAL — lịch làm việc dùng chung (CRM Phase B — B0, SCR-SYS-CAL). Đọc: mọi người dùng đăng nhập (hiển thị hạn SLA);
/// ghi: <c>system.calendar.manage</c> (kiểm thêm ở service).
/// </summary>
[ApiController]
[Authorize]
[Route("api/v1/system/calendars")]
public class SystemCalendarsController : ApiControllerBase
{
    private readonly IBusinessCalendarReadService _read;
    private readonly IBusinessCalendarAdminService _admin;

    public SystemCalendarsController(IBusinessCalendarReadService read, IBusinessCalendarAdminService admin)
    {
        _read = read;
        _admin = admin;
    }

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct) => ApiOk(await _read.GetListAsync(ct));

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
    {
        var cal = await _read.GetByIdAsync(id, ct);
        return cal is null ? ApiError("NOT_FOUND", "Không tìm thấy lịch.", StatusCodes.Status404NotFound) : ApiOk(cal);
    }

    [HttpPost]
    [Authorize(Policy = "Permission:" + SchedulingPermissions.CalendarManage)]
    public async Task<IActionResult> Create([FromBody] SaveBusinessCalendarRequest request, CancellationToken ct)
    {
        var result = await _admin.CreateAsync(request, ct);
        return result.Success ? ApiCreated($"/api/v1/system/calendars/{result.Data}", await _read.GetByIdAsync(result.Data, ct), result.Message) : FromResult(result);
    }

    [HttpPut("{id:guid}")]
    [Authorize(Policy = "Permission:" + SchedulingPermissions.CalendarManage)]
    public async Task<IActionResult> Update(Guid id, [FromBody] SaveBusinessCalendarRequest request, CancellationToken ct)
    {
        var result = await _admin.UpdateAsync(id, request, ct);
        return result.Success ? ApiOk(await _read.GetByIdAsync(id, ct), result.Message) : FromResult(result);
    }

    /// <summary>Thử tính hạn: thời điểm bắt đầu + N phút làm việc theo lịch (hoặc lịch áp dụng cho phạm vi).</summary>
    [HttpPost("preview")]
    public async Task<IActionResult> Preview([FromBody] CalendarPreviewRequest request, CancellationToken ct) =>
        FromResult(await _admin.PreviewAsync(request, ct));
}
