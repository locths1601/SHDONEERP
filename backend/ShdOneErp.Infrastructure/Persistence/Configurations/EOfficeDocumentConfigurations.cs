using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Infrastructure.Persistence.Configurations;

// Văn thư — thiết lập (EO-02): bảng tạo ở migration 20261213_0210.

public class EOfficeDocumentTypeConfiguration : IEntityTypeConfiguration<EOfficeDocumentType>
{
    public void Configure(EntityTypeBuilder<EOfficeDocumentType> builder)
    {
        builder.ToTable("EOffice_DocumentTypes");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Code).HasMaxLength(EOfficeDocumentType.CodeMaxLength).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(EOfficeDocumentType.NameMaxLength).IsRequired();
        builder.Property(x => x.Abbreviation).HasMaxLength(EOfficeDocumentType.AbbreviationMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => x.Code).IsUnique();
    }
}

public class EOfficeDocumentBookConfiguration : IEntityTypeConfiguration<EOfficeDocumentBook>
{
    public void Configure(EntityTypeBuilder<EOfficeDocumentBook> builder)
    {
        builder.ToTable("EOffice_DocumentBooks");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Code).HasMaxLength(EOfficeDocumentBook.CodeMaxLength).IsRequired();
        builder.Property(x => x.Name).HasMaxLength(EOfficeDocumentBook.NameMaxLength).IsRequired();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.LegalEntityId, x.Code }).IsUnique();
        builder.HasIndex(x => new { x.LegalEntityId, x.Kind }).IsUnique().HasFilter("[IsDefault] = 1");
    }
}

// Văn bản đến (EO-03): bảng tạo ở migration 20261213_0211.

public class EOfficeDocumentBookCounterConfiguration : IEntityTypeConfiguration<EOfficeDocumentBookCounter>
{
    public void Configure(EntityTypeBuilder<EOfficeDocumentBookCounter> builder)
    {
        builder.ToTable("EOffice_DocumentBookCounters");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.BookId, x.Year }).IsUnique();
        builder.HasOne<EOfficeDocumentBook>().WithMany().HasForeignKey(x => x.BookId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EOfficeIncomingDocumentConfiguration : IEntityTypeConfiguration<EOfficeIncomingDocument>
{
    public void Configure(EntityTypeBuilder<EOfficeIncomingDocument> builder)
    {
        builder.ToTable("EOffice_IncomingDocuments");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Symbol).HasMaxLength(EOfficeIncomingDocument.SymbolMaxLength).IsRequired();
        builder.Property(x => x.SymbolKey).HasMaxLength(EOfficeIncomingDocument.SymbolMaxLength).IsRequired();
        builder.Property(x => x.Summary).HasMaxLength(EOfficeIncomingDocument.SummaryMaxLength).IsRequired();
        builder.Property(x => x.IssuingAuthority).HasMaxLength(EOfficeIncomingDocument.AuthorityMaxLength).IsRequired();
        builder.Property(x => x.AuthorityKey).HasMaxLength(EOfficeIncomingDocument.AuthorityMaxLength).IsRequired();
        builder.Property(x => x.SignerName).HasMaxLength(EOfficeIncomingDocument.SignerMaxLength);
        builder.Property(x => x.Urgency).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Confidentiality).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired();
        builder.Property(x => x.ResultNote).HasMaxLength(EOfficeIncomingDocument.ResultNoteMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.BookId, x.Year, x.IncomingNumber }).IsUnique();
        builder.HasIndex(x => new { x.LegalEntityId, x.Year, x.SymbolKey });
    }
}

public class EOfficeIncomingDocumentLogConfiguration : IEntityTypeConfiguration<EOfficeIncomingDocumentLog>
{
    public void Configure(EntityTypeBuilder<EOfficeIncomingDocumentLog> builder)
    {
        builder.ToTable("EOffice_IncomingDocumentLogs");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Action).HasMaxLength(30).IsRequired();
        builder.Property(x => x.Note).HasMaxLength(EOfficeIncomingDocumentLog.NoteMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => x.DocumentId);
        // Khai báo khoá ngoại để EF ghi văn bản trước dòng lịch sử khi lưu cùng một lần (FK_EOffice_IncomingDocumentLogs_Document).
        builder.HasOne<EOfficeIncomingDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EOfficeIncomingDocumentAssignmentConfiguration : IEntityTypeConfiguration<EOfficeIncomingDocumentAssignment>
{
    public void Configure(EntityTypeBuilder<EOfficeIncomingDocumentAssignment> builder)
    {
        builder.ToTable("EOffice_IncomingDocumentAssignments");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Direction).HasMaxLength(EOfficeIncomingDocumentAssignment.DirectionMaxLength);
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => x.DocumentId);
        builder.HasOne<EOfficeIncomingDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
        builder.HasOne<EOfficeIncomingDocumentAssignment>().WithMany().HasForeignKey(x => x.ParentAssignmentId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EOfficeIncomingDocumentCoordinatorConfiguration : IEntityTypeConfiguration<EOfficeIncomingDocumentCoordinator>
{
    public void Configure(EntityTypeBuilder<EOfficeIncomingDocumentCoordinator> builder)
    {
        builder.ToTable("EOffice_IncomingDocumentCoordinators");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.AssignmentId, x.UserId }).IsUnique();
        builder.HasOne<EOfficeIncomingDocumentAssignment>().WithMany().HasForeignKey(x => x.AssignmentId).OnDelete(DeleteBehavior.Restrict);
    }
}

