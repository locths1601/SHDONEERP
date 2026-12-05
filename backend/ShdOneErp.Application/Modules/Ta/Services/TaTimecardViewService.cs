using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Màn bảng công (TA_CORE_SPEC_V1 §7, §8; ticket T16): lưới nhân viên × ngày và chi tiết một ngày.
/// Lớp này chỉ làm MỘT việc: kiểm tra quyền theo pháp nhân ở tầng service (policy của endpoint chỉ là cổng ngoài), rồi đọc qua
/// <see cref="ITaTimecardReadService"/> — thủ tục đọc lại lọc theo quyền của từng dòng nên hai lớp kiểm tra độc lập nhau.
///  - Xem: <c>ta.timecard.view</c> tại pháp nhân.
///  - Phần debug của một ngày: thêm <c>ta.timecard.manage</c> tại pháp nhân của ngày đó; không có quyền thì TỪ CHỐI cả lời gọi
///    (không lặng lẽ trả thiếu phần debug) và lời gọi thường không bao giờ kèm ghi chú debug của engine.
/// </summary>
public class TaTimecardViewService : ITaTimecardViewService
{
    public const string ViewPermission = "ta.timecard.view";
    public const string ManagePermission = "ta.timecard.manage";

    private readonly ITaTimecardReadService _read;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public TaTimecardViewService(ITaTimecardReadService read, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _read = read;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    public async Task<Result<PagedResult<TaTimecardGridRowDto>>> GetGridAsync(TaTimecardGridQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId)
            return Result<PagedResult<TaTimecardGridRowDto>>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (query.LegalEntityId is { } legalEntityId && !await HasAsync(userId, ViewPermission, legalEntityId, ct))
            return Result<PagedResult<TaTimecardGridRowDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem bảng công của pháp nhân này.");

        return Result<PagedResult<TaTimecardGridRowDto>>.Ok(await _read.GetGridAsync(query, ct));
    }

    public async Task<Result<TaTimecardDayDetailDto>> GetDayAsync(Guid employeeId, DateOnly workDate, bool debug, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId)
            return Result<TaTimecardDayDetailDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var data = await _read.GetDayDetailAsync(employeeId, workDate, ct);
        if (data is null)
            return Result<TaTimecardDayDetailDto>.Fail("NOT_FOUND", "Ngày này chưa có kết quả tính công, hoặc nằm ngoài phạm vi bạn được xem.");

        var legalEntityId = data.Day.LegalEntityId;
        if (!await HasAsync(userId, ViewPermission, legalEntityId, ct))
            return Result<TaTimecardDayDetailDto>.Fail("FORBIDDEN", "Bạn không có quyền xem bảng công của pháp nhân này.");
        if (debug && !await HasAsync(userId, ManagePermission, legalEntityId, ct))
            return Result<TaTimecardDayDetailDto>.Fail("FORBIDDEN", "Bạn không có quyền xem thông tin debug của bảng công.");

        return Result<TaTimecardDayDetailDto>.Ok(new TaTimecardDayDetailDto
        {
            // Ghi chú debug của engine chỉ đi theo phần Debug.
            Day = data.Day with { DebugNote = null },
            Effective = data.Effective,
            Overrides = data.Overrides,
            Debug = debug ? new TaTimecardDayDebugDto { DebugNote = data.Day.DebugNote, Run = data.Run } : null,
        });
    }

    private Task<bool> HasAsync(Guid userId, string permission, Guid legalEntityId, CancellationToken ct)
        => TaPermissions.HasAsync(_permissionResolver, userId, permission, legalEntityId, ct);
}
