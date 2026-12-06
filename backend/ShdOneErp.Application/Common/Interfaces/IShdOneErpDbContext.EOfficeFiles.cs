using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của Văn phòng số — nền tảng tệp đính kèm dùng chung (EO-M1).
public partial interface IShdOneErpDbContext
{
    DbSet<EOfficeUploadSession> EOfficeUploadSessions { get; }
    DbSet<EOfficeAttachment> EOfficeAttachments { get; }
}
