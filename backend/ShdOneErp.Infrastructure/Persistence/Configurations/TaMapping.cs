using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>Ánh xạ EF cho module TA — schema tạo bởi migration 20261204_0098_TaCoreSchema.sql (không dùng EF migrations).</summary>
internal static class TaMapping
{
    public static void MapConfigItem<T>(EntityTypeBuilder<T> builder, string table) where T : TaConfigItem
    {
        builder.ToTable(table);
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.IsActive).HasDefaultValue(true);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.LegalEntityId, x.Code }).IsUnique();
    }
}
