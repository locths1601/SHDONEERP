using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

public class EOfficeLegalEntitySettingConfiguration : IEntityTypeConfiguration<EOfficeLegalEntitySetting>
{
    public void Configure(EntityTypeBuilder<EOfficeLegalEntitySetting> builder)
    {
        builder.ToTable("EOffice_LegalEntitySettings");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.UnitAbbreviation).HasMaxLength(EOfficeLegalEntitySetting.UnitAbbreviationMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => x.LegalEntityId).IsUnique();
    }
}
