using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.Communication;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

// CRM Phase B — B4 (FEAT-18), migration 0095.

public class CommBrandConfiguration : IEntityTypeConfiguration<CommBrand>
{
    public void Configure(EntityTypeBuilder<CommBrand> builder)
    {
        builder.ToTable("Comm_Brands");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.SmsSignature).HasMaxLength(30);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.Code).IsUnique();
    }
}

public class CommSenderIdentityConfiguration : IEntityTypeConfiguration<CommSenderIdentity>
{
    public void Configure(EntityTypeBuilder<CommSenderIdentity> builder)
    {
        builder.ToTable("Comm_SenderIdentities");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.BrandCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.Channel).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ProviderCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.SenderAddress).HasMaxLength(200).IsRequired();
        builder.Property(x => x.DisplayName).HasMaxLength(200).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.BrandCode, x.Channel, x.SenderAddress }).IsUnique();
    }
}

public class CommTemplateConfiguration : IEntityTypeConfiguration<CommTemplate>
{
    public void Configure(EntityTypeBuilder<CommTemplate> builder)
    {
        builder.ToTable("Comm_Templates");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Code).HasMaxLength(60).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Channel).HasMaxLength(20).IsRequired();
        builder.Property(x => x.BrandCode).HasMaxLength(40);
        builder.Property(x => x.Language).HasMaxLength(10).IsRequired();
        builder.Property(x => x.MessageClass).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ConsentPurposeCode).HasMaxLength(60);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.Code).IsUnique();
        builder.HasMany(x => x.Versions).WithOne().HasForeignKey(x => x.TemplateId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class CommTemplateVersionConfiguration : IEntityTypeConfiguration<CommTemplateVersion>
{
    public void Configure(EntityTypeBuilder<CommTemplateVersion> builder)
    {
        builder.ToTable("Comm_TemplateVersions");
        builder.HasKey(x => x.Id);
        builder.Ignore(x => x.IsEditable);
        builder.Property(x => x.Subject).HasMaxLength(300);
        builder.Property(x => x.Body).IsRequired();
        builder.Property(x => x.ExternalTemplateId).HasMaxLength(100);
        builder.Property(x => x.ExternalStatus).HasMaxLength(20);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RejectReason).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.TemplateId, x.VersionNo }).IsUnique();
    }
}

// CRM Phase B — B5 (FEAT-17), migration 0096.

public class CommMessageConfiguration : IEntityTypeConfiguration<CommMessage>
{
    public void Configure(EntityTypeBuilder<CommMessage> builder)
    {
        builder.ToTable("Comm_Messages");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Direction).HasMaxLength(3).IsRequired();
        builder.Property(x => x.Channel).HasMaxLength(20).IsRequired();
        builder.Property(x => x.BrandCode).HasMaxLength(40);
        builder.Property(x => x.MessageClass).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ToAddress).HasMaxLength(320).IsRequired();
        builder.Property(x => x.ToName).HasMaxLength(200);
        builder.Property(x => x.RenderedSubject).HasMaxLength(300);
        builder.Property(x => x.RenderedBody).IsRequired();
        builder.Property(x => x.RelatedEntityType).HasMaxLength(50);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.BlockReason).HasMaxLength(40);
        builder.Property(x => x.ProviderMessageId).HasMaxLength(200);
        builder.Property(x => x.ErrorCode).HasMaxLength(100);
        builder.Property(x => x.ErrorMessage).HasMaxLength(1000);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.LeadId, x.CreatedAtUtc });
        builder.HasIndex(x => x.ProviderMessageId);
        builder.HasIndex(x => new { x.Status, x.NextAttemptAtUtc });
    }
}

public class CommMessageEventConfiguration : IEntityTypeConfiguration<CommMessageEvent>
{
    public void Configure(EntityTypeBuilder<CommMessageEvent> builder)
    {
        builder.ToTable("Comm_MessageEvents");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.EventType).HasMaxLength(30).IsRequired();
        builder.HasIndex(x => new { x.MessageId, x.OccurredAtUtc });
        builder.HasOne<CommMessage>().WithMany().HasForeignKey(x => x.MessageId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class CommConversationConfiguration : IEntityTypeConfiguration<CommConversation>
{
    public void Configure(EntityTypeBuilder<CommConversation> builder)
    {
        builder.ToTable("Comm_Conversations");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Channel).HasMaxLength(20).IsRequired();
        builder.Property(x => x.BrandCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.ExternalUserId).HasMaxLength(100).IsRequired();
        builder.Property(x => x.DisplayName).HasMaxLength(200);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.Channel, x.BrandCode, x.ExternalUserId }).IsUnique();
    }
}

public class CommExternalIdentityConfiguration : IEntityTypeConfiguration<CommExternalIdentity>
{
    public void Configure(EntityTypeBuilder<CommExternalIdentity> builder)
    {
        builder.ToTable("Comm_ExternalIdentities");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Channel).HasMaxLength(20).IsRequired();
        builder.Property(x => x.BrandCode).HasMaxLength(40).IsRequired();
        builder.Property(x => x.ExternalUserId).HasMaxLength(100).IsRequired();
        builder.Property(x => x.PhoneE164).HasMaxLength(20);
        builder.HasIndex(x => new { x.Channel, x.BrandCode, x.ExternalUserId }).IsUnique();
        builder.HasIndex(x => new { x.BrandCode, x.PhoneE164 });
    }
}

public class CommQuotaConfiguration : IEntityTypeConfiguration<CommQuota>
{
    public void Configure(EntityTypeBuilder<CommQuota> builder)
    {
        builder.ToTable("Comm_Quotas");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Channel).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.BusinessUnitId, x.Channel }).IsUnique();
    }
}

public class CommUnsubscribeTokenConfiguration : IEntityTypeConfiguration<CommUnsubscribeToken>
{
    public void Configure(EntityTypeBuilder<CommUnsubscribeToken> builder)
    {
        builder.ToTable("Comm_UnsubscribeTokens");
        builder.HasKey(x => x.Id);
        builder.Ignore(x => x.Purposes);
        builder.Property(x => x.TokenHash).HasMaxLength(64).IsRequired();
        builder.Property(x => x.ContactPointType).HasMaxLength(20).IsRequired();
        builder.Property(x => x.ContactValue).HasMaxLength(320).IsRequired();
        builder.Property(x => x.BrandCode).HasMaxLength(40);
        builder.Property(x => x.PurposeCodes).HasMaxLength(400).IsRequired();
        builder.Property(x => x.Channel).HasMaxLength(20).IsRequired();
        builder.HasIndex(x => x.TokenHash).IsUnique();
    }
}
