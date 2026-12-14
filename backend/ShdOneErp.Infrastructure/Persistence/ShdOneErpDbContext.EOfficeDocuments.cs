using Microsoft.EntityFrameworkCore;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence;

// DbSet của Văn phòng số — Văn thư (EO-02..08).
public partial class ShdOneErpDbContext
{
    public DbSet<EOfficeDocumentType> EOfficeDocumentTypes => Set<EOfficeDocumentType>();
    public DbSet<EOfficeDocumentBook> EOfficeDocumentBooks => Set<EOfficeDocumentBook>();
    public DbSet<EOfficeDocumentBookCounter> EOfficeDocumentBookCounters => Set<EOfficeDocumentBookCounter>();
    public DbSet<EOfficeIncomingDocument> EOfficeIncomingDocuments => Set<EOfficeIncomingDocument>();
    public DbSet<EOfficeIncomingDocumentLog> EOfficeIncomingDocumentLogs => Set<EOfficeIncomingDocumentLog>();
    public DbSet<EOfficeIncomingDocumentAssignment> EOfficeIncomingDocumentAssignments => Set<EOfficeIncomingDocumentAssignment>();
    public DbSet<EOfficeIncomingDocumentCoordinator> EOfficeIncomingDocumentCoordinators => Set<EOfficeIncomingDocumentCoordinator>();
    public DbSet<EOfficeIncomingDocumentReminder> EOfficeIncomingDocumentReminders => Set<EOfficeIncomingDocumentReminder>();
    public DbSet<EOfficeOutgoingDocument> EOfficeOutgoingDocuments => Set<EOfficeOutgoingDocument>();
    public DbSet<EOfficeOutgoingDocumentApprover> EOfficeOutgoingDocumentApprovers => Set<EOfficeOutgoingDocumentApprover>();
    public DbSet<EOfficeOutgoingDocumentRecipient> EOfficeOutgoingDocumentRecipients => Set<EOfficeOutgoingDocumentRecipient>();
    public DbSet<EOfficeOutgoingDocumentRecipientUnit> EOfficeOutgoingDocumentRecipientUnits => Set<EOfficeOutgoingDocumentRecipientUnit>();
    public DbSet<EOfficeOutgoingDocumentVersion> EOfficeOutgoingDocumentVersions => Set<EOfficeOutgoingDocumentVersion>();
    public DbSet<EOfficeOutgoingDocumentLog> EOfficeOutgoingDocumentLogs => Set<EOfficeOutgoingDocumentLog>();
}
