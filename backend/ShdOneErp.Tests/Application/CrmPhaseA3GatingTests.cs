using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Application.Modules.SystemForms.Services;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>CRM Phase A — Sprint A3: chuyển lead → cơ hội, đánh giá điều kiện stage, vượt điều kiện, checklist, simulator.</summary>
public class CrmPhaseA3GatingTests : IDisposable
{
    private const string LeadLifecycleJson = @"{
        ""initialState"": ""New"",
        ""states"": [
            { ""code"": ""New"", ""name"": ""Mới"", ""stateType"": 1 },
            { ""code"": ""Assigned"", ""name"": ""Đã giao"", ""stateType"": 2 },
            { ""code"": ""Contacted"", ""name"": ""Đã liên hệ"", ""stateType"": 2 },
            { ""code"": ""Qualified"", ""name"": ""Đủ điều kiện"", ""stateType"": 2 },
            { ""code"": ""Converted"", ""name"": ""Đã chuyển đổi"", ""stateType"": 3 }
        ],
        ""transitions"": [
            { ""fromState"": ""New"", ""toState"": ""Assigned"", ""action"": ""ASSIGN"", ""targetStatus"": 1 },
            { ""fromState"": ""Assigned"", ""toState"": ""Contacted"", ""action"": ""LOG_CONTACT"", ""targetStatus"": 1 },
            { ""fromState"": ""Contacted"", ""toState"": ""Qualified"", ""action"": ""QUALIFY"", ""targetStatus"": 1 },
            { ""fromState"": ""Qualified"", ""toState"": ""Converted"", ""action"": ""CONVERT"", ""targetStatus"": 2 }
        ]
    }";

    private readonly ShdOneErpDbContext _context;
    private readonly Mock<IPermissionResolver> _perms = new();
    private readonly HashSet<(Guid User, string Perm)> _grants = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly BusinessUnit _bu;
    private readonly User _admin;
    private readonly User _manager;
    private readonly User _counselor;
    private readonly CrmProgram _program;
    private readonly CrmIntake _openIntake;
    private readonly CrmIntake _closedIntake;
    private readonly CrmLostReason _lostReason;
    private int _seq;

    public CrmPhaseA3GatingTests()
    {
        _context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase($"CrmA3_{Guid.NewGuid()}").Options);
        _bu = new BusinessUnit(_le, "BU_KR", "Du học Hàn");
        _admin = new User("admin", "a@shd.vn", "x", "Quản trị CRM");
        _manager = new User("manager", "m@shd.vn", "x", "Trưởng nhóm");
        _counselor = new User("counselor", "c@shd.vn", "x", "Tư vấn viên");
        _program = new CrmProgram("KR_D41", "Du học Hàn D4-1", "KR", "LanguageStudy", _bu.Id, true, 1, null);
        var catalog = new MasterDataCatalog("STUDENT_INTAKE_TERM", "Kỳ");
        var t1 = new MasterDataItem(catalog.Id, "2027_03", "03/2027");
        var t2 = new MasterDataItem(catalog.Id, "2026_09", "09/2026");
        _openIntake = new CrmIntake(_program.Id, t1.Id, "KR_D41_2027_03", "Kỳ 3/2027", new DateTime(2027, 3, 1), null, null, null, null, null);
        _openIntake.ChangeStatus("Open", null);
        _closedIntake = new CrmIntake(_program.Id, t2.Id, "KR_D41_2026_09", "Kỳ 9/2026", new DateTime(2026, 9, 1), null, null, null, null, null);
        _closedIntake.ChangeStatus("Open", null);
        _closedIntake.ChangeStatus("Closed", null);
        _lostReason = new CrmLostReason("PRICE_HIGH", "Price", "Chi phí cao");
        _context.AddRange(_bu, _admin, _manager, _counselor, _program, catalog, t1, t2, _openIntake, _closedIntake, _lostReason);
        _context.WorkflowDefinitions.Add(new WorkflowDefinition("CRM_LEAD_LIFECYCLE", "Vòng đời lead", "CrmLead", "New", LeadLifecycleJson));
        _context.SaveChanges();

        foreach (var p in new[] { CrmPipelinePermissions.View, CrmPipelinePermissions.Configure, CrmPipelinePermissions.Publish, CrmOpportunityPermissions.ChecklistManage })
            _grants.Add((_admin.Id, p));
        foreach (var p in new[] { CrmPermissions.LeadView, CrmPermissions.LeadEdit, CrmPermissions.LeadAssign, CrmPermissions.LeadCreate, CrmPermissions.ConsultationCreate,
                     CrmOpportunityPermissions.View, CrmOpportunityPermissions.Create, CrmOpportunityPermissions.Edit, CrmOpportunityPermissions.Close,
                     CrmOpportunityPermissions.Win, CrmOpportunityPermissions.StageOverride })
            _grants.Add((_manager.Id, p));
        _grants.Add((_counselor.Id, CrmPermissions.LeadOwn));
        _grants.Add((_counselor.Id, CrmPermissions.LeadCreate));

        _perms.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid u, string code, Guid? _, Guid? _, Guid? _, CancellationToken _) => _grants.Contains((u, code)));
        _perms.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid u, string code, CancellationToken _) => _grants.Contains((u, code)));
        _perms.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid u, string code, CancellationToken _) => _grants.Contains((u, code)));
    }

    public void Dispose()
    {
        _context.Database.EnsureDeleted();
        _context.Dispose();
    }

    private ICurrentUser As(User u)
    {
        var m = new Mock<ICurrentUser>();
        m.Setup(x => x.UserId).Returns(u.Id);
        m.Setup(x => x.IsAdmin).Returns(false);
        return m.Object;
    }

    private CrmOpportunityService Opp(User u)
    {
        var codes = new Mock<ICrmOpportunityCodeGenerator>();
        codes.Setup(c => c.NextAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() => $"OP-TEST-{++_seq:D5}");
        return new CrmOpportunityService(_context, As(u), _perms.Object, new WorkflowExecutionService(_context, As(u), _perms.Object),
            new SystemFormRuntimeService(_context), codes.Object);
    }

    private CrmLeadService Lead(User u)
    {
        var codes = new Mock<ICrmLeadCodeGenerator>();
        codes.Setup(c => c.NextAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() => $"LD-TEST-{++_seq:D5}");
        var read = new Mock<ICrmLeadReadService>();
        read.Setup(r => r.GetByIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, CancellationToken _) => new CrmLeadDetailDto { Id = id });
        return new CrmLeadService(_context, As(u), _perms.Object, new WorkflowExecutionService(_context, As(u), _perms.Object), codes.Object, read.Object);
    }

    private CrmPipelineService Pipes(User u) =>
        new(_context, As(u), _perms.Object, new WorkflowDefinitionService(_context, As(u)));

    private string Rv<T>(Guid id) where T : ShdOneErp.Domain.Common.BaseEntity =>
        Convert.ToBase64String(_context.Set<T>().AsNoTracking().First(x => x.Id == id).RowVersion);

    /// <summary>Xuất bản pipeline KR_D41_B2C từ mẫu (8 stage; SURVEY Exit cần 1 cuộc gọi Connected; QUOTE Entry cần kỳ mở + giá trị).</summary>
    private async Task<CrmPipelineDto> PublishKoreaPipelineAsync(Action<CrmPipelineVersionDocumentDto>? tweak = null)
    {
        var created = (await Pipes(_admin).CreateAsync(new CreateCrmPipelineRequest
        {
            Code = "KR_D41_B2C", Name = "Du học Hàn", BusinessUnitId = _bu.Id, TemplateCode = "KR_D41_B2C",
            ProgramIds = new() { _program.Id }, IsDefaultForScope = true
        })).Data!;
        var vid = created.OpenDraftVersionId!.Value;
        if (tweak is not null)
        {
            var doc = (await Pipes(_admin).GetVersionAsync(vid)).Data!;
            tweak(doc);
            var save = await Pipes(_admin).SaveVersionAsync(vid, new SaveCrmPipelineVersionRequest
            {
                TransitionMode = doc.TransitionMode, Stages = doc.Stages, Requirements = doc.Requirements, Transitions = doc.Transitions,
                RowVersion = Rv<CrmPipelineVersion>(vid)
            });
            save.Success.Should().BeTrue(save.Message + string.Join("; ", save.Details?.Select(d => d.Message) ?? Array.Empty<string>()));
        }
        (await Pipes(_admin).SubmitAsync(vid, new CrmPipelineVersionActionRequest { RowVersion = Rv<CrmPipelineVersion>(vid) })).Success.Should().BeTrue();
        (await Pipes(_admin).PublishAsync(vid, new CrmPipelineVersionActionRequest { RowVersion = Rv<CrmPipelineVersion>(vid) })).Success.Should().BeTrue();
        return (await Pipes(_admin).GetAsync(created.Id)).Data!;
    }

    /// <summary>Lead của tư vấn viên: đã gọi được (Connected) và Qualified.</summary>
    private async Task<Guid> QualifiedLeadAsync()
    {
        var created = await Lead(_counselor).CreateAsync(new CreateCrmLeadRequest
        {
            FullName = "Nguyễn An", PhoneNumber = "0912345678", LegalEntityId = _le, BusinessUnitId = _bu.Id, SubmitterRelation = "Parent"
        });
        created.Success.Should().BeTrue(created.Message);
        var id = created.Data!.Id;
        (await Lead(_counselor).AddConsultationLogAsync(id, new CreateConsultationLogRequest { Channel = "PhoneCall", CallOutcome = "Connected_Interested", Notes = "Quan tâm" })).Success.Should().BeTrue();
        (await Lead(_counselor).ExecuteActionAsync(id, new CrmLeadActionRequest { Action = "QUALIFY", RowVersion = Rv<CrmLead>(id) })).Success.Should().BeTrue();
        return id;
    }

    private async Task<CrmOpportunityDto> ConvertAsync(User by, Guid leadId, Guid? intakeId = null, decimal value = 0) =>
        (await Opp(by).ConvertLeadAsync(leadId, new ConvertCrmLeadRequest
        {
            ProgramId = _program.Id, IntakeId = intakeId, EstimatedValue = value, RowVersion = Rv<CrmLead>(leadId)
        })).Data!;

    private CrmStageTransitionRequest Move(Guid oppId, string to) => new() { ToStageCode = to, RowVersion = Rv<CrmOpportunity>(oppId) };

    // ------------------------------------------------------------------ chuyển lead

    [Fact]
    public async Task Convert_QualifiedLead_CreatesOpportunityInInitialStage_AndConvertsLead()
    {
        await PublishKoreaPipelineAsync();
        var leadId = await QualifiedLeadAsync();

        var result = await Opp(_counselor).ConvertLeadAsync(leadId, new ConvertCrmLeadRequest
        {
            ProgramId = _program.Id, IntakeId = _openIntake.Id, EstimatedValue = 120_000_000, RowVersion = Rv<CrmLead>(leadId)
        });

        result.Success.Should().BeTrue(result.Message);
        var opp = result.Data!;
        opp.StageCode.Should().Be("SURVEY");
        opp.ProbabilityPercent.Should().Be(10);
        opp.AssignedToUserId.Should().Be(_counselor.Id);
        opp.Stages.Should().HaveCount(8);
        (await _context.CrmLeads.AsNoTracking().SingleAsync()).Status.Should().Be(CrmLeadStatuses.Converted);
        var instance = await _context.WorkflowInstances.AsNoTracking().SingleAsync(i => i.EntityType == "CrmOpportunity");
        instance.CurrentState.Should().Be("SURVEY");
        instance.DefinitionVersion.Should().Be(1);
    }

    [Fact]
    public async Task Convert_LeadNotQualified_IsInvalidTransition()
    {
        await PublishKoreaPipelineAsync();
        var created = await Lead(_counselor).CreateAsync(new CreateCrmLeadRequest { FullName = "X", PhoneNumber = "0987654321", LegalEntityId = _le, BusinessUnitId = _bu.Id });

        var r = await Opp(_counselor).ConvertLeadAsync(created.Data!.Id, new ConvertCrmLeadRequest { ProgramId = _program.Id, RowVersion = Rv<CrmLead>(created.Data.Id) });

        r.ErrorCode.Should().Be("INVALID_TRANSITION");
    }

    [Fact]
    public async Task Convert_WithClosedIntake_IsRejected()
    {
        await PublishKoreaPipelineAsync();
        var leadId = await QualifiedLeadAsync();
        var r = await Opp(_counselor).ConvertLeadAsync(leadId, new ConvertCrmLeadRequest { ProgramId = _program.Id, IntakeId = _closedIntake.Id, RowVersion = Rv<CrmLead>(leadId) });
        r.ErrorCode.Should().Be("CRM_INTAKE_CLOSED");
    }

    [Fact]
    public async Task Convert_NoPublishedPipeline_AsksToChoosePipeline()
    {
        var leadId = await QualifiedLeadAsync();
        var r = await Opp(_counselor).ConvertLeadAsync(leadId, new ConvertCrmLeadRequest { ProgramId = _program.Id, RowVersion = Rv<CrmLead>(leadId) });
        r.ErrorCode.Should().Be("CRM_PIPELINE_REQUIRED");
    }

    // ------------------------------------------------------------------ gating

    [Fact]
    public async Task Preview_ExitActivitySatisfiedByLeadCall_AndSkippedRequirementsDoNotBlock()
    {
        await PublishKoreaPipelineAsync();
        var opp = await ConvertAsync(_counselor, await QualifiedLeadAsync());

        var preview = (await Opp(_counselor).PreviewTransitionAsync(opp.Id, new CrmStageTransitionPreviewRequest { ToStageCode = "ROADMAP" })).Data!;

        preview.IsTransitionAllowed.Should().BeTrue();
        preview.CanMove.Should().BeTrue();
        preview.Requirements.Should().Contain(r => r.Kind == "Exit" && r.RequirementType == "RequiredActivity" && r.Status == "Pass");
        preview.Requirements.Should().Contain(r => r.RequirementType == "RequiredParticipant" && r.Status == "Pass", "người liên hệ là phụ huynh");
        preview.HasBlockingFailures.Should().BeFalse();
    }

    [Fact]
    public async Task Transition_MissingFields_FailsWithDetails_ThenSucceedsWhenFilledInSameCall()
    {
        await PublishKoreaPipelineAsync();
        var opp = await ConvertAsync(_counselor, await QualifiedLeadAsync());

        var fail = await Opp(_counselor).TransitionAsync(opp.Id, Move(opp.Id, "QUOTE"));
        fail.ErrorCode.Should().Be("CRM_STAGE_GATE_FAILED");
        fail.Details!.Select(d => d.Field).Should().Contain(new[] { "IntakeId", "EstimatedValue" });
        (await _context.CrmOpportunities.AsNoTracking().SingleAsync()).StageCode.Should().Be("SURVEY", "bị từ chối thì không ghi gì (BR-CRM-025)");
        (await _context.WorkflowHistories.CountAsync(h => h.Action.StartsWith("MOVE_"))).Should().Be(0);

        var req = Move(opp.Id, "QUOTE");
        req.FieldValues["IntakeId"] = _openIntake.Id.ToString();
        req.FieldValues["EstimatedValue"] = 150_000_000m;
        var ok = await Opp(_counselor).TransitionAsync(opp.Id, req);

        ok.Success.Should().BeTrue(ok.Message);
        ok.Data!.StageCode.Should().Be("QUOTE");
        ok.Data.EstimatedValue.Should().Be(150_000_000m);
        ok.Data.IntakeId.Should().Be(_openIntake.Id);
        ok.Data.ProbabilityPercent.Should().Be(55);
        var history = await _context.WorkflowHistories.AsNoTracking().SingleAsync(h => h.Action == "MOVE_QUOTE");
        history.PayloadJson.Should().Contain("changedFields").And.Contain("EstimatedValue");
    }

    [Fact]
    public async Task Transition_ClosedIntakeInPopup_IsRejected()
    {
        await PublishKoreaPipelineAsync();
        var opp = await ConvertAsync(_counselor, await QualifiedLeadAsync(), value: 1);
        var req = Move(opp.Id, "QUOTE");
        req.FieldValues["IntakeId"] = _closedIntake.Id.ToString();

        var r = await Opp(_counselor).TransitionAsync(opp.Id, req);

        r.ErrorCode.Should().BeOneOf("CRM_STAGE_GATE_FAILED", "CRM_INTAKE_CLOSED");
    }

    [Fact]
    public async Task Override_RequiresPermissionAndReason_AndMarksOpenOverride()
    {
        await PublishKoreaPipelineAsync();
        var opp = await ConvertAsync(_counselor, await QualifiedLeadAsync());

        var noPerm = Move(opp.Id, "QUOTE");
        noPerm.GateOverride = new CrmStageGateOverrideDto { Reason = "Khách cần báo giá gấp để kịp hạn hồ sơ." };
        (await Opp(_counselor).TransitionAsync(opp.Id, noPerm)).ErrorCode.Should().Be("FORBIDDEN");

        var shortReason = Move(opp.Id, "QUOTE");
        shortReason.GateOverride = new CrmStageGateOverrideDto { Reason = "gấp" };
        (await Opp(_manager).TransitionAsync(opp.Id, shortReason)).ErrorCode.Should().Be("VALIDATION_ERROR");

        var ok = Move(opp.Id, "QUOTE");
        ok.GateOverride = new CrmStageGateOverrideDto { Reason = "Khách cần báo giá gấp để kịp hạn hồ sơ." };
        var result = await Opp(_manager).TransitionAsync(opp.Id, ok);

        result.Success.Should().BeTrue(result.Message);
        result.Data!.HasOpenOverride.Should().BeTrue();
        result.Data.History.First().GateOverridden.Should().BeTrue();
        result.Data.History.First().OverrideReason.Should().Contain("báo giá gấp");
    }

    [Fact]
    public async Task Lost_RequiresReasonAndComment_AndClosesOpportunity()
    {
        await PublishKoreaPipelineAsync();
        var opp = await ConvertAsync(_counselor, await QualifiedLeadAsync());

        (await Opp(_counselor).TransitionAsync(opp.Id, Move(opp.Id, "LOST"))).ErrorCode.Should().Be("VALIDATION_ERROR");
        var noComment = Move(opp.Id, "LOST");
        noComment.LostReasonId = _lostReason.Id;
        (await Opp(_counselor).TransitionAsync(opp.Id, noComment)).ErrorCode.Should().Be("COMMENT_REQUIRED");

        var req = Move(opp.Id, "LOST");
        req.LostReasonId = _lostReason.Id;
        req.Comment = "Gia đình thấy chi phí cao";
        var r = await Opp(_counselor).TransitionAsync(opp.Id, req);

        r.Success.Should().BeTrue(r.Message);
        r.Data!.StageCategory.Should().Be("Lost");
        r.Data.ProbabilityPercent.Should().Be(0);
        r.Data.LostReasonText.Should().Be("Chi phí cao");
        r.Data.ClosedAtUtc.Should().NotBeNull();
        (await Opp(_counselor).TransitionAsync(opp.Id, Move(opp.Id, "SURVEY"))).ErrorCode.Should().Be("WORKFLOW_TERMINATED");
    }

    [Fact]
    public async Task Won_ByCounselorWithoutWinPermission_IsForbidden_ManagerCanWin()
    {
        await PublishKoreaPipelineAsync(doc => doc.Requirements.RemoveAll(r => r.StageCode == "CONTRACT_SIGNED"));
        var opp = await ConvertAsync(_counselor, await QualifiedLeadAsync(), _openIntake.Id, 1);

        (await Opp(_counselor).TransitionAsync(opp.Id, Move(opp.Id, "CONTRACT_SIGNED"))).ErrorCode.Should().Be("FORBIDDEN");

        _grants.Add((_counselor.Id, CrmOpportunityPermissions.Win));
        var won = await Opp(_counselor).TransitionAsync(opp.Id, Move(opp.Id, "CONTRACT_SIGNED"));
        won.Success.Should().BeTrue(won.Message);
        won.Data!.ProbabilityPercent.Should().Be(100);
        (await _context.WorkflowInstances.AsNoTracking().SingleAsync(i => i.EntityType == "CrmOpportunity")).Status
            .Should().Be(ShdOneErp.Domain.Enums.WorkflowStatus.Approved);
    }

    [Fact]
    public async Task Won_ProgramRequiresIntake_WithoutIntake_IsBlocked()
    {
        await PublishKoreaPipelineAsync(doc => doc.Requirements.RemoveAll(r => r.StageCode == "CONTRACT_SIGNED"));
        var opp = await ConvertAsync(_manager, await QualifiedLeadAsync());

        var r = await Opp(_manager).TransitionAsync(opp.Id, Move(opp.Id, "CONTRACT_SIGNED"));

        r.ErrorCode.Should().Be("CRM_STAGE_GATE_FAILED");
        r.Details!.Should().Contain(d => d.Field == "IntakeId");
    }

    [Fact]
    public async Task MovingBackward_DoesNotEvaluateExitOfCurrentStage()
    {
        await PublishKoreaPipelineAsync(doc => doc.Requirements.Add(new CrmStageRequirementDto
        {
            StageCode = "ROADMAP", Kind = "Exit", RequirementType = "RequiredField", FieldCode = "BrandCode", IsBlocking = true
        }));
        var opp = await ConvertAsync(_counselor, await QualifiedLeadAsync());
        (await Opp(_counselor).TransitionAsync(opp.Id, Move(opp.Id, "ROADMAP"))).Success.Should().BeTrue();

        var forward = (await Opp(_counselor).PreviewTransitionAsync(opp.Id, new CrmStageTransitionPreviewRequest { ToStageCode = "ELIGIBILITY" })).Data!;
        var backward = (await Opp(_counselor).PreviewTransitionAsync(opp.Id, new CrmStageTransitionPreviewRequest { ToStageCode = "SURVEY" })).Data!;

        forward.Requirements.Should().Contain(r => r.Kind == "Exit" && r.FieldCode == "BrandCode" && r.Status == "Fail");
        backward.Requirements.Should().NotContain(r => r.Kind == "Exit");
    }

    // ------------------------------------------------------------------ checklist

    private async Task<CrmChecklistTemplate> PublishedChecklistAsync()
    {
        var svc = new CrmChecklistTemplateService(_context, As(_admin), _perms.Object);
        var created = (await svc.CreateAsync(new SaveCrmChecklistTemplateRequest
        {
            Code = "KR_PRE_ELIGIBILITY", Name = "Hồ sơ sơ bộ",
            Items = new()
            {
                new() { ItemCode = "HOC_BA", Label = "Học bạ scan", EvidenceType = "Manual", IsMandatory = true },
                new() { ItemCode = "CCCD_PH", Label = "CCCD phụ huynh", EvidenceType = "Manual", IsMandatory = true, AllowWaive = true },
                new() { ItemCode = "ANH_THE", Label = "Ảnh thẻ", EvidenceType = "Manual", IsMandatory = false }
            }
        })).Data!;
        (await svc.PublishAsync(created.Id, Rv<CrmChecklistTemplate>(created.Id))).Success.Should().BeTrue();
        return await _context.CrmChecklistTemplates.AsNoTracking().SingleAsync(t => t.Id == created.Id);
    }

    [Fact]
    public async Task Checklist_GateUsesMandatoryItems_WaiveRules_AndUpdatesInPopup()
    {
        var template = await PublishedChecklistAsync();
        await PublishKoreaPipelineAsync(doc => doc.Requirements.Add(new CrmStageRequirementDto
        {
            StageCode = "ELIGIBILITY", Kind = "Entry", RequirementType = "Checklist", ChecklistTemplateId = template.Id, IsBlocking = true
        }));
        var opp = await ConvertAsync(_counselor, await QualifiedLeadAsync());
        (await Opp(_counselor).TransitionAsync(opp.Id, Move(opp.Id, "ROADMAP"))).Success.Should().BeTrue();

        var preview = (await Opp(_counselor).PreviewTransitionAsync(opp.Id, new CrmStageTransitionPreviewRequest { ToStageCode = "ELIGIBILITY" })).Data!;
        preview.Requirements.Single(r => r.RequirementType == "Checklist").Message.Should().Contain("2");

        // HOC_BA không cho miễn
        var waiveNotAllowed = new CrmChecklistUpdateDto { TemplateId = template.Id, ItemCode = "HOC_BA", Status = "Waived", WaiveReason = "x" };
        (await Opp(_counselor).UpdateChecklistItemAsync(opp.Id, waiveNotAllowed, Rv<CrmOpportunity>(opp.Id))).ErrorCode.Should().Be("CRM_CHECKLIST_WAIVE_NOT_ALLOWED");

        (await Opp(_counselor).UpdateChecklistItemAsync(opp.Id, new CrmChecklistUpdateDto { TemplateId = template.Id, ItemCode = "HOC_BA", Status = "Done" }, Rv<CrmOpportunity>(opp.Id)))
            .Success.Should().BeTrue();

        // Mục còn lại miễn ngay trong popup, cùng lần chuyển stage
        var req = Move(opp.Id, "ELIGIBILITY");
        req.ChecklistUpdates.Add(new CrmChecklistUpdateDto { TemplateId = template.Id, ItemCode = "CCCD_PH", Status = "Waived", WaiveReason = "Phụ huynh ở nước ngoài, bổ sung sau" });
        var r = await Opp(_counselor).TransitionAsync(opp.Id, req);

        r.Success.Should().BeTrue(r.Message);
        r.Data!.Checklist.Single(i => i.ItemCode == "CCCD_PH").Status.Should().Be("Waived");
        r.Data.Checklist.Single(i => i.ItemCode == "ANH_THE").Status.Should().Be("Pending");
    }

    [Fact]
    public async Task ChecklistTemplate_PublishedIsImmutable_NewVersionCopiesItems()
    {
        var template = await PublishedChecklistAsync();
        var svc = new CrmChecklistTemplateService(_context, As(_admin), _perms.Object);

        (await svc.UpdateAsync(template.Id, new SaveCrmChecklistTemplateRequest { Name = "x", Items = new() { new() { ItemCode = "A", Label = "A" } }, RowVersion = Rv<CrmChecklistTemplate>(template.Id) }))
            .ErrorCode.Should().Be("CHECKLIST_NOT_EDITABLE");
        var v2 = await svc.CreateNewVersionAsync(template.Id);
        v2.Data!.VersionNo.Should().Be(2);
        v2.Data.Items.Should().HaveCount(3);
        v2.Data.Status.Should().Be("Draft");
    }

    // ------------------------------------------------------------------ simulator

    [Fact]
    public async Task Simulate_WithSampleValues_ShowsWhichRequirementsWouldPass()
    {
        var pipeline = await PublishKoreaPipelineAsync();

        var r = await Opp(_admin).SimulateAsync(pipeline.CurrentPublishedVersionId!.Value, new CrmPipelineSimulateRequest
        {
            FromStageCode = "ELIGIBILITY", ToStageCode = "QUOTE", SampleValues = new() { ["EstimatedValue"] = 100m }
        });

        r.Success.Should().BeTrue(r.Message);
        r.Data!.Requirements.Should().Contain(x => x.FieldCode == "EstimatedValue" && x.Status == "Pass");
        r.Data.Requirements.Should().Contain(x => x.RequirementType == "IntakeOpen" && x.Status == "Fail");
    }
}
