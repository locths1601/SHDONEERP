using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Read-side SLA & phân bổ (migration 0092).</summary>
public class CrmSlaReadService : ICrmSlaReadService
{
    private readonly ISpExecutor _sp;
    private readonly ICurrentUser _currentUser;

    public CrmSlaReadService(ISpExecutor sp, ICurrentUser currentUser)
    {
        _sp = sp;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<CrmSlaPolicyDto>> GetPoliciesAsync(CancellationToken ct = default)
    {
        var rows = await _sp.ExecuteStoredProcedureListAsync<CrmSlaPolicyDto>("sp_Crm_SlaPolicy_GetList", null, ct);
        foreach (var r in rows) r.RowVersion = r.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
        // Mặc định trong code cho mức chưa có dòng DB (BR-CRM-004)
        var result = rows.ToList();
        foreach (var tier in new[] { "Hot", "Warm", "Cold" })
            if (!result.Any(r => r.BusinessUnitId == null && r.PriorityTier == tier))
                result.Add(new CrmSlaPolicyDto
                {
                    PriorityTier = tier, FirstResponseMinutes = CrmSlaDefaults.MinutesFor(tier), WarnAtPercents = string.Join(',', CrmSlaDefaults.WarnPercents),
                    ReclaimAfterMinutes = CrmSlaDefaults.ReclaimAfterMinutes, IsActive = true, IsDefaultInCode = true
                });
        return result;
    }

    public async Task<IReadOnlyList<CrmAssignmentPoolDto>> GetPoolsAsync(Guid? businessUnitId, CancellationToken ct = default)
    {
        var rows = await _sp.ExecuteStoredProcedureListAsync<CrmAssignmentPoolDto>("sp_Crm_AssignmentPool_GetList", new { BusinessUnitId = businessUnitId }, ct);
        foreach (var r in rows) r.RowVersion = r.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
        return rows;
    }

    public Task<CrmAssignmentPoolDto?> GetPoolAsync(Guid id, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureMultipleAsync<CrmAssignmentPoolDto?>("sp_Crm_AssignmentPool_GetById", async reader =>
        {
            var head = await reader.ReadFirstOrDefaultAsync<CrmAssignmentPoolDto>();
            var members = await reader.ReadListAsync<CrmAssignmentPoolMemberDto>();
            if (head is null) return null;
            head.RowVersion = head.RowVersionBytes is { Length: > 0 } b ? Convert.ToBase64String(b) : null;
            head.Members = members.ToList();
            return head;
        }, new { Id = id }, ct);

    public Task<IReadOnlyList<CrmSlaViolationRowDto>> GetViolationReportAsync(CrmSlaViolationReportQuery q, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureListAsync<CrmSlaViolationRowDto>("sp_Crm_SlaViolation_GetReport", new
        {
            CurrentUserId = _currentUser.UserId,
            q.BusinessUnitId,
            FromDate = q.FromDate?.Date,
            ToDate = q.ToDate?.Date
        }, ct);

    public Task<CrmLeadSlaDto?> GetLeadSlaAsync(Guid leadId, CancellationToken ct = default) =>
        _sp.ExecuteStoredProcedureSingleAsync<CrmLeadSlaDto>("sp_Crm_Lead_GetSla", new { CurrentUserId = _currentUser.UserId, LeadId = leadId }, ct);
}
