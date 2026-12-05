using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>CRM Phase A — Sprint A2: validator, compiler, mẫu pipeline và vòng đời phiên bản Draft → Submitted → Published.</summary>
public class CrmPhaseA2PipelineTests : IDisposable
{
    private static readonly IReadOnlySet<string> NoFormFields = new HashSet<string>();
    private static readonly IReadOnlyDictionary<string, string> NoPrior = new Dictionary<string, string>();

    private readonly ShdOneErpDbContext _context;
    private readonly Mock<IPermissionResolver> _perms = new();
    private readonly HashSet<(Guid User, string Perm, Guid? Bu)> _grants = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly BusinessUnit _buKorea;
    private readonly BusinessUnit _buGermany;
    private readonly Guid _admin = Guid.NewGuid();
    private readonly Guid _buEditor = Guid.NewGuid();

    public CrmPhaseA2PipelineTests()
    {
        _context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase($"CrmA2_{Guid.NewGuid()}").Options);
        _buKorea = new BusinessUnit(_le, "BU_KR", "Du học Hàn");
        _buGermany = new BusinessUnit(_le, "BU_DE", "Du học Đức");
        _context.AddRange(_buKorea, _buGermany);
        _context.SaveChanges();

        // Trung tâm: soạn + xuất bản mọi khối. Admin khối Hàn: chỉ soạn trong khối Hàn.
        foreach (var p in new[] { CrmPipelinePermissions.View, CrmPipelinePermissions.Configure, CrmPipelinePermissions.Publish })
            _grants.Add((_admin, p, null));
        _grants.Add((_buEditor, CrmPipelinePermissions.View, null));
        _grants.Add((_buEditor, CrmPipelinePermissions.Configure, _buKorea.Id));

