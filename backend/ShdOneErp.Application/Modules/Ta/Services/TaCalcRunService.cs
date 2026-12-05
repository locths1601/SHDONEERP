using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Phạm vi của một lần chạy, lưu ở <c>Ta_CalcRuns.ParametersJson</c> (camelCase). Đúng một trong: <see cref="EmployeeIds"/>
/// (danh sách), <see cref="OrgUnitId"/> (đơn vị + đơn vị con), cả hai trống = cả pháp nhân. Nhân viên của đơn vị / pháp nhân được
/// xác định LÚC XỬ LÝ (ai vào làm / nghỉ việc giữa lúc xếp hàng và lúc chạy vẫn đúng).
/// </summary>
internal sealed record TaCalcRunParameters(List<Guid>? EmployeeIds, Guid? OrgUnitId, string FromDate, string ToDate)
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    public string ToJson() => JsonSerializer.Serialize(this, Options);

    /// <summary>null khi chuỗi không đọc được (lần chạy cũ hoặc bị sửa tay).</summary>
    public static TaCalcRunParameters? TryParse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<TaCalcRunParameters>(json, Options); }
        catch (JsonException) { return null; }
    }

    public static TaCalcRunParameters For(List<Guid>? employeeIds, Guid? orgUnitId, DateOnly from, DateOnly to)
        => new(employeeIds, orgUnitId, from.ToString("yyyy-MM-dd"), to.ToString("yyyy-MM-dd"));
}

/// <summary>
/// Tính lại bảng công NỀN (TA_CORE_SPEC_V1 §4.2, §5.2; ticket T17): HR xếp hàng một lần chạy (trả về ngay, trạng thái Queued),
/// hệ thống xếp hàng lần chạy không có người yêu cầu, và danh sách lần chạy. Worker nền: <see cref="TaCalcRunProcessor"/>.
/// Quyền (HR): <c>ta.timecard.manage</c> VÀ <c>ta.timecard.view</c> tại pháp nhân — kiểm tra ở đây, độc lập với policy của endpoint;
/// danh sách lần chạy còn được thủ tục đọc lọc theo quyền manage tại pháp nhân của từng dòng.
/// </summary>
public class TaCalcRunService : ITaCalcRunService, ITaCalcRunQueue
{
    public const string ManagePermission = "ta.timecard.manage";
    public const string ViewPermission = "ta.timecard.view";
    /// <summary>Engine nhận tối đa 62 ngày mỗi lần gọi.</summary>
    public const int MaxDays = 62;
    /// <summary>Danh sách nhân viên chỉ định tối đa (phạm vi lớn hơn: chọn đơn vị hoặc cả pháp nhân).</summary>
    public const int MaxListedEmployees = 2000;

    private static readonly string[] SystemTriggers = { TaCalcTriggers.Nightly, TaCalcTriggers.RequestApproved, TaCalcTriggers.LogChanged };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ITaCalcRunReadService _read;
    private readonly ITaPeriodLockGuard _periodLock;

