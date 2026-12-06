using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của Văn phòng số — nền tảng và Thiết lập chung (EO-01). Lane mới (Văn thư, Lịch họp…): thêm file partial riêng.
public partial interface IShdOneErpDbContext
{
    DbSet<EOfficeLegalEntitySetting> EOfficeLegalEntitySettings { get; }
}
