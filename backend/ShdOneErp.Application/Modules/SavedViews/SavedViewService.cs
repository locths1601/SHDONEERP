using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Modules.SavedViews;

/// <summary>
/// Góc nhìn đã lưu dùng chung (CR-SYS-01, CRM Phase A FEAT-26, BR-CRM-029).
/// - Ai thấy view chia sẻ: người có quyền xem của workspace trong phạm vi chia sẻ (theo GBAC, có kế thừa LE → BU → Branch).
/// - Ai chia sẻ được: người có quyền chia sẻ của workspace trong chính phạm vi đó; Global cần quyền chia sẻ toàn hệ thống ở scope Global.
/// - Chỉ chủ sở hữu (hoặc Admin) sửa/xóa; view hệ thống không sửa/xóa được.
/// </summary>
public class SavedViewService : ISavedViewService
{
    public const int MaxOwnViewsPerWorkspace = 30;
    public const int MaxNameLength = 120;

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;

    public SavedViewService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
    }

    public async Task<Result<IReadOnlyList<SavedViewDto>>> ListAsync(string workspaceKey, Guid? contextId, CancellationToken cancellationToken = default)
    {
        var gate = await GateAsync(workspaceKey, cancellationToken);
        if (gate.Error is not null)
            return Result<IReadOnlyList<SavedViewDto>>.Fail(gate.Error.Value.Code, gate.Error.Value.Message);
        var (ws, userId) = (gate.Workspace!, gate.UserId);

        var candidates = await _context.SavedViews
            .Where(v => !v.IsDeleted && v.WorkspaceKey == ws.Key)
            .Where(v => contextId == null || v.ContextId == null || v.ContextId == contextId)
            .Where(v => v.OwnerUserId == userId || v.Visibility != SavedView.Visibilities.Private)
            .OrderBy(v => v.DisplayOrder).ThenBy(v => v.Name)
            .ToListAsync(cancellationToken);

        var scopeCache = new Dictionary<(Guid?, Guid?, Guid?), bool>();
        var visible = new List<SavedViewDto>();
        foreach (var view in candidates)
        {
            if (view.OwnerUserId == userId || view.Visibility == SavedView.Visibilities.Global || _currentUser.IsAdmin)
            {
                visible.Add(Map(view, userId));
                continue;
            }

            var key = (view.VisibilityLegalEntityId, view.VisibilityBusinessUnitId, view.VisibilityBranchId);
            if (!scopeCache.TryGetValue(key, out var allowed))
            {
                allowed = await _permissions.HasPermissionAsync(userId, ws.ViewPermission,
                    view.VisibilityLegalEntityId, view.VisibilityBusinessUnitId, view.VisibilityBranchId, cancellationToken);
                scopeCache[key] = allowed;
            }

            if (allowed)
                visible.Add(Map(view, userId));
        }

        return Result<IReadOnlyList<SavedViewDto>>.Ok(visible);
    }

    public async Task<Result<SavedViewDto>> CreateAsync(SaveSavedViewRequest request, CancellationToken cancellationToken = default)
    {
        var gate = await GateAsync(request.WorkspaceKey, cancellationToken);
        if (gate.Error is not null)
            return Fail(gate.Error.Value.Code, gate.Error.Value.Message);
        var (ws, userId) = (gate.Workspace!, gate.UserId);

        var basic = ValidateBasics(request);
        if (basic is not null)
            return Fail(basic.Value.Code, basic.Value.Message);

        var name = request.Name.Trim();
        var ownCount = await _context.SavedViews
            .CountAsync(v => v.OwnerUserId == userId && v.WorkspaceKey == ws.Key && !v.IsDeleted, cancellationToken);
        if (ownCount >= MaxOwnViewsPerWorkspace)
            return Fail("LIMIT_EXCEEDED", $"Bạn đã đạt giới hạn tối đa {MaxOwnViewsPerWorkspace} góc nhìn cho màn hình này.");

        if (await _context.SavedViews.AnyAsync(v => v.OwnerUserId == userId && v.WorkspaceKey == ws.Key && !v.IsDeleted && v.Name == name, cancellationToken))
            return Fail("DUPLICATE_VIEW_NAME", $"Góc nhìn '{name}' đã tồn tại.");

        var scope = await ResolveShareScopeAsync(ws, userId, request, cancellationToken);
        if (scope.Error is not null)
            return Fail(scope.Error.Value.Code, scope.Error.Value.Message);

        var view = new SavedView(ws.Key, name, request.ViewType, userId, request.ConfigJson, request.Description,
            request.ContextId, request.IsDefault, request.IsPinned, request.DisplayOrder);
        view.ShareWith(request.Visibility, scope.LegalEntityId, scope.BusinessUnitId, scope.BranchId);

        if (request.IsDefault)
            await ClearOtherDefaultsAsync(userId, ws.Key, exceptId: view.Id, cancellationToken);

        _context.SavedViews.Add(view);
        await _context.SaveChangesAsync(cancellationToken);

        return Result<SavedViewDto>.Ok(Map(view, userId), "Đã lưu góc nhìn.");
    }

    public async Task<Result<SavedViewDto>> UpdateAsync(Guid id, SaveSavedViewRequest request, CancellationToken cancellationToken = default)
    {
        var view = await _context.SavedViews.FirstOrDefaultAsync(v => v.Id == id && !v.IsDeleted, cancellationToken);
        if (view is null)
            return Fail("NOT_FOUND", "Không tìm thấy góc nhìn.");

        request.WorkspaceKey = view.WorkspaceKey; // không cho đổi workspace
        var gate = await GateAsync(view.WorkspaceKey, cancellationToken);
        if (gate.Error is not null)
            return Fail(gate.Error.Value.Code, gate.Error.Value.Message);
        var (ws, userId) = (gate.Workspace!, gate.UserId);

        var editable = CheckEditable(view, userId);
        if (editable is not null)
            return Fail(editable.Value.Code, editable.Value.Message);

        if (string.IsNullOrWhiteSpace(request.RowVersion))
            return Fail("VALIDATION_ERROR", "Thiếu RowVersion khi cập nhật góc nhìn.");
        if (!RowVersionMatches(view.RowVersion, request.RowVersion))
            return Fail("CONCURRENCY_CONFLICT", "Góc nhìn đã bị thay đổi trước đó, vui lòng tải lại.");

        var basic = ValidateBasics(request);
        if (basic is not null)
            return Fail(basic.Value.Code, basic.Value.Message);

        var name = request.Name.Trim();
        if (await _context.SavedViews.AnyAsync(v => v.Id != id && v.OwnerUserId == view.OwnerUserId && v.WorkspaceKey == ws.Key && !v.IsDeleted && v.Name == name, cancellationToken))
            return Fail("DUPLICATE_VIEW_NAME", $"Góc nhìn '{name}' đã tồn tại.");

        var scope = await ResolveShareScopeAsync(ws, userId, request, cancellationToken);
        if (scope.Error is not null)
            return Fail(scope.Error.Value.Code, scope.Error.Value.Message);

        view.Update(name, request.ViewType, request.ConfigJson, request.Description, request.IsDefault, request.IsPinned, request.DisplayOrder);
        view.ShareWith(request.Visibility, scope.LegalEntityId, scope.BusinessUnitId, scope.BranchId);

        if (request.IsDefault)
            await ClearOtherDefaultsAsync(view.OwnerUserId, ws.Key, exceptId: view.Id, cancellationToken);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Fail("CONCURRENCY_CONFLICT", "Góc nhìn đã bị thay đổi trước đó, vui lòng tải lại.");
        }

        return Result<SavedViewDto>.Ok(Map(view, userId), "Đã cập nhật góc nhìn.");
    }

    public async Task<Result> DeleteAsync(Guid id, CancellationToken cancellationToken = default)
    {
        if (!_currentUser.UserId.HasValue)
            return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var view = await _context.SavedViews.FirstOrDefaultAsync(v => v.Id == id && !v.IsDeleted, cancellationToken);
        if (view is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy góc nhìn.");

        var editable = CheckEditable(view, _currentUser.UserId.Value);
        if (editable is not null)
            return Result.Fail(editable.Value.Code, editable.Value.Message);

        view.SoftDelete();
        await _context.SaveChangesAsync(cancellationToken);
        return Result.Ok("Đã xóa góc nhìn.");
    }

    // ------------------------------------------------------------------

    private sealed record GateResult(SavedViewWorkspaces.Workspace? Workspace, Guid UserId, (string Code, string Message)? Error);

    private async Task<GateResult> GateAsync(string? workspaceKey, CancellationToken cancellationToken)
    {
        if (!_currentUser.UserId.HasValue)
            return new(null, Guid.Empty, ("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ."));

        var ws = SavedViewWorkspaces.Find(workspaceKey);
        if (ws is null)
            return new(null, Guid.Empty, ("INVALID_WORKSPACE", $"Màn hình '{workspaceKey}' không hỗ trợ góc nhìn đã lưu."));

        var userId = _currentUser.UserId.Value;
        if (!_currentUser.IsAdmin && !await _permissions.HasAnyScopePermissionAsync(userId, ws.ViewPermission, cancellationToken))
            return new(null, Guid.Empty, ("FORBIDDEN", $"Bạn không có quyền '{ws.ViewPermission}'."));

        return new(ws, userId, null);
    }

    private static (string Code, string Message)? ValidateBasics(SaveSavedViewRequest request)
    {
        var name = (request.Name ?? string.Empty).Trim();
        if (name.Length == 0 || name.Length > MaxNameLength)
            return ("VALIDATION_ERROR", $"Tên góc nhìn không được để trống và tối đa {MaxNameLength} ký tự.");
        if (request.Description is { Length: > 500 })
            return ("VALIDATION_ERROR", "Mô tả tối đa 500 ký tự.");
        if (!SavedView.ViewTypes.All.Contains(request.ViewType))
            return ("VALIDATION_ERROR", $"Kiểu góc nhìn phải là: {string.Join(", ", SavedView.ViewTypes.All)}.");
        if (!SavedView.Visibilities.All.Contains(request.Visibility))
            return ("VALIDATION_ERROR", $"Phạm vi chia sẻ phải là: {string.Join(", ", SavedView.Visibilities.All)}.");
        if (!IsJsonObject(request.ConfigJson))
            return ("VALIDATION_ERROR", "ConfigJson phải là một đối tượng JSON hợp lệ.");
        return null;
    }

    private sealed record ShareScope(Guid? LegalEntityId, Guid? BusinessUnitId, Guid? BranchId, (string Code, string Message)? Error);

    private async Task<ShareScope> ResolveShareScopeAsync(
        SavedViewWorkspaces.Workspace ws, Guid userId, SaveSavedViewRequest request, CancellationToken cancellationToken)
    {
        switch (request.Visibility)
        {
            case SavedView.Visibilities.Private:
                return new(null, null, null, null);

            case SavedView.Visibilities.Global:
                if (!_currentUser.IsAdmin && !await _permissions.HasGlobalPermissionAsync(userId, ws.ShareGlobalPermission, cancellationToken))
                    return new(null, null, null, ("FORBIDDEN", $"Chia sẻ toàn hệ thống cần quyền '{ws.ShareGlobalPermission}' ở phạm vi Global."));
                return new(null, null, null, null);

            case SavedView.Visibilities.BusinessUnit:
            {
                if (request.VisibilityBusinessUnitId is not { } buId)
                    return new(null, null, null, ("VALIDATION_ERROR", "Chọn khối kinh doanh để chia sẻ."));
                var bu = await _context.BusinessUnits.AsNoTracking()
                    .Where(x => x.Id == buId).Select(x => new { x.Id, x.LegalEntityId })
                    .FirstOrDefaultAsync(cancellationToken);
                if (bu is null)
                    return new(null, null, null, ("NOT_FOUND", "Không tìm thấy khối kinh doanh."));
                if (!_currentUser.IsAdmin && !await _permissions.HasPermissionAsync(userId, ws.SharePermission, bu.LegalEntityId, bu.Id, null, cancellationToken))
                    return new(null, null, null, ("UNAUTHORIZED_SCOPE", $"Bạn không có quyền '{ws.SharePermission}' trong khối này."));
                return new(bu.LegalEntityId, bu.Id, null, null);
            }

            case SavedView.Visibilities.Branch:
            {
                if (request.VisibilityBranchId is not { } branchId)
                    return new(null, null, null, ("VALIDATION_ERROR", "Chọn chi nhánh để chia sẻ."));
                var br = await _context.Branches.AsNoTracking()
                    .Where(x => x.Id == branchId).Select(x => new { x.Id, x.LegalEntityId, x.BusinessUnitId })
                    .FirstOrDefaultAsync(cancellationToken);
                if (br is null)
                    return new(null, null, null, ("NOT_FOUND", "Không tìm thấy chi nhánh."));
                if (!_currentUser.IsAdmin && !await _permissions.HasPermissionAsync(userId, ws.SharePermission, br.LegalEntityId, br.BusinessUnitId, br.Id, cancellationToken))
                    return new(null, null, null, ("UNAUTHORIZED_SCOPE", $"Bạn không có quyền '{ws.SharePermission}' tại chi nhánh này."));
                return new(br.LegalEntityId, br.BusinessUnitId, br.Id, null);
            }

            default:
                return new(null, null, null, ("VALIDATION_ERROR", "Phạm vi chia sẻ không hợp lệ."));
        }
    }

    private (string Code, string Message)? CheckEditable(SavedView view, Guid userId)
    {
        if (view.IsSystem)
            return ("FORBIDDEN", "Góc nhìn hệ thống không thể sửa hoặc xóa.");
        if (view.OwnerUserId != userId && !_currentUser.IsAdmin)
            return ("FORBIDDEN", "Chỉ người tạo góc nhìn mới được sửa hoặc xóa.");
        return null;
    }

    private async Task ClearOtherDefaultsAsync(Guid ownerUserId, string workspaceKey, Guid exceptId, CancellationToken cancellationToken)
    {
        var defaults = await _context.SavedViews
            .Where(v => v.OwnerUserId == ownerUserId && v.WorkspaceKey == workspaceKey && !v.IsDeleted && v.IsDefault && v.Id != exceptId)
            .ToListAsync(cancellationToken);
        foreach (var d in defaults)
            d.SetDefault(false);
    }

    private SavedViewDto Map(SavedView v, Guid userId) => new()
    {
        Id = v.Id,
        WorkspaceKey = v.WorkspaceKey,
        Name = v.Name,
        Description = v.Description,
        ViewType = v.ViewType,
        OwnerUserId = v.OwnerUserId,
        Visibility = v.Visibility,
        VisibilityLegalEntityId = v.VisibilityLegalEntityId,
        VisibilityBusinessUnitId = v.VisibilityBusinessUnitId,
        VisibilityBranchId = v.VisibilityBranchId,
        ContextId = v.ContextId,
        ConfigJson = v.ConfigJson,
        // IsDefault là lựa chọn cá nhân của chủ sở hữu, không áp cho người được chia sẻ
        IsDefault = v.IsDefault && v.OwnerUserId == userId,
        IsPinned = v.IsPinned,
        DisplayOrder = v.DisplayOrder,
        IsSystem = v.IsSystem,
        IsOwner = v.OwnerUserId == userId,
        CanEdit = !v.IsSystem && (v.OwnerUserId == userId || _currentUser.IsAdmin),
        RowVersion = v.RowVersion is { Length: > 0 } ? Convert.ToBase64String(v.RowVersion) : null
    };

    private static bool IsJsonObject(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
            return false;
        try
        {
            using var doc = JsonDocument.Parse(json);
            return doc.RootElement.ValueKind == JsonValueKind.Object;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    private static bool RowVersionMatches(byte[] current, string base64)
    {
        try
        {
            return current.SequenceEqual(Convert.FromBase64String(base64));
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static Result<SavedViewDto> Fail(string code, string message) => Result<SavedViewDto>.Fail(code, message);
}
