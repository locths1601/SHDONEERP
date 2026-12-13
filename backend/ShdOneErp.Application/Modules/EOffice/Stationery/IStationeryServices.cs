using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.EOffice.Stationery;

/// <summary>Đọc văn phòng phẩm qua SP (migration 20261213_0206). Quyền và phạm vi pháp nhân tính trong SQL.</summary>
public interface IStationeryReader
{
    Task<IReadOnlyList<StationeryLegalEntityOptionDto>> GetLegalEntityOptionsAsync(Guid userId, string purpose, CancellationToken ct = default);
    Task<PagedResult<StationeryItemDto>> GetItemsAsync(Guid userId, StationeryItemQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<StationeryGroupDto>> GetGroupsAsync(Guid userId, Guid legalEntityId, CancellationToken ct = default);
    Task<PagedResult<StationeryMovementDto>> GetMovementsAsync(Guid userId, Guid itemId, int pageNumber, int pageSize, CancellationToken ct = default);
    Task<PagedResult<StationeryRequestListItemDto>> GetRequestsAsync(Guid userId, StationeryRequestQuery query, CancellationToken ct = default);
    Task<StationeryRequestDto?> GetRequestAsync(Guid userId, Guid requestId, CancellationToken ct = default);
}

/// <summary>Văn phòng phẩm: danh mục và kho (EO-13), đề nghị, duyệt và cấp phát (EO-14).</summary>
public interface IStationeryService
{
    Task<IReadOnlyList<StationeryLegalEntityOptionDto>> GetLegalEntityOptionsAsync(string? purpose, CancellationToken ct = default);
    Task<PagedResult<StationeryItemDto>> GetItemsAsync(StationeryItemQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<StationeryGroupDto>> GetGroupsAsync(Guid legalEntityId, CancellationToken ct = default);
    Task<PagedResult<StationeryMovementDto>> GetMovementsAsync(Guid itemId, int pageNumber, int pageSize, CancellationToken ct = default);

    Task<Result<Guid>> CreateItemAsync(SaveStationeryItemRequest request, CancellationToken ct = default);
    Task<Result> UpdateItemAsync(Guid id, SaveStationeryItemRequest request, CancellationToken ct = default);
    Task<Result<StationeryStockResultDto>> ReceiveAsync(Guid itemId, StationeryReceiptRequest request, CancellationToken ct = default);
    Task<Result<StationeryStockResultDto>> AdjustAsync(Guid itemId, StationeryAdjustmentRequest request, CancellationToken ct = default);

    Task<PagedResult<StationeryRequestListItemDto>> GetRequestsAsync(StationeryRequestQuery query, CancellationToken ct = default);
    Task<Result<StationeryRequestDto>> GetRequestAsync(Guid id, CancellationToken ct = default);
    Task<Result<CreateStationeryRequestResultDto>> CreateRequestAsync(CreateStationeryRequestRequest request, CancellationToken ct = default);
    Task<Result> CancelRequestAsync(Guid id, DecideStationeryRequestRequest request, CancellationToken ct = default);
    Task<Result> RejectRequestAsync(Guid id, DecideStationeryRequestRequest request, CancellationToken ct = default);
    Task<Result> IssueRequestAsync(Guid id, IssueStationeryRequestRequest request, CancellationToken ct = default);
}
