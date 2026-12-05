using System.Diagnostics;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Tính lại bảng công (TA_CORE_SPEC_V1 §2, §5.2; gói TA-3, ticket T11).
///  - Engine (<see cref="ITaTimecardEngine"/>, stored procedure) chỉ TÍNH; lớp này LƯU kết quả bằng EF Core.
///  - Lưu theo khóa (nhân viên, ngày): dòng đã có được cập nhật tại chỗ (giữ Id), chưa có thì thêm; kết quả giống hệt thì không ghi
///    (RowVersion không đổi). Ngày nhân viên không còn hiệu lực: dòng đã có bị xoá mềm, chưa có thì không tạo; ngày tính được lại
///    thì dòng xoá mềm được hồi sinh. KHÔNG đọc, không ghi dữ liệu sửa tay (bảng override và cờ HasOverride).
///  - Mỗi lần gọi ghi một dòng <c>Ta_CalcRuns</c>: trigger, phạm vi, số nhân viên / số ngày, thời gian, lỗi nếu có.
///  - Quyền: <c>ta.timecard.manage</c> VÀ <c>ta.timecard.view</c> tại pháp nhân được tính (engine tự chặn theo quyền xem, nên thiếu
///    quyền xem sẽ ra kết quả rỗng — từ chối thẳng cho rõ).
/// Chưa làm ở T11 (ticket sau): chạy nền theo lô và chống hai lần chạy trùng nhau (T17), chặn kỳ đã khóa (T31).
/// </summary>
public class TaTimecardCalculationService : ITaTimecardCalculationService
{
    public const string ManagePermission = "ta.timecard.manage";
    public const string ViewPermission = "ta.timecard.view";
    /// <summary>Engine nhận tối đa 62 ngày mỗi lần gọi.</summary>
    public const int MaxDays = 62;
    /// <summary>Một lô nhân viên cho một lần gọi engine (spec §4.2).</summary>
    public const int MaxEmployees = 200;

    /// <summary>ErrorJson để người đọc được: giữ nguyên chữ tiếng Việt thay vì chuỗi \uXXXX.</summary>
    private static readonly JsonSerializerOptions ErrorJsonOptions = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ITaTimecardEngine _engine;
    private readonly ILogger<TaTimecardCalculationService> _logger;

