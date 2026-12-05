using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class TaAttendanceExplanationConfiguration : IEntityTypeConfiguration<TaAttendanceExplanation>
{
    public void Configure(EntityTypeBuilder<TaAttendanceExplanation> builder)
    {
        TaRequestMapping.MapRequest(builder, "Ta_AttendanceExplanations");
        builder.Property(x => x.MissingType).HasMaxLength(10).IsRequired();
        // Giờ địa phương của pháp nhân, DATETIME2(0).
        builder.Property(x => x.ProposedIn).HasPrecision(0);
        builder.Property(x => x.ProposedOut).HasPrecision(0);
        builder.Property(x => x.Reason).HasMaxLength(TaAttendanceExplanation.ReasonMaxLength).IsRequired();
        builder.Property(x => x.AttachmentDocumentIdsJson).HasMaxLength(2000);
        builder.HasIndex(x => new { x.EmployeeId, x.WorkDate });
    }
}
