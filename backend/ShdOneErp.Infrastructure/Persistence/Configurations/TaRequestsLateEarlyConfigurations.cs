using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class TaLateEarlyRequestConfiguration : IEntityTypeConfiguration<TaLateEarlyRequest>
{
    public void Configure(EntityTypeBuilder<TaLateEarlyRequest> builder)
    {
        TaRequestMapping.MapRequest(builder, "Ta_LateEarlyRequests");
        builder.Property(x => x.ReasonType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Reason).HasMaxLength(TaLateEarlyRequest.ReasonMaxLength);
        builder.Ignore(x => x.DayCount);
        builder.HasIndex(x => new { x.EmployeeId, x.FromDate, x.ToDate });
    }
}
