using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>System_SavedViews — góc nhìn đã lưu dùng chung (CR-SYS-01). Migration: 20261127_0071.</summary>
public class SavedViewConfiguration : IEntityTypeConfiguration<SavedView>
{
    public void Configure(EntityTypeBuilder<SavedView> builder)
    {
        builder.ToTable("System_SavedViews");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.WorkspaceKey).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(150).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(500);
        builder.Property(x => x.ViewType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.OwnerUserId).IsRequired();
        builder.Property(x => x.Visibility).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ConfigJson).HasMaxLength(int.MaxValue).IsRequired();
        builder.Property(x => x.IsDefault).IsRequired().HasDefaultValue(false);
        builder.Property(x => x.IsPinned).IsRequired().HasDefaultValue(true);
        builder.Property(x => x.DisplayOrder).IsRequired().HasDefaultValue(0);
        builder.Property(x => x.IsSystem).IsRequired().HasDefaultValue(false);
        builder.Property(x => x.IsDeleted).IsRequired().HasDefaultValue(false);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.UpdatedAtUtc);

        builder.HasIndex(x => new { x.WorkspaceKey, x.OwnerUserId, x.IsDeleted })
            .HasDatabaseName("IX_System_SavedViews_Workspace_Owner");
        builder.HasIndex(x => new { x.WorkspaceKey, x.Visibility, x.IsDeleted })
            .HasDatabaseName("IX_System_SavedViews_Workspace_Visibility");

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(x => x.OwnerUserId)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