    public TaTimecardCalculationService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver,
        ITaTimecardEngine engine, ILogger<TaTimecardCalculationService> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _engine = engine;
        _logger = logger;
    }

    public async Task<Result<TaCalcRunDto>> RecalculateAsync(RecalculateTaTimecardRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId)
            return Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var employeeIds = (request.EmployeeIds ?? new List<Guid>()).Where(id => id != Guid.Empty).Distinct().ToList();
        if (employeeIds.Count == 0) return Fail("TA_CALC_EMPLOYEE_REQUIRED", "Phải chọn ít nhất một nhân viên để tính lại.");
        if (employeeIds.Count > MaxEmployees) return Fail("TA_CALC_TOO_MANY_EMPLOYEES", $"Mỗi lần tính lại tối đa {MaxEmployees} nhân viên.");

        var from = DateOnly.FromDateTime(request.FromDate);
        var to = DateOnly.FromDateTime(request.ToDate);
        if (to < from) return Fail("TA_CALC_INVALID_RANGE", "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        if (to.DayNumber - from.DayNumber + 1 > MaxDays) return Fail("TA_CALC_RANGE_TOO_LONG", $"Khoảng ngày tính lại tối đa {MaxDays} ngày.");

        var employees = await _context.Employees.AsNoTracking()
            .Where(e => employeeIds.Contains(e.Id) && !e.IsDeleted)
            .Select(e => new { e.Id, e.LegalEntityId })
            .ToListAsync(ct);

        // Pháp nhân được tính: do người gọi chỉ định, nếu không thì là pháp nhân hiện tại (duy nhất) của các nhân viên.
        Guid legalEntityId;
        if (request.LegalEntityId is { } requested && requested != Guid.Empty)
        {
            legalEntityId = requested;
        }
        else
        {
            var entities = employees.Select(e => e.LegalEntityId).Distinct().ToList();
            if (entities.Count == 0) return Fail("TA_CALC_EMPLOYEE_NOT_FOUND", "Không tìm thấy nhân viên được chọn.");
            if (entities.Count > 1)
                return Fail("TA_CALC_MULTIPLE_LEGAL_ENTITIES", "Các nhân viên được chọn thuộc nhiều pháp nhân. Hãy tính lại riêng từng pháp nhân.");
            legalEntityId = entities[0];
        }

        // Fail-closed theo pháp nhân — trước khi tiết lộ thêm bất cứ điều gì về dữ liệu của pháp nhân đó.
        if (!await TaPermissions.HasAsync(_permissionResolver, userId, ManagePermission, legalEntityId, ct))
            return Fail("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân này.");
        if (!await TaPermissions.HasAsync(_permissionResolver, userId, ViewPermission, legalEntityId, ct))
            return Fail("FORBIDDEN", $"Tính lại bảng công cần thêm quyền {ViewPermission} tại pháp nhân này.");

        if (employees.Count != employeeIds.Count) return Fail("TA_CALC_EMPLOYEE_NOT_FOUND", "Không tìm thấy nhân viên được chọn.");

        return await RunAsync(TaCalcTriggers.Manual, userId, legalEntityId, employeeIds, from, to, ct);
    }

    private async Task<Result<TaCalcRunDto>> RunAsync(string trigger, Guid userId, Guid legalEntityId, List<Guid> employeeIds,
        DateOnly from, DateOnly to, CancellationToken ct)
    {
        var stopwatch = Stopwatch.StartNew();
        var parametersJson = JsonSerializer.Serialize(new { employeeIds, fromDate = from.ToString("yyyy-MM-dd"), toDate = to.ToString("yyyy-MM-dd") });
        var run = TaCalcRun.Start(trigger, legalEntityId, from, to, userId, parametersJson, DateTime.UtcNow);
        _context.TaCalcRuns.Add(run);
        await _context.SaveChangesAsync(ct);   // lần chạy tồn tại trước khi tính, để lỗi giữa chừng vẫn có dấu vết

        try
        {
            var result = await _engine.CalculateAsync(new TaTimecardEngineRequest(userId, legalEntityId, employeeIds, from, to), ct);
            var dayRowCount = await ApplyAsync(run.Id, result.Days, employeeIds, from, to, ct);
            run.Succeed(result.Days.Select(d => d.EmployeeId).Distinct().Count(), dayRowCount, DateTime.UtcNow, (int)stopwatch.ElapsedMilliseconds);
            await _context.SaveChangesAsync(ct);   // ngày công và kết quả lần chạy được ghi trong cùng một lần lưu
            return Result<TaCalcRunDto>.Ok(ToDto(run), $"Đã tính lại {dayRowCount} ngày công.");
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex, "Tính công thất bại (lần chạy {RunId}, pháp nhân {LegalEntityId}, {From}..{To}).", run.Id, legalEntityId, from, to);
            _context.ChangeTracker.Clear();   // bỏ mọi thay đổi ngày công dang dở; chỉ ghi lại trạng thái lần chạy
            var failed = await _context.TaCalcRuns.FirstAsync(r => r.Id == run.Id, ct);
            failed.Fail(JsonSerializer.Serialize(new { type = ex.GetType().Name, message = ex.Message }, ErrorJsonOptions), DateTime.UtcNow, (int)stopwatch.ElapsedMilliseconds);
            await _context.SaveChangesAsync(ct);
            return Fail("TA_CALC_FAILED", $"Tính công thất bại. Hãy thử lại; nếu vẫn lỗi, báo quản trị kèm mã lần chạy {run.Id}.");
        }
    }

    /// <summary>Ghi kết quả engine vào các entity đang theo dõi (chưa SaveChanges). Trả số ngày công đang hiệu lực mà engine tính ra.</summary>
    private async Task<int> ApplyAsync(Guid runId, IReadOnlyList<TaTimecardEngineDayRow> rows, List<Guid> employeeIds,
        DateOnly from, DateOnly to, CancellationToken ct)
    {
        // Gồm cả dòng đã xoá mềm: khóa (nhân viên, ngày) là duy nhất nên dòng xoá mềm phải được hồi sinh, không thêm mới.
        var existing = (await _context.TaTimecardDays
                .Where(d => employeeIds.Contains(d.EmployeeId) && d.WorkDate >= from && d.WorkDate <= to)
                .ToListAsync(ct))
            .ToDictionary(d => (d.EmployeeId, d.WorkDate));

        var now = DateTime.UtcNow;
        var effective = 0;
        foreach (var row in rows)
        {
            var key = (row.EmployeeId, DateOnly.FromDateTime(row.WorkDate));
            existing.TryGetValue(key, out var day);

            if (TaCalculationStatuses.IsNotEffective(row.CalculationStatus))
            {
                day?.SoftDelete(runId, now);
                continue;
            }

            effective++;
            if (day != null) day.ApplyCalculation(row, runId, now);
            else _context.TaTimecardDays.Add(new TaTimecardDay(key.EmployeeId, key.Item2, row, runId, now));
        }
        return effective;
    }

    private static TaCalcRunDto ToDto(TaCalcRun run) => new()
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
