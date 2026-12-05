using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Giữ sổ nghỉ bù khớp với bảng công (T26). Đường ghi bảng công (<see cref="TaTimecardBatchWriter"/>) gọi lớp này sau khi áp kết quả
/// engine của một lô, TRƯỚC lần lưu của lô — dòng sổ và ngày công được lưu trong cùng một giao dịch.
///
/// Phạm vi: đúng các (nhân viên, ngày) engine trả về trong lô. Với mỗi cặp đó, sổ phải chứa đúng:
///  - một dòng <see cref="TaCompOffSourceTypes.Ot"/> cho mỗi đơn OT nghỉ bù có phút được duyệt, số phút = phút × hệ số mức OT
///    (<see cref="TaCompOffConversion"/>, Q-COMP-1 / A4), hạn dùng = ngày + <c>CompOffExpiryMonths</c> của pháp nhân;
///  - một dòng <see cref="TaCompOffSourceTypes.LeaveUse"/> (số âm) cho mỗi đơn nghỉ ĐÃ DUYỆT thuộc loại trừ sổ nghỉ bù, số phút = Σ phút
///    các khoảng nghỉ của đơn trong ngày đó (phút tính lúc gửi đơn theo ca dự kiến).
/// Dòng đã có cùng (loại, nguồn, ngày) mà số khác → ghi đè tại chỗ; dòng không còn lý do tồn tại (đơn bị hủy, hết OT, ngày không còn
/// hiệu lực) → xoá. Tính lại bao nhiêu lần cũng chỉ một dòng (AP4). Dòng điều chỉnh của HR không bao giờ bị đụng tới.
/// Ngày ngoài lô (engine không trả, ví dụ người gọi không được xem) giữ nguyên.
/// </summary>
internal sealed class TaCompOffLedgerPosting
{
    private readonly IShdOneErpDbContext _context;

    public TaCompOffLedgerPosting(IShdOneErpDbContext context) => _context = context;

    /// <summary>Thêm / sửa / xoá các dòng trên ChangeTracker (người gọi SaveChanges).</summary>
    public async Task ApplyAsync(Guid legalEntityId, Guid actingUserId, TaTimecardEngineResult result, DateTime nowUtc, CancellationToken ct)
    {
        if (result.Days.Count == 0) return;

        var computed = result.Days.Select(d => (d.EmployeeId, WorkDate: DateOnly.FromDateTime(d.WorkDate))).ToHashSet();
        var effective = result.Days.Where(d => !TaCalculationStatuses.IsNotEffective(d.CalculationStatus))
            .Select(d => (d.EmployeeId, WorkDate: DateOnly.FromDateTime(d.WorkDate))).ToHashSet();
        var employeeIds = computed.Select(k => k.EmployeeId).Distinct().ToList();
        var from = computed.Min(k => k.WorkDate);
        var to = computed.Max(k => k.WorkDate);

        var expiryMonths = await _context.TaLegalEntitySettings.AsNoTracking()
            .Where(s => s.LegalEntityId == legalEntityId).Select(s => (int?)s.CompOffExpiryMonths).FirstOrDefaultAsync(ct) ?? 0;

        var wanted = new Dictionary<(string SourceType, Guid SourceId, DateOnly Date), (Guid EmployeeId, int Minutes)>();
        foreach (var earning in TaCompOffConversion.Earnings(result.OtRequests ?? Array.Empty<TaTimecardEngineOtRow>()))
            if (effective.Contains((earning.EmployeeId, earning.WorkDate)))
                wanted[(TaCompOffSourceTypes.Ot, earning.OtRequestId, earning.WorkDate)] = (earning.EmployeeId, earning.Minutes);

        foreach (var use in await LeaveUsesAsync(employeeIds, from, to, ct))
            if (effective.Contains((use.EmployeeId, use.WorkDate)))
                wanted[(TaCompOffSourceTypes.LeaveUse, use.LeaveRequestId, use.WorkDate)] = (use.EmployeeId, -use.Minutes);

        var existing = (await _context.TaCompOffLedger
                .Where(e => employeeIds.Contains(e.EmployeeId) && e.EntryDate >= from && e.EntryDate <= to && e.SourceId != null
                            && (e.SourceType == TaCompOffSourceTypes.Ot || e.SourceType == TaCompOffSourceTypes.LeaveUse))
                .ToListAsync(ct))
            .Where(e => computed.Contains((e.EmployeeId, e.EntryDate)))
            .ToList();

        foreach (var entry in existing)
        {
            var key = (entry.SourceType, entry.SourceId!.Value, entry.EntryDate);
            if (!wanted.Remove(key, out var target) || target.Minutes == 0 || target.EmployeeId != entry.EmployeeId)
            {
                _context.TaCompOffLedger.Remove(entry);
                continue;
            }
            var expireDate = TaCompOffLedgerEntry.ExpireDateFor(entry.EntryDate, expiryMonths);
            if (entry.Minutes != target.Minutes || (target.Minutes > 0 && entry.ExpireDate != expireDate))
                entry.Repost(target.Minutes, expireDate, nowUtc);
        }

        foreach (var ((sourceType, sourceId, date), (employeeId, minutes)) in wanted)
        {
            if (minutes == 0) continue;
            _context.TaCompOffLedger.Add(TaCompOffLedgerEntry.Posted(sourceType, sourceId, employeeId, legalEntityId, date, minutes,
                TaCompOffLedgerEntry.ExpireDateFor(date, expiryMonths), actingUserId, nowUtc));
        }
    }

    private sealed record LeaveUse(Guid EmployeeId, Guid LeaveRequestId, DateOnly WorkDate, int Minutes);

    /// <summary>Đơn nghỉ đã duyệt thuộc loại trừ sổ nghỉ bù, theo (đơn, ngày), trong khoảng ngày của lô.</summary>
    private async Task<IReadOnlyList<LeaveUse>> LeaveUsesAsync(IReadOnlyCollection<Guid> employeeIds, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var compOffTypes = _context.TaLeaveTypes.Where(t => t.DebitsCompOff).Select(t => t.Id);
        var requests = await _context.TaLeaveRequests.AsNoTracking().Include(r => r.Intervals)
            .Where(r => employeeIds.Contains(r.EmployeeId) && r.Status == TaRequestStatuses.Approved
                        && compOffTypes.Contains(r.LeaveTypeId) && r.FromDate <= to && r.ToDate >= from)
            .ToListAsync(ct);
        return requests
            .SelectMany(r => r.Intervals.Where(i => i.WorkDate >= from && i.WorkDate <= to).Select(i => (r.EmployeeId, r.Id, i.WorkDate, i.Minutes)))
            .GroupBy(x => (x.EmployeeId, x.Id, x.WorkDate))
            .Select(g => new LeaveUse(g.Key.EmployeeId, g.Key.Id, g.Key.WorkDate, g.Sum(x => x.Minutes)))
            .ToList();
    }
}
