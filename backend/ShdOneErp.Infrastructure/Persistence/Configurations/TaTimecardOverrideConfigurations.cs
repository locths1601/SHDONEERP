using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>Sửa tay ngày công (T32) — bảng của migration 20261204_0098; chỉ mục duy nhất có lọc: một sửa tay đang hiệu lực mỗi trường.</summary>
public class TaTimecardDayOverrideConfiguration : IEntityTypeConfiguration<TaTimecardDayOverride>
{
    public void Configure(EntityTypeBuilder<TaTimecardDayOverride> builder)
    {
        builder.ToTable("Ta_TimecardDayOverrides");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.FieldName).HasMaxLength(50).IsRequired();
        builder.Property(x => x.OverrideValue).HasPrecision(10, 3);
        builder.Property(x => x.Reason).HasMaxLength(TaTimecardDayOverride.ReasonMaxLength).IsRequired();
        builder.HasIndex(x => new { x.TimecardDayId, x.FieldName }).IsUnique().HasFilter("[IsActive] = 1")
            .HasDatabaseName("UX_Ta_TimecardDayOverrides_Active");
        builder.HasOne<TaTimecardDay>().WithMany().HasForeignKey(x => x.TimecardDayId).OnDelete(DeleteBehavior.Restrict);
    }
}
