using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Tra mã chấm công ra nhân viên trong một pháp nhân, cùng thời gian làm việc và log đang có — dùng chung cho nhập tệp (T06) và
/// máy đẩy log (T08) để hai nguồn nhận / bỏ qua một dòng theo cùng một cách (<see cref="TaLogsImportRowEvaluator"/>). Chỉ đọc.
/// </summary>
public static class TaLogsEmployeeCodeLookup
{
    /// <summary>Nhân viên của <paramref name="legalEntityId"/> có hồ sơ chấm công mang một trong các mã (không phân biệt hoa thường).</summary>
    public static async Task<List<TaLogImportEmployee>> EmployeesAsync(IShdOneErpDbContext context, Guid legalEntityId,
        IEnumerable<string> attendanceCodes, CancellationToken ct)
    {
        var codes = attendanceCodes.Where(c => c.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        if (codes.Count == 0) return new List<TaLogImportEmployee>();
        var lookupCodes = codes.Concat(codes.Select(c => c.ToUpperInvariant())).Concat(codes.Select(c => c.ToLowerInvariant())).Distinct().ToList();
        var profiles = await (
            from p in context.TaEmployeeTimeProfiles.AsNoTracking()
            join e in context.Employees.AsNoTracking() on p.EmployeeId equals e.Id
            where p.LegalEntityId == legalEntityId && p.AttendanceCode != null && lookupCodes.Contains(p.AttendanceCode)
                  // Nhân viên đã chuyển pháp nhân mà hồ sơ chấm công chưa lưu lại thì không còn thuộc pháp nhân này.
                  && e.LegalEntityId == legalEntityId && !e.IsDeleted
            select new { p.AttendanceCode, e.Id, e.EmployeeCode, e.PartyId, e.Status }).ToListAsync(ct);

        var employeeIds = profiles.Select(p => p.Id).Distinct().ToList();
        var partyIds = profiles.Select(p => p.PartyId).Distinct().ToList();
        var names = (await context.Persons.AsNoTracking().Where(p => partyIds.Contains(p.PartyId))
                .Select(p => new { p.PartyId, p.LastName, p.FirstName }).ToListAsync(ct))
            .ToDictionary(p => p.PartyId, p => $"{p.LastName} {p.FirstName}".Trim());
        // Thời gian làm việc như engine tính công: MIN(StartDate) … MAX(EndDate, chưa có ngày nghỉ = không giới hạn).
        var employments = (await context.Employments.AsNoTracking().Where(x => employeeIds.Contains(x.EmployeeId))
                .Select(x => new { x.EmployeeId, x.StartDate, x.EndDate }).ToListAsync(ct))
            .GroupBy(x => x.EmployeeId)
            .ToDictionary(g => g.Key, g => (
                FirstStart: DateOnly.FromDateTime(g.Min(x => x.StartDate)),
                LastEnd: g.Any(x => x.EndDate == null) ? (DateOnly?)null : DateOnly.FromDateTime(g.Max(x => x.EndDate!.Value))));

        return profiles.Select(p =>
        {
            var hasRows = employments.TryGetValue(p.Id, out var range);
            return new TaLogImportEmployee(p.Id, p.EmployeeCode, names.GetValueOrDefault(p.PartyId), p.AttendanceCode!,
                hasRows, hasRows ? range.FirstStart : null, hasRows ? range.LastEnd : null, p.Status == "Resigned");
        }).ToList();
    }

    /// <summary>Log còn hiệu lực của các nhân viên trong khoảng giờ — ở MỌI pháp nhân, vì trùng xét theo nhân viên + phút.</summary>
    public static async Task<HashSet<(Guid, DateTime)>> ExistingActiveAsync(IShdOneErpDbContext context, IReadOnlyCollection<Guid> employeeIds,
        DateTime from, DateTime to, CancellationToken ct)
    {
        if (employeeIds.Count == 0) return new HashSet<(Guid, DateTime)>();
        var ids = employeeIds.ToList();
        return (await context.TaAttendanceLogs.AsNoTracking()
                .Where(l => ids.Contains(l.EmployeeId) && l.LogTime >= from && l.LogTime <= to && l.Status == TaLogStatuses.Active)
                .Select(l => new { l.EmployeeId, l.LogTime }).ToListAsync(ct))
            .Select(l => (l.EmployeeId, l.LogTime)).ToHashSet();
    }
}
