using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class TaTimecardPeriodConfiguration : IEntityTypeConfiguration<TaTimecardPeriod>
{
    public void Configure(EntityTypeBuilder<TaTimecardPeriod> builder)
    {
        builder.ToTable("Ta_TimecardPeriods");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(TaTimecardPeriod.CodeMaxLength).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ReopenReason).HasMaxLength(TaTimecardPeriod.ReopenReasonMaxLength);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.Ignore(x => x.IsLocked);
        // UQ_Ta_TimecardPeriods_Code và IX_Ta_TimecardPeriods_Range của migration 0098.
        builder.HasIndex(x => new { x.LegalEntityId, x.Code }).IsUnique();
        builder.HasIndex(x => new { x.LegalEntityId, x.FromDate, x.ToDate });
    }
}

/// <summary>Đối tượng duyệt bảng công theo đơn vị (T35, bảng của migration 0098).</summary>
public class TaTimecardApprovalConfiguration : IEntityTypeConfiguration<TaTimecardApproval>
{
    public void Configure(EntityTypeBuilder<TaTimecardApproval> builder)
    {
        builder.ToTable("Ta_TimecardApprovals");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.CurrentStep).HasMaxLength(100);
        builder.Property(x => x.Comment).HasMaxLength(TaTimecardApproval.CommentMaxLength);
        builder.Property(x => x.RowVersion).IsRowVersion();
        // Khóa ngoại tới Wf_Instances để EF chèn instance TRƯỚC đối tượng duyệt trong cùng một lần lưu.
        builder.HasOne<WorkflowInstance>().WithMany().HasForeignKey(x => x.WorkflowInstanceId).OnDelete(DeleteBehavior.Restrict);
        builder.Ignore(x => x.DomainEvents);
        builder.Ignore(x => x.IsOpenForDecision);
        builder.HasIndex(x => new { x.PeriodId, x.OrgUnitId }).IsUnique();
    }
}

/// <summary>Nhân viên thuộc đối tượng duyệt nào của kỳ (T35, migration 0147).</summary>
public class TaTimecardApprovalEmployeeConfiguration : IEntityTypeConfiguration<TaTimecardApprovalEmployee>
{
    public void Configure(EntityTypeBuilder<TaTimecardApprovalEmployee> builder)
    {
        builder.ToTable("Ta_TimecardApprovalEmployees");
        builder.HasKey(x => x.Id);
        // Khóa ngoại để EF chèn đối tượng duyệt TRƯỚC danh sách nhân viên của nó trong cùng một lần lưu.
        builder.HasOne<TaTimecardApproval>().WithMany().HasForeignKey(x => x.ApprovalId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.PeriodId, x.EmployeeId }).IsUnique();
        builder.HasIndex(x => x.ApprovalId);
    }
}

/// <summary>Xác nhận công của nhân viên (T34, bảng của migration 0098; index theo nhân viên ở 0159).</summary>
public class TaTimecardConfirmationConfiguration : IEntityTypeConfiguration<TaTimecardConfirmation>
{
    public void Configure(EntityTypeBuilder<TaTimecardConfirmation> builder)
    {
        builder.ToTable("Ta_TimecardConfirmations");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.DisputedDatesJson).HasMaxLength(2000);
        builder.Property(x => x.Comment).HasMaxLength(TaTimecardConfirmation.CommentMaxLength);
        builder.Property(x => x.ResolutionNote).HasMaxLength(TaTimecardConfirmation.ResolutionNoteMaxLength);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.Ignore(x => x.DisputedDates);
        builder.HasIndex(x => new { x.PeriodId, x.EmployeeId }).IsUnique();
        builder.HasIndex(x => x.EmployeeId);
    }
}
