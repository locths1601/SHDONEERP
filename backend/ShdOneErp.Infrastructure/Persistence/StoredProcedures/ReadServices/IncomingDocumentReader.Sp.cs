using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Documents;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc văn bản đến qua SP (migration 20261213_0211, 0212, 20261218_0221). Ai thấy văn bản nào tính trong SQL.</summary>
public sealed class IncomingDocumentReader : IIncomingDocumentReader
{
    private readonly ISpExecutor _sp;

    public IncomingDocumentReader(ISpExecutor sp) => _sp = sp;

    public Task<PagedResult<IncomingDocumentListItemDto>> GetPagedAsync(Guid userId, IncomingDocumentQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<IncomingDocumentListItemDto>("sp_EOffice_IncomingDocument_GetPaged", new
        {
            CurrentUserId = userId,
            q.LegalEntityId,
            q.BookId,
            q.Year,
            q.Status,
            q.Urgency,
            q.DocumentTypeId,
            FromDate = q.FromDate?.ToDateTime(TimeOnly.MinValue),
            ToDate = q.ToDate?.ToDateTime(TimeOnly.MinValue),
            q.SearchTerm,
            q.Mine,
            q.HandlerUserId,
            q.IssuingAuthority,
            q.SortBy,
            q.SortOrder,
            PageNumber = Math.Max(1, q.PageNumber),
            PageSize = q.PageSize is < 1 or > 200 ? 25 : q.PageSize,
        }, cancellationToken: ct);

    public Task<IncomingDocumentDto?> GetByIdAsync(Guid id, Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_EOffice_IncomingDocument_GetById", async reader =>
        {
            var headers = await reader.ReadListAsync<IncomingDocumentDto>();
            var logs = await reader.ReadListAsync<IncomingDocumentLogDto>();
            var assignments = await reader.ReadListAsync<IncomingAssignmentDto>();
            var coordinators = await reader.ReadListAsync<IncomingAssignmentPersonDto>();
            var dto = headers.FirstOrDefault();
            if (dto == null) return null;
            dto.Logs = logs.ToList();
            foreach (var a in assignments)
                a.Coordinators = coordinators.Where(c => c.AssignmentId == a.Id).ToList();
            dto.Assignments = assignments.ToList();
            return dto;
        }, new { Id = id, CurrentUserId = userId }, ct);

    public Task<IReadOnlyList<IncomingDocumentDuplicateDto>> FindDuplicatesAsync(Guid userId, Guid legalEntityId, int year, string symbolKey,
        string authorityKey, Guid? excludeId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<IncomingDocumentDuplicateDto>("sp_EOffice_IncomingDocument_FindDuplicates", new
        {
            CurrentUserId = userId, LegalEntityId = legalEntityId, Year = year, SymbolKey = symbolKey, AuthorityKey = authorityKey, ExcludeId = excludeId,
        }, ct);

    public Task<IncomingDocumentAccessRow?> GetAccessAsync(Guid id, Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<IncomingDocumentAccessRow>("sp_EOffice_IncomingDocument_GetAccess",
            new { Id = id, CurrentUserId = userId }, ct);

    public Task<IReadOnlyList<IncomingAssigneeCandidateDto>> SearchAssigneesAsync(Guid documentId, Guid userId, string? search, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<IncomingAssigneeCandidateDto>("sp_EOffice_IncomingDocument_Assignee_Search",
            new { DocumentId = documentId, CurrentUserId = userId, SearchTerm = search }, ct);

    public Task<IReadOnlyList<IncomingAssigneeCandidateDto>> GetHandlersAsync(Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<IncomingAssigneeCandidateDto>("sp_EOffice_IncomingDocument_Handler_GetList",
            new { CurrentUserId = userId }, ct);
}
