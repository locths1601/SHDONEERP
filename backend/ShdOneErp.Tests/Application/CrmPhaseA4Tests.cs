using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>CRM Phase A — Sprint A4: quy tắc trùng cấu hình (CR-PARTY-01, FEAT-34), hợp nhất lead, board / list (FEAT-26).</summary>
public class CrmPhaseA4Tests : IDisposable
{
    private const string LeadLifecycleJson = @"{
        ""initialState"": ""New"",
        ""states"": [
            { ""code"": ""New"", ""name"": ""Mới"", ""stateType"": 1 },
            { ""code"": ""Assigned"", ""name"": ""Đã giao"", ""stateType"": 2 },
            { ""code"": ""Contacted"", ""name"": ""Đã liên hệ"", ""stateType"": 2 },
            { ""code"": ""Qualified"", ""name"": ""Đủ điều kiện"", ""stateType"": 2 },
            { ""code"": ""Lost"", ""name"": ""Thất bại"", ""stateType"": 2 },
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
    private readonly BusinessUnit _buKorea;
    private readonly BusinessUnit _buGermany;
    private readonly Branch _branchHcm;
    private readonly User _manager;
    private readonly User _counselor;
    private readonly User _germanCounselor;
    private int _codeSeq;

    public CrmPhaseA4Tests()
    {
        _context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase($"CrmA4_{Guid.NewGuid()}").Options);

        _buKorea = new BusinessUnit(_le, "BU_KR", "Du học Hàn");
        _buGermany = new BusinessUnit(_le, "BU_DE", "Du học Đức");
        _branchHcm = new Branch(_le, "HCM", "Chi nhánh HCM", _buKorea.Id);
        _manager = new User("manager", "manager@shd.vn", "x", "Trưởng nhóm");
        _counselor = new User("counselor", "counselor@shd.vn", "x", "Tư vấn viên A");
        _germanCounselor = new User("counselor_de", "de@shd.vn", "x", "Tư vấn viên Đức");
        _context.AddRange(_buKorea, _buGermany, _branchHcm, _manager, _counselor, _germanCounselor);
        _context.WorkflowDefinitions.Add(new WorkflowDefinition("CRM_LEAD_LIFECYCLE", "Vòng đời lead", "CrmLead", "New", LeadLifecycleJson));
        _context.SaveChanges();

        foreach (var p in new[] { CrmPermissions.LeadView, CrmPermissions.LeadCreate, CrmPermissions.LeadEdit, CrmPermissions.LeadAssign,
                     CrmDuplicatePermissions.LeadMerge })
            _grants.Add((_manager.Id, p));
        foreach (var u in new[] { _counselor.Id, _germanCounselor.Id })
        {
            _grants.Add((u, CrmPermissions.LeadOwn));
            _grants.Add((u, CrmPermissions.LeadCreate));
        }

        _perms.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid u, string code, Guid? _, Guid? _, Guid? _, CancellationToken _) => _grants.Contains((u, code)));
        _perms.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid u, string code, CancellationToken _) => _grants.Contains((u, code)));
    }

    public void Dispose()
    {
        _context.Database.EnsureDeleted();
        _context.Dispose();
    }

    // ------------------------------------------------------------------ helpers

    private ICurrentUser As(User u)
    {
        var m = new Mock<ICurrentUser>();
        m.Setup(x => x.UserId).Returns(u.Id);
        m.Setup(x => x.IsAdmin).Returns(false);
        m.Setup(x => x.Username).Returns(u.Username);
        return m.Object;
    }

    private CrmLeadService LeadService(User u)
    {
        var current = As(u);
        var codes = new Mock<ICrmLeadCodeGenerator>();
        codes.Setup(c => c.NextAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() => $"LD-TEST-{++_codeSeq:D5}");
        var read = new Mock<ICrmLeadReadService>();
        read.Setup(r => r.GetByIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, CancellationToken _) =>
            {
                var l = _context.CrmLeads.AsNoTracking().FirstOrDefault(x => x.Id == id);
                return l is null ? null : new CrmLeadDetailDto { Id = l.Id, LeadCode = l.LeadCode, FullName = l.FullName, Status = l.Status };
            });
        return new CrmLeadService(_context, current, _perms.Object, new WorkflowExecutionService(_context, current, _perms.Object),
            codes.Object, read.Object, new CrmDuplicateService(_context, current, _perms.Object));
    }

    private CrmDuplicateService Duplicates(User u) => new(_context, As(u), _perms.Object);

    private CreateCrmLeadRequest NewLead(string name = "Nguyễn Văn An", string phone = "0912 345 678", Guid? bu = null, string? email = null) => new()
    {
        FullName = name,
        PhoneNumber = phone,
        Email = email,
        LegalEntityId = _le,
        BusinessUnitId = bu ?? _buKorea.Id,
        BranchId = bu is null || bu == _buKorea.Id ? _branchHcm.Id : null,
        LeaveUnassigned = true
    };

    private IngestCrmLeadRequest Ingest(string phone, Guid bu, string? email = null) => new()
    {
        FullName = "Khách từ form",
        PhoneNumber = phone,
        Email = email,
        BusinessUnitId = bu,
        UtmSource = "facebook"
    };

    private async Task<CrmLead> CreateLeadAsync(string name = "Nguyễn Văn An", string phone = "0912 345 678", Guid? bu = null, string? email = null)
    {
        var r = await LeadService(_manager).CreateAsync(NewLead(name, phone, bu, email));
        r.Success.Should().BeTrue(r.Message);
        return await _context.CrmLeads.AsNoTracking().FirstAsync(l => l.Id == r.Data!.Id);
    }

    private static PartyDuplicateRule Rule(string code, string criteria, string action, string group, string? overridePerm = null, params string[] contexts) =>
        new(code, code, null, criteria.Split(','), action, overridePerm, false,
            contexts.Length == 0 ? new[] { DuplicateContexts.CrmLeadIngest, DuplicateContexts.CrmLeadCreate } : contexts,
            new[] { group }, 100);

    // ================================================================== CR-PARTY-01

    [Theory]
    [InlineData("Phone@60d", "Phone", 60)]
    [InlineData("email", "Email", null)]
    [InlineData(" Phone @ 7d ", "Phone", 7)]
    public void Criteria_token_parses_name_and_window(string token, string name, int? window)
    {
        var p = DuplicateCriteria.Parse(token);
        p.Should().NotBeNull();
        p!.Value.Name.Should().Be(name);
        p.Value.WindowDays.Should().Be(window);
    }

    [Theory]
    [InlineData("Phone@0d")]
    [InlineData("Phone@60")]
    [InlineData("Phone@xd")]
    [InlineData("Address")]
    public void Criteria_token_rejects_bad_syntax(string token) => DuplicateCriteria.Parse(token).Should().BeNull();

    [Fact]
    public void Rule_keeps_window_in_criteria_and_new_crm_groups()
    {
        var rule = Rule("R1", "Phone@60d,Email", DuplicateActions.Block, DuplicatePersonGroups.CrmLead);
        rule.Criteria.Should().Be("Phone@60d,Email");
        rule.ParsedCriteria.Should().Contain(("Phone", 60));

        var act = () => Rule("R2", "Phone@0d", DuplicateActions.Warn, DuplicatePersonGroups.CrmLead);
        act.Should().Throw<BusinessRuleViolationException>().Where(e => e.Code == "DUPLICATE_RULE_INVALID_CRITERIA");
    }

    // ================================================================== Evaluator

    private CrmLeadDuplicateCandidate Candidate(Guid bu, string status = "Assigned", int daysAgo = 5, string phone = "+84912345678", string? email = null) =>
        new(Guid.NewGuid(), "LD-X", _le, bu, null, status, phone, email, null, DateTime.UtcNow.AddDays(-daysAgo - 1), DateTime.UtcNow.AddDays(-daysAgo));

    [Fact]
    public void Evaluator_blocks_same_bu_within_window_only()
    {
        var rules = CrmDuplicateDefaults.Rules();
        var inside = Candidate(_buKorea.Id, daysAgo: 10);
        var outside = Candidate(_buKorea.Id, daysAgo: 90);
        var closed = Candidate(_buKorea.Id, status: "Lost", daysAgo: 1);

        var m = CrmDuplicateEvaluator.Evaluate(rules, DuplicateContexts.CrmLeadIngest, _le, _buKorea.Id, "+84912345678", null, DateTime.UtcNow,
            new[] { inside, outside, closed });

        m.Should().ContainSingle();
        m[0].Candidate.Should().Be(inside);
        m[0].Action.Should().Be(DuplicateActions.Block);
        m[0].Group.Should().Be(DuplicatePersonGroups.CrmLead);
    }

    [Fact]
    public void Evaluator_links_other_bu_and_warns_on_email()
    {
        var other = Candidate(_buGermany.Id, status: "Lost", daysAgo: 400);
        var sameEmail = Candidate(_buKorea.Id, phone: "+84900000000", email: "an@mail.com");

        var m = CrmDuplicateEvaluator.Evaluate(CrmDuplicateDefaults.Rules(), DuplicateContexts.CrmLeadCreate, _le, _buKorea.Id,
            "+84912345678", "AN@mail.com", DateTime.UtcNow, new[] { other, sameEmail });

        m.Should().HaveCount(2);
        m.Single(x => x.Group == DuplicatePersonGroups.CrmLead).Action.Should().Be(DuplicateActions.Warn);
        m.Single(x => x.Group == DuplicatePersonGroups.CrmLeadOtherBu).Candidate.Should().Be(other);
        CrmDuplicateEvaluator.StrongestAction(m, DuplicatePersonGroups.CrmLead).Should().Be(DuplicateActions.Warn);
    }

    [Fact]
    public void Evaluator_honours_legal_entity_override_that_tightens()
    {
        var rule = Rule("CRM_EMAIL", "Email", DuplicateActions.Warn, DuplicatePersonGroups.CrmLead);
        rule.SetLegalEntityOverride(_le, DuplicateActions.Block);
        var m = CrmDuplicateEvaluator.Evaluate(new[] { rule }, DuplicateContexts.CrmLeadCreate, _le, _buKorea.Id, null, "an@mail.com",
            DateTime.UtcNow, new[] { Candidate(_buKorea.Id, email: "an@mail.com") });
        m.Single().Action.Should().Be(DuplicateActions.Block);
    }

    // ================================================================== Tạo / nhập lead

    [Fact]
    public async Task Create_blocked_by_default_rule_without_override()
    {
        await CreateLeadAsync();
        var dup = await LeadService(_manager).CreateAsync(NewLead("Người khác"));
        dup.ErrorCode.Should().Be("DUPLICATE_LEAD");

        // Có lý do nhưng không có quyền vượt → vẫn chặn
        var req = NewLead("Người khác");
        req.DuplicateOverrideReason = "Hai anh em dùng chung số";
        (await LeadService(_manager).CreateAsync(req)).ErrorCode.Should().Be("DUPLICATE_LEAD");
    }

    [Fact]
    public async Task Create_with_override_permission_and_reason_links_and_records_decision()
    {
        var first = await CreateLeadAsync();
        _grants.Add((_manager.Id, CrmDuplicatePermissions.DuplicateOverride));

        var withoutReason = await LeadService(_manager).CreateAsync(NewLead("Người em"));
        withoutReason.ErrorCode.Should().Be("DUPLICATE_LEAD");
        withoutReason.Message.Should().Contain("nhập lý do");

        var req = NewLead("Người em");
        req.DuplicateOverrideReason = "Hai anh em dùng chung số";
        var created = await LeadService(_manager).CreateAsync(req);
        created.Success.Should().BeTrue(created.Message);

        var link = await _context.CrmLeadLinks.SingleAsync();
        link.LinkType.Should().Be(CrmLeadLink.LinkTypes.PossibleDuplicate);
        link.LinkedLeadId.Should().Be(first.Id);
        var decision = await _context.PartyDuplicateDecisions.SingleAsync();
        decision.Decision.Should().Be(DuplicateDecisionTypes.OverrideBlock);
        decision.MatchedLeadId.Should().Be(first.Id);
        decision.ResultLeadId.Should().Be(created.Data!.Id);
        decision.Reason.Should().Be("Hai anh em dùng chung số");
    }

    [Fact]
    public async Task Ingest_same_phone_other_bu_creates_lead_and_links_same_person()
    {
        var korean = await CreateLeadAsync();
        var r = await LeadService(_manager).IngestAsync(Ingest("0912345678", _buGermany.Id));

        r.Success.Should().BeTrue(r.Message);
        r.Data!.IsDuplicate.Should().BeFalse();
        r.Data.LinkedOtherBusinessUnit.Should().BeTrue();
        var link = await _context.CrmLeadLinks.SingleAsync();
        link.LinkType.Should().Be(CrmLeadLink.LinkTypes.SamePersonOtherBu);
        (link.LeadId == r.Data.LeadId && link.LinkedLeadId == korean.Id).Should().BeTrue();
        (await _context.PartyDuplicateDecisions.SingleAsync()).Decision.Should().Be(DuplicateDecisionTypes.LinkOtherBu);
    }

    [Fact]
    public async Task Ingest_blocked_records_link_touchpoint_decision()
    {
        var lead = await CreateLeadAsync();
        var r = await LeadService(_manager).IngestAsync(Ingest("0912345678", _buKorea.Id));

        r.Data!.IsDuplicate.Should().BeTrue();
        r.Data.LeadId.Should().Be(lead.Id);
        var d = await _context.PartyDuplicateDecisions.SingleAsync();
        d.Decision.Should().Be(DuplicateDecisionTypes.LinkTouchpoint);
        d.Context.Should().Be(DuplicateContexts.CrmLeadIngest);
        d.RuleCodes.Should().Contain("CRM_LEAD_PHONE_SAME_BU");
    }

    [Fact]
    public async Task Configured_rule_replaces_defaults_warn_creates_possible_duplicate()
    {
        // AC: admin đổi CRM_LEAD_PHONE_SAME_BU sang Warn → ingest trùng tạo lead mới và đánh dấu nghi trùng
        _context.PartyDuplicateRules.Add(Rule("CRM_LEAD_PHONE_SAME_BU", "Phone@60d", DuplicateActions.Warn, DuplicatePersonGroups.CrmLead));
        await _context.SaveChangesAsync();
        var lead = await CreateLeadAsync();

        var r = await LeadService(_manager).IngestAsync(Ingest("0912345678", _buKorea.Id));
        r.Data!.IsDuplicate.Should().BeFalse();
        r.Data.IsPossibleDuplicate.Should().BeTrue();
        r.Data.LeadId.Should().NotBe(lead.Id);
        (await _context.CrmLeadLinks.SingleAsync()).LinkType.Should().Be(CrmLeadLink.LinkTypes.PossibleDuplicate);
    }

    [Fact]
    public async Task Check_hides_other_bu_lead_details_from_counselor()
    {
        await CreateLeadAsync();
        var check = await Duplicates(_germanCounselor).CheckAsync(new CrmDuplicateCheckRequest
        {
            BusinessUnitId = _buGermany.Id, PhoneNumber = "0912345678"
        });

        check.Success.Should().BeTrue(check.Message);
        var m = check.Data!.Matches.Single();
        m.Group.Should().Be(DuplicatePersonGroups.CrmLeadOtherBu);
        m.CanView.Should().BeFalse();
        m.LeadId.Should().BeNull();
        m.LeadCode.Should().BeNull();
        m.BusinessUnitName.Should().Be("Du học Hàn");
        check.Data.SameBusinessUnitAction.Should().Be(DuplicateActions.Off);
        check.Data.HasOtherBusinessUnitMatch.Should().BeTrue();
    }

    // ================================================================== Hợp nhất

    private async Task<(CrmLead A, CrmLead B)> TwoLeadsAsync()
    {
        var a = await CreateLeadAsync("Nguyễn Văn An", "0912345678");
        var b = await CreateLeadAsync("Nguyễn Văn An (Zalo)", "0987654321", email: "an@mail.com");
        _context.CrmLeadTouchpoints.Add(new CrmLeadTouchpoint(b.Id, "zalo", null, null, null, null, null, _manager.Id));
        _context.CrmConsultationLogs.Add(new CrmConsultationLog(b.Id, _manager.Id, "PhoneCall", "Connected_Interested", "Đã gọi", null, null));
        await _context.SaveChangesAsync();
        return (a, b);
    }

    [Fact]
    public async Task Merge_moves_children_applies_choices_and_logs()
    {
        var (a, b) = await TwoLeadsAsync();
        var r = await Duplicates(_manager).MergeAsync(new CrmLeadMergeRequest
        {
            SurvivorId = a.Id,
            MergedIds = new() { b.Id },
            FieldChoices = new(StringComparer.OrdinalIgnoreCase) { ["Email"] = b.Id },
            Reason = "Cùng một học sinh"
        });

        r.Success.Should().BeTrue(r.Message);
        r.Data!.MovedTouchpoints.Should().Be(2); // touchpoint "manual" lúc tạo + touchpoint Zalo
        r.Data.MovedConsultationLogs.Should().Be(1);

        _context.ChangeTracker.Clear();
        var survivor = await _context.CrmLeads.FirstAsync(l => l.Id == a.Id);
        survivor.Email.Should().Be("an@mail.com");
        survivor.FullName.Should().Be("Nguyễn Văn An");
        survivor.TouchpointCount.Should().Be(a.TouchpointCount + b.TouchpointCount);
        var merged = await _context.CrmLeads.FirstAsync(l => l.Id == b.Id);
        merged.MergedIntoLeadId.Should().Be(a.Id);
        merged.IsDeleted.Should().BeTrue();
        (await _context.CrmLeadTouchpoints.CountAsync(t => t.LeadId == a.Id)).Should().Be(3);
        (await _context.CrmLeadMerges.SingleAsync()).MergedLeadId.Should().Be(b.Id);
        (await _context.PartyDuplicateDecisions.SingleAsync()).Decision.Should().Be(DuplicateDecisionTypes.MergeInto);
    }

    [Fact]
    public async Task Merge_requires_permission_reason_and_same_bu()
    {
        var (a, b) = await TwoLeadsAsync();
        var noPerm = await Duplicates(_counselor).MergeAsync(new CrmLeadMergeRequest { SurvivorId = a.Id, MergedIds = new() { b.Id }, Reason = "Cùng người" });
        noPerm.Success.Should().BeFalse();

        var noReason = await Duplicates(_manager).MergeAsync(new CrmLeadMergeRequest { SurvivorId = a.Id, MergedIds = new() { b.Id }, Reason = "" });
        noReason.ErrorCode.Should().Be("VALIDATION_ERROR");

        var german = await CreateLeadAsync("Học sinh Đức", "0901111111", _buGermany.Id);
        var diffBu = await Duplicates(_manager).MergeAsync(new CrmLeadMergeRequest { SurvivorId = a.Id, MergedIds = new() { german.Id }, Reason = "Cùng người" });
        diffBu.ErrorCode.Should().Be("CRM_MERGE_DIFFERENT_BU");
    }

    [Fact]
    public async Task Merge_blocks_two_open_opportunities_in_same_pipeline()
    {
        var (a, b) = await TwoLeadsAsync();
        var pipelineId = Guid.NewGuid();
        _context.CrmOpportunities.AddRange(
            new CrmOpportunity("OP-1", a.Id, _le, _buKorea.Id, null, _manager.Id, pipelineId, Guid.NewGuid(), null, null, 0, null, null, _manager.Id),
            new CrmOpportunity("OP-2", b.Id, _le, _buKorea.Id, null, _manager.Id, pipelineId, Guid.NewGuid(), null, null, 0, null, null, _manager.Id));
        await _context.SaveChangesAsync();

        var preview = await Duplicates(_manager).PreviewMergeAsync(new CrmLeadMergePreviewRequest { LeadIds = new() { a.Id, b.Id } });
        preview.Success.Should().BeTrue(preview.Message);
        preview.Data!.Errors.Select(e => e.Code).Should().Contain("CRM_MERGE_CONFLICT_OPEN_OPPORTUNITY");

        var r = await Duplicates(_manager).MergeAsync(new CrmLeadMergeRequest { SurvivorId = a.Id, MergedIds = new() { b.Id }, Reason = "Cùng người" });
        r.ErrorCode.Should().Be("CRM_MERGE_CONFLICT_OPEN_OPPORTUNITY");
    }

    [Fact]
    public async Task Preview_defaults_latest_non_empty_value()
    {
        var (a, b) = await TwoLeadsAsync();
        var preview = await Duplicates(_manager).PreviewMergeAsync(new CrmLeadMergePreviewRequest { LeadIds = new() { a.Id, b.Id } });
        preview.Data!.DefaultFieldChoices["Email"].Should().Be(b.Id); // chỉ B có email
        preview.Data.Leads.Should().HaveCount(2);
        preview.Data.Leads.Single(l => l.Id == b.Id).ConsultationLogCount.Should().Be(1);
    }

    [Fact]
    public async Task Lead_duplicates_show_same_bu_mergeable_and_other_bu_masked()
    {
        var a = await CreateLeadAsync("A", "0912345678", email: "an@mail.com");
        var b = await CreateLeadAsync("B", "0987654321", email: "an@mail.com"); // cùng email, khác số → cho tạo (Warn)
        await LeadService(_manager).IngestAsync(Ingest("0912345678", _buGermany.Id));

        var hints = await Duplicates(_manager).GetLeadDuplicatesAsync(a.Id);
        hints.Success.Should().BeTrue(hints.Message);
        var same = hints.Data!.Single(h => h.LeadId == b.Id);
        same.CanMerge.Should().BeTrue();
        same.MatchedFields.Should().Contain("Email");
        hints.Data.Should().Contain(h => h.Kind == CrmLeadLink.LinkTypes.SamePersonOtherBu);
    }

    // ================================================================== Board / list

    [Fact]
    public void Filter_validation_rejects_bad_values()
    {
        CrmOpportunityViewService.ValidateFilter(new CrmOpportunityFilter { PriorityTier = "Urgent" }).Should().NotBeNull();
        CrmOpportunityViewService.ValidateFilter(new CrmOpportunityFilter { CreatedWithinDays = 0 }).Should().NotBeNull();
        CrmOpportunityViewService.ValidateFilter(new CrmOpportunityFilter { PriorityTier = "Hot", MinDaysInStage = 3 }).Should().BeNull();
    }

    [Fact]
    public async Task Board_places_legacy_stage_before_closed_columns()
    {
        var pipeline = new CrmPipeline("KR", "Du học Hàn", _le, _buKorea.Id, null, false, _manager.Id);
        _context.CrmPipelines.Add(pipeline);
        await _context.SaveChangesAsync();
        var version = new CrmPipelineVersion(pipeline.Id, 2, "Free", null, null, _manager.Id);
        _context.CrmPipelineVersions.Add(version);
        _context.CrmPipelineStages.AddRange(
            new CrmPipelineStage(version.Id, "SURVEY", "Khảo sát", null, 1, "Open", 10, null, null, null, null, true),
            new CrmPipelineStage(version.Id, "WON", "Thành công", null, 2, "Won", 100, null, null, null, null, false),
            new CrmPipelineStage(version.Id, "LOST", "Thất bại", null, 3, "Lost", 0, null, null, null, null, false));
        await _context.SaveChangesAsync();
        pipeline.MarkPublished(version.Id, Guid.NewGuid(), _manager.Id);
        await _context.SaveChangesAsync();

        var read = new Mock<ICrmOpportunityReadService>();
        read.Setup(r => r.GetBoardAsync(It.IsAny<CrmOpportunityBoardQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((
                (IReadOnlyList<CrmBoardColumnDto>)new List<CrmBoardColumnDto>
                {
                    new() { StageCode = "SURVEY", Count = 3, TotalValue = 300, WeightedValue = 30 },
                    new() { StageCode = "NEGOTIATION", StageName = "Đàm phán", Category = "Open", Count = 1, TotalValue = 100, WeightedValue = 75 }
                },
                (IReadOnlyList<CrmOpportunityRowDto>)new List<CrmOpportunityRowDto>
                {
                    new() { Id = Guid.NewGuid(), StageCode = "SURVEY" },
                    new() { Id = Guid.NewGuid(), StageCode = "NEGOTIATION" }
                }));
        _grants.Add((_manager.Id, CrmOpportunityPermissions.View));
        var svc = new CrmOpportunityViewService(_context, As(_manager), _perms.Object, read.Object);

        var board = await svc.GetBoardAsync(new CrmOpportunityBoardQuery { PipelineId = pipeline.Id, PerStageLimit = 1 });
        board.Success.Should().BeTrue(board.Message);
        board.Data!.Columns.Select(c => c.StageCode).Should().Equal("SURVEY", "NEGOTIATION", "WON", "LOST");
        var legacy = board.Data.Columns[1];
        legacy.IsLegacy.Should().BeTrue();
        legacy.StageName.Should().Be("Phiên bản cũ – Đàm phán");
        board.Data.Columns[0].HasMore.Should().BeTrue(); // 3 thẻ, trả 1
        board.Data.TotalCount.Should().Be(4);
        board.Data.WeightedValue.Should().Be(105);

        var noPipeline = await svc.GetBoardAsync(new CrmOpportunityBoardQuery());
        noPipeline.ErrorCode.Should().Be("VALIDATION_ERROR");
    }
}
