using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>E5 — Nghỉ việc (migration 20261126_0063).</summary>
public class OffboardingCaseConfiguration : IEntityTypeConfiguration<OffboardingCase>
{
    public void Configure(EntityTypeBuilder<OffboardingCase> builder)
    {
        builder.ToTable("Hrm_OffboardingCases");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.CaseNumber).HasMaxLength(60).IsRequired();
        builder.HasIndex(x => new { x.LegalEntityId, x.CaseNumber }).IsUnique();
        builder.Property(x => x.Channel).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.SubmittedDate).HasColumnType("date");
        builder.Property(x => x.RequestedLastDay).HasColumnType("date");
        builder.Property(x => x.ApprovedLastDay).HasColumnType("date");
        builder.Property(x => x.ReasonNote).HasMaxLength(1000);
        builder.Property(x => x.ExitInterviewWaiverReason).HasMaxLength(500);
        builder.Property(x => x.AccountLockMode).HasMaxLength(20);
        builder.Property(x => x.LetterFileName).HasMaxLength(260);
        builder.Property(x => x.DecisionComment).HasMaxLength(1000);
        builder.Property(x => x.CancelReason).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.Ignore(x => x.LastDay);
        builder.Ignore(x => x.IsOpen);
        builder.HasIndex(x => new { x.EmploymentId, x.Status });

        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Employment>().WithMany().HasForeignKey(x => x.EmploymentId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<TerminationReason>().WithMany().HasForeignKey(x => x.TerminationReasonId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class ApprovalChainConfiguration : IEntityTypeConfiguration<ApprovalChain>
{
    public void Configure(EntityTypeBuilder<ApprovalChain> builder)
    {
        builder.ToTable("Hrm_ApprovalChains");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.ProcessCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(x => x.Steps).WithOne().HasForeignKey(s => s.ChainId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Steps).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}

public class ApprovalChainStepConfiguration : IEntityTypeConfiguration<ApprovalChainStep>
{
    public void Configure(EntityTypeBuilder<ApprovalChainStep> builder)
    {
        builder.ToTable("Hrm_ApprovalChainSteps");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.ApproverType).HasMaxLength(30).IsRequired();
        builder.Property(x => x.WhenMissing).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
    }
}

public class ApprovalTaskConfiguration : IEntityTypeConfiguration<ApprovalTask>
{
    public void Configure(EntityTypeBuilder<ApprovalTask> builder)
    {
        builder.ToTable("Hrm_ApprovalTasks");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.ProcessCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.StepName).HasMaxLength(200).IsRequired();
        builder.Property(x => x.ApproverType).HasMaxLength(30).IsRequired();
        builder.Property(x => x.ApproverPermission).HasMaxLength(100);
        builder.Property(x => x.ApproverDisplay).HasMaxLength(300);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Comment).HasMaxLength(1000);
        builder.Property(x => x.Note).HasMaxLength(500);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.ProcessCode, x.EntityId, x.StepNo });
        builder.HasIndex(x => new { x.Status, x.ApproverUserId });
    }
}

public class EmailMessageConfiguration : IEntityTypeConfiguration<EmailMessage>
{
    public void Configure(EntityTypeBuilder<EmailMessage> builder)
    {
        builder.ToTable("Sys_EmailMessages");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.ToAddress).HasMaxLength(320).IsRequired();
        builder.Property(x => x.ToName).HasMaxLength(200);
        builder.Property(x => x.Subject).HasMaxLength(400).IsRequired();
        builder.Property(x => x.BodyHtml).IsRequired();
        builder.Property(x => x.Category).HasMaxLength(60).IsRequired();
        builder.Property(x => x.RelatedEntityType).HasMaxLength(60);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.LastError).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.Status, x.NextAttemptAtUtc });
    }
}

// ===================================================================================== E5.3 Exit interview (migration 20261127_0065)

public class ExitInterviewMetricConfiguration : IEntityTypeConfiguration<ExitInterviewMetric>
{
    public void Configure(EntityTypeBuilder<ExitInterviewMetric> builder)
    {
        builder.ToTable("Hrm_ExitInterviewMetrics");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).HasMaxLength(40).IsRequired();
        builder.HasIndex(x => x.Code).IsUnique();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.ValueKind).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
    }
}

public class ExitInterviewTemplateConfiguration : IEntityTypeConfiguration<ExitInterviewTemplate>
{
    public void Configure(EntityTypeBuilder<ExitInterviewTemplate> builder)
    {
        builder.ToTable("Hrm_ExitInterviewTemplates");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).HasMaxLength(30).IsRequired();
        builder.HasIndex(x => x.Code).IsUnique();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.FormCode).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<TerminationReasonGroup>().WithMany().HasForeignKey(x => x.ReasonGroupId).OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(x => x.Fields).WithOne().HasForeignKey(f => f.TemplateId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Fields).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}

public class ExitInterviewTemplateFieldConfiguration : IEntityTypeConfiguration<ExitInterviewTemplateField>
{
    public void Configure(EntityTypeBuilder<ExitInterviewTemplateField> builder)
    {
        builder.ToTable("Hrm_ExitInterviewTemplateFields");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.FieldCode).HasMaxLength(100).IsRequired();
        builder.Property(x => x.MetricCode).HasMaxLength(40).IsRequired();
        builder.HasIndex(x => new { x.TemplateId, x.FieldCode }).IsUnique();
    }
}

public class ExitInterviewConfiguration : IEntityTypeConfiguration<ExitInterview>
{
    public void Configure(EntityTypeBuilder<ExitInterview> builder)
    {
        builder.ToTable("Hrm_ExitInterviews");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.HasIndex(x => x.OffboardingCaseId).IsUnique();
        builder.Property(x => x.TemplateName).HasMaxLength(200);
        builder.Property(x => x.FormCode).HasMaxLength(100);
        builder.Property(x => x.QuestionsJson).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.DueDate).HasColumnType("date");
        builder.Property(x => x.DeclineReason).HasMaxLength(1000);
        builder.Property(x => x.HrNote).HasMaxLength(2000);
        builder.Property(x => x.WaiveReason).HasMaxLength(500);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.Ignore(x => x.IsFinal);
        builder.HasIndex(x => new { x.LegalEntityId, x.Status });
        builder.HasOne<OffboardingCase>().WithMany().HasForeignKey(x => x.OffboardingCaseId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<ExitInterviewTemplate>().WithMany().HasForeignKey(x => x.TemplateId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class ExitInterviewMetricValueConfiguration : IEntityTypeConfiguration<ExitInterviewMetricValue>
{
    public void Configure(EntityTypeBuilder<ExitInterviewMetricValue> builder)
    {
        builder.ToTable("Hrm_ExitInterviewMetricValues");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.MetricCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.FieldCode).HasMaxLength(100).IsRequired();
        builder.Property(x => x.NumericValue).HasColumnType("decimal(9,2)");
        builder.Property(x => x.OptionCode).HasMaxLength(100);
        builder.Property(x => x.OptionLabel).HasMaxLength(300);
        builder.Property(x => x.TextValue).HasMaxLength(2000);
        builder.HasIndex(x => new { x.ExitInterviewId, x.MetricCode }).IsUnique();
        builder.HasOne<ExitInterview>().WithMany().HasForeignKey(x => x.ExitInterviewId).OnDelete(DeleteBehavior.Cascade);
    }
}
