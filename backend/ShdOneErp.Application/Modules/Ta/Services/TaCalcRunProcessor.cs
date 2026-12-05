using System.Diagnostics;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Worker tính lại nền (T17, spec §4.2): nhận lần chạy đang chờ lâu nhất (mỗi lần chạy đúng một lần, kể cả khi nhiều instance cùng
/// chạy — <see cref="IShdOneErpDbContext.ClaimNextTaCalcRunAsync"/>), rồi tính theo lô <see cref="BatchSize"/> nhân viên.
///  - Danh tính khi xử lý: người yêu cầu; lần chạy hệ thống (không có người yêu cầu) chạy dưới tài khoản dịch vụ tính công (A19).
///    Quyền <c>ta.timecard.manage</c> + <c>ta.timecard.view</c> tại pháp nhân được KIỂM LẠI lúc xử lý; thiếu tài khoản hoặc thiếu
///    quyền → lần chạy Failed, engine không được gọi (fail-closed). Engine tự kiểm quyền xem một lần nữa.
///  - Mỗi lô lưu riêng (ngày công + tiến độ). Một lô lỗi → lần chạy Failed kèm lô lỗi và thông điệp; các lô trước giữ nguyên.
/// </summary>
public class TaCalcRunProcessor : ITaCalcRunProcessor
{
    /// <summary>Một lô nhân viên cho một lần gọi engine (spec §4.2).</summary>
    public const int BatchSize = 200;

    private static readonly JsonSerializerOptions ErrorJsonOptions = new()
    {
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };

    private readonly IShdOneErpDbContext _context;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ITaTimecardEngine _engine;
    private readonly ITaCalcRunReadService _read;
    private readonly ITaServiceUser _serviceUser;
    private readonly ILogger<TaCalcRunProcessor> _logger;
    private readonly ITaPeriodLockGuard _periodLock;

    /// <param name="periodLock">Kiểm kỳ đã khóa (T30/T31) — DI luôn cấp; NULL = bộ mặc định trên cùng DbContext.</param>
    public TaCalcRunProcessor(IShdOneErpDbContext context, IPermissionResolver permissionResolver, ITaTimecardEngine engine,
        ITaCalcRunReadService read, ITaServiceUser serviceUser, ILogger<TaCalcRunProcessor> logger, ITaPeriodLockGuard? periodLock = null)
    {
        _context = context;
        _permissionResolver = permissionResolver;
        _engine = engine;
        _read = read;
        _serviceUser = serviceUser;
        _logger = logger;
        _periodLock = periodLock ?? new TaPeriodLockGuard(context);
    }

    public async Task<bool> ProcessNextAsync(CancellationToken ct = default)
    {
        var runId = await _context.ClaimNextTaCalcRunAsync(DateTime.UtcNow, ct);
        if (runId is null) return false;

        var stopwatch = Stopwatch.StartNew();
        var run = await _context.TaCalcRuns.FirstAsync(r => r.Id == runId.Value, ct);
        var outcome = await ExecuteAsync(run, stopwatch, ct);
        if (outcome is { } failure)
            await FailAsync(run.Id, failure, stopwatch, ct);
        return true;
    }

    public async Task<int> FailStaleRunsAsync(TimeSpan olderThan, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var cutoff = now - olderThan;
        var stale = await _context.TaCalcRuns
            .Where(r => r.Status == TaCalcRunStatuses.Running && r.StartedAtUtc != null && r.StartedAtUtc < cutoff)
            .ToListAsync(ct);
        foreach (var run in stale)
        {
            var error = new Failure("TA_CALC_RUN_INTERRUPTED",
                "Lần tính bị gián đoạn (máy chủ dừng giữa chừng). Các lô đã lưu được giữ; hãy tính lại phần còn thiếu.");
            run.Fail(error.ToJson(), now, (int)Math.Min(int.MaxValue, (now - run.StartedAtUtc!.Value).TotalMilliseconds));
        }
        if (stale.Count > 0)
        {
            await _context.SaveChangesAsync(ct);
            _logger.LogWarning("Đã đánh dấu thất bại {Count} lần tính công bị kẹt quá {Minutes} phút.", stale.Count, olderThan.TotalMinutes);
        }
        return stale.Count;
    }

    /// <summary>Xử lý một lần chạy đã nhận. null = thành công (đã lưu); có giá trị = lỗi cần ghi vào lần chạy.</summary>
    private async Task<Failure?> ExecuteAsync(TaCalcRun run, Stopwatch stopwatch, CancellationToken ct)
    {
        var actingUserId = run.RequestedByUserId ?? await _serviceUser.GetUserIdAsync(ct);
        if (actingUserId is not { } userId)
            return new Failure("TA_SERVICE_USER_MISSING",
                "Chưa có tài khoản dịch vụ tính công (hoặc tài khoản đã bị khóa) nên lần tính tự động không chạy được. Báo quản trị hệ thống.");

        // Ghi nhận thay đổi dưới danh tính đang xử lý (nhật ký kiểm toán), không phải tài khoản hệ thống chung.
        using var actor = SystemActor.Begin(userId);

        if (!await TaPermissions.HasAsync(_permissionResolver, userId, TaCalcRunService.ManagePermission, run.LegalEntityId, ct)
            || !await TaPermissions.HasAsync(_permissionResolver, userId, TaCalcRunService.ViewPermission, run.LegalEntityId, ct))
            return new Failure("FORBIDDEN", run.RequestedByUserId is null
                ? "Tài khoản dịch vụ tính công không có quyền xem và tính lại bảng công tại pháp nhân này. Báo quản trị hệ thống."
                : "Người yêu cầu không còn quyền xem và tính lại bảng công tại pháp nhân này.");

        var parameters = TaCalcRunParameters.TryParse(run.ParametersJson);
        if (parameters is null)
            return new Failure("TA_CALC_INVALID_PARAMETERS", "Không đọc được phạm vi của lần tính này.");

        // Kỳ đã khóa (spec §5.1, T31): lần chạy mà mọi ngày đều thuộc kỳ đã khóa — đêm, sự kiện hay HR xếp hàng trước khi kỳ bị khóa —
        // không gọi engine, không lỗi, kết thúc Skipped. Trạng thái khóa xét LÚC XỬ LÝ: kỳ được mở lại trước đó thì vẫn tính.
        var locked = await _periodLock.ListLockedAsync(new[] { run.LegalEntityId }, run.FromDate, run.ToDate, ct);
        if (TaPeriodLock.CoversEveryDay(locked, run.FromDate, run.ToDate))
        {
            await SkipLockedAsync(run, locked[0], stopwatch, ct);
            return null;
        }

        IReadOnlyList<Guid> employeeIds = parameters.EmployeeIds
            ?? await _read.GetScopeEmployeeIdsAsync(userId, run.LegalEntityId, parameters.OrgUnitId, run.FromDate, run.ToDate, ct);
        var batches = employeeIds.Distinct().Chunk(BatchSize).ToList();

        var writer = new TaTimecardBatchWriter(_context, _engine);
        var progress = default(TaTimecardBatchWriter.Progress);
        for (var i = 0; i < batches.Count; i++)
        {
            try
            {
                progress = await writer.WriteAsync(run, userId, batches[i], progress, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                _logger.LogError(ex, "Tính công nền thất bại ở lô {Batch}/{Batches} (lần chạy {RunId}, pháp nhân {LegalEntityId}).",
                    i + 1, batches.Count, run.Id, run.LegalEntityId);
                return new Failure("TA_CALC_BATCH_FAILED",
                    $"Tính công lỗi ở lô {i + 1}/{batches.Count}. {i * BatchSize} nhân viên của các lô trước đã được lưu; hãy tính lại phần còn lại hoặc báo quản trị kèm mã lần chạy {run.Id}.",
                    i + 1, batches.Count, new FailureDetail(ex.GetType().Name, ex.Message));
            }
        }

        if (progress is { RangeLocked: true, DayRowCount: 0 })
        {
            // Kỳ bị khóa sau bước kiểm ở trên: bộ ghi (kiểm lại trong giao dịch ghi) không ghi gì.
            await SkipLockedAsync(run, await _periodLock.FindLockedAsync(run.LegalEntityId, run.FromDate, run.ToDate, ct), stopwatch, ct);
            return null;
        }

        run.Succeed(DateTime.UtcNow, (int)stopwatch.ElapsedMilliseconds);
        await _context.SaveChangesAsync(ct);
        _logger.LogInformation("Tính công nền xong lần chạy {RunId}: {Employees} nhân viên, {Days} ngày công, {Ms} ms.",
            run.Id, progress.EmployeeCount, progress.DayRowCount, stopwatch.ElapsedMilliseconds);
        return null;
    }

    private async Task SkipLockedAsync(TaCalcRun run, TaLockedPeriod? period, Stopwatch stopwatch, CancellationToken ct)
    {
        var message = period is null ? "Mọi ngày cần tính thuộc kỳ công đã khóa." : TaPeriodLock.Message(period);
        run.Skip(new Failure(TaPeriodLock.ErrorCode, message).ToJson(), DateTime.UtcNow, (int)stopwatch.ElapsedMilliseconds);
        await _context.SaveChangesAsync(ct);
        _logger.LogInformation("Bỏ qua lần tính công {RunId} ({Trigger}, pháp nhân {LegalEntityId}, {From}..{To}): cả khoảng thuộc kỳ đã khóa.",
            run.Id, run.Trigger, run.LegalEntityId, run.FromDate, run.ToDate);
    }

    private async Task FailAsync(Guid runId, Failure failure, Stopwatch stopwatch, CancellationToken ct)
    {
        _context.ChangeTracker.Clear();   // bỏ thay đổi dở của lô lỗi; các lô trước đã được lưu
        var run = await _context.TaCalcRuns.FirstAsync(r => r.Id == runId, ct);
        run.Fail(failure.ToJson(), DateTime.UtcNow, (int)stopwatch.ElapsedMilliseconds);
        await _context.SaveChangesAsync(ct);
    }

    private sealed record FailureDetail(string Type, string Message);

    /// <summary>ErrorJson: <c>code</c>, <c>message</c> (để HR đọc), <c>batch</c> / <c>batches</c> khi một lô lỗi, <c>detail</c> kỹ thuật.</summary>
    private sealed record Failure(string Code, string Message, int? Batch = null, int? Batches = null, FailureDetail? Detail = null)
    {
        public string ToJson() => JsonSerializer.Serialize(new
        {
            code = Code,
            message = Message,
            batch = Batch,
            batches = Batches,
            detail = Detail is null ? null : new { type = Detail.Type, message = Detail.Message },
        }, ErrorJsonOptions);
    }
}
