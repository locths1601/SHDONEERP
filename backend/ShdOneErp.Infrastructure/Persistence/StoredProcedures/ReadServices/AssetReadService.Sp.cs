using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Asset;
using ShdOneErp.Application.Modules.Hrm.Offboarding;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

public class AssetReadService : IAssetReadService
{
    private readonly ISpExecutor _sp;

    public AssetReadService(ISpExecutor sp) => _sp = sp;

    public Task<IReadOnlyList<AssetCategoryDto>> GetCategoriesAsync(bool includeInactive, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<AssetCategoryDto>("sp_Asset_Category_GetList", new { IncludeInactive = includeInactive }, ct);

    public Task<PagedResult<AssetListItemDto>> GetPagedAsync(AssetListQuery q, Guid currentUserId, LegalEntityScope scope, bool includeFinancial, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<AssetListItemDto>("sp_Asset_Item_GetPagedList", new
        {
            q.SearchTerm,
            q.LegalEntityId,
            q.BranchId,
            q.CategoryId,
            q.Status,
            q.TrackingMode,
            q.CustodianEmployeeId,
            q.OverdueOnly,
            IncludeFinancial = includeFinancial,
            q.SortBy,
            q.SortOrder,
            PageNumber = Math.Max(1, q.PageNumber),
            PageSize = q.PageSize <= 0 ? 25 : Math.Min(q.PageSize, 200),
            CurrentUserId = currentUserId,
            ScopeAll = scope.All,
            ScopeLegalEntityIds = scope.IdsCsv
        }, cancellationToken: ct);

    public Task<AssetDetailDto?> GetByIdAsync(Guid id, Guid currentUserId, LegalEntityScope scope, bool includeFinancial, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync<AssetDetailDto?>("sp_Asset_Item_GetById", async r =>
        {
            var header = await r.ReadFirstOrDefaultAsync<AssetDetailDto>();
            if (header is null) return null;
            var allocations = await r.ReadListAsync<AssetAllocationItemDto>();
            var transactions = await r.ReadListAsync<AssetTransactionItemDto>();
            header.ActiveAllocations = allocations.ToList();
            header.Transactions = transactions.ToList();
            return header;
        }, new
        {
            Id = id,
            IncludeFinancial = includeFinancial,
            CurrentUserId = currentUserId,
            ScopeAll = scope.All,
            ScopeLegalEntityIds = scope.IdsCsv
        }, ct);

    public async Task<AssetDashboardSummaryDto> GetDashboardSummaryAsync(Guid? legalEntityId, Guid currentUserId, LegalEntityScope scope, bool includeFinancial, CancellationToken ct = default)
        => await _sp.ExecuteStoredProcedureSingleAsync<AssetDashboardSummaryDto>("sp_Asset_Dashboard_GetSummary", new
        {
            LegalEntityId = legalEntityId,
            IncludeFinancial = includeFinancial,
            CurrentUserId = currentUserId,
            ScopeAll = scope.All,
            ScopeLegalEntityIds = scope.IdsCsv
        }, ct) ?? new AssetDashboardSummaryDto();

    public Task<MyAssetsOverviewDto> GetMyOverviewAsync(Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Asset_My_GetOverview", async r =>
        {
            var emp = await r.ReadFirstOrDefaultAsync<EmployeeRefRow>();
            var allocations = await r.ReadListAsync<MyAssetAllocationDto>();
            var txns = await r.ReadListAsync<MyAssetTransactionDto>();
            var requests = await r.ReadListAsync<MyAssetRequestDto>();
            return new MyAssetsOverviewDto
            {
                HasEmployeeProfile = emp is not null,
                EmployeeId = emp?.EmployeeId,
                EmployeeCode = emp?.EmployeeCode,
                EmployeeName = emp?.EmployeeName,
                DefaultLegalEntityId = emp?.DefaultLegalEntityId,
                Allocations = allocations.ToList(),
                RecentTransactions = txns.ToList(),
                MyRequests = requests.ToList()
            };
        }, new { UserId = userId }, ct);

    public Task<PagedResult<AssetClearanceItemDto>> GetClearancesPagedAsync(AssetClearanceQuery q, Guid currentUserId, LegalEntityScope scope, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<AssetClearanceItemDto>("sp_Asset_Clearance_GetPagedList", new
        {
            q.SearchTerm,
            q.LegalEntityId,
            q.ClearanceStatus,
            q.OffboardingCaseId,
            q.OpenOnly,
            PageNumber = Math.Max(1, q.PageNumber),
            PageSize = q.PageSize <= 0 ? 25 : Math.Min(q.PageSize, 200),
            CurrentUserId = currentUserId,
            ScopeAll = scope.All,
            ScopeLegalEntityIds = scope.IdsCsv
        }, cancellationToken: ct);

    public Task<PagedResult<AssetRequestListItemDto>> GetRequestsPagedAsync(AssetRequestListQuery q, Guid currentUserId, LegalEntityScope scope, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<AssetRequestListItemDto>("sp_Asset_Request_GetPagedList", new
        {
            q.SearchTerm,
            q.LegalEntityId,
            q.Status,
            q.RequestType,
            q.TargetEmployeeId,
            q.PendingOnly,
            PageNumber = Math.Max(1, q.PageNumber),
            PageSize = q.PageSize <= 0 ? 25 : Math.Min(q.PageSize, 200),
            CurrentUserId = currentUserId,
            ScopeAll = scope.All,
            ScopeLegalEntityIds = scope.IdsCsv
        }, cancellationToken: ct);

    public Task<AssetRequestDetailDto?> GetRequestByIdAsync(Guid id, Guid currentUserId, LegalEntityScope scope, Guid? allowSelfEmployeeId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync<AssetRequestDetailDto?>("sp_Asset_Request_GetById", async r =>
        {
            var header = await r.ReadFirstOrDefaultAsync<AssetRequestDetailDto>();
            if (header is null) return null;
            var items = await r.ReadListAsync<AssetRequestItemDto>();
            var allocations = await r.ReadListAsync<AssetRequestAllocationDto>();
            header.Items = items.ToList();
            header.Allocations = allocations.ToList();
            return header;
        }, new
        {
            Id = id,
            CurrentUserId = currentUserId,
            ScopeAll = scope.All,
            ScopeLegalEntityIds = scope.IdsCsv,
            AllowSelfEmployeeId = allowSelfEmployeeId
        }, ct);

    private sealed class EmployeeRefRow
    {
        public Guid EmployeeId { get; set; }
        public string EmployeeCode { get; set; } = string.Empty;
        public string EmployeeName { get; set; } = string.Empty;
        public Guid? DefaultLegalEntityId { get; set; }
    }
}
