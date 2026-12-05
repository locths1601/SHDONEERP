using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>S4 + E2 — loại quyết định và quyết định nhân sự (migration 20261116_0048).</summary>
public class DecisionTypeConfiguration : IEntityTypeConfiguration<DecisionType>
{
    public void Configure(EntityTypeBuilder<DecisionType> builder)
    {
        HrmSetupCatalogMapping.MapCommon(builder, "Hrm_DecisionTypes", scoped: true);
        builder.Property(x => x.Category).HasMaxLength(30).IsRequired();
        builder.Property(x => x.SystemAction).HasMaxLength(40).IsRequired();
        builder.Property(x => x.LegalDocumentMode).HasMaxLength(20).IsRequired();
        builder.Property(x => x.DecisionNumberMode).HasMaxLength(20).IsRequired();
        builder.Property(x => x.NumberingPattern).HasMaxLength(100);
        builder.Property(x => x.ApprovalMode).HasMaxLength(30).IsRequired();
        builder.Property(x => x.Icon).HasMaxLength(30);
        builder.Ignore(x => x.Config);
    }
}

public class DecisionTypeOverrideConfiguration : IEntityTypeConfiguration<DecisionTypeOverride>
{
    public void Configure(EntityTypeBuilder<DecisionTypeOverride> builder)
    {
        builder.ToTable("Hrm_DecisionTypeOverrides");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.LegalDocumentMode).HasMaxLength(20);
        builder.Property(x => x.DecisionNumberMode).HasMaxLength(20);
        builder.Property(x => x.ApprovalMode).HasMaxLength(30);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.Ignore(x => x.IsEmpty);
        builder.HasOne<DecisionType>().WithMany().HasForeignKey(x => x.DecisionTypeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.DecisionTypeId, x.LegalEntityId }).IsUnique();
    }
}

public class HrmLegalEntitySettingConfiguration : IEntityTypeConfiguration<HrmLegalEntitySetting>
{
    public void Configure(EntityTypeBuilder<HrmLegalEntitySetting> builder)
    {
        builder.ToTable("Hrm_LegalEntitySettings");
        builder.HasKey(x => x.LegalEntityId);
        builder.Property(x => x.LegalEntityId).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class DecisionNumberSequenceConfiguration : IEntityTypeConfiguration<DecisionNumberSequence>
{
    public void Configure(EntityTypeBuilder<DecisionNumberSequence> builder)
    {
        builder.ToTable("Hrm_DecisionNumberSequences");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.LegalEntityId, x.Year }).IsUnique();
    }
}

public class DocumentNumberSequenceConfiguration : IEntityTypeConfiguration<DocumentNumberSequence>
{
    public void Configure(EntityTypeBuilder<DocumentNumberSequence> builder)
    {
        builder.ToTable("Hrm_DocumentNumberSequences");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Series).HasMaxLength(200).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.LegalEntityId, x.Series, x.Year }).IsUnique();
    }
}

public class HrActionConfiguration : IEntityTypeConfiguration<HrAction>
{
    public void Configure(EntityTypeBuilder<HrAction> builder)
    {
        builder.ToTable("Hrm_HrActions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.SystemAction).HasMaxLength(40).IsRequired();
        builder.Property(x => x.EffectiveDate).HasColumnType("date");
        builder.Property(x => x.DecisionNumber).HasMaxLength(50);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.PayloadJson).IsRequired();
        builder.Property(x => x.Summary).HasMaxLength(1000).IsRequired();
        builder.Property(x => x.Notes).HasMaxLength(1000);
        builder.Property(x => x.DecisionComment).HasMaxLength(1000);
        builder.Property(x => x.CancelReason).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.Ignore(x => x.IsPending);
        builder.Ignore(x => x.IsApplied);

        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Employee>().WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Employment>().WithMany().HasForeignKey(x => x.EmploymentId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<DecisionType>().WithMany().HasForeignKey(x => x.DecisionTypeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<HrAction>().WithMany().HasForeignKey(x => x.CorrectsActionId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<HrActionBatch>().WithMany().HasForeignKey(x => x.BatchId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class HrActionBatchConfiguration : IEntityTypeConfiguration<HrActionBatch>
{
    public void Configure(EntityTypeBuilder<HrActionBatch> builder)
    {
        builder.ToTable("Hrm_HrActionBatches");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.BatchCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Title).HasMaxLength(300).IsRequired();
        builder.Property(x => x.SystemAction).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Mode).HasMaxLength(30).IsRequired();
        builder.Property(x => x.NumberingMode).HasMaxLength(20).IsRequired();
        builder.Property(x => x.CollectiveDecisionNumber).HasMaxLength(50);
        builder.Property(x => x.EffectiveDate).HasColumnType("date");
        builder.Property(x => x.Notes).HasMaxLength(1000);
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired();
        builder.Property(x => x.EstimatedPayrollDelta).HasColumnType("decimal(18, 2)");
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);

        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<DecisionType>().WithMany().HasForeignKey(x => x.DecisionTypeId).OnDelete(DeleteBehavior.Restrict);
    }
}
