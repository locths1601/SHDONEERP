using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Organization;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class OrgUnitConfiguration : IEntityTypeConfiguration<OrgUnit>
{
    public void Configure(EntityTypeBuilder<OrgUnit> builder)
    {
        builder.ToTable("Org_Units");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.LegalEntityId).IsRequired();
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.ShortName).HasMaxLength(100);
        builder.Property(x => x.OrgUnitType).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.LeaderName).HasMaxLength(150);
        builder.Property(x => x.SortOrder).HasDefaultValue(100);
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired();
        builder.Property(x => x.EffectiveFrom).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();

        builder.HasIndex(x => new { x.LegalEntityId, x.Code })
            .IsUnique();

        builder.HasOne(x => x.ParentOrgUnit)
            .WithMany(x => x.Children)
            .HasForeignKey(x => x.ParentOrgUnitId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasMany(x => x.HierarchyHistories)
            .WithOne(x => x.OrgUnit)
            .HasForeignKey(x => x.OrgUnitId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class OrgUnitHierarchyHistoryConfiguration : IEntityTypeConfiguration<OrgUnitHierarchyHistory>
{
    public void Configure(EntityTypeBuilder<OrgUnitHierarchyHistory> builder)
    {
        builder.ToTable("Org_UnitHierarchyHistory");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.OrgUnitId).IsRequired();
        builder.Property(x => x.EffectiveFrom).IsRequired();
        builder.Property(x => x.ChangeReason).HasMaxLength(500);

        builder.HasOne(x => x.OrgUnit)
            .WithMany(x => x.HierarchyHistories)
            .HasForeignKey(x => x.OrgUnitId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(x => x.ParentOrgUnit)
            .WithMany()
            .HasForeignKey(x => x.ParentOrgUnitId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
