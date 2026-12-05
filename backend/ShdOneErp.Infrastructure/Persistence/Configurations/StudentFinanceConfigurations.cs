using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.StudentDirectory;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

/// <summary>Hồ sơ tài chính bảo lãnh (migration 20261113_0041).</summary>
public class StudentSponsorshipFileConfiguration : IEntityTypeConfiguration<StudentSponsorshipFile>
{
    public void Configure(EntityTypeBuilder<StudentSponsorshipFile> builder)
    {
        builder.ToTable("Std_StudentSponsorshipFiles");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.PartyId).IsRequired();
        builder.Property(x => x.Purpose).HasMaxLength(20).IsRequired();
        builder.Property(x => x.SponsorName).HasMaxLength(200);
        builder.Property(x => x.IncomeSource).HasMaxLength(500);
        builder.Property(x => x.PreparedDate).HasColumnType("date");
        builder.Property(x => x.Note).HasMaxLength(1000);
        builder.Property(x => x.IsDeleted).IsRequired();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
    }
}

/// <summary>Invoice học phí trường (migration 20261113_0041).</summary>
public class StudentSchoolInvoiceConfiguration : IEntityTypeConfiguration<StudentSchoolInvoice>
{
    public void Configure(EntityTypeBuilder<StudentSchoolInvoice> builder)
    {
        builder.ToTable("Std_StudentSchoolInvoices");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.PartyId).IsRequired();
        builder.Property(x => x.InvoiceNumber).HasMaxLength(100);
        builder.Property(x => x.ReceivedDate).HasColumnType("date");
        builder.Property(x => x.DueDate).HasColumnType("date");
        builder.Property(x => x.Currency).HasMaxLength(3).IsRequired();
        builder.Property(x => x.Amount).HasPrecision(18, 2);
        builder.Property(x => x.ExchangeRate).HasPrecision(18, 4);
        builder.Property(x => x.ExchangeRateDate).HasColumnType("date");
        builder.Property(x => x.ExchangeRateSource).HasMaxLength(200);
        builder.Property(x => x.AmountVnd).HasPrecision(18, 0);
        builder.Property(x => x.TransferDate).HasColumnType("date");
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired();
        builder.Property(x => x.Note).HasMaxLength(1000);
        builder.Property(x => x.IsDeleted).IsRequired();
        builder.Property(x => x.CreatedAtUtc).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
    }
}
