using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.AdmissionVisa.DTOs;
using ShdOneErp.Application.Modules.AdmissionVisa.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Hồ sơ visa theo hồ sơ du học (PO-3 06/12/2026, US-KR-11 — phần lõi).
/// Policy chặn ở cổng; service kiểm lại quyền theo phạm vi LE/BU/Branch của hồ sơ du học (fail-closed).
/// </summary>
[ApiController]
[Authorize]
public class VisaCasesController : ApiControllerBase
{
    private readonly IVisaCaseReadService _readService;
    private readonly IVisaCaseWriteService _writeService;
    private readonly ICurrentUser _currentUser;

    public VisaCasesController(IVisaCaseReadService readService, IVisaCaseWriteService writeService, ICurrentUser currentUser)
    {
        _readService = readService;
        _writeService = writeService;
        _currentUser = currentUser;
    }

    private bool IsAuthenticatedUser => (_currentUser.UserId ?? Guid.Empty) != Guid.Empty;

    private IActionResult Unauthenticated() =>
        ApiError("UNAUTHORIZED", "Người dùng chưa xác thực.", StatusCodes.Status401Unauthorized);

    /// <summary>Hồ sơ visa và các lần nộp (mới nhất trước). Chưa có lần nộp nào hoặc ngoài phạm vi: data = null.</summary>
    [HttpGet("api/v1/admissions/applications/{applicationId:guid}/visa")]
    [Authorize(Policy = "Permission:admission.visa.view")]
    public async Task<IActionResult> Get([FromRoute] Guid applicationId, CancellationToken cancellationToken)
    {
        if (!IsAuthenticatedUser) return Unauthenticated();
        return ApiOk(await _readService.GetByApplicationIdAsync(applicationId, cancellationToken));
    }

    [HttpPost("api/v1/admissions/applications/{applicationId:guid}/visa/attempts")]
    [Authorize(Policy = "Permission:admission.visa.manage")]
    public async Task<IActionResult> CreateAttempt([FromRoute] Guid applicationId, [FromBody] CreateVisaAttemptRequest request, CancellationToken cancellationToken)
    {
        if (!IsAuthenticatedUser) return Unauthenticated();
        return FromVisaResult(await _writeService.CreateAttemptAsync(applicationId, request, cancellationToken));
    }

    [HttpPost("api/v1/admissions/visa/attempts/{attemptId:guid}/progress")]
    [Authorize(Policy = "Permission:admission.visa.manage")]
    public async Task<IActionResult> UpdateProgress([FromRoute] Guid attemptId, [FromBody] UpdateVisaAttemptProgressRequest request, CancellationToken cancellationToken)
    {
        if (!IsAuthenticatedUser) return Unauthenticated();
        return FromVisaResult(await _writeService.UpdateProgressAsync(attemptId, request, cancellationToken));
    }

    [HttpPost("api/v1/admissions/visa/attempts/{attemptId:guid}/result")]
    [Authorize(Policy = "Permission:admission.visa.approve")]
    public async Task<IActionResult> RecordResult([FromRoute] Guid attemptId, [FromBody] RecordVisaResultRequest request, CancellationToken cancellationToken)
    {
        if (!IsAuthenticatedUser) return Unauthenticated();
        return FromVisaResult(await _writeService.RecordResultAsync(attemptId, request, cancellationToken));
    }

    /// <summary>Lỗi trạng thái của hồ sơ visa là đụng độ với dữ liệu hiện có → 409, để màn hình tải lại.</summary>
    private IActionResult FromVisaResult(Result result) => result.ErrorCode switch
    {
        "DUPLICATE_RECEIPT" or "VISA_ATTEMPT_OPEN" or "VISA_ALREADY_GRANTED" or "VISA_ATTEMPT_CLOSED"
            => ApiError(result.ErrorCode, result.Message ?? "Hồ sơ visa đã thay đổi.", StatusCodes.Status409Conflict),
        _ => result is Result<Guid> typed ? FromResult(typed) : FromResult(result)
    };
}
