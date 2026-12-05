using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Offboarding;
using ShdOneErp.Domain.Entities.Asset;
using ShdOneErp.Domain.Entities.Hrm;

namespace ShdOneErp.Application.Modules.Asset;

public class AssetWriteService : IAssetWriteService
{
    public const string PermCatalogView = "asset.catalog.view";
    public const string PermCatalogManage = "asset.catalog.manage";
    public const string PermItemView = "asset.item.view";
    public const string PermItemCreate = "asset.item.create";
    public const string PermItemEdit = "asset.item.edit";
    public const string PermAllocationExecute = "asset.allocation.execute";
    public const string PermClearanceManage = "asset.clearance.manage";
    public const string PermFinancialView = "asset.financial.view";
    public const string PermSelfView = "asset.self.view";
    public const string PermRequestView = "asset.request.view";
    public const string PermRequestCreate = "asset.request.create";
    public const string PermRequestApprove = "asset.request.approve";

    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IAssetReadService _read;

    public AssetWriteService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IPermissionResolver permissions,
        IAssetReadService read)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
    }

    private Guid? UserId => _currentUser.UserId;

    // =========================================================================
    // Categories
    // =========================================================================

    public async Task<Result<IReadOnlyList<AssetCategoryDto>>> GetCategoriesAsync(bool includeInactive, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<IReadOnlyList<AssetCategoryDto>>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var items = await _read.GetCategoriesAsync(includeInactive, ct);
        return Result<IReadOnlyList<AssetCategoryDto>>.Ok(items);
    }

    public async Task<Result<Guid>> CreateCategoryAsync(SaveAssetCategoryRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<Guid>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        if (!await _permissions.HasAnyScopePermissionAsync(UserId.Value, PermCatalogManage, ct))
            return Result<Guid>.Fail("FORBIDDEN", "Bạn không có quyền quản lý danh mục tài sản.");

        var code = (request.Code ?? string.Empty).Trim().ToUpperInvariant();
        var name = (request.Name ?? string.Empty).Trim();
        var prefix = (request.CodePrefix ?? string.Empty).Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(prefix))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Mã danh mục, tên danh mục và tiền tố mã là bắt buộc.");

        if (!AssetAccountingClasses.All.Contains(request.AccountingClass))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Phân loại kế toán không hợp lệ.");
        if (!AssetTrackingModes.All.Contains(request.TrackingMode))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Chế độ theo dõi không hợp lệ.");

        if (await _context.AssetCategories.AnyAsync(c => c.Code == code, ct))
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã danh mục '{code}' đã tồn tại.");

        var entity = new AssetCategory
        {
            ParentCategoryId = request.ParentCategoryId,
            Code = code,
            Name = name,
            AccountingClass = request.AccountingClass,
            TrackingMode = request.TrackingMode,
            CodePrefix = prefix,
            DefaultUsefulLifeMonths = request.DefaultUsefulLifeMonths,
            RequireHandoverConfirmation = request.RequireHandoverConfirmation,
            IsActive = request.IsActive
        };

        _context.AssetCategories.Add(entity);
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(entity.Id, "Tạo danh mục tài sản thành công.");
    }

    public async Task<Result> UpdateCategoryAsync(Guid id, SaveAssetCategoryRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        if (!await _permissions.HasAnyScopePermissionAsync(UserId.Value, PermCatalogManage, ct))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền quản lý danh mục tài sản.");

        var entity = await _context.AssetCategories.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (entity is null) return Result.Fail("NOT_FOUND", "Không tìm thấy danh mục tài sản.");

        if (!VerifyRowVersion(entity.RowVersion, request.RowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Danh mục đã được người khác cập nhật. Vui lòng tải lại.");

        entity.ParentCategoryId = request.ParentCategoryId;
        entity.Name = (request.Name ?? string.Empty).Trim();
        entity.AccountingClass = request.AccountingClass;
        entity.CodePrefix = (request.CodePrefix ?? entity.CodePrefix).Trim().ToUpperInvariant();
        entity.DefaultUsefulLifeMonths = request.DefaultUsefulLifeMonths;
        entity.RequireHandoverConfirmation = request.RequireHandoverConfirmation;
        entity.IsActive = request.IsActive;
        entity.MarkUpdated();

        await _context.SaveChangesAsync(ct);
        return Result.Ok("Cập nhật danh mục thành công.");
    }

    // =========================================================================
    // Assets Read & Write
    // =========================================================================

    public async Task<Result<PagedResult<AssetListItemDto>>> GetPagedAsync(AssetListQuery query, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<PagedResult<AssetListItemDto>>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var scope = await LegalEntityScope.ForAsync(_permissions, UserId, PermItemView, ct);
        if (scope.IsEmpty) return Result<PagedResult<AssetListItemDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem danh sách tài sản.");

        if (query.LegalEntityId.HasValue && !scope.Allows(query.LegalEntityId.Value))
            return Result<PagedResult<AssetListItemDto>>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền xem tài sản của pháp nhân này.");

        var includeFinancial = await _permissions.HasAnyScopePermissionAsync(UserId.Value, PermFinancialView, ct);
        var paged = await _read.GetPagedAsync(query, UserId.Value, scope, includeFinancial, ct);
        return Result<PagedResult<AssetListItemDto>>.Ok(paged);
    }

    public async Task<Result<AssetDetailDto>> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<AssetDetailDto>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var scope = await LegalEntityScope.ForAsync(_permissions, UserId, PermItemView, ct);
        if (scope.IsEmpty) return Result<AssetDetailDto>.Fail("FORBIDDEN", "Bạn không có quyền xem hồ sơ tài sản.");

        var includeFinancial = await _permissions.HasAnyScopePermissionAsync(UserId.Value, PermFinancialView, ct);
        var dto = await _read.GetByIdAsync(id, UserId.Value, scope, includeFinancial, ct);
        return dto is null
            ? Result<AssetDetailDto>.Fail("NOT_FOUND", "Không tìm thấy tài sản hoặc không thuộc phạm vi pháp nhân của bạn.")
            : Result<AssetDetailDto>.Ok(dto);
    }

    public async Task<Result<AssetDashboardSummaryDto>> GetDashboardSummaryAsync(Guid? legalEntityId, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<AssetDashboardSummaryDto>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var scope = await LegalEntityScope.ForAsync(_permissions, UserId, PermItemView, ct);
        if (scope.IsEmpty) return Result<AssetDashboardSummaryDto>.Fail("FORBIDDEN", "Bạn không có quyền xem tổng quan tài sản.");

        if (legalEntityId.HasValue && !scope.Allows(legalEntityId.Value))
            return Result<AssetDashboardSummaryDto>.Fail("UNAUTHORIZED_SCOPE", "Pháp nhân ngoài phạm vi phân quyền.");

        var includeFinancial = await _permissions.HasAnyScopePermissionAsync(UserId.Value, PermFinancialView, ct);
        var summary = await _read.GetDashboardSummaryAsync(legalEntityId, UserId.Value, scope, includeFinancial, ct);
        return Result<AssetDashboardSummaryDto>.Ok(summary);
    }

    public async Task<Result<Guid>> CreateAssetAsync(CreateAssetRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<Guid>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        if (!await _permissions.HasPermissionAsync(UserId.Value, PermItemCreate, request.OwnerLegalEntityId, branchId: request.ManagingBranchId, cancellationToken: ct))
            return Result<Guid>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền tạo tài sản cho pháp nhân/chi nhánh này.");

        var name = (request.Name ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(name))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Tên tài sản là bắt buộc.");
        if (!AssetConditions.All.Contains(request.Condition))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Tình trạng tài sản không hợp lệ.");

        var le = await _context.LegalEntities.AsNoTracking().FirstOrDefaultAsync(x => x.Id == request.OwnerLegalEntityId && !x.IsDeleted, ct);
        if (le is null) return Result<Guid>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");

        var cat = await _context.AssetCategories.AsNoTracking().FirstOrDefaultAsync(x => x.Id == request.CategoryId && x.IsActive, ct);
        if (cat is null) return Result<Guid>.Fail("NOT_FOUND", "Danh mục tài sản không tồn tại hoặc đã ngừng.");

        var serial = string.IsNullOrWhiteSpace(request.SerialNumber) ? null : request.SerialNumber.Trim();
        if (cat.TrackingMode == AssetTrackingModes.Serialized)
        {
            if (request.TotalQty != 1)
                return Result<Guid>.Fail("VALIDATION_ERROR", "Tài sản định danh đơn chiếc (Serialized) luôn có số lượng là 1.");
            if (serial is not null && await _context.AssetItems.AnyAsync(a => !a.IsDeleted && a.CategoryId == cat.Id && a.SerialNumber == serial, ct))
                return Result<Guid>.Fail("DUPLICATE_CODE", $"Serial Number '{serial}' đã tồn tại trong danh mục {cat.Name}.");
        }
        else if (request.TotalQty <= 0)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", "Số lượng nhập kho phải lớn hơn 0.");
        }

        var assetCode = string.IsNullOrWhiteSpace(request.AssetCode)
            ? await GenerateNextAssetCodeAsync(le.Id, le.Code, cat.CodePrefix, ct)
            : request.AssetCode.Trim().ToUpperInvariant();

        if (await _context.AssetItems.AnyAsync(a => !a.IsDeleted && a.OwnerLegalEntityId == le.Id && a.AssetCode == assetCode, ct))
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã tài sản '{assetCode}' đã tồn tại trong pháp nhân {le.Code}.");

        var canSeeFinancial = await _permissions.HasPermissionAsync(UserId.Value, PermFinancialView, request.OwnerLegalEntityId, cancellationToken: ct);
        var originalCost = canSeeFinancial && request.OriginalCost > 0 ? request.OriginalCost : 0m;

        var entity = new AssetItem
        {
            OwnerLegalEntityId = le.Id,
            ManagingBranchId = request.ManagingBranchId,
            CategoryId = cat.Id,
            ParentAssetId = request.ParentAssetId,
            AssetCode = assetCode,
            BarcodeValue = assetCode,
            Name = name,
            ModelName = request.ModelName?.Trim(),
            Manufacturer = request.Manufacturer?.Trim(),
            SerialNumber = serial,
            TrackingMode = cat.TrackingMode,
            Status = AssetStatuses.InStock,
            Condition = request.Condition,
            TotalQty = cat.TrackingMode == AssetTrackingModes.Serialized ? 1 : request.TotalQty,
            AvailableQty = cat.TrackingMode == AssetTrackingModes.Serialized ? 1 : request.TotalQty,
            AllocatedQty = 0,
            MaintenanceQty = 0,
            CurrentCustodianType = AssetCustodianTypes.Warehouse,
            CurrentLocationText = request.CurrentLocationText?.Trim(),
            PurchaseDate = request.PurchaseDate?.Date,
            InServiceDate = request.InServiceDate?.Date ?? request.PurchaseDate?.Date,
            InvoiceNumber = canSeeFinancial ? request.InvoiceNumber?.Trim() : null,
            OriginalCost = originalCost,
            NetBookValue = originalCost,
            UsefulLifeMonths = request.UsefulLifeMonths ?? cat.DefaultUsefulLifeMonths,
            WarrantyEndDate = request.WarrantyEndDate?.Date,
            Notes = request.Notes?.Trim()
        };

        var txnNo = await GenerateNextTxnNoAsync(le.Id, le.Code, ct);
        var tx = new AssetTransaction
        {
            TransactionNo = txnNo,
            LegalEntityId = le.Id,
            AssetId = entity.Id,
            TransactionType = AssetTransactionTypes.StockIn,
            Quantity = entity.TotalQty,
            ToCustodianType = AssetCustodianTypes.Warehouse,
            ToBranchId = entity.ManagingBranchId,
            ConditionAfter = entity.Condition,
            ConfirmationStatus = AssetConfirmationStatuses.NotRequired,
            Note = "Nhập kho tài sản mới",
            AfterSnapshotJson = Snapshot(entity),
            PerformedByUserId = UserId,
            PerformedAtUtc = DateTime.UtcNow
        };

        _context.AssetItems.Add(entity);
        _context.AssetTransactions.Add(tx);
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(entity.Id, $"Đã nhập tài sản {entity.AssetCode} vào kho.");
    }

    public async Task<Result> UpdateAssetAsync(Guid id, UpdateAssetRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");

        var entity = await _context.AssetItems.FirstOrDefaultAsync(a => a.Id == id && !a.IsDeleted, ct);
        if (entity is null) return Result.Fail("NOT_FOUND", "Không tìm thấy tài sản.");

        if (!await _permissions.HasPermissionAsync(UserId.Value, PermItemEdit, entity.OwnerLegalEntityId, branchId: entity.ManagingBranchId, cancellationToken: ct))
            return Result.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền sửa tài sản này.");

        if (!VerifyRowVersion(entity.RowVersion, request.RowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Tài sản vừa được người khác cập nhật. Vui lòng tải lại.");

        var name = (request.Name ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(name))
            return Result.Fail("VALIDATION_ERROR", "Tên tài sản là bắt buộc.");

        var serial = string.IsNullOrWhiteSpace(request.SerialNumber) ? null : request.SerialNumber.Trim();
        if (entity.TrackingMode == AssetTrackingModes.Serialized && serial is not null && serial != entity.SerialNumber)
        {
            if (await _context.AssetItems.AnyAsync(a => !a.IsDeleted && a.Id != entity.Id && a.CategoryId == entity.CategoryId && a.SerialNumber == serial, ct))
                return Result.Fail("DUPLICATE_CODE", $"Serial Number '{serial}' đã tồn tại.");
        }

        entity.ManagingBranchId = request.ManagingBranchId;
        entity.Name = name;
        entity.ModelName = request.ModelName?.Trim();
        entity.Manufacturer = request.Manufacturer?.Trim();
        entity.SerialNumber = serial;
        if (AssetConditions.All.Contains(request.Condition))
            entity.Condition = request.Condition;
        entity.CurrentLocationText = request.CurrentLocationText?.Trim();
        entity.PurchaseDate = request.PurchaseDate?.Date;
        entity.InServiceDate = request.InServiceDate?.Date;
        entity.UsefulLifeMonths = request.UsefulLifeMonths;
        entity.WarrantyEndDate = request.WarrantyEndDate?.Date;
        entity.Notes = request.Notes?.Trim();

        if (await _permissions.HasPermissionAsync(UserId.Value, PermFinancialView, entity.OwnerLegalEntityId, cancellationToken: ct))
        {
            entity.InvoiceNumber = request.InvoiceNumber?.Trim();
            if (request.OriginalCost.HasValue) entity.OriginalCost = Math.Max(0, request.OriginalCost.Value);
            if (request.NetBookValue.HasValue) entity.NetBookValue = Math.Max(0, request.NetBookValue.Value);
        }

        entity.MarkUpdated();
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Cập nhật thông tin tài sản thành công.");
    }

    public async Task<Result> ChangeAssetStatusAsync(Guid id, ChangeAssetStatusRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");

        var asset = await _context.AssetItems.FirstOrDefaultAsync(a => a.Id == id && !a.IsDeleted, ct);
        if (asset is null) return Result.Fail("NOT_FOUND", "Không tìm thấy tài sản.");

        if (!await _permissions.HasPermissionAsync(UserId.Value, PermItemEdit, asset.OwnerLegalEntityId, branchId: asset.ManagingBranchId, cancellationToken: ct))
            return Result.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền thay đổi trạng thái tài sản này.");

        if (!VerifyRowVersion(asset.RowVersion, request.RowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Tài sản vừa được người khác cập nhật. Vui lòng tải lại.");

        if (asset.AllocatedQty > 0 && request.TargetStatus is AssetStatuses.Disposed or AssetStatuses.PendingDisposal or AssetStatuses.InStock)
            return Result.Fail("HAS_DEPENDENT_RECORDS", "Không thể chuyển sang bảo trì/thanh lý khi tài sản vẫn đang có người nắm giữ. Hãy thu hồi trước.");

        var beforeJson = Snapshot(asset);
        var condBefore = asset.Condition;
        if (!string.IsNullOrWhiteSpace(request.Condition) && AssetConditions.All.Contains(request.Condition))
            asset.Condition = request.Condition;

        string txnType;
        switch (request.TargetStatus)
        {
            case AssetStatuses.InMaintenance:
                if (asset.AvailableQty <= 0) return Result.Fail("VALIDATION_ERROR", "Không còn số lượng khả dụng trong kho để chuyển bảo trì.");
                asset.MaintenanceQty += asset.TrackingMode == AssetTrackingModes.Serialized ? 1 : asset.AvailableQty;
                asset.AvailableQty -= asset.TrackingMode == AssetTrackingModes.Serialized ? 1 : asset.AvailableQty;
                asset.Status = AssetStatuses.InMaintenance;
                txnType = AssetTransactionTypes.MaintenanceOut;
                break;
            case AssetStatuses.InStock:
                if (asset.MaintenanceQty <= 0) return Result.Fail("VALIDATION_ERROR", "Tài sản không ở trạng thái bảo trì.");
                asset.AvailableQty += asset.MaintenanceQty;
                asset.MaintenanceQty = 0;
                asset.RecalculateAggregateStatus();
                txnType = AssetTransactionTypes.MaintenanceIn;
                break;
            case AssetStatuses.PendingDisposal:
            case AssetStatuses.Disposed:
                asset.Status = request.TargetStatus;
                asset.AvailableQty = 0;
                asset.MaintenanceQty = 0;
                txnType = AssetTransactionTypes.Dispose;
                break;
            default:
                return Result.Fail("VALIDATION_ERROR", "Trạng thái chuyển đổi không được hỗ trợ.");
        }

        asset.MarkUpdated();
        var leCode = await _context.LegalEntities.Where(l => l.Id == asset.OwnerLegalEntityId).Select(l => l.Code).FirstOrDefaultAsync(ct) ?? "AST";
        var tx = new AssetTransaction
        {
            TransactionNo = await GenerateNextTxnNoAsync(asset.OwnerLegalEntityId, leCode, ct),
            LegalEntityId = asset.OwnerLegalEntityId,
            AssetId = asset.Id,
            TransactionType = txnType,
            Quantity = asset.TotalQty,
            ConditionBefore = condBefore,
            ConditionAfter = asset.Condition,
            ConfirmationStatus = AssetConfirmationStatuses.NotRequired,
            Note = request.Note?.Trim(),
            BeforeSnapshotJson = beforeJson,
            AfterSnapshotJson = Snapshot(asset),
            PerformedByUserId = UserId,
            PerformedAtUtc = DateTime.UtcNow
        };
        _context.AssetTransactions.Add(tx);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Cập nhật trạng thái tài sản thành công.");
    }

    // =========================================================================
    // Allocate / Return / Transfer
    // =========================================================================

    public Task<Result<AssetOperationResultDto>> AllocateAsync(AllocateAssetRequest request, CancellationToken ct = default)
        => AllocateCoreAsync(request, requestId: null, saveImmediately: true, ct);

    private async Task<Result<AssetOperationResultDto>> AllocateCoreAsync(AllocateAssetRequest request, Guid? requestId, bool saveImmediately, CancellationToken ct)
    {
        if (!UserId.HasValue) return Result<AssetOperationResultDto>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");

        var asset = await _context.AssetItems.FirstOrDefaultAsync(a => a.Id == request.AssetId && !a.IsDeleted, ct);
        if (asset is null) return Result<AssetOperationResultDto>.Fail("NOT_FOUND", "Không tìm thấy tài sản.");

        if (!await _permissions.HasPermissionAsync(UserId.Value, PermAllocationExecute, asset.OwnerLegalEntityId, branchId: asset.ManagingBranchId, cancellationToken: ct))
            return Result<AssetOperationResultDto>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền cấp phát tài sản thuộc pháp nhân/chi nhánh này.");

        if (!VerifyRowVersion(asset.RowVersion, request.RowVersionBase64))
            return Result<AssetOperationResultDto>.Fail("CONCURRENCY_CONFLICT", "Tài sản vừa được người khác thao tác. Vui lòng tải lại dữ liệu mới nhất.");

        if (AssetStatuses.BlockedForAllocation.Contains(asset.Status))
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", $"Tài sản đang ở trạng thái '{asset.Status}', không thể cấp phát (BR-AST-05).");

        if (!AssetCustodianTypes.Allocatable.Contains(request.CustodianType))
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", "Loại đối tượng nhận bàn giao không hợp lệ.");

        if (!AssetAllocationTypes.All.Contains(request.AllocationType))
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", "Hình thức cấp phát không hợp lệ.");

        if (request.AllocationType == AssetAllocationTypes.TemporaryLoan && !request.ExpectedReturnDate.HasValue)
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", "Cho mượn tạm bắt buộc nhập ngày dự kiến trả.");

        if (request.Quantity <= 0 || asset.AvailableQty < request.Quantity)
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", $"Số lượng khả dụng trong kho không đủ (Còn: {asset.AvailableQty}, Yêu cầu: {request.Quantity}).");

        if (request.CustodianType == AssetCustodianTypes.Employee)
        {
            if (!request.CustodianEmployeeId.HasValue)
                return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", "Vui lòng chọn nhân viên nhận tài sản.");

            // BR-AST-06: kiểm tra nhân viên có quan hệ lao động hiệu lực trong cùng pháp nhân sở hữu
            var sameLe = await _context.Employments.AnyAsync(
                m => m.EmployeeId == request.CustodianEmployeeId.Value
                  && m.LegalEntityId == asset.OwnerLegalEntityId
                  && m.Status != "Terminated", ct);
            if (!sameLe)
            {
                var empExists = await _context.Employees.AnyAsync(e => e.Id == request.CustodianEmployeeId.Value && !e.IsDeleted, ct);
                if (!empExists)
                    return Result<AssetOperationResultDto>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân viên nhận tài sản.");
                return Result<AssetOperationResultDto>.Fail("INTERCOMPANY_VIOLATION",
                    "Nhân sự không thuộc pháp nhân sở hữu tài sản này (BR-AST-06). Vui lòng dùng tài sản đúng pháp nhân hoặc điều chuyển liên công ty.");
            }
        }
        else if (request.CustodianType == AssetCustodianTypes.OrgUnit && !request.CustodianOrgUnitId.HasValue)
        {
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", "Vui lòng chọn đơn vị/phòng ban sử dụng.");
        }
        else if (request.CustodianType == AssetCustodianTypes.LocationRoom && string.IsNullOrWhiteSpace(request.LocationName))
        {
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", "Vui lòng nhập tên phòng/vị trí đặt tài sản.");
        }

        var category = await _context.AssetCategories.AsNoTracking().FirstAsync(c => c.Id == asset.CategoryId, ct);
        var requireConfirm = category.RequireHandoverConfirmation && request.CustodianType == AssetCustodianTypes.Employee;

        var beforeJson = Snapshot(asset);
        var now = DateTime.UtcNow;

        if (!string.IsNullOrWhiteSpace(request.ConditionAtHandover) && AssetConditions.All.Contains(request.ConditionAtHandover))
            asset.Condition = request.ConditionAtHandover;

        asset.AvailableQty -= request.Quantity;
        asset.AllocatedQty += request.Quantity;

        if (asset.TrackingMode == AssetTrackingModes.Serialized)
        {
            asset.CurrentCustodianType = request.CustodianType;
            asset.CurrentCustodianEmployeeId = request.CustodianType == AssetCustodianTypes.Employee ? request.CustodianEmployeeId : null;
            asset.CurrentOrgUnitId = request.CustodianType == AssetCustodianTypes.OrgUnit ? request.CustodianOrgUnitId : null;
            asset.CurrentLocationText = request.LocationName?.Trim() ?? asset.CurrentLocationText;
            asset.CustodyConfirmed = !requireConfirm;
            asset.AllocatedAtUtc = now;
            asset.DueReturnDate = request.ExpectedReturnDate?.Date;
        }
        else
        {
            asset.CurrentCustodianType = "MultiCustodian";
            asset.CustodyConfirmed = true;
        }

        asset.RecalculateAggregateStatus(request.AllocationType);
        asset.MarkUpdated();

        var allocation = new AssetAllocation
        {
            AssetId = asset.Id,
            LegalEntityId = asset.OwnerLegalEntityId,
            CustodianType = request.CustodianType,
            CustodianEmployeeId = request.CustodianType == AssetCustodianTypes.Employee ? request.CustodianEmployeeId : null,
            CustodianOrgUnitId = request.CustodianType == AssetCustodianTypes.OrgUnit ? request.CustodianOrgUnitId : null,
            LocationName = request.LocationName?.Trim(),
            AllocationType = request.AllocationType,
            Quantity = request.Quantity,
            AllocatedAtUtc = now,
            ExpectedReturnDate = request.ExpectedReturnDate?.Date,
            Status = AssetAllocationStatuses.Active,
            RequestId = requestId,
            ConfirmationStatus = requireConfirm ? AssetConfirmationStatuses.Pending : AssetConfirmationStatuses.NotRequired,
            ConfirmedAtUtc = requireConfirm ? null : now,
            ConfirmedByUserId = requireConfirm ? null : UserId
        };

        var leCode = await _context.LegalEntities.Where(l => l.Id == asset.OwnerLegalEntityId).Select(l => l.Code).FirstOrDefaultAsync(ct) ?? "AST";
        var tx = new AssetTransaction
        {
            TransactionNo = await GenerateNextTxnNoAsync(asset.OwnerLegalEntityId, leCode, ct),
            LegalEntityId = asset.OwnerLegalEntityId,
            AssetId = asset.Id,
            AllocationId = allocation.Id,
            RequestId = requestId,
            TransactionType = request.AllocationType == AssetAllocationTypes.TemporaryLoan ? AssetTransactionTypes.LoanOut : AssetTransactionTypes.Allocate,
            Quantity = request.Quantity,
            FromCustodianType = AssetCustodianTypes.Warehouse,
            FromBranchId = asset.ManagingBranchId,
            ToCustodianType = request.CustodianType,
            ToEmployeeId = allocation.CustodianEmployeeId,
            ToOrgUnitId = allocation.CustodianOrgUnitId,
            ConditionBefore = asset.Condition,
            ConditionAfter = asset.Condition,
            ConfirmationStatus = allocation.ConfirmationStatus,
            Note = request.Note?.Trim(),
            BeforeSnapshotJson = beforeJson,
            AfterSnapshotJson = Snapshot(asset),
            PerformedByUserId = UserId,
            PerformedAtUtc = now
        };
        allocation.HandoverTransactionId = tx.Id;

        _context.AssetAllocations.Add(allocation);
        _context.AssetTransactions.Add(tx);
        if (saveImmediately)
            await _context.SaveChangesAsync(ct);

        return Result<AssetOperationResultDto>.Ok(new AssetOperationResultDto
        {
            AssetId = asset.Id,
            TransactionId = tx.Id,
            TransactionNo = tx.TransactionNo,
            AllocationId = allocation.Id,
            RequiresConfirmation = requireConfirm
        }, $"Đã lập phiếu bàn giao {tx.TransactionNo}.");
    }

    public async Task<Result<AssetOperationResultDto>> ReturnAsync(ReturnAssetRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<AssetOperationResultDto>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");

        var alloc = await _context.AssetAllocations.FirstOrDefaultAsync(x => x.Id == request.AllocationId, ct);
        if (alloc is null) return Result<AssetOperationResultDto>.Fail("NOT_FOUND", "Không tìm thấy lượt cấp phát.");

        var asset = await _context.AssetItems.FirstOrDefaultAsync(a => a.Id == alloc.AssetId && !a.IsDeleted, ct);
        if (asset is null) return Result<AssetOperationResultDto>.Fail("NOT_FOUND", "Không tìm thấy tài sản.");

        if (!await _permissions.HasPermissionAsync(UserId.Value, PermAllocationExecute, asset.OwnerLegalEntityId, branchId: asset.ManagingBranchId, cancellationToken: ct))
            return Result<AssetOperationResultDto>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền thu hồi tài sản này.");

        if (!VerifyRowVersion(alloc.RowVersion, request.RowVersionBase64))
            return Result<AssetOperationResultDto>.Fail("CONCURRENCY_CONFLICT", "Lượt cấp phát vừa được người khác cập nhật. Vui lòng tải lại.");

        if (alloc.Status is not (AssetAllocationStatuses.Active or AssetAllocationStatuses.PartiallyReturned))
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", "Lượt cấp phát này đã kết thúc.");

        if (request.Quantity <= 0 || request.Quantity > alloc.Quantity)
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", $"Số lượng thu hồi không hợp lệ (Đang giữ: {alloc.Quantity}).");

        var beforeJson = Snapshot(asset);
        var condBefore = asset.Condition;
        var now = DateTime.UtcNow;

        if (!string.IsNullOrWhiteSpace(request.ReturnCondition) && AssetConditions.All.Contains(request.ReturnCondition))
            asset.Condition = request.ReturnCondition;

        asset.AllocatedQty -= request.Quantity;

        if (request.MarkAsLost)
        {
            if (asset.TrackingMode == AssetTrackingModes.Serialized)
            {
                asset.Status = AssetStatuses.Lost;
            }
            else
            {
                asset.TotalQty = Math.Max(0, asset.TotalQty - request.Quantity);
            }
        }
        else if (request.MoveToMaintenance)
        {
            asset.MaintenanceQty += request.Quantity;
        }
        else
        {
            asset.AvailableQty += request.Quantity;
        }

        if (request.Quantity == alloc.Quantity)
        {
            alloc.Status = request.MarkAsLost ? AssetAllocationStatuses.Lost : AssetAllocationStatuses.Returned;
            alloc.Quantity = 0;
        }
        else
        {
            alloc.Quantity -= request.Quantity;
            alloc.Status = AssetAllocationStatuses.PartiallyReturned;
        }
        alloc.MarkUpdated();

        if (asset.TrackingMode == AssetTrackingModes.Serialized)
        {
            asset.CurrentCustodianType = request.MarkAsLost ? null : AssetCustodianTypes.Warehouse;
            asset.CurrentCustodianEmployeeId = null;
            asset.CurrentOrgUnitId = null;
            asset.CustodyConfirmed = false;
            asset.AllocatedAtUtc = null;
            asset.DueReturnDate = null;
        }
        asset.RecalculateAggregateStatus();
        asset.MarkUpdated();

        // Đồng bộ clearance nếu nhân viên đang trong quy trình nghỉ việc
        var openClearances = await _context.EmployeeAssetClearances
            .Where(c => c.AllocationId == alloc.Id && c.ClearanceStatus == AssetClearanceStatuses.PendingReturn)
            .ToListAsync(ct);

        foreach (var clr in openClearances)
        {
            clr.ClearanceStatus = request.MarkAsLost
                ? AssetClearanceStatuses.Compensated
                : request.MoveToMaintenance || asset.Condition is AssetConditions.Damaged or AssetConditions.Unusable
                    ? AssetClearanceStatuses.ReturnedDamaged
                    : AssetClearanceStatuses.ReturnedGood;
            clr.CompensationAmount = request.CompensationAmount;
            clr.ResolutionNote = request.Note?.Trim();
            clr.ResolvedByUserId = UserId;
            clr.ResolvedAtUtc = now;
            clr.MarkUpdated();
        }

        var leCode = await _context.LegalEntities.Where(l => l.Id == asset.OwnerLegalEntityId).Select(l => l.Code).FirstOrDefaultAsync(ct) ?? "AST";
        var tx = new AssetTransaction
        {
            TransactionNo = await GenerateNextTxnNoAsync(asset.OwnerLegalEntityId, leCode, ct),
            LegalEntityId = asset.OwnerLegalEntityId,
            AssetId = asset.Id,
            AllocationId = alloc.Id,
            TransactionType = request.MarkAsLost ? AssetTransactionTypes.ReportLost : AssetTransactionTypes.Return,
            Quantity = request.Quantity,
            FromCustodianType = alloc.CustodianType,
            FromEmployeeId = alloc.CustodianEmployeeId,
            FromOrgUnitId = alloc.CustodianOrgUnitId,
            ToCustodianType = request.MarkAsLost ? null : AssetCustodianTypes.Warehouse,
            ToBranchId = asset.ManagingBranchId,
            ConditionBefore = condBefore,
            ConditionAfter = asset.Condition,
            ConfirmationStatus = AssetConfirmationStatuses.NotRequired,
            CompensationAmount = request.CompensationAmount,
            Note = request.Note?.Trim(),
            BeforeSnapshotJson = beforeJson,
            AfterSnapshotJson = Snapshot(asset),
            PerformedByUserId = UserId,
            PerformedAtUtc = now
        };

        _context.AssetTransactions.Add(tx);
        await _context.SaveChangesAsync(ct);

        return Result<AssetOperationResultDto>.Ok(new AssetOperationResultDto
        {
            AssetId = asset.Id,
            TransactionId = tx.Id,
            TransactionNo = tx.TransactionNo,
            AllocationId = alloc.Id,
            RequiresConfirmation = false
        }, request.MarkAsLost ? $"Đã ghi nhận mất tài sản ({tx.TransactionNo})." : $"Đã thu hồi tài sản ({tx.TransactionNo}).");
    }

    public async Task<Result<AssetOperationResultDto>> TransferAsync(TransferAssetRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<AssetOperationResultDto>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");

        var alloc = await _context.AssetAllocations.FirstOrDefaultAsync(x => x.Id == request.AllocationId, ct);
        if (alloc is null) return Result<AssetOperationResultDto>.Fail("NOT_FOUND", "Không tìm thấy lượt cấp phát.");

        var asset = await _context.AssetItems.FirstOrDefaultAsync(a => a.Id == alloc.AssetId && !a.IsDeleted, ct);
        if (asset is null) return Result<AssetOperationResultDto>.Fail("NOT_FOUND", "Không tìm thấy tài sản.");

        if (!await _permissions.HasPermissionAsync(UserId.Value, PermAllocationExecute, asset.OwnerLegalEntityId, branchId: asset.ManagingBranchId, cancellationToken: ct))
            return Result<AssetOperationResultDto>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền điều chuyển tài sản này.");

        if (!VerifyRowVersion(alloc.RowVersion, request.RowVersionBase64))
            return Result<AssetOperationResultDto>.Fail("CONCURRENCY_CONFLICT", "Dữ liệu vừa được người khác thay đổi. Vui lòng tải lại.");

        if (alloc.Status is not (AssetAllocationStatuses.Active or AssetAllocationStatuses.PartiallyReturned))
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", "Lượt cấp phát này không còn hiệu lực để điều chuyển.");

        if (request.Quantity <= 0 || request.Quantity > alloc.Quantity)
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", "Số lượng điều chuyển vượt quá số lượng đang giữ.");

        if (request.ToCustodianType == AssetCustodianTypes.Employee)
        {
            if (!request.ToEmployeeId.HasValue)
                return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", "Vui lòng chọn nhân viên nhận điều chuyển.");
            var sameLe = await _context.Employments.AnyAsync(
                m => m.EmployeeId == request.ToEmployeeId.Value && m.LegalEntityId == asset.OwnerLegalEntityId && m.Status != "Terminated", ct);
            if (!sameLe)
                return Result<AssetOperationResultDto>.Fail("INTERCOMPANY_VIOLATION", "Người nhận điều chuyển không thuộc pháp nhân sở hữu tài sản (BR-AST-06).");
        }

        var category = await _context.AssetCategories.AsNoTracking().FirstAsync(c => c.Id == asset.CategoryId, ct);
        var requireConfirm = category.RequireHandoverConfirmation && request.ToCustodianType == AssetCustodianTypes.Employee;
        var beforeJson = Snapshot(asset);
        var now = DateTime.UtcNow;

        if (request.Quantity == alloc.Quantity)
        {
            alloc.Status = AssetAllocationStatuses.Returned;
            alloc.Quantity = 0;
        }
        else
        {
            alloc.Quantity -= request.Quantity;
            alloc.Status = AssetAllocationStatuses.PartiallyReturned;
        }
        alloc.MarkUpdated();

        var newAlloc = new AssetAllocation
        {
            AssetId = asset.Id,
            LegalEntityId = asset.OwnerLegalEntityId,
            CustodianType = request.ToCustodianType,
            CustodianEmployeeId = request.ToCustodianType == AssetCustodianTypes.Employee ? request.ToEmployeeId : null,
            CustodianOrgUnitId = request.ToCustodianType == AssetCustodianTypes.OrgUnit ? request.ToOrgUnitId : null,
            LocationName = request.ToLocationName?.Trim(),
            AllocationType = alloc.AllocationType,
            Quantity = request.Quantity,
            AllocatedAtUtc = now,
            ExpectedReturnDate = alloc.ExpectedReturnDate,
            Status = AssetAllocationStatuses.Active,
            ConfirmationStatus = requireConfirm ? AssetConfirmationStatuses.Pending : AssetConfirmationStatuses.NotRequired,
            ConfirmedAtUtc = requireConfirm ? null : now,
            ConfirmedByUserId = requireConfirm ? null : UserId
        };

        if (asset.TrackingMode == AssetTrackingModes.Serialized)
        {
            asset.CurrentCustodianType = request.ToCustodianType;
            asset.CurrentCustodianEmployeeId = newAlloc.CustodianEmployeeId;
            asset.CurrentOrgUnitId = newAlloc.CustodianOrgUnitId;
            asset.CurrentLocationText = newAlloc.LocationName ?? asset.CurrentLocationText;
            asset.CustodyConfirmed = !requireConfirm;
            asset.AllocatedAtUtc = now;
        }
        asset.MarkUpdated();

        var leCode = await _context.LegalEntities.Where(l => l.Id == asset.OwnerLegalEntityId).Select(l => l.Code).FirstOrDefaultAsync(ct) ?? "AST";
        var tx = new AssetTransaction
        {
            TransactionNo = await GenerateNextTxnNoAsync(asset.OwnerLegalEntityId, leCode, ct),
            LegalEntityId = asset.OwnerLegalEntityId,
            AssetId = asset.Id,
            AllocationId = newAlloc.Id,
            TransactionType = AssetTransactionTypes.Transfer,
            Quantity = request.Quantity,
            FromCustodianType = alloc.CustodianType,
            FromEmployeeId = alloc.CustodianEmployeeId,
            FromOrgUnitId = alloc.CustodianOrgUnitId,
            ToCustodianType = request.ToCustodianType,
            ToEmployeeId = newAlloc.CustodianEmployeeId,
            ToOrgUnitId = newAlloc.CustodianOrgUnitId,
            ConditionBefore = asset.Condition,
            ConditionAfter = asset.Condition,
            ConfirmationStatus = newAlloc.ConfirmationStatus,
            Note = request.Note?.Trim(),
            BeforeSnapshotJson = beforeJson,
            AfterSnapshotJson = Snapshot(asset),
            PerformedByUserId = UserId,
            PerformedAtUtc = now
        };
        newAlloc.HandoverTransactionId = tx.Id;

        _context.AssetAllocations.Add(newAlloc);
        _context.AssetTransactions.Add(tx);
        await _context.SaveChangesAsync(ct);

        return Result<AssetOperationResultDto>.Ok(new AssetOperationResultDto
        {
            AssetId = asset.Id,
            TransactionId = tx.Id,
            TransactionNo = tx.TransactionNo,
            AllocationId = newAlloc.Id,
            RequiresConfirmation = requireConfirm
        }, $"Đã điều chuyển tài sản ({tx.TransactionNo}).");
    }

    // =========================================================================
    // Employee Self-Service ("Tài sản của tôi")
    // =========================================================================

    public async Task<Result<MyAssetsOverviewDto>> GetMyOverviewAsync(CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<MyAssetsOverviewDto>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var dto = await _read.GetMyOverviewAsync(UserId.Value, ct);
        return Result<MyAssetsOverviewDto>.Ok(dto);
    }

    public async Task<Result> ConfirmMyAllocationAsync(Guid allocationId, ConfirmMyAssetRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var empId = await _context.Employees.Where(e => e.UserId == UserId.Value && !e.IsDeleted).Select(e => (Guid?)e.Id).FirstOrDefaultAsync(ct);
        if (!empId.HasValue) return Result.Fail("FORBIDDEN", "Tài khoản của bạn chưa được gắn hồ sơ nhân sự.");

        var alloc = await _context.AssetAllocations.FirstOrDefaultAsync(a => a.Id == allocationId, ct);
        if (alloc is null) return Result.Fail("NOT_FOUND", "Không tìm thấy phiếu bàn giao.");
        if (alloc.CustodianEmployeeId != empId.Value) return Result.Fail("FORBIDDEN", "Bạn không phải người nhận tài sản trên phiếu này.");

        if (!VerifyRowVersion(alloc.RowVersion, request.RowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Phiếu bàn giao đã thay đổi. Vui lòng tải lại trang.");

        if (alloc.Status is not (AssetAllocationStatuses.Active or AssetAllocationStatuses.PartiallyReturned))
            return Result.Fail("VALIDATION_ERROR", "Lượt cấp phát không còn hiệu lực.");

        var now = DateTime.UtcNow;
        alloc.ConfirmationStatus = AssetConfirmationStatuses.Confirmed;
        alloc.ConfirmedAtUtc = now;
        alloc.ConfirmedByUserId = UserId;
        alloc.DisputeReason = null;
        alloc.MarkUpdated();

        var asset = await _context.AssetItems.FirstOrDefaultAsync(a => a.Id == alloc.AssetId, ct);
        if (asset is not null && asset.TrackingMode == AssetTrackingModes.Serialized)
        {
            asset.CustodyConfirmed = true;
            asset.MarkUpdated();
        }

        if (alloc.HandoverTransactionId.HasValue)
        {
            var tx = await _context.AssetTransactions.FirstOrDefaultAsync(t => t.Id == alloc.HandoverTransactionId.Value, ct);
            if (tx is not null)
            {
                tx.ConfirmationStatus = AssetConfirmationStatuses.Confirmed;
                tx.ConfirmedByUserId = UserId;
                tx.ConfirmedAtUtc = now;
                tx.ConfirmationNote = request.Note?.Trim();
                tx.MarkUpdated();
            }
        }

        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã xác nhận nhận bàn giao tài sản.");
    }

    public async Task<Result> DisputeMyAllocationAsync(Guid allocationId, DisputeMyAssetRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var reason = (request.Reason ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(reason))
            return Result.Fail("VALIDATION_ERROR", "Vui lòng nhập lý do khiếu nại / sai lệch tình trạng.");

        var empId = await _context.Employees.Where(e => e.UserId == UserId.Value && !e.IsDeleted).Select(e => (Guid?)e.Id).FirstOrDefaultAsync(ct);
        if (!empId.HasValue) return Result.Fail("FORBIDDEN", "Tài khoản của bạn chưa được gắn hồ sơ nhân sự.");

        var alloc = await _context.AssetAllocations.FirstOrDefaultAsync(a => a.Id == allocationId, ct);
        if (alloc is null) return Result.Fail("NOT_FOUND", "Không tìm thấy phiếu bàn giao.");
        if (alloc.CustodianEmployeeId != empId.Value) return Result.Fail("FORBIDDEN", "Bạn không phải người nhận tài sản trên phiếu này.");

        if (!VerifyRowVersion(alloc.RowVersion, request.RowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Phiếu bàn giao đã thay đổi. Vui lòng tải lại trang.");

        var now = DateTime.UtcNow;
        alloc.ConfirmationStatus = AssetConfirmationStatuses.Disputed;
        alloc.DisputeReason = reason;
        alloc.MarkUpdated();

        if (alloc.HandoverTransactionId.HasValue)
        {
            var tx = await _context.AssetTransactions.FirstOrDefaultAsync(t => t.Id == alloc.HandoverTransactionId.Value, ct);
            if (tx is not null)
            {
                tx.ConfirmationStatus = AssetConfirmationStatuses.Disputed;
                tx.ConfirmationNote = reason;
                tx.ConfirmedByUserId = UserId;
                tx.ConfirmedAtUtc = now;
                tx.MarkUpdated();
            }
        }

        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã gửi khiếu nại sai lệch cho bộ phận Hành chính / IT.");
    }

    // =========================================================================
    // Offboarding Asset Clearance
    // =========================================================================

    public async Task<Result<PagedResult<AssetClearanceItemDto>>> GetClearancesPagedAsync(AssetClearanceQuery query, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<PagedResult<AssetClearanceItemDto>>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var scope = await LegalEntityScope.ForAsync(_permissions, UserId, PermClearanceManage, ct);
        if (scope.IsEmpty) return Result<PagedResult<AssetClearanceItemDto>>.Fail("FORBIDDEN", "Bạn không có quyền quản lý thu hồi tài sản nghỉ việc.");

        if (query.LegalEntityId.HasValue && !scope.Allows(query.LegalEntityId.Value))
            return Result<PagedResult<AssetClearanceItemDto>>.Fail("UNAUTHORIZED_SCOPE", "Pháp nhân ngoài phạm vi phân quyền.");

        var paged = await _read.GetClearancesPagedAsync(query, UserId.Value, scope, ct);
        return Result<PagedResult<AssetClearanceItemDto>>.Ok(paged);
    }

    public async Task<Result<SyncClearanceResultDto>> SyncOffboardingClearancesAsync(Guid? legalEntityId, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<SyncClearanceResultDto>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var scope = await LegalEntityScope.ForAsync(_permissions, UserId, PermClearanceManage, ct);
        if (scope.IsEmpty) return Result<SyncClearanceResultDto>.Fail("FORBIDDEN", "Bạn không có quyền đồng bộ thu hồi tài sản nghỉ việc.");

        if (legalEntityId.HasValue && !scope.Allows(legalEntityId.Value))
            return Result<SyncClearanceResultDto>.Fail("UNAUTHORIZED_SCOPE", "Pháp nhân ngoài phạm vi phân quyền.");

        var targetStatuses = new[] { OffboardingStatuses.Recorded, OffboardingStatuses.Left };
        var openCasesQuery = _context.OffboardingCases.AsNoTracking()
            .Where(o => targetStatuses.Contains(o.Status));
        if (legalEntityId.HasValue)
            openCasesQuery = openCasesQuery.Where(o => o.LegalEntityId == legalEntityId.Value);
        else if (!scope.All)
            openCasesQuery = openCasesQuery.Where(o => scope.LegalEntityIds.Contains(o.LegalEntityId));

        var openCases = await openCasesQuery.Select(o => new { o.Id, o.EmployeeId, o.LegalEntityId }).ToListAsync(ct);
        if (openCases.Count == 0)
            return Result<SyncClearanceResultDto>.Ok(new SyncClearanceResultDto { CreatedCount = 0 }, "Không có hồ sơ nghỉ việc mới cần đồng bộ.");

        var empIds = openCases.Select(o => o.EmployeeId).Distinct().ToList();
        var activeAllocs = await _context.AssetAllocations.AsNoTracking()
            .Where(a => a.CustodianEmployeeId.HasValue
                     && empIds.Contains(a.CustodianEmployeeId.Value)
                     && (a.Status == AssetAllocationStatuses.Active || a.Status == AssetAllocationStatuses.PartiallyReturned))
            .ToListAsync(ct);

        var existingPairs = await _context.EmployeeAssetClearances.AsNoTracking()
            .Where(c => empIds.Contains(c.EmployeeId))
            .Select(c => new { c.OffboardingCaseId, c.AllocationId })
            .ToListAsync(ct);
        var existingSet = existingPairs.Select(x => (x.OffboardingCaseId, x.AllocationId)).ToHashSet();

        var created = 0;
        foreach (var ob in openCases)
        {
            foreach (var al in activeAllocs.Where(a => a.CustodianEmployeeId == ob.EmployeeId))
            {
                if (existingSet.Contains((ob.Id, al.Id))) continue;
                _context.EmployeeAssetClearances.Add(new EmployeeAssetClearance
                {
                    LegalEntityId = al.LegalEntityId,
                    OffboardingCaseId = ob.Id,
                    EmployeeId = ob.EmployeeId,
                    AllocationId = al.Id,
                    AssetId = al.AssetId,
                    ClearanceStatus = AssetClearanceStatuses.PendingReturn
                });
                created++;
            }
        }

        if (created > 0) await _context.SaveChangesAsync(ct);
        return Result<SyncClearanceResultDto>.Ok(new SyncClearanceResultDto { CreatedCount = created }, $"Đã đồng bộ {created} tài sản cần thu hồi.");
    }

    public async Task<Result> ResolveClearanceAsync(Guid clearanceId, ResolveClearanceRequest request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");

        var clr = await _context.EmployeeAssetClearances.FirstOrDefaultAsync(c => c.Id == clearanceId, ct);
        if (clr is null) return Result.Fail("NOT_FOUND", "Không tìm thấy hạng mục thu hồi.");

        if (!await _permissions.HasPermissionAsync(UserId.Value, PermClearanceManage, clr.LegalEntityId, cancellationToken: ct))
            return Result.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền xử lý thu hồi tài sản cho pháp nhân này.");

        if (!VerifyRowVersion(clr.RowVersion, request.RowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Hạng mục vừa được người khác cập nhật. Vui lòng tải lại.");

        if (clr.ClearanceStatus != AssetClearanceStatuses.PendingReturn)
            return Result.Fail("VALIDATION_ERROR", "Hạng mục này đã được xử lý trước đó.");

        var alloc = await _context.AssetAllocations.FirstOrDefaultAsync(a => a.Id == clr.AllocationId, ct);
        var asset = await _context.AssetItems.FirstOrDefaultAsync(a => a.Id == clr.AssetId, ct);
        var now = DateTime.UtcNow;

        if (request.ResolutionStatus == AssetClearanceStatuses.Waived)
        {
            if (string.IsNullOrWhiteSpace(request.Note))
                return Result.Fail("VALIDATION_ERROR", "Miễn thu hồi bắt buộc nhập lý do.");
            clr.ClearanceStatus = AssetClearanceStatuses.Waived;
            clr.ResolutionNote = request.Note.Trim();
            clr.ResolvedByUserId = UserId;
            clr.ResolvedAtUtc = now;
            clr.MarkUpdated();
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã xác nhận miễn thu hồi tài sản.");
        }

        if (alloc is not null && alloc.Status is AssetAllocationStatuses.Active or AssetAllocationStatuses.PartiallyReturned && asset is not null)
        {
            var markLost = request.ResolutionStatus == AssetClearanceStatuses.Compensated;
            var damaged = request.ResolutionStatus == AssetClearanceStatuses.ReturnedDamaged;

            var returnResult = await ReturnAsync(new ReturnAssetRequest
            {
                AllocationId = alloc.Id,
                Quantity = alloc.Quantity,
                ReturnCondition = damaged ? AssetConditions.Damaged : AssetConditions.Good,
                MoveToMaintenance = damaged,
                MarkAsLost = markLost,
                CompensationAmount = request.CompensationAmount,
                Note = request.Note ?? "Thu hồi theo quy trình Offboarding",
                RowVersionBase64 = Convert.ToBase64String(alloc.RowVersion)
            }, ct);

            if (!returnResult.Success)
                return Result.Fail(returnResult.ErrorCode ?? "RETURN_FAILED", returnResult.Message ?? "Không thể thu hồi tài sản.");
            return Result.Ok("Đã hoàn tất xử lý thu hồi tài sản nghỉ việc.");
        }

        clr.ClearanceStatus = request.ResolutionStatus;
        clr.CompensationAmount = request.CompensationAmount;
        clr.ResolutionNote = request.Note?.Trim();
        clr.ResolvedByUserId = UserId;
        clr.ResolvedAtUtc = now;
        clr.MarkUpdated();
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã cập nhật trạng thái clearance.");
    }

    // =========================================================================
    // Asset Requisition & Approval Workflow
    // =========================================================================

    public async Task<Result<PagedResult<AssetRequestListItemDto>>> GetRequestsPagedAsync(AssetRequestListQuery query, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<PagedResult<AssetRequestListItemDto>>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var scope = await LegalEntityScope.ForAsync(_permissions, UserId, PermRequestView, ct);
        if (scope.IsEmpty) return Result<PagedResult<AssetRequestListItemDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem danh sách đề xuất cấp phát tài sản.");

        if (query.LegalEntityId.HasValue && !scope.Allows(query.LegalEntityId.Value))
            return Result<PagedResult<AssetRequestListItemDto>>.Fail("UNAUTHORIZED_SCOPE", "Pháp nhân ngoài phạm vi phân quyền.");

        var paged = await _read.GetRequestsPagedAsync(query, UserId.Value, scope, ct);
        return Result<PagedResult<AssetRequestListItemDto>>.Ok(paged);
    }

    public async Task<Result<AssetRequestDetailDto>> GetRequestByIdAsync(Guid id, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<AssetRequestDetailDto>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var scope = await LegalEntityScope.ForAsync(_permissions, UserId, PermRequestView, ct);
        var myEmpId = await _context.Employees.Where(e => e.UserId == UserId.Value && !e.IsDeleted).Select(e => (Guid?)e.Id).FirstOrDefaultAsync(ct);
        if (scope.IsEmpty && !myEmpId.HasValue)
            return Result<AssetRequestDetailDto>.Fail("FORBIDDEN", "Bạn không có quyền xem phiếu đề xuất này.");

        var dto = await _read.GetRequestByIdAsync(id, UserId.Value, scope, myEmpId, ct);
        return dto is null
            ? Result<AssetRequestDetailDto>.Fail("NOT_FOUND", "Không tìm thấy phiếu đề xuất hoặc không thuộc phạm vi của bạn.")
            : Result<AssetRequestDetailDto>.Ok(dto);
    }

    public async Task<Result<Guid>> CreateRequestAsync(CreateAssetRequestDto request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<Guid>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");

        var myEmp = await _context.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.UserId == UserId.Value && !e.IsDeleted, ct);
        var targetEmpId = request.TargetEmployeeId ?? myEmp?.Id;
        if (!targetEmpId.HasValue)
            return Result<Guid>.Fail("VALIDATION_ERROR", "Vui lòng chọn nhân sự nhận tài sản hoặc liên kết tài khoản với hồ sơ nhân viên.");

        var targetEmp = await _context.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == targetEmpId.Value && !e.IsDeleted, ct);
        if (targetEmp is null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự nhận tài sản.");

        var leId = request.LegalEntityId ?? targetEmp.LegalEntityId;
        var isSelfRequest = myEmp is not null && myEmp.Id == targetEmp.Id;
        if (!isSelfRequest && !await _permissions.HasPermissionAsync(UserId.Value, PermRequestCreate, leId, branchId: request.BranchId, cancellationToken: ct))
            return Result<Guid>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền tạo đề xuất cấp phát cho nhân sự khác.");

        if (!AssetRequestTypes.All.Contains(request.RequestType))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Loại đề xuất không hợp lệ.");

        if (request.RequestType == AssetRequestTypes.TemporaryLoan && !request.ReturnByDate.HasValue)
            return Result<Guid>.Fail("VALIDATION_ERROR", "Đề xuất mượn tạm bắt buộc nhập ngày dự kiến trả.");

        var reason = (request.Reason ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(reason))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Vui lòng nhập lý do đề xuất cấp phát tài sản.");

        if (request.Items is null || request.Items.Count == 0)
            return Result<Guid>.Fail("VALIDATION_ERROR", "Phiếu đề xuất phải có ít nhất 1 dòng loại tài sản.");

        foreach (var item in request.Items)
        {
            if (item.RequestedQty <= 0)
                return Result<Guid>.Fail("VALIDATION_ERROR", "Số lượng đề xuất phải lớn hơn 0.");
            if (!await _context.AssetCategories.AnyAsync(c => c.Id == item.CategoryId && c.IsActive, ct))
                return Result<Guid>.Fail("NOT_FOUND", "Nhóm tài sản trong đề xuất không tồn tại hoặc đã ngừng.");
        }

        // Bảo đảm nhân sự đích có quan hệ lao động tại pháp nhân đề xuất (BR-AST-06)
        var hasEmpAtLe = await _context.Employments.AnyAsync(m => m.EmployeeId == targetEmp.Id && m.LegalEntityId == leId && m.Status != "Terminated", ct)
                         || targetEmp.LegalEntityId == leId;
        if (!hasEmpAtLe)
            return Result<Guid>.Fail("INTERCOMPANY_VIOLATION", "Nhân sự đích không thuộc pháp nhân được chọn trên phiếu đề xuất.");

        var leCode = await _context.LegalEntities.Where(l => l.Id == leId).Select(l => l.Code).FirstOrDefaultAsync(ct) ?? "AST";
        var now = DateTime.UtcNow;
        var reqNo = await GenerateNextRequestNoAsync(leId, leCode, ct);

        var entity = new AssetRequest
        {
            RequestNo = reqNo,
            LegalEntityId = leId,
            BranchId = request.BranchId ?? targetEmp.BranchId,
            RequestType = request.RequestType,
            RequesterEmployeeId = myEmp?.Id ?? targetEmp.Id,
            TargetEmployeeId = targetEmp.Id,
            TargetOrgUnitId = request.TargetOrgUnitId,
            NeededByDate = request.NeededByDate?.Date,
            ReturnByDate = request.ReturnByDate?.Date,
            Reason = reason,
            Status = request.SubmitImmediately ? AssetRequestStatuses.Submitted : AssetRequestStatuses.Draft,
            SubmittedAtUtc = request.SubmitImmediately ? now : null,
            CreatedByUserId = UserId
        };

        foreach (var item in request.Items)
        {
            entity.Items.Add(new AssetRequestItem
            {
                RequestId = entity.Id,
                CategoryId = item.CategoryId,
                PreferredModelName = item.PreferredModelName?.Trim(),
                RequestedQty = item.RequestedQty,
                FulfilledQty = 0,
                Notes = item.Notes?.Trim()
            });
        }

        _context.AssetRequests.Add(entity);
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(entity.Id, request.SubmitImmediately ? $"Đã gửi phiếu đề xuất {entity.RequestNo} chờ phê duyệt." : $"Đã lưu nháp phiếu {entity.RequestNo}.");
    }

    public async Task<Result> SubmitRequestAsync(Guid id, string rowVersionBase64, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var entity = await _context.AssetRequests.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (entity is null) return Result.Fail("NOT_FOUND", "Không tìm thấy phiếu đề xuất.");

        var myEmpId = await _context.Employees.Where(e => e.UserId == UserId.Value && !e.IsDeleted).Select(e => (Guid?)e.Id).FirstOrDefaultAsync(ct);
        var isOwner = entity.CreatedByUserId == UserId.Value || (myEmpId.HasValue && entity.RequesterEmployeeId == myEmpId.Value);
        if (!isOwner && !await _permissions.HasPermissionAsync(UserId.Value, PermRequestCreate, entity.LegalEntityId, cancellationToken: ct))
            return Result.Fail("FORBIDDEN", "Bạn không có quyền gửi duyệt phiếu này.");

        if (!VerifyRowVersion(entity.RowVersion, rowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Phiếu đề xuất vừa được cập nhật. Vui lòng tải lại.");

        if (entity.Status != AssetRequestStatuses.Draft)
            return Result.Fail("VALIDATION_ERROR", "Chỉ có thể gửi duyệt phiếu đang ở trạng thái Nháp.");

        entity.Status = AssetRequestStatuses.Submitted;
        entity.SubmittedAtUtc = DateTime.UtcNow;
        entity.MarkUpdated();
        await _context.SaveChangesAsync(ct);
        return Result.Ok($"Đã gửi duyệt phiếu {entity.RequestNo}.");
    }

    public async Task<Result> ApproveRequestAsync(Guid id, DecideAssetRequestDto request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var entity = await _context.AssetRequests.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (entity is null) return Result.Fail("NOT_FOUND", "Không tìm thấy phiếu đề xuất.");

        if (!await _permissions.HasPermissionAsync(UserId.Value, PermRequestApprove, entity.LegalEntityId, branchId: entity.BranchId, cancellationToken: ct))
            return Result.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền phê duyệt đề xuất tài sản cho pháp nhân này.");

        if (!VerifyRowVersion(entity.RowVersion, request.RowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Phiếu đề xuất vừa được người khác xử lý. Vui lòng tải lại.");

        if (entity.Status != AssetRequestStatuses.Submitted)
            return Result.Fail("VALIDATION_ERROR", "Chỉ có thể phê duyệt phiếu đang ở trạng thái Chờ duyệt.");

        // BR-AST-10: Chặn tự duyệt phiếu của chính mình (trừ quản trị hệ thống)
        if (!_currentUser.IsAdmin && entity.CreatedByUserId == UserId.Value)
            return Result.Fail("FORBIDDEN", "Không được phép tự phê duyệt phiếu đề xuất do chính bạn tạo (BR-AST-10).");

        entity.Status = AssetRequestStatuses.Approved;
        entity.ApprovedByUserId = UserId.Value;
        entity.ApprovedAtUtc = DateTime.UtcNow;
        entity.ApprovalNote = request.Note?.Trim();
        entity.MarkUpdated();

        await _context.SaveChangesAsync(ct);
        return Result.Ok($"Đã phê duyệt phiếu {entity.RequestNo}. Chuyển sang hàng chờ xuất kho cấp phát.");
    }

    public async Task<Result> RejectRequestAsync(Guid id, DecideAssetRequestDto request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var reason = (request.Note ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(reason))
            return Result.Fail("VALIDATION_ERROR", "Vui lòng nhập lý do từ chối đề xuất.");

        var entity = await _context.AssetRequests.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (entity is null) return Result.Fail("NOT_FOUND", "Không tìm thấy phiếu đề xuất.");

        if (!await _permissions.HasPermissionAsync(UserId.Value, PermRequestApprove, entity.LegalEntityId, branchId: entity.BranchId, cancellationToken: ct))
            return Result.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền từ chối đề xuất tài sản cho pháp nhân này.");

        if (!VerifyRowVersion(entity.RowVersion, request.RowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Phiếu đề xuất vừa được người khác xử lý. Vui lòng tải lại.");

        if (entity.Status != AssetRequestStatuses.Submitted)
            return Result.Fail("VALIDATION_ERROR", "Chỉ có thể từ chối phiếu đang ở trạng thái Chờ duyệt.");

        entity.Status = AssetRequestStatuses.Rejected;
        entity.RejectedByUserId = UserId.Value;
        entity.RejectedAtUtc = DateTime.UtcNow;
        entity.RejectionReason = reason;
        entity.MarkUpdated();

        await _context.SaveChangesAsync(ct);
        return Result.Ok($"Đã từ chối phiếu {entity.RequestNo}.");
    }

    public async Task<Result> CancelRequestAsync(Guid id, DecideAssetRequestDto request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");
        var entity = await _context.AssetRequests.Include(r => r.Items).FirstOrDefaultAsync(r => r.Id == id, ct);
        if (entity is null) return Result.Fail("NOT_FOUND", "Không tìm thấy phiếu đề xuất.");

        var myEmpId = await _context.Employees.Where(e => e.UserId == UserId.Value && !e.IsDeleted).Select(e => (Guid?)e.Id).FirstOrDefaultAsync(ct);
        var isOwner = entity.CreatedByUserId == UserId.Value || (myEmpId.HasValue && entity.RequesterEmployeeId == myEmpId.Value);
        var canApprove = await _permissions.HasPermissionAsync(UserId.Value, PermRequestApprove, entity.LegalEntityId, branchId: entity.BranchId, cancellationToken: ct);
        if (!isOwner && !canApprove)
            return Result.Fail("FORBIDDEN", "Bạn không có quyền hủy phiếu đề xuất này.");

        if (!VerifyRowVersion(entity.RowVersion, request.RowVersionBase64))
            return Result.Fail("CONCURRENCY_CONFLICT", "Phiếu đề xuất vừa được người khác cập nhật. Vui lòng tải lại.");

        if (entity.Status is not (AssetRequestStatuses.Draft or AssetRequestStatuses.Submitted or AssetRequestStatuses.Approved))
            return Result.Fail("VALIDATION_ERROR", "Không thể hủy phiếu ở trạng thái hiện tại.");

        if (entity.Items.Any(i => i.FulfilledQty > 0))
            return Result.Fail("HAS_DEPENDENT_RECORDS", "Phiếu đã xuất kho một phần, không thể hủy.");

        entity.Status = AssetRequestStatuses.Cancelled;
        entity.CancelledByUserId = UserId.Value;
        entity.CancelledAtUtc = DateTime.UtcNow;
        entity.CancelReason = request.Note?.Trim();
        entity.MarkUpdated();

        await _context.SaveChangesAsync(ct);
        return Result.Ok($"Đã hủy phiếu {entity.RequestNo}.");
    }

    public async Task<Result<AssetOperationResultDto>> FulfillRequestItemAsync(Guid requestId, FulfillAssetRequestDto request, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<AssetOperationResultDto>.Fail("UNAUTHORIZED", "Chưa xác thực người dùng.");

        var assetReq = await _context.AssetRequests.Include(r => r.Items).FirstOrDefaultAsync(r => r.Id == requestId, ct);
        if (assetReq is null) return Result<AssetOperationResultDto>.Fail("NOT_FOUND", "Không tìm thấy phiếu đề xuất.");

        if (!await _permissions.HasPermissionAsync(UserId.Value, PermAllocationExecute, assetReq.LegalEntityId, branchId: assetReq.BranchId, cancellationToken: ct))
            return Result<AssetOperationResultDto>.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền xuất kho cấp phát cho pháp nhân này.");

        if (!VerifyRowVersion(assetReq.RowVersion, request.RequestRowVersionBase64))
            return Result<AssetOperationResultDto>.Fail("CONCURRENCY_CONFLICT", "Phiếu đề xuất vừa được người khác cập nhật. Vui lòng tải lại.");

        if (assetReq.Status is not (AssetRequestStatuses.Approved or AssetRequestStatuses.PartiallyFulfilled))
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", "Chỉ có thể xuất kho cho phiếu đã được Phê duyệt.");

        var item = assetReq.Items.FirstOrDefault(i => i.Id == request.RequestItemId);
        if (item is null) return Result<AssetOperationResultDto>.Fail("NOT_FOUND", "Không tìm thấy dòng tài sản trong phiếu đề xuất.");

        var remaining = item.RequestedQty - item.FulfilledQty;
        if (request.Quantity <= 0 || request.Quantity > remaining)
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", $"Số lượng xuất kho phải từ 1 đến {remaining} (phần còn thiếu của phiếu).");

        var asset = await _context.AssetItems.AsNoTracking().FirstOrDefaultAsync(a => a.Id == request.AssetId && !a.IsDeleted, ct);
        if (asset is null) return Result<AssetOperationResultDto>.Fail("NOT_FOUND", "Không tìm thấy tài sản trong kho.");
        if (asset.CategoryId != item.CategoryId)
            return Result<AssetOperationResultDto>.Fail("VALIDATION_ERROR", "Tài sản được chọn không đúng nhóm danh mục đã duyệt trên phiếu.");
        if (asset.OwnerLegalEntityId != assetReq.LegalEntityId)
            return Result<AssetOperationResultDto>.Fail("INTERCOMPANY_VIOLATION", "Tài sản xuất kho phải thuộc cùng pháp nhân với phiếu đề xuất.");

        var allocResult = await AllocateCoreAsync(new AllocateAssetRequest
        {
            AssetId = request.AssetId,
            CustodianType = AssetCustodianTypes.Employee,
            CustodianEmployeeId = assetReq.TargetEmployeeId,
            AllocationType = assetReq.RequestType == AssetRequestTypes.TemporaryLoan
                ? AssetAllocationTypes.TemporaryLoan
                : AssetAllocationTypes.Assigned,
            Quantity = request.Quantity,
            ExpectedReturnDate = assetReq.ReturnByDate,
            ConditionAtHandover = request.ConditionAtHandover,
            Note = string.IsNullOrWhiteSpace(request.Note)
                ? $"Cấp phát theo phiếu {assetReq.RequestNo}"
                : $"{request.Note.Trim()} (Theo phiếu {assetReq.RequestNo})",
            RowVersionBase64 = request.AssetRowVersionBase64
        }, requestId: assetReq.Id, saveImmediately: false, ct);

        if (!allocResult.Success)
            return allocResult;

        item.FulfilledQty += request.Quantity;
        item.MarkUpdated();

        var allDone = assetReq.Items.All(i => i.FulfilledQty >= i.RequestedQty);
        assetReq.Status = allDone ? AssetRequestStatuses.Fulfilled : AssetRequestStatuses.PartiallyFulfilled;
        assetReq.MarkUpdated();

        await _context.SaveChangesAsync(ct);
        return Result<AssetOperationResultDto>.Ok(allocResult.Data!,
            allDone
                ? $"Đã xuất kho hoàn tất toàn bộ phiếu {assetReq.RequestNo} ({allocResult.Data!.TransactionNo})."
                : $"Đã xuất kho một phần cho phiếu {assetReq.RequestNo} ({allocResult.Data!.TransactionNo}).");
    }

    private async Task<string> GenerateNextRequestNoAsync(Guid legalEntityId, string leCode, CancellationToken ct)
    {
        var yy = DateTime.UtcNow.ToString("yy");
        var head = $"REQ-{leCode}-{yy}-".ToUpperInvariant();
        var count = await _context.AssetRequests.CountAsync(r => r.LegalEntityId == legalEntityId && r.RequestNo.StartsWith(head), ct);
        for (var i = count + 1; i < count + 50; i++)
        {
            var candidate = $"{head}{i:D4}";
            if (!await _context.AssetRequests.AnyAsync(r => r.LegalEntityId == legalEntityId && r.RequestNo == candidate, ct))
                return candidate;
        }
        return $"{head}{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
    }

    // =========================================================================
    // Helpers
    // =========================================================================

    private static bool VerifyRowVersion(byte[] current, string? providedBase64)
    {
        if (string.IsNullOrWhiteSpace(providedBase64)) return false;
        try
        {
            var provided = Convert.FromBase64String(providedBase64);
            return provided.Length == current.Length && current.SequenceEqual(provided);
        }
        catch
        {
            return false;
        }
    }

    private async Task<string> GenerateNextAssetCodeAsync(Guid legalEntityId, string leCode, string prefix, CancellationToken ct)
    {
        var yy = DateTime.UtcNow.ToString("yy");
        var head = $"{leCode}-{prefix}-{yy}-".ToUpperInvariant();
        var count = await _context.AssetItems.CountAsync(a => a.OwnerLegalEntityId == legalEntityId && a.AssetCode.StartsWith(head), ct);
        for (var i = count + 1; i < count + 50; i++)
        {
            var candidate = $"{head}{i:D4}";
            if (!await _context.AssetItems.AnyAsync(a => a.OwnerLegalEntityId == legalEntityId && a.AssetCode == candidate, ct))
                return candidate;
        }
        return $"{head}{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
    }

    private async Task<string> GenerateNextTxnNoAsync(Guid legalEntityId, string leCode, CancellationToken ct)
    {
        var ymd = DateTime.UtcNow.ToString("yyyyMMdd");
        var head = $"TXN-{leCode}-{ymd}-".ToUpperInvariant();
        var count = await _context.AssetTransactions.CountAsync(t => t.LegalEntityId == legalEntityId && t.TransactionNo.StartsWith(head), ct);
        for (var i = count + 1; i < count + 50; i++)
        {
            var candidate = $"{head}{i:D4}";
            if (!await _context.AssetTransactions.AnyAsync(t => t.LegalEntityId == legalEntityId && t.TransactionNo == candidate, ct))
                return candidate;
        }
        return $"{head}{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
    }

    private static string Snapshot(AssetItem a) => JsonSerializer.Serialize(new
    {
        a.AssetCode, a.Status, a.Condition, a.TotalQty, a.AvailableQty, a.AllocatedQty, a.MaintenanceQty,
        a.CurrentCustodianType, a.CurrentCustodianEmployeeId, a.CurrentOrgUnitId, a.CurrentLocationText, a.CustodyConfirmed
    }, JsonOpts);
}
