using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

// Văn thư — thiết lập (EO-02): bảng tạo ở migration 20261213_0210.

public class EOfficeDocumentTypeConfiguration : IEntityTypeConfiguration<EOfficeDocumentType>
{
    public void Configure(EntityTypeBuilder<EOfficeDocumentType> builder)
    {
        builder.ToTable("EOffice_DocumentTypes");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Code).HasMaxLength(EOfficeDocumentType.CodeMaxLength).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(EOfficeDocumentType.NameMaxLength).IsRequired();
        builder.Property(x => x.Abbreviation).HasMaxLength(EOfficeDocumentType.AbbreviationMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => x.Code).IsUnique();
    }
}

public class EOfficeDocumentBookConfiguration : IEntityTypeConfiguration<EOfficeDocumentBook>
{
    public void Configure(EntityTypeBuilder<EOfficeDocumentBook> builder)
    {
        builder.ToTable("EOffice_DocumentBooks");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Code).HasMaxLength(EOfficeDocumentBook.CodeMaxLength).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(EOfficeDocumentBook.NameMaxLength).IsRequired();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.LegalEntityId, x.Code }).IsUnique();
        builder.HasIndex(x => new { x.LegalEntityId, x.Kind }).IsUnique().HasFilter("[IsDefault] = 1");
    }
}
