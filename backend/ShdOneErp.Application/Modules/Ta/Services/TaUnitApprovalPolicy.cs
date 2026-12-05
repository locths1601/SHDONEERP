using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Quy tắc đơn vị duyệt bảng công — Q-UNIT-1, <b>TBD – owner decision pending</b>; đây là mặc định của notes 04 (notes 02 S13 gợi ý
/// cách khác: đơn vị trên từng dòng ngày công, đơn vị lá tự duyệt dòng của mình). MỌI quyết định "đơn vị nào / ai duyệt" nằm ở lớp
/// này; đổi cấp duyệt về sau chỉ đổi lớp này.
///  - Đơn vị của nhân viên = đơn vị trên phân công công việc CHÍNH có hiệu lực NGÀY CUỐI KỲ (chuyển đơn vị giữa kỳ → đơn vị mới);
///    nghỉ việc trước cuối kỳ → phân công gần nhất trước đó; không phân công nào có đơn vị → đơn vị trên dòng ngày công muộn nhất
///    của kỳ; vẫn không có → NULL (không duyệt được, chặn khóa kỳ cho tới khi HR gán đơn vị).
///  - Người duyệt cấp 1 = trưởng đơn vị (người giữ chức vụ <c>IsHead</c> của đơn vị, có tài khoản đang hoạt động); không có thì
///    trưởng đơn vị cha; không có nữa thì NULL = người có quyền <c>ta.timecard.approve</c> (HR).
///  - Cấp 2 trở đi (chỉ khi quy trình được cấu hình nhiều cấp, TA-DEC-03): trưởng của đơn vị cấp trên gần nhất phía trên đơn vị đã
///    cho người duyệt cấp trước (khác người đó); không có → HR. Cấp trước đã là HR thì các cấp sau cũng là HR.
///  - "Trưởng" được xét ở ngày muộn hơn giữa hôm nay và ngày cuối kỳ (người duyệt là người đang giữ chức vụ khi duyệt).
/// </summary>
public class TaUnitApprovalPolicy : ITaUnitApprovalPolicy
{
    private const int MaxTreeDepth = 12;

    private readonly IShdOneErpDbContext _context;

    public TaUnitApprovalPolicy(IShdOneErpDbContext context) => _context = context;

    public async Task<IReadOnlyDictionary<Guid, Guid?>> UnitsOfEmployeesAsync(TaTimecardPeriod period, IReadOnlyCollection<Guid> employeeIds,
        CancellationToken ct = default)
    {
        var ids = employeeIds.Distinct().ToList();
        var lastDay = period.ToDate.ToDateTime(TimeOnly.MinValue);
        var assignments = await _context.WorkAssignments.AsNoTracking()
            .Where(w => ids.Contains(w.EmployeeId) && w.OrgUnitId != null && w.EffectiveFrom <= lastDay)
            .Select(w => new { w.EmployeeId, w.OrgUnitId, w.IsPrimary, w.EffectiveFrom, w.EffectiveTo })
            .ToListAsync(ct);
        var fromDays = await _context.TaTimecardDays.AsNoTracking()
            .Where(d => ids.Contains(d.EmployeeId) && d.PeriodId == period.Id && !d.IsDeleted && d.OrgUnitId != null)
            .Select(d => new { d.EmployeeId, d.WorkDate, d.OrgUnitId })
            .ToListAsync(ct);

        var result = new Dictionary<Guid, Guid?>();
        foreach (var id in ids)
        {
            var onLastDay = assignments.Where(a => a.EmployeeId == id)
                .OrderByDescending(a => a.EffectiveTo == null || a.EffectiveTo >= lastDay)
                .ThenByDescending(a => a.IsPrimary)
                .ThenByDescending(a => a.EffectiveFrom)
                .Select(a => a.OrgUnitId)
                .FirstOrDefault();
            result[id] = onLastDay
                         ?? fromDays.Where(d => d.EmployeeId == id).OrderByDescending(d => d.WorkDate).Select(d => d.OrgUnitId).FirstOrDefault();
        }
        return result;
    }

    public async Task<Guid?> ApproverAsync(TaTimecardPeriod period, Guid orgUnitId, int level, CancellationToken ct = default)
    {
        if (level < 1) throw new ArgumentOutOfRangeException(nameof(level));
        var today = TaClock.Today();
        var asOf = (today > period.ToDate ? today : period.ToDate).ToDateTime(TimeOnly.MinValue);

        // Đơn vị và các đơn vị cấp trên, theo thứ tự từ dưới lên; kèm trưởng của từng đơn vị (NULL = không có).
        var chain = new List<Guid?>();
        Guid? unit = orgUnitId;
        for (var depth = 0; unit.HasValue && depth < MaxTreeDepth; depth++)
        {
            chain.Add(await HeadUserAsync(unit.Value, asOf, ct));
            unit = await _context.OrgUnits.AsNoTracking().Where(u => u.Id == unit).Select(u => u.ParentOrgUnitId).FirstOrDefaultAsync(ct);
        }

        // Cấp 1: trưởng đơn vị, không có thì trưởng đơn vị cha.
        var index = chain.Count > 0 && chain[0].HasValue ? 0 : chain.Count > 1 && chain[1].HasValue ? 1 : -1;
        if (index < 0) return null;
        var approver = chain[index];
        for (var current = 2; current <= level; current++)
        {
            var previous = approver;
            index = chain.FindIndex(index + 1, h => h.HasValue && h != previous);
            if (index < 0) return null;
            approver = chain[index];
        }
        return approver;
    }

    /// <summary>Tài khoản đang hoạt động của người giữ chức vụ trưởng của đơn vị vào ngày <paramref name="asOf"/>; NULL = không có.</summary>
    private async Task<Guid?> HeadUserAsync(Guid orgUnitId, DateTime asOf, CancellationToken ct)
    {
        var holders = await (
                from position in _context.OrgUnitPositions.AsNoTracking()
                join assignment in _context.WorkAssignments.AsNoTracking() on (Guid?)position.Id equals assignment.OrgUnitPositionId
                join employee in _context.Employees.AsNoTracking() on assignment.EmployeeId equals employee.Id
                join user in _context.Users.AsNoTracking() on employee.UserId equals (Guid?)user.Id
                where position.OrgUnitId == orgUnitId && position.IsActive && position.IsHead
                      && assignment.EffectiveFrom <= asOf && (assignment.EffectiveTo == null || assignment.EffectiveTo >= asOf)
                      && !employee.IsDeleted && user.IsActive
                orderby assignment.IsPrimary descending, assignment.EffectiveFrom
                select (Guid?)user.Id)
            .FirstOrDefaultAsync(ct);
        return holders;
    }
}
