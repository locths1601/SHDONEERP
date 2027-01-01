using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

// Lịch công tác (EO-09..EO-11) — bảng tạo ở migration 20261210_0199.

public class EOfficeCalendarEventTypeConfiguration : IEntityTypeConfiguration<EOfficeCalendarEventType>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarEventType> builder)
    {
        builder.ToTable("EOffice_CalendarEventTypes");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Color).HasMaxLength(20).IsRequired();
        builder.Property(x => x.LocationMode).HasMaxLength(20).IsRequired();
        builder.Property(x => x.GuestMode).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ShowAs).HasMaxLength(10).IsRequired();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => x.Code).IsUnique();
    }
}

public class EOfficeMeetingRoomConfiguration : IEntityTypeConfiguration<EOfficeMeetingRoom>
{
    public void Configure(EntityTypeBuilder<EOfficeMeetingRoom> builder)
    {
        builder.ToTable("EOffice_MeetingRooms");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Name).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Equipment).HasMaxLength(200);
        builder.Property(x => x.Location).HasMaxLength(200);
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.LegalEntityId, x.Name }).IsUnique();
    }
}

public class EOfficeCalendarEventConfiguration : IEntityTypeConfiguration<EOfficeCalendarEvent>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarEvent> builder)
    {
        builder.ToTable("EOffice_CalendarEvents");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Title).HasMaxLength(EOfficeCalendarEvent.TitleMaxLength).IsRequired();
        builder.Property(x => x.LocationKind).HasMaxLength(20).IsRequired();
        builder.Property(x => x.OnlineUrl).HasMaxLength(500);
        builder.Property(x => x.Address).HasMaxLength(300);
        builder.Property(x => x.Agenda).HasMaxLength(EOfficeCalendarEvent.AgendaMaxLength);
        builder.Property(x => x.ShowAs).HasMaxLength(10).IsRequired();
        builder.Property(x => x.PreparationItems).HasMaxLength(200);
        builder.Property(x => x.PreparationNote).HasMaxLength(1000);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.CancelReason).HasMaxLength(EOfficeCalendarEvent.ReasonMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.Ignore(x => x.IsCancelled);
        builder.HasMany(x => x.Participants).WithOne().HasForeignKey(p => p.EventId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(x => x.Guests).WithOne().HasForeignKey(g => g.EventId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(x => x.RoomSlots).WithOne().HasForeignKey(s => s.EventId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Participants).UsePropertyAccessMode(PropertyAccessMode.Field);
        builder.Navigation(x => x.Guests).UsePropertyAccessMode(PropertyAccessMode.Field);
        builder.Navigation(x => x.RoomSlots).UsePropertyAccessMode(PropertyAccessMode.Field);
        // Khoá ngoại có trong DB (0205); khai báo để EF chèn chuỗi trước các lần khi lưu cùng một lượt.
        builder.HasOne<EOfficeCalendarSeries>().WithMany().HasForeignKey(x => x.SeriesId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EOfficeCalendarParticipantConfiguration : IEntityTypeConfiguration<EOfficeCalendarParticipant>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarParticipant> builder)
    {
        builder.ToTable("EOffice_CalendarParticipants");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Response).HasMaxLength(20).IsRequired();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.EventId, x.UserId }).IsUnique();
    }
}

public class EOfficeCalendarGuestConfiguration : IEntityTypeConfiguration<EOfficeCalendarGuest>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarGuest> builder)
    {
        builder.ToTable("EOffice_CalendarGuests");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.FullName).HasMaxLength(150).IsRequired();
        builder.Property(x => x.Organization).HasMaxLength(200);
        builder.Property(x => x.JobTitle).HasMaxLength(150);
        builder.Ignore(x => x.DomainEvents);
    }
}

public class EOfficeCalendarRoomSlotConfiguration : IEntityTypeConfiguration<EOfficeCalendarRoomSlot>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarRoomSlot> builder)
    {
        builder.ToTable("EOffice_CalendarRoomSlots");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.RoomId, x.SlotStartUtc }).IsUnique();
    }
}

// Lịch tuần và ủy quyền (EO-11b) — bảng tạo ở migration 20261210_0200.

public class EOfficeCalendarDelegationConfiguration : IEntityTypeConfiguration<EOfficeCalendarDelegation>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarDelegation> builder)
    {
        builder.ToTable("EOffice_CalendarDelegations");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.Ignore(x => x.IsActive);
        builder.HasIndex(x => new { x.PrincipalUserId, x.DelegateUserId }).IsUnique().HasFilter("[RevokedAtUtc] IS NULL");
    }
}

