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

public class TaAttendanceLogConfiguration : IEntityTypeConfiguration<TaAttendanceLog>
{
    public void Configure(EntityTypeBuilder<TaAttendanceLog> builder)
    {
        builder.ToTable("Ta_AttendanceLogs");
        builder.HasKey(x => x.Id);
        // Giờ địa phương của pháp nhân, cắt về phút (DATETIME2(0) — migration 0098).
        builder.Property(x => x.LogTime).HasColumnType("datetime2(0)");
        builder.Property(x => x.Source).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(10).IsRequired();
        builder.Property(x => x.Latitude).HasPrecision(9, 6);
        builder.Property(x => x.Longitude).HasPrecision(9, 6);
        builder.Property(x => x.WifiBssid).HasMaxLength(50);
        builder.Property(x => x.VoidReason).HasMaxLength(TaAttendanceLog.VoidReasonMaxLength);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.EmployeeId, x.LogTime });
        builder.HasIndex(x => new { x.LegalEntityId, x.LogTime });
        // Mỗi nhân viên, mỗi phút chỉ một log CÒN HIỆU LỰC (migration 20261205_0129); log đã hủy không tính.
        builder.HasIndex(x => new { x.EmployeeId, x.LogTime }, TaAttendanceLog.ActiveMinuteIndexName).IsUnique().HasFilter("[Status] = N'Active'");
        // FK_Ta_AttendanceLogs_Import: khai báo để EF ghi đợt nhập TRƯỚC các log của nó trong cùng một lần lưu.
        builder.HasOne<TaLogImportBatch>().WithMany().HasForeignKey(x => x.ImportBatchId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class TaLogImportBatchConfiguration : IEntityTypeConfiguration<TaLogImportBatch>
{
    public void Configure(EntityTypeBuilder<TaLogImportBatch> builder)
    {
        builder.ToTable("Ta_LogImportBatches");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.FileName).HasMaxLength(TaLogImportBatch.FileNameMaxLength).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.HasIndex(x => new { x.LegalEntityId, x.CreatedAtUtc });
    }
}

public class TaDeviceConfiguration : IEntityTypeConfiguration<TaDevice>
{
    public void Configure(EntityTypeBuilder<TaDevice> builder)
    {
        builder.ToTable("Ta_Devices");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Serial).HasMaxLength(TaDevice.SerialMaxLength).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(TaDevice.NameMaxLength).IsRequired();
        // Thuộc tính TokenHash ↔ cột ApiKeyHash: tên thuộc tính để nhật ký thay đổi tự che giá trị (xem TaDevice.TokenHash).
        builder.Property(x => x.TokenHash).HasColumnName("ApiKeyHash").HasMaxLength(TaDevice.TokenHashMaxLength);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.LegalEntityId, x.Serial }, "UQ_Ta_Devices_Serial").IsUnique();
        // Migration 20261205_0149: tra thiết bị theo hash khóa; hai thiết bị không thể có cùng khóa.
        builder.HasIndex(x => x.TokenHash, TaDevice.ApiKeyHashIndexName).IsUnique().HasFilter("[ApiKeyHash] IS NOT NULL");
    }
}
