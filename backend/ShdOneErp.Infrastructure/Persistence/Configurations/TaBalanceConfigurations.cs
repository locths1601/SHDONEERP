using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class TaLeaveEntitlementConfiguration : IEntityTypeConfiguration<TaLeaveEntitlement>
{
    public void Configure(EntityTypeBuilder<TaLeaveEntitlement> builder)
    {
        builder.ToTable("Ta_LeaveEntitlements");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Days).HasPrecision(6, 2);
        builder.Property(x => x.Note).HasMaxLength(TaLeaveEntitlement.NoteMaxLength);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        // UQ_Ta_LeaveEntitlements của migration 0098: SQL Server coi NULL bằng nhau → mỗi (nhân viên, loại nghỉ, năm) một dòng "cả năm".
        builder.HasIndex(x => new { x.EmployeeId, x.LeaveTypeId, x.Year, x.Month }).IsUnique();
    }
}
