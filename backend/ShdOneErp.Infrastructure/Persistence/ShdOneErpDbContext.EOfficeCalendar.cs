using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của Văn phòng số — Lịch công tác (EO-09..EO-11).
public partial class ShdOneErpDbContext
{
    public DbSet<EOfficeCalendarEventType> EOfficeCalendarEventTypes => Set<EOfficeCalendarEventType>();
    public DbSet<EOfficeMeetingRoom> EOfficeMeetingRooms => Set<EOfficeMeetingRoom>();
    public DbSet<EOfficeCalendarEvent> EOfficeCalendarEvents => Set<EOfficeCalendarEvent>();
    public DbSet<EOfficeCalendarEventLog> EOfficeCalendarEventLogs => Set<EOfficeCalendarEventLog>();
    public DbSet<EOfficeCalendarDelegation> EOfficeCalendarDelegations => Set<EOfficeCalendarDelegation>();
    public DbSet<EOfficeCalendarWeeklyMember> EOfficeCalendarWeeklyMembers => Set<EOfficeCalendarWeeklyMember>();
    public DbSet<EOfficeCalendarWeeklySchedule> EOfficeCalendarWeeklySchedules => Set<EOfficeCalendarWeeklySchedule>();
    public DbSet<EOfficeCalendarReminder> EOfficeCalendarReminders => Set<EOfficeCalendarReminder>();
    public DbSet<EOfficeCalendarAttendance> EOfficeCalendarAttendances => Set<EOfficeCalendarAttendance>();
    public DbSet<EOfficeCalendarSeries> EOfficeCalendarSeries => Set<EOfficeCalendarSeries>();
}
