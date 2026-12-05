using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>Một ngày cần đổi ca của một nhân viên (đã qua kiểm tra quyền, mẫu ngày và giới hạn ở service gọi).</summary>
internal readonly record struct TaDailyOverrideDay(Guid EmployeeId, Guid LegalEntityId, DateOnly WorkDate, Guid DailyPatternId, string? Reason);

/// <summary>
/// Ghi đổi ca hàng loạt theo từng lô (T37, spec §9.3) — dùng chung cho đổi ca hàng loạt trên màn hình và nhập Excel.
///  - Mỗi lô tối đa <see cref="MaxDaysPerChunk"/> ngày, một nhân viên không bị tách ra hai lô; mỗi lô một lần
///    SaveChanges = một giao dịch (kèm đúng số dòng nhật ký của lô), thay cho một giao dịch tới 12.400 dòng.
///  - Ngày đã có đổi ca được ghi đè và lấy nguồn mới; "đã có" được đọc lại ngay trước khi ghi từng lô.
///  - Lô bị người khác tranh chấp (trùng khóa nhân viên + ngày, hoặc dòng vừa bị sửa / xóa) không được lưu và được báo
///    trong kết quả; các lô khác vẫn lưu. Lỗi khác (mất kết nối…) dừng cả thao tác, các lô đã lưu trước đó giữ nguyên.
///  - Sau mỗi lô, mọi thứ lô đó đưa vào change tracker được nhả ra để bộ nhớ và thời gian lưu không tăng theo số lô.
/// </summary>
internal sealed class TaDailyOverrideChunkWriter
{
    public const int MaxDaysPerChunk = 1000;
    public const string ConflictCode = "CONCURRENCY_CONFLICT";
    private const string ConflictMessage = "Có ngày vừa được người khác đổi ca.";

    private readonly IShdOneErpDbContext _context;

    public TaDailyOverrideChunkWriter(IShdOneErpDbContext context) => _context = context;

    /// <param name="days">Mỗi nhân viên × ngày xuất hiện đúng một lần.</param>
    /// <param name="into">Nhận số ngày đã thêm / ghi đè / không lưu được và kết quả từng lô.</param>
    public async Task WriteAsync(IReadOnlyCollection<TaDailyOverrideDay> days, string source, Guid? userId, TaDailyOverrideWriteResult into, CancellationToken ct)
    {
        var trackedBefore = _context.ChangeTracker.Entries().Select(e => e.Entity).ToHashSet(ReferenceEqualityComparer.Instance);

        foreach (var chunk in SplitByEmployee(days))
        {
            var report = new TaDailyOverrideChunkResult
            {
                Index = into.Chunks.Count + 1, EmployeeIds = chunk.Select(d => d.EmployeeId).Distinct().ToList(), Days = chunk.Count,
            };
            into.Chunks.Add(report);

            var from = chunk.Min(d => d.WorkDate);
            var to = chunk.Max(d => d.WorkDate);
            var existing = (await _context.TaDailyOverrides
                    .Where(o => report.EmployeeIds.Contains(o.EmployeeId) && o.WorkDate >= from && o.WorkDate <= to).ToListAsync(ct))
                .ToDictionary(o => (o.EmployeeId, o.WorkDate));

            var created = 0;
            var updated = 0;
            foreach (var day in chunk)
            {
                if (existing.TryGetValue((day.EmployeeId, day.WorkDate), out var current))
                {
                    current.Update(day.DailyPatternId, day.Reason, userId, source);
                    updated++;
                }
                else
                {
                    _context.TaDailyOverrides.Add(new TaDailyOverride(day.EmployeeId, day.LegalEntityId, day.WorkDate, day.DailyPatternId, source, day.Reason, userId));
                    created++;
                }
            }

            try
            {
                await _context.SaveChangesAsync(ct);
                report.Saved = true;
                report.Created = created;
                report.Updated = updated;
                into.Created += created;
                into.Updated += updated;
            }
            catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException || TaDbErrors.IsDuplicateKey(ex))
            {
                report.ErrorCode = ConflictCode;
                report.ErrorMessage = ConflictMessage;
                into.Failed += chunk.Count;
            }

            await ReleaseChunkAsync(trackedBefore, report.Saved, ct);
        }
    }

    /// <summary>Câu báo phần chưa lưu của một lần ghi có lô bị tranh chấp, để service gọi nối vào thông báo của mình.</summary>
    public static string DescribeNotSaved(TaDailyOverrideWriteResult result)
        => $"Còn {result.Failed} ngày của {result.Chunks.Where(chunk => !chunk.Saved).Sum(chunk => chunk.EmployeeIds.Count)} nhân viên chưa lưu được vì vừa có người khác đổi ca.";

    /// <summary>Gom theo nhân viên (giữ thứ tự xuất hiện) rồi xếp các nhân viên liên tiếp vào lô cho tới khi đầy.</summary>
    private static IEnumerable<List<TaDailyOverrideDay>> SplitByEmployee(IEnumerable<TaDailyOverrideDay> days)
    {
        var chunk = new List<TaDailyOverrideDay>();
        foreach (var employee in days.GroupBy(d => d.EmployeeId))
        {
            var employeeDays = employee.ToList();
            if (chunk.Count > 0 && chunk.Count + employeeDays.Count > MaxDaysPerChunk)
            {
                yield return chunk;
                chunk = new List<TaDailyOverrideDay>();
            }
            chunk.AddRange(employeeDays);
        }
        if (chunk.Count > 0) yield return chunk;
    }

    /// <summary>
    /// Nhả khỏi change tracker mọi thứ lô vừa xong đưa vào (đổi ca, dòng nhật ký của interceptor). Lô không lưu được thì
    /// thay đổi dở của nó bị bỏ hẳn, kể cả trên đổi ca người gọi đã theo dõi từ trước, để lô sau không ghi nhầm.
    /// </summary>
    private async Task ReleaseChunkAsync(HashSet<object> trackedBefore, bool saved, CancellationToken ct)
    {
        foreach (var entry in _context.ChangeTracker.Entries().ToList())
        {
            if (!trackedBefore.Contains(entry.Entity)) entry.State = EntityState.Detached;
            else if (!saved && entry.Entity is TaDailyOverride && entry.State == EntityState.Modified) await entry.ReloadAsync(ct);
        }
    }
}
