using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>Phần ánh xạ chung của mọi đơn TA (cột của <see cref="TaRequestBase"/>) — loại đơn mới gọi hàm này rồi thêm cột riêng.</summary>
internal static class TaRequestMapping
{
    public static void MapRequest<T>(EntityTypeBuilder<T> builder, string table) where T : TaRequestBase
    {
        builder.ToTable(table);
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.DecisionNote).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        // Khai báo khóa ngoại tới Wf_Instances để EF chèn instance TRƯỚC đơn trong cùng một lần lưu (gửi duyệt ngay khi lập).
        builder.HasOne<WorkflowInstance>().WithMany().HasForeignKey(x => x.WorkflowInstanceId).OnDelete(DeleteBehavior.Restrict);
        builder.Ignore(x => x.DomainEvents);
        builder.Ignore(x => x.RequestType);
        builder.Ignore(x => x.EffectFromDate);
        builder.Ignore(x => x.EffectToDate);
    }
}

public class TaLeaveRequestConfiguration : IEntityTypeConfiguration<TaLeaveRequest>
{
    public void Configure(EntityTypeBuilder<TaLeaveRequest> builder)
    {
        TaRequestMapping.MapRequest(builder, "Ta_LeaveRequests");
        builder.Property(x => x.TotalDays).HasPrecision(6, 3);
        builder.Property(x => x.Reason).HasMaxLength(1000);
        builder.Property(x => x.AttachmentDocumentIdsJson).HasMaxLength(2000);
        builder.HasMany(x => x.Intervals).WithOne().HasForeignKey(i => i.LeaveRequestId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Intervals).HasField("_intervals").UsePropertyAccessMode(PropertyAccessMode.Field);
        builder.HasIndex(x => new { x.EmployeeId, x.FromDate, x.ToDate });
    }
}

public class TaLeaveRequestIntervalConfiguration : IEntityTypeConfiguration<TaLeaveRequestInterval>
{
    public void Configure(EntityTypeBuilder<TaLeaveRequestInterval> builder)
    {
        builder.ToTable("Ta_LeaveRequestIntervals");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Unit).HasMaxLength(10).IsRequired();
        builder.Property(x => x.HalfDaySession).HasMaxLength(2);
        // StartAt / EndAt là giờ địa phương của pháp nhân, DATETIME2(0).
        builder.Property(x => x.StartAt).HasPrecision(0);
        builder.Property(x => x.EndAt).HasPrecision(0);
        builder.HasIndex(x => new { x.LeaveRequestId, x.WorkDate, x.StartAt }).IsUnique();
    }
}
