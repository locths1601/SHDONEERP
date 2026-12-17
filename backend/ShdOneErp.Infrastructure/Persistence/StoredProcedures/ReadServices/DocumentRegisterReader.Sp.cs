using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Documents;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Ô đếm và dữ liệu sổ văn bản qua SP (migration 20261213_0215). Ai thấy văn bản nào tính trong SQL.</summary>
public sealed class DocumentRegisterReader : IDocumentRegisterReader
{
    private readonly ISpExecutor _sp;

    public DocumentRegisterReader(ISpExecutor sp) => _sp = sp;

    private static DateTime? D(DateOnly? d) => d?.ToDateTime(TimeOnly.MinValue);

    public Task<IReadOnlyList<DocumentStatusCountDto>> GetIncomingStatusCountsAsync(Guid userId, IncomingDocumentQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<DocumentStatusCountDto>("sp_EOffice_IncomingDocument_StatusCounts", new
        {
            CurrentUserId = userId,
            q.LegalEntityId,
            q.BookId,
            q.Year,
            q.Urgency,
            q.DocumentTypeId,
            FromDate = D(q.FromDate),
            ToDate = D(q.ToDate),
            q.SearchTerm,
            q.Mine,
            q.HandlerUserId,
            q.IssuingAuthority,
        }, ct);

    public Task<IReadOnlyList<DocumentStatusCountDto>> GetOutgoingStatusCountsAsync(Guid userId, OutgoingDocumentQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<DocumentStatusCountDto>("sp_EOffice_OutgoingDocument_StatusCounts", new
        {
            CurrentUserId = userId,
            q.LegalEntityId,
            q.BookId,
            q.Year,
            q.Urgency,
            q.DocumentTypeId,
            FromDate = D(q.FromDate),
            ToDate = D(q.ToDate),
            q.SearchTerm,
            q.Mine,
        }, ct);

    public Task<IReadOnlyList<IncomingRegisterRowDto>> GetIncomingRegisterAsync(Guid userId, Guid bookId, DateOnly from, DateOnly to, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<IncomingRegisterRowDto>("sp_EOffice_IncomingDocument_Register", new
        {
            CurrentUserId = userId,
            BookId = bookId,
            FromDate = D(from),
            ToDate = D(to),
        }, ct);

    public Task<IReadOnlyList<OutgoingRegisterRowDto>> GetOutgoingRegisterAsync(Guid userId, Guid bookId, DateOnly from, DateOnly to, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<OutgoingRegisterRowDto>("sp_EOffice_OutgoingDocument_Register", new
        {
            CurrentUserId = userId,
            BookId = bookId,
            FromDate = D(from),
            ToDate = D(to),
        }, ct);
}
