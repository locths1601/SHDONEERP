using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Documents;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc văn bản đi qua SP (migration 20261213_0213). Ai thấy văn bản nào tính trong SQL.</summary>
public sealed class OutgoingDocumentReader : IOutgoingDocumentReader
{
    private readonly ISpExecutor _sp;

    public OutgoingDocumentReader(ISpExecutor sp) => _sp = sp;

    public Task<PagedResult<OutgoingDocumentListItemDto>> GetPagedAsync(Guid userId, OutgoingDocumentQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<OutgoingDocumentListItemDto>("sp_EOffice_OutgoingDocument_GetPaged", new
        {
            CurrentUserId = userId,
            q.LegalEntityId,
            q.BookId,
            q.Status,
            q.Year,
            q.Urgency,
            q.DocumentTypeId,
            FromDate = q.FromDate?.ToDateTime(TimeOnly.MinValue),
            ToDate = q.ToDate?.ToDateTime(TimeOnly.MinValue),
            q.SearchTerm,
            q.Mine,
            q.SortOrder,
            PageNumber = Math.Max(1, q.PageNumber),
            PageSize = q.PageSize is < 1 or > 200 ? 25 : q.PageSize,
        }, cancellationToken: ct);

    public Task<OutgoingDocumentDto?> GetByIdAsync(Guid id, Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_EOffice_OutgoingDocument_GetById", async reader =>
        {
            var headers = await reader.ReadListAsync<OutgoingDocumentDto>();
            var logs = await reader.ReadListAsync<OutgoingDocumentLogDto>();
            var approvers = await reader.ReadListAsync<OutgoingApproverDto>();
            var recipients = await reader.ReadListAsync<OutgoingPersonDto>();
            var versions = await reader.ReadListAsync<OutgoingDocumentVersionDto>();
            var units = await reader.ReadListAsync<OutgoingRecipientUnitDto>();
            var dto = headers.FirstOrDefault();
            if (dto == null) return null;
            dto.Logs = logs.ToList();
            dto.Approvers = approvers.ToList();
            dto.Recipients = recipients.ToList();
            dto.Versions = versions.ToList();
            dto.RecipientUnits = units.ToList();
            return dto;
        }, new { Id = id, CurrentUserId = userId }, ct);

    public Task<OutgoingDocumentAccessRow?> GetAccessAsync(Guid id, Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<OutgoingDocumentAccessRow>("sp_EOffice_OutgoingDocument_GetAccess",
            new { Id = id, CurrentUserId = userId }, ct);

    public Task<IReadOnlyList<IncomingAssigneeCandidateDto>> SearchPeopleAsync(Guid legalEntityId, Guid userId, string role, string? search,
        CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<IncomingAssigneeCandidateDto>("sp_EOffice_OutgoingDocument_People_Search",
            new { LegalEntityId = legalEntityId, CurrentUserId = userId, Role = role, SearchTerm = search }, ct);

    public Task<IReadOnlyList<OutgoingOrgUnitOptionDto>> GetOrgUnitOptionsAsync(Guid legalEntityId, Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<OutgoingOrgUnitOptionDto>("sp_EOffice_OutgoingDocument_OrgUnitOptions",
            new { LegalEntityId = legalEntityId, CurrentUserId = userId }, ct);

    public Task<IReadOnlyList<OutgoingRecipientUnitMemberRow>> GetRecipientUnitMembersAsync(Guid legalEntityId, IReadOnlyCollection<Guid> orgUnitIds,
        DateOnly asOf, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<OutgoingRecipientUnitMemberRow>("sp_EOffice_OutgoingDocument_RecipientUnitMembers",
            new { LegalEntityId = legalEntityId, OrgUnitIds = System.Text.Json.JsonSerializer.Serialize(orgUnitIds), AsOfDate = asOf.ToDateTime(TimeOnly.MinValue) }, ct);
}
