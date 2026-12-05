using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Crm;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>
/// FEAT-12 — Cấu hình đa pipeline có phiên bản. Vòng đời phiên bản: Draft → Submitted → Published → Superseded.
/// Xuất bản = biên dịch sang Wf_DefinitionVersions (CrmPipelineCompiler) trong CÙNG transaction với trạng thái pipeline.
/// Quyền: xem = crm.pipeline.view (mọi phạm vi); soạn/gửi duyệt = crm.pipeline.configure trong khối của pipeline;
/// xuất bản/từ chối = crm.pipeline.publish trong khối của pipeline.
/// </summary>
public partial class CrmPipelineService : ICrmPipelineService
{
    public const string OpportunityEntityType = "CrmOpportunity";

    [GeneratedRegex("^[A-Z][A-Z0-9_]{1,39}$")]
    private static partial Regex CodePattern();

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IWorkflowDefinitionService _workflowDefinitions;

    public CrmPipelineService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IWorkflowDefinitionService workflowDefinitions)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _workflowDefinitions = workflowDefinitions;
    }

    public static string WorkflowCode(string pipelineCode) => $"CRM_PL_{pipelineCode}";

    public IReadOnlyList<CrmPipelineTemplateDto> GetTemplates() => CrmPipelineTemplates.All;

    // =================================================================== PIPELINE

    public async Task<Result<IReadOnlyList<CrmPipelineDto>>> ListAsync(Guid? businessUnitId, string? status, CancellationToken ct = default)
    {
        if (!await CanViewAsync(ct))
            return Result<IReadOnlyList<CrmPipelineDto>>.Fail("FORBIDDEN", "Bạn không có quyền xem cấu hình pipeline.");

        var query = _context.CrmPipelines.AsNoTracking().Include(p => p.Programs).AsQueryable();
        if (businessUnitId.HasValue)
            query = query.Where(p => p.ScopeBusinessUnitId == businessUnitId);
        if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(p => p.Status == status);

        var pipelines = await query.OrderBy(p => p.DisplayOrder).ThenBy(p => p.Name).ToListAsync(ct);
        var result = new List<CrmPipelineDto>();
        foreach (var p in pipelines)
            result.Add(await MapPipelineAsync(p, includeVersions: false, ct));
        return Result<IReadOnlyList<CrmPipelineDto>>.Ok(result);
    }

    public async Task<Result<CrmPipelineDto>> GetAsync(Guid id, CancellationToken ct = default)
    {
        if (!await CanViewAsync(ct))
            return Fail<CrmPipelineDto>("FORBIDDEN", "Bạn không có quyền xem cấu hình pipeline.");
        var p = await _context.CrmPipelines.AsNoTracking().Include(x => x.Programs).FirstOrDefaultAsync(x => x.Id == id, ct);
        return p is null ? Fail<CrmPipelineDto>("NOT_FOUND", "Không tìm thấy pipeline.") : Result<CrmPipelineDto>.Ok(await MapPipelineAsync(p, true, ct));
    }

    public async Task<Result<CrmPipelineDto>> CreateAsync(CreateCrmPipelineRequest request, CancellationToken ct = default)
    {
        var bu = await _context.BusinessUnits.AsNoTracking().FirstOrDefaultAsync(b => b.Id == request.BusinessUnitId, ct);
        if (bu is null)
            return Fail<CrmPipelineDto>("VALIDATION_ERROR", "Khối kinh doanh không tồn tại.");
        if (!await HasAsync(CrmPipelinePermissions.Configure, bu.LegalEntityId, bu.Id, ct))
            return Fail<CrmPipelineDto>("UNAUTHORIZED_SCOPE", "Bạn không có quyền cấu hình pipeline cho khối này.");

        var code = (request.Code ?? string.Empty).Trim().ToUpperInvariant();
        if (!CodePattern().IsMatch(code))
            return Fail<CrmPipelineDto>("VALIDATION_ERROR", "Mã pipeline bắt đầu bằng chữ, chỉ gồm A-Z, 0-9, _ (2–40 ký tự).");
        if (await _context.CrmPipelines.AnyAsync(p => p.Code == code, ct))
            return Fail<CrmPipelineDto>("DUPLICATE_CODE", $"Mã pipeline '{code}' đã tồn tại.");
        if (request.TransitionMode is not ("Free" or "Strict"))
            return Fail<CrmPipelineDto>("VALIDATION_ERROR", "Chế độ chuyển stage phải là Free hoặc Strict.");

        var template = CrmPipelineTemplates.Find(request.TemplateCode ?? "STARTER");
        if (template is null)
            return Fail<CrmPipelineDto>("VALIDATION_ERROR", $"Không có mẫu pipeline '{request.TemplateCode}'.");

        var programError = await ValidateProgramsAsync(request.ProgramIds, bu.Id, ct);
        if (programError is not null)
            return Fail<CrmPipelineDto>("VALIDATION_ERROR", programError);
        if (request.IsDefaultForScope && await HasOtherDefaultAsync(bu.Id, null, ct))
            return Fail<CrmPipelineDto>("VALIDATION_ERROR", "Khối này đã có pipeline mặc định.");

        CrmPipeline pipeline;
        try
        {
            pipeline = new CrmPipeline(code, request.Name, bu.LegalEntityId, bu.Id, request.Description, request.IsDefaultForScope, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<CrmPipelineDto>("VALIDATION_ERROR", ex.Message);
        }
        foreach (var pid in request.ProgramIds.Distinct())
            pipeline.Programs.Add(new CrmPipelineProgram(pipeline.Id, pid));

        var version = new CrmPipelineVersion(pipeline.Id, 1, request.TransitionMode, null,
            template.Code == "STARTER" ? "Phiên bản đầu" : $"Tạo từ mẫu {template.Name}", _currentUser.UserId);
        AddChildren(version, template.Stages, template.Requirements, Array.Empty<CrmStageTransitionDto>());

        _context.CrmPipelines.Add(pipeline);
        _context.CrmPipelineVersions.Add(version);
        await _context.SaveChangesAsync(ct);
        return await GetAsync(pipeline.Id, ct);
    }

    public async Task<Result<CrmPipelineDto>> UpdateAsync(Guid id, UpdateCrmPipelineRequest request, CancellationToken ct = default)
    {
        var pipeline = await _context.CrmPipelines.Include(p => p.Programs).FirstOrDefaultAsync(p => p.Id == id, ct);
        if (pipeline is null)
            return Fail<CrmPipelineDto>("NOT_FOUND", "Không tìm thấy pipeline.");
        if (!await HasAsync(CrmPipelinePermissions.Configure, pipeline.ScopeLegalEntityId, pipeline.ScopeBusinessUnitId, ct))
            return Fail<CrmPipelineDto>("UNAUTHORIZED_SCOPE", "Bạn không có quyền cấu hình pipeline của khối này.");
        if (!CrmProgramService.RowVersionMatches(pipeline.RowVersion, request.RowVersion))
            return Fail<CrmPipelineDto>("CONCURRENCY_CONFLICT", "Pipeline đã bị thay đổi, vui lòng tải lại.");

        var programError = await ValidateProgramsAsync(request.ProgramIds, pipeline.ScopeBusinessUnitId, ct);
        if (programError is not null)
            return Fail<CrmPipelineDto>("VALIDATION_ERROR", programError);
        if (request.IsDefaultForScope && await HasOtherDefaultAsync(pipeline.ScopeBusinessUnitId, pipeline.Id, ct))
            return Fail<CrmPipelineDto>("VALIDATION_ERROR", "Khối này đã có pipeline mặc định khác.");

        try
        {
            pipeline.Update(request.Name, request.Description, request.IsDefaultForScope, request.DisplayOrder, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<CrmPipelineDto>("VALIDATION_ERROR", ex.Message);
        }

        var wanted = request.ProgramIds.Distinct().ToHashSet();
        foreach (var removed in pipeline.Programs.Where(x => !wanted.Contains(x.ProgramId)).ToList())
            pipeline.Programs.Remove(removed);
        foreach (var added in wanted.Where(w => pipeline.Programs.All(x => x.ProgramId != w)))
            pipeline.Programs.Add(new CrmPipelineProgram(pipeline.Id, added));

        var saved = await SaveAsync(ct);
        return saved.Success ? await GetAsync(id, ct) : Fail<CrmPipelineDto>(saved.ErrorCode!, saved.Message!);
    }

    // =================================================================== VERSION

    public async Task<Result<CrmPipelineVersionDocumentDto>> CreateDraftAsync(Guid pipelineId, CancellationToken ct = default)
    {
        var pipeline = await _context.CrmPipelines.AsNoTracking().FirstOrDefaultAsync(p => p.Id == pipelineId, ct);
        if (pipeline is null)
            return Fail<CrmPipelineVersionDocumentDto>("NOT_FOUND", "Không tìm thấy pipeline.");
        if (!await HasAsync(CrmPipelinePermissions.Configure, pipeline.ScopeLegalEntityId, pipeline.ScopeBusinessUnitId, ct))
            return Fail<CrmPipelineVersionDocumentDto>("UNAUTHORIZED_SCOPE", "Bạn không có quyền cấu hình pipeline của khối này.");

        var open = await _context.CrmPipelineVersions.AsNoTracking()
            .FirstOrDefaultAsync(v => v.PipelineId == pipelineId && (v.Status == CrmPipelineVersion.Statuses.Draft || v.Status == CrmPipelineVersion.Statuses.Submitted), ct);
        if (open is not null)
            return Fail<CrmPipelineVersionDocumentDto>("CRM_PIPELINE_DRAFT_EXISTS", $"Pipeline đang có bản v{open.VersionNo} ({open.Status}); hoàn tất hoặc xóa bản đó trước.");
        if (pipeline.CurrentPublishedVersionId is not { } publishedId)
            return Fail<CrmPipelineVersionDocumentDto>("VALIDATION_ERROR", "Pipeline chưa có phiên bản xuất bản để sao chép.");

        var source = await LoadVersionAsync(publishedId, tracking: false, ct);
        var nextNo = await _context.CrmPipelineVersions.Where(v => v.PipelineId == pipelineId).MaxAsync(v => v.VersionNo, ct) + 1;
        var draft = new CrmPipelineVersion(pipelineId, nextNo, source!.TransitionMode, source.FormVersionId, null, _currentUser.UserId);
        var doc = MapDocument(source, pipeline);
        AddChildren(draft, doc.Stages, doc.Requirements, doc.Transitions);
        _context.CrmPipelineVersions.Add(draft);
        await _context.SaveChangesAsync(ct);
        return await GetVersionAsync(draft.Id, ct);
    }

    public async Task<Result<CrmPipelineVersionDocumentDto>> GetVersionAsync(Guid versionId, CancellationToken ct = default)
    {
        if (!await CanViewAsync(ct))
            return Fail<CrmPipelineVersionDocumentDto>("FORBIDDEN", "Bạn không có quyền xem cấu hình pipeline.");
        var version = await LoadVersionAsync(versionId, tracking: false, ct);
        if (version is null)
            return Fail<CrmPipelineVersionDocumentDto>("NOT_FOUND", "Không tìm thấy phiên bản pipeline.");
        var pipeline = await _context.CrmPipelines.AsNoTracking().FirstAsync(p => p.Id == version.PipelineId, ct);

        var doc = MapDocument(version, pipeline);
        var canConfigure = await HasAsync(CrmPipelinePermissions.Configure, pipeline.ScopeLegalEntityId, pipeline.ScopeBusinessUnitId, ct);
        var canPublish = await HasAsync(CrmPipelinePermissions.Publish, pipeline.ScopeLegalEntityId, pipeline.ScopeBusinessUnitId, ct);
        doc.IsEditable = version.IsEditable && canConfigure;
        doc.CanSubmit = version.Status == CrmPipelineVersion.Statuses.Draft && canConfigure;
        doc.CanPublish = version.Status == CrmPipelineVersion.Statuses.Submitted && canPublish;
        return Result<CrmPipelineVersionDocumentDto>.Ok(doc);
    }

    public async Task<Result<CrmPipelineVersionDocumentDto>> SaveVersionAsync(Guid versionId, SaveCrmPipelineVersionRequest request, CancellationToken ct = default)
    {
        var (version, pipeline, error) = await LoadForWriteAsync(versionId, CrmPipelinePermissions.Configure, request.RowVersion, ct);
        if (error is not null)
            return Fail<CrmPipelineVersionDocumentDto>(error.Value.Code, error.Value.Message);
        if (!version!.IsEditable)
            return Fail<CrmPipelineVersionDocumentDto>("VERSION_NOT_EDITABLE", "Chỉ sửa được bản nháp; bản đã gửi duyệt hoặc xuất bản là bất biến.");

        var stages = NormalizeStages(request.Stages);
        var transitions = request.TransitionMode == "Strict"
            ? request.Transitions.GroupBy(t => (t.FromStageCode.Trim().ToUpperInvariant(), t.ToStageCode.Trim().ToUpperInvariant())).Select(g => g.First()).ToList()
            : new List<CrmStageTransitionDto>();

        var validation = await ValidateDocumentAsync(pipeline!, version, request.TransitionMode, request.FormVersionId, stages, request.Requirements, transitions, ct);
        var blocking = validation.Errors.Where(e => CrmPipelineValidator.BlockingOnSave.Contains(e.Code)).ToList();
        if (blocking.Count > 0)
            return InvalidResult<CrmPipelineVersionDocumentDto>("Cấu hình chưa lưu được", blocking);

        try
        {
            version.SetSettings(request.TransitionMode, request.FormVersionId, request.ChangeNote, _currentUser.UserId);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail<CrmPipelineVersionDocumentDto>("VALIDATION_ERROR", ex.Message);
        }

        // Thay toàn bộ cấu hình con của bản nháp (bản nháp chưa ai dùng nên thay thế an toàn).
        // Hai lần lưu (xóa rồi chèn, tránh đụng unique (VersionId, StageCode)) trong một transaction.
        var strategy = _context.Database.CreateExecutionStrategy();
        var saved = await strategy.ExecuteAsync(async () =>
        {
            var ownsTx = _context.Database.CurrentTransaction == null
                         && _context.Database.ProviderName != "Microsoft.EntityFrameworkCore.InMemory";
            await using var tx = ownsTx ? await _context.Database.BeginTransactionAsync(ct) : null;

            _context.CrmStageTransitions.RemoveRange(version.Transitions);
            _context.CrmStageRequirements.RemoveRange(version.Requirements);
            _context.CrmPipelineStages.RemoveRange(version.Stages);
            var first = await SaveAsync(ct);
            if (!first.Success)
                return first;

            version.Stages.Clear();
            version.Requirements.Clear();
            version.Transitions.Clear();
            AddChildren(version, stages, request.Requirements, transitions);
            // Bản ghi con đã có khóa Guid: phải Add tường minh, nếu không EF coi là bản ghi cũ (Modified) khi phát hiện qua navigation.
            _context.CrmPipelineStages.AddRange(version.Stages);
            _context.CrmStageRequirements.AddRange(version.Requirements);
            _context.CrmStageTransitions.AddRange(version.Transitions);
            version.Touch(_currentUser.UserId);

            var second = await SaveAsync(ct);
            if (second.Success && tx is not null)
                await tx.CommitAsync(ct);
            return second;
        });
        return saved.Success ? await GetVersionAsync(versionId, ct) : Fail<CrmPipelineVersionDocumentDto>(saved.ErrorCode!, saved.Message!);
    }

    public async Task<Result> DiscardDraftAsync(Guid versionId, CancellationToken ct = default)
    {
        var version = await LoadVersionAsync(versionId, tracking: true, ct);
        if (version is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy phiên bản pipeline.");
        var pipeline = await _context.CrmPipelines.FirstAsync(p => p.Id == version.PipelineId, ct);
        if (!await HasAsync(CrmPipelinePermissions.Configure, pipeline.ScopeLegalEntityId, pipeline.ScopeBusinessUnitId, ct))
            return Result.Fail("UNAUTHORIZED_SCOPE", "Bạn không có quyền cấu hình pipeline của khối này.");
        if (version.Status != CrmPipelineVersion.Statuses.Draft)
            return Result.Fail("VERSION_NOT_EDITABLE", "Chỉ xóa được bản nháp chưa gửi duyệt.");
        if (pipeline.CurrentPublishedVersionId is null)
            return Result.Fail("VALIDATION_ERROR", "Không xóa được phiên bản duy nhất của pipeline chưa từng xuất bản.");

        _context.CrmStageTransitions.RemoveRange(version.Transitions);
        _context.CrmStageRequirements.RemoveRange(version.Requirements);
        _context.CrmPipelineStages.RemoveRange(version.Stages);
        _context.CrmPipelineVersions.Remove(version);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã xóa bản nháp.");
    }

    public async Task<Result<CrmPipelineValidationResultDto>> ValidateAsync(Guid versionId, CancellationToken ct = default)
    {
        if (!await CanViewAsync(ct))
            return Result<CrmPipelineValidationResultDto>.Fail("FORBIDDEN", "Bạn không có quyền xem cấu hình pipeline.");
        var version = await LoadVersionAsync(versionId, tracking: false, ct);
        if (version is null)
            return Result<CrmPipelineValidationResultDto>.Fail("NOT_FOUND", "Không tìm thấy phiên bản pipeline.");
        var pipeline = await _context.CrmPipelines.AsNoTracking().FirstAsync(p => p.Id == version.PipelineId, ct);
        var doc = MapDocument(version, pipeline);
        return Result<CrmPipelineValidationResultDto>.Ok(
            await ValidateDocumentAsync(pipeline, version, doc.TransitionMode, doc.FormVersionId, doc.Stages, doc.Requirements, doc.Transitions, ct));
    }

    public async Task<Result<CrmPipelineVersionDocumentDto>> SubmitAsync(Guid versionId, CrmPipelineVersionActionRequest request, CancellationToken ct = default)
    {
        var (version, pipeline, error) = await LoadForWriteAsync(versionId, CrmPipelinePermissions.Configure, request.RowVersion, ct);
        if (error is not null)
            return Fail<CrmPipelineVersionDocumentDto>(error.Value.Code, error.Value.Message);
        if (version!.Status != CrmPipelineVersion.Statuses.Draft)
            return Fail<CrmPipelineVersionDocumentDto>("INVALID_VERSION_STATUS", "Chỉ gửi duyệt được bản nháp.");

        var full = await FullValidationAsync(pipeline!, version, ct);
        if (!full.IsValid)
            return InvalidResult<CrmPipelineVersionDocumentDto>("Cấu hình chưa hợp lệ, chưa gửi duyệt được", full.Errors);

        version.Submit(_currentUser.UserId);
        if (!string.IsNullOrWhiteSpace(request.Comment))
            version.SetChangeNoteOnSubmit(request.Comment);
        var saved = await SaveAsync(ct);
        return saved.Success ? await GetVersionAsync(versionId, ct) : Fail<CrmPipelineVersionDocumentDto>(saved.ErrorCode!, saved.Message!);
    }

    public async Task<Result<CrmPipelineVersionDocumentDto>> RejectAsync(Guid versionId, CrmPipelineVersionActionRequest request, CancellationToken ct = default)
    {
        var (version, _, error) = await LoadForWriteAsync(versionId, CrmPipelinePermissions.Publish, request.RowVersion, ct);
        if (error is not null)
            return Fail<CrmPipelineVersionDocumentDto>(error.Value.Code, error.Value.Message);
        if (version!.Status != CrmPipelineVersion.Statuses.Submitted)
            return Fail<CrmPipelineVersionDocumentDto>("INVALID_VERSION_STATUS", "Chỉ từ chối được bản đang chờ xuất bản.");
        if (string.IsNullOrWhiteSpace(request.Comment))
            return Fail<CrmPipelineVersionDocumentDto>("COMMENT_REQUIRED", "Nhập lý do từ chối để người soạn biết cần sửa gì.");

        version.Reject(_currentUser.UserId);
        version.SetChangeNoteOnSubmit($"Bị từ chối: {request.Comment.Trim()}");
        var saved = await SaveAsync(ct);
        return saved.Success ? await GetVersionAsync(versionId, ct) : Fail<CrmPipelineVersionDocumentDto>(saved.ErrorCode!, saved.Message!);
    }

    public async Task<Result<CrmPipelineVersionDocumentDto>> PublishAsync(Guid versionId, CrmPipelineVersionActionRequest request, CancellationToken ct = default)
    {
        var (version, pipeline, error) = await LoadForWriteAsync(versionId, CrmPipelinePermissions.Publish, request.RowVersion, ct);
        if (error is not null)
            return Fail<CrmPipelineVersionDocumentDto>(error.Value.Code, error.Value.Message);
        if (version!.Status != CrmPipelineVersion.Statuses.Submitted)
            return Fail<CrmPipelineVersionDocumentDto>("INVALID_VERSION_STATUS", "Chỉ xuất bản được bản đang chờ xuất bản.");

        var full = await FullValidationAsync(pipeline!, version, ct);
        if (!full.IsValid)
            return InvalidResult<CrmPipelineVersionDocumentDto>("Cấu hình không còn hợp lệ, chưa xuất bản được", full.Errors);

        // Guardrail AS-A-03: tối đa 10 pipeline Active / khối (chỉ xét khi pipeline lần đầu thành Active).
        if (pipeline!.Status != CrmPipeline.Statuses.Active)
        {
            var activeCount = await _context.CrmPipelines.CountAsync(p => p.ScopeBusinessUnitId == pipeline.ScopeBusinessUnitId
                && p.ObjectType == pipeline.ObjectType && p.Status == CrmPipeline.Statuses.Active, ct);
            if (activeCount >= CrmPipelineLimits.MaxActivePipelinesPerBusinessUnit)
                return Fail<CrmPipelineVersionDocumentDto>("CRM_PIPELINE_LIMIT",
                    $"Khối đã có {activeCount} pipeline đang dùng (tối đa {CrmPipelineLimits.MaxActivePipelinesPerBusinessUnit}).");
        }

        var doc = MapDocument(version, pipeline);
        var json = CrmPipelineCompiler.Compile(doc.TransitionMode, doc.Stages, doc.Transitions);
        var published = await _workflowDefinitions.PublishVersionAsync(new PublishWorkflowDefinitionVersionRequest
        {
            Code = WorkflowCode(pipeline.Code),
            Name = $"Pipeline {pipeline.Name}",
            Description = $"Biên dịch từ pipeline CRM {pipeline.Code} v{version.VersionNo}",
            EntityType = OpportunityEntityType,
            DefinitionJson = json
        }, autoSave: false, ct);
        if (!published.Success)
            return Fail<CrmPipelineVersionDocumentDto>(published.ErrorCode ?? "WORKFLOW_PUBLISH_FAILED", published.Message ?? "Không biên dịch được pipeline.");

        if (pipeline.CurrentPublishedVersionId is { } previousId)
        {
            var previous = await _context.CrmPipelineVersions.FirstAsync(v => v.Id == previousId, ct);
            previous.Supersede();
        }

        version.Publish(published.Data!.DefinitionVersionId, _currentUser.UserId);
        pipeline.MarkPublished(version.Id, published.Data.DefinitionId, _currentUser.UserId);

        var saved = await SaveAsync(ct);
        return saved.Success ? await GetVersionAsync(versionId, ct) : Fail<CrmPipelineVersionDocumentDto>(saved.ErrorCode!, saved.Message!);
    }

    public async Task<Result<CrmPipelineDiffDto>> DiffAsync(Guid versionId, Guid? againstVersionId, CancellationToken ct = default)
    {
        if (!await CanViewAsync(ct))
            return Result<CrmPipelineDiffDto>.Fail("FORBIDDEN", "Bạn không có quyền xem cấu hình pipeline.");
        var version = await LoadVersionAsync(versionId, tracking: false, ct);
        if (version is null)
            return Result<CrmPipelineDiffDto>.Fail("NOT_FOUND", "Không tìm thấy phiên bản pipeline.");
        var pipeline = await _context.CrmPipelines.AsNoTracking().FirstAsync(p => p.Id == version.PipelineId, ct);

        var againstId = againstVersionId ?? (pipeline.CurrentPublishedVersionId != version.Id ? pipeline.CurrentPublishedVersionId : null);
        CrmPipelineVersion? against = null;
        if (againstId is { } aid)
        {
            against = await LoadVersionAsync(aid, tracking: false, ct);
            if (against is null || against.PipelineId != version.PipelineId)
                return Result<CrmPipelineDiffDto>.Fail("VALIDATION_ERROR", "Phiên bản so sánh không thuộc cùng pipeline.");
        }

        var diff = new CrmPipelineDiffDto { VersionId = version.Id, VersionNo = version.VersionNo, AgainstVersionId = against?.Id, AgainstVersionNo = against?.VersionNo };
        diff.Lines = CrmPipelineDiff.Compute(against is null ? null : MapDocument(against, pipeline), MapDocument(version, pipeline));
        return Result<CrmPipelineDiffDto>.Ok(diff);
    }

    // =================================================================== helpers

    private async Task<CrmPipelineValidationResultDto> FullValidationAsync(CrmPipeline pipeline, CrmPipelineVersion version, CancellationToken ct)
    {
        var doc = MapDocument(version, pipeline);
        return await ValidateDocumentAsync(pipeline, version, doc.TransitionMode, doc.FormVersionId, doc.Stages, doc.Requirements, doc.Transitions, ct);
    }

    private async Task<CrmPipelineValidationResultDto> ValidateDocumentAsync(
        CrmPipeline pipeline, CrmPipelineVersion version, string mode, Guid? formVersionId,
        IReadOnlyList<CrmPipelineStageDto> stages, IReadOnlyList<CrmStageRequirementDto> requirements,
        IReadOnlyList<CrmStageTransitionDto> transitions, CancellationToken ct)
    {
        var formFields = new HashSet<string>();
        if (formVersionId is { } fvId)
        {
            var codes = await _context.FormFields.AsNoTracking().Where(f => f.FormVersionId == fvId).Select(f => f.FieldCode).ToListAsync(ct);
            formFields = codes.Select(c => c.ToLowerInvariant()).ToHashSet();
        }

        var publishedStatuses = new List<string> { CrmPipelineVersion.Statuses.Published, CrmPipelineVersion.Statuses.Superseded };
        var prior = await (from v in _context.CrmPipelineVersions.AsNoTracking()
                           join s in _context.CrmPipelineStages.AsNoTracking() on v.Id equals s.PipelineVersionId
                           where v.PipelineId == pipeline.Id && v.Id != version.Id && publishedStatuses.Contains(v.Status)
                           select new { s.StageCode, s.Category, v.VersionNo }).ToListAsync(ct);
        var priorCategories = prior.GroupBy(x => x.StageCode)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.VersionNo).First().Category);

        return CrmPipelineValidator.Validate(mode, stages, requirements, transitions, formFields, priorCategories);
    }

    private async Task<(CrmPipelineVersion? Version, CrmPipeline? Pipeline, (string Code, string Message)? Error)> LoadForWriteAsync(
        Guid versionId, string permission, string? rowVersion, CancellationToken ct)
    {
        var version = await LoadVersionAsync(versionId, tracking: true, ct);
        if (version is null)
            return (null, null, ("NOT_FOUND", "Không tìm thấy phiên bản pipeline."));
        var pipeline = await _context.CrmPipelines.FirstAsync(p => p.Id == version.PipelineId, ct);
        if (!await HasAsync(permission, pipeline.ScopeLegalEntityId, pipeline.ScopeBusinessUnitId, ct))
            return (null, null, ("UNAUTHORIZED_SCOPE", permission == CrmPipelinePermissions.Publish
                ? "Xuất bản / từ chối cần quyền crm.pipeline.publish trong khối của pipeline."
                : "Bạn không có quyền cấu hình pipeline của khối này."));
        if (!CrmProgramService.RowVersionMatches(version.RowVersion, rowVersion))
            return (null, null, ("CONCURRENCY_CONFLICT", "Phiên bản pipeline đã bị thay đổi, vui lòng tải lại."));
        return (version, pipeline, null);
    }

    private Task<CrmPipelineVersion?> LoadVersionAsync(Guid id, bool tracking, CancellationToken ct)
    {
        var q = _context.CrmPipelineVersions.Include(v => v.Stages).Include(v => v.Requirements).Include(v => v.Transitions);
        return (tracking ? q : q.AsNoTracking()).FirstOrDefaultAsync(v => v.Id == id, ct);
    }

    private static List<CrmPipelineStageDto> NormalizeStages(IEnumerable<CrmPipelineStageDto> stages) =>
        stages.Select(s =>
        {
            s.StageCode = (s.StageCode ?? string.Empty).Trim().ToUpperInvariant();
            if (s.Category == CrmStageCategories.Won) s.DefaultProbability = 100;
            if (s.Category == CrmStageCategories.Lost) s.DefaultProbability = 0;
            s.KeyFieldCodes = s.KeyFieldCodes.Where(k => !string.IsNullOrWhiteSpace(k)).Select(k => k.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            return s;
        }).ToList();

    private static void AddChildren(CrmPipelineVersion version, IEnumerable<CrmPipelineStageDto> stages,
        IEnumerable<CrmStageRequirementDto> requirements, IEnumerable<CrmStageTransitionDto> transitions)
    {
        var stageList = stages.ToList();
        var category = stageList.ToDictionary(s => s.StageCode.Trim().ToUpperInvariant(), s => s.Category);
        foreach (var s in stageList)
            version.Stages.Add(new CrmPipelineStage(version.Id, s.StageCode, s.Name, s.NameEn, s.DisplayOrder, s.Category,
                s.DefaultProbability, s.ColorToken, s.GuidanceMarkdown,
                s.KeyFieldCodes.Count == 0 ? null : JsonSerializer.Serialize(s.KeyFieldCodes), s.RottingDays, s.IsInitial));
        foreach (var q in requirements)
            version.Requirements.Add(new CrmStageRequirement(version.Id, q.StageCode, q.Kind, q.RequirementType, q.FieldCode,
                q.ChecklistTemplateId, q.ActivityType, q.ActivityOutcome, q.MinCount, q.ParticipantRole, q.ConsentPurposeCode,
                q.IsBlocking, q.Message, q.DisplayOrder));
        foreach (var t in transitions)
        {
            var to = t.ToStageCode.Trim().ToUpperInvariant();
            var action = string.IsNullOrWhiteSpace(t.ActionCode)
                ? CrmPipelineCompiler.DefaultActionCode(to, category.GetValueOrDefault(to, CrmStageCategories.Open))
                : t.ActionCode;
            version.Transitions.Add(new CrmStageTransition(version.Id, t.FromStageCode, to, action, t.RequiresComment, t.RequiresLostReason,
                t.PopupFieldCodes.Count == 0 ? null : JsonSerializer.Serialize(t.PopupFieldCodes)));
        }
    }

    internal static CrmPipelineVersionDocumentDto MapDocument(CrmPipelineVersion v, CrmPipeline p) => new()
    {
        VersionId = v.Id,
        PipelineId = p.Id,
        PipelineCode = p.Code,
        PipelineName = p.Name,
        VersionNo = v.VersionNo,
        Status = v.Status,
        TransitionMode = v.TransitionMode,
        FormVersionId = v.FormVersionId,
        ChangeNote = v.ChangeNote,
        RowVersion = CrmProgramService.ToBase64(v.RowVersion),
        Stages = v.Stages.OrderBy(s => s.DisplayOrder).ThenBy(s => s.StageCode).Select(s => new CrmPipelineStageDto
        {
            StageCode = s.StageCode,
            Name = s.Name,
            NameEn = s.NameEn,
            DisplayOrder = s.DisplayOrder,
            Category = s.Category,
            DefaultProbability = s.DefaultProbability,
            ColorToken = s.ColorToken,
            GuidanceMarkdown = s.GuidanceMarkdown,
            KeyFieldCodes = string.IsNullOrEmpty(s.KeyFieldCodes) ? new List<string>() : JsonSerializer.Deserialize<List<string>>(s.KeyFieldCodes) ?? new List<string>(),
            RottingDays = s.RottingDays,
            IsInitial = s.IsInitial
        }).ToList(),
        Requirements = v.Requirements.OrderBy(r => r.StageCode).ThenBy(r => r.DisplayOrder).Select(r => new CrmStageRequirementDto
        {
            StageCode = r.StageCode,
            Kind = r.Kind,
            RequirementType = r.RequirementType,
            FieldCode = r.FieldCode,
            ChecklistTemplateId = r.ChecklistTemplateId,
            ActivityType = r.ActivityType,
            ActivityOutcome = r.ActivityOutcome,
            MinCount = r.MinCount,
            ParticipantRole = r.ParticipantRole,
            ConsentPurposeCode = r.ConsentPurposeCode,
            IsBlocking = r.IsBlocking,
            Message = r.Message,
            DisplayOrder = r.DisplayOrder
        }).ToList(),
        Transitions = v.Transitions.OrderBy(t => t.FromStageCode).ThenBy(t => t.ToStageCode).Select(t => new CrmStageTransitionDto
        {
            FromStageCode = t.FromStageCode,
            ToStageCode = t.ToStageCode,
            ActionCode = t.ActionCode,
            RequiresComment = t.RequiresComment,
            RequiresLostReason = t.RequiresLostReason,
            PopupFieldCodes = string.IsNullOrEmpty(t.PopupFieldCodes) ? new List<string>() : JsonSerializer.Deserialize<List<string>>(t.PopupFieldCodes) ?? new List<string>()
        }).ToList()
    };

    private async Task<CrmPipelineDto> MapPipelineAsync(CrmPipeline p, bool includeVersions, CancellationToken ct)
    {
        var versions = await _context.CrmPipelineVersions.AsNoTracking().Where(v => v.PipelineId == p.Id)
            .OrderByDescending(v => v.VersionNo)
            .Select(v => new { v.Id, v.VersionNo, v.Status, v.TransitionMode, v.ChangeNote, v.CreatedAtUtc, v.SubmittedAtUtc, v.PublishedAtUtc, v.PublishedByUserId, StageCount = v.Stages.Count })
            .ToListAsync(ct);
        var programIds = p.Programs.Select(x => x.ProgramId).ToList();
        var programCodes = await _context.CrmPrograms.AsNoTracking().Where(x => programIds.Contains(x.Id)).Select(x => x.Code).ToListAsync(ct);
        var buName = await _context.BusinessUnits.AsNoTracking().Where(b => b.Id == p.ScopeBusinessUnitId).Select(b => b.Name).FirstOrDefaultAsync(ct);
        var publisherIds = versions.Where(v => v.PublishedByUserId.HasValue).Select(v => v.PublishedByUserId!.Value).Distinct().ToList();
        var publishers = includeVersions
            ? await _context.Users.AsNoTracking().Where(u => publisherIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct)
            : new Dictionary<Guid, string>();
        var open = versions.FirstOrDefault(v => v.Status is CrmPipelineVersion.Statuses.Draft or CrmPipelineVersion.Statuses.Submitted);

        return new CrmPipelineDto
        {
            Id = p.Id,
            Code = p.Code,
            Name = p.Name,
            ObjectType = p.ObjectType,
            ScopeLegalEntityId = p.ScopeLegalEntityId,
            ScopeBusinessUnitId = p.ScopeBusinessUnitId,
            ScopeBusinessUnitName = buName,
            Description = p.Description,
            IsDefaultForScope = p.IsDefaultForScope,
            DisplayOrder = p.DisplayOrder,
            Status = p.Status,
            CurrentPublishedVersionId = p.CurrentPublishedVersionId,
            CurrentPublishedVersionNo = versions.FirstOrDefault(v => v.Id == p.CurrentPublishedVersionId)?.VersionNo,
            OpenDraftVersionId = open?.Id,
            OpenDraftStatus = open?.Status,
            ProgramIds = programIds,
            ProgramCodes = programCodes,
            RowVersion = CrmProgramService.ToBase64(p.RowVersion),
            Capabilities = new CrmPipelineCapabilitiesDto
            {
                CanConfigure = await HasAsync(CrmPipelinePermissions.Configure, p.ScopeLegalEntityId, p.ScopeBusinessUnitId, ct),
                CanPublish = await HasAsync(CrmPipelinePermissions.Publish, p.ScopeLegalEntityId, p.ScopeBusinessUnitId, ct)
            },
            Versions = includeVersions
                ? versions.Select(v => new CrmPipelineVersionSummaryDto
                {
                    Id = v.Id,
                    VersionNo = v.VersionNo,
                    Status = v.Status,
                    TransitionMode = v.TransitionMode,
                    StageCount = v.StageCount,
                    ChangeNote = v.ChangeNote,
                    CreatedAtUtc = v.CreatedAtUtc,
                    SubmittedAtUtc = v.SubmittedAtUtc,
                    PublishedAtUtc = v.PublishedAtUtc,
                    PublishedByName = v.PublishedByUserId is { } pub ? publishers.GetValueOrDefault(pub) : null
                }).ToList()
                : new List<CrmPipelineVersionSummaryDto>()
        };
    }

    private async Task<string?> ValidateProgramsAsync(IReadOnlyCollection<Guid> programIds, Guid businessUnitId, CancellationToken ct)
    {
        if (programIds.Count == 0)
            return null;
        var ids = programIds.Distinct().ToList();
        var found = await _context.CrmPrograms.AsNoTracking().Where(p => ids.Contains(p.Id)).Select(p => p.OwningBusinessUnitId).ToListAsync(ct);
        if (found.Count != ids.Count)
            return "Có chương trình không tồn tại.";
        return found.Any(bu => bu != businessUnitId) ? "Pipeline chỉ phục vụ chương trình thuộc cùng khối." : null;
    }

    private Task<bool> HasOtherDefaultAsync(Guid businessUnitId, Guid? exceptId, CancellationToken ct) =>
        _context.CrmPipelines.AnyAsync(p => p.ScopeBusinessUnitId == businessUnitId && p.IsDefaultForScope
            && p.Status != CrmPipeline.Statuses.Retired && p.Id != exceptId, ct);

    private async Task<bool> CanViewAsync(CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasAnyScopePermissionAsync(uid, CrmPipelinePermissions.View, ct));

    private async Task<bool> HasAsync(string permission, Guid legalEntityId, Guid businessUnitId, CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasPermissionAsync(uid, permission, legalEntityId, businessUnitId, null, ct));

    private async Task<Result> SaveAsync(CancellationToken ct)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
            return Result.Ok();
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu pipeline đã bị thay đổi, vui lòng tải lại.");
        }
    }

    private static Result<T> InvalidResult<T>(string message, IEnumerable<CrmPipelineValidationIssueDto> errors) =>
        Result<T>.Fail("CRM_PIPELINE_INVALID", message,
            errors.Select(e => new ErrorDetail { Field = e.StageCode ?? string.Empty, Message = e.Message }).ToList());

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);
}
