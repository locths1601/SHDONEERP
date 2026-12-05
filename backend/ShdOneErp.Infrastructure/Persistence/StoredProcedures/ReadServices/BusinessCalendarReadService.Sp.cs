using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Scheduling;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Read-side lịch làm việc (migration 0090). Quyền kiểm ở controller.</summary>
public class BusinessCalendarReadService : IBusinessCalendarReadService
{
    private readonly ISpExecutor _sp;

    public BusinessCalendarReadService(ISpExecutor sp) => _sp = sp;

    public async Task<IReadOnlyList<BusinessCalendarDto>> GetListAsync(CancellationToken ct = default)
    {
        var rows = await _sp.ExecuteStoredProcedureListAsync<BusinessCalendarDto>("sp_Sys_BusinessCalendar_GetList", null, ct);
        foreach (var r in rows) r.RowVersion = r.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
        return rows;
    }

    public Task<BusinessCalendarDto?> GetByIdAsync(Guid id, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync<BusinessCalendarDto?>(
            "sp_Sys_BusinessCalendar_GetById",
            async reader =>
            {
                var head = await reader.ReadFirstOrDefaultAsync<BusinessCalendarDto>();
                var hours = await reader.ReadListAsync<HourRow>();
                var holidays = await reader.ReadListAsync<BusinessCalendarHolidayDto>();
                var assignments = await reader.ReadListAsync<BusinessCalendarAssignmentDto>();
                if (head is null) return null;
                head.RowVersion = head.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
                head.Hours = hours.Select(h => new BusinessCalendarHourDto
                {
                    DayOfWeek = h.DayOfWeek, Start = h.StartTime.ToString(@"hh\:mm"), End = h.EndTime.ToString(@"hh\:mm")
                }).ToList();
                head.Holidays = holidays.ToList();
                head.Assignments = assignments.ToList();
                return head;
            },
            new { Id = id },
            ct);

    private sealed class HourRow
    {
        public int DayOfWeek { get; set; }
        public TimeSpan StartTime { get; set; }
        public TimeSpan EndTime { get; set; }
    }
}
