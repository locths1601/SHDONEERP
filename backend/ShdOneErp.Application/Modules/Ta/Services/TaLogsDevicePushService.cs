using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Máy chấm công / middleware đẩy log (TA_CORE_SPEC_V1 §3.3 TA-DEC-05, §7 <c>POST logs/device-push</c>, ticket T08).
///  - Xác thực bằng khóa API của thiết bị: so hash (khóa gốc không được lưu, không được ghi log); chỉ thiết bị đang dùng.
///  - Pháp nhân lấy từ thiết bị; mã chấm công tra trong pháp nhân đó và từng log được xét như một dòng của tệp nhập
///    (<see cref="TaLogsImportRowEvaluator"/>): log không nhận được chỉ bị bỏ qua, lô vẫn thành công.
///  - Idempotent theo (nhân viên, phút): log đã có — kể cả từ nguồn khác hoặc từ lần đẩy trước — được đếm là trùng.
///    Hai nguồn ghi cùng phút đồng thời thì index duy nhất của migration 0129 chặn; log đó được báo trùng, phần còn lại vẫn lưu.
///  - Log ghi qua <see cref="TaAttendanceLog.CreateFromDevice"/> và EF <c>SaveChangesAsync</c>: sự kiện "log thay đổi" vào outbox
///    trong cùng giao dịch, nên bảng công được tính lại (T18).
/// </summary>
public class TaLogsDevicePushService : ITaLogsDevicePushService
{
    /// <summary>TBD – default applied: ticket không nêu; 1.000 log một lần đẩy ≈ 250 nhân viên × 4 lần chấm.</summary>
    public const int MaxLogsPerPush = 1_000;
    /// <summary>Số log bị bỏ qua được liệt kê trong phản hồi; còn lại chỉ có con số tổng.</summary>
    public const int MaxReportedSkips = 100;
    /// <summary>"Thấy lần cuối" ghi tối đa mỗi phút một lần (mỗi lần ghi sinh một dòng nhật ký thay đổi).</summary>
    public static readonly TimeSpan LastSeenInterval = TimeSpan.FromMinutes(1);
    public const string TimeFormat = "yyyy-MM-ddTHH:mm[:ss] (giờ địa phương) hoặc kèm múi giờ (Z, +07:00)";
    private const int MaxRaceRetries = 3;
    private const int MaxTextLength = 60;

    private static readonly string[] LocalFormats =
    {
        "yyyy-MM-dd'T'HH:mm", "yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd'T'HH:mm:ss.FFFFFFF",
        "yyyy-MM-dd HH:mm", "yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd HH:mm:ss.FFFFFFF",
    };
    private static readonly Regex HasOffset = new(@"(Z|[+-]\d{2}:?\d{2})$", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);

    private readonly IShdOneErpDbContext _context;
    private readonly TimeProvider _clock;
    private readonly ITaPeriodLockGuard _periodLock;

    /// <param name="periodLock">Kiểm kỳ đã khóa (T30/T31) — DI luôn cấp; NULL = bộ mặc định trên cùng DbContext.</param>
    public TaLogsDevicePushService(IShdOneErpDbContext context, TimeProvider clock, ITaPeriodLockGuard? periodLock = null)
    {
        _context = context;
        _clock = clock;
        _periodLock = periodLock ?? new TaPeriodLockGuard(context);
    }

    public async Task<TaAuthenticatedDevice?> AuthenticateAsync(string? presentedKey, CancellationToken ct = default)
    {
        if (!TaDeviceApiKey.TryHash(presentedKey, out var hash)) return null;
        var device = await _context.TaDevices.AsNoTracking()
            .Where(d => d.TokenHash == hash && d.IsActive)
            .Select(d => new { d.Id, d.LegalEntityId })
            .FirstOrDefaultAsync(ct);
        return device == null ? null : new TaAuthenticatedDevice(device.Id, device.LegalEntityId);
    }

