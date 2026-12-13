using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của Văn phòng số — Văn thư (EO-02..08).
public partial class ShdOneErpDbContext
{
    public DbSet<EOfficeDocumentType> EOfficeDocumentTypes => Set<EOfficeDocumentType>();
    public DbSet<EOfficeDocumentBook> EOfficeDocumentBooks => Set<EOfficeDocumentBook>();
}
