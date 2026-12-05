using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>Thay đổi log chờ tính lại (T18) — bảng của migration 20261205_0145.</summary>
public class TaCalcLogChangeConfiguration : IEntityTypeConfiguration<TaCalcLogChange>
{
    public void Configure(EntityTypeBuilder<TaCalcLogChange> builder)
    {
        builder.ToTable("Ta_CalcLogChanges");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.CreatedAtUtc, x.Id }).HasFilter("[RunId] IS NULL").HasDatabaseName("IX_Ta_CalcLogChanges_Pending");
        builder.HasIndex(x => x.RunId).HasFilter("[RunId] IS NOT NULL").HasDatabaseName("IX_Ta_CalcLogChanges_Run");
        builder.HasOne<TaCalcRun>().WithMany().HasForeignKey(x => x.RunId).OnDelete(DeleteBehavior.Restrict);
    }
}
