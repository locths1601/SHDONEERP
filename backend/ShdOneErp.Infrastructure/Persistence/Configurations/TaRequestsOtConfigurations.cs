using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class TaOtRequestConfiguration : IEntityTypeConfiguration<TaOtRequest>
{
    public void Configure(EntityTypeBuilder<TaOtRequest> builder)
    {
        TaRequestMapping.MapRequest(builder, "Ta_OtRequests");
        builder.Property(x => x.Mode).HasMaxLength(10).IsRequired();
        // Giờ địa phương của pháp nhân, DATETIME2(0).
        builder.Property(x => x.StartAt).HasPrecision(0);
        builder.Property(x => x.EndAt).HasPrecision(0);
        builder.Property(x => x.BeforeNonOtHours).HasPrecision(5, 2);
        builder.Property(x => x.CenterNonOtHours).HasPrecision(5, 2);
        builder.Property(x => x.AfterNonOtHours).HasPrecision(5, 2);
        builder.Property(x => x.Compensation).HasMaxLength(10).IsRequired();
        builder.Property(x => x.Reason).HasMaxLength(1000);
        builder.Ignore(x => x.RequestedMinutes);
        builder.HasIndex(x => new { x.EmployeeId, x.WorkDate });
    }
}
