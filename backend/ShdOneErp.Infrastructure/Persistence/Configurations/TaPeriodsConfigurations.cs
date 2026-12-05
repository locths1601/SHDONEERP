using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class TaTimecardPeriodConfiguration : IEntityTypeConfiguration<TaTimecardPeriod>
{
    public void Configure(EntityTypeBuilder<TaTimecardPeriod> builder)
    {
        builder.ToTable("Ta_TimecardPeriods");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(TaTimecardPeriod.CodeMaxLength).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ReopenReason).HasMaxLength(TaTimecardPeriod.ReopenReasonMaxLength);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.Ignore(x => x.IsLocked);
        // UQ_Ta_TimecardPeriods_Code và IX_Ta_TimecardPeriods_Range của migration 0098.
        builder.HasIndex(x => new { x.LegalEntityId, x.Code }).IsUnique();
        builder.HasIndex(x => new { x.LegalEntityId, x.FromDate, x.ToDate });
    }
}