    public async Task<Result<TaDevicePushResultDto>> PushAsync(TaAuthenticatedDevice authenticated, TaDevicePushRequest request, CancellationToken ct = default)
    {
        // Đọc lại thiết bị (đang theo dõi, để ghi "thấy lần cuối"): bị ngừng dùng ngay sau khi xác thực thì vẫn bị từ chối.
        var device = await _context.TaDevices.FirstOrDefaultAsync(d => d.Id == authenticated.DeviceId, ct);
        if (device == null || !device.IsActive || device.LegalEntityId != authenticated.LegalEntityId)
            return Result<TaDevicePushResultDto>.Fail("UNAUTHORIZED", "Khóa thiết bị không hợp lệ.");

        var items = request.Logs ?? new List<TaDevicePushLogDto>();
        if (items.Count == 0) return Result<TaDevicePushResultDto>.Fail("EMPTY_BATCH", "Lô không có log nào.");
        if (items.Count > MaxLogsPerPush)
            return Result<TaDevicePushResultDto>.Fail("TOO_MANY_LOGS", $"Tối đa {MaxLogsPerPush:N0} log mỗi lần đẩy. Hãy chia nhỏ lô.");

        var legalEntityId = device.LegalEntityId;
        var utcNow = _clock.GetUtcNow();
        var raw = items.Select((item, i) =>
        {
            var code = item.AttendanceCode?.Trim() ?? string.Empty;
            var time = item.Time?.Trim() ?? string.Empty;
            return new TaLogImportRawRow(i + 1, code, time, ParseTime(time, legalEntityId));
        }).ToList();

        var employees = await TaLogsEmployeeCodeLookup.EmployeesAsync(_context, legalEntityId, raw.Select(r => r.AttendanceCode), ct);
        var times = raw.Where(r => r.LogTime.HasValue).Select(r => TaAttendanceLog.TruncateToMinute(r.LogTime!.Value)).ToList();
        var existing = times.Count > 0
            ? await TaLogsEmployeeCodeLookup.ExistingActiveAsync(_context, employees.Select(e => e.EmployeeId).Distinct().ToList(), times.Min(), times.Max(), ct)
            : new HashSet<(Guid, DateTime)>();
        var today = DateOnly.FromDateTime(TaLegalEntityTime.LocalTime(legalEntityId, utcNow));
        var rows = TaLogsImportRowEvaluator.Evaluate(raw, employees, existing, today, TimeFormat);
        // T31: log thuộc ngày của kỳ công đã khóa chỉ bị bỏ qua (báo theo dòng); lô vẫn thành công như với các lý do bỏ qua khác.
        if (TaLogsImportRowEvaluator.AcceptedDateRange(rows) is { } range)
            TaLogsImportRowEvaluator.MarkLocked(rows, legalEntityId,
                await _periodLock.ListLockedAsync(new[] { legalEntityId }, range.From, range.To, ct));

        if (await SaveAcceptedAsync(rows, legalEntityId, device.Id, ct) is { } failed)
            return Result<TaDevicePushResultDto>.Fail(failed.ErrorCode!, failed.Message!);
        await MarkSeenAsync(device, utcNow.UtcDateTime, ct);

        var result = new TaDevicePushResultDto
        {
            TotalRows = rows.Count,
            AcceptedRows = rows.Count(r => r.Result == TaLogImportRowResults.Accepted),
            DuplicateRows = rows.Count(r => r.Result == TaLogImportRowResults.Duplicate),
            UnknownCodeRows = rows.Count(r => r.Result == TaLogImportRowResults.UnknownCode),
            OutsideEmploymentRows = rows.Count(r => r.Result == TaLogImportRowResults.OutsideEmployment),
            InvalidRows = rows.Count(r => r.Result == TaLogImportRowResults.Invalid),
            PeriodLockedRows = rows.Count(r => r.Result == TaLogImportRowResults.PeriodLocked),
            Skipped = rows.Where(r => r.Result != TaLogImportRowResults.Accepted).Take(MaxReportedSkips)
                .Select(r => new TaDevicePushSkippedDto
                {
                    Index = r.RowNumber,
                    AttendanceCode = Cut(r.AttendanceCode),
                    Time = Cut(r.TimeText),
                    Result = r.Result,
                    Message = r.Message,
                }).ToList(),
        };
        return Result<TaDevicePushResultDto>.Ok(result, $"Nhận {result.AcceptedRows} log mới, bỏ qua {result.RejectedRows}.");
    }

