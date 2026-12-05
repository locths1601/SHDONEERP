using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Tính và LƯU một lô nhân viên của một lần chạy — đường ghi duy nhất của bảng công, dùng chung cho tính lại tức thì (T11) và
/// tính lại nền (T17).
///  - Một lô = một lần gọi engine + một lần lưu, trong một giao dịch giữ khóa ghi bảng công của pháp nhân: hai lần chạy cùng pháp
///    nhân (hai instance, hoặc HR bấm tính lại trong lúc worker đang chạy) lần lượt đọc-tính-ghi, không chèn trùng (nhân viên, ngày).
///  - Lưu theo khóa (nhân viên, ngày): dòng đã có được cập nhật tại chỗ (giữ Id), chưa có thì thêm; kết quả giống hệt thì không ghi.
///    Ngày nhân viên không còn hiệu lực: dòng đã có bị xoá mềm, chưa có thì không tạo; dòng xoá mềm tính lại được thì hồi sinh.
///    KHÔNG đọc, không ghi dữ liệu sửa tay.
///  - Tiến độ của lần chạy (tổng nhân viên / ngày công đã ghi) được lưu CÙNG lô, nên lô lỗi về sau không xoá tiến độ của lô trước.
/// </summary>
internal sealed class TaTimecardBatchWriter
{
    /// <summary>Chờ lần chạy khác của cùng pháp nhân ghi xong tối đa chừng này rồi coi lô là lỗi.</summary>
    public static readonly TimeSpan LockTimeout = TimeSpan.FromMinutes(3);

    private readonly IShdOneErpDbContext _context;
    private readonly ITaTimecardEngine _engine;

    public TaTimecardBatchWriter(IShdOneErpDbContext context, ITaTimecardEngine engine)
    {
        _context = context;
        _engine = engine;
    }

    /// <summary>
    /// Tổng tiến độ sau lô vừa lưu. <paramref name="RangeLocked"/>: một lô thấy MỌI ngày của lần chạy thuộc kỳ công đã khóa nên không
    /// gọi engine, không ghi gì (T31) — lần chạy không ghi được ngày nào thì kết thúc <c>Skipped</c>.
    /// </summary>
    public readonly record struct Progress(int EmployeeCount, int DayRowCount, bool RangeLocked = false);

    /// <summary>
    /// Tính và lưu một lô. <paramref name="before"/> = tiến độ trước lô này; trả tiến độ sau lô. Ném lỗi khi engine / bước lưu lỗi
    /// hoặc chờ khóa quá lâu — khi đó lô này không được lưu gì (người gọi dọn ChangeTracker).
    /// </summary>
    public async Task<Progress> WriteAsync(TaCalcRun run, Guid actingUserId, IReadOnlyCollection<Guid> employeeIds, Progress before, CancellationToken ct)
    {
        var database = _context.Database;
        // EF InMemory (unit test): không có giao dịch và không có ghi đồng thời.
        if ((database.ProviderName ?? string.Empty).Contains("InMemory", StringComparison.OrdinalIgnoreCase))
            return await CalculateAndSaveAsync(run, actingUserId, employeeIds, before, ct);

        // Người gọi đã mở giao dịch (test tích hợp): khóa theo giao dịch đó; commit / rollback là việc của người gọi.
        if (database.CurrentTransaction != null)
        {
            await LockAsync(run.LegalEntityId, ct);
            return await CalculateAndSaveAsync(run, actingUserId, employeeIds, before, ct);
        }

        var attempts = 0;
        return await database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            // Lần thử lại sau lỗi kết nối tạm thời: bỏ ngày công dở của lần trước để đọc lại từ đầu dưới khóa mới.
            if (attempts++ > 0)
            {
                foreach (var stale in _context.ChangeTracker.Entries<TaTimecardDay>().ToList())
                    stale.State = EntityState.Detached;
                foreach (var stale in _context.ChangeTracker.Entries<TaCompOffLedgerEntry>().ToList())
                    stale.State = EntityState.Detached;
            }

            await using var tx = await database.BeginTransactionAsync(ct);
            await LockAsync(run.LegalEntityId, ct);
            var after = await CalculateAndSaveAsync(run, actingUserId, employeeIds, before, ct);
            await tx.CommitAsync(ct);
            return after;
        });
    }

    private async Task LockAsync(Guid legalEntityId, CancellationToken ct)
    {
        if (!await _context.LockTaTimecardLegalEntityAsync(legalEntityId, LockTimeout, ct))
            throw new TimeoutException($"Chờ quá {LockTimeout.TotalMinutes:0} phút mà một lần tính công khác của cùng pháp nhân vẫn đang ghi.");
    }

    private async Task<Progress> CalculateAndSaveAsync(TaCalcRun run, Guid actingUserId, IReadOnlyCollection<Guid> employeeIds, Progress before,
        CancellationToken ct)
    {
        // Kỳ đã khóa (spec §5.1, T31): đọc TRONG giao dịch đang giữ khóa ghi bảng công của pháp nhân — việc khóa kỳ lấy cùng khóa
        // (TaPeriodWriteService), nên kỳ không thể chuyển sang Locked giữa lúc đọc ở đây và lúc lưu lô này.
        var locked = await new TaPeriodLockGuard(_context).ListLockedAsync(new[] { run.LegalEntityId }, run.FromDate, run.ToDate, ct);
        if (TaPeriodLock.CoversEveryDay(locked, run.FromDate, run.ToDate))
            return before with { RangeLocked = true };

        var computed = await _engine.CalculateAsync(new TaTimecardEngineRequest(actingUserId, run.LegalEntityId, employeeIds, run.FromDate, run.ToDate), ct);
        // Ngày thuộc kỳ đã khóa không được ghi, không bị xoá mềm, sổ nghỉ bù của ngày đó cũng không đổi (sổ chỉ chạm ngày trong Days).
        var result = locked.Count == 0
            ? computed
            : computed with { Days = computed.Days.Where(d => !locked.Any(p => p.Contains(DateOnly.FromDateTime(d.WorkDate)))).ToList() };
        var dayRows = await ApplyAsync(run.Id, result.Days, employeeIds, run.FromDate, run.ToDate, ct);
        // Sổ nghỉ bù (T26, khu vực Quỹ phép) là hình chiếu của chính các ngày công này: ghi trong cùng lần lưu.
        await new TaCompOffLedgerPosting(_context).ApplyAsync(run.LegalEntityId, actingUserId, result, DateTime.UtcNow, ct);
        var after = new Progress(before.EmployeeCount + result.Days.Select(d => d.EmployeeId).Distinct().Count(), before.DayRowCount + dayRows);
        run.ReportProgress(after.EmployeeCount, after.DayRowCount);
        await _context.SaveChangesAsync(ct);   // ngày công của lô và tiến độ lần chạy được ghi trong cùng một lần lưu
        return after;
    }

    /// <summary>Ghi kết quả engine vào các entity đang theo dõi (chưa SaveChanges). Trả số ngày công đang hiệu lực mà engine tính ra.</summary>
    private async Task<int> ApplyAsync(Guid runId, IReadOnlyList<TaTimecardEngineDayRow> rows, IReadOnlyCollection<Guid> employeeIds,
        DateOnly from, DateOnly to, CancellationToken ct)
    {
        // Gồm cả dòng đã xoá mềm: khóa (nhân viên, ngày) là duy nhất nên dòng xoá mềm phải được hồi sinh, không thêm mới.
        var ids = employeeIds.ToList();
        var existing = (await _context.TaTimecardDays
                .Where(d => ids.Contains(d.EmployeeId) && d.WorkDate >= from && d.WorkDate <= to)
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
}
