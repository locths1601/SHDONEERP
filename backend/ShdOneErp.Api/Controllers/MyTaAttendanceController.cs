using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// "Công của tôi" — tự phục vụ (TA_CORE_SPEC_V1 §6, §7 <c>POST me/ta/check-in</c>; ticket T07): chỉ cần đăng nhập, không cần
/// quyền <c>ta.*</c>. Không endpoint nào nhận mã nhân viên: service / stored procedure suy ra nhân viên từ tài khoản đăng nhập,
/// nên người gọi chỉ đọc và chấm công được cho chính mình. Chấm công còn cần hồ sơ chấm công bật "check-in web".
/// </summary>
[Route("api/v1/me/ta")]
[Authorize]
public class MyTaAttendanceController : ApiControllerBase
{
    private readonly ITaLogsReadService _read;
    private readonly ITaLogsCheckInService _checkIn;

    public MyTaAttendanceController(ITaLogsReadService read, ITaLogsCheckInService checkIn)
    {
        _read = read;
        _checkIn = checkIn;
    }

    /// <summary>Lịch, công đã tính và log của chính tôi trong một khoảng ngày (bỏ trống = tháng này).</summary>
    [HttpGet("attendance")]
    public async Task<IActionResult> GetMyAttendance([FromQuery] MyTaAttendanceQuery q, CancellationToken ct)
        => ApiOk(await _read.GetMineAsync(q, ct)); // Kiểm tra đầu vào: MyTaAttendanceQueryValidator

    /// <summary>
    /// Chấm công trên web lúc này. Không có thân request: giờ là giờ máy chủ (đổi sang giờ địa phương của pháp nhân).
    /// Bấm lần hai trong cùng phút → 409 <c>DUPLICATE_LOG</c>; hồ sơ không cho phép → 400 <c>WEB_CHECK_IN_NOT_ALLOWED</c>;
    /// tài khoản chưa gắn nhân viên → 400 <c>NO_EMPLOYEE_PROFILE</c>.
    /// </summary>
    [HttpPost("check-in")]
    public async Task<IActionResult> CheckIn(CancellationToken ct)
    {
        var result = await _checkIn.CheckInAsync(ct);
        // Trùng log là xung đột với dữ liệu đang có (409), như HR thêm log tay (TaLogsController.AddLog).
        return result.ErrorCode == "DUPLICATE_LOG"
            ? ApiError(result.ErrorCode, result.Message ?? "Bạn vừa chấm công trong phút này.", StatusCodes.Status409Conflict)
            : FromResult(result);
    }
}
