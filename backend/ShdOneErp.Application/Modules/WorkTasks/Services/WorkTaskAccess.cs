using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Entities.WorkTasks;

namespace ShdOneErp.Application.Modules.WorkTasks.Services;

/// <summary>Ngữ cảnh nhân sự của một tài khoản: pháp nhân, phòng ban (phân công chính), quản lý trực tiếp.</summary>
public sealed record WorkTaskUserContext(Guid UserId, Guid? EmployeeId, Guid? LegalEntityId, Guid? OrgUnitId, Guid? ManagerUserId);

/// <summary>
/// Kiểm tra quyền & vai trò dùng chung cho module công việc (mục 8 tài liệu nghiệp vụ).
/// Endpoint đã chặn theo mã quyền (policy); lớp này thu hẹp theo vai trò trên từng công việc — fail-closed.
/// </summary>
public class WorkTaskAccess
{
    public const string PermView = "task.item.view";
    public const string PermCreate = "task.item.create";
    public const string PermEdit = "task.item.edit";
    public const string PermDelete = "task.item.delete";
    public const string PermApprove = "task.item.approve";
    public const string PermManage = "task.item.manage";
    public const string PermConfig = "task.config.manage";

    /// <summary>Số ngày được ghi bù nhật ký (TBD PO — Q3).</summary>
    public const int MaxBackfillDays = 7;

