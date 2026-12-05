using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class TaTimecardDayConfiguration : IEntityTypeConfiguration<TaTimecardDay>
{
    private static readonly string[] CardCountColumns =
    {
        nameof(TaTimecardDayValues.ShiftCardCount), nameof(TaTimecardDayValues.WorkingCardCount),
        nameof(TaTimecardDayValues.LeavePaidCardCount), nameof(TaTimecardDayValues.LeaveUnpaidCardCount),
        nameof(TaTimecardDayValues.LeaveSocialInsuranceCardCount), nameof(TaTimecardDayValues.MissionCardCount),
        nameof(TaTimecardDayValues.AbsentCardCount), nameof(TaTimecardDayValues.HolidayCardCount),
        nameof(TaTimecardDayValues.RecognizedCardCount)
    };

    public void Configure(EntityTypeBuilder<TaTimecardDay> builder)
    {
        builder.ToTable("Ta_TimecardDays");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.EmployeeId, x.WorkDate }).IsUnique();

        builder.Property(x => x.ShiftName).HasMaxLength(200);
        builder.Property(x => x.DayType).HasMaxLength(10).IsRequired();
        builder.Property(x => x.HolidayName).HasMaxLength(200);
        builder.Property(x => x.FirstIn).HasColumnType("datetime2(0)");
        builder.Property(x => x.LastOut).HasColumnType("datetime2(0)");
        builder.Property(x => x.LogPairsJson).HasMaxLength(2000);
        builder.Property(x => x.CalculationStatus).HasMaxLength(30);
        builder.Property(x => x.DebugNote).HasMaxLength(1000);
        foreach (var column in CardCountColumns)
            builder.Property<decimal>(column).HasPrecision(6, 3);
    }
}

public class TaCalcRunConfiguration : IEntityTypeConfiguration<TaCalcRun>
{
    public void Configure(EntityTypeBuilder<TaCalcRun> builder)
    {
        builder.ToTable("Ta_CalcRuns");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Trigger).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.HasIndex(x => new { x.LegalEntityId, x.CreatedAtUtc });
    }
}
