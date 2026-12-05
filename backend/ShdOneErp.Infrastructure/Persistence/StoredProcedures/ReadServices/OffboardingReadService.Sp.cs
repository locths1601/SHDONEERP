using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Offboarding;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Hồ sơ nghỉ việc / chuỗi duyệt qua Stored Procedures (migration 20261127_0066).</summary>
public class OffboardingReadService : IOffboardingReadService
{
    private readonly ISpExecutor _sp;

    public OffboardingReadService(ISpExecutor sp) => _sp = sp;

    public Task<PagedResult<OffboardingListItemDto>> GetPagedAsync(OffboardingListQuery q, Guid currentUserId, LegalEntityScope scope, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<OffboardingListItemDto>("sp_Hrm_Offboarding_GetPagedList", new
        {
            q.SearchTerm, q.LegalEntityId, q.Status, q.Channel, q.EmployeeId, q.OpenOnly,
            LastDayFrom = q.LastDayFrom?.Date, LastDayTo = q.LastDayTo?.Date,
            q.SortBy, q.SortOrder, PageNumber = Math.Max(1, q.PageNumber), PageSize = q.PageSize <= 0 ? 25 : Math.Min(q.PageSize, 200),
            CurrentUserId = currentUserId, ScopeAll = scope.All, ScopeLegalEntityIds = scope.IdsCsv,
        }, cancellationToken: ct);

    public Task<OffboardingCaseRow?> GetByIdAsync(Guid caseId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Hrm_Offboarding_GetById", async r =>
        {
            var row = await r.ReadFirstOrDefaultAsync<OffboardingCaseRow>();
            var steps = await r.ReadListAsync<ApprovalTaskRow>();
            if (row != null) row.Steps = steps.ToList();
            return row;
        }, new { Id = caseId }, ct);

    public Task<IReadOnlyList<OffboardingListItemDto>> GetInboxAsync(Guid currentUserId, string approvePermission, LegalEntityScope scope, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<OffboardingListItemDto>("sp_Hrm_Offboarding_GetInbox", new
        {
            CurrentUserId = currentUserId, ApprovePermission = approvePermission, ScopeAll = scope.All, ScopeLegalEntityIds = scope.IdsCsv,
        }, ct);

    public Task<MyOffboardingContextRow?> GetMyContextAsync(Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Hrm_Offboarding_GetMyContext", async r =>
        {
            var me = await r.ReadFirstOrDefaultAsync<MyOffboardingContextRow>();
            var employment = await r.ReadFirstOrDefaultAsync<EmploymentSnapshotDto>();
            var cases = await r.ReadListAsync<OffboardingListItemDto>();
            if (me == null) return null;
            me.Employment = employment;
            me.Cases = cases.ToList();
            return me;
        }, new { UserId = userId }, ct);

    public Task<IReadOnlyList<OffboardingReasonOptionDto>> GetReasonOptionsAsync(Guid legalEntityId, bool voluntaryOnly, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<OffboardingReasonOptionDto>("sp_Hrm_TerminationReason_GetOptions",
            new { LegalEntityId = legalEntityId, VoluntaryOnly = voluntaryOnly }, ct);

    private sealed class ChainHeaderRow
    {
        public Guid? Id { get; set; }
        public string ProcessCode { get; set; } = string.Empty;
        public Guid? LegalEntityId { get; set; }
        public string Name { get; set; } = string.Empty;
        public bool IsActive { get; set; }
        public byte[]? RowVersion { get; set; }
        public string? LegalEntityName { get; set; }
    }

    public Task<ApprovalChainDto?> GetChainAsync(string processCode, Guid? legalEntityId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync<ApprovalChainDto?>("sp_Hrm_ApprovalChain_GetEffective", async r =>
        {
            var h = await r.ReadFirstOrDefaultAsync<ChainHeaderRow>();
            var steps = await r.ReadListAsync<ApprovalChainStepDto>();
            if (h == null) return null;
            return new ApprovalChainDto
            {
                Id = h.Id, ProcessCode = processCode, LegalEntityId = h.LegalEntityId, LegalEntityName = h.LegalEntityName,
                Name = h.Name, IsActive = h.IsActive, Steps = steps.ToList(),
                RowVersionBase64 = h.RowVersion is { Length: > 0 } rv ? Convert.ToBase64String(rv) : null,
            };
        }, new { ProcessCode = processCode, LegalEntityId = legalEntityId }, ct);
}

/// <summary>Phỏng vấn nghỉ việc qua Stored Procedures (migration 20261127_0066).</summary>
public class ExitInterviewReadService : IExitInterviewReadService
{
    private readonly ISpExecutor _sp;

    public ExitInterviewReadService(ISpExecutor sp) => _sp = sp;

    public Task<PagedResult<ExitInterviewListItemDto>> GetPagedAsync(ExitInterviewListQuery q, Guid currentUserId, LegalEntityScope scope, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedurePagedAsync<ExitInterviewListItemDto>("sp_Hrm_ExitInterview_GetPagedList", new
        {
            q.SearchTerm, q.LegalEntityId, q.Status, DueFrom = q.DueFrom?.Date, DueTo = q.DueTo?.Date, q.OverdueOnly,
            q.SortBy, q.SortOrder, PageNumber = Math.Max(1, q.PageNumber), PageSize = q.PageSize <= 0 ? 25 : Math.Min(q.PageSize, 200),
            CurrentUserId = currentUserId, ScopeAll = scope.All, ScopeLegalEntityIds = scope.IdsCsv,
        }, cancellationToken: ct);

    public Task<ExitInterviewRow?> GetByIdAsync(Guid id, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<ExitInterviewRow>("sp_Hrm_ExitInterview_GetById", new { Id = id }, ct);

    public Task<IReadOnlyList<ExitInterviewRow>> GetByEmployeeUserAsync(Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<ExitInterviewRow>("sp_Hrm_ExitInterview_GetByEmployeeUser", new { UserId = userId }, ct);

    public Task<ExitInterviewReportDto> GetReportAsync(DateTime from, DateTime to, Guid? legalEntityId, Guid? reasonGroupId, Guid currentUserId,
        LegalEntityScope scope, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_Hrm_ExitInterview_GetReport", async r => new ExitInterviewReportDto
        {
            Summary = await r.ReadFirstOrDefaultAsync<ExitReportSummaryRow>() ?? new ExitReportSummaryRow(),
            TerminationReasons = (await r.ReadListAsync<ExitReportCountRow>()).ToList(),
            ReasonGroups = (await r.ReadListAsync<ExitReportCountRow>()).ToList(),
            PrimaryReasons = (await r.ReadListAsync<ExitReportCountRow>()).ToList(),
            Metrics = (await r.ReadListAsync<ExitReportMetricRow>()).ToList(),
        }, new
        {
            From = from.Date, To = to.Date, LegalEntityId = legalEntityId, ReasonGroupId = reasonGroupId,
            CurrentUserId = currentUserId, ScopeAll = scope.All, ScopeLegalEntityIds = scope.IdsCsv,
        }, ct);

    private sealed class QuestionRow : ExitInterviewTemplateQuestionDto
    {
        public Guid TemplateId { get; set; }
    }

    public Task<IReadOnlyList<ExitInterviewTemplateDto>> GetTemplatesAsync(CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync<IReadOnlyList<ExitInterviewTemplateDto>>("sp_Hrm_ExitInterviewTemplate_GetList", async r =>
        {
            var templates = await r.ReadListAsync<ExitInterviewTemplateDto>();
            var questions = await r.ReadListAsync<QuestionRow>();
            foreach (var t in templates)
                t.Questions = questions.Where(q => q.TemplateId == t.Id).Select(q => new ExitInterviewTemplateQuestionDto
                {
                    FieldCode = q.FieldCode, Label = q.Label, ControlType = q.ControlType, Required = q.Required, CatalogId = q.CatalogId,
                    CatalogName = q.CatalogName, DisplayOrder = q.DisplayOrder, MetricCode = q.MetricCode,
                }).ToList();
            return templates;
        }, null, ct);

    public Task<IReadOnlyList<ExitInterviewMetricDto>> GetMetricsAsync(CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<ExitInterviewMetricDto>("sp_Hrm_ExitInterviewMetric_GetList", null, ct);

    public Task<IReadOnlyList<ExitInterviewChoiceCatalogDto>> GetChoiceCatalogsAsync(CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<ExitInterviewChoiceCatalogDto>("sp_Hrm_ExitInterview_GetChoiceCatalogs", null, ct);
}