    private const int MaxManagerDepth = 10;

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public WorkTaskAccess(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    public Guid? UserId => _currentUser.UserId;

    public static DateOnly TodayVn => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));

    public async Task<Result<Guid>?> EnsurePermissionAsync(string permission, CancellationToken ct)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<Guid>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (_currentUser.IsAdmin)
            return null;
        if (!await _permissionResolver.HasAnyScopePermissionAsync(_currentUser.UserId.Value, permission, ct))
            return Result<Guid>.Fail("FORBIDDEN", $"Bạn không có quyền thực hiện thao tác này ({permission}).");
        return null;
    }

    public async Task<bool> HasPermissionAsync(string permission, CancellationToken ct)
    {
        if (!_currentUser.UserId.HasValue) return false;
        if (_currentUser.IsAdmin) return true;
        return await _permissionResolver.HasAnyScopePermissionAsync(_currentUser.UserId.Value, permission, ct);
    }

    /// <summary>Quản trị công việc trong phạm vi pháp nhân (hoặc toàn hệ thống).</summary>
    public async Task<bool> CanManageAsync(Guid? legalEntityId, CancellationToken ct)
    {
        if (!_currentUser.UserId.HasValue) return false;
        if (_currentUser.IsAdmin) return true;
        return await _permissionResolver.HasPermissionAsync(_currentUser.UserId.Value, PermManage, legalEntityId, null, null, ct);
    }

    public async Task<WorkTaskUserContext> GetUserContextAsync(Guid userId, CancellationToken ct)
    {
        var employee = await _context.Employees
            .Where(e => e.UserId == userId && !e.IsDeleted)
            .OrderBy(e => e.Status == "Active" || e.Status == "Probation" ? 0 : 1)
            .Select(e => new { e.Id, e.LegalEntityId, e.DirectManagerEmployeeId })
            .FirstOrDefaultAsync(ct);

        if (employee is null)
            return new WorkTaskUserContext(userId, null, null, null, null);

        var today = DateTime.UtcNow.AddHours(7).Date;
        var orgUnitId = await _context.WorkAssignments
            .Where(w => w.EmployeeId == employee.Id && w.IsPrimary && w.EffectiveFrom <= today
                        && (w.EffectiveTo == null || w.EffectiveTo >= today))
            .OrderByDescending(w => w.EffectiveFrom)
            .Select(w => w.OrgUnitId)
            .FirstOrDefaultAsync(ct);

        Guid? managerUserId = null;
        if (employee.DirectManagerEmployeeId.HasValue)
        {
            managerUserId = await _context.Employees
                .Where(e => e.Id == employee.DirectManagerEmployeeId.Value && !e.IsDeleted)
                .Select(e => e.UserId)
                .FirstOrDefaultAsync(ct);
        }

        return new WorkTaskUserContext(userId, employee.Id, employee.LegalEntityId, orgUnitId, managerUserId);
    }

    /// <summary>managerUserId có phải là cấp trên (đệ quy) của subordinateUserId không.</summary>
    public async Task<bool> IsManagerOfAsync(Guid managerUserId, Guid subordinateUserId, CancellationToken ct)
    {
        if (managerUserId == subordinateUserId) return false;

        var current = await _context.Employees
            .Where(e => e.UserId == subordinateUserId && !e.IsDeleted)
            .Select(e => e.DirectManagerEmployeeId)
            .FirstOrDefaultAsync(ct);

        var visited = new HashSet<Guid>();
        for (var depth = 0; depth < MaxManagerDepth && current.HasValue && visited.Add(current.Value); depth++)
        {
            var manager = await _context.Employees
                .Where(e => e.Id == current.Value && !e.IsDeleted)
                .Select(e => new { e.UserId, e.DirectManagerEmployeeId })
                .FirstOrDefaultAsync(ct);
            if (manager is null) return false;
            if (manager.UserId == managerUserId) return true;
            current = manager.DirectManagerEmployeeId;
        }
        return false;
    }

    /// <summary>
    /// Giao việc cho assignee: chính mình; cấp dưới; cùng phòng ban (TBD Q2); hoặc có quyền quản trị phạm vi.
    /// </summary>
    public async Task<string?> CheckCanAssignAsync(Guid assigneeUserId, WorkTaskUserContext assigneeContext, CancellationToken ct)
    {
        var me = _currentUser.UserId!.Value;
        if (assigneeUserId == me) return null;

        var assigneeActive = await _context.Users.AnyAsync(u => u.Id == assigneeUserId && u.IsActive, ct);
        if (!assigneeActive)
            return "Người thực hiện không tồn tại hoặc đã ngừng hoạt động.";

        if (await CanManageAsync(assigneeContext.LegalEntityId, ct)) return null;
        if (await IsManagerOfAsync(me, assigneeUserId, ct)) return null;

        if (assigneeContext.OrgUnitId.HasValue)
        {
            var mine = await GetUserContextAsync(me, ct);
            if (mine.OrgUnitId == assigneeContext.OrgUnitId) return null;
        }

        return "Bạn chỉ được giao việc cho bản thân, cấp dưới hoặc đồng nghiệp cùng phòng ban.";
    }

    /// <summary>Người được thao tác như "chủ" công việc: người thực hiện, người tạo/giao, cấp trên của người thực hiện, quản trị.</summary>
    public async Task<bool> IsOwnerSideAsync(WorkTask task, CancellationToken ct)
    {
        var me = _currentUser.UserId;
        if (!me.HasValue) return false;
        if (task.AssigneeUserId == me || task.CreatedByUserId == me || task.AssignedByUserId == me) return true;
        if (await CanManageAsync(task.LegalEntityId, ct)) return true;
        return await IsManagerOfAsync(me.Value, task.AssigneeUserId, ct);
    }

    /// <summary>Người giao / cấp trên / quản trị (không gồm người thực hiện) — dùng cho huỷ, xoá, đổi người làm.</summary>
    public async Task<bool> IsAssignerSideAsync(WorkTask task, CancellationToken ct)
    {
        var me = _currentUser.UserId;
        if (!me.HasValue) return false;
        if (task.CreatedByUserId == me || task.AssignedByUserId == me) return true;
        if (await CanManageAsync(task.LegalEntityId, ct)) return true;
        return await IsManagerOfAsync(me.Value, task.AssigneeUserId, ct);
    }

    public static bool RowVersionMatches(byte[]? current, string? requestedBase64)
    {
        if (string.IsNullOrWhiteSpace(requestedBase64) || current is null || current.Length == 0)
            return false;
        try
        {
            return Convert.FromBase64String(requestedBase64).AsSpan().SequenceEqual(current);
        }
        catch (FormatException)
        {
            return false;
        }
    }

    public static Result<Guid> ConcurrencyConflict() =>
        Result<Guid>.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đã được người khác cập nhật. Vui lòng tải lại trước khi lưu.");

    public static Result<Guid> Forbidden(string message = "Bạn không có quyền thao tác trên công việc này.") =>
        Result<Guid>.Fail("FORBIDDEN", message);

    public static DateOnly ToDateOnly(DateTime value) =>
        DateOnly.FromDateTime(value.Kind == DateTimeKind.Utc ? value.AddHours(7) : value);

    public static DateOnly? ToDateOnly(DateTime? value) => value.HasValue ? ToDateOnly(value.Value) : null;

    /// <summary>Mã công việc: TSK-yyMMdd-XXXXXX (ngẫu nhiên base32, không trùng thực tế; có unique index bảo vệ).</summary>
    public static string NewTaskCode(DateOnly date)
    {
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        Span<byte> bytes = stackalloc byte[6];
        System.Security.Cryptography.RandomNumberGenerator.Fill(bytes);
        var chars = new char[6];
        for (var i = 0; i < 6; i++) chars[i] = alphabet[bytes[i] % alphabet.Length];
        return $"TSK-{date:yyMMdd}-{new string(chars)}";
    }

    public static List<WorkTaskRelationInput> ToRelationInputs(IEnumerable<DTOs.WorkTaskRelationRequest>? relations) =>
        (relations ?? Enumerable.Empty<DTOs.WorkTaskRelationRequest>())
            .Where(r => r is not null)
            .Select(r => new WorkTaskRelationInput(
                (r.Role ?? string.Empty).Trim(),
                (r.EntityType ?? string.Empty).Trim().ToUpperInvariant(),
                r.EntityId,
                (r.DisplayName ?? string.Empty).Trim(),
                r.ReferenceCode,
                r.Note))
            .ToList();
}
