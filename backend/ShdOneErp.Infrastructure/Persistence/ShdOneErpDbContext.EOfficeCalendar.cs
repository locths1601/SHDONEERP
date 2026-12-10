using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của Văn phòng số — Lịch công tác (EO-09..EO-11).
public partial class ShdOneErpDbContext
{
    public DbSet<EOfficeCalendarEventType> EOfficeCalendarEventTypes => Set<EOfficeCalendarEventType>();
    public DbSet<EOfficeMeetingRoom> EOfficeMeetingRooms => Set<EOfficeMeetingRoom>();
    public DbSet<EOfficeCalendarEvent> EOfficeCalendarEvents => Set<EOfficeCalendarEvent>();
}
