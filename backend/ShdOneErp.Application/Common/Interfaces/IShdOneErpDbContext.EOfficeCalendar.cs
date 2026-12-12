using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của Văn phòng số — Lịch công tác (EO-09..EO-11). Người tham gia, khách và ô phòng đi theo sự kiện (aggregate).
public partial interface IShdOneErpDbContext
{
    DbSet<EOfficeCalendarEventType> EOfficeCalendarEventTypes { get; }
    DbSet<EOfficeMeetingRoom> EOfficeMeetingRooms { get; }
    DbSet<EOfficeCalendarEvent> EOfficeCalendarEvents { get; }
    DbSet<EOfficeCalendarEventLog> EOfficeCalendarEventLogs { get; }
    DbSet<EOfficeCalendarDelegation> EOfficeCalendarDelegations { get; }
    DbSet<EOfficeCalendarWeeklyMember> EOfficeCalendarWeeklyMembers { get; }
    DbSet<EOfficeCalendarWeeklySchedule> EOfficeCalendarWeeklySchedules { get; }
    DbSet<EOfficeCalendarReminder> EOfficeCalendarReminders { get; }
    DbSet<EOfficeCalendarAttendance> EOfficeCalendarAttendances { get; }
    DbSet<EOfficeCalendarSeries> EOfficeCalendarSeries { get; }
}
