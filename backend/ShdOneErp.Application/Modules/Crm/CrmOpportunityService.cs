using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.SystemForms.Interfaces;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>Sinh mã cơ hội OP-YYYYMM-NNNNN (SEQUENCE seq_Crm_OpportunityCode, migration 0087).</summary>
public interface ICrmOpportunityCodeGenerator
{
    Task<string> NextAsync(CancellationToken ct = default);
}

/// <summary>
/// FEAT-13 + chuyển lead → cơ hội (CRM Phase A3).
/// Phân quyền (AS-A-22): làm việc với cơ hội theo phạm vi (crm.opportunity.view / edit / win / close / crm.stage.override),
/// HOẶC cơ hội đang giao cho mình + crm.lead.own (win cần thêm crm.opportunity.win ở bất kỳ phạm vi nào).
/// Một lần chuyển stage = một SaveChanges: trường popup, checklist, bản chiếu cơ hội, Wf_History (BR-CRM-025).
/// </summary>
public class CrmOpportunityService : ICrmOpportunityService
{
    public const string OpportunityFormTargetType = "CRMOPPORTUNITY";
    public const int MinOverrideReasonLength = 20;

    private static readonly Dictionary<string, string> StaticFieldInputTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        ["EstimatedValue"] = "Number",
        ["ExpectedClosingDate"] = "Date",
        ["IntakeId"] = "Intake",
        ["ProgramId"] = "Text",
        ["OwningBranchId"] = "Branch",
        ["BrandCode"] = "Text",
        ["FullName"] = "Text",
        ["DateOfBirth"] = "Date",
        ["PhoneE164"] = "Text",
        ["Email"] = "Text"
    };

    private static readonly Dictionary<string, string> StaticFieldLabels = new(StringComparer.OrdinalIgnoreCase)
    {
        ["EstimatedValue"] = "Giá trị dự kiến",
        ["ExpectedClosingDate"] = "Ngày dự kiến chốt",
        ["IntakeId"] = "Kỳ nhập học",
        ["ProgramId"] = "Chương trình",
        ["OwningBranchId"] = "Chi nhánh",
        ["BrandCode"] = "Thương hiệu",
        ["FullName"] = "Họ tên",
        ["DateOfBirth"] = "Ngày sinh",
        ["PhoneE164"] = "Số điện thoại",
        ["Email"] = "Email"
    };

    /// <summary>Trường tĩnh cập nhật được từ popup chuyển stage (trường học sinh sửa ở lead).</summary>
    private static readonly HashSet<string> WritableStaticFields = new(StringComparer.OrdinalIgnoreCase)
    {
        "EstimatedValue", "ExpectedClosingDate", "IntakeId", "OwningBranchId", "BrandCode"
    };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IWorkflowExecutionService _workflow;
    private readonly ISystemFormRuntimeService _forms;
    private readonly ICrmOpportunityCodeGenerator _codes;
    private readonly ICrmHouseholdService? _household;

    public CrmOpportunityService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IWorkflowExecutionService workflow, ISystemFormRuntimeService forms, ICrmOpportunityCodeGenerator codes,
        ICrmHouseholdService? household = null)
    {
        _household = household;
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _workflow = workflow;
        _forms = forms;
        _codes = codes;
    }

    // =================================================================== CHUYỂN LEAD → CƠ HỘI

    public async Task<Result<CrmOpportunityDto>> ConvertLeadAsync(Guid leadId, ConvertCrmLeadRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } actorId)
            return Fail<CrmOpportunityDto>("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var lead = await _context.CrmLeads.FirstOrDefaultAsync(l => l.Id == leadId && !l.IsDeleted && l.MergedIntoLeadId == null, ct);
        if (lead is null)
            return Fail<CrmOpportunityDto>("NOT_FOUND", "Không tìm thấy lead.");
        if (!CrmProgramService.RowVersionMatches(lead.RowVersion, request.RowVersion))
            return Fail<CrmOpportunityDto>("CONCURRENCY_CONFLICT", "Lead đã bị thay đổi, vui lòng tải lại.");

        var own = lead.AssignedToUserId == actorId && await HasAnyAsync(CrmPermissions.LeadOwn, ct);
        if (!own && !await HasScopedAsync(CrmOpportunityPermissions.Create, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId, lead.ScopeBranchId, ct))
            return Fail<CrmOpportunityDto>("FORBIDDEN", "Bạn không có quyền chuyển lead này thành cơ hội.");
        if (lead.Status != CrmLeadStatuses.Qualified)
            return Fail<CrmOpportunityDto>("INVALID_TRANSITION", "Chỉ chuyển được lead ở trạng thái Đủ điều kiện (Qualified).");
        if (request.EstimatedValue < 0)
            return Fail<CrmOpportunityDto>("VALIDATION_ERROR", "Giá trị dự kiến không được âm.");

        var program = await _context.CrmPrograms.AsNoTracking().FirstOrDefaultAsync(p => p.Id == request.ProgramId, ct);
        if (program is null || program.Status != "Active" || program.OwningBusinessUnitId != lead.ScopeBusinessUnitId)
            return Fail<CrmOpportunityDto>("VALIDATION_ERROR", "Chương trình không tồn tại, đã ngừng hoặc không thuộc khối của lead.");

        if (request.IntakeId is { } intakeId)
        {
            var intake = await _context.CrmIntakes.AsNoTracking().FirstOrDefaultAsync(i => i.Id == intakeId, ct);
            if (intake is null || intake.ProgramId != program.Id)
                return Fail<CrmOpportunityDto>("VALIDATION_ERROR", "Kỳ nhập học không thuộc chương trình đã chọn.");
            if (intake.Status is not (CrmIntake.Statuses.Planned or CrmIntake.Statuses.Open))
                return Fail<CrmOpportunityDto>("CRM_INTAKE_CLOSED", "Kỳ nhập học đã đóng; chọn kỳ đang dự kiến hoặc đang mở (BR-CRM-017).");
        }

        var pipelineResult = await ResolvePipelineAsync(request.PipelineId, program, lead.ScopeBusinessUnitId, ct);
        if (pipelineResult.Error is not null)
            return Fail<CrmOpportunityDto>(pipelineResult.Error.Value.Code, pipelineResult.Error.Value.Message);
        var pipeline = pipelineResult.Pipeline!;
        var version = await LoadVersionAsync(pipeline.CurrentPublishedVersionId!.Value, ct);
        var wfVersionNo = await _context.WorkflowDefinitionVersions.AsNoTracking()
            .Where(v => v.Id == version!.WfDefinitionVersionId).Select(v => (int?)v.Version).FirstOrDefaultAsync(ct);
        if (version is null || wfVersionNo is null)
            return Fail<CrmOpportunityDto>("VALIDATION_ERROR", "Pipeline chưa được biên dịch sang workflow; xuất bản lại pipeline.");
        var doc = CrmPipelineService.MapDocument(version, pipeline);
        var initial = doc.Stages.Single(s => s.IsInitial);

        CrmOpportunity opportunity;
        try
        {
            opportunity = new CrmOpportunity(await _codes.NextAsync(ct), lead.Id, lead.ScopeLegalEntityId, lead.ScopeBusinessUnitId,
                lead.ScopeBranchId, lead.AssignedToUserId ?? actorId, pipeline.Id, version.Id, program.Id, request.IntakeId,
                request.EstimatedValue, request.ExpectedClosingDate, lead.BrandCode, actorId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<CrmOpportunityDto>("VALIDATION_ERROR", ex.Message);
        }

        var start = await _workflow.PrepareStartAsync(new StartWorkflowRequest
        {
            WorkflowCode = CrmPipelineService.WorkflowCode(pipeline.Code),
            DefinitionVersion = wfVersionNo,
            LegalEntityId = opportunity.OwningLegalEntityId,
            BusinessUnitId = opportunity.OwningBusinessUnitId,
            EntityType = CrmPipelineService.OpportunityEntityType,
            EntityId = opportunity.Id.ToString(),
            InitialComment = $"Tạo cơ hội từ lead {lead.LeadCode}"
        }, ct);
        if (!start.Success)
            return Fail<CrmOpportunityDto>(start.ErrorCode!, start.Message!);
        opportunity.AttachWorkflow(start.Data!.InstanceId);
        opportunity.EnterStage(initial.StageCode, initial.Category, initial.DefaultProbability, actorId);
        _context.CrmOpportunities.Add(opportunity);

        // Lead: Qualified → Converted (CONVERT, workflow vòng đời lead)
        if (lead.WfInstanceId is not { } leadWf)
            return Fail<CrmOpportunityDto>("WORKFLOW_INSTANCE_NOT_FOUND", "Lead chưa gắn quy trình vòng đời.");
        var convert = await _workflow.PrepareActionAsync(leadWf, new ExecuteWorkflowActionRequest
        {
            Action = CrmLeadActions.Convert,
            Comments = string.IsNullOrWhiteSpace(request.Comment) ? $"Chuyển thành cơ hội {opportunity.OpportunityCode}" : request.Comment.Trim()
        }, ct);
        if (!convert.Success)
            return Fail<CrmOpportunityDto>(convert.ErrorCode!, convert.Message!);
        lead.ApplyStatus(convert.Data!.ToState, actorId);

        var saved = await SaveAsync(ct);
        return saved.Success ? await GetAsync(opportunity.Id, ct) : Fail<CrmOpportunityDto>(saved.ErrorCode!, saved.Message!);
    }

    // =================================================================== ĐỌC

    public async Task<Result<CrmOpportunityDto>> GetAsync(Guid id, CancellationToken ct = default)
    {
        var opp = await _context.CrmOpportunities.AsNoTracking().FirstOrDefaultAsync(o => o.Id == id && !o.IsDeleted, ct);
        if (opp is null || !await CanViewAsync(opp, ct))
            return Fail<CrmOpportunityDto>("NOT_FOUND", "Không tìm thấy cơ hội hoặc bạn không có quyền xem.");
        return Result<CrmOpportunityDto>.Ok(await MapAsync(opp, ct));
    }

    public async Task<Result<IReadOnlyList<CrmOpportunityListItemDto>>> ListByLeadAsync(Guid leadId, CancellationToken ct = default)
    {
        var opps = await _context.CrmOpportunities.AsNoTracking().Where(o => o.LeadId == leadId && !o.IsDeleted)
            .OrderByDescending(o => o.CreatedAtUtc).ToListAsync(ct);
        var visible = new List<CrmOpportunity>();
        foreach (var o in opps)
            if (await CanViewAsync(o, ct))
                visible.Add(o);

        var leadName = await _context.CrmLeads.AsNoTracking().Where(l => l.Id == leadId).Select(l => l.FullName).FirstOrDefaultAsync(ct) ?? string.Empty;
        var pipelineIds = visible.Select(o => o.PipelineId).Distinct().ToList();
        var pipelines = await _context.CrmPipelines.AsNoTracking().Where(p => pipelineIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Name, ct);
        var versionIds = visible.Select(o => o.PipelineVersionId).Distinct().ToList();
        var stageNames = await _context.CrmPipelineStages.AsNoTracking().Where(s => versionIds.Contains(s.PipelineVersionId))
            .Select(s => new { s.PipelineVersionId, s.StageCode, s.Name }).ToListAsync(ct);
        var ownerIds = visible.Select(o => o.AssignedToUserId).Distinct().ToList();
        var owners = await _context.Users.AsNoTracking().Where(u => ownerIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);

        return Result<IReadOnlyList<CrmOpportunityListItemDto>>.Ok(visible.Select(o => new CrmOpportunityListItemDto
        {
            Id = o.Id,
            OpportunityCode = o.OpportunityCode,
            StudentName = leadName,
            PipelineName = pipelines.GetValueOrDefault(o.PipelineId) ?? string.Empty,
            StageCode = o.StageCode,
            StageName = stageNames.FirstOrDefault(s => s.PipelineVersionId == o.PipelineVersionId && s.StageCode == o.StageCode)?.Name ?? o.StageCode,
            StageCategory = o.StageCategory,
            EstimatedValue = o.EstimatedValue,
            AssignedToName = owners.GetValueOrDefault(o.AssignedToUserId),
            CreatedAtUtc = o.CreatedAtUtc
        }).ToList());
    }

    // =================================================================== SỬA

    public async Task<Result<CrmOpportunityDto>> UpdateAsync(Guid id, UpdateCrmOpportunityRequest request, CancellationToken ct = default)
    {
        var (opp, error) = await LoadForWriteAsync(id, request.RowVersion, ct);
        if (opp is null)
            return Fail<CrmOpportunityDto>(error!.Value.Code, error.Value.Message);
        if (!await CanEditAsync(opp, CrmOpportunityPermissions.Edit, ct))
            return Fail<CrmOpportunityDto>("FORBIDDEN", "Bạn không có quyền sửa cơ hội này.");
        if (opp.StageCategory is CrmStageCategories.Won or CrmStageCategories.Lost)
            return Fail<CrmOpportunityDto>("VALIDATION_ERROR", "Cơ hội đã đóng, không sửa được.");

        var intakeError = await ValidateIntakeAsync(request.IntakeId, opp.ProgramId, ct);
        if (intakeError is not null)
            return Fail<CrmOpportunityDto>(intakeError.Value.Code, intakeError.Value.Message);
        if (!string.Equals(request.BrandCode?.Trim(), opp.BrandCode, StringComparison.OrdinalIgnoreCase)
            && await ShdOneErp.Application.Modules.Communication.CommBrandRules.ValidateBrandCodeAsync(_context, request.BrandCode, ct) is { } brandError)
            return Fail<CrmOpportunityDto>("VALIDATION_ERROR", brandError);

        try
        {
            opp.UpdateDetails(request.IntakeId, request.EstimatedValue, request.ExpectedClosingDate, request.OwningBranchId,
                request.BrandCode, request.ProbabilityOverride, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<CrmOpportunityDto>("VALIDATION_ERROR", ex.Message);
        }

        if (request.CustomFields.Count > 0)
        {
            var formCode = await FormCodeAsync(opp.PipelineVersionId, ct);
            if (formCode is null)
                return Fail<CrmOpportunityDto>("VALIDATION_ERROR", "Pipeline của cơ hội không có biểu mẫu trường tùy biến.");
            var formResult = await _forms.SaveCustomValuesByFormCodeAsync(formCode, opp.Id, request.CustomFields, autoSave: false, ct);
            if (!formResult.Success)
                return Fail<CrmOpportunityDto>(formResult.ErrorCode!, formResult.Message!);
        }

        var saved = await SaveAsync(ct);
        return saved.Success ? await GetAsync(id, ct) : Fail<CrmOpportunityDto>(saved.ErrorCode!, saved.Message!);
    }

    // =================================================================== CHUYỂN STAGE

    public async Task<Result<CrmStageGatePreviewDto>> PreviewTransitionAsync(Guid id, CrmStageTransitionPreviewRequest request, CancellationToken ct = default)
    {
        var opp = await _context.CrmOpportunities.AsNoTracking().FirstOrDefaultAsync(o => o.Id == id && !o.IsDeleted, ct);
        if (opp is null || !await CanViewAsync(opp, ct))
            return Result<CrmStageGatePreviewDto>.Fail("NOT_FOUND", "Không tìm thấy cơ hội hoặc bạn không có quyền xem.");
        var ctx = await BuildContextAsync(opp, ct);
        var preview = await BuildPreviewAsync(opp, ctx, opp.StageCode, request.ToStageCode, request.FieldValues, new List<CrmChecklistUpdateDto>(), ct);
        return preview.Error is not null
            ? Result<CrmStageGatePreviewDto>.Fail(preview.Error.Value.Code, preview.Error.Value.Message)
            : Result<CrmStageGatePreviewDto>.Ok(preview.Preview!);
    }

    public async Task<Result<CrmOpportunityDto>> TransitionAsync(Guid id, CrmStageTransitionRequest request, CancellationToken ct = default)
    {
        var (opp, error) = await LoadForWriteAsync(id, request.RowVersion, ct);
        if (opp is null)
            return Fail<CrmOpportunityDto>(error!.Value.Code, error.Value.Message);

        var ctx = await BuildContextAsync(opp, ct);
        var built = await BuildPreviewAsync(opp, ctx, opp.StageCode, request.ToStageCode, request.FieldValues, request.ChecklistUpdates, ct);
        if (built.Error is not null)
            return Fail<CrmOpportunityDto>(built.Error.Value.Code, built.Error.Value.Message);
        var preview = built.Preview!;

        if (!preview.IsTransitionAllowed)
            return Fail<CrmOpportunityDto>("INVALID_TRANSITION", $"Pipeline không cho chuyển từ {opp.StageCode} sang {preview.ToStageCode}.");
        if (!preview.CanMove)
            return Fail<CrmOpportunityDto>("FORBIDDEN", preview.ToCategory switch
            {
                CrmStageCategories.Won => "Chốt thành công cần quyền crm.opportunity.win.",
                CrmStageCategories.Lost => "Đóng thất bại cần quyền crm.opportunity.close.",
                _ => "Bạn không có quyền chuyển stage cơ hội này."
            });

        // BR-CRM-028: Lost bắt buộc lý do thuộc danh mục + ghi chú
        if (preview.ToCategory == CrmStageCategories.Lost)
        {
            if (request.LostReasonId is not { } reasonId || !await _context.CrmLostReasons.AnyAsync(r => r.Id == reasonId && r.IsActive && !r.IsDeleted
                    && (r.PipelineId == null || r.PipelineId == opp.PipelineId), ct))
                return Fail<CrmOpportunityDto>("VALIDATION_ERROR", "Chọn lý do thất bại từ danh mục.");
            if (string.IsNullOrWhiteSpace(request.Comment))
                return Fail<CrmOpportunityDto>("COMMENT_REQUIRED", "Nhập ghi chú cho lý do thất bại.");
        }
        if (preview.RequiresComment && string.IsNullOrWhiteSpace(request.Comment))
            return Fail<CrmOpportunityDto>("COMMENT_REQUIRED", "Bước chuyển này bắt buộc ghi chú.");

        var blocking = preview.Requirements.Where(r => r.IsBlocking && r.Status == CrmGateStatuses.Fail).ToList();
        // BR-CRM-031 / 032: thiếu tên học sinh hoặc hồ sơ Party chưa xử lý trùng khi chốt → không vượt được
        var hardFails = blocking.Where(r => r.RequirementType == CrmRequirementTypes.PartyRealization
                                            || (preview.ToCategory == CrmStageCategories.Won && ctx.Facts.HouseholdLoaded && !ctx.Facts.StudentHasName
                                                && r.RequirementType == CrmRequirementTypes.RequiredParticipant)).ToList();
        if (hardFails.Count > 0)
            return Result<CrmOpportunityDto>.Fail("CRM_PARTY_DECISION_REQUIRED", hardFails[0].Message,
                hardFails.Select(b => new ErrorDetail { Field = b.FieldCode ?? b.StageCode, Message = b.Message }).ToList());
        string? overrideReason = null;
        if (blocking.Count > 0)
        {
            if (request.GateOverride is null)
                return Result<CrmOpportunityDto>.Fail("CRM_STAGE_GATE_FAILED", "Chưa đủ điều kiện chuyển stage.",
                    blocking.Select(b => new ErrorDetail { Field = b.FieldCode ?? b.StageCode, Message = b.Message }).ToList());
            if (!preview.CanOverride)
                return Fail<CrmOpportunityDto>("FORBIDDEN", "Vượt điều kiện cần quyền crm.stage.override.");
            overrideReason = request.GateOverride.Reason?.Trim() ?? string.Empty;
            if (overrideReason.Length < MinOverrideReasonLength)
                return Fail<CrmOpportunityDto>("VALIDATION_ERROR", $"Lý do vượt điều kiện tối thiểu {MinOverrideReasonLength} ký tự (BR-CRM-027).");
        }

        // --- Mọi kiểm tra đã đạt: áp thay đổi (một SaveChanges duy nhất) ---
        var changedFields = new List<string>();
        try
        {
            var custom = new Dictionary<string, object?>(StringComparer.OrdinalIgnoreCase);
            foreach (var (key, value) in request.FieldValues)
            {
                if (WritableStaticFields.Contains(key))
                {
                    if (string.Equals(key, "IntakeId", StringComparison.OrdinalIgnoreCase))
                    {
                        var intakeError = await ValidateIntakeAsync(value is null ? null : Guid.Parse(value.ToString()!), opp.ProgramId, ct);
                        if (intakeError is not null)
                            return Fail<CrmOpportunityDto>(intakeError.Value.Code, intakeError.Value.Message);
                    }
                    opp.ApplyStaticField(key, value is JsonElement je ? JsonValue(je) : value);
                    changedFields.Add(key);
                }
                else if (!CrmStaticFields.All.Contains(key))
                {
                    custom[key] = value;
                    changedFields.Add(key);
                }
            }

            if (custom.Count > 0)
            {
                if (ctx.FormCode is null)
                    return Fail<CrmOpportunityDto>("VALIDATION_ERROR", "Pipeline của cơ hội không có biểu mẫu trường tùy biến.");
                var formResult = await _forms.SaveCustomValuesByFormCodeAsync(ctx.FormCode, opp.Id, custom, autoSave: false, ct);
                if (!formResult.Success)
                    return Fail<CrmOpportunityDto>(formResult.ErrorCode!, formResult.Message!);
            }
        }
        catch (Exception ex) when (ex is BusinessRuleViolationException or FormatException or InvalidCastException)
        {
            return Fail<CrmOpportunityDto>("VALIDATION_ERROR", $"Giá trị nhập không hợp lệ: {ex.Message}");
        }

        var checklistError = await ApplyChecklistUpdatesAsync(opp, ctx, request.ChecklistUpdates, ct);
        if (checklistError is not null)
            return Fail<CrmOpportunityDto>(checklistError.Value.Code, checklistError.Value.Message);

        var to = ctx.Doc.Stages.Single(s => s.StageCode == preview.ToStageCode);
        var action = CrmPipelineCompiler.BuildTransitions(ctx.Doc.TransitionMode, ctx.Doc.Stages, ctx.Doc.Transitions)
            .Single(t => t.From == opp.StageCode && t.To == to.StageCode).Action;

        var historyPayload = JsonSerializer.Serialize(new
        {
            gate = preview.Requirements.Select(r => new { r.Kind, r.RequirementType, r.Status, r.IsBlocking, r.FieldCode, r.Message }),
            gateOverride = overrideReason is null ? null : new { reason = overrideReason, failed = blocking.Select(b => b.Message) },
            changedFields
        });

        if (opp.WfInstanceId is not { } wfId)
            return Fail<CrmOpportunityDto>("WORKFLOW_INSTANCE_NOT_FOUND", "Cơ hội chưa gắn workflow của pipeline.");
        var step = await _workflow.PrepareActionAsync(wfId, new ExecuteWorkflowActionRequest
        {
            Action = action,
            Comments = string.IsNullOrWhiteSpace(request.Comment) ? null : request.Comment.Trim(),
            HistoryPayloadJson = historyPayload
        }, ct);
        if (!step.Success)
            return Fail<CrmOpportunityDto>(step.ErrorCode!, step.Message!);

        // FEAT-23: chốt thành công → hiện thực hóa gia đình vào Party 360 trong cùng transaction (BR-CRM-032)
        if (to.Category == CrmStageCategories.Won && _household is not null)
        {
            var realized = await _household.StageRealizeAsync(opp.Id, new CrmRealizePartiesRequest(), ct);
            if (!realized.Success)
                return Fail<CrmOpportunityDto>(realized.ErrorCode == "DUPLICATE_REASON_REQUIRED" ? "CRM_PARTY_DECISION_REQUIRED" : realized.ErrorCode!,
                    realized.Message!);
        }

        var fromStage = opp.StageCode;
        var fromCategory = opp.StageCategory;
        opp.EnterStage(to.StageCode, to.Category, to.DefaultProbability, _currentUser.UserId);
        // Phase B: sự kiện outbox (đóng AS-A-26) — thông báo NTF-CRM-07 / 16, dòng thời gian
        opp.AddDomainEvent(new CrmOpportunityStageChangedEvent
        {
            OpportunityId = opp.Id, OpportunityCode = opp.OpportunityCode, LeadId = opp.LeadId, FromStage = fromStage, ToStage = to.StageCode,
            FromCategory = fromCategory, ToCategory = to.Category, AssignedToUserId = opp.AssignedToUserId, GateOverridden = overrideReason is not null,
            LegalEntityId = opp.OwningLegalEntityId, BusinessUnitId = opp.OwningBusinessUnitId, BranchId = opp.OwningBranchId,
            ActorUserId = _currentUser.UserId
        });
        if (overrideReason is not null)
            opp.AddDomainEvent(new CrmStageGateOverriddenEvent
            {
                OpportunityId = opp.Id, OpportunityCode = opp.OpportunityCode, Stage = to.StageCode, Reason = overrideReason,
                FailedRequirements = blocking.Select(b => b.Message).ToList(), LegalEntityId = opp.OwningLegalEntityId,
                BusinessUnitId = opp.OwningBusinessUnitId, BranchId = opp.OwningBranchId, ActorUserId = _currentUser.UserId
            });
        if (to.Category == CrmStageCategories.Won)
            opp.AddDomainEvent(new CrmOpportunityWonEvent
            {
                OpportunityId = opp.Id, StudentPartyId = opp.StudentPartyId, ProgramId = opp.ProgramId, IntakeId = opp.IntakeId,
                EstimatedValue = opp.EstimatedValue, ActorUserId = _currentUser.UserId
            });
        if (to.Category == CrmStageCategories.Lost)
            opp.SetLost(request.LostReasonId!.Value, request.Comment);

        var saved = await SaveAsync(ct);
        return saved.Success ? await GetAsync(id, ct) : Fail<CrmOpportunityDto>(saved.ErrorCode!, saved.Message!);
    }

    public async Task<Result<CrmOpportunityDto>> UpdateChecklistItemAsync(Guid id, CrmChecklistUpdateDto request, string? rowVersion, CancellationToken ct = default)
    {
        var (opp, error) = await LoadForWriteAsync(id, rowVersion ?? request.RowVersion, ct);
        if (opp is null)
            return Fail<CrmOpportunityDto>(error!.Value.Code, error.Value.Message);
        if (!await CanEditAsync(opp, CrmOpportunityPermissions.Edit, ct))
            return Fail<CrmOpportunityDto>("FORBIDDEN", "Bạn không có quyền sửa cơ hội này.");

        var ctx = await BuildContextAsync(opp, ct);
        var checklistError = await ApplyChecklistUpdatesAsync(opp, ctx, new List<CrmChecklistUpdateDto> { request }, ct);
        if (checklistError is not null)
            return Fail<CrmOpportunityDto>(checklistError.Value.Code, checklistError.Value.Message);

        // Đổi checklist cũng là thay đổi cơ hội → tăng RowVersion để thao tác song song phát hiện xung đột
        opp.UpdateDetails(opp.IntakeId, opp.EstimatedValue, opp.ExpectedClosingDate, opp.OwningBranchId, opp.BrandCode, null, _currentUser.UserId);
        var saved = await SaveAsync(ct);
        return saved.Success ? await GetAsync(id, ct) : Fail<CrmOpportunityDto>(saved.ErrorCode!, saved.Message!);
    }

    // =================================================================== SIMULATOR

    public async Task<Result<CrmStageGatePreviewDto>> SimulateAsync(Guid pipelineVersionId, CrmPipelineSimulateRequest request, CancellationToken ct = default)
    {
        if (!_currentUser.IsAdmin && (_currentUser.UserId is not { } uid || !await _permissions.HasAnyScopePermissionAsync(uid, CrmPipelinePermissions.View, ct)))
            return Result<CrmStageGatePreviewDto>.Fail("FORBIDDEN", "Bạn không có quyền xem cấu hình pipeline.");
        var version = await LoadVersionAsync(pipelineVersionId, ct);
        if (version is null)
            return Result<CrmStageGatePreviewDto>.Fail("NOT_FOUND", "Không tìm thấy phiên bản pipeline.");
        var pipeline = await _context.CrmPipelines.AsNoTracking().FirstAsync(p => p.Id == version.PipelineId, ct);
        var doc = CrmPipelineService.MapDocument(version, pipeline);

        GateContext ctx;
        if (request.OpportunityId is { } oppId)
        {
            var opp = await _context.CrmOpportunities.AsNoTracking().FirstOrDefaultAsync(o => o.Id == oppId && !o.IsDeleted, ct);
            if (opp is null || !await CanViewAsync(opp, ct))
                return Result<CrmStageGatePreviewDto>.Fail("NOT_FOUND", "Không tìm thấy cơ hội để chạy thử.");
            ctx = await BuildContextAsync(opp, ct, doc);
        }
        else
        {
            ctx = new GateContext(doc, new CrmGateFacts(), null, new Dictionary<Guid, List<CrmChecklistTemplateItem>>());
            foreach (var (k, v) in StaticFieldInputTypes)
                ctx.Facts.FieldInputTypes[k] = v;
            foreach (var (k, v) in StaticFieldLabels)
                ctx.Facts.FieldLabels[k] = v;
        }

        var from = doc.Stages.FirstOrDefault(s => s.StageCode == request.FromStageCode.Trim().ToUpperInvariant());
        var to = doc.Stages.FirstOrDefault(s => s.StageCode == request.ToStageCode.Trim().ToUpperInvariant());
        if (from is null || to is null)
            return Result<CrmStageGatePreviewDto>.Fail("VALIDATION_ERROR", "Stage nguồn hoặc đích không có trong phiên bản này.");

        ApplyProposedValues(ctx.Facts, request.SampleValues);
        return Result<CrmStageGatePreviewDto>.Ok(new CrmStageGatePreviewDto
        {
            FromStageCode = from.StageCode,
            ToStageCode = to.StageCode,
            ToStageName = to.Name,
            ToCategory = to.Category,
            IsTransitionAllowed = CrmPipelineCompiler.BuildTransitions(doc.TransitionMode, doc.Stages, doc.Transitions).Any(t => t.From == from.StageCode && t.To == to.StageCode),
            RequiresComment = to.Category == CrmStageCategories.Lost,
            RequiresLostReason = to.Category == CrmStageCategories.Lost,
            Requirements = CrmStageGateRules.Evaluate(from, to, doc.Requirements, ctx.Facts)
        });
    }

    public async Task<bool> WouldFailEntryAsync(Guid opportunityId, CrmPipelineVersionDocumentDto targetVersion, string stageCode, CancellationToken ct = default)
    {
        var opp = await _context.CrmOpportunities.AsNoTracking().FirstOrDefaultAsync(o => o.Id == opportunityId && !o.IsDeleted, ct);
        var stage = targetVersion.Stages.FirstOrDefault(s => s.StageCode == stageCode);
        if (opp is null || stage is null) return false;
        var ctx = await BuildContextAsync(opp, ct, targetVersion);
        return CrmStageGateRules.Evaluate(stage, stage, targetVersion.Requirements.Where(r => r.Kind == "Entry").ToList(), ctx.Facts)
            .Any(r => r.IsBlocking && r.Status == CrmGateStatuses.Fail);
    }

    // =================================================================== helpers

    private sealed record GateContext(
        CrmPipelineVersionDocumentDto Doc,
        CrmGateFacts Facts,
        string? FormCode,
        Dictionary<Guid, List<CrmChecklistTemplateItem>> ChecklistTemplates);

    private async Task<GateContext> BuildContextAsync(CrmOpportunity opp, CancellationToken ct, CrmPipelineVersionDocumentDto? doc = null)
    {
        if (doc is null)
        {
            var version = await LoadVersionAsync(opp.PipelineVersionId, ct);
            var pipeline = await _context.CrmPipelines.AsNoTracking().FirstAsync(p => p.Id == opp.PipelineId, ct);
            doc = CrmPipelineService.MapDocument(version!, pipeline);
        }

        var facts = new CrmGateFacts();
        foreach (var (k, v) in StaticFieldInputTypes)
            facts.FieldInputTypes[k] = v;
        foreach (var (k, v) in StaticFieldLabels)
            facts.FieldLabels[k] = v;

        var lead = await _context.CrmLeads.AsNoTracking().FirstAsync(l => l.Id == opp.LeadId, ct);
        facts.FilledFields["EstimatedValue"] = opp.EstimatedValue > 0;
        facts.FilledFields["ExpectedClosingDate"] = opp.ExpectedClosingDate.HasValue;
        facts.FilledFields["IntakeId"] = opp.IntakeId.HasValue;
        facts.FilledFields["ProgramId"] = opp.ProgramId.HasValue;
        facts.FilledFields["OwningBranchId"] = opp.OwningBranchId.HasValue;
        facts.FilledFields["BrandCode"] = !string.IsNullOrWhiteSpace(opp.BrandCode);
        facts.FilledFields["FullName"] = !string.IsNullOrWhiteSpace(lead.FullName);
        facts.FilledFields["DateOfBirth"] = false;
        facts.FilledFields["PhoneE164"] = !string.IsNullOrWhiteSpace(lead.PhoneE164);
        facts.FilledFields["Email"] = !string.IsNullOrWhiteSpace(lead.Email);
        facts.SubmitterRelation = lead.SubmitterRelation;

        // Gia đình + đồng ý (A5)
        if (_household is not null)
        {
            var hh = await _household.GetGateFactsAsync(lead.Id, opp.BrandCode ?? lead.BrandCode, ct);
            var student = hh.Participants.FirstOrDefault(p => p.IsStudent);
            facts.HouseholdLoaded = true;
            facts.ConsentLoaded = true;
            facts.StudentHasName = student is not null && CrmHouseholdRules.SplitName(student.FullName) is not null;
            if (facts.StudentHasName) facts.ParticipantRoles.Add("Student");
            if (hh.Participants.Any(p => CrmLeadParticipant.Relations.IsParent(p.RelationToStudent))) facts.ParticipantRoles.Add("Parent");
            if (hh.Participants.Any(p => p.IsPayer)) facts.ParticipantRoles.Add("Payer");
            if (hh.Participants.Any(p => p.IsLegalGuardian)) facts.ParticipantRoles.Add("LegalGuardian");
            if (hh.Participants.Any(p => p.IsDecisionMaker)) facts.ParticipantRoles.Add("DecisionMaker");
            facts.FilledFields["FullName"] = facts.StudentHasName;
            facts.FilledFields["DateOfBirth"] = hh.StudentDateOfBirth.HasValue;
            foreach (var g in hh.GrantedPurposes) facts.GrantedPurposes.Add(g);
        }

        // Trường tùy biến của biểu mẫu pipeline
        string? formCode = null;
        if (doc.FormVersionId is { } fvId)
        {
            formCode = await FormCodeAsync(opp.PipelineVersionId, ct);
            var formFields = await _context.FormFields.AsNoTracking().Where(f => f.FormVersionId == fvId)
                .Select(f => new { f.FieldCode, f.ControlType, f.Label }).ToListAsync(ct);
            foreach (var f in formFields)
            {
                facts.FieldInputTypes[f.FieldCode] = f.ControlType switch { "NUMBER" => "Number", "DATE" => "Date", _ => "Text" };
                if (!string.IsNullOrWhiteSpace(f.Label))
                    facts.FieldLabels[f.FieldCode] = f.Label;
            }
        }
        var values = await _context.FormFieldValues.AsNoTracking()
            .Where(v => v.FormTargetType == OpportunityFormTargetType && v.RecordId == opp.Id)
            .Select(v => new { v.FieldCode, v.StringValue, v.DecimalValue, v.DateValue, v.BoolValue, v.SelectedItemId })
            .ToListAsync(ct);
        foreach (var v in values)
            facts.FilledFields[v.FieldCode] = !string.IsNullOrWhiteSpace(v.StringValue) || v.DecimalValue.HasValue || v.DateValue.HasValue
                                              || v.BoolValue.HasValue || v.SelectedItemId.HasValue;

        // Kỳ nhập học & chương trình
        if (opp.IntakeId is { } intakeId)
        {
            facts.HasIntake = true;
            facts.IntakeStatus = await _context.CrmIntakes.AsNoTracking().Where(i => i.Id == intakeId).Select(i => i.Status).FirstOrDefaultAsync(ct);
        }
        facts.ProgramRequiresIntake = opp.ProgramId is { } pid
            && await _context.CrmPrograms.AsNoTracking().AnyAsync(p => p.Id == pid && p.RequiresIntake, ct);

        // Hoạt động tư vấn của lead và cơ hội
        var activities = await _context.CrmConsultationLogs.AsNoTracking()
            .Where(c => !c.IsDeleted && (c.LeadId == opp.LeadId || c.OpportunityId == opp.Id))
            .Select(c => new { c.Channel, c.CallOutcome }).ToListAsync(ct);
        facts.Activities.AddRange(activities.Select(a => (a.Channel, a.CallOutcome)));

        // Checklist: mẫu được điều kiện của phiên bản tham chiếu
        var templateIds = doc.Requirements.Where(r => r.ChecklistTemplateId.HasValue).Select(r => r.ChecklistTemplateId!.Value).Distinct().ToList();
        var templates = await _context.CrmChecklistTemplates.AsNoTracking().Include(t => t.Items)
            .Where(t => templateIds.Contains(t.Id) && t.Status == CrmChecklistTemplate.Statuses.Published)
            .ToListAsync(ct);
        var templateItems = templates.ToDictionary(t => t.Id, t => t.Items.OrderBy(i => i.DisplayOrder).ToList());
        var oppItems = await _context.CrmOpportunityChecklistItems.AsNoTracking().Where(i => i.OpportunityId == opp.Id).ToListAsync(ct);
        foreach (var (tid, items) in templateItems)
            facts.PendingMandatoryChecklistItems[tid] = items.Count(i => i.IsMandatory && !IsDone(oppItems.FirstOrDefault(o => o.TemplateId == tid && o.ItemCode == i.ItemCode)?.Status));

        return new GateContext(doc, facts, formCode, templateItems);
    }

    private async Task<(CrmStageGatePreviewDto? Preview, (string Code, string Message)? Error)> BuildPreviewAsync(
        CrmOpportunity opp, GateContext ctx, string fromCode, string toCode,
        Dictionary<string, object?> proposed, List<CrmChecklistUpdateDto> checklistUpdates, CancellationToken ct)
    {
        var from = ctx.Doc.Stages.FirstOrDefault(s => s.StageCode == fromCode);
        var to = ctx.Doc.Stages.FirstOrDefault(s => s.StageCode == (toCode ?? string.Empty).Trim().ToUpperInvariant());
        if (from is null || to is null)
            return (null, ("VALIDATION_ERROR", "Stage đích không có trong phiên bản pipeline của cơ hội."));
        if (from.StageCode == to.StageCode)
            return (null, ("VALIDATION_ERROR", "Cơ hội đã ở stage này."));
        if (CrmStageCategories.IsTerminal(from.Category))
            return (null, ("WORKFLOW_TERMINATED", "Cơ hội đã đóng (thành công / thất bại), không chuyển stage được."));

        ApplyProposedValues(ctx.Facts, proposed);
        if (to.Category == CrmStageCategories.Won && _household is not null)
        {
            var plan = await _household.PlanRealizeAsync(opp.Id, ct);
            ctx.Facts.PartyRealizationIssues.Clear();
            foreach (var row in plan.Participants.Where(p => p.IsRequired && p.Status == CrmRealizeStatuses.NeedsDecision))
                ctx.Facts.PartyRealizationIssues.Add(
                    $"{row.FullName ?? "Học sinh"} có thể đã có hồ sơ khách hàng: bấm \"Tạo hồ sơ khách hàng\" ở mục Gia đình để chọn hồ sơ có sẵn hoặc tạo mới.");
            foreach (var row in plan.Participants.Where(p => p.IsRequired && p.Status == CrmRealizeStatuses.Invalid && !p.IsStudent))
                ctx.Facts.PartyRealizationIssues.AddRange(row.Issues.Select(i => $"{(row.IsPayer ? "Người chi trả" : "Người giám hộ")}: {i}"));
        }
        if (proposed.TryGetValue("IntakeId", out var proposedIntake) && proposedIntake is not null
            && Guid.TryParse((proposedIntake is JsonElement je ? JsonValue(je) : proposedIntake)?.ToString(), out var newIntakeId))
        {
            ctx.Facts.HasIntake = true;
            ctx.Facts.IntakeStatus = await _context.CrmIntakes.AsNoTracking().Where(i => i.Id == newIntakeId).Select(i => i.Status).FirstOrDefaultAsync(ct);
        }
        foreach (var u in checklistUpdates.GroupBy(u => u.TemplateId))
        {
            if (!ctx.ChecklistTemplates.TryGetValue(u.Key, out var items)) continue;
            var existing = await _context.CrmOpportunityChecklistItems.AsNoTracking().Where(i => i.OpportunityId == opp.Id && i.TemplateId == u.Key).ToListAsync(ct);
            ctx.Facts.PendingMandatoryChecklistItems[u.Key] = items.Count(i =>
            {
                if (!i.IsMandatory) return false;
                var upd = u.LastOrDefault(x => string.Equals(x.ItemCode, i.ItemCode, StringComparison.OrdinalIgnoreCase));
                return !IsDone(upd?.Status ?? existing.FirstOrDefault(e => e.ItemCode == i.ItemCode)?.Status);
            });
        }

        var compiled = CrmPipelineCompiler.BuildTransitions(ctx.Doc.TransitionMode, ctx.Doc.Stages, ctx.Doc.Transitions);
        var declared = ctx.Doc.Transitions.FirstOrDefault(t => t.FromStageCode == from.StageCode && t.ToStageCode == to.StageCode);
        var permission = to.Category switch
        {
            CrmStageCategories.Won => CrmOpportunityPermissions.Win,
            CrmStageCategories.Lost => CrmOpportunityPermissions.Close,
            _ => CrmOpportunityPermissions.Edit
        };

        return (new CrmStageGatePreviewDto
        {
            FromStageCode = from.StageCode,
            ToStageCode = to.StageCode,
            ToStageName = to.Name,
            ToCategory = to.Category,
            IsTransitionAllowed = compiled.Any(t => t.From == from.StageCode && t.To == to.StageCode),
            RequiresComment = to.Category == CrmStageCategories.Lost || (declared?.RequiresComment ?? false),
            RequiresLostReason = to.Category == CrmStageCategories.Lost,
            PopupFieldCodes = declared?.PopupFieldCodes ?? new List<string>(),
            Requirements = CrmStageGateRules.Evaluate(from, to, ctx.Doc.Requirements, ctx.Facts),
            CanMove = await CanEditAsync(opp, permission, ct),
            CanOverride = await HasScopedAsync(CrmOpportunityPermissions.StageOverride, opp.OwningLegalEntityId, opp.OwningBusinessUnitId, opp.OwningBranchId, ct)
        }, null);
    }

    private static void ApplyProposedValues(CrmGateFacts facts, Dictionary<string, object?> proposed)
    {
        foreach (var (key, raw) in proposed)
        {
            var value = raw is JsonElement je ? JsonValue(je) : raw;
            facts.FilledFields[key] = value switch
            {
                null => false,
                string s => !string.IsNullOrWhiteSpace(s),
                decimal d => d > 0 || !string.Equals(key, "EstimatedValue", StringComparison.OrdinalIgnoreCase),
                double d => d > 0 || !string.Equals(key, "EstimatedValue", StringComparison.OrdinalIgnoreCase),
                long l => l > 0 || !string.Equals(key, "EstimatedValue", StringComparison.OrdinalIgnoreCase),
                int i => i > 0 || !string.Equals(key, "EstimatedValue", StringComparison.OrdinalIgnoreCase),
                _ => true
            };
        }
    }

    private static object? JsonValue(JsonElement je) => je.ValueKind switch
    {
        JsonValueKind.Null or JsonValueKind.Undefined => null,
        JsonValueKind.String => je.GetString(),
        JsonValueKind.Number => je.TryGetDecimal(out var d) ? d : je.GetDouble(),
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        _ => je.GetRawText()
    };

    private async Task<(string Code, string Message)?> ApplyChecklistUpdatesAsync(CrmOpportunity opp, GateContext ctx,
        List<CrmChecklistUpdateDto> updates, CancellationToken ct)
    {
        foreach (var u in updates)
        {
            if (!ctx.ChecklistTemplates.TryGetValue(u.TemplateId, out var items))
                return ("VALIDATION_ERROR", "Mẫu checklist không thuộc điều kiện của pipeline cơ hội này.");
            var templateItem = items.FirstOrDefault(i => string.Equals(i.ItemCode, u.ItemCode, StringComparison.OrdinalIgnoreCase));
            if (templateItem is null)
                return ("VALIDATION_ERROR", $"Mục checklist {u.ItemCode} không có trong mẫu.");
            if (u.Status == CrmOpportunityChecklistItem.Statuses.Waived && !templateItem.AllowWaive)
                return ("CRM_CHECKLIST_WAIVE_NOT_ALLOWED", $"Mục {templateItem.Label} không được miễn.");

            var record = await _context.CrmOpportunityChecklistItems
                .FirstOrDefaultAsync(i => i.OpportunityId == opp.Id && i.TemplateId == u.TemplateId && i.ItemCode == templateItem.ItemCode, ct);
            if (record is null)
            {
                record = new CrmOpportunityChecklistItem(opp.Id, u.TemplateId, templateItem.ItemCode);
                _context.CrmOpportunityChecklistItems.Add(record);
            }
            try
            {
                record.SetStatus(u.Status, u.WaiveReason, _currentUser.UserId);
            }
            catch (BusinessRuleViolationException ex)
            {
                return ("VALIDATION_ERROR", ex.Message);
            }
        }
        return null;
    }

    private async Task<(CrmPipeline? Pipeline, (string Code, string Message)? Error)> ResolvePipelineAsync(
        Guid? requestedId, CrmProgram program, Guid businessUnitId, CancellationToken ct)
    {
        var candidates = await _context.CrmPipelines.AsNoTracking().Include(p => p.Programs)
            .Where(p => p.ScopeBusinessUnitId == businessUnitId && p.Status == CrmPipeline.Statuses.Active && p.CurrentPublishedVersionId != null)
            .ToListAsync(ct);
        bool Serves(CrmPipeline p) => p.Programs.Count == 0 || p.Programs.Any(x => x.ProgramId == program.Id);

        CrmPipeline? chosen;
        if (requestedId is { } rid)
        {
            chosen = candidates.FirstOrDefault(p => p.Id == rid);
            if (chosen is null)
                return (null, ("VALIDATION_ERROR", "Pipeline không tồn tại, chưa xuất bản hoặc không thuộc khối của lead."));
            if (!Serves(chosen))
                return (null, ("VALIDATION_ERROR", "Pipeline đã chọn không phục vụ chương trình này."));
            return (chosen, null);
        }

        chosen = (program.DefaultPipelineId is { } dp ? candidates.FirstOrDefault(p => p.Id == dp) : null)
                 ?? candidates.FirstOrDefault(p => p.IsDefaultForScope && Serves(p));
        if (chosen is null)
        {
            var serving = candidates.Where(p => p.Programs.Any(x => x.ProgramId == program.Id)).ToList();
            if (serving.Count == 0)
                serving = candidates.Where(Serves).ToList();
            if (serving.Count == 1)
                chosen = serving[0];
        }
        return chosen is null
            ? (null, ("CRM_PIPELINE_REQUIRED", "Không xác định được pipeline mặc định cho chương trình này; hãy chọn pipeline."))
            : (chosen, null);
    }

    private async Task<(string Code, string Message)?> ValidateIntakeAsync(Guid? intakeId, Guid? programId, CancellationToken ct)
    {
        if (intakeId is not { } id) return null;
        var intake = await _context.CrmIntakes.AsNoTracking().FirstOrDefaultAsync(i => i.Id == id, ct);
        if (intake is null || intake.ProgramId != programId)
            return ("VALIDATION_ERROR", "Kỳ nhập học không thuộc chương trình của cơ hội.");
        if (intake.Status is not (CrmIntake.Statuses.Planned or CrmIntake.Statuses.Open))
            return ("CRM_INTAKE_CLOSED", "Kỳ nhập học đã đóng; chọn kỳ đang dự kiến hoặc đang mở (BR-CRM-017).");
        return null;
    }

    private async Task<string?> FormCodeAsync(Guid pipelineVersionId, CancellationToken ct) =>
        await (from v in _context.CrmPipelineVersions.AsNoTracking()
               join fv in _context.FormVersions.AsNoTracking() on v.FormVersionId equals fv.Id
               join fd in _context.FormDefinitions.AsNoTracking() on fv.FormDefinitionId equals fd.Id
               where v.Id == pipelineVersionId
               select fd.FormCode).FirstOrDefaultAsync(ct);

    private Task<CrmPipelineVersion?> LoadVersionAsync(Guid id, CancellationToken ct) =>
        _context.CrmPipelineVersions.AsNoTracking().Include(v => v.Stages).Include(v => v.Requirements).Include(v => v.Transitions)
            .FirstOrDefaultAsync(v => v.Id == id, ct);

    private async Task<(CrmOpportunity? Opp, (string Code, string Message)? Error)> LoadForWriteAsync(Guid id, string? rowVersion, CancellationToken ct)
    {
        var opp = await _context.CrmOpportunities.FirstOrDefaultAsync(o => o.Id == id && !o.IsDeleted, ct);
        if (opp is null || !await CanViewAsync(opp, ct))
            return (null, ("NOT_FOUND", "Không tìm thấy cơ hội hoặc bạn không có quyền xem."));
        if (!CrmProgramService.RowVersionMatches(opp.RowVersion, rowVersion))
            return (null, ("CONCURRENCY_CONFLICT", "Cơ hội đã bị thay đổi bởi người khác, vui lòng tải lại."));
        return (opp, null);
    }

    private async Task<CrmOpportunityDto> MapAsync(CrmOpportunity o, CancellationToken ct)
    {
        var ctx = await BuildContextAsync(o, ct);
        var pipeline = await _context.CrmPipelines.AsNoTracking().FirstAsync(p => p.Id == o.PipelineId, ct);
        var lead = await _context.CrmLeads.AsNoTracking().FirstAsync(l => l.Id == o.LeadId, ct);
        var program = o.ProgramId is { } pid ? await _context.CrmPrograms.AsNoTracking().FirstOrDefaultAsync(p => p.Id == pid, ct) : null;
        var intake = o.IntakeId is { } iid ? await _context.CrmIntakes.AsNoTracking().FirstOrDefaultAsync(i => i.Id == iid, ct) : null;
        var owner = await _context.Users.AsNoTracking().Where(u => u.Id == o.AssignedToUserId).Select(u => u.FullName).FirstOrDefaultAsync(ct);
        var buName = await _context.BusinessUnits.AsNoTracking().Where(b => b.Id == o.OwningBusinessUnitId).Select(b => b.Name).FirstOrDefaultAsync(ct);
        var lostText = o.LostReasonId is { } lr ? await _context.CrmLostReasons.AsNoTracking().Where(r => r.Id == lr).Select(r => r.ReasonText).FirstOrDefaultAsync(ct) : null;

        // Lịch sử từ Wf_History (kèm cờ vượt điều kiện trong PayloadJson)
        var history = new List<CrmOpportunityHistoryDto>();
        if (o.WfInstanceId is { } wf)
        {
            var rows = await _context.WorkflowHistories.AsNoTracking().Where(h => h.InstanceId == wf).OrderByDescending(h => h.OccurredAtUtc).ToListAsync(ct);
            var actorIds = rows.Select(r => r.ActorUserId).Distinct().ToList();
            var actors = await _context.Users.AsNoTracking().Where(u => actorIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
            foreach (var h in rows)
            {
                string? overrideReason = null;
                if (!string.IsNullOrEmpty(h.PayloadJson))
                {
                    try
                    {
                        using var doc = JsonDocument.Parse(h.PayloadJson);
                        if (doc.RootElement.ValueKind == JsonValueKind.Object
                            && doc.RootElement.TryGetProperty("gateOverride", out var go) && go.ValueKind == JsonValueKind.Object)
                            overrideReason = go.GetProperty("reason").GetString();
                    }
                    catch (JsonException) { }
                }
                history.Add(new CrmOpportunityHistoryDto
                {
                    Action = h.Action, FromState = h.FromState, ToState = h.ToState, ActorName = actors.GetValueOrDefault(h.ActorUserId),
                    Comments = h.Comments, OccurredAtUtc = h.OccurredAtUtc, GateOverridden = overrideReason is not null, OverrideReason = overrideReason
                });
            }
        }

        // "Vượt điều kiện" còn hiệu lực: lần vào stage hiện tại có override và điều kiện Entry chặn vẫn chưa đạt
        var current = ctx.Doc.Stages.FirstOrDefault(s => s.StageCode == o.StageCode);
        var lastEntry = history.FirstOrDefault(h => h.ToState == o.StageCode);
        var hasOpenOverride = current is not null && lastEntry?.GateOverridden == true
            && CrmStageGateRules.Evaluate(current, current, ctx.Doc.Requirements.Where(r => r.Kind == "Entry").ToList(), ctx.Facts)
                .Any(r => r.IsBlocking && r.Status == CrmGateStatuses.Fail);

        // Checklist
        var oppItems = await _context.CrmOpportunityChecklistItems.AsNoTracking().Where(i => i.OpportunityId == o.Id).ToListAsync(ct);
        var completerIds = oppItems.Where(i => i.CompletedByUserId.HasValue).Select(i => i.CompletedByUserId!.Value).Distinct().ToList();
        var completers = await _context.Users.AsNoTracking().Where(u => completerIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
        var templateHeads = await _context.CrmChecklistTemplates.AsNoTracking().Where(t => ctx.ChecklistTemplates.Keys.Contains(t.Id))
            .ToDictionaryAsync(t => t.Id, t => new { t.Code, t.Name }, ct);
        var checklist = ctx.ChecklistTemplates.SelectMany(kv => kv.Value.Select(i =>
        {
            var rec = oppItems.FirstOrDefault(x => x.TemplateId == kv.Key && x.ItemCode == i.ItemCode);
            return new CrmOpportunityChecklistItemDto
            {
                TemplateId = kv.Key,
                TemplateCode = templateHeads.GetValueOrDefault(kv.Key)?.Code ?? string.Empty,
                TemplateName = templateHeads.GetValueOrDefault(kv.Key)?.Name ?? string.Empty,
                ItemCode = i.ItemCode,
                Label = i.Label,
                EvidenceType = i.EvidenceType,
                DocumentCode = i.DocumentCode,
                IsMandatory = i.IsMandatory,
                AllowWaive = i.AllowWaive,
                Status = rec?.Status ?? CrmOpportunityChecklistItem.Statuses.Pending,
                WaiveReason = rec?.WaiveReason,
                CompletedAtUtc = rec?.CompletedAtUtc,
                CompletedByName = rec?.CompletedByUserId is { } cb ? completers.GetValueOrDefault(cb) : null
            };
        })).ToList();

        return new CrmOpportunityDto
        {
            Id = o.Id,
            OpportunityCode = o.OpportunityCode,
            LeadId = o.LeadId,
            LeadCode = lead.LeadCode,
            StudentName = await StudentNameAsync(lead, ct),
            StudentPartyId = o.StudentPartyId,
            PipelineId = o.PipelineId,
            PipelineCode = pipeline.Code,
            PipelineName = pipeline.Name,
            PipelineVersionId = o.PipelineVersionId,
            PipelineVersionNo = ctx.Doc.VersionNo,
            StageCode = o.StageCode,
            StageCategory = o.StageCategory,
            StageEnteredAtUtc = o.StageEnteredAtUtc,
            ProgramId = o.ProgramId,
            ProgramName = program?.Name,
            IntakeId = o.IntakeId,
            IntakeName = intake?.Name,
            IntakeStatus = intake?.Status,
            EstimatedValue = o.EstimatedValue,
            ProbabilityPercent = o.ProbabilityPercent,
            ExpectedClosingDate = o.ExpectedClosingDate,
            AssignedToUserId = o.AssignedToUserId,
            AssignedToName = owner,
            OwningLegalEntityId = o.OwningLegalEntityId,
            OwningBusinessUnitId = o.OwningBusinessUnitId,
            OwningBusinessUnitName = buName,
            OwningBranchId = o.OwningBranchId,
            BrandCode = o.BrandCode,
            LostReasonId = o.LostReasonId,
            LostReasonText = lostText,
            LostNotes = o.LostNotes,
            ClosedAtUtc = o.ClosedAtUtc,
            FormCode = ctx.FormCode,
            HasOpenOverride = hasOpenOverride,
            Stages = ctx.Doc.Stages
                .OrderBy(s => s.Category is CrmStageCategories.Won or CrmStageCategories.Lost ? 1 : 0).ThenBy(s => s.DisplayOrder)
                .Select(s => new CrmOpportunityStageDto
                {
                    StageCode = s.StageCode, Name = s.Name, Category = s.Category, DefaultProbability = s.DefaultProbability,
                    DisplayOrder = s.DisplayOrder, ColorToken = s.ColorToken, GuidanceMarkdown = s.GuidanceMarkdown,
                    KeyFieldCodes = s.KeyFieldCodes, IsCurrent = s.StageCode == o.StageCode
                }).ToList(),
            Checklist = checklist,
            History = history,
            Capabilities = new CrmOpportunityCapabilitiesDto
            {
                CanEdit = await CanEditAsync(o, CrmOpportunityPermissions.Edit, ct),
                CanWin = await CanEditAsync(o, CrmOpportunityPermissions.Win, ct),
                CanClose = await CanEditAsync(o, CrmOpportunityPermissions.Close, ct),
                CanOverride = await HasScopedAsync(CrmOpportunityPermissions.StageOverride, o.OwningLegalEntityId, o.OwningBusinessUnitId, o.OwningBranchId, ct)
            },
            RowVersion = CrmProgramService.ToBase64(o.RowVersion)
        };
    }

    /// <summary>Tên học sinh (participant IsStudent) nếu có, ngược lại tên người để lại thông tin.</summary>
    private async Task<string> StudentNameAsync(CrmLead lead, CancellationToken ct)
    {
        var name = await _context.CrmLeadParticipants.AsNoTracking()
            .Where(p => p.LeadId == lead.Id && p.IsStudent && !p.IsDeleted).Select(p => p.FullName).FirstOrDefaultAsync(ct);
        return string.IsNullOrWhiteSpace(name) ? lead.FullName : name;
    }

    private static bool IsDone(string? status) =>
        status is CrmOpportunityChecklistItem.Statuses.Done or CrmOpportunityChecklistItem.Statuses.Waived;

    // ------------------------------------------------------------------ quyền

    private async Task<bool> IsOwnAsync(CrmOpportunity o, CancellationToken ct) =>
        _currentUser.UserId is { } uid && o.AssignedToUserId == uid && await HasAnyAsync(CrmPermissions.LeadOwn, ct);

    private async Task<bool> CanViewAsync(CrmOpportunity o, CancellationToken ct) =>
        await HasScopedAsync(CrmOpportunityPermissions.View, o.OwningLegalEntityId, o.OwningBusinessUnitId, o.OwningBranchId, ct)
        || await IsOwnAsync(o, ct);

    /// <summary>Theo phạm vi; hoặc cơ hội của mình (Win cần thêm crm.opportunity.win ở bất kỳ phạm vi nào).</summary>
    private async Task<bool> CanEditAsync(CrmOpportunity o, string permission, CancellationToken ct)
    {
        if (await HasScopedAsync(permission, o.OwningLegalEntityId, o.OwningBusinessUnitId, o.OwningBranchId, ct))
            return true;
        if (!await IsOwnAsync(o, ct))
            return false;
        return permission != CrmOpportunityPermissions.Win || await HasAnyAsync(CrmOpportunityPermissions.Win, ct);
    }

    private async Task<bool> HasScopedAsync(string permission, Guid le, Guid bu, Guid? br, CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasPermissionAsync(uid, permission, le, bu, br, ct));

    private async Task<bool> HasAnyAsync(string permission, CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasAnyScopePermissionAsync(uid, permission, ct));

    private async Task<Result> SaveAsync(CancellationToken ct)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
            return Result.Ok();
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Cơ hội đã bị thay đổi bởi người khác, vui lòng tải lại.");
        }
    }

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);
}
