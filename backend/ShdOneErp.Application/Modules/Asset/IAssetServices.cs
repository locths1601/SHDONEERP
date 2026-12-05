using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Offboarding;

namespace ShdOneErp.Application.Modules.Asset;

public interface IAssetReadService
{
    Task<IReadOnlyList<AssetCategoryDto>> GetCategoriesAsync(bool includeInactive, CancellationToken ct = default);
    Task<PagedResult<AssetListItemDto>> GetPagedAsync(AssetListQuery query, Guid currentUserId, LegalEntityScope scope, bool includeFinancial, CancellationToken ct = default);
    Task<AssetDetailDto?> GetByIdAsync(Guid id, Guid currentUserId, LegalEntityScope scope, bool includeFinancial, CancellationToken ct = default);
    Task<AssetDashboardSummaryDto> GetDashboardSummaryAsync(Guid? legalEntityId, Guid currentUserId, LegalEntityScope scope, bool includeFinancial, CancellationToken ct = default);
    Task<MyAssetsOverviewDto> GetMyOverviewAsync(Guid userId, CancellationToken ct = default);
    Task<PagedResult<AssetClearanceItemDto>> GetClearancesPagedAsync(AssetClearanceQuery query, Guid currentUserId, LegalEntityScope scope, CancellationToken ct = default);
    Task<PagedResult<AssetRequestListItemDto>> GetRequestsPagedAsync(AssetRequestListQuery query, Guid currentUserId, LegalEntityScope scope, CancellationToken ct = default);
    Task<AssetRequestDetailDto?> GetRequestByIdAsync(Guid id, Guid currentUserId, LegalEntityScope scope, Guid? allowSelfEmployeeId, CancellationToken ct = default);
}

public interface IAssetWriteService
{
    Task<Result<IReadOnlyList<AssetCategoryDto>>> GetCategoriesAsync(bool includeInactive, CancellationToken ct = default);
    Task<Result<Guid>> CreateCategoryAsync(SaveAssetCategoryRequest request, CancellationToken ct = default);
    Task<Result> UpdateCategoryAsync(Guid id, SaveAssetCategoryRequest request, CancellationToken ct = default);

    Task<Result<PagedResult<AssetListItemDto>>> GetPagedAsync(AssetListQuery query, CancellationToken ct = default);
    Task<Result<AssetDetailDto>> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<Result<AssetDashboardSummaryDto>> GetDashboardSummaryAsync(Guid? legalEntityId, CancellationToken ct = default);
    Task<Result<Guid>> CreateAssetAsync(CreateAssetRequest request, CancellationToken ct = default);
    Task<Result> UpdateAssetAsync(Guid id, UpdateAssetRequest request, CancellationToken ct = default);
    Task<Result> ChangeAssetStatusAsync(Guid id, ChangeAssetStatusRequest request, CancellationToken ct = default);

    Task<Result<AssetOperationResultDto>> AllocateAsync(AllocateAssetRequest request, CancellationToken ct = default);
    Task<Result<AssetOperationResultDto>> ReturnAsync(ReturnAssetRequest request, CancellationToken ct = default);
    Task<Result<AssetOperationResultDto>> TransferAsync(TransferAssetRequest request, CancellationToken ct = default);

    Task<Result<MyAssetsOverviewDto>> GetMyOverviewAsync(CancellationToken ct = default);
    Task<Result> ConfirmMyAllocationAsync(Guid allocationId, ConfirmMyAssetRequest request, CancellationToken ct = default);
    Task<Result> DisputeMyAllocationAsync(Guid allocationId, DisputeMyAssetRequest request, CancellationToken ct = default);

    Task<Result<PagedResult<AssetClearanceItemDto>>> GetClearancesPagedAsync(AssetClearanceQuery query, CancellationToken ct = default);
    Task<Result<SyncClearanceResultDto>> SyncOffboardingClearancesAsync(Guid? legalEntityId, CancellationToken ct = default);
    Task<Result> ResolveClearanceAsync(Guid clearanceId, ResolveClearanceRequest request, CancellationToken ct = default);

    Task<Result<PagedResult<AssetRequestListItemDto>>> GetRequestsPagedAsync(AssetRequestListQuery query, CancellationToken ct = default);
    Task<Result<AssetRequestDetailDto>> GetRequestByIdAsync(Guid id, CancellationToken ct = default);
    Task<Result<Guid>> CreateRequestAsync(CreateAssetRequestDto request, CancellationToken ct = default);
    Task<Result> SubmitRequestAsync(Guid id, string rowVersionBase64, CancellationToken ct = default);
    Task<Result> ApproveRequestAsync(Guid id, DecideAssetRequestDto request, CancellationToken ct = default);
    Task<Result> RejectRequestAsync(Guid id, DecideAssetRequestDto request, CancellationToken ct = default);
    Task<Result> CancelRequestAsync(Guid id, DecideAssetRequestDto request, CancellationToken ct = default);
    Task<Result<AssetOperationResultDto>> FulfillRequestItemAsync(Guid requestId, FulfillAssetRequestDto request, CancellationToken ct = default);
}
