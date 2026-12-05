using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class TaScheduleAssignmentConfiguration : IEntityTypeConfiguration<TaScheduleAssignment>
{
    public void Configure(EntityTypeBuilder<TaScheduleAssignment> builder)
    {
        builder.ToTable("Ta_ScheduleAssignments");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.ScopeType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Note).HasMaxLength(500);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.ScopeType, x.ScopeId, x.EffectiveFrom });
    }
}

public class TaDailyOverrideConfiguration : IEntityTypeConfiguration<TaDailyOverride>
{
    public void Configure(EntityTypeBuilder<TaDailyOverride> builder)
    {
        builder.ToTable("Ta_DailyOverrides");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Source).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Reason).HasMaxLength(500);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.EmployeeId, x.WorkDate }).IsUnique();
    }
}
