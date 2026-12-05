using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Lập cấp duyệt bổ sung (xem <see cref="ITaApprovalLevelPlanner"/>). Chạy trong luồng GỬI DUYỆT (truy vấn kiểm tra của lệnh
/// ghi, không phải API đọc): quy tắc của pháp nhân + loại đơn, số liệu của đơn, tài khoản người duyệt.
/// </summary>
public class TaApprovalLevelPlanner : ITaApprovalLevelPlanner
{
    private readonly IShdOneErpDbContext _context;

    public TaApprovalLevelPlanner(IShdOneErpDbContext context) => _context = context;

    public async Task<IReadOnlyList<TaPlannedApprovalLevel>> PlanAsync(TaRequestBase request, CancellationToken ct = default)
    {
        var rules = await _context.TaApprovalLevelRules.AsNoTracking()
            .Where(r => r.LegalEntityId == request.LegalEntityId && r.RequestType == request.RequestType && r.IsActive)
            .OrderBy(r => r.SortOrder).ThenBy(r => r.CreatedAtUtc).ThenBy(r => r.Id)
            .ToListAsync(ct);
        if (rules.Count == 0) return Array.Empty<TaPlannedApprovalLevel>();

        var facts = await FactsAsync(request, ct);
        var matched = rules.Where(r => r.Matches(facts)).ToList();
        if (matched.Count == 0) return Array.Empty<TaPlannedApprovalLevel>();

        var approverEmployeeIds = matched.Where(r => r.ApproverEmployeeId.HasValue).Select(r => r.ApproverEmployeeId!.Value).Distinct().ToList();
        var accounts = await (from e in _context.Employees.AsNoTracking()
                              join u in _context.Users.AsNoTracking() on e.UserId equals u.Id
                              where approverEmployeeIds.Contains(e.Id) && !e.IsDeleted && u.IsActive
                              select new { EmployeeId = e.Id, UserId = u.Id })
            .ToDictionaryAsync(x => x.EmployeeId, x => x.UserId, ct);

        return matched.Select(r => new TaPlannedApprovalLevel(r.Id, r.Describe(),
                r.ApproverEmployeeId is { } employeeId && accounts.TryGetValue(employeeId, out var userId) ? userId : null))
            .ToList();
    }

    private async Task<TaApprovalFacts> FactsAsync(TaRequestBase request, CancellationToken ct) => request switch
    {
        TaLeaveRequest leave => TaApprovalFacts.ForLeave(leave.TotalDays),
        TaMissionRequest mission => TaApprovalFacts.ForMission(mission.MissionKind),
        TaOtRequest ot => TaApprovalFacts.ForOt(await OtMonthMinutesAsync(ot, ct)),
        _ => TaApprovalFacts.Of(request.RequestType)
    };

    /// <summary>
    /// Phút OT trong tháng của ngày làm thêm: đơn khác của nhân viên đã duyệt hoặc đang chờ, từ ngày 1 tới ngày làm thêm
    /// (cùng cách tính "từ đầu tháng" của chi tiết đơn OT — T24), cộng đơn đang gửi.
    /// </summary>
    private async Task<int> OtMonthMinutesAsync(TaOtRequest ot, CancellationToken ct)
    {
        var monthStart = new DateOnly(ot.WorkDate.Year, ot.WorkDate.Month, 1);
        var others = await _context.TaOtRequests.AsNoTracking()
            .Where(o => o.EmployeeId == ot.EmployeeId && o.Id != ot.Id
                        && o.WorkDate >= monthStart && o.WorkDate <= ot.WorkDate
                        && (o.Status == TaRequestStatuses.Approved || o.Status == TaRequestStatuses.Submitted))
            .ToListAsync(ct);
        return others.Sum(o => o.RequestedMinutes) + ot.RequestedMinutes;
    }
}
