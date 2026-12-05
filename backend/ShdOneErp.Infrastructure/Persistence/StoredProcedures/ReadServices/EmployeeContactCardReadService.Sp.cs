using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Accounts;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Thẻ liên hệ nhanh qua sp_Hrm_Employee_GetContactCard (migration 20261127_0072) — SP fail-closed theo @CurrentUserId.</summary>
public class EmployeeContactCardReadService : IEmployeeContactCardService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public EmployeeContactCardReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<Result<EmployeeContactCardDto>> GetByEmployeeAsync(Guid employeeId, CancellationToken ct = default) =>
        LoadAsync(employeeId, null, ct);

    public Task<Result<EmployeeContactCardDto>> GetByUserAsync(Guid userId, CancellationToken ct = default) =>
        LoadAsync(null, userId, ct);

    private async Task<Result<EmployeeContactCardDto>> LoadAsync(Guid? employeeId, Guid? userId, CancellationToken ct)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<EmployeeContactCardDto>.Fail("FORBIDDEN", "Bạn cần đăng nhập để xem thông tin liên hệ.");
        var card = await _sp.ExecuteStoredProcedureSingleAsync<EmployeeContactCardDto>("sp_Hrm_Employee_GetContactCard",
            new { EmployeeId = employeeId, UserId = userId, CurrentUserId = _currentUser.UserId }, ct);
        return card is null
            ? Result<EmployeeContactCardDto>.Fail("NOT_FOUND", "Không tìm thấy thông tin liên hệ.")
            : Result<EmployeeContactCardDto>.Ok(card);
    }
}
