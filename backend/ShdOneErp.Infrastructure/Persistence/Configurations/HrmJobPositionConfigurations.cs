using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Hrm.Setup;
using ShdOneErp.Domain.Entities.Organization;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>Chức danh, chức vụ, thang cấp bậc (S3 — migration 20261116_0047).</summary>
public class JobFamilyConfiguration : IEntityTypeConfiguration<JobFamily>
{
    public void Configure(EntityTypeBuilder<JobFamily> builder)
        => HrmSetupCatalogMapping.MapCommon(builder, "Hrm_JobFamilies", scoped: true);
}

public class JobConfiguration : IEntityTypeConfiguration<Job>
{
    public void Configure(EntityTypeBuilder<Job> builder)
    {
        HrmSetupCatalogMapping.MapCommon(builder, "Hrm_Jobs", scoped: true);
        builder.Property(x => x.DefaultEmployeeRoleType).HasMaxLength(30);
        builder.HasOne<JobFamily>().WithMany().HasForeignKey(x => x.JobFamilyId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class PositionTypeConfiguration : IEntityTypeConfiguration<PositionType>
{
    public void Configure(EntityTypeBuilder<PositionType> builder)
    {
        HrmSetupCatalogMapping.MapCommon(builder, "Hrm_PositionTypes", scoped: false);
        builder.Ignore(x => x.LegalEntityId);
    }
}

public class PositionTemplateConfiguration : IEntityTypeConfiguration<PositionTemplate>
{
    public void Configure(EntityTypeBuilder<PositionTemplate> builder)
    {
        builder.ToTable("Hrm_PositionTemplates");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.OrgUnitType).HasMaxLength(30).IsRequired();
        builder.Property(x => x.PositionCode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.DefaultName).HasMaxLength(200).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasOne<PositionType>().WithMany().HasForeignKey(x => x.PositionTypeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.OrgUnitType, x.PositionCode }).IsUnique();
    }
}

public class OrgUnitPositionConfiguration : IEntityTypeConfiguration<OrgUnitPosition>
{
    public void Configure(EntityTypeBuilder<OrgUnitPosition> builder)
    {
        builder.ToTable("Hrm_OrgUnitPositions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.LegalEntityId).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);

        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<OrgUnit>().WithMany().HasForeignKey(x => x.OrgUnitId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PositionType>().WithMany().HasForeignKey(x => x.PositionTypeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<OrgUnitPosition>().WithMany().HasForeignKey(x => x.ReportsToOrgUnitPositionId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Job>().WithMany().HasForeignKey(x => x.DefaultJobId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Grade>().WithMany().HasForeignKey(x => x.MinGradeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<Grade>().WithMany().HasForeignKey(x => x.MaxGradeId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.OrgUnitId, x.Code }).IsUnique();
    }
}

public class GradeScaleConfiguration : IEntityTypeConfiguration<GradeScale>
{
    public void Configure(EntityTypeBuilder<GradeScale> builder)
    {
        builder.ToTable("Hrm_GradeScales");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.ScopeType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasOne<LegalEntity>().WithMany().HasForeignKey(x => x.LegalEntityId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<OrgUnit>().WithMany().HasForeignKey(x => x.OrgUnitId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => x.Code).IsUnique();
    }
}

public class GradeConfiguration : IEntityTypeConfiguration<Grade>
{
    public void Configure(EntityTypeBuilder<Grade> builder)
    {
        builder.ToTable("Hrm_Grades");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.SalaryMin).HasPrecision(18, 2);
        builder.Property(x => x.SalaryMid).HasPrecision(18, 2);
        builder.Property(x => x.SalaryMax).HasPrecision(18, 2);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasOne<GradeScale>().WithMany().HasForeignKey(x => x.GradeScaleId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.GradeScaleId, x.Code }).IsUnique();
        builder.HasIndex(x => new { x.GradeScaleId, x.Rank }).IsUnique();
    }
}
