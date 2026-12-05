using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.WorkTasks;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>
/// EF Core mapping module công việc (migration 20261115_0042). Schema do SQL migration quản lý — KHÔNG dùng EF Migrations.
/// </summary>
public class WorkTaskConfiguration : IEntityTypeConfiguration<WorkTask>
{
    public void Configure(EntityTypeBuilder<WorkTask> builder)
    {
        builder.ToTable("Task_Tasks");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();

        builder.Property(x => x.Code).HasMaxLength(30).IsRequired();
        builder.Property(x => x.Title).HasMaxLength(300).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(4000);
        builder.Property(x => x.Priority).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired();
        builder.Property(x => x.Session).HasMaxLength(20).IsRequired();
        builder.Property(x => x.PlannedDate).HasColumnType("date").IsRequired();
        builder.Property(x => x.DueDate).HasColumnType("date");
        builder.Property(x => x.EstimatedHours).HasPrecision(6, 2);
        builder.Property(x => x.Source).HasMaxLength(20).IsRequired();
        builder.Property(x => x.OccurrenceDate).HasColumnType("date");
        builder.Property(x => x.CompletedDate).HasColumnType("date");
        builder.Property(x => x.ResultSummary).HasMaxLength(4000);
        builder.Property(x => x.BlockedReason).HasMaxLength(2000);
        builder.Property(x => x.LastReviewNote).HasMaxLength(2000);
        builder.Property(x => x.RowVersion).IsRowVersion();

        builder.HasIndex(x => x.Code).IsUnique();

        builder.HasMany(x => x.Relations).WithOne().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Relations).UsePropertyAccessMode(PropertyAccessMode.Field);
        builder.HasMany(x => x.WorkLogs).WithOne().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.WorkLogs).UsePropertyAccessMode(PropertyAccessMode.Field);
        builder.HasMany(x => x.Histories).WithOne().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Histories).UsePropertyAccessMode(PropertyAccessMode.Field);

        builder.Ignore(x => x.IsClosed);
        builder.Ignore(x => x.IsInApprovalFlow);
        builder.Ignore(x => x.EffectiveEstimatedHours);
        builder.Ignore(x => x.DomainEvents);
    }
}

public class WorkTaskRelationConfiguration : IEntityTypeConfiguration<WorkTaskRelation>
{
    public void Configure(EntityTypeBuilder<WorkTaskRelation> builder)
    {
        builder.ToTable("Task_TaskRelations");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Role).HasMaxLength(30).IsRequired();
        builder.Property(x => x.EntityType).HasMaxLength(50).IsRequired();
        builder.Property(x => x.DisplayName).HasMaxLength(300).IsRequired();
        builder.Property(x => x.ReferenceCode).HasMaxLength(100);
        builder.Property(x => x.Note).HasMaxLength(500);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
    }
}

public class WorkTaskWorkLogConfiguration : IEntityTypeConfiguration<WorkTaskWorkLog>
{
    public void Configure(EntityTypeBuilder<WorkTaskWorkLog> builder)
    {
        builder.ToTable("Task_TaskWorkLogs");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.LogDate).HasColumnType("date").IsRequired();
        builder.Property(x => x.Hours).HasPrecision(5, 2);
        builder.Property(x => x.Content).HasMaxLength(4000).IsRequired();
        builder.Property(x => x.Difficulty).HasMaxLength(2000);
        builder.Property(x => x.NextPlan).HasMaxLength(2000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
    }
}

public class WorkTaskHistoryConfiguration : IEntityTypeConfiguration<WorkTaskHistory>
{
    public void Configure(EntityTypeBuilder<WorkTaskHistory> builder)
    {
        builder.ToTable("Task_TaskHistories");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Action).HasMaxLength(30).IsRequired();
        builder.Property(x => x.FromStatus).HasMaxLength(30);
        builder.Property(x => x.ToStatus).HasMaxLength(30);
        builder.Property(x => x.Note).HasMaxLength(2000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
    }
}

public class WorkTaskRecurrenceConfiguration : IEntityTypeConfiguration<WorkTaskRecurrence>
{
    public void Configure(EntityTypeBuilder<WorkTaskRecurrence> builder)
    {
        builder.ToTable("Task_Recurrences");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Title).HasMaxLength(300).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(4000);
        builder.Property(x => x.Priority).HasMaxLength(20).IsRequired();
        builder.Property(x => x.EstimatedHours).HasPrecision(6, 2);
        builder.Property(x => x.Frequency).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Sessions).HasMaxLength(50).IsRequired();
        builder.Property(x => x.DaysOfWeek).HasMaxLength(30);
        builder.Property(x => x.DaysOfMonth).HasMaxLength(150);
        builder.Property(x => x.StartDate).HasColumnType("date").IsRequired();
        builder.Property(x => x.EndDate).HasColumnType("date");
        builder.Property(x => x.LastGeneratedDate).HasColumnType("date");
        builder.Property(x => x.RowVersion).IsRowVersion();

        builder.HasMany(x => x.Relations).WithOne().HasForeignKey(x => x.RecurrenceId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Relations).UsePropertyAccessMode(PropertyAccessMode.Field);

        builder.Ignore(x => x.SessionList);
        builder.Ignore(x => x.DomainEvents);
    }
}

public class WorkTaskRecurrenceRelationConfiguration : IEntityTypeConfiguration<WorkTaskRecurrenceRelation>
{
    public void Configure(EntityTypeBuilder<WorkTaskRecurrenceRelation> builder)
    {
        builder.ToTable("Task_RecurrenceRelations");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Role).HasMaxLength(30).IsRequired();
        builder.Property(x => x.EntityType).HasMaxLength(50).IsRequired();
        builder.Property(x => x.DisplayName).HasMaxLength(300).IsRequired();
        builder.Property(x => x.ReferenceCode).HasMaxLength(100);
        builder.Property(x => x.Note).HasMaxLength(500);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
    }
}

public class WorkTaskReviewRuleConfiguration : IEntityTypeConfiguration<WorkTaskReviewRule>
{
    public void Configure(EntityTypeBuilder<WorkTaskReviewRule> builder)
    {
        builder.ToTable("Task_ReviewRules");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.TargetType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ReviewMode).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ApprovalMode).HasMaxLength(20).IsRequired();
        builder.Property(x => x.MinPriority).HasMaxLength(20);
        builder.Property(x => x.Note).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
    }
}

public class WorkTaskRelationEntityTypeConfiguration : IEntityTypeConfiguration<WorkTaskRelationEntityType>
{
    public void Configure(EntityTypeBuilder<WorkTaskRelationEntityType> builder)
    {
        builder.ToTable("Task_RelationEntityTypes");
        builder.HasKey(x => x.Code);
        builder.Property(x => x.Code).HasMaxLength(50);
        builder.Property(x => x.Name).HasMaxLength(150).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.Icon).HasMaxLength(50);
    }
}
