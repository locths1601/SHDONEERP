using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class GeographySourceConfiguration : IEntityTypeConfiguration<GeographySource>
{
    public void Configure(EntityTypeBuilder<GeographySource> builder)
    {
        builder.ToTable("System_GeographySources");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.SourceUrl).HasMaxLength(300);
        builder.Property(x => x.IsActive).IsRequired().HasDefaultValue(true);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);

        builder.HasIndex(x => x.Code).IsUnique();
    }
}

public class GeographyUnitTypeConfiguration : IEntityTypeConfiguration<GeographyUnitType>
{
    public void Configure(EntityTypeBuilder<GeographyUnitType> builder)
    {
        builder.ToTable("System_GeographyUnitTypes");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.SortOrder).IsRequired().HasDefaultValue(0);
        builder.Property(x => x.IsActive).IsRequired().HasDefaultValue(true);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);

        builder.HasOne<GeographyUnitType>()
            .WithMany()
            .HasForeignKey(x => x.ParentTypeId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasIndex(x => x.Code).IsUnique();
        builder.HasIndex(x => x.ParentTypeId);
    }
}

public class GeographyUnitConfiguration : IEntityTypeConfiguration<GeographyUnit>
{
    public void Configure(EntityTypeBuilder<GeographyUnit> builder)
    {
        builder.ToTable("System_GeographyUnits");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.IsActive).IsRequired().HasDefaultValue(true);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);

        builder.HasOne<GeographyUnitType>()
            .WithMany()
            .HasForeignKey(x => x.UnitTypeId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<GeographyUnit>()
            .WithMany()
            .HasForeignKey(x => x.CountryId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<GeographyUnit>()
            .WithMany()
            .HasForeignKey(x => x.ParentUnitId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasOne<GeographyUnit>()
            .WithMany()
            .HasForeignKey(x => x.MergedIntoUnitId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasIndex(x => x.Code).IsUnique().HasFilter("[CountryId] IS NULL");
        builder.HasIndex(x => new { x.CountryId, x.Code }).IsUnique().HasFilter("[CountryId] IS NOT NULL");
        builder.HasIndex(x => new { x.CountryId, x.ParentUnitId });
    }
}

public class GeographyUnitVersionConfiguration : IEntityTypeConfiguration<GeographyUnitVersion>
{
    public void Configure(EntityTypeBuilder<GeographyUnitVersion> builder)
    {
        builder.ToTable("System_GeographyUnitVersions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.VersionNo).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.SourceVersion).HasMaxLength(100);
        builder.Property(x => x.ChangeType).HasMaxLength(30).IsRequired().HasDefaultValue("CREATE");
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);

        builder.HasOne<GeographyUnit>()
            .WithMany()
            .HasForeignKey(x => x.UnitId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne<GeographySource>()
            .WithMany()
            .HasForeignKey(x => x.SourceId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasIndex(x => new { x.UnitId, x.VersionNo }).IsUnique();
        builder.HasIndex(x => x.UnitId).IsUnique().HasFilter("[EffectiveToUtc] IS NULL");
    }
}

public class GeographyImportBatchConfiguration : IEntityTypeConfiguration<GeographyImportBatch>
{
    public void Configure(EntityTypeBuilder<GeographyImportBatch> builder)
    {
        builder.ToTable("System_GeographyImportBatches");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.FileName).HasMaxLength(255).IsRequired();
        builder.Property(x => x.ContentHash).HasMaxLength(64).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired().HasDefaultValue("PREVIEW");
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);

        builder.HasOne<GeographySource>()
            .WithMany()
            .HasForeignKey(x => x.SourceId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.HasIndex(x => new { x.Status, x.CreatedAtUtc });
    }
}

public class GeographyImportRowConfiguration : IEntityTypeConfiguration<GeographyImportRow>
{
    public void Configure(EntityTypeBuilder<GeographyImportRow> builder)
    {
        builder.ToTable("System_GeographyImportRows");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowNumber).IsRequired();
        builder.Property(x => x.Action).HasMaxLength(20).IsRequired().HasDefaultValue("ERROR");
        builder.Property(x => x.Code).HasMaxLength(50);
        builder.Property(x => x.Name).HasMaxLength(200);
        builder.Property(x => x.ParentCode).HasMaxLength(50);
        builder.Property(x => x.UnitTypeCode).HasMaxLength(50);
        builder.Property(x => x.CountryCode).HasMaxLength(50);
        builder.Property(x => x.ErrorMessage).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);

        builder.HasOne<GeographyImportBatch>()
            .WithMany()
            .HasForeignKey(x => x.BatchId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasIndex(x => new { x.BatchId, x.RowNumber }).IsUnique();
        builder.HasIndex(x => new { x.BatchId, x.Action });
    }
}
