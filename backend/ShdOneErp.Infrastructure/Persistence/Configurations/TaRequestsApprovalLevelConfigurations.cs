using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>Quy tắc thêm cấp duyệt (T29) — bảng tạo bởi migration 20261205_0169.</summary>
public class TaApprovalLevelRuleConfiguration : IEntityTypeConfiguration<TaApprovalLevelRule>
{
    public void Configure(EntityTypeBuilder<TaApprovalLevelRule> builder)
    {
        builder.ToTable("Ta_ApprovalLevelRules");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RequestType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ConditionType).HasMaxLength(30).IsRequired();
        builder.Property(x => x.Threshold).HasPrecision(9, 2);
        builder.Property(x => x.Note).HasMaxLength(TaApprovalLevelRule.NoteMaxLength);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.LegalEntityId, x.RequestType, x.SortOrder });
    }
}

/// <summary>Chuỗi cấp đã chốt của một đơn (T29) — bảng tạo bởi migration 20261205_0169.</summary>
public class TaRequestApprovalStepConfiguration : IEntityTypeConfiguration<TaRequestApprovalStep>
{
    public void Configure(EntityTypeBuilder<TaRequestApprovalStep> builder)
    {
        builder.ToTable("Ta_RequestApprovalSteps");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RequestType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(TaRequestApprovalStep.DescriptionMaxLength).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        // Khóa ngoại tới Wf_Instances để EF chèn instance TRƯỚC các bước trong cùng một lần lưu (gửi duyệt ngay khi lập).
        builder.HasOne<WorkflowInstance>().WithMany().HasForeignKey(x => x.WorkflowInstanceId).OnDelete(DeleteBehavior.Restrict);
        builder.HasIndex(x => new { x.WorkflowInstanceId, x.LevelNo }).IsUnique();
    }
}
