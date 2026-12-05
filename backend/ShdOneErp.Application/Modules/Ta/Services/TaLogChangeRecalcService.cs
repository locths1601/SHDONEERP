using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ShdOneErp.Application.Common.Events;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Log thay đổi ⇒ bảng công tự tính lại (T18, spec §5.2; notes 11 §5 mục 9, A26).
///  1. Handler outbox (<see cref="HandleAsync"/>): mỗi <see cref="TaAttendanceLogChangedEvent"/> (thêm / hủy log — tay, import, web,
///     thiết bị) ghi một dòng <see cref="TaCalcLogChange"/> có khóa = EventId: nhân viên, ngày log − 1 … ngày log. Outbox gửi lại
///     cùng message (lỗi giữa chừng, xử lý lại) thì dòng đã có ⇒ không làm gì. Không cần người đăng nhập.
///  2. Worker nền (<see cref="QueuePendingRunsAsync"/>, gọi bởi <c>TaCalcRunHostedService</c> mỗi nhịp): gộp mọi thay đổi đang chờ
///     theo pháp nhân thành lần chạy <see cref="TaCalcTriggers.LogChanged"/> — import N dòng thành vài lần chạy, không phải N.
///     Lần chạy không có người yêu cầu nên <see cref="TaCalcRunProcessor"/> xử lý dưới tài khoản dịch vụ (A19) với cùng kiểm tra
///     quyền manage + view như lần chạy tay; engine kiểm quyền xem lần nữa.
/// Không có endpoint: sự kiện chỉ phát từ các endpoint ghi log đã được bảo vệ ở khu vực log.
/// </summary>
public class TaLogChangeRecalcService : IEventHandler<TaAttendanceLogChangedEvent>, ITaLogChangeRecalc
{
    /// <summary>Số thay đổi tối đa gộp trong một nhịp (phần còn lại sang nhịp sau).</summary>
    public const int MaxChangesPerPass = 20_000;

    private readonly IShdOneErpDbContext _context;
    private readonly ILogger<TaLogChangeRecalcService> _logger;

    public TaLogChangeRecalcService(IShdOneErpDbContext context, ILogger<TaLogChangeRecalcService> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async Task HandleAsync(TaAttendanceLogChangedEvent domainEvent, CancellationToken cancellationToken = default)
    {
        if (domainEvent.LegalEntityId == Guid.Empty || domainEvent.EmployeeId == Guid.Empty || domainEvent.EventId == Guid.Empty)
        {
            // Sự kiện hỏng không bao giờ thành đúng khi thử lại: ghi cảnh báo và bỏ qua thay vì làm message thất bại 5 lần.
            _logger.LogWarning("Bỏ qua sự kiện thay đổi log {EventId} (log {LogId}): thiếu pháp nhân hoặc nhân viên.",
                domainEvent.EventId, domainEvent.LogId);
            return;
        }

        var eventId = domainEvent.EventId;
        if (await _context.TaCalcLogChanges.AsNoTracking().AnyAsync(x => x.Id == eventId, cancellationToken))
            return;

        var change = TaCalcLogChange.Record(eventId, domainEvent.LogId, domainEvent.LegalEntityId, domainEvent.EmployeeId,
            domainEvent.LogDate, DateTime.UtcNow);
        _context.TaCalcLogChanges.Add(change);
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex))
        {
            // Cùng message đang được xử lý song song ở nơi khác và đã ghi trước: kết quả như nhau.
            _context.ChangeTracker.Clear();
        }
    }

    public async Task<int> QueuePendingRunsAsync(CancellationToken ct = default)
    {
        var pending = await _context.TaCalcLogChanges
            .Where(x => x.RunId == null)
            .OrderBy(x => x.CreatedAtUtc).ThenBy(x => x.Id)
            .Take(MaxChangesPerPass)
            .ToListAsync(ct);
        if (pending.Count == 0) return 0;

        var now = DateTime.UtcNow;
        var runs = new List<TaCalcRun>();
        foreach (var legalEntity in pending.GroupBy(x => x.LegalEntityId))
        foreach (var window in DateWindows(legalEntity))
        foreach (var group in EmployeeGroups(window))
        {
            var employeeIds = group.Select(x => x.EmployeeId).Distinct().ToList();
            var from = group.Min(x => x.FromDate);
            var to = group.Max(x => x.ToDate);
            var run = TaCalcRun.Queue(TaCalcTriggers.LogChanged, legalEntity.Key, from, to, requestedByUserId: null,
                TaCalcRunParameters.For(employeeIds, null, from, to).ToJson(), now);
            _context.TaCalcRuns.Add(run);
            foreach (var change in group) change.AssignTo(run.Id);
            runs.Add(run);
        }

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Instance khác vừa gộp (một phần) cùng các thay đổi: bỏ toàn bộ lần gộp này (một giao dịch), nhịp sau lấy phần còn lại.
            _context.ChangeTracker.Clear();
            _logger.LogInformation("Bỏ qua lần gộp thay đổi log: một worker khác đã xếp hàng cùng các thay đổi.");
            return 0;
        }

        _logger.LogInformation("Đã xếp hàng {Runs} lần tính lại bảng công cho {Changes} thay đổi log.", runs.Count, pending.Count);
        return runs.Count;
    }

    /// <summary>Thay đổi của một pháp nhân, theo ngày, cắt thành các khoảng engine nhận được (≤ <see cref="TaCalcRunService.MaxDays"/> ngày).</summary>
    private static IEnumerable<List<TaCalcLogChange>> DateWindows(IEnumerable<TaCalcLogChange> changes)
    {
        var window = new List<TaCalcLogChange>();
        var start = default(DateOnly);
        foreach (var change in changes.OrderBy(x => x.FromDate).ThenBy(x => x.EmployeeId))
        {
            if (window.Count > 0 && change.ToDate.DayNumber - start.DayNumber + 1 > TaCalcRunService.MaxDays)
            {
                yield return window;
                window = new List<TaCalcLogChange>();
            }
            if (window.Count == 0) start = change.FromDate;
            window.Add(change);
        }
        if (window.Count > 0) yield return window;
    }

    /// <summary>Thay đổi của một khoảng ngày, chia theo nhân viên thành nhóm ≤ <see cref="TaCalcRunService.MaxListedEmployees"/> nhân viên.</summary>
    private static IEnumerable<List<TaCalcLogChange>> EmployeeGroups(List<TaCalcLogChange> window)
        => window.GroupBy(x => x.EmployeeId)
            .OrderBy(g => g.Key)
            .Chunk(TaCalcRunService.MaxListedEmployees)
            .Select(chunk => chunk.SelectMany(g => g).ToList());
}
