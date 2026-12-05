using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Offboarding;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Infrastructure.Persistence;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Bản đọc bằng EF cho test (InMemory / cùng giao dịch SQL) — mô phỏng các SP của migration 20261127_0066 để test luồng nghiệp vụ.
/// Bản thật (SP) được kiểm ở test tích hợp SQL Server.
/// </summary>
public sealed class EfOffboardingReadService : IOffboardingReadService
{
    private readonly ShdOneErpDbContext _c;
    public EfOffboardingReadService(ShdOneErpDbContext context) => _c = context;
    private static DateTime Today => DateTime.UtcNow.Date;

    public async Task<PagedResult<OffboardingListItemDto>> GetPagedAsync(OffboardingListQuery q, Guid currentUserId, LegalEntityScope scope, CancellationToken ct = default)
    {
        var cases = await _c.OffboardingCases.AsNoTracking().ToListAsync(ct);
        var rows = (await ItemsAsync(cases, ct)).Where(i => scope.Allows(i.LegalEntityId))
            .Where(i => q.LegalEntityId == null || i.LegalEntityId == q.LegalEntityId)
            .Where(i => string.IsNullOrEmpty(q.Status) || i.Status == q.Status)
            .Where(i => string.IsNullOrEmpty(q.Channel) || i.Channel == q.Channel)
            .Where(i => q.EmployeeId == null || i.EmployeeId == q.EmployeeId)
            .Where(i => !q.OpenOnly || OffboardingStatuses.Open.Contains(i.Status))
            .Where(i => q.LastDayFrom == null || i.LastDay >= q.LastDayFrom.Value.Date)
            .Where(i => q.LastDayTo == null || i.LastDay <= q.LastDayTo.Value.Date)
            .Where(i => string.IsNullOrWhiteSpace(q.SearchTerm) || i.EmployeeName.Contains(q.SearchTerm, StringComparison.OrdinalIgnoreCase)
                        || i.EmployeeCode.Contains(q.SearchTerm, StringComparison.OrdinalIgnoreCase) || i.CaseNumber.Contains(q.SearchTerm, StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(i => i.CreatedAtUtc).ToList();
        var size = q.PageSize <= 0 ? 25 : q.PageSize;
        var page = Math.Max(1, q.PageNumber);
        return new PagedResult<OffboardingListItemDto>(rows.Skip((page - 1) * size).Take(size).ToList(), page, size, rows.Count);
    }

    public async Task<OffboardingCaseRow?> GetByIdAsync(Guid caseId, CancellationToken ct = default)
    {
        var c = await _c.OffboardingCases.AsNoTracking().FirstOrDefaultAsync(x => x.Id == caseId, ct);
        if (c == null) return null;
        var s = await SnapshotAsync(c.EmploymentId, ct);
        var reason = await _c.TerminationReasons.AsNoTracking().FirstAsync(r => r.Id == c.TerminationReasonId, ct);
        var group = await _c.TerminationReasonGroups.AsNoTracking().FirstAsync(g => g.Id == reason.GroupId, ct);
        var tasks = await _c.ApprovalTasks.AsNoTracking().Where(t => t.ProcessCode == OffboardingCase.ProcessCode && t.EntityId == c.Id).OrderBy(t => t.StepNo).ToListAsync(ct);
        var names = await _c.Users.AsNoTracking().ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
        var ei = await _c.ExitInterviews.AsNoTracking().FirstOrDefaultAsync(x => x.OffboardingCaseId == c.Id, ct);
        return new OffboardingCaseRow
        {
            Id = c.Id, CaseNumber = c.CaseNumber, EmployeeId = c.EmployeeId, EmploymentId = c.EmploymentId, EmployeeCode = s.EmployeeCode,
            EmployeeName = s.EmployeeName, EmployeeUserId = s.EmployeeUserId, PositionName = s.PositionName, Department = s.Department,
            LegalEntityId = c.LegalEntityId, LegalEntityName = s.LegalEntityName, ManagerName = s.ManagerName, JoinedDate = s.JoinedDate,
            CurrentContractTypeName = s.CurrentContractTypeName, CurrentContractTo = s.CurrentContractTo,
            Channel = c.Channel, Status = c.Status, SubmittedDate = c.SubmittedDate, RequestedLastDay = c.RequestedLastDay, ApprovedLastDay = c.ApprovedLastDay,
            TerminationReasonId = c.TerminationReasonId, ReasonName = reason.Name, ReasonGroupName = group.Name, ReasonNote = c.ReasonNote,
            RehireEligible = c.RehireEligible, ExitInterviewRequired = c.ExitInterviewRequired, ExitInterviewWaiverReason = c.ExitInterviewWaiverReason,
            AccountLockMode = c.AccountLockMode, AccountLockedAtUtc = c.AccountLockedAtUtc, LetterFileName = c.LetterFileName, CurrentStepNo = c.CurrentStepNo,
            CreatedByName = c.CreatedByUserId.HasValue ? names.GetValueOrDefault(c.CreatedByUserId.Value) : null, CreatedAtUtc = c.CreatedAtUtc,
            SubmittedAtUtc = c.SubmittedAtUtc, DecisionComment = c.DecisionComment, CancelReason = c.CancelReason, UndoJson = c.UndoJson, RowVersion = c.RowVersion,
            ExitInterviewId = ei?.Id, ExitInterviewStatus = ei?.Status, ExitInterviewDueDate = ei?.DueDate,
            Steps = tasks.Select(t => new ApprovalTaskRow
            {
                Id = t.Id, StepNo = t.StepNo, StepName = t.StepName, ApproverType = t.ApproverType, ApproverDisplay = t.ApproverDisplay,
                ApproverUserId = t.ApproverUserId, ApproverPermission = t.ApproverPermission, Status = t.Status, CanAdjustOutcome = t.CanAdjustOutcome,
                ActivatedAtUtc = t.ActivatedAtUtc, DueAtUtc = t.DueAtUtc, DecidedByUserId = t.DecidedByUserId,
                DecidedByName = t.DecidedByUserId.HasValue ? names.GetValueOrDefault(t.DecidedByUserId.Value) : null,
                DecidedAtUtc = t.DecidedAtUtc, Comment = t.Comment, Note = t.Note,
            }).ToList(),
        };
    }

    public async Task<IReadOnlyList<OffboardingListItemDto>> GetInboxAsync(Guid currentUserId, string approvePermission, LegalEntityScope scope, CancellationToken ct = default)
    {
        var tasks = await _c.ApprovalTasks.AsNoTracking().Where(t => t.ProcessCode == OffboardingCase.ProcessCode && t.Status == ApprovalTaskStatuses.Pending).ToListAsync(ct);
        var ids = tasks.Where(t => t.ApproverUserId == currentUserId
                                   || (t.ApproverUserId == null && (t.ApproverPermission ?? approvePermission) == approvePermission && scope.Allows(t.LegalEntityId)))
            .Select(t => t.EntityId).ToHashSet();
        var cases = await _c.OffboardingCases.AsNoTracking().Where(c => ids.Contains(c.Id) && c.Status == OffboardingStatuses.InApproval).ToListAsync(ct);
        var items = await ItemsAsync(cases, ct);
        var mine = await _c.Employees.AsNoTracking().Where(e => e.UserId == currentUserId).Select(e => e.Id).ToListAsync(ct);
        return items.Where(i => !mine.Contains(i.EmployeeId)).ToList();
    }

    public async Task<MyOffboardingContextRow?> GetMyContextAsync(Guid userId, CancellationToken ct = default)
    {
        var e = await _c.Employees.AsNoTracking().Where(x => x.UserId == userId && !x.IsDeleted).OrderBy(x => x.CreatedAtUtc).FirstOrDefaultAsync(ct);
        if (e == null) return null;
        var employment = await _c.Employments.AsNoTracking().Where(m => m.EmployeeId == e.Id && EmploymentStatuses.Effective.Contains(m.Status))
            .OrderByDescending(m => m.IsPrimary).ThenByDescending(m => m.StartDate).FirstOrDefaultAsync(ct);
        var cases = await _c.OffboardingCases.AsNoTracking().Where(c => c.EmployeeId == e.Id).ToListAsync(ct);
        return new MyOffboardingContextRow
        {
            EmployeeId = e.Id, EmployeeCode = e.EmployeeCode, EmployeeName = await NameAsync(e.Id, ct),
            Employment = employment == null ? null : await SnapshotAsync(employment.Id, ct),
            Cases = (await ItemsAsync(cases, ct)).OrderByDescending(i => i.CreatedAtUtc).ToList(),
        };
    }

    public async Task<IReadOnlyList<OffboardingReasonOptionDto>> GetReasonOptionsAsync(Guid legalEntityId, bool voluntaryOnly, CancellationToken ct = default)
        => await (from reason in _c.TerminationReasons.AsNoTracking()
                  join g in _c.TerminationReasonGroups.AsNoTracking() on reason.GroupId equals g.Id
                  where reason.IsActive && g.IsActive && (reason.LegalEntityId == null || reason.LegalEntityId == legalEntityId)
                        && (!voluntaryOnly || g.Nature == "Voluntary")
                  orderby g.SortOrder, reason.SortOrder
                  select new OffboardingReasonOptionDto
                  {
                      Id = reason.Id, Code = reason.Code, Name = reason.Name, GroupId = g.Id, GroupName = g.Name, Nature = g.Nature,
                      DefaultRehireEligible = reason.DefaultRehireEligible, RequiresExitInterview = reason.RequiresExitInterview,
                  }).ToListAsync(ct);

    public async Task<ApprovalChainDto?> GetChainAsync(string processCode, Guid? legalEntityId, CancellationToken ct = default)
    {
        var chain = (legalEntityId.HasValue
                        ? await _c.ApprovalChains.AsNoTracking().Include(x => x.Steps).FirstOrDefaultAsync(x => x.ProcessCode == processCode && x.LegalEntityId == legalEntityId, ct)
                        : null)
                    ?? await _c.ApprovalChains.AsNoTracking().Include(x => x.Steps).FirstOrDefaultAsync(x => x.ProcessCode == processCode && x.LegalEntityId == null, ct);
        var leName = legalEntityId.HasValue ? await _c.LegalEntities.AsNoTracking().Where(l => l.Id == legalEntityId).Select(l => l.Name).FirstOrDefaultAsync(ct) : null;
        if (chain == null) return new ApprovalChainDto { ProcessCode = processCode, LegalEntityName = leName };
        return new ApprovalChainDto
        {
            Id = chain.Id, ProcessCode = processCode, LegalEntityId = chain.LegalEntityId, LegalEntityName = leName, Name = chain.Name, IsActive = chain.IsActive,
            Steps = chain.Steps.OrderBy(s => s.StepNo).Select(s => new ApprovalChainStepDto
            {
                StepNo = s.StepNo, Name = s.Name, ApproverType = s.ApproverType, ApproverRefId = s.ApproverRefId, WhenMissing = s.WhenMissing,
                SkipIfSameAsRequesterOrPrevious = s.SkipIfSameAsRequesterOrPrevious, CanAdjustOutcome = s.CanAdjustOutcome, DueDays = s.DueDays,
            }).ToList(),
        };
    }

    private async Task<string> NameAsync(Guid employeeId, CancellationToken ct)
    {
        var e = await _c.Employees.AsNoTracking().FirstAsync(x => x.Id == employeeId, ct);
        var p = await _c.Persons.AsNoTracking().FirstOrDefaultAsync(x => x.PartyId == e.PartyId, ct);
        return p == null ? e.EmployeeCode : $"{p.LastName} {p.FirstName}".Trim();
    }

    private async Task<EmploymentSnapshotDto> SnapshotAsync(Guid employmentId, CancellationToken ct)
    {
        var m = await _c.Employments.AsNoTracking().FirstAsync(x => x.Id == employmentId, ct);
        var e = await _c.Employees.AsNoTracking().FirstAsync(x => x.Id == m.EmployeeId, ct);
        var wa = await _c.WorkAssignments.AsNoTracking().Where(w => w.EmploymentId == employmentId && w.EffectiveFrom <= Today)
            .OrderByDescending(w => w.IsPrimary).ThenByDescending(w => w.EffectiveFrom).FirstOrDefaultAsync(ct);
        var managerId = wa?.ReportingManagerEmployeeId ?? e.DirectManagerEmployeeId;
        var contract = await _c.EmploymentContracts.AsNoTracking()
            .Where(c => c.EmploymentId == employmentId && c.Status != ContractStatuses.Cancelled && c.Status != ContractStatuses.Draft
                && c.EffectiveFrom <= Today && (c.EffectiveTo == null || c.EffectiveTo >= Today))
            .OrderByDescending(c => c.EffectiveFrom).FirstOrDefaultAsync(ct);
        return new EmploymentSnapshotDto
        {
            EmploymentId = m.Id, EmployeeId = e.Id, LegalEntityId = m.LegalEntityId, EmployeeCode = e.EmployeeCode, EmployeeName = await NameAsync(e.Id, ct),
            EmployeeUserId = e.UserId, PositionName = wa?.PositionTitle ?? e.JobTitle, Department = wa?.DepartmentName ?? e.Department,
            LegalEntityName = await _c.LegalEntities.AsNoTracking().Where(l => l.Id == m.LegalEntityId).Select(l => l.Name).FirstOrDefaultAsync(ct) ?? "",
            ManagerName = managerId.HasValue ? await NameAsync(managerId.Value, ct) : null, JoinedDate = m.StartDate,
            CurrentContractTypeName = contract?.ContractType, CurrentContractTo = contract?.EffectiveTo,
        };
    }

    private async Task<List<OffboardingListItemDto>> ItemsAsync(List<OffboardingCase> cases, CancellationToken ct)
    {
        var result = new List<OffboardingListItemDto>();
        foreach (var c in cases)
        {
            var e = await _c.Employees.AsNoTracking().FirstAsync(x => x.Id == c.EmployeeId, ct);
            var task = await _c.ApprovalTasks.AsNoTracking().Where(t => t.ProcessCode == OffboardingCase.ProcessCode && t.EntityId == c.Id && t.Status == ApprovalTaskStatuses.Pending)
                .OrderBy(t => t.StepNo).FirstOrDefaultAsync(ct);
            result.Add(new OffboardingListItemDto
            {
                Id = c.Id, CaseNumber = c.CaseNumber, EmployeeId = c.EmployeeId, EmployeeCode = e.EmployeeCode, EmployeeName = await NameAsync(e.Id, ct),
                Department = e.Department, JobTitle = e.JobTitle, LegalEntityId = c.LegalEntityId,
                LegalEntityName = await _c.LegalEntities.AsNoTracking().Where(l => l.Id == c.LegalEntityId).Select(l => l.Name).FirstOrDefaultAsync(ct) ?? "",
                Channel = c.Channel, Status = c.Status, SubmittedDate = c.SubmittedDate, LastDay = c.ApprovedLastDay ?? c.RequestedLastDay, ApprovedLastDay = c.ApprovedLastDay,
                ReasonName = await _c.TerminationReasons.AsNoTracking().Where(r => r.Id == c.TerminationReasonId).Select(r => r.Name).FirstOrDefaultAsync(ct) ?? "",
                CurrentStepName = task?.StepName, CurrentApprover = task?.ApproverDisplay, DueAtUtc = task?.DueAtUtc, CreatedAtUtc = c.CreatedAtUtc,
                RehireEligible = c.RehireEligible, ExitInterviewRequired = c.ExitInterviewRequired, AccountLockMode = c.AccountLockMode,
                ExitInterviewStatus = await _c.ExitInterviews.AsNoTracking().Where(x => x.OffboardingCaseId == c.Id).Select(x => x.Status).FirstOrDefaultAsync(ct),
            });
        }
        return result;
    }
}

public sealed class EfExitInterviewReadService : IExitInterviewReadService
{
    private readonly ShdOneErpDbContext _c;
    public EfExitInterviewReadService(ShdOneErpDbContext context) => _c = context;

    public async Task<PagedResult<ExitInterviewListItemDto>> GetPagedAsync(ExitInterviewListQuery q, Guid currentUserId, LegalEntityScope scope, CancellationToken ct = default)
    {
        var rows = new List<ExitInterviewListItemDto>();
        foreach (var x in await _c.ExitInterviews.AsNoTracking().ToListAsync(ct)) rows.Add(await RowAsync(x, ct));
        rows = rows.Where(r => scope.Allows(r.LegalEntityId))
            .Where(r => q.LegalEntityId == null || r.LegalEntityId == q.LegalEntityId)
            .Where(r => string.IsNullOrEmpty(q.Status) ? r.Status != ExitInterviewStatuses.Cancelled : r.Status == q.Status)
            .Where(r => !q.OverdueOnly || r.IsOverdue)
            .OrderBy(r => r.DueDate).ToList();
        var size = q.PageSize <= 0 ? 25 : q.PageSize;
        return new PagedResult<ExitInterviewListItemDto>(rows.Take(size).ToList(), 1, size, rows.Count);
    }

    public async Task<ExitInterviewRow?> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        var x = await _c.ExitInterviews.AsNoTracking().FirstOrDefaultAsync(i => i.Id == id, ct);
        return x == null ? null : await RowAsync(x, ct);
    }

    public async Task<IReadOnlyList<ExitInterviewRow>> GetByEmployeeUserAsync(Guid userId, CancellationToken ct = default)
    {
        var employeeIds = await _c.Employees.AsNoTracking().Where(e => e.UserId == userId).Select(e => e.Id).ToListAsync(ct);
        var list = new List<ExitInterviewRow>();
        foreach (var x in await _c.ExitInterviews.AsNoTracking().Where(i => employeeIds.Contains(i.EmployeeId)).ToListAsync(ct))
        {
            var row = await RowAsync(x, ct);
            row.HrNote = null; // như SP: không trả nhận xét nội bộ cho nhân viên
            list.Add(row);
        }
        return list;
    }

    public Task<ExitInterviewReportDto> GetReportAsync(DateTime from, DateTime to, Guid? legalEntityId, Guid? reasonGroupId, Guid currentUserId,
        LegalEntityScope scope, CancellationToken ct = default)
        => throw new NotSupportedException("Báo cáo chỉ kiểm trên SQL Server (sp_Hrm_ExitInterview_GetReport).");

    public async Task<IReadOnlyList<ExitInterviewTemplateDto>> GetTemplatesAsync(CancellationToken ct = default)
    {
        var result = new List<ExitInterviewTemplateDto>();
        foreach (var t in await _c.ExitInterviewTemplates.AsNoTracking().Include(x => x.Fields).ToListAsync(ct))
        {
            var version = await (from d in _c.FormDefinitions.AsNoTracking()
                                 join v in _c.FormVersions.AsNoTracking() on d.Id equals v.FormDefinitionId
                                 where d.FormCode == t.FormCode && v.State == "PUBLISHED"
                                 orderby v.VersionNo descending
                                 select v).FirstOrDefaultAsync(ct);
            var fields = version == null ? new() : await _c.FormFields.AsNoTracking().Where(f => f.FormVersionId == version.Id).OrderBy(f => f.DisplayOrder).ToListAsync(ct);
            result.Add(new ExitInterviewTemplateDto
            {
                Id = t.Id, Code = t.Code, Name = t.Name, Description = t.Description, FormCode = t.FormCode, LegalEntityId = t.LegalEntityId,
                ReasonGroupId = t.ReasonGroupId, Priority = t.Priority, IsActive = t.IsActive, PublishedVersionNo = version?.VersionNo,
                PublishedAtUtc = version?.PublishedAtUtc, RowVersion = t.RowVersion,
                Questions = fields.Select(f => new ExitInterviewTemplateQuestionDto
                {
                    FieldCode = f.FieldCode, Label = f.Label, ControlType = f.ControlType, Required = f.Required, CatalogId = f.CatalogId,
                    DisplayOrder = f.DisplayOrder, MetricCode = t.Fields.FirstOrDefault(m => m.FieldCode == f.FieldCode)?.MetricCode,
                }).ToList(),
            });
        }
        return result;
    }

    public async Task<IReadOnlyList<ExitInterviewMetricDto>> GetMetricsAsync(CancellationToken ct = default)
        => await _c.ExitInterviewMetrics.AsNoTracking().OrderBy(m => m.SortOrder)
            .Select(m => new ExitInterviewMetricDto { Id = m.Id, Code = m.Code, Name = m.Name, ValueKind = m.ValueKind, SortOrder = m.SortOrder, IsActive = m.IsActive })
            .ToListAsync(ct);

    public async Task<IReadOnlyList<ExitInterviewChoiceCatalogDto>> GetChoiceCatalogsAsync(CancellationToken ct = default)
        => await _c.MasterDataCatalogs.AsNoTracking().Where(c => c.IsActive)
            .Select(c => new ExitInterviewChoiceCatalogDto { Id = c.Id, Code = c.Code, Name = c.Name, ItemCount = _c.MasterDataItems.Count(i => i.CatalogId == c.Id && i.IsActive) })
            .ToListAsync(ct);

    private async Task<ExitInterviewRow> RowAsync(ExitInterview x, CancellationToken ct)
    {
        var c = await _c.OffboardingCases.AsNoTracking().FirstAsync(o => o.Id == x.OffboardingCaseId, ct);
        var e = await _c.Employees.AsNoTracking().FirstAsync(o => o.Id == x.EmployeeId, ct);
        var p = await _c.Persons.AsNoTracking().FirstOrDefaultAsync(o => o.PartyId == e.PartyId, ct);
        return new ExitInterviewRow
        {
            Id = x.Id, OffboardingCaseId = c.Id, CaseNumber = c.CaseNumber, CaseStatus = c.Status, EmployeeId = e.Id, EmployeeCode = e.EmployeeCode,
            EmployeeName = p == null ? e.EmployeeCode : $"{p.LastName} {p.FirstName}".Trim(), Department = e.Department, JobTitle = e.JobTitle,
            LegalEntityId = x.LegalEntityId, TemplateName = x.TemplateName, FormVersionNo = x.FormVersionNo, Status = x.Status, DueDate = x.DueDate,
            LastDay = c.ApprovedLastDay ?? c.RequestedLastDay, ReminderCount = x.ReminderCount, LastRemindedAtUtc = x.LastRemindedAtUtc,
            InvitedAtUtc = x.InvitedAtUtc, SubmittedAtUtc = x.SubmittedAtUtc, ClosedAtUtc = x.ClosedAtUtc,
            IsOverdue = x.Status == ExitInterviewStatuses.Pending && x.DueDate < DateTime.UtcNow.Date, HasUserAccount = e.UserId.HasValue,
            TemplateId = x.TemplateId, FormCode = x.FormCode, QuestionsJson = x.QuestionsJson, AnswersJson = x.AnswersJson, DeclineReason = x.DeclineReason,
            HrNote = x.HrNote, WaiveReason = x.WaiveReason, EmployeeUserId = e.UserId, RowVersion = x.RowVersion,
        };
    }
}

/// <summary>Quyền hiệu lực giả cho LegalEntityScope (mock IPermissionResolver.GetUserPermissionsAsync).</summary>
public static class TestGrants
{
    public static readonly string[] AllCodes =
    {
        "hrm.self.offboarding.create", "hrm.offboarding.view", "hrm.offboarding.manage", "hrm.offboarding.import", "hrm.offboarding.approve",
        "hrm.offboarding.config", "hrm.exit_interview.view", "hrm.exit_interview.conduct",
    };

    public static IReadOnlyList<EffectivePermissionDto> Global(IEnumerable<string> codes)
        => codes.Select(c => new EffectivePermissionDto { PermissionCode = c, ScopeType = "Global" }).ToList();
}
