using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Communication;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Read-side Communication (B4 — migration 0095).</summary>
public class CommReadService : ICommReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public CommReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<CommBrandDto>> GetBrandsAsync(CancellationToken ct = default)
    {
        var rows = await _sp.ExecuteStoredProcedureListAsync<CommBrandDto>("sp_Comm_Brand_GetList", null, ct);
        foreach (var r in rows) r.RowVersion = r.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
        return rows;
    }

    public Task<IReadOnlyList<CommUnmatchedBrandCodeDto>> GetUnmatchedBrandCodesAsync(CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureListAsync<CommUnmatchedBrandCodeDto>("sp_Comm_Brand_GetUnmatchedCodes", null, ct);

    public async Task<IReadOnlyList<CommSenderIdentityDto>> GetSenderIdentitiesAsync(string? brandCode, CancellationToken ct = default)
    {
        var rows = await _sp.ExecuteStoredProcedureListAsync<CommSenderIdentityDto>("sp_Comm_SenderIdentity_GetList", new { BrandCode = brandCode }, ct);
        foreach (var r in rows) r.RowVersion = r.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
        return rows;
    }

    public Task<PagedResult<CommTemplateListItemDto>> GetTemplatesAsync(CommTemplateQuery q, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedurePagedAsync<CommTemplateListItemDto>("sp_Comm_Template_GetPaged", new
        {
            q.SearchTerm,
            q.Channel,
            q.BrandCode,
            q.MessageClass,
            q.Status,
            q.PendingApprovalOnly,
            PageNumber = q.PageNumber < 1 ? 1 : q.PageNumber,
            PageSize = q.PageSize < 1 ? 20 : q.PageSize
        }, cancellationToken: ct);

    public Task<CommTemplateDetailDto?> GetTemplateAsync(Guid id, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync<CommTemplateDetailDto?>("sp_Comm_Template_GetById", async reader =>
        {
            var head = await reader.ReadFirstOrDefaultAsync<CommTemplateDetailDto>();
            var versions = await reader.ReadListAsync<CommTemplateVersionDto>();
            if (head is null) return null;
            head.RowVersion = head.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
            head.Versions = versions.ToList();
            return head;
        }, new { Id = id }, ct);

    public Task<CommPreviewContextRow?> GetPreviewContextAsync(Guid? leadId, Guid? opportunityId, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureSingleAsync<CommPreviewContextRow>("sp_Comm_PreviewContext_Get",
            new { CurrentUserId = _currentUser.UserId, LeadId = leadId, OpportunityId = opportunityId }, ct);
}
