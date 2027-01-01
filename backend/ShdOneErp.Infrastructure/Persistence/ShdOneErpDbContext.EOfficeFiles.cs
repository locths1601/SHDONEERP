using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của Văn phòng số — nền tảng tệp đính kèm dùng chung (EO-M1).
public partial class ShdOneErpDbContext
{
    public DbSet<EOfficeUploadSession> EOfficeUploadSessions => Set<EOfficeUploadSession>();
    public DbSet<EOfficeAttachment> EOfficeAttachments => Set<EOfficeAttachment>();
}
