using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Identity.Accounts;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc tài khoản người dùng qua SP (migration 20261127_0068). SP fail-closed theo @CurrentUserId.</summary>
public class UserAccountReadService : IUserAccountReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public UserAccountReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<PagedResult<UserAccountListItemDto>> GetPagedAsync(UserAccountFilterQuery query, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedurePagedAsync<UserAccountListItemDto>("sp_Identity_User_GetPaged", new
        {
            query.SearchTerm,
            query.Status,
            query.HasEmployee,
            query.UserGroupId,
            query.SortBy,
            query.SortOrder,
            query.PageNumber,
            query.PageSize,
            CurrentUserId = _currentUser.UserId,
        }, cancellationToken: ct);

    public Task<UserAccountDetailDto?> GetByIdAsync(Guid id, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync<UserAccountDetailDto?>("sp_Identity_User_GetById",
            async reader =>
            {
                var user = await reader.ReadFirstOrDefaultAsync<UserAccountDetailDto>();
                var employees = await reader.ReadListAsync<UserLinkedEmployeeDto>();
                var memberships = await reader.ReadListAsync<UserMembershipDto>();
                var externalLogins = await reader.ReadListAsync<UserExternalLoginDto>();
                if (user is null) return null;
                user.Employees = employees;
                user.Memberships = memberships;
                user.ExternalLogins = externalLogins;
                return user;
            }, new { Id = id, CurrentUserId = _currentUser.UserId }, ct);

    public Task<IReadOnlyList<UserExternalLoginDto>> GetMyExternalLoginsAsync(CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureListAsync<UserExternalLoginDto>("sp_Identity_User_GetMyExternalLogins",
            new { CurrentUserId = _currentUser.UserId }, ct);

    public Task<IReadOnlyList<UserLookupItemDto>> LookupAsync(string? searchTerm, int top, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureListAsync<UserLookupItemDto>("sp_Identity_User_Lookup",
            new { SearchTerm = searchTerm, Top = top, CurrentUserId = _currentUser.UserId }, ct);

    public Task<PagedResult<BulkCandidateDto>> GetBulkCandidatesAsync(BulkCandidateQuery query, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedurePagedAsync<BulkCandidateDto>("sp_Identity_User_GetBulkCandidates", new
        {
            query.SearchTerm,
            query.LegalEntityId,
            query.PageNumber,
            query.PageSize,
            CurrentUserId = _currentUser.UserId,
        }, cancellationToken: ct);

    public Task<EmployeeAccountInfoDto?> GetEmployeeAccountInfoAsync(Guid employeeId, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureSingleAsync<EmployeeAccountInfoDto>("sp_Hrm_Employee_GetAccountInfo", new { EmployeeId = employeeId }, ct);
}
