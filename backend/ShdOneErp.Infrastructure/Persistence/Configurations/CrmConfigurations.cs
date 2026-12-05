using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Crm;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

// CRM Phase A — A1. Bảng tạo ở migration 0014 / 0071 / 0079.

public class CrmProgramConfiguration : IEntityTypeConfiguration<CrmProgram>
{
    public void Configure(EntityTypeBuilder<CrmProgram> builder)
    {
        builder.ToTable("Crm_Programs");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.CountryCode).HasMaxLength(2).IsFixedLength().IsRequired();
        builder.Property(x => x.ProgramType).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.Code).IsUnique();
        builder.HasMany(x => x.Products).WithOne().HasForeignKey(x => x.ProgramId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class CrmProgramProductConfiguration : IEntityTypeConfiguration<CrmProgramProduct>
{
    public void Configure(EntityTypeBuilder<CrmProgramProduct> builder)
    {
        builder.ToTable("Crm_ProgramProducts");
        builder.HasKey(x => x.Id);
        builder.HasIndex(x => new { x.ProgramId, x.ProductId }).IsUnique();
    }
}

public class CrmIntakeConfiguration : IEntityTypeConfiguration<CrmIntake>
{
    public void Configure(EntityTypeBuilder<CrmIntake> builder)
    {
        builder.ToTable("Crm_Intakes");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(60).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.StartDate).HasColumnType("date");
        builder.Property(x => x.ApplicationDeadline).HasColumnType("date");
        builder.Property(x => x.DocumentDeadline).HasColumnType("date");
        builder.Property(x => x.VisaDeadline).HasColumnType("date");
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.Code).IsUnique();
        builder.HasIndex(x => new { x.ProgramId, x.IntakeTermItemId }).IsUnique();
        builder.HasOne<CrmProgram>().WithMany().HasForeignKey(x => x.ProgramId).OnDelete(DeleteBehavior.NoAction);
    }
}

public class CrmLeadConfiguration : IEntityTypeConfiguration<CrmLead>
{
    public void Configure(EntityTypeBuilder<CrmLead> builder)
    {
        builder.ToTable("Crm_Leads");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.LeadCode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.FullName).HasMaxLength(150).IsRequired();
        builder.Property(x => x.PhoneNumber).HasMaxLength(50).IsRequired();
        builder.Property(x => x.PhoneE164).HasMaxLength(20);
        builder.Property(x => x.Email).HasMaxLength(150);
        builder.Property(x => x.TargetProgram).HasMaxLength(100);
        builder.Property(x => x.TargetCountry).HasMaxLength(50);
        builder.Property(x => x.PriorityTier).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired();
        builder.Property(x => x.ReferralCode).HasMaxLength(50);
        builder.Property(x => x.SubmitterRelation).HasMaxLength(10).IsRequired();
        builder.Property(x => x.ConsentSummary).HasMaxLength(10).IsRequired();
        builder.Property(x => x.BrandCode).HasMaxLength(50);
        builder.Property(x => x.LostNotes).HasMaxLength(500);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.LeadCode).IsUnique();
        builder.HasIndex(x => new { x.PhoneE164, x.ScopeBusinessUnitId });

        // Khai báo quan hệ để EF sắp đúng thứ tự INSERT khi lead, instance workflow và touchpoint
        // được thêm trong cùng một SaveChanges (FK thật có ở DB: FK_Crm_Leads_WfInstance, FK_Crm_LeadTouchpoints_Lead).
        builder.HasOne<ShdOneErp.Domain.Entities.System.WorkflowInstance>()
            .WithMany()
            .HasForeignKey(x => x.WfInstanceId)
            .OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<CrmProgram>()
            .WithMany()
            .HasForeignKey(x => x.ProgramId)
            .OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<CrmLostReason>()
            .WithMany()
            .HasForeignKey(x => x.LostReasonId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}

