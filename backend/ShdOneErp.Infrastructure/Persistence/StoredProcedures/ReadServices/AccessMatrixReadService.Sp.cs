using System.Text.Json;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Identity.AccessMatrix;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc ma trận phân quyền qua SP (migration 20261127_0069). SP tự fail-closed theo @CurrentUserId.</summary>
public class AccessMatrixReadService : IAccessMatrixReadService
{
    private static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public AccessMatrixReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public Task<AccessMatrixDto> GetAsync(CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync("sp_Identity_AccessMatrix_Get",
            async reader => new AccessMatrixDto
            {
                Permissions = await reader.ReadListAsync<AccessMatrixPermissionDto>(),
                Groups = await reader.ReadListAsync<AccessMatrixGroupDto>(),
                Grants = await reader.ReadListAsync<AccessMatrixGrantDto>(),
            }, new { CurrentUserId = _currentUser.UserId }, ct);

    public async Task<PagedResult<MembershipMatrixRowDto>> GetMembershipsAsync(MembershipMatrixQuery query, CancellationToken ct = default)
    {
        var page = await _sp.ExecuteStoredProcedurePagedAsync<MembershipMatrixRowDto>("sp_Identity_AccessMatrix_GetMemberships", new
        {
            query.SearchTerm,
            query.UserGroupId,
            query.PageNumber,
            query.PageSize,
            CurrentUserId = _currentUser.UserId,
        }, cancellationToken: ct);
        foreach (var row in page.Items)
            row.Memberships = string.IsNullOrEmpty(row.MembershipsJson)
                ? Array.Empty<MatrixMembershipDto>()
                : JsonSerializer.Deserialize<List<MatrixMembershipDto>>(row.MembershipsJson, Json) ?? new List<MatrixMembershipDto>();
        return page;
    }

    public Task<IReadOnlyList<PermissionHolderDto>> GetHoldersAsync(Guid permissionId, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureListAsync<PermissionHolderDto>("sp_Identity_Permission_GetHolders",
            new { PermissionId = permissionId, CurrentUserId = _currentUser.UserId }, ct);
}
