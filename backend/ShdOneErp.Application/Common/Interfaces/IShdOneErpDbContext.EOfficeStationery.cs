using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của Văn phòng số — Hành chính: văn phòng phẩm (EO-13, EO-14). Dòng đề nghị đi theo đề nghị (aggregate).
public partial interface IShdOneErpDbContext
{
    DbSet<EOfficeStationeryItem> EOfficeStationeryItems { get; }
    DbSet<EOfficeStationeryMovement> EOfficeStationeryMovements { get; }
    DbSet<EOfficeStationeryRequest> EOfficeStationeryRequests { get; }
    DbSet<EOfficeStationeryRequestLine> EOfficeStationeryRequestLines { get; }
}
