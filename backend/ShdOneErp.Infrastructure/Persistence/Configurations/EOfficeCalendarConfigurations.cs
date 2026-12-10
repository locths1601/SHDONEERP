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
