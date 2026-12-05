using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class FormDefinitionConfiguration : IEntityTypeConfiguration<FormDefinition>
{
    public void Configure(EntityTypeBuilder<FormDefinition> builder)
    {
        builder.ToTable("System_FormDefinitions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.FormCode).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.TargetType).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(50).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();

        builder.HasIndex(x => x.FormCode).IsUnique();

        builder.HasMany(x => x.Sections)
            .WithOne(x => x.FormDefinition)
            .HasForeignKey(x => x.FormDefinitionId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(x => x.Versions)
            .WithOne(x => x.FormDefinition)
            .HasForeignKey(x => x.FormDefinitionId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class FormSectionConfiguration : IEntityTypeConfiguration<FormSection>
{
    public void Configure(EntityTypeBuilder<FormSection> builder)
    {
        builder.ToTable("System_FormSections");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.SectionKey).HasMaxLength(100).IsRequired();
        builder.Property(x => x.TabKey).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();

        builder.HasIndex(x => new { x.FormDefinitionId, x.SectionKey }).IsUnique();
    }
}

public class FormVersionConfiguration : IEntityTypeConfiguration<FormVersion>
{
    public void Configure(EntityTypeBuilder<FormVersion> builder)
    {
        builder.ToTable("System_FormVersions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.State).HasMaxLength(50).IsRequired();
        builder.Property(x => x.PublishedBy).HasMaxLength(100);
        builder.Property(x => x.RowVersion).IsRowVersion();

        builder.HasIndex(x => new { x.FormDefinitionId, x.VersionNo }).IsUnique();

        builder.HasMany(x => x.Fields)
            .WithOne(x => x.FormVersion)
            .HasForeignKey(x => x.FormVersionId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(x => x.Placements)
            .WithOne(x => x.FormVersion)
            .HasForeignKey(x => x.FormVersionId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(x => x.RepeatableGroups)
            .WithOne(x => x.FormVersion)
            .HasForeignKey(x => x.FormVersionId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class FormFieldConfiguration : IEntityTypeConfiguration<FormField>
{
    public void Configure(EntityTypeBuilder<FormField> builder)
    {
        builder.ToTable("System_FormFields");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.FieldCode).HasMaxLength(100).IsRequired();
        builder.Property(x => x.SectionKey).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Label).HasMaxLength(200).IsRequired();
        builder.Property(x => x.ControlType).HasMaxLength(50).IsRequired();
        builder.Property(x => x.BindingMode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.BindingKey).HasMaxLength(150);
        builder.Property(x => x.DataClassification).HasMaxLength(50).IsRequired();
        builder.Property(x => x.DefaultValue).HasMaxLength(500);

        builder.HasIndex(x => new { x.FormVersionId, x.FieldCode }).IsUnique();
    }
}

public class FormFieldPlacementConfiguration : IEntityTypeConfiguration<FormFieldPlacement>
{
    public void Configure(EntityTypeBuilder<FormFieldPlacement> builder)
    {
        builder.ToTable("System_FormFieldPlacements");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.FieldCode).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Surface).HasMaxLength(50).IsRequired();
        builder.Property(x => x.GridKey).HasMaxLength(100);
        builder.Property(x => x.TabKey).HasMaxLength(100);
        builder.Property(x => x.SectionKey).HasMaxLength(100);

        builder.HasIndex(x => new { x.FormVersionId, x.FieldCode, x.Surface, x.GridKey }).IsUnique();
    }
}

public class FormFieldValueConfiguration : IEntityTypeConfiguration<FormFieldValue>
{
    public void Configure(EntityTypeBuilder<FormFieldValue> builder)
    {
        builder.ToTable("System_FormFieldValues");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.FormTargetType).HasMaxLength(100).IsRequired();
        builder.Property(x => x.FieldCode).HasMaxLength(100).IsRequired();
        builder.Property(x => x.ScopeContext).HasMaxLength(100);
        builder.Property(x => x.DecimalValue).HasColumnType("decimal(18,4)");
        builder.Property(x => x.DateValue).HasColumnType("date");
        builder.Property(x => x.RowVersion).IsRowVersion();

        builder.HasIndex(x => new { x.FormTargetType, x.RecordId, x.FieldCode }).IsUnique();

        builder.HasMany(x => x.SelectedItems)
            .WithOne(x => x.FieldValue)
            .HasForeignKey(x => x.FieldValueId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class FormFieldSelectedItemConfiguration : IEntityTypeConfiguration<FormFieldSelectedItem>
{
    public void Configure(EntityTypeBuilder<FormFieldSelectedItem> builder)
    {
        builder.ToTable("System_FormFieldSelectedItems");
        builder.HasKey(x => x.Id);
        builder.HasIndex(x => new { x.FieldValueId, x.ItemId }).IsUnique();
    }
}

public class FormRepeatableGroupConfiguration : IEntityTypeConfiguration<FormRepeatableGroup>
{
    public void Configure(EntityTypeBuilder<FormRepeatableGroup> builder)
    {
        builder.ToTable("System_FormRepeatableGroups");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.GroupCode).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Label).HasMaxLength(200).IsRequired();
        builder.Property(x => x.ComponentType).HasMaxLength(50).IsRequired();
        builder.Property(x => x.BindingMode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.BindingKey).HasMaxLength(150);
        builder.Property(x => x.DrawerTabKey).HasMaxLength(100).IsRequired();
        builder.Property(x => x.DrawerSectionKey).HasMaxLength(100).IsRequired();
        builder.Property(x => x.QuickEntryGridKey).HasMaxLength(100);
        builder.Property(x => x.QuickEntryMode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.QuickEntrySummaryLabel).HasMaxLength(100);

        builder.HasIndex(x => new { x.FormVersionId, x.GroupCode }).IsUnique();

        builder.HasMany(x => x.Columns)
            .WithOne(x => x.Group)
            .HasForeignKey(x => x.GroupId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class FormRepeatableColumnConfiguration : IEntityTypeConfiguration<FormRepeatableColumn>
{
    public void Configure(EntityTypeBuilder<FormRepeatableColumn> builder)
    {
        builder.ToTable("System_FormRepeatableColumns");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.ColumnCode).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Label).HasMaxLength(200).IsRequired();
        builder.Property(x => x.ColumnType).HasMaxLength(50).IsRequired();

        builder.HasIndex(x => new { x.GroupId, x.ColumnCode }).IsUnique();
    }
}

public class FormCollectionRowConfiguration : IEntityTypeConfiguration<FormCollectionRow>
{
    public void Configure(EntityTypeBuilder<FormCollectionRow> builder)
    {
        builder.ToTable("System_FormCollectionRows");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.FormTargetType).HasMaxLength(100).IsRequired();
        builder.Property(x => x.GroupCode).HasMaxLength(100).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();

        builder.HasIndex(x => new { x.FormTargetType, x.RecordId, x.GroupCode, x.IsActive });

        builder.HasMany(x => x.CellValues)
            .WithOne(x => x.Row)
            .HasForeignKey(x => x.RowId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class FormCollectionCellValueConfiguration : IEntityTypeConfiguration<FormCollectionCellValue>
{
    public void Configure(EntityTypeBuilder<FormCollectionCellValue> builder)
    {
        builder.ToTable("System_FormCollectionCellValues");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.ColumnCode).HasMaxLength(100).IsRequired();
        builder.Property(x => x.DecimalValue).HasColumnType("decimal(18,4)");
        builder.Property(x => x.DateValue).HasColumnType("date");

        builder.HasIndex(x => new { x.RowId, x.ColumnCode }).IsUnique();
    }
}
