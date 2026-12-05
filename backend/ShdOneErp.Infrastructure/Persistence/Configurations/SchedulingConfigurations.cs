using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

// Nền tảng lịch / hẹn giờ / outbox (CRM Phase B — B0). Bảng tạo ở migration 0090.

public class BusinessCalendarConfiguration : IEntityTypeConfiguration<BusinessCalendar>
{
    public void Configure(EntityTypeBuilder<BusinessCalendar> builder)
    {
        builder.ToTable("Sys_BusinessCalendars");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.TimeZoneId).HasMaxLength(64).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.Code).IsUnique();
        builder.HasMany(x => x.Hours).WithOne().HasForeignKey(x => x.CalendarId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(x => x.Holidays).WithOne().HasForeignKey(x => x.CalendarId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class BusinessCalendarHourConfiguration : IEntityTypeConfiguration<BusinessCalendarHour>
{
    public void Configure(EntityTypeBuilder<BusinessCalendarHour> builder)
    {
        builder.ToTable("Sys_BusinessCalendarHours");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.StartTime).HasColumnType("time(0)");
        builder.Property(x => x.EndTime).HasColumnType("time(0)");
    }
}

public class BusinessCalendarHolidayConfiguration : IEntityTypeConfiguration<BusinessCalendarHoliday>
{
    public void Configure(EntityTypeBuilder<BusinessCalendarHoliday> builder)
    {
        builder.ToTable("Sys_BusinessCalendarHolidays");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Date).HasColumnType("date");
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.HasIndex(x => new { x.CalendarId, x.Date }).IsUnique();
    }
}

public class BusinessCalendarAssignmentConfiguration : IEntityTypeConfiguration<BusinessCalendarAssignment>
{
    public void Configure(EntityTypeBuilder<BusinessCalendarAssignment> builder)
    {
        builder.ToTable("Sys_BusinessCalendarAssignments");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.ScopeType).HasMaxLength(20).IsRequired();
        builder.HasIndex(x => new { x.ScopeType, x.ScopeId }).IsUnique();
        builder.HasOne<BusinessCalendar>().WithMany().HasForeignKey(x => x.CalendarId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class SysTimerConfiguration : IEntityTypeConfiguration<SysTimer>
{
    public void Configure(EntityTypeBuilder<SysTimer> builder)
    {
        builder.ToTable("Sys_Timers");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.TimerType).HasMaxLength(60).IsRequired();
        builder.Property(x => x.EntityType).HasMaxLength(60).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.CorrelationKey).HasMaxLength(100).IsRequired();
        builder.Property(x => x.LastError).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.Status, x.DueAtUtc });
        builder.HasIndex(x => x.EntityId);
    }
}

public class OutboxConsumerLogConfiguration : IEntityTypeConfiguration<OutboxConsumerLog>
{
    public void Configure(EntityTypeBuilder<OutboxConsumerLog> builder)
    {
        builder.ToTable("System_OutboxConsumerLog");
        builder.HasKey(x => new { x.MessageId, x.ConsumerName });
        builder.Property(x => x.ConsumerName).HasMaxLength(200).IsRequired();
    }
}

// FND-NTF (B1, migration 0091)

public class NtfEventDefinitionConfiguration : IEntityTypeConfiguration<NtfEventDefinition>
{
    public void Configure(EntityTypeBuilder<NtfEventDefinition> builder)
    {
        builder.ToTable("Ntf_EventDefinitions");
        builder.HasKey(x => x.Id);
        builder.Ignore(x => x.Channels);
        builder.Property(x => x.Code).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Module).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Severity).HasMaxLength(10).IsRequired();
        builder.Property(x => x.DefaultChannels).HasMaxLength(60).IsRequired();
        builder.Property(x => x.TitleTemplate).HasMaxLength(300).IsRequired();
        builder.Property(x => x.BodyTemplate).HasMaxLength(2000).IsRequired();
        builder.Property(x => x.DeepLinkTemplate).HasMaxLength(500);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.Code).IsUnique();
    }
}

public class NtfNotificationConfiguration : IEntityTypeConfiguration<NtfNotification>
{
    public void Configure(EntityTypeBuilder<NtfNotification> builder)
    {
        builder.ToTable("Ntf_Notifications");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.EventCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Module).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Title).HasMaxLength(300).IsRequired();
        builder.Property(x => x.Body).HasMaxLength(2000).IsRequired();
        builder.Property(x => x.DeepLink).HasMaxLength(500);
        builder.Property(x => x.EntityType).HasMaxLength(60);
        builder.Property(x => x.Severity).HasMaxLength(10).IsRequired();
        builder.Property(x => x.CorrelationKey).HasMaxLength(200).IsRequired();
        builder.HasIndex(x => new { x.RecipientUserId, x.IsRead, x.CreatedAtUtc });
        builder.HasIndex(x => new { x.EventCode, x.RecipientUserId, x.CorrelationKey }).IsUnique();
    }
}

public class NtfDeliveryConfiguration : IEntityTypeConfiguration<NtfDelivery>
{
    public void Configure(EntityTypeBuilder<NtfDelivery> builder)
    {
        builder.ToTable("Ntf_Deliveries");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Channel).HasMaxLength(10).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(10).IsRequired();
        builder.Property(x => x.SkipReason).HasMaxLength(40);
        builder.HasIndex(x => x.NotificationId);
        builder.HasOne<NtfNotification>().WithMany().HasForeignKey(x => x.NotificationId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class NtfUserPreferenceConfiguration : IEntityTypeConfiguration<NtfUserPreference>
{
    public void Configure(EntityTypeBuilder<NtfUserPreference> builder)
    {
        builder.ToTable("Ntf_UserPreferences");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.EventCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Channel).HasMaxLength(10).IsRequired();
        builder.HasIndex(x => new { x.UserId, x.EventCode, x.Channel }).IsUnique();
    }
}

public class NtfRunConfiguration : IEntityTypeConfiguration<NtfRun>
{
    public void Configure(EntityTypeBuilder<NtfRun> builder)
    {
        builder.ToTable("Ntf_Runs");
        builder.HasKey(x => new { x.RunKey, x.RunDate });
        builder.Property(x => x.RunKey).HasMaxLength(100);
        builder.Property(x => x.RunDate).HasColumnType("date");
    }
}

public class NtfUserSettingConfiguration : IEntityTypeConfiguration<NtfUserSetting>
{
    public void Configure(EntityTypeBuilder<NtfUserSetting> builder)
    {
        builder.ToTable("Ntf_UserSettings");
        builder.HasKey(x => x.UserId);
        builder.Property(x => x.QuietHoursStart).HasColumnType("time(0)");
        builder.Property(x => x.QuietHoursEnd).HasColumnType("time(0)");
        builder.Property(x => x.DigestTime).HasColumnType("time(0)");
        builder.Property(x => x.TimeZoneId).HasMaxLength(64);
    }
}
