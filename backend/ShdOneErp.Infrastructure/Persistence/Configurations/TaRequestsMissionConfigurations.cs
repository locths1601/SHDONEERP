using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class TaMissionRequestConfiguration : IEntityTypeConfiguration<TaMissionRequest>
{
    public void Configure(EntityTypeBuilder<TaMissionRequest> builder)
    {
        TaRequestMapping.MapRequest(builder, "Ta_MissionRequests");
        builder.Property(x => x.MissionKind).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Unit).HasMaxLength(10).IsRequired();
        builder.Property(x => x.Location).HasMaxLength(300);
        builder.Property(x => x.CountryCode).HasMaxLength(3);
        builder.Property(x => x.Purpose).HasMaxLength(1000);
        builder.Property(x => x.EstimatedCost).HasPrecision(18, 2);
        builder.Property(x => x.CurrencyCode).HasMaxLength(3);
        builder.Property(x => x.ContactName).HasMaxLength(200);
        builder.Property(x => x.ContactPhone).HasMaxLength(50);
        builder.Property(x => x.AttachmentDocumentIdsJson).HasMaxLength(2000);
        builder.HasMany(x => x.Intervals).WithOne().HasForeignKey(i => i.MissionRequestId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Intervals).HasField("_intervals").UsePropertyAccessMode(PropertyAccessMode.Field);
        builder.HasIndex(x => new { x.EmployeeId, x.FromDate, x.ToDate });
    }
}

public class TaMissionRequestIntervalConfiguration : IEntityTypeConfiguration<TaMissionRequestInterval>
{
    public void Configure(EntityTypeBuilder<TaMissionRequestInterval> builder)
    {
        builder.ToTable("Ta_MissionRequestIntervals");
        builder.HasKey(x => x.Id);
        // Thực thể con được thêm vào đơn đang được theo dõi: khóa do ứng dụng sinh, EF phải coi là dòng MỚI.
        builder.Property(x => x.Id).ValueGeneratedNever();
        // StartAt / EndAt là giờ địa phương của pháp nhân, DATETIME2(0).
        builder.Property(x => x.StartAt).HasPrecision(0);
        builder.Property(x => x.EndAt).HasPrecision(0);
        builder.HasIndex(x => new { x.MissionRequestId, x.WorkDate, x.StartAt }).IsUnique();
    }
}
