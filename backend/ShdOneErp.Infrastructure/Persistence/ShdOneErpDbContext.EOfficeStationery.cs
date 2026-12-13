using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của Văn phòng số — Hành chính: văn phòng phẩm (EO-13, EO-14).
public partial class ShdOneErpDbContext
{
    public DbSet<EOfficeStationeryItem> EOfficeStationeryItems => Set<EOfficeStationeryItem>();
    public DbSet<EOfficeStationeryMovement> EOfficeStationeryMovements => Set<EOfficeStationeryMovement>();
    public DbSet<EOfficeStationeryRequest> EOfficeStationeryRequests => Set<EOfficeStationeryRequest>();
    public DbSet<EOfficeStationeryRequestLine> EOfficeStationeryRequestLines => Set<EOfficeStationeryRequestLine>();
}