public class EOfficeCalendarEventLogConfiguration : IEntityTypeConfiguration<EOfficeCalendarEventLog>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarEventLog> builder)
    {
        builder.ToTable("EOffice_CalendarEventLogs");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Action).HasMaxLength(20).IsRequired();
        // Khai báo khoá ngoại có trong DB để EF chèn sự kiện trước nhật ký khi lưu nhiều sự kiện cùng lượt (chuỗi lặp lại).
        builder.HasOne<EOfficeCalendarEvent>().WithMany().HasForeignKey(x => x.EventId).OnDelete(DeleteBehavior.Restrict);
        builder.Ignore(x => x.DomainEvents);
    }
}

public class EOfficeCalendarWeeklyMemberConfiguration : IEntityTypeConfiguration<EOfficeCalendarWeeklyMember>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarWeeklyMember> builder)
    {
        builder.ToTable("EOffice_CalendarWeeklyMembers");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.DisplayTitle).HasMaxLength(100);
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.LegalEntityId, x.UserId }).IsUnique();
    }
}

public class EOfficeCalendarWeeklyScheduleConfiguration : IEntityTypeConfiguration<EOfficeCalendarWeeklySchedule>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarWeeklySchedule> builder)
    {
        builder.ToTable("EOffice_CalendarWeeklySchedules");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.WeekStartDate).HasColumnType("date");
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Note).HasMaxLength(EOfficeCalendarWeeklySchedule.NoteMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.Ignore(x => x.IsPublished);
        builder.HasIndex(x => new { x.LegalEntityId, x.WeekStartDate }).IsUnique();
        builder.HasMany(x => x.Items).WithOne().HasForeignKey(i => i.ScheduleId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Items).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}

public class EOfficeCalendarWeeklyItemConfiguration : IEntityTypeConfiguration<EOfficeCalendarWeeklyItem>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarWeeklyItem> builder)
    {
        builder.ToTable("EOffice_CalendarWeeklyItems");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.MemberName).HasMaxLength(200).IsRequired();
        builder.Property(x => x.MemberTitle).HasMaxLength(100);
        builder.Property(x => x.ItemDate).HasColumnType("date");
        builder.Property(x => x.Session).HasMaxLength(10).IsRequired();
        builder.Property(x => x.Title).HasMaxLength(200).IsRequired();
        builder.Property(x => x.LocationText).HasMaxLength(300);
        builder.Property(x => x.HostName).HasMaxLength(200);
        builder.Property(x => x.EventTypeName).HasMaxLength(100);
        builder.Property(x => x.EventTypeColor).HasMaxLength(20).IsRequired();
        builder.Ignore(x => x.DomainEvents);
    }
}

public class EOfficeCalendarReminderConfiguration : IEntityTypeConfiguration<EOfficeCalendarReminder>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarReminder> builder)
    {
        builder.ToTable("EOffice_CalendarReminders");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.EventId, x.StartUtc }).IsUnique().HasDatabaseName("UX_EOffice_CalendarReminders_EventStart");
        builder.HasOne<EOfficeCalendarEvent>().WithMany().HasForeignKey(x => x.EventId).OnDelete(DeleteBehavior.Cascade);
        builder.Ignore(x => x.DomainEvents);
    }
}

public class EOfficeCalendarAttendanceConfiguration : IEntityTypeConfiguration<EOfficeCalendarAttendance>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarAttendance> builder)
    {
        builder.ToTable("EOffice_CalendarAttendances");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.EventId, x.UserId }).IsUnique().HasDatabaseName("UX_EOffice_CalendarAttendances_EventUser");
        builder.HasOne<EOfficeCalendarEvent>().WithMany().HasForeignKey(x => x.EventId).OnDelete(DeleteBehavior.Cascade);
        builder.Ignore(x => x.DomainEvents);
    }
}

public class EOfficeCalendarSeriesConfiguration : IEntityTypeConfiguration<EOfficeCalendarSeries>
{
    public void Configure(EntityTypeBuilder<EOfficeCalendarSeries> builder)
    {
        builder.ToTable("EOffice_CalendarSeries");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Frequency).HasMaxLength(20).IsRequired();
        builder.Property(x => x.WeekDays).HasMaxLength(20);
        builder.Property(x => x.UntilDate).HasColumnType("date");
        builder.Property(x => x.RuleText).HasMaxLength(EOfficeCalendarSeries.RuleTextMaxLength).IsRequired();
        builder.Ignore(x => x.DomainEvents);
    }
}
