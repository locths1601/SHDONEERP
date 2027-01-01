using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Stationery;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc văn phòng phẩm qua SP (migration 20261213_0206). Quyền và phạm vi pháp nhân tính trong SQL.</summary>
public sealed class StationeryReader : IStationeryReader
{
    private readonly ISpExecutor _sp;

    public StationeryReader(ISpExecutor sp) => _sp = sp;

    private static int Page(int n) => Math.Max(1, n);
    private static int Size(int n, int fallback) => n <= 0 ? fallback : Math.Min(n, 200);

    public Task<IReadOnlyList<StationeryLegalEntityOptionDto>> GetLegalEntityOptionsAsync(Guid userId, string purpose, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<StationeryLegalEntityOptionDto>("sp_EOffice_Stationery_LegalEntityOption_GetList",
            new { CurrentUserId = userId, Purpose = purpose }, ct);

    public Task<PagedResult<StationeryItemDto>> GetItemsAsync(Guid userId, StationeryItemQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<StationeryItemDto>("sp_EOffice_Stationery_Item_GetPaged", new
        {
            CurrentUserId = userId,
            q.LegalEntityId,
            q.SearchTerm,
            q.GroupName,
            Status = q.Status is "Active" or "Inactive" ? q.Status : null,
            q.LowStockOnly,
            q.SortBy,
            q.SortOrder,
            PageNumber = Page(q.PageNumber),
            PageSize = Size(q.PageSize, 50),
        }, cancellationToken: ct);

    public Task<IReadOnlyList<StationeryGroupDto>> GetGroupsAsync(Guid userId, Guid legalEntityId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<StationeryGroupDto>("sp_EOffice_Stationery_Group_GetList",
            new { CurrentUserId = userId, LegalEntityId = legalEntityId }, ct);

    public Task<PagedResult<StationeryMovementDto>> GetMovementsAsync(Guid userId, Guid itemId, int pageNumber, int pageSize, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<StationeryMovementDto>("sp_EOffice_Stationery_Movement_GetPaged", new
        {
            CurrentUserId = userId, ItemId = itemId, PageNumber = Page(pageNumber), PageSize = Size(pageSize, 50),
        }, cancellationToken: ct);

    public Task<PagedResult<StationeryRequestListItemDto>> GetRequestsAsync(Guid userId, StationeryRequestQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<StationeryRequestListItemDto>("sp_EOffice_Stationery_Request_GetPaged", new
        {
            CurrentUserId = userId,
            q.View,
            q.LegalEntityId,
            q.Status,
            q.SearchTerm,
            q.SortOrder,
            PageNumber = Page(q.PageNumber),
            PageSize = Size(q.PageSize, 25),
        }, cancellationToken: ct);

    public Task<StationeryRequestDto?> GetRequestAsync(Guid userId, Guid requestId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_EOffice_Stationery_Request_GetById", async reader =>
        {
            var headers = await reader.ReadListAsync<StationeryRequestDto>();
            var lines = await reader.ReadListAsync<StationeryRequestLineDto>();
            var dto = headers.FirstOrDefault();
            if (dto == null) return null;
            dto.Lines = lines.ToList();
            return dto;
        }, new { Id = requestId, CurrentUserId = userId }, ct);
}
