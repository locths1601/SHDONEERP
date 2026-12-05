using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.StudentDirectory;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>
/// EF Core mapping cho cấu hình checklist hồ sơ học viên (migration 20261112_0038).
/// Schema do SQL migration quản lý — KHÔNG dùng EF Migrations.
/// </summary>
public class ChecklistTemplateConfiguration : IEntityTypeConfiguration<ChecklistTemplate>
{
    public void Configure(EntityTypeBuilder<ChecklistTemplate> builder)
    {
        builder.ToTable("Std_ChecklistTemplates");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.VersionNo).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.MarketCode).HasMaxLength(30).IsRequired();
        builder.Property(x => x.LegalEntityId);
        builder.Property(x => x.Description).HasMaxLength(1000);
        builder.Property(x => x.SourceDocument).HasMaxLength(200);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.EffectiveFrom).HasColumnType("date").IsRequired();
        builder.Property(x => x.EffectiveTo).HasColumnType("date");
        builder.Property(x => x.PublishedAtUtc);
        builder.Property(x => x.PublishedByUserId);
        builder.Property(x => x.RetiredAtUtc);
        builder.Property(x => x.IsDeleted).IsRequired();
        builder.Property(x => x.CreatedByUserId);
        builder.Property(x => x.UpdatedByUserId);
        builder.Property(x => x.RowVersion).IsRowVersion();

        builder.HasIndex(x => new { x.Code, x.VersionNo }).IsUnique();

        builder.HasMany(x => x.Stages)
            .WithOne()
            .HasForeignKey(x => x.TemplateId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Stages).UsePropertyAccessMode(PropertyAccessMode.Field);

        builder.HasMany(x => x.Items)
            .WithOne()
            .HasForeignKey(x => x.TemplateId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Items).UsePropertyAccessMode(PropertyAccessMode.Field);

        builder.Ignore(x => x.IsDraft);
        builder.Ignore(x => x.DomainEvents);
    }
}

public class ChecklistTemplateStageConfiguration : IEntityTypeConfiguration<ChecklistTemplateStage>
{
    public void Configure(EntityTypeBuilder<ChecklistTemplateStage> builder)
    {
        builder.ToTable("Std_ChecklistTemplateStages");
        builder.HasKey(x => x.Id);
        // Id do domain sinh sẵn; ReplaceDefinition thêm giai đoạn mới qua navigation của template đang track
        // -> phải coi là Added, không phải bản ghi có sẵn cần UPDATE (gây 409 khi "Lưu bản nháp").
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
    }
}

public class ChecklistTemplateItemConfiguration : IEntityTypeConfiguration<ChecklistTemplateItem>
{
    public void Configure(EntityTypeBuilder<ChecklistTemplateItem> builder)
    {
        builder.ToTable("Std_ChecklistTemplateItems");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever(); // xem ghi chú ở ChecklistTemplateStageConfiguration
        builder.Property(x => x.DocumentCode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.DocumentName).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Requirement).HasMaxLength(1000);
        builder.Property(x => x.RequirementLevel).HasMaxLength(20).IsRequired();
        builder.Property(x => x.SubmissionTiming).HasMaxLength(20).IsRequired();
        builder.Property(x => x.FileNamePattern).HasMaxLength(200);
        builder.Property(x => x.RowVersion).IsRowVersion();

        // FK StageId: NO ACTION (multiple cascade path) — stage & item cùng bị xoá theo template.
        builder.HasOne<ChecklistTemplateStage>()
            .WithMany()
            .HasForeignKey(x => x.StageId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.Ignore(x => x.DomainEvents);
    }
}

public class StudentChecklistConfiguration : IEntityTypeConfiguration<StudentChecklist>
{
    public void Configure(EntityTypeBuilder<StudentChecklist> builder)
    {
        builder.ToTable("Std_StudentChecklists");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.PartyId).IsRequired();
        builder.Property(x => x.TemplateId).IsRequired();
        builder.Property(x => x.TemplateCode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.TemplateName).HasMaxLength(200).IsRequired();
        builder.Property(x => x.EnrollmentDate).HasColumnType("date").IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();

        builder.HasMany(x => x.Items)
            .WithOne()
            .HasForeignKey(x => x.StudentChecklistId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Items).UsePropertyAccessMode(PropertyAccessMode.Field);

        builder.HasOne<ChecklistTemplate>()
            .WithMany()
            .HasForeignKey(x => x.TemplateId)
            .OnDelete(DeleteBehavior.NoAction);

        builder.Ignore(x => x.DomainEvents);
    }
}

public class StudentChecklistItemConfiguration : IEntityTypeConfiguration<StudentChecklistItem>
{
    public void Configure(EntityTypeBuilder<StudentChecklistItem> builder)
    {
        builder.ToTable("Std_StudentChecklistItems");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.StageCode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.StageName).HasMaxLength(200).IsRequired();
        builder.Property(x => x.StageStartDate).HasColumnType("date").IsRequired();
        builder.Property(x => x.DocumentCode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.DocumentName).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Requirement).HasMaxLength(1000);
        builder.Property(x => x.RequirementLevel).HasMaxLength(20).IsRequired();
        builder.Property(x => x.SubmissionTiming).HasMaxLength(20).IsRequired();
        builder.Property(x => x.DueDate).HasColumnType("date").IsRequired();
        builder.Property(x => x.FileNamePattern).HasMaxLength(200);
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired();
        builder.Property(x => x.IssuedDate).HasColumnType("date");
        builder.Property(x => x.ReceivedDate).HasColumnType("date");
        builder.Property(x => x.Note).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
    }
}
