using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Nhân viên xác nhận bảng công của mình (TA_CORE_SPEC_V1 §5.1, §6, ticket T34): không cần quyền ta.* — chỉ cần đăng nhập. Không
/// action nào nhận mã nhân viên: service và thủ tục đọc lấy nhân viên từ tài khoản, nên chỉ dòng của chính người gọi được đọc hoặc trả lời
/// (danh sách lý do và test tương ứng: <c>ControllerActionPolicyGuardTests.SignedInOnlyByDesign</c>).
/// </summary>
[Route("api/v1/me/ta/periods")]
[Authorize]
public class MyTaPeriodConfirmationsController : ApiControllerBase
{
    private readonly ITaPeriodConfirmationViewService _view;
    private readonly ITaPeriodConfirmationService _write;

    public MyTaPeriodConfirmationsController(ITaPeriodConfirmationViewService view, ITaPeriodConfirmationService write)
    {
        _view = view;
        _write = write;
    }

    /// <summary>Xác nhận công của tôi ở các kỳ gần đây (kỳ đang chờ tôi trả lời có <c>canRespond = true</c>).</summary>
    [HttpGet("confirmations")]
    public async Task<IActionResult> GetMyConfirmations(CancellationToken ct)
        => FromResult(await _view.GetMineAsync(ct));

    [HttpPost("{periodId:guid}/confirm")]
    public async Task<IActionResult> ConfirmMyTimecard(Guid periodId, CancellationToken ct)
        => FromResult(await _write.ConfirmMineAsync(periodId, ct));

    /// <summary>Khiếu nại các ngày cụ thể — bắt buộc ngày và lý do.</summary>
    [HttpPost("{periodId:guid}/dispute")]
    public async Task<IActionResult> DisputeMyTimecard(Guid periodId, [FromBody] DisputeTaTimecardRequest r, CancellationToken ct)
        => FromResult(await _write.DisputeMineAsync(periodId, r, ct)); // Kiểm tra đầu vào: DisputeTaTimecardRequestValidator
}