// ------------------------------------------------------------------ Văn bản đi (EO-05)

public class EOfficeOutgoingDocumentConfiguration : IEntityTypeConfiguration<EOfficeOutgoingDocument>
{
    public void Configure(EntityTypeBuilder<EOfficeOutgoingDocument> builder)
    {
        builder.ToTable("EOffice_OutgoingDocuments");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Summary).HasMaxLength(EOfficeOutgoingDocument.SummaryMaxLength).IsRequired();
        builder.Property(x => x.Content).HasMaxLength(EOfficeOutgoingDocument.ContentMaxLength);
        builder.Property(x => x.ExternalRecipients).HasMaxLength(EOfficeOutgoingDocument.ExternalRecipientsMaxLength);
        builder.Property(x => x.Symbol).HasMaxLength(50);
        builder.Property(x => x.Urgency).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Confidentiality).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Status).HasMaxLength(30).IsRequired();
        builder.Ignore(x => x.IsEditable);
        builder.Ignore(x => x.DomainEvents);
    }
}

public class EOfficeOutgoingDocumentApproverConfiguration : IEntityTypeConfiguration<EOfficeOutgoingDocumentApprover>
{
    public void Configure(EntityTypeBuilder<EOfficeOutgoingDocumentApprover> builder)
    {
        builder.ToTable("EOffice_OutgoingDocumentApprovers");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Status).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Comment).HasMaxLength(EOfficeOutgoingDocumentApprover.CommentMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.DocumentId, x.Round, x.StepOrder }).IsUnique();
        builder.HasOne<EOfficeOutgoingDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EOfficeOutgoingDocumentRecipientConfiguration : IEntityTypeConfiguration<EOfficeOutgoingDocumentRecipient>
{
    public void Configure(EntityTypeBuilder<EOfficeOutgoingDocumentRecipient> builder)
    {
        builder.ToTable("EOffice_OutgoingDocumentRecipients");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.DocumentId, x.UserId }).IsUnique();
        builder.HasOne<EOfficeOutgoingDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EOfficeOutgoingDocumentVersionConfiguration : IEntityTypeConfiguration<EOfficeOutgoingDocumentVersion>
{
    public void Configure(EntityTypeBuilder<EOfficeOutgoingDocumentVersion> builder)
    {
        builder.ToTable("EOffice_OutgoingDocumentVersions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.SnapshotJson).IsRequired();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.DocumentId, x.Round }).IsUnique();
        builder.HasOne<EOfficeOutgoingDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EOfficeOutgoingDocumentLogConfiguration : IEntityTypeConfiguration<EOfficeOutgoingDocumentLog>
{
    public void Configure(EntityTypeBuilder<EOfficeOutgoingDocumentLog> builder)
    {
        builder.ToTable("EOffice_OutgoingDocumentLogs");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Property(x => x.Action).HasMaxLength(30).IsRequired();
        builder.Property(x => x.Note).HasMaxLength(EOfficeOutgoingDocumentLog.NoteMaxLength);
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => x.DocumentId);
        builder.HasOne<EOfficeOutgoingDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
    }
}

public class EOfficeIncomingDocumentReminderConfiguration : IEntityTypeConfiguration<EOfficeIncomingDocumentReminder>
{
    public void Configure(EntityTypeBuilder<EOfficeIncomingDocumentReminder> builder)
    {
        builder.ToTable("EOffice_IncomingDocumentReminders");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => new { x.DocumentId, x.Kind, x.DueDate }).IsUnique().HasDatabaseName("UX_EOffice_IncomingDocumentReminders_DocKindDue");
        builder.HasOne<EOfficeIncomingDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Cascade);
        builder.Ignore(x => x.DomainEvents);
    }
}

public class EOfficeOutgoingDocumentRecipientUnitConfiguration : IEntityTypeConfiguration<EOfficeOutgoingDocumentRecipientUnit>
{
    public void Configure(EntityTypeBuilder<EOfficeOutgoingDocumentRecipientUnit> builder)
    {
        builder.ToTable("EOffice_OutgoingDocumentRecipientUnits");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).ValueGeneratedNever();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.Ignore(x => x.DomainEvents);
        builder.HasIndex(x => new { x.DocumentId, x.OrgUnitId }).IsUnique();
        builder.HasOne<EOfficeOutgoingDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
    }
}
