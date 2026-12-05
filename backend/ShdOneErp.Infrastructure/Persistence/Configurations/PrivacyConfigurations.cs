using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Privacy;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

// Module PRIVACY (CR-PRV-01). Bảng tạo ở migration 0089.

public class PrvConsentPurposeConfiguration : IEntityTypeConfiguration<PrvConsentPurpose>
{
    public void Configure(EntityTypeBuilder<PrvConsentPurpose> builder)
    {
        builder.ToTable("Prv_ConsentPurposes");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(1000);
        builder.Property(x => x.LegalBasisNote).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.Code).IsUnique();
    }
}

public class PrvPrivacyNoticeConfiguration : IEntityTypeConfiguration<PrvPrivacyNotice>
{
    public void Configure(EntityTypeBuilder<PrvPrivacyNotice> builder)
    {
        builder.ToTable("Prv_PrivacyNotices");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(50).IsRequired();
        builder.Property(x => x.BrandCode).HasMaxLength(50);
        builder.Property(x => x.Language).HasMaxLength(10).IsRequired();
        builder.Property(x => x.Title).HasMaxLength(300).IsRequired();
        builder.Property(x => x.ContentMarkdown).IsRequired();
        builder.Property(x => x.ContentHash).HasMaxLength(64).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.EffectiveFrom).HasColumnType("date");
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.Code, x.LegalEntityId, x.VersionNo }).IsUnique();
    }
}

public class PrvContactPointConfiguration : IEntityTypeConfiguration<PrvContactPoint>
{
    public void Configure(EntityTypeBuilder<PrvContactPoint> builder)
    {
        builder.ToTable("Prv_ContactPoints");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.ChannelType).HasMaxLength(10).IsRequired();
        builder.Property(x => x.NormalizedValue).HasMaxLength(200).IsRequired();
        builder.Property(x => x.ValueHash).HasMaxLength(64).IsRequired();
        builder.HasIndex(x => new { x.ChannelType, x.NormalizedValue }).IsUnique();
    }
}

public class PrvConsentEventConfiguration : IEntityTypeConfiguration<PrvConsentEvent>
{
    public void Configure(EntityTypeBuilder<PrvConsentEvent> builder)
    {
        builder.ToTable("Prv_ConsentEvents");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.SubjectType).HasMaxLength(30).IsRequired();
        builder.Property(x => x.PurposeCode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Channel).HasMaxLength(10);
        builder.Property(x => x.BrandCode).HasMaxLength(50);
        builder.Property(x => x.Action).HasMaxLength(10).IsRequired();
        builder.Property(x => x.CaptureMethod).HasMaxLength(20).IsRequired();
        builder.Property(x => x.EvidenceStrength).HasMaxLength(10).IsRequired();
        builder.HasIndex(x => new { x.ContactPointId, x.OccurredAtUtc });
        builder.HasIndex(x => new { x.SubjectType, x.SubjectId });
        // FK để EF chèn điểm liên lạc mới trước sự kiện trong cùng một lần lưu
        builder.HasOne<PrvContactPoint>().WithMany().HasForeignKey(x => x.ContactPointId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class PrvConsentStateConfiguration : IEntityTypeConfiguration<PrvConsentState>
{
    public void Configure(EntityTypeBuilder<PrvConsentState> builder)
    {
        builder.ToTable("Prv_ConsentStates");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.PurposeCode).HasMaxLength(50).IsRequired();
        builder.Property(x => x.Channel).HasMaxLength(10);
        builder.Property(x => x.BrandCode).HasMaxLength(50);
        builder.Property(x => x.Status).HasMaxLength(10).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.ContactPointId, x.PurposeCode, x.Channel, x.BrandCode }).IsUnique();
        builder.HasOne<PrvContactPoint>().WithMany().HasForeignKey(x => x.ContactPointId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<PrvConsentEvent>().WithMany().HasForeignKey(x => x.LastEventId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class PrvSettingConfiguration : IEntityTypeConfiguration<PrvSetting>
{
    public void Configure(EntityTypeBuilder<PrvSetting> builder)
    {
        builder.ToTable("Prv_Settings");
        builder.HasKey(x => x.Id);
        builder.HasIndex(x => x.LegalEntityId).IsUnique();
    }
}
