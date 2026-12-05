using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Bảng công đơn vị (T35) — phía đọc. Hai lớp kiểm tra độc lập: service kiểm quyền theo pháp nhân của kỳ, thủ tục đọc lọc lại
/// theo người được giao / quyền của từng dòng (<c>sp_Ta_PeriodApproval_*</c>).
/// </summary>
public class TaPeriodApprovalViewService : ITaPeriodApprovalViewService
{
    public const string ViewPermission = TaPeriodViewService.ViewPermission;

    private const string NotFoundMessage = "Không tìm thấy bảng công đơn vị, hoặc bảng công nằm ngoài phạm vi bạn được xem.";
    private const string ForbiddenMessage = "Bảng công đơn vị này không được giao cho bạn và bạn không có quyền xem / duyệt tại pháp nhân của kỳ.";

    private readonly ITaPeriodApprovalReadService _read;
    private readonly ITaPeriodReadService _periods;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public TaPeriodApprovalViewService(ITaPeriodApprovalReadService read, ITaPeriodReadService periods, ICurrentUser currentUser,
        IPermissionResolver permissionResolver)
    {
        _read = read;
        _periods = periods;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    public async Task<Result<IReadOnlyList<TaPeriodApprovalDto>>> GetByPeriodAsync(Guid periodId, CancellationToken ct = default)
    {
        if (_currentUser.UserId is null) return Unauthorized<IReadOnlyList<TaPeriodApprovalDto>>();
        var period = await _periods.GetByIdAsync(periodId, ct);
        if (period == null)
            return Result<IReadOnlyList<TaPeriodApprovalDto>>.Fail("NOT_FOUND", "Không tìm thấy kỳ công, hoặc kỳ nằm ngoài phạm vi bạn được xem.");
        if (!await HasAsync(ViewPermission, period.LegalEntityId, ct))
            return Result<IReadOnlyList<TaPeriodApprovalDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem bảng công của pháp nhân này.");
        return Result<IReadOnlyList<TaPeriodApprovalDto>>.Ok(await _read.GetByPeriodAsync(periodId, ct));
    }

    public async Task<Result<IReadOnlyList<TaPeriodApprovalDto>>> GetInboxAsync(CancellationToken ct = default)
    {
        if (_currentUser.UserId is null) return Unauthorized<IReadOnlyList<TaPeriodApprovalDto>>();
        return Result<IReadOnlyList<TaPeriodApprovalDto>>.Ok(await _read.GetInboxAsync(ct));
    }

    public async Task<Result<TaPeriodApprovalDto>> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        if (_currentUser.UserId is null) return Unauthorized<TaPeriodApprovalDto>();
        var approval = await _read.GetByIdAsync(id, ct);
        if (approval == null) return Result<TaPeriodApprovalDto>.Fail("NOT_FOUND", NotFoundMessage);
        if (!await CanSeeAsync(approval, ct)) return Result<TaPeriodApprovalDto>.Fail("FORBIDDEN", ForbiddenMessage);
        return Result<TaPeriodApprovalDto>.Ok(approval);
    }

    public async Task<Result<IReadOnlyList<TaPeriodApprovalEmployeeDto>>> GetEmployeesAsync(Guid id, CancellationToken ct = default)
    {
        if (_currentUser.UserId is null) return Unauthorized<IReadOnlyList<TaPeriodApprovalEmployeeDto>>();
        var approval = await _read.GetByIdAsync(id, ct);
        if (approval == null) return Result<IReadOnlyList<TaPeriodApprovalEmployeeDto>>.Fail("NOT_FOUND", NotFoundMessage);
        if (!await CanSeeAsync(approval, ct)) return Result<IReadOnlyList<TaPeriodApprovalEmployeeDto>>.Fail("FORBIDDEN", ForbiddenMessage);
        return Result<IReadOnlyList<TaPeriodApprovalEmployeeDto>>.Ok(await _read.GetEmployeesAsync(id, ct));
    }

    private async Task<bool> CanSeeAsync(TaPeriodApprovalDto approval, CancellationToken ct)
        => approval.AssignedToMe
           || await HasAsync(TaPeriodApprovalWorkflow.ApprovePermission, approval.LegalEntityId, ct)
           || await HasAsync(ViewPermission, approval.LegalEntityId, ct);

    private Task<bool> HasAsync(string permission, Guid legalEntityId, CancellationToken ct)
        => TaPermissions.HasAsync(_permissionResolver, _currentUser.UserId, permission, legalEntityId, ct);

    private static Result<T> Unauthorized<T>() => Result<T>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
}
