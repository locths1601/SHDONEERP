using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>Cấu hình chung cho các bảng danh mục thiết lập nhân sự (migration 20261116_0044).</summary>
internal static class HrmSetupCatalogMapping
{
    public static void MapCommon<T>(EntityTypeBuilder<T> builder, string table, bool scoped) where T : HrmSetupCatalogItem
    {
        builder.ToTable(table);
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.SortOrder).HasDefaultValue(100);
        builder.Property(x => x.IsActive).HasDefaultValue(true);
        builder.Property(x => x.IsSystem).HasDefaultValue(false);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);

        if (scoped)
        {
            builder.HasOne<LegalEntity>()
                .WithMany()
                .HasForeignKey(x => x.LegalEntityId)
                .OnDelete(DeleteBehavior.Restrict);

            builder.HasIndex(x => x.Code).IsUnique().HasFilter("[LegalEntityId] IS NULL");
            builder.HasIndex(x => new { x.LegalEntityId, x.Code }).IsUnique().HasFilter("[LegalEntityId] IS NOT NULL");
        }
        else
        {
            builder.HasIndex(x => x.Code).IsUnique();
        }
    }
}

public class EmploymentTypeConfiguration : IEntityTypeConfiguration<EmploymentType>
{
    public void Configure(EntityTypeBuilder<EmploymentType> builder)
    {
        HrmSetupCatalogMapping.MapCommon(builder, "Hrm_EmploymentTypes", scoped: true);
    }
}

public class ContractTypeConfiguration : IEntityTypeConfiguration<ContractType>
{
    public void Configure(EntityTypeBuilder<ContractType> builder)
    {
        HrmSetupCatalogMapping.MapCommon(builder, "Hrm_ContractTypes", scoped: true);
        builder.Property(x => x.LegalCategory).HasMaxLength(30).IsRequired();
        builder.Property(x => x.NumberingPattern).HasMaxLength(100);
    }
}

public class ContractAmendmentTypeConfiguration : IEntityTypeConfiguration<ContractAmendmentType>
{
    public void Configure(EntityTypeBuilder<ContractAmendmentType> builder)
    {
        HrmSetupCatalogMapping.MapCommon(builder, "Hrm_ContractAmendmentTypes", scoped: true);
    }
}

/// <summary>Khoản lương / phụ cấp (HRM-EMP-001 E3, migration 0050).</summary>
public class PayComponentTypeConfiguration : IEntityTypeConfiguration<PayComponentType>
{
    public void Configure(EntityTypeBuilder<PayComponentType> builder)
    {
        HrmSetupCatalogMapping.MapCommon(builder, "Hrm_PayComponentTypes", scoped: true);
        builder.Property(x => x.Category).HasMaxLength(20).IsRequired();
        builder.Property(x => x.CalculationMethod).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Frequency).HasMaxLength(20).IsRequired();
        builder.Property(x => x.DefaultAmount).HasPrecision(18, 2);
        builder.Property(x => x.DefaultPercent).HasPrecision(9, 4);
        builder.Property(x => x.TaxExemptAmount).HasPrecision(18, 2);
        builder.HasOne<PositionType>().WithMany().HasForeignKey(x => x.MinPositionTypeId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class TerminationReasonGroupConfiguration : IEntityTypeConfiguration<TerminationReasonGroup>
{
    public void Configure(EntityTypeBuilder<TerminationReasonGroup> builder)
    {
        HrmSetupCatalogMapping.MapCommon(builder, "Hrm_TerminationReasonGroups", scoped: true);
        builder.Property(x => x.Nature).HasMaxLength(20).IsRequired();
    }
}

public class TerminationReasonConfiguration : IEntityTypeConfiguration<TerminationReason>
{
    public void Configure(EntityTypeBuilder<TerminationReason> builder)
    {
        HrmSetupCatalogMapping.MapCommon(builder, "Hrm_TerminationReasons", scoped: true);
        builder.Property(x => x.LegalBasisNote).HasMaxLength(500);
        builder.HasOne<TerminationReasonGroup>()
            .WithMany()
            .HasForeignKey(x => x.GroupId)
            .OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.GroupId);
    }
}

public class GenerationConfiguration : IEntityTypeConfiguration<Generation>
{
    public void Configure(EntityTypeBuilder<Generation> builder)
    {
        HrmSetupCatalogMapping.MapCommon(builder, "Hrm_Generations", scoped: false);
        builder.Ignore(x => x.Range);
    }
}

public class AgeBandConfiguration : IEntityTypeConfiguration<AgeBand>
{
    public void Configure(EntityTypeBuilder<AgeBand> builder)
    {
        HrmSetupCatalogMapping.MapCommon(builder, "Hrm_AgeBands", scoped: false);
        builder.Ignore(x => x.Range);
    }
}

public class EmployeeStatusConfiguration : IEntityTypeConfiguration<EmployeeStatus>
{
    public void Configure(EntityTypeBuilder<EmployeeStatus> builder)
    {
        HrmSetupCatalogMapping.MapCommon(builder, "Hrm_EmployeeStatuses", scoped: false);
        builder.Ignore(x => x.LegalEntityId);
        builder.Property(x => x.BadgeTone).HasMaxLength(20).IsRequired();
    }
}
