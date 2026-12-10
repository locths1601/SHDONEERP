using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

// Bảng tin (EO-19..EO-25) — bảng tạo ở migration 20261210_0198.

public class EOfficeNewsfeedCategoryConfiguration : IEntityTypeConfiguration<EOfficeNewsfeedCategory>
{
    public void Configure(EntityTypeBuilder<EOfficeNewsfeedCategory> builder)
    {
        builder.ToTable("EOffice_NewsfeedCategories");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Code).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Color).HasMaxLength(20).IsRequired();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => x.Code).IsUnique();
    }
}

public class EOfficeNewsfeedPostConfiguration : IEntityTypeConfiguration<EOfficeNewsfeedPost>
{
    public void Configure(EntityTypeBuilder<EOfficeNewsfeedPost> builder)
    {
        builder.ToTable("EOffice_NewsfeedPosts");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Title).HasMaxLength(EOfficeNewsfeedPost.TitleMaxLength).IsRequired();
        builder.Property(x => x.ContentHtml).IsRequired();
        builder.Property(x => x.ContentText).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.AudienceType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ReviewNote).HasMaxLength(EOfficeNewsfeedPost.NoteMaxLength);
        builder.Property(x => x.RemovedReason).HasMaxLength(EOfficeNewsfeedPost.NoteMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.HasMany(x => x.Audiences).WithOne().HasForeignKey(a => a.PostId).OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(x => x.Audiences).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}

public class EOfficeNewsfeedPostAudienceConfiguration : IEntityTypeConfiguration<EOfficeNewsfeedPostAudience>
{
    public void Configure(EntityTypeBuilder<EOfficeNewsfeedPostAudience> builder)
    {
        builder.ToTable("EOffice_NewsfeedPostAudiences");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.PostId, x.TargetId }).IsUnique();
    }
}

public class EOfficeNewsfeedPostVersionConfiguration : IEntityTypeConfiguration<EOfficeNewsfeedPostVersion>
{
    public void Configure(EntityTypeBuilder<EOfficeNewsfeedPostVersion> builder)
    {
        builder.ToTable("EOffice_NewsfeedPostVersions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Title).HasMaxLength(EOfficeNewsfeedPost.TitleMaxLength).IsRequired();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.PostId, x.VersionNo }).IsUnique();
    }
}

public class EOfficeNewsfeedReactionConfiguration : IEntityTypeConfiguration<EOfficeNewsfeedReaction>
{
    public void Configure(EntityTypeBuilder<EOfficeNewsfeedReaction> builder)
    {
        builder.ToTable("EOffice_NewsfeedReactions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.ReactionType).HasMaxLength(20).IsRequired();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.PostId, x.UserId }).IsUnique();
    }
}

public class EOfficeNewsfeedCommentConfiguration : IEntityTypeConfiguration<EOfficeNewsfeedComment>
{
    public void Configure(EntityTypeBuilder<EOfficeNewsfeedComment> builder)
    {
        builder.ToTable("EOffice_NewsfeedComments");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Content).HasMaxLength(EOfficeNewsfeedComment.ContentMaxLength).IsRequired();
        builder.Property(x => x.HiddenReason).HasMaxLength(EOfficeNewsfeedPost.NoteMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.PostId, x.CreatedAtUtc });
    }
}

public class EOfficeNewsfeedViewConfiguration : IEntityTypeConfiguration<EOfficeNewsfeedView>
{
    public void Configure(EntityTypeBuilder<EOfficeNewsfeedView> builder)
    {
        builder.ToTable("EOffice_NewsfeedViews");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.PostId, x.UserId }).IsUnique();
    }
}

public class EOfficeNewsfeedReadConfirmationConfiguration : IEntityTypeConfiguration<EOfficeNewsfeedReadConfirmation>
{
    public void Configure(EntityTypeBuilder<EOfficeNewsfeedReadConfirmation> builder)
    {
        builder.ToTable("EOffice_NewsfeedReadConfirmations");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.PostId, x.UserId }).IsUnique();
    }
}

public class EOfficeNewsfeedReportConfiguration : IEntityTypeConfiguration<EOfficeNewsfeedReport>
{
    public void Configure(EntityTypeBuilder<EOfficeNewsfeedReport> builder)
    {
        builder.ToTable("EOffice_NewsfeedReports");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Reason).HasMaxLength(EOfficeNewsfeedPost.NoteMaxLength).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Resolution).HasMaxLength(EOfficeNewsfeedPost.NoteMaxLength);
        builder.Ignore(x => x.DomainEvents);
    }
}
