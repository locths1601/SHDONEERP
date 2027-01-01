using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

// Văn phòng phẩm (EO-13, EO-14) — bảng tạo ở migration 20261213_0206.
// Khai báo đủ khoá ngoại có trong DB để EF chèn đúng thứ tự khi lưu nhiều bản ghi một lần (đề nghị + dòng, phiếu kho + đề nghị).

public class EOfficeStationeryItemConfiguration : IEntityTypeConfiguration<EOfficeStationeryItem>
{
    public void Configure(EntityTypeBuilder<EOfficeStationeryItem> builder)
    {
        builder.ToTable("EOffice_StationeryItems");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Code).HasMaxLength(StationeryLimits.CodeMaxLength).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(StationeryLimits.NameMaxLength).IsRequired();
        builder.Property(x => x.GroupName).HasMaxLength(StationeryLimits.GroupMaxLength);
        builder.Property(x => x.Unit).HasMaxLength(StationeryLimits.UnitMaxLength).IsRequired();
        builder.Property(x => x.UnitPrice).HasPrecision(18, 2);
        builder.Ignore(x => x.IsLowStock);
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.LegalEntityId, x.Code }).IsUnique();
    }
}

public class EOfficeStationeryMovementConfiguration : IEntityTypeConfiguration<EOfficeStationeryMovement>
{
    public void Configure(EntityTypeBuilder<EOfficeStationeryMovement> builder)
    {
        builder.ToTable("EOffice_StationeryMovements");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        builder.Property(x => x.UnitPrice).HasPrecision(18, 2);
        builder.Property(x => x.Note).HasMaxLength(StationeryLimits.NoteMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.HasOne<EOfficeStationeryItem>().WithMany().HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<EOfficeStationeryRequest>().WithMany().HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EOfficeStationeryRequestConfiguration : IEntityTypeConfiguration<EOfficeStationeryRequest>
{
    public void Configure(EntityTypeBuilder<EOfficeStationeryRequest> builder)
    {
        builder.ToTable("EOffice_StationeryRequests");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Note).HasMaxLength(StationeryLimits.NoteMaxLength);
        builder.Property(x => x.DecisionNote).HasMaxLength(StationeryLimits.NoteMaxLength);
        builder.Ignore(x => x.IsOpen);
        builder.Ignore(x => x.DomainEvents);
        builder.HasMany(x => x.Lines).WithOne().HasForeignKey(l => l.RequestId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Lines).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}

public class EOfficeStationeryRequestLineConfiguration : IEntityTypeConfiguration<EOfficeStationeryRequestLine>
{
    public void Configure(EntityTypeBuilder<EOfficeStationeryRequestLine> builder)
    {
        builder.ToTable("EOffice_StationeryRequestLines");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Note).HasMaxLength(StationeryLimits.LineNoteMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.HasOne<EOfficeStationeryItem>().WithMany().HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.RequestId, x.ItemId }).IsUnique();
    }
}
