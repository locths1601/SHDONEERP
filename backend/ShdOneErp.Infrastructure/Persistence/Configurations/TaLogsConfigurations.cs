using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class TaEmployeeTimeProfileConfiguration : IEntityTypeConfiguration<TaEmployeeTimeProfile>
{
    public void Configure(EntityTypeBuilder<TaEmployeeTimeProfile> builder)
    {
        builder.ToTable("Ta_EmployeeTimeProfiles");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.AttendanceCode).HasMaxLength(TaEmployeeTimeProfile.AttendanceCodeMaxLength);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => x.EmployeeId).IsUnique();
        // Mã máy chấm công không trùng trong một pháp nhân (chỉ xét dòng đã có mã) — khớp index của migration 0098.
        builder.HasIndex(x => new { x.LegalEntityId, x.AttendanceCode }).IsUnique().HasFilter("[AttendanceCode] IS NOT NULL");
    }
}
