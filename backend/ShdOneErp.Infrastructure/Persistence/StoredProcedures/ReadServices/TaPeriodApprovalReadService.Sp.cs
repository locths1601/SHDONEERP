using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc đối tượng duyệt bảng công đơn vị qua SP (migration 20261205_0148); thủ tục tự lọc theo người gọi.</summary>
public class TaPeriodApprovalReadService : ITaPeriodApprovalReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public TaPeriodApprovalReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<IReadOnlyList<TaPeriodApprovalDto>> GetByPeriodAsync(Guid periodId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaPeriodApprovalDto>("sp_Ta_PeriodApproval_GetList",
            new { CurrentUserId = _currentUser.UserId, PeriodId = periodId }, ct);

    public Task<IReadOnlyList<TaPeriodApprovalDto>> GetInboxAsync(CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaPeriodApprovalDto>("sp_Ta_PeriodApproval_GetInbox",
            new { CurrentUserId = _currentUser.UserId }, ct);

    public Task<TaPeriodApprovalDto?> GetByIdAsync(Guid id, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<TaPeriodApprovalDto>("sp_Ta_PeriodApproval_GetById",
            new { CurrentUserId = _currentUser.UserId, Id = id }, ct);

    public Task<IReadOnlyList<TaPeriodApprovalEmployeeDto>> GetEmployeesAsync(Guid id, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<TaPeriodApprovalEmployeeDto>("sp_Ta_PeriodApproval_GetEmployees",
            new { CurrentUserId = _currentUser.UserId, Id = id }, ct);
}
