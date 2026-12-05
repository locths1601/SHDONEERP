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

/// <summary>Sổ nghỉ bù (bảng của migration 0098; cột UpdatedAtUtc thêm ở 20261205_0161). EF chỉ dùng để ghi; mọi màn đọc qua SP.</summary>
public class TaCompOffLedgerEntryConfiguration : IEntityTypeConfiguration<TaCompOffLedgerEntry>
{
    public void Configure(EntityTypeBuilder<TaCompOffLedgerEntry> builder)
    {
        builder.ToTable("Ta_CompOffLedger");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.SourceType).HasMaxLength(10).IsRequired();
        builder.Property(x => x.Note).HasMaxLength(TaCompOffLedgerEntry.NoteMaxLength);
        builder.HasIndex(x => new { x.EmployeeId, x.EntryDate }).HasDatabaseName("IX_Ta_CompOffLedger_Employee");
        // UX_Ta_CompOffLedger_Source (migration 0098): mỗi (loại, nguồn, ngày) của dòng do tính công ghi tối đa một dòng.
        builder.HasIndex(x => new { x.SourceType, x.SourceId, x.EntryDate }).IsUnique()
            .HasFilter("[SourceId] IS NOT NULL AND [SourceType] IN (N'Ot', N'LeaveUse')").HasDatabaseName("UX_Ta_CompOffLedger_Source");
    }
}
