using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Common.Interfaces;

// DbSet của Văn phòng số — Văn thư (EO-02..08).
public partial interface IShdOneErpDbContext
{
    DbSet<EOfficeDocumentType> EOfficeDocumentTypes { get; }
    DbSet<EOfficeDocumentBook> EOfficeDocumentBooks { get; }
    DbSet<EOfficeDocumentBookCounter> EOfficeDocumentBookCounters { get; }
    DbSet<EOfficeIncomingDocument> EOfficeIncomingDocuments { get; }
    DbSet<EOfficeIncomingDocumentLog> EOfficeIncomingDocumentLogs { get; }
    DbSet<EOfficeIncomingDocumentAssignment> EOfficeIncomingDocumentAssignments { get; }
    DbSet<EOfficeIncomingDocumentCoordinator> EOfficeIncomingDocumentCoordinators { get; }
    DbSet<EOfficeIncomingDocumentReminder> EOfficeIncomingDocumentReminders { get; }
    DbSet<EOfficeOutgoingDocument> EOfficeOutgoingDocuments { get; }
    DbSet<EOfficeOutgoingDocumentApprover> EOfficeOutgoingDocumentApprovers { get; }
    DbSet<EOfficeOutgoingDocumentRecipient> EOfficeOutgoingDocumentRecipients { get; }
    DbSet<EOfficeOutgoingDocumentRecipientUnit> EOfficeOutgoingDocumentRecipientUnits { get; }
    DbSet<EOfficeOutgoingDocumentVersion> EOfficeOutgoingDocumentVersions { get; }
    DbSet<EOfficeOutgoingDocumentLog> EOfficeOutgoingDocumentLogs { get; }
}
