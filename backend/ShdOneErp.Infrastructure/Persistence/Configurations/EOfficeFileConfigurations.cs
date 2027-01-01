using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class EOfficeUploadSessionConfiguration : IEntityTypeConfiguration<EOfficeUploadSession>
{
    public void Configure(EntityTypeBuilder<EOfficeUploadSession> builder)
    {
        builder.ToTable("EOffice_UploadSessions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.OwnerType).HasMaxLength(40).IsRequired();
        builder.Property(x => x.FileName).HasMaxLength(EOfficeUploadSession.FileNameMaxLength).IsRequired();
        builder.Property(x => x.Extension).HasMaxLength(10).IsRequired();
        builder.Property(x => x.ContentType).HasMaxLength(150).IsRequired();
        builder.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Ignore(x => x.DomainEvents);
    }
}

public class EOfficeAttachmentConfiguration : IEntityTypeConfiguration<EOfficeAttachment>
{
    public void Configure(EntityTypeBuilder<EOfficeAttachment> builder)
    {
        builder.ToTable("EOffice_Attachments");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.OwnerType).HasMaxLength(40).IsRequired();
        builder.Property(x => x.FileName).HasMaxLength(EOfficeUploadSession.FileNameMaxLength).IsRequired();
        builder.Property(x => x.Extension).HasMaxLength(10).IsRequired();
        builder.Property(x => x.ContentType).HasMaxLength(150).IsRequired();
        builder.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        builder.Property(x => x.PreviewStatus).HasMaxLength(20).IsRequired();
        builder.Property(x => x.PreviewContentType).HasMaxLength(150);
        builder.Property(x => x.PreviewError).HasMaxLength(500);
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.OwnerType, x.OwnerId });
        builder.HasIndex(x => x.PreviewStatus);
    }
}