        _perms.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid u, string code, Guid? _, Guid? bu, Guid? _, CancellationToken _) => _grants.Contains((u, code, null)) || _grants.Contains((u, code, bu)));
        _perms.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid u, string code, CancellationToken _) => _grants.Any(g => g.User == u && g.Perm == code));
    }

    public void Dispose()
    {
        _context.Database.EnsureDeleted();
        _context.Dispose();
    }

    private CrmPipelineService Svc(Guid userId)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(x => x.UserId).Returns(userId);
        user.Setup(x => x.IsAdmin).Returns(false);
        return new CrmPipelineService(_context, user.Object, _perms.Object, new WorkflowDefinitionService(_context, user.Object));
    }

    private static CrmPipelineStageDto St(string code, string cat, int prob, int order, bool initial = false) =>
        new() { StageCode = code, Name = code, Category = cat, DefaultProbability = prob, DisplayOrder = order, IsInitial = initial };

    private static List<CrmPipelineStageDto> Basic() => new()
    {
        St("SURVEY", "Open", 10, 1, initial: true), St("QUOTE", "Open", 50, 2), St("WON", "Won", 100, 90), St("LOST", "Lost", 0, 99)
    };

    private static CrmPipelineValidationResultDto V(string mode, List<CrmPipelineStageDto> stages,
        List<CrmStageRequirementDto>? reqs = null, List<CrmStageTransitionDto>? trans = null,
        IReadOnlyDictionary<string, string>? prior = null) =>
        CrmPipelineValidator.Validate(mode, stages, reqs ?? new(), trans ?? new(), NoFormFields, prior ?? NoPrior);

    private string Rv(Guid versionId) => Convert.ToBase64String(_context.CrmPipelineVersions.AsNoTracking().First(v => v.Id == versionId).RowVersion);

    // ------------------------------------------------------------------ validator

    [Fact]
    public void Validate_BasicFreePipeline_IsValid_AndCountsTransitions()
    {
        var r = V("Free", Basic());
        r.IsValid.Should().BeTrue(string.Join("; ", r.Errors.Select(e => e.Message)));
        // 2 stage mở × (3 đích khác chính nó) = 6
        r.CompiledTransitionCount.Should().Be(6);
    }

    [Fact]
    public void Validate_MissingWonAndLost_AndNoInitial_Fails()
    {
        var r = V("Free", new() { St("SURVEY", "Open", 10, 1) });
        r.Errors.Select(e => e.Code).Should().Contain(new[] { "NO_WON_STAGE", "NO_LOST_STAGE", "NO_INITIAL_STAGE" });
    }

    [Theory]
    [InlineData("Won", 90)]
    [InlineData("Lost", 5)]
    [InlineData("Open", 100)]
    [InlineData("OnHold", 0)]
    public void Validate_ProbabilityOutOfRangeForCategory_Fails(string category, int prob)
    {
        var stages = Basic();
        stages.Add(St("X_STAGE", category, prob, 5));
        V("Free", stages).Errors.Should().Contain(e => e.Code == "INVALID_PROBABILITY" && e.StageCode == "X_STAGE");
    }

    [Fact]
    public void Validate_BadAndDuplicateCodes_Fail()
    {
        var stages = Basic();
        stages.Add(St("1BAD", "Open", 20, 3));
        stages.Add(St("QUOTE", "Open", 20, 4));
        var codes = V("Free", stages).Errors.Select(e => e.Code).ToList();
        codes.Should().Contain("INVALID_STAGE_CODE").And.Contain("DUPLICATE_STAGE_CODE");
    }

    [Fact]
    public void Validate_TooManyStages_Fails()
    {
        var stages = Enumerable.Range(1, 20).Select(i => St($"S{i:D2}", "Open", 10, i, initial: i == 1)).ToList();
        stages.Add(St("WON", "Won", 100, 90));
        stages.Add(St("LOST", "Lost", 0, 99));
        V("Free", stages).Errors.Should().Contain(e => e.Code == "TOO_MANY_STAGES");
    }

    [Fact]
    public void Validate_RequirementOnUnknownFieldOrMissingParams_Fails()
    {
        var reqs = new List<CrmStageRequirementDto>
        {
            new() { StageCode = "QUOTE", Kind = "Entry", RequirementType = "RequiredField", FieldCode = "gpa_thpt" },
            new() { StageCode = "QUOTE", Kind = "Entry", RequirementType = "RequiredParticipant", ParticipantRole = "Uncle" },
            new() { StageCode = "QUOTE", Kind = "Entry", RequirementType = "RequiredField", FieldCode = "EstimatedValue" }
        };
        var r = V("Free", Basic(), reqs);
        r.Errors.Should().Contain(e => e.Code == "UNKNOWN_FIELD");
        r.Errors.Should().Contain(e => e.Code == "INVALID_REQUIREMENT");
        r.Errors.Count.Should().Be(2, "EstimatedValue thuộc allowlist trường tĩnh");
    }

    [Fact]
    public void Validate_FormFieldIsKnown_WhenPipelineHasForm()
    {
        var reqs = new List<CrmStageRequirementDto> { new() { StageCode = "QUOTE", Kind = "Entry", RequirementType = "RequiredField", FieldCode = "GPA_THPT" } };
        CrmPipelineValidator.Validate("Free", Basic(), reqs, new List<CrmStageTransitionDto>(), new HashSet<string> { "gpa_thpt" }, NoPrior)
            .IsValid.Should().BeTrue();
    }

    [Fact]
    public void Validate_StrictUnreachableAndCannotWin_Fail()
    {
        var stages = Basic();
        stages.Add(St("ORPHAN", "Open", 30, 3));
        var trans = new List<CrmStageTransitionDto> { new() { FromStageCode = "SURVEY", ToStageCode = "QUOTE" } };
        var codes = V("Strict", stages, trans: trans).Errors.Select(e => (e.Code, e.StageCode)).ToList();
        codes.Should().Contain(("STAGE_UNREACHABLE", "ORPHAN"));
        codes.Should().Contain(("STAGE_CANNOT_WIN", "QUOTE"));
    }

    [Fact]
    public void Validate_StrictValidPath_IsValid()
    {
        var trans = new List<CrmStageTransitionDto>
        {
            new() { FromStageCode = "SURVEY", ToStageCode = "QUOTE" },
            new() { FromStageCode = "QUOTE", ToStageCode = "WON" }
        };
        V("Strict", Basic(), trans: trans).IsValid.Should().BeTrue();
    }

    [Fact]
    public void Validate_StageCodeMeaningChanged_Fails()
    {
        var prior = new Dictionary<string, string> { ["QUOTE"] = "OnHold" };
        V("Free", Basic(), prior: prior).Errors.Should().Contain(e => e.Code == "STAGE_CODE_MEANING_CHANGED" && e.StageCode == "QUOTE");
    }

    [Fact]
    public void AllTemplates_AreValid()
    {
        foreach (var t in CrmPipelineTemplates.All)
        {
            var r = V("Free", t.Stages.ToList(), t.Requirements.ToList());
            r.IsValid.Should().BeTrue($"mẫu {t.Code}: {string.Join("; ", r.Errors.Select(e => e.Message))}");
        }
    }

    // ------------------------------------------------------------------ compiler

    [Fact]
    public void Compile_Free_ProducesParsableSchemaWithStateTypes()
    {
        var json = CrmPipelineCompiler.Compile("Free", Basic(), new List<CrmStageTransitionDto>());
        var schema = WorkflowStateMachineParser.ParseAndValidate(json);

        schema.InitialState.Should().Be("SURVEY");
        using var doc = JsonDocument.Parse(json);
        var types = doc.RootElement.GetProperty("states").EnumerateArray()
            .ToDictionary(s => s.GetProperty("code").GetString()!, s => s.GetProperty("stateType").GetInt32());
        types.Should().BeEquivalentTo(new Dictionary<string, int> { ["SURVEY"] = 1, ["QUOTE"] = 2, ["WON"] = 3, ["LOST"] = 4 });
        schema.FindTransition("SURVEY", "MOVE_QUOTE").Should().NotBeNull();
        schema.FindTransition("QUOTE", "WIN_WON").Should().NotBeNull();
        schema.FindTransition("QUOTE", "LOSE_LOST")!.RequiresComment.Should().BeTrue();
        schema.FindTransition("WON", "LOSE_LOST").Should().BeNull("stage kết thúc không có bước chuyển đi");
    }

    [Fact]
    public void Compile_Strict_AlwaysAddsLoseFromEveryOpenStage()
    {
        var trans = new List<CrmStageTransitionDto>
        {
            new() { FromStageCode = "SURVEY", ToStageCode = "QUOTE" },
            new() { FromStageCode = "QUOTE", ToStageCode = "WON" }
        };
        var compiled = CrmPipelineCompiler.BuildTransitions("Strict", Basic(), trans);
        compiled.Select(t => $"{t.From}>{t.To}:{t.Action}").Should().BeEquivalentTo(
            "SURVEY>QUOTE:MOVE_QUOTE", "QUOTE>WON:WIN_WON", "SURVEY>LOST:LOSE_LOST", "QUOTE>LOST:LOSE_LOST");
    }

    // ------------------------------------------------------------------ service lifecycle

    private async Task<CrmPipelineDto> CreateKoreaAsync(Guid userId, string template = "KR_D41_B2C") =>
        (await Svc(userId).CreateAsync(new CreateCrmPipelineRequest
        {
            Code = "kr_d41_b2c", Name = "Du học Hàn D4-1", BusinessUnitId = _buKorea.Id, TemplateCode = template
        })).Data!;

    [Fact]
    public async Task Create_FromTemplate_CreatesDraftV1WithStagesAndRequirements()
    {
        var p = await CreateKoreaAsync(_buEditor);

        p.Code.Should().Be("KR_D41_B2C");
        p.Status.Should().Be("Draft");
        p.OpenDraftStatus.Should().Be("Draft");
        var doc = (await Svc(_buEditor).GetVersionAsync(p.OpenDraftVersionId!.Value)).Data!;
        doc.Stages.Should().HaveCount(8);
        doc.Requirements.Should().HaveCount(6);
        doc.IsEditable.Should().BeTrue();
        doc.CanPublish.Should().BeFalse();
    }

    [Fact]
    public async Task Create_InOtherBusinessUnit_IsUnauthorizedScope()
    {
        var r = await Svc(_buEditor).CreateAsync(new CreateCrmPipelineRequest { Code = "DE_AUSB", Name = "Đức", BusinessUnitId = _buGermany.Id });
        r.ErrorCode.Should().Be("UNAUTHORIZED_SCOPE");
    }

    [Fact]
    public async Task Create_DuplicateCode_IsRejected()
    {
        await CreateKoreaAsync(_admin);
        var r = await Svc(_admin).CreateAsync(new CreateCrmPipelineRequest { Code = "KR_D41_B2C", Name = "x", BusinessUnitId = _buKorea.Id });
        r.ErrorCode.Should().Be("DUPLICATE_CODE");
    }

    [Fact]
    public async Task SaveDraft_AllowsIncompleteButBlocksDbBreakingErrors()
    {
        var p = await CreateKoreaAsync(_admin, "STARTER");
        var vid = p.OpenDraftVersionId!.Value;

        // Chưa có Won: vẫn lưu nháp được
        var incomplete = new SaveCrmPipelineVersionRequest { Stages = new() { St("NEW", "Open", 10, 1, initial: true) }, RowVersion = Rv(vid) };
        (await Svc(_admin).SaveVersionAsync(vid, incomplete)).Success.Should().BeTrue();

        // Xác suất sai loại: vi phạm CHECK của DB → chặn
        var broken = new SaveCrmPipelineVersionRequest { Stages = new() { St("NEW", "Open", 100, 1, initial: true) }, RowVersion = Rv(vid) };
        var r = await Svc(_admin).SaveVersionAsync(vid, broken);
        r.ErrorCode.Should().Be("CRM_PIPELINE_INVALID");
        r.Details.Should().Contain(d => d.Field == "NEW");
    }

    [Fact]
    public async Task Submit_InvalidDraft_IsRejectedWithDetails()
    {
        var p = await CreateKoreaAsync(_admin, "STARTER");
        var vid = p.OpenDraftVersionId!.Value;
        await Svc(_admin).SaveVersionAsync(vid, new SaveCrmPipelineVersionRequest { Stages = new() { St("NEW", "Open", 10, 1, initial: true) }, RowVersion = Rv(vid) });

        var r = await Svc(_admin).SubmitAsync(vid, new CrmPipelineVersionActionRequest { RowVersion = Rv(vid) });

        r.ErrorCode.Should().Be("CRM_PIPELINE_INVALID");
        r.Details!.Select(d => d.Message).Should().Contain(m => m.Contains("Thành công"));
    }

    [Fact]
    public async Task SubmitThenPublish_CompilesWorkflowAndActivatesPipeline()
    {
        var p = await CreateKoreaAsync(_buEditor);
        var vid = p.OpenDraftVersionId!.Value;

        (await Svc(_buEditor).SubmitAsync(vid, new CrmPipelineVersionActionRequest { RowVersion = Rv(vid), Comment = "Bản đầu cho kỳ 3/2027" })).Success.Should().BeTrue();
        // Admin khối không có quyền xuất bản
        (await Svc(_buEditor).PublishAsync(vid, new CrmPipelineVersionActionRequest { RowVersion = Rv(vid) })).ErrorCode.Should().Be("UNAUTHORIZED_SCOPE");

        var pub = await Svc(_admin).PublishAsync(vid, new CrmPipelineVersionActionRequest { RowVersion = Rv(vid) });
        pub.Success.Should().BeTrue(pub.Message);
        pub.Data!.Status.Should().Be("Published");

        var pipeline = await _context.CrmPipelines.AsNoTracking().SingleAsync();
        pipeline.Status.Should().Be("Active");
        pipeline.CurrentPublishedVersionId.Should().Be(vid);
        var wf = await _context.WorkflowDefinitions.AsNoTracking().SingleAsync(d => d.Code == "CRM_PL_KR_D41_B2C");
        wf.EntityType.Should().Be("CrmOpportunity");
        pipeline.WfDefinitionId.Should().Be(wf.Id);
        var wfVersion = await _context.WorkflowDefinitionVersions.AsNoTracking().SingleAsync(v => v.DefinitionId == wf.Id);
        (await _context.CrmPipelineVersions.AsNoTracking().SingleAsync(v => v.Id == vid)).WfDefinitionVersionId.Should().Be(wfVersion.Id);
        WorkflowStateMachineParser.ParseAndValidate(wfVersion.DefinitionJson).InitialState.Should().Be("SURVEY");
    }

    [Fact]
    public async Task PublishV2_SupersedesV1_AndDraftEditsDoNotTouchPublished()
    {
        var p = await CreateKoreaAsync(_admin);
        var v1 = p.OpenDraftVersionId!.Value;
        await Svc(_admin).SubmitAsync(v1, new CrmPipelineVersionActionRequest { RowVersion = Rv(v1) });
        await Svc(_admin).PublishAsync(v1, new CrmPipelineVersionActionRequest { RowVersion = Rv(v1) });

        var draft = (await Svc(_admin).CreateDraftAsync(p.Id)).Data!;
        draft.VersionNo.Should().Be(2);
        draft.Stages.Should().HaveCount(8, "bản nháp sao chép từ bản đang chạy");

        // Bản nháp đang mở → không tạo thêm được
        (await Svc(_admin).CreateDraftAsync(p.Id)).ErrorCode.Should().Be("CRM_PIPELINE_DRAFT_EXISTS");

        var edited = draft.Stages.Where(s => s.StageCode != "ON_HOLD").ToList();
        var save = await Svc(_admin).SaveVersionAsync(draft.VersionId, new SaveCrmPipelineVersionRequest
        {
            Stages = edited, Requirements = draft.Requirements, RowVersion = Rv(draft.VersionId)
        });
        save.Success.Should().BeTrue(save.Message);
        (await _context.CrmPipelineStages.CountAsync(s => s.PipelineVersionId == v1)).Should().Be(8, "phiên bản đã xuất bản là bất biến");

        var diff = (await Svc(_admin).DiffAsync(draft.VersionId, null)).Data!;
        diff.AgainstVersionNo.Should().Be(1);
        diff.Lines.Should().Contain(l => l.Change == "Removed" && l.StageCode == "ON_HOLD");

        await Svc(_admin).SubmitAsync(draft.VersionId, new CrmPipelineVersionActionRequest { RowVersion = Rv(draft.VersionId) });
        (await Svc(_admin).PublishAsync(draft.VersionId, new CrmPipelineVersionActionRequest { RowVersion = Rv(draft.VersionId) })).Success.Should().BeTrue();

        (await _context.CrmPipelineVersions.AsNoTracking().SingleAsync(v => v.Id == v1)).Status.Should().Be("Superseded");
        (await _context.WorkflowDefinitionVersions.CountAsync()).Should().Be(2);
        (await _context.WorkflowDefinitions.AsNoTracking().SingleAsync()).Version.Should().Be(2);
    }

    [Fact]
    public async Task Reject_RequiresComment_AndReturnsToDraft()
    {
        var p = await CreateKoreaAsync(_admin);
        var vid = p.OpenDraftVersionId!.Value;
        await Svc(_admin).SubmitAsync(vid, new CrmPipelineVersionActionRequest { RowVersion = Rv(vid) });

        (await Svc(_admin).RejectAsync(vid, new CrmPipelineVersionActionRequest { RowVersion = Rv(vid) })).ErrorCode.Should().Be("COMMENT_REQUIRED");
        var rejected = await Svc(_admin).RejectAsync(vid, new CrmPipelineVersionActionRequest { RowVersion = Rv(vid), Comment = "Thiếu stage học tiếng" });

        rejected.Data!.Status.Should().Be("Draft");
        rejected.Data.ChangeNote.Should().Contain("Thiếu stage học tiếng");
    }

    [Fact]
    public async Task SaveSubmittedVersion_IsNotEditable()
    {
        var p = await CreateKoreaAsync(_admin);
        var vid = p.OpenDraftVersionId!.Value;
        var doc = (await Svc(_admin).GetVersionAsync(vid)).Data!;
        await Svc(_admin).SubmitAsync(vid, new CrmPipelineVersionActionRequest { RowVersion = Rv(vid) });

        var r = await Svc(_admin).SaveVersionAsync(vid, new SaveCrmPipelineVersionRequest { Stages = doc.Stages, RowVersion = Rv(vid) });

        r.ErrorCode.Should().Be("VERSION_NOT_EDITABLE");
    }

    [Fact]
    public async Task Publish_ChangingCategoryOfPublishedStageCode_IsBlocked()
    {
        var p = await CreateKoreaAsync(_admin);
        var v1 = p.OpenDraftVersionId!.Value;
        await Svc(_admin).SubmitAsync(v1, new CrmPipelineVersionActionRequest { RowVersion = Rv(v1) });
        await Svc(_admin).PublishAsync(v1, new CrmPipelineVersionActionRequest { RowVersion = Rv(v1) });
        var draft = (await Svc(_admin).CreateDraftAsync(p.Id)).Data!;
        foreach (var s in draft.Stages.Where(s => s.StageCode == "ON_HOLD"))
        {
            s.Category = "Open";
            s.DefaultProbability = 20;
        }
        await Svc(_admin).SaveVersionAsync(draft.VersionId, new SaveCrmPipelineVersionRequest { Stages = draft.Stages, Requirements = draft.Requirements, RowVersion = Rv(draft.VersionId) });

        var submit = await Svc(_admin).SubmitAsync(draft.VersionId, new CrmPipelineVersionActionRequest { RowVersion = Rv(draft.VersionId) });

        submit.ErrorCode.Should().Be("CRM_PIPELINE_INVALID");
        submit.Details.Should().Contain(d => d.Field == "ON_HOLD");
    }

    [Fact]
    public async Task Create_SecondDefaultInSameBu_IsRejected()
    {
        await Svc(_admin).CreateAsync(new CreateCrmPipelineRequest { Code = "A_PIPE", Name = "A", BusinessUnitId = _buKorea.Id, IsDefaultForScope = true });
        var r = await Svc(_admin).CreateAsync(new CreateCrmPipelineRequest { Code = "B_PIPE", Name = "B", BusinessUnitId = _buKorea.Id, IsDefaultForScope = true });
        r.ErrorCode.Should().Be("VALIDATION_ERROR");
    }
}
