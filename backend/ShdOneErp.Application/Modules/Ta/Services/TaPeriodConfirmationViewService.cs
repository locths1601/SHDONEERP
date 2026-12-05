using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Xác nhận công (T34) — phía đọc. Tiến độ và danh sách của một kỳ: <c>ta.period.manage</c> tại pháp nhân của kỳ, kiểm ở đây rồi thủ
/// tục đọc lọc lại (<c>sp_Ta_PeriodConfirmation_*</c>, hai lớp độc lập). "Của tôi": chỉ đăng nhập; thủ tục lấy nhân viên từ tài khoản.
/// </summary>
public class TaPeriodConfirmationViewService : ITaPeriodConfirmationViewService
{
    public const string ManagePermission = TaPeriodWriteService.ManagePermission;

    private readonly ITaPeriodConfirmationReadService _read;
    private readonly ITaPeriodReadService _periods;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly TimeProvider _clock;

    public TaPeriodConfirmationViewService(ITaPeriodConfirmationReadService read, ITaPeriodReadService periods, ICurrentUser currentUser,
        IPermissionResolver permissionResolver, TimeProvider clock)
    {
        _read = read;
        _periods = periods;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _clock = clock;
    }

    public async Task<Result<TaPeriodConfirmationSummaryDto>> GetSummaryAsync(Guid periodId, CancellationToken ct = default)
    {
        if (await RefusalAsync<TaPeriodConfirmationSummaryDto>(periodId, ct) is { } refused) return refused;
        var summary = await _read.GetSummaryAsync(periodId, ct);
        return summary == null
            ? Result<TaPeriodConfirmationSummaryDto>.Fail("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân của kỳ công này.")
            : Result<TaPeriodConfirmationSummaryDto>.Ok(summary);
    }

    public async Task<Result<PagedResult<TaPeriodConfirmationDto>>> GetPagedAsync(Guid periodId, TaPeriodConfirmationQuery query,
        CancellationToken ct = default)
    {
        if (await RefusalAsync<PagedResult<TaPeriodConfirmationDto>>(periodId, ct) is { } refused) return refused;
        return Result<PagedResult<TaPeriodConfirmationDto>>.Ok(await _read.GetPagedAsync(periodId, query, ct));
    }

    public async Task<Result<IReadOnlyList<TaMyConfirmationDto>>> GetMineAsync(CancellationToken ct = default)
    {
        if (_currentUser.UserId is null)
            return Result<IReadOnlyList<TaMyConfirmationDto>>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var rows = await _read.GetMineAsync(ct);
        var now = _clock.GetUtcNow();
        foreach (var row in rows)
        {
            var today = DateOnly.FromDateTime(TaLegalEntityTime.LocalTime(row.LegalEntityId, now));
            row.CanRespond = row.PeriodStatus == TaPeriodStatuses.EmployeeConfirming
                             && row.Status == TaConfirmationStatuses.Pending
                             && (row.ConfirmationDueDate is not { } due || today <= DateOnly.FromDateTime(due));
        }
        return Result<IReadOnlyList<TaMyConfirmationDto>>.Ok(rows);
    }

    /// <summary>NULL = được xem; ngược lại là lỗi trả về (chưa đăng nhập, kỳ không thấy, thiếu quyền quản lý kỳ tại pháp nhân của kỳ).</summary>
    private async Task<Result<T>?> RefusalAsync<T>(Guid periodId, CancellationToken ct)
    {
        if (_currentUser.UserId is not { } userId) return Result<T>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        var period = await _periods.GetByIdAsync(periodId, ct);
        if (period == null) return Result<T>.Fail("NOT_FOUND", "Không tìm thấy kỳ công, hoặc kỳ nằm ngoài phạm vi bạn được xem.");
        if (!await TaPermissions.HasAsync(_permissionResolver, userId, ManagePermission, period.LegalEntityId, ct))
            return Result<T>.Fail("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân của kỳ công này.");
        return null;
    }
}