public class CrmLeadMergeConfiguration : IEntityTypeConfiguration<CrmLeadMerge>
{
    public void Configure(EntityTypeBuilder<CrmLeadMerge> builder)
    {
        builder.ToTable("Crm_LeadMerges");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.FieldChoicesJson).IsRequired();
        builder.Property(x => x.MovedCountsJson).IsRequired();
        builder.Property(x => x.Reason).IsRequired().HasMaxLength(500);
        builder.HasIndex(x => x.SurvivorLeadId);
        builder.HasIndex(x => x.MergedLeadId).IsUnique();
        builder.HasOne<CrmLead>().WithMany().HasForeignKey(x => x.SurvivorLeadId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CrmLead>().WithMany().HasForeignKey(x => x.MergedLeadId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class CrmLeadLinkConfiguration : IEntityTypeConfiguration<CrmLeadLink>
{
    public void Configure(EntityTypeBuilder<CrmLeadLink> builder)
    {
        builder.ToTable("Crm_LeadLinks");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.LinkType).IsRequired().HasMaxLength(30);
        builder.Property(x => x.CreatedBy).IsRequired().HasMaxLength(50);
        builder.Property(x => x.RuleCodes).HasMaxLength(400);
        builder.HasIndex(x => new { x.LeadId, x.LinkedLeadId, x.LinkType }).IsUnique();
        builder.HasIndex(x => x.LinkedLeadId);
        // Khai báo FK để EF chèn lead trước liên kết khi lưu cùng một lần (lead mới + liên kết trùng)
        builder.HasOne<CrmLead>().WithMany().HasForeignKey(x => x.LeadId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<CrmLead>().WithMany().HasForeignKey(x => x.LinkedLeadId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class CrmLeadParticipantConfiguration : IEntityTypeConfiguration<CrmLeadParticipant>
{
    public void Configure(EntityTypeBuilder<CrmLeadParticipant> builder)
    {
        builder.ToTable("Crm_LeadParticipants");
        builder.HasKey(x => x.Id);
        builder.Ignore(x => x.DisplayName);
        builder.Property(x => x.FullName).HasMaxLength(200);
        builder.Property(x => x.PhoneNumber).HasMaxLength(30);
        builder.Property(x => x.PhoneE164).HasMaxLength(20);
        builder.Property(x => x.Email).HasMaxLength(200);
        builder.Property(x => x.ZaloPhoneE164).HasMaxLength(20);
        builder.Property(x => x.IdNumber).HasMaxLength(30);
        builder.Property(x => x.RelationToStudent).HasMaxLength(20).IsRequired();
        builder.Property(x => x.DateOfBirth).HasColumnType("date");
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.LeadId);
        builder.HasIndex(x => x.PhoneE164);
        // FK để EF chèn lead trước participant khi tạo lead (một lần lưu)
        builder.HasOne<CrmLead>().WithMany().HasForeignKey(x => x.LeadId).OnDelete(DeleteBehavior.Restrict);
        // FK để EF chèn Party mới (hiện thực hóa khi Won) trước khi gán PartyId (FK_Crm_LeadParticipants_Party)
        builder.HasOne<ShdOneErp.Domain.Entities.Party.Party>().WithMany().HasForeignKey(x => x.PartyId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class CrmSlaPolicyConfiguration : IEntityTypeConfiguration<CrmSlaPolicy>
{
    public void Configure(EntityTypeBuilder<CrmSlaPolicy> builder)
    {
        builder.ToTable("Crm_SlaPolicies");
        builder.HasKey(x => x.Id);
        builder.Ignore(x => x.WarnPercents);
        builder.Property(x => x.PriorityTier).HasMaxLength(10).IsRequired();
        builder.Property(x => x.WarnAtPercents).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.BusinessUnitId, x.PriorityTier }).IsUnique();
    }
}

public class CrmSlaViolationConfiguration : IEntityTypeConfiguration<CrmSlaViolation>
{
    public void Configure(EntityTypeBuilder<CrmSlaViolation> builder)
    {
        builder.ToTable("Crm_SlaViolations");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.PriorityTier).HasMaxLength(10).IsRequired();
        builder.HasIndex(x => x.LeadId);
        builder.HasIndex(x => new { x.AssignedToUserId, x.BreachedAtUtc });
        builder.HasOne<CrmLead>().WithMany().HasForeignKey(x => x.LeadId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class CrmAssignmentPoolConfiguration : IEntityTypeConfiguration<CrmAssignmentPool>
{
    public void Configure(EntityTypeBuilder<CrmAssignmentPool> builder)
    {
        builder.ToTable("Crm_AssignmentPools");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Strategy).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.Code).IsUnique();
        builder.HasMany(x => x.Members).WithOne().HasForeignKey(x => x.PoolId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class CrmAssignmentPoolMemberConfiguration : IEntityTypeConfiguration<CrmAssignmentPoolMember>
{
    public void Configure(EntityTypeBuilder<CrmAssignmentPoolMember> builder)
    {
        builder.ToTable("Crm_AssignmentPoolMembers");
        builder.HasKey(x => x.Id);
        builder.HasIndex(x => new { x.PoolId, x.UserId }).IsUnique();
    }
}

public class CrmLeadTouchpointConfiguration : IEntityTypeConfiguration<CrmLeadTouchpoint>
{
    public void Configure(EntityTypeBuilder<CrmLeadTouchpoint> builder)
    {
        builder.ToTable("Crm_LeadTouchpoints");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.UtmSource).HasMaxLength(100);
        builder.Property(x => x.UtmMedium).HasMaxLength(100);
        builder.Property(x => x.UtmCampaign).HasMaxLength(100);
        builder.Property(x => x.UtmContent).HasMaxLength(100);
        builder.Property(x => x.LandingPageUrl).HasMaxLength(500);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasOne<CrmLead>().WithMany().HasForeignKey(x => x.LeadId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class CrmConsultationLogConfiguration : IEntityTypeConfiguration<CrmConsultationLog>
{
    public void Configure(EntityTypeBuilder<CrmConsultationLog> builder)
    {
        builder.ToTable("Crm_ConsultationLogs");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Channel).HasMaxLength(50).IsRequired();
        builder.Property(x => x.CallOutcome).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Notes).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.IsConnected);
        builder.HasOne<CrmLead>().WithMany().HasForeignKey(x => x.LeadId).OnDelete(DeleteBehavior.NoAction);
    }
}

public class CrmLostReasonConfiguration : IEntityTypeConfiguration<CrmLostReason>
{
    public void Configure(EntityTypeBuilder<CrmLostReason> builder)
    {
        builder.ToTable("Crm_LostReasons");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Category).HasMaxLength(50).IsRequired();
        builder.Property(x => x.ReasonText).HasMaxLength(250).IsRequired();
    }
}

public class CrmCampaignConfiguration : IEntityTypeConfiguration<CrmCampaign>
{
    public void Configure(EntityTypeBuilder<CrmCampaign> builder)
    {
        builder.ToTable("Crm_Campaigns");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired();
    }
}

// ------------------------------------------------------------------ A2: pipeline có phiên bản (migration 0071)

public class CrmPipelineConfiguration : IEntityTypeConfiguration<CrmPipeline>
{
    public void Configure(EntityTypeBuilder<CrmPipeline> builder)
    {
        builder.ToTable("Crm_Pipelines");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.ObjectType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(1000);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.Code).IsUnique();
        builder.HasMany(x => x.Programs).WithOne().HasForeignKey(x => x.PipelineId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<CrmPipelineVersion>().WithMany().HasForeignKey(x => x.CurrentPublishedVersionId).OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<ShdOneErp.Domain.Entities.System.WorkflowDefinition>().WithMany().HasForeignKey(x => x.WfDefinitionId).OnDelete(DeleteBehavior.NoAction);
    }
}

public class CrmPipelineProgramConfiguration : IEntityTypeConfiguration<CrmPipelineProgram>
{
    public void Configure(EntityTypeBuilder<CrmPipelineProgram> builder)
    {
        builder.ToTable("Crm_PipelinePrograms");
        builder.HasKey(x => new { x.PipelineId, x.ProgramId });
        builder.HasOne<CrmProgram>().WithMany().HasForeignKey(x => x.ProgramId).OnDelete(DeleteBehavior.NoAction);
    }
}

public class CrmPipelineVersionConfiguration : IEntityTypeConfiguration<CrmPipelineVersion>
{
    public void Configure(EntityTypeBuilder<CrmPipelineVersion> builder)
    {
        builder.ToTable("Crm_PipelineVersions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.TransitionMode).HasMaxLength(10).IsRequired();
        builder.Property(x => x.ChangeNote).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.IsEditable);
        builder.HasIndex(x => new { x.PipelineId, x.VersionNo }).IsUnique();
        builder.HasOne<CrmPipeline>().WithMany().HasForeignKey(x => x.PipelineId).OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<ShdOneErp.Domain.Entities.System.WorkflowDefinitionVersion>().WithMany().HasForeignKey(x => x.WfDefinitionVersionId).OnDelete(DeleteBehavior.NoAction);
        builder.HasMany(x => x.Stages).WithOne().HasForeignKey(x => x.PipelineVersionId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(x => x.Requirements).WithOne().HasForeignKey(x => x.PipelineVersionId).OnDelete(DeleteBehavior.NoAction);
        builder.HasMany(x => x.Transitions).WithOne().HasForeignKey(x => x.PipelineVersionId).OnDelete(DeleteBehavior.NoAction);
    }
}

public class CrmPipelineStageConfiguration : IEntityTypeConfiguration<CrmPipelineStage>
{
    public void Configure(EntityTypeBuilder<CrmPipelineStage> builder)
    {
        builder.ToTable("Crm_PipelineStages");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.StageCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(150).IsRequired();
        builder.Property(x => x.NameEn).HasMaxLength(150);
        builder.Property(x => x.Category).HasMaxLength(10).IsRequired();
        builder.Property(x => x.ColorToken).HasMaxLength(30);
        builder.Property(x => x.GuidanceMarkdown).HasMaxLength(1000);
        builder.Property(x => x.KeyFieldCodes).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.PipelineVersionId, x.StageCode }).IsUnique();
    }
}

public class CrmStageRequirementConfiguration : IEntityTypeConfiguration<CrmStageRequirement>
{
    public void Configure(EntityTypeBuilder<CrmStageRequirement> builder)
    {
        builder.ToTable("Crm_StageRequirements");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.StageCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Kind).HasMaxLength(10).IsRequired();
        builder.Property(x => x.RequirementType).HasMaxLength(30).IsRequired();
        builder.Property(x => x.FieldCode).HasMaxLength(100);
        builder.Property(x => x.ActivityType).HasMaxLength(30);
        builder.Property(x => x.ActivityOutcome).HasMaxLength(30);
        builder.Property(x => x.ParticipantRole).HasMaxLength(30);
        builder.Property(x => x.ConsentPurposeCode).HasMaxLength(50);
        builder.Property(x => x.Message).HasMaxLength(300);
        builder.Property(x => x.RowVersion).IsRowVersion();
        // FK kép tới (PipelineVersionId, StageCode) như ở DB (FK_Crm_StageRequirements_Stage) để EF xếp đúng thứ tự xóa/chèn.
        builder.HasOne<CrmPipelineStage>().WithMany()
            .HasForeignKey(x => new { x.PipelineVersionId, x.StageCode })
            .HasPrincipalKey(s => new { s.PipelineVersionId, s.StageCode })
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<CrmChecklistTemplate>().WithMany().HasForeignKey(x => x.ChecklistTemplateId).OnDelete(DeleteBehavior.NoAction);
    }
}

public class CrmStageTransitionConfiguration : IEntityTypeConfiguration<CrmStageTransition>
{
    public void Configure(EntityTypeBuilder<CrmStageTransition> builder)
    {
        builder.ToTable("Crm_StageTransitions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.FromStageCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.ToStageCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.ActionCode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.PopupFieldCodes).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasOne<CrmPipelineStage>().WithMany()
            .HasForeignKey(x => new { x.PipelineVersionId, x.FromStageCode })
            .HasPrincipalKey(s => new { s.PipelineVersionId, s.StageCode })
            .OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<CrmPipelineStage>().WithMany()
            .HasForeignKey(x => new { x.PipelineVersionId, x.ToStageCode })
            .HasPrincipalKey(s => new { s.PipelineVersionId, s.StageCode })
            .OnDelete(DeleteBehavior.NoAction);
    }
}

// ------------------------------------------------------------------ A3: cơ hội, checklist (migration 0014 / 0071 / 0087)

public class CrmOpportunityConfiguration : IEntityTypeConfiguration<CrmOpportunity>
{
    public void Configure(EntityTypeBuilder<CrmOpportunity> builder)
    {
        builder.ToTable("Crm_Opportunities");
        builder.HasKey(x => x.Id);
        // FK_Crm_Opportunities_Party: Party học sinh tạo khi Won phải được chèn trước khi gán StudentPartyId
        builder.HasOne<ShdOneErp.Domain.Entities.Party.Party>().WithMany().HasForeignKey(x => x.StudentPartyId).OnDelete(DeleteBehavior.Restrict);
        builder.Property(x => x.OpportunityCode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Stage).HasMaxLength(50).IsRequired();
        builder.Property(x => x.EstimatedValue).HasPrecision(18, 2);
        builder.Property(x => x.LostNotes).HasMaxLength(500);
        builder.Property(x => x.StageCode).HasMaxLength(40);
        builder.Property(x => x.StageCategory).HasMaxLength(10);
        builder.Property(x => x.BrandCode).HasMaxLength(50);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.OpportunityCode).IsUnique();
        builder.HasOne<CrmLead>().WithMany().HasForeignKey(x => x.LeadId).OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<CrmPipeline>().WithMany().HasForeignKey(x => x.PipelineId).OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<CrmPipelineVersion>().WithMany().HasForeignKey(x => x.PipelineVersionId).OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<CrmProgram>().WithMany().HasForeignKey(x => x.ProgramId).OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<CrmIntake>().WithMany().HasForeignKey(x => x.IntakeId).OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<CrmLostReason>().WithMany().HasForeignKey(x => x.LostReasonId).OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<ShdOneErp.Domain.Entities.System.WorkflowInstance>().WithMany().HasForeignKey(x => x.WfInstanceId).OnDelete(DeleteBehavior.NoAction);
    }
}

public class CrmChecklistTemplateConfiguration : IEntityTypeConfiguration<CrmChecklistTemplate>
{
    public void Configure(EntityTypeBuilder<CrmChecklistTemplate> builder)
    {
        builder.ToTable("Crm_ChecklistTemplates");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.Code, x.VersionNo }).IsUnique();
        builder.HasMany(x => x.Items).WithOne().HasForeignKey(x => x.TemplateId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<CrmProgram>().WithMany().HasForeignKey(x => x.ProgramId).OnDelete(DeleteBehavior.NoAction);
    }
}

public class CrmChecklistTemplateItemConfiguration : IEntityTypeConfiguration<CrmChecklistTemplateItem>
{
    public void Configure(EntityTypeBuilder<CrmChecklistTemplateItem> builder)
    {
        builder.ToTable("Crm_ChecklistTemplateItems");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.ItemCode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Label).HasMaxLength(250).IsRequired();
        builder.Property(x => x.EvidenceType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.DocumentCode).HasMaxLength(50);
        builder.Property(x => x.FieldCode).HasMaxLength(100);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.TemplateId, x.ItemCode }).IsUnique();
    }
}

public class CrmOpportunityChecklistItemConfiguration : IEntityTypeConfiguration<CrmOpportunityChecklistItem>
{
    public void Configure(EntityTypeBuilder<CrmOpportunityChecklistItem> builder)
    {
        builder.ToTable("Crm_OpportunityChecklistItems");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.ItemCode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(10).IsRequired();
        builder.Property(x => x.WaiveReason).HasMaxLength(500);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.OpportunityId, x.TemplateId, x.ItemCode }).IsUnique();
        builder.HasOne<CrmOpportunity>().WithMany().HasForeignKey(x => x.OpportunityId).OnDelete(DeleteBehavior.NoAction);
        builder.HasOne<CrmChecklistTemplate>().WithMany().HasForeignKey(x => x.TemplateId).OnDelete(DeleteBehavior.NoAction);
    }
}
