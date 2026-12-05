using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class TaLogRuleConfiguration : IEntityTypeConfiguration<TaLogRule>
{
    public void Configure(EntityTypeBuilder<TaLogRule> builder) => TaMapping.MapConfigItem(builder, "Ta_LogRules");
}

public class TaLateEarlyRuleConfiguration : IEntityTypeConfiguration<TaLateEarlyRule>
{
    public void Configure(EntityTypeBuilder<TaLateEarlyRule> builder) => TaMapping.MapConfigItem(builder, "Ta_LateEarlyRules");
}

public class TaGeneralRuleConfiguration : IEntityTypeConfiguration<TaGeneralRule>
{
    public void Configure(EntityTypeBuilder<TaGeneralRule> builder)
    {
        TaMapping.MapConfigItem(builder, "Ta_GeneralRules");
        builder.Property(x => x.CardCountMode).HasMaxLength(20).IsRequired();
        builder.Property(x => x.CardCountThresholdsJson).HasMaxLength(2000);
        builder.Property(x => x.CardCountIfMissingLog).HasPrecision(6, 3);
    }
}

public class TaOtScaleSetConfiguration : IEntityTypeConfiguration<TaOtScaleSet>
{
    public void Configure(EntityTypeBuilder<TaOtScaleSet> builder)
    {
        TaMapping.MapConfigItem(builder, "Ta_OtScaleSets");
        builder.HasMany(x => x.Lines).WithOne().HasForeignKey(l => l.OtScaleSetId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Lines).HasField("_lines").UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}

public class TaOtScaleLineConfiguration : IEntityTypeConfiguration<TaOtScaleLine>
{
    public void Configure(EntityTypeBuilder<TaOtScaleLine> builder)
    {
        builder.ToTable("Ta_OtScaleLines");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.DayType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RatePercent).HasPrecision(7, 2);
        builder.HasIndex(x => new { x.OtScaleSetId, x.OtIndex }).IsUnique();
    }
}

public class TaShiftConfiguration : IEntityTypeConfiguration<TaShift>
{
    public void Configure(EntityTypeBuilder<TaShift> builder)
    {
        TaMapping.MapConfigItem(builder, "Ta_Shifts");
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.ShiftCardCount).HasPrecision(6, 3);
        builder.HasMany(x => x.Periods).WithOne().HasForeignKey(p => p.ShiftId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Periods).HasField("_periods").UsePropertyAccessMode(PropertyAccessMode.Field);
        builder.Ignore(x => x.UsedOtIndexes);
    }
}

public class TaShiftPeriodConfiguration : IEntityTypeConfiguration<TaShiftPeriod>
{
    public void Configure(EntityTypeBuilder<TaShiftPeriod> builder)
    {
        builder.ToTable("Ta_ShiftPeriods");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.HasIndex(x => new { x.ShiftId, x.Seq }).IsUnique();
    }
}

public class TaDailyPatternConfiguration : IEntityTypeConfiguration<TaDailyPattern>
{
    public void Configure(EntityTypeBuilder<TaDailyPattern> builder)
    {
        TaMapping.MapConfigItem(builder, "Ta_DailyPatterns");
        builder.Ignore(x => x.IsOffDay);
    }
}

public class TaWeeklyPatternConfiguration : IEntityTypeConfiguration<TaWeeklyPattern>
{
    public void Configure(EntityTypeBuilder<TaWeeklyPattern> builder)
    {
        TaMapping.MapConfigItem(builder, "Ta_WeeklyPatterns");
        builder.Ignore(x => x.DayPatternIds);
    }
}

public class TaLeaveTypeConfiguration : IEntityTypeConfiguration<TaLeaveType>
{
    public void Configure(EntityTypeBuilder<TaLeaveType> builder)
    {
        TaMapping.MapConfigItem(builder, "Ta_LeaveTypes");
        builder.Property(x => x.PayType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.MaxDaysPerRequest).HasPrecision(6, 2);
    }
}

public class TaLegalEntitySettingConfiguration : IEntityTypeConfiguration<TaLegalEntitySetting>
{
    public void Configure(EntityTypeBuilder<TaLegalEntitySetting> builder)
    {
        builder.ToTable("Ta_LegalEntitySettings");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => x.LegalEntityId).IsUnique();
    }
}