    /// <param name="periodLock">Kiểm kỳ đã khóa (T30/T31) — DI luôn cấp; NULL = bộ mặc định trên cùng DbContext.</param>
    public TaCalcRunService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver, ITaCalcRunReadService read,
        ITaPeriodLockGuard? periodLock = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _read = read;
        _periodLock = periodLock ?? new TaPeriodLockGuard(context);
    }

    public async Task<Result<TaCalcRunDto>> StartAsync(StartTaCalcRunRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId)
            return Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (request.LegalEntityId == Guid.Empty)
            return Fail("TA_LEGAL_ENTITY_REQUIRED", "Phải chọn pháp nhân cần tính lại.");

        // Fail-closed theo pháp nhân — trước khi tiết lộ thêm bất cứ điều gì về dữ liệu của pháp nhân đó.
        if (!await TaPermissions.HasAsync(_permissionResolver, userId, ManagePermission, request.LegalEntityId, ct))
            return Fail("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân này.");
        if (!await TaPermissions.HasAsync(_permissionResolver, userId, ViewPermission, request.LegalEntityId, ct))
            return Fail("FORBIDDEN", $"Tính lại bảng công cần thêm quyền {ViewPermission} tại pháp nhân này.");

        var from = DateOnly.FromDateTime(request.FromDate);
        var to = DateOnly.FromDateTime(request.ToDate);
        if (to < from) return Fail("TA_CALC_INVALID_RANGE", "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        if (to.DayNumber - from.DayNumber + 1 > MaxDays) return Fail("TA_CALC_RANGE_TOO_LONG", $"Khoảng ngày tính lại tối đa {MaxDays} ngày.");

        List<Guid>? employeeIds = null;
        if (request.EmployeeIds is { Count: > 0 })
        {
            if (request.OrgUnitId is not null)
                return Fail("TA_CALC_SCOPE_AMBIGUOUS", "Chọn danh sách nhân viên HOẶC một đơn vị, không chọn cả hai.");
            employeeIds = request.EmployeeIds.Where(id => id != Guid.Empty).Distinct().ToList();
            if (employeeIds.Count > MaxListedEmployees)
                return Fail("TA_CALC_TOO_MANY_EMPLOYEES", $"Danh sách tối đa {MaxListedEmployees} nhân viên — nhiều hơn thì chọn đơn vị hoặc cả pháp nhân.");
            var legalEntityId = request.LegalEntityId;
            var found = await _context.Employees.AsNoTracking()
                .CountAsync(e => employeeIds.Contains(e.Id) && !e.IsDeleted && e.LegalEntityId == legalEntityId, ct);
            if (found != employeeIds.Count)
                return Fail("TA_CALC_EMPLOYEE_NOT_FOUND", "Có nhân viên không tồn tại hoặc không thuộc pháp nhân được chọn.");
        }
        else if (request.OrgUnitId is { } orgUnitId)
        {
            var legalEntityId = request.LegalEntityId;
            if (!await _context.OrgUnits.AsNoTracking().AnyAsync(u => u.Id == orgUnitId && u.LegalEntityId == legalEntityId, ct))
                return Fail("TA_CALC_ORG_UNIT_NOT_FOUND", "Không tìm thấy đơn vị trong pháp nhân được chọn.");
        }

        // Kỳ đã khóa (spec §5.1, T31): cả khoảng nằm trong kỳ đã khóa → từ chối ngay; khóa một phần → worker bỏ qua ngày đã khóa.
        var locked = await _periodLock.ListLockedAsync(new[] { request.LegalEntityId }, from, to, ct);
        if (TaPeriodLock.CoversEveryDay(locked, from, to)) return TaPeriodLock.Error<TaCalcRunDto>(locked[0]);

        var run = TaCalcRun.Queue(TaCalcTriggers.Manual, request.LegalEntityId, from, to, userId,
            TaCalcRunParameters.For(employeeIds, employeeIds is null ? request.OrgUnitId : null, from, to).ToJson(), DateTime.UtcNow);
        _context.TaCalcRuns.Add(run);
        await _context.SaveChangesAsync(ct);
        return Result<TaCalcRunDto>.Ok(ToDto(run), "Đã xếp hàng tính lại bảng công. Theo dõi tiến độ ở danh sách lần chạy.");
    }

    public async Task<Result<PagedResult<TaCalcRunListItemDto>>> GetRunsAsync(TaCalcRunQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId)
            return Result<PagedResult<TaCalcRunListItemDto>>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (query.LegalEntityId is { } legalEntityId && !await TaPermissions.HasAsync(_permissionResolver, userId, ManagePermission, legalEntityId, ct))
            return Result<PagedResult<TaCalcRunListItemDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem các lần tính công của pháp nhân này.");

        return Result<PagedResult<TaCalcRunListItemDto>>.Ok(await _read.GetPagedAsync(query, ct));
    }

    public async Task<Guid> EnqueueSystemRunAsync(string trigger, Guid legalEntityId, IReadOnlyCollection<Guid>? employeeIds, DateOnly fromDate,
        DateOnly toDate, Guid? runId = null, CancellationToken ct = default)
    {
        if (!SystemTriggers.Contains(trigger))
            throw new ArgumentException($"Lần chạy hệ thống chỉ nhận trigger {string.Join(", ", SystemTriggers)}.", nameof(trigger));
        if (employeeIds is { Count: 0 })
            throw new ArgumentException("Danh sách nhân viên rỗng: truyền null để tính cả pháp nhân.", nameof(employeeIds));
        if (toDate.DayNumber - fromDate.DayNumber + 1 > MaxDays)
            throw new ArgumentException($"Khoảng ngày tối đa {MaxDays} ngày.", nameof(toDate));

        if (runId is { } fixedId && await _context.TaCalcRuns.AsNoTracking().AnyAsync(r => r.Id == fixedId, ct))
            return fixedId;

        var ids = employeeIds?.Where(id => id != Guid.Empty).Distinct().ToList();
        var run = TaCalcRun.Queue(trigger, legalEntityId, fromDate, toDate, requestedByUserId: null,
            TaCalcRunParameters.For(ids, null, fromDate, toDate).ToJson(), DateTime.UtcNow, runId);
        _context.TaCalcRuns.Add(run);
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException) when (runId is not null)
        {
            // Hai lần xử lý cùng sự kiện chạy song song: khóa chính chặn lần thứ hai — coi như đã xếp hàng.
            _context.TaCalcRuns.Remove(run);   // dòng Added → bỏ theo dõi
            if (!await _context.TaCalcRuns.AsNoTracking().AnyAsync(r => r.Id == run.Id, ct)) throw;
        }
        return run.Id;
    }

    internal static TaCalcRunDto ToDto(TaCalcRun run) => new()
    {
        Id = run.Id,
        Trigger = run.Trigger,
        LegalEntityId = run.LegalEntityId,
        FromDate = run.FromDate.ToDateTime(TimeOnly.MinValue),
        ToDate = run.ToDate.ToDateTime(TimeOnly.MinValue),
        EmployeeCount = run.EmployeeCount,
        DayRowCount = run.DayRowCount,
        Status = run.Status,
        StartedAtUtc = run.StartedAtUtc,
        FinishedAtUtc = run.FinishedAtUtc,
        DurationMs = run.DurationMs,
    };

    private static Result<TaCalcRunDto> Fail(string code, string message) => Result<TaCalcRunDto>.Fail(code, message);
}
