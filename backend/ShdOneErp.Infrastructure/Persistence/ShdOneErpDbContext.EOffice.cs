using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của Văn phòng số — nền tảng và Thiết lập chung (EO-01). Lane mới (Văn thư, Lịch họp…): thêm file partial riêng.
public partial class ShdOneErpDbContext
{
    public DbSet<EOfficeLegalEntitySetting> EOfficeLegalEntitySettings => Set<EOfficeLegalEntitySetting>();
}