    /// <summary>Ghi các log được nhận trong một lần lưu; thua cuộc đua với nguồn khác thì đọc lại, báo trùng và ghi phần còn lại.</summary>
    private async Task<Result?> SaveAcceptedAsync(List<TaLogImportRowDto> rows, Guid legalEntityId, Guid deviceId, CancellationToken ct)
    {
        var pending = rows.Where(r => r.Result == TaLogImportRowResults.Accepted).ToList();
        var trackedBefore = _context.ChangeTracker.Entries().Select(e => e.Entity).ToHashSet(ReferenceEqualityComparer.Instance);
        for (var attempt = 0; pending.Count > 0; attempt++)
        {
            try
            {
                var current = pending;
                // T38: kiểm lại kỳ đã khóa trong giao dịch ghi (kỳ có thể vừa bị khóa sau bước kiểm ở trên): dòng thuộc kỳ vừa khóa
                // chỉ bị bỏ qua theo dòng, như lúc xét lô. Khung chạy lại được (lỗi kết nối tạm thời).
                var written = await _periodLock.WriteAsync(new[] { legalEntityId }, async () =>
                {
                    foreach (var entry in _context.ChangeTracker.Entries().ToList())
                        if (!trackedBefore.Contains(entry.Entity)) entry.State = EntityState.Detached;
                    if (TaLogsImportRowEvaluator.AcceptedDateRange(current) is { } range)
                        TaLogsImportRowEvaluator.MarkLocked(current, legalEntityId,
                            await _periodLock.ListLockedAsync(new[] { legalEntityId }, range.From, range.To, ct));
                    var kept = current.Where(r => r.Result == TaLogImportRowResults.Accepted).ToList();
                    if (kept.Count == 0) return Result.Ok();
                    foreach (var row in kept)
                        _context.TaAttendanceLogs.Add(TaAttendanceLog.CreateFromDevice(row.EmployeeId!.Value, legalEntityId, row.LogTime!.Value, deviceId));
                    await _context.SaveChangesAsync(ct);
                    return Result.Ok();
                }, ct);
                return written.Success ? null : written;
            }
            catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex) && attempt < MaxRaceRetries)
            {
                // Bỏ những gì lần lưu hỏng đưa vào (log, outbox, nhật ký) rồi xét lại theo log đang có.
                foreach (var entry in _context.ChangeTracker.Entries().ToList())
                    if (!trackedBefore.Contains(entry.Entity)) entry.State = EntityState.Detached;
                var existing = await TaLogsEmployeeCodeLookup.ExistingActiveAsync(_context,
                    pending.Select(r => r.EmployeeId!.Value).Distinct().ToList(), pending.Min(r => r.LogTime!.Value), pending.Max(r => r.LogTime!.Value), ct);
                foreach (var row in pending.Where(r => existing.Contains((r.EmployeeId!.Value, r.LogTime!.Value))))
                {
                    row.Result = TaLogImportRowResults.Duplicate;
                    row.Message = "Nhân viên vừa có log chấm công đúng phút này từ nguồn khác.";
                }
                pending = pending.Where(r => r.Result == TaLogImportRowResults.Accepted).ToList();
            }
        }
        return null;
    }

    /// <summary>Ghi "thấy lần cuối"; hai lần đẩy đồng thời của cùng máy thì lần đến sau bỏ qua (log của nó đã được lưu).</summary>
    private async Task MarkSeenAsync(TaDevice device, DateTime utcNow, CancellationToken ct)
    {
        if (!device.MarkSeen(utcNow, LastSeenInterval)) return;
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            foreach (var entry in _context.ChangeTracker.Entries().Where(e => e.State != EntityState.Unchanged).ToList())
                entry.State = EntityState.Detached;
        }
    }

    /// <summary>Giờ địa phương của pháp nhân; null khi không đọc được. Có múi giờ thì đổi sang giờ của pháp nhân.</summary>
    public static DateTime? ParseTime(string text, Guid legalEntityId)
    {
        if (text.Length == 0) return null;
        if (HasOffset.IsMatch(text))
            return DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.None, out var withOffset)
                ? TaLegalEntityTime.LocalTime(legalEntityId, withOffset)
                : null;
        return DateTime.TryParseExact(text, LocalFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var local)
            ? DateTime.SpecifyKind(local, DateTimeKind.Unspecified)
            : null;
    }

    private static string Cut(string text) => text.Length <= MaxTextLength ? text : text[..MaxTextLength] + "…";
}
