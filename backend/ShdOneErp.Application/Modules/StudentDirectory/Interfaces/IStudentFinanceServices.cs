using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;

namespace ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

/// <summary>Read-side tài chính bảo lãnh, invoice và danh sách file xuất — 100% Stored Procedure.</summary>
public interface IStudentFinanceReadService
{
    Task<IReadOnlyList<StudentSponsorshipFileDto>> GetSponsorshipsAsync(Guid partyId, CancellationToken cancellationToken = default);

    Task<StudentInvoiceListResultDto> GetInvoicesAsync(StudentInvoiceQuery query, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<StudentChecklistExportFileDto>> GetExportFilesAsync(
        Guid? partyId, Guid? itemId, string? stageCode, bool passedOnly, CancellationToken cancellationToken = default);
}

/// <summary>Ghi tài chính bảo lãnh (G20/G06) và invoice học phí trường (G25).</summary>
public interface IStudentFinanceWriteService
{
    Task<Result<Guid>> SaveSponsorshipAsync(Guid partyId, string purpose, SaveStudentSponsorshipRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> DeleteSponsorshipAsync(Guid partyId, string purpose, CancellationToken cancellationToken = default);
    Task<Result<Guid>> AttachSponsorshipDocumentAsync(Guid partyId, string purpose, IStudentDocumentUpload file, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateInvoiceAsync(Guid partyId, SaveStudentInvoiceRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> UpdateInvoiceAsync(Guid invoiceId, SaveStudentInvoiceRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> ChangeInvoiceStatusAsync(Guid invoiceId, ChangeStudentInvoiceStatusRequest request, CancellationToken cancellationToken = default);
    Task<Result<Guid>> DeleteInvoiceAsync(Guid invoiceId, CancellationToken cancellationToken = default);
    /// <param name="kind">invoice | payment-proof</param>
    Task<Result<Guid>> AttachInvoiceDocumentAsync(Guid invoiceId, string kind, IStudentDocumentUpload file, CancellationToken cancellationToken = default);
}

/// <summary>Tải bản scan với tên file chuẩn Phụ lục 4A và đóng gói ZIP theo học viên (G21).</summary>
public interface IStudentDossierExportService
{
    Task<Result<StudentDossierFileResult>> GetItemFileAsync(Guid itemId, CancellationToken cancellationToken = default);
    Task<Result<StudentDossierFileResult>> BuildZipAsync(Guid partyId, string? stageCode, bool passedOnly, CancellationToken cancellationToken = default);
}
