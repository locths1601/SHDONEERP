using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Organization.DTOs;
using ShdOneErp.Application.Modules.Organization.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Organization;

namespace ShdOneErp.Application.Modules.Organization.Services;

public class OrgUnitWriteService : IOrgUnitWriteService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ShdOneErp.Application.Modules.HrmSetup.Interfaces.IHrmOrgStructureWriteService? _positionGenerator;

    public OrgUnitWriteService(
        IShdOneErpDbContext context,
        ICurrentUser currentUser,
        IPermissionResolver permissionResolver,
        ShdOneErp.Application.Modules.HrmSetup.Interfaces.IHrmOrgStructureWriteService? positionGenerator = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _positionGenerator = positionGenerator;
    }

    public async Task<Result<Guid>> CreateAsync(CreateOrgUnitRequest request, CancellationToken cancellationToken = default)
    {
        if (!await HasPermissionAsync("org.unit.manage", request.LegalEntityId, cancellationToken))
            return Result<Guid>.Fail("UNAUTHORIZED", "Bạn không có quyền quản lý cơ cấu tổ chức (org.unit.manage) trong pháp nhân này.");

        // 1. Kiểm tra Pháp nhân tồn tại
        var legalEntityExists = await _context.LegalEntities
            .AnyAsync(x => x.Id == request.LegalEntityId, cancellationToken);
        if (!legalEntityExists)
            return Result<Guid>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân trực thuộc không tồn tại trong hệ thống.");

        var normalizedCode = request.Code.Trim().ToUpperInvariant();

        // 2. Kiểm tra trùng mã trong cùng Pháp nhân
        var codeExists = await _context.OrgUnits
            .AnyAsync(x => x.LegalEntityId == request.LegalEntityId && x.Code == normalizedCode, cancellationToken);
        if (codeExists)
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã đơn vị '{normalizedCode}' đã tồn tại trong pháp nhân này.");

        // 3. Nếu có đơn vị cha: kiểm tra tồn tại và cùng pháp nhân
        OrgUnit? parentUnit = null;
        if (request.ParentOrgUnitId.HasValue)
        {
            parentUnit = await _context.OrgUnits
                .FirstOrDefaultAsync(x => x.Id == request.ParentOrgUnitId.Value, cancellationToken);

            if (parentUnit == null)
                return Result<Guid>.Fail("PARENT_NOT_FOUND", "Đơn vị cấp trên trực tiếp không tồn tại.");

            if (parentUnit.LegalEntityId != request.LegalEntityId)
                return Result<Guid>.Fail("CROSS_LEGAL_ENTITY", "Đơn vị cấp trên phải thuộc cùng một Pháp nhân.");
        }

        // 4. Nếu có BusinessUnit: kiểm tra tồn tại và cùng pháp nhân
        if (request.BusinessUnitId.HasValue)
        {
            var buExists = await _context.BusinessUnits
                .AnyAsync(bu => bu.Id == request.BusinessUnitId.Value && bu.LegalEntityId == request.LegalEntityId, cancellationToken);
            if (!buExists)
                return Result<Guid>.Fail("BUSINESS_UNIT_MISMATCH", "Business Unit được chỉ định không thuộc pháp nhân này.");
        }

        var effectiveFrom = request.EffectiveFrom ?? DateOnly.FromDateTime(DateTime.UtcNow);

        var entity = new OrgUnit(
            request.LegalEntityId,
            request.ParentOrgUnitId,
            normalizedCode,
            request.Name,
            request.ShortName,
            request.OrgUnitType,
            request.Description,
            request.SortOrder,
            request.BusinessUnitId,
            request.Status,
            effectiveFrom,
            request.EffectiveTo,
            request.LeaderName);

        _context.OrgUnits.Add(entity);

        // Lưu lịch sử cấu trúc phân cấp ban đầu
        var history = new OrgUnitHierarchyHistory(
            entity.Id,
            entity.ParentOrgUnitId,
            effectiveFrom,
            null,
            "Khởi tạo đơn vị tổ chức mới",
            _currentUser.UserId);

        _context.OrgUnitHierarchyHistories.Add(history);

        // DEC-ORG-03: tự sinh bộ chức vụ theo mẫu của loại đơn vị, lưu cùng transaction
        var generated = _positionGenerator == null
            ? Array.Empty<string>()
            : await _positionGenerator.StageTemplatePositionsAsync(entity, cancellationToken);

        await _context.SaveChangesAsync(cancellationToken);

        return Result<Guid>.Ok(entity.Id, generated.Count > 0
            ? $"Tạo đơn vị tổ chức mới thành công. Đã sinh {generated.Count} chức vụ theo bộ mẫu."
            : "Tạo đơn vị tổ chức mới thành công.");
    }

    public async Task<Result> UpdateAsync(Guid id, UpdateOrgUnitRequest request, CancellationToken cancellationToken = default)
    {
        var entity = await _context.OrgUnits
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

        if (entity == null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy đơn vị tổ chức.");

        if (!await HasPermissionAsync("org.unit.manage", entity.LegalEntityId, cancellationToken))
            return Result.Fail("UNAUTHORIZED", "Bạn không có quyền quản lý cơ cấu tổ chức (org.unit.manage) trong pháp nhân này.");

        // Kiểm tra Concurrency Token
        var clientRowVersion = Convert.FromBase64String(request.RowVersionBase64);
        if (!entity.RowVersion.SequenceEqual(clientRowVersion))
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đơn vị tổ chức đã bị thay đổi bởi người dùng khác. Vui lòng tải lại trang.");

        // Kiểm tra BusinessUnitId nếu có
        if (request.BusinessUnitId.HasValue)
        {
            var buExists = await _context.BusinessUnits
                .AnyAsync(bu => bu.Id == request.BusinessUnitId.Value && bu.LegalEntityId == entity.LegalEntityId, cancellationToken);
            if (!buExists)
                return Result.Fail("BUSINESS_UNIT_MISMATCH", "Business Unit được chỉ định không thuộc pháp nhân của đơn vị này.");
        }

        entity.UpdateDetails(
            request.Name,
            request.ShortName,
            request.OrgUnitType,
            request.Description,
            request.SortOrder,
            request.BusinessUnitId,
            request.Status,
            request.EffectiveTo,
            request.LeaderName);

        await _context.SaveChangesAsync(cancellationToken);

        return Result.Ok("Cập nhật thông tin đơn vị tổ chức thành công.");
    }

    public async Task<Result> MoveAsync(Guid id, MoveOrgUnitRequest request, CancellationToken cancellationToken = default)
    {
        var entity = await _context.OrgUnits
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

        if (entity == null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy đơn vị tổ chức.");

        if (!await HasPermissionAsync("org.unit.manage", entity.LegalEntityId, cancellationToken))
            return Result.Fail("UNAUTHORIZED", "Bạn không có quyền quản lý cơ cấu tổ chức (org.unit.manage) trong pháp nhân này.");

        // Concurrency Check
        var clientRowVersion = Convert.FromBase64String(request.RowVersionBase64);
        if (!entity.RowVersion.SequenceEqual(clientRowVersion))
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đơn vị tổ chức đã bị thay đổi bởi người dùng khác. Vui lòng tải lại trang.");

        // Nếu vị trí cha không đổi thì không cần làm gì
        if (entity.ParentOrgUnitId == request.NewParentOrgUnitId)
            return Result.Ok("Vị trí đơn vị tổ chức không thay đổi.");

        // Anti-cycle: Không thể tự làm cha của chính mình
        if (request.NewParentOrgUnitId.HasValue && request.NewParentOrgUnitId.Value == id)
            return Result.Fail("CYCLE_DETECTED", "Một đơn vị không thể tự làm cấp trên của chính mình.");

        OrgUnit? newParent = null;
        if (request.NewParentOrgUnitId.HasValue)
        {
            newParent = await _context.OrgUnits
                .AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == request.NewParentOrgUnitId.Value, cancellationToken);

            if (newParent == null)
                return Result.Fail("PARENT_NOT_FOUND", "Đơn vị cấp trên mới không tồn tại.");

            if (newParent.LegalEntityId != entity.LegalEntityId)
                return Result.Fail("CROSS_LEGAL_ENTITY", "Không thể gán đơn vị cha thuộc pháp nhân khác.");

            // Anti-cycle traversal: Kiểm tra cây tổ tiên của newParent có chứa id hiện tại hay không
            var currentCheckId = newParent.ParentOrgUnitId;
            var depth = 0;
            while (currentCheckId.HasValue && depth < 50)
            {
                if (currentCheckId.Value == id)
                {
                    return Result.Fail("CYCLE_DETECTED", "Không thể chuyển đơn vị vào một đơn vị con trực thuộc (sẽ tạo vòng lặp phân cấp).");
                }

                var ancestor = await _context.OrgUnits
                    .AsNoTracking()
                    .Where(x => x.Id == currentCheckId.Value)
                    .Select(x => new { x.ParentOrgUnitId })
                    .FirstOrDefaultAsync(cancellationToken);

                if (ancestor == null) break;
                currentCheckId = ancestor.ParentOrgUnitId;
                depth++;
            }
        }

        var effectiveFrom = request.EffectiveFrom ?? DateOnly.FromDateTime(DateTime.UtcNow);

        // Đóng lịch sử phân cấp trước đó
        var activeHistory = await _context.OrgUnitHierarchyHistories
            .Where(h => h.OrgUnitId == id && h.EffectiveTo == null)
            .OrderByDescending(h => h.EffectiveFrom)
            .FirstOrDefaultAsync(cancellationToken);

        if (activeHistory != null)
        {
            activeHistory.Close(effectiveFrom);
        }

        // Tạo bản ghi lịch sử phân cấp mới
        var newHistory = new OrgUnitHierarchyHistory(
            id,
            request.NewParentOrgUnitId,
            effectiveFrom,
            null,
            request.ChangeReason ?? "Điều chuyển đơn vị cấp trên (Org Reparenting)",
            _currentUser.UserId);

        _context.OrgUnitHierarchyHistories.Add(newHistory);

        // Cập nhật thực thể
        entity.ChangeParent(
            request.NewParentOrgUnitId,
            newParent?.LegalEntityId,
            request.ChangeReason,
            _currentUser.UserId);

        await _context.SaveChangesAsync(cancellationToken);

        return Result.Ok("Điều chuyển đơn vị tổ chức thành công.");
    }

    public async Task<Result> DeleteAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var entity = await _context.OrgUnits
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

        if (entity == null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy đơn vị tổ chức.");

        if (!await HasPermissionAsync("org.unit.manage", entity.LegalEntityId, cancellationToken))
            return Result.Fail("UNAUTHORIZED", "Bạn không có quyền quản lý cơ cấu tổ chức (org.unit.manage) trong pháp nhân này.");

        // Kiểm tra có đơn vị con trực thuộc không
        var hasChildren = await _context.OrgUnits
            .AnyAsync(x => x.ParentOrgUnitId == id, cancellationToken);
        if (hasChildren)
            return Result.Fail("HAS_CHILDREN", "Không thể xóa đơn vị đang có đơn vị con trực thuộc. Vui lòng điều chuyển hoặc xóa các đơn vị con trước.");

        // Kiểm tra có nhân sự đang công tác không
        var hasActiveAssignments = await _context.WorkAssignments
            .AnyAsync(wa => wa.OrgUnitId == id && wa.IsPrimary && (wa.EffectiveTo == null || wa.EffectiveTo >= DateTime.UtcNow.Date), cancellationToken);
        if (hasActiveAssignments)
            return Result.Fail("HAS_ACTIVE_EMPLOYEES", "Không thể xóa đơn vị đang có nhân sự công tác trực thuộc. Vui lòng điều chuyển nhân sự trước.");

        _context.OrgUnits.Remove(entity);
        await _context.SaveChangesAsync(cancellationToken);

        return Result.Ok("Xóa đơn vị tổ chức thành công.");
    }

    private Task<bool> HasPermissionAsync(string permissionCode, Guid? legalEntityId, CancellationToken cancellationToken)
    {
        if (!_currentUser.UserId.HasValue) return Task.FromResult(false);

        return legalEntityId.HasValue
            ? _permissionResolver.HasPermissionAsync(
                _currentUser.UserId.Value,
                permissionCode,
                legalEntityId.Value,
                cancellationToken: cancellationToken)
            : _permissionResolver.HasAnyScopePermissionAsync(
                _currentUser.UserId.Value,
                permissionCode,
                cancellationToken: cancellationToken);
    }
}
