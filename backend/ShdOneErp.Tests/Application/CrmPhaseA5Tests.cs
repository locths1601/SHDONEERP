using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Application.Modules.Party360.Duplicates;
using ShdOneErp.Application.Modules.Privacy;
using ShdOneErp.Application.Modules.SystemForms.Services;
using ShdOneErp.Application.Modules.Workflow.DTOs;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Entities.Privacy;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// CRM Phase A — Sprint A5: sổ đồng ý (FEAT-22, CR-PRV-01), gia đình học sinh + hiện thực hóa Party (FEAT-23),
/// chuyển cơ hội sang phiên bản pipeline mới (FEAT-12 A2, CR-FND03-02).
/// </summary>
public class CrmPhaseA5Tests : IDisposable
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
    private readonly BusinessUnit _bu;
    private readonly User _admin;
    private readonly User _manager;
    private readonly User _counselor;
    private readonly CrmProgram _program;
    private readonly CrmIntake _openIntake;
    private readonly List<DuplicateCandidateRow> _partyCandidates = new();
    private int _seq;

    public CrmPhaseA5Tests()
    {
        _context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase($"CrmA5_{Guid.NewGuid()}").Options);
        _bu = new BusinessUnit(_le, "BU_KR", "Du học Hàn");
        _admin = new User("admin", "a@shd.vn", "x", "Quản trị CRM");
        _manager = new User("manager", "m@shd.vn", "x", "Trưởng nhóm");
        _counselor = new User("counselor", "c@shd.vn", "x", "Tư vấn viên");
        _program = new CrmProgram("KR_D41", "Du học Hàn D4-1", "KR", "LanguageStudy", _bu.Id, true, 1, null);
        var catalog = new MasterDataCatalog("STUDENT_INTAKE_TERM", "Kỳ");
        var t1 = new MasterDataItem(catalog.Id, "2027_03", "03/2027");
        _openIntake = new CrmIntake(_program.Id, t1.Id, "KR_D41_2027_03", "Kỳ 3/2027", new DateTime(2027, 3, 1), null, null, null, null, null);
        _openIntake.ChangeStatus("Open", null);
        _context.AddRange(_bu, _admin, _manager, _counselor, _program, catalog, t1, _openIntake);
        _context.WorkflowDefinitions.Add(new WorkflowDefinition("CRM_LEAD_LIFECYCLE", "Vòng đời lead", "CrmLead", "New", LeadLifecycleJson));

        // Danh mục mục đích (seed 0089) + ngưỡng tuổi mặc định
        _context.PrvConsentPurposes.AddRange(
            new PrvConsentPurpose("CONSULT_ON_REQUEST", "Tư vấn theo yêu cầu", null, null, false, false, 10, null),
            new PrvConsentPurpose("MARKETING_SAME_BRAND", "Nhận tin thương hiệu", null, null, true, true, 20, null),
            new PrvConsentPurpose("SHARE_WITH_PARTNER_INSTITUTION", "Chia sẻ hồ sơ với trường", null, null, true, false, 40, null));
        _context.PrvSettings.Add(new PrvSetting(null, 16));

        // Quy tắc trùng Party khi chốt (seed 0088)
        _context.PartyDuplicateRules.AddRange(
            new PartyDuplicateRule("CRM_CONVERT_ID", "Trùng CCCD", null, new[] { "IdNumber" }, "Block", "crm.duplicate.override", true,
                new[] { DuplicateContexts.CrmConvert }, new[] { "Student", "Parent" }, 150));
        _context.SaveChanges();

        foreach (var p in new[] { CrmPipelinePermissions.View, CrmPipelinePermissions.Configure, CrmPipelinePermissions.Publish })
            _grants.Add((_admin.Id, p));
        foreach (var p in new[] { CrmPermissions.LeadView, CrmPermissions.LeadEdit, CrmPermissions.LeadAssign, CrmPermissions.LeadCreate, CrmPermissions.ConsultationCreate,
                     CrmOpportunityPermissions.View, CrmOpportunityPermissions.Create, CrmOpportunityPermissions.Edit, CrmOpportunityPermissions.Close,
                     CrmOpportunityPermissions.Win, CrmOpportunityPermissions.StageOverride, PrivacyPermissions.CrmConsentView, PrivacyPermissions.CrmConsentManage,
                     CrmDuplicatePermissions.LeadMerge, CrmPermissions.PiiView })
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

    // ------------------------------------------------------------------ helpers

    private ICurrentUser As(User u)
    {
        var m = new Mock<ICurrentUser>();
        m.Setup(x => x.UserId).Returns(u.Id);
        m.Setup(x => x.IsAdmin).Returns(false);
        m.Setup(x => x.Username).Returns(u.Username);
        return m.Object;
    }

    private PrivacyConsentLedger Ledger() => new(_context);

    private PartyDuplicateService PartyDuplicates(User u)
    {
        var finder = new Mock<IPartyDuplicateCandidateFinder>();
        finder.Setup(f => f.FindAsync(It.IsAny<DuplicateCheckInput>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((DuplicateCheckInput input, Guid? _, CancellationToken _) =>
                _partyCandidates.Where(c => !string.IsNullOrEmpty(input.IdNumber) && c.IdNumber == input.IdNumber).ToList());
        return new PartyDuplicateService(_context, finder.Object, As(u), _perms.Object);
    }

    private CrmHouseholdService Household(User u) =>
        new(_context, As(u), _perms.Object, Ledger(), read: null, partyDuplicates: PartyDuplicates(u), leadDuplicates: null);

    private CrmLeadService Lead(User u)
    {
        var codes = new Mock<ICrmLeadCodeGenerator>();
        codes.Setup(c => c.NextAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() => $"LD-TEST-{++_seq:D5}");
        var read = new Mock<ICrmLeadReadService>();
        read.Setup(r => r.GetByIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, CancellationToken _) => new CrmLeadDetailDto { Id = id });
        return new CrmLeadService(_context, As(u), _perms.Object, new WorkflowExecutionService(_context, As(u), _perms.Object), codes.Object, read.Object,
            new CrmDuplicateService(_context, As(u), _perms.Object), Household(u));
    }

    private CrmOpportunityService Opp(User u)
    {
        var codes = new Mock<ICrmOpportunityCodeGenerator>();
        codes.Setup(c => c.NextAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() => $"OP-TEST-{++_seq:D5}");
        return new CrmOpportunityService(_context, As(u), _perms.Object, new WorkflowExecutionService(_context, As(u), _perms.Object),
            new SystemFormRuntimeService(_context), codes.Object, Household(u));
    }

    private CrmPipelineService Pipes(User u) => new(_context, As(u), _perms.Object, new WorkflowDefinitionService(_context, As(u)));

    private string Rv<T>(Guid id) where T : ShdOneErp.Domain.Common.BaseEntity =>
        Convert.ToBase64String(_context.Set<T>().AsNoTracking().First(x => x.Id == id).RowVersion);

    private List<CrmLeadParticipant> Participants(Guid leadId) =>
        _context.CrmLeadParticipants.AsNoTracking().Where(p => p.LeadId == leadId && !p.IsDeleted).ToList();

    private async Task<CrmPipelineDto> PublishKoreaPipelineAsync(Action<CrmPipelineVersionDocumentDto>? tweak = null)
    {
        var created = (await Pipes(_admin).CreateAsync(new CreateCrmPipelineRequest
        {
            Code = "KR_D41_B2C", Name = "Du học Hàn", BusinessUnitId = _bu.Id, TemplateCode = "KR_D41_B2C",
            ProgramIds = new() { _program.Id }, IsDefaultForScope = true
        })).Data!;
        await PublishVersionAsync(created.OpenDraftVersionId!.Value, tweak);
        return (await Pipes(_admin).GetAsync(created.Id)).Data!;
    }

    private async Task PublishVersionAsync(Guid vid, Action<CrmPipelineVersionDocumentDto>? tweak)
    {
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
    }

    private async Task<Guid> CreateLeadAsync(string relation = "Parent", string? studentName = null, DateTime? studentDob = null,
        List<ConsentEventInput>? consents = null, string phone = "0912345678", string name = "Trần Thị Bình")
    {
        var created = await Lead(_manager).CreateAsync(new CreateCrmLeadRequest
        {
            FullName = name, PhoneNumber = phone, Email = "binh@example.com", LegalEntityId = _le, BusinessUnitId = _bu.Id,
            SubmitterRelation = relation, StudentName = studentName, StudentDateOfBirth = studentDob, SubmitterParentRelation = "Mother",
            BrandCode = "SHD_KOREA", Consents = consents ?? new(), AssignToUserId = _counselor.Id
        });
        created.Success.Should().BeTrue(created.Message);
        return created.Data!.Id;
    }

    private async Task<Guid> QualifiedLeadAsync(string? studentName = "Lê Minh Châu")
    {
        var id = await CreateLeadAsync(studentName: studentName);
        (await Lead(_manager).AddConsultationLogAsync(id, new CreateConsultationLogRequest { Channel = "PhoneCall", CallOutcome = "Connected_Interested", Notes = "Quan tâm" }))
            .Success.Should().BeTrue();
        (await Lead(_manager).ExecuteActionAsync(id, new CrmLeadActionRequest { Action = "QUALIFY", RowVersion = Rv<CrmLead>(id) })).Success.Should().BeTrue();
        return id;
    }

    private async Task<CrmOpportunityDto> ConvertAsync(Guid leadId)
    {
        var r = await Opp(_manager).ConvertLeadAsync(leadId, new ConvertCrmLeadRequest
        {
            ProgramId = _program.Id, IntakeId = _openIntake.Id, EstimatedValue = 50_000_000, RowVersion = Rv<CrmLead>(leadId)
        });
        r.Success.Should().BeTrue(r.Message);
        return r.Data!;
    }

    private CrmStageTransitionRequest Move(Guid oppId, string to) => new() { ToStageCode = to, RowVersion = Rv<CrmOpportunity>(oppId) };

    private static ConsentEventInput Grant(string purpose, string? channel = null, Guid? guardian = null, string? brand = null) => new()
    {
        PurposeCode = purpose, Action = "Grant", Channel = channel, BrandCode = brand, CaptureMethod = "VerbalCall",
        Note = "Khách đồng ý qua điện thoại", GuardianParticipantId = guardian
    };

    // ================================================================== FEAT-23 — gia đình

    [Fact]
    public async Task CreateLead_ByParent_CreatesParentAsPrimaryAndStudentWithoutName()
    {
        var leadId = await CreateLeadAsync();

        var ps = Participants(leadId);
        ps.Should().HaveCount(2);
        var parent = ps.Single(p => p.IsPrimaryContact);
        parent.RelationToStudent.Should().Be("Mother");
        parent.FullName.Should().Be("Trần Thị Bình");
        parent.PhoneE164.Should().Be("+84912345678");
        parent.IsLegalGuardian.Should().BeTrue();
        var student = ps.Single(p => p.IsStudent);
        student.FullName.Should().BeNull();
        student.RelationToStudent.Should().Be("Self");
    }

    [Fact]
    public async Task CreateLead_BySelf_StudentIsPrimaryContact()
    {
        var leadId = await CreateLeadAsync(relation: "Self", name: "Lê Minh Châu");

        Participants(leadId).Should().ContainSingle(p => p.IsStudent && p.IsPrimaryContact && p.FullName == "Lê Minh Châu");
    }

    [Fact]
    public async Task Household_EnforcesOneFatherAndProtectsStudent_AndPrimarySwitchSyncsLead()
    {
        var leadId = await CreateLeadAsync();
        var hh = Household(_manager);

        (await hh.AddParticipantAsync(leadId, new SaveCrmParticipantRequest { FullName = "Lê Văn Dũng", RelationToStudent = "Father", PhoneNumber = "0987654321" }))
            .Success.Should().BeTrue();
        (await hh.AddParticipantAsync(leadId, new SaveCrmParticipantRequest { FullName = "Lê Văn Em", RelationToStudent = "Father" }))
            .ErrorCode.Should().Be("CRM_HOUSEHOLD_INVALID");

        var student = Participants(leadId).Single(p => p.IsStudent);
        (await hh.RemoveParticipantAsync(leadId, student.Id, Convert.ToBase64String(student.RowVersion))).ErrorCode.Should().Be("CRM_HOUSEHOLD_INVALID");

        // Đổi liên hệ chính sang bố → lead mang tên / SĐT của bố, mẹ không còn là liên hệ chính
        var father = Participants(leadId).Single(p => p.RelationToStudent == "Father");
        var r = await hh.UpdateParticipantAsync(leadId, father.Id, new SaveCrmParticipantRequest
        {
            FullName = "Lê Văn Dũng", RelationToStudent = "Father", PhoneNumber = "0987654321", IsPrimaryContact = true,
            RowVersion = Convert.ToBase64String(father.RowVersion)
        });
        r.Success.Should().BeTrue(r.Message);
        Participants(leadId).Count(p => p.IsPrimaryContact).Should().Be(1);
        var lead = _context.CrmLeads.AsNoTracking().Single(l => l.Id == leadId);
        lead.FullName.Should().Be("Lê Văn Dũng");
        lead.PhoneE164.Should().Be("+84987654321");
    }

    [Fact]
    public async Task UpdateParticipant_WithMaskedValues_KeepsStoredPhoneAndIdNumber()
    {
        var leadId = await CreateLeadAsync(studentName: "Lê Minh Châu");
        var mother = Participants(leadId).Single(p => p.IsPrimaryContact);
        var r = await Household(_manager).UpdateParticipantAsync(leadId, mother.Id, new SaveCrmParticipantRequest
        {
            FullName = "Trần Thị Bình", RelationToStudent = "Mother", PhoneNumber = "+84******678", Email = "b***@example.com",
            IsPrimaryContact = true, IsPayer = true, RowVersion = Convert.ToBase64String(mother.RowVersion)
        });
        r.Success.Should().BeTrue(r.Message);
        var after = Participants(leadId).Single(p => p.Id == mother.Id);
        after.PhoneE164.Should().Be("+84912345678");
        after.Email.Should().Be("binh@example.com");
        after.IsPayer.Should().BeTrue();
    }

    // ================================================================== FEAT-22 — sổ đồng ý

    [Fact]
    public async Task WebFormWithoutMarketingTick_RecordsConsultOnly_MarketingStaysUnknown()
    {
        var leadId = await CreateLeadAsync(consents: new() { Grant("CONSULT_ON_REQUEST") });

        var ledger = Ledger();
        (await ledger.CheckAsync("Phone", "0912345678", "CONSULT_ON_REQUEST", null, null)).Allowed.Should().BeTrue();
        var marketing = await ledger.CheckAsync("Phone", "0912345678", "MARKETING_SAME_BRAND", "Phone", "SHD_KOREA");
        marketing.Allowed.Should().BeFalse();
        marketing.Status.Should().Be("Unknown");
        _context.PrvConsentEvents.Count(e => e.PurposeCode == "MARKETING_SAME_BRAND").Should().Be(0);
        _context.CrmLeads.AsNoTracking().Single(l => l.Id == leadId).ConsentSummary.Should().Be("Partial");
    }

    [Fact]
    public async Task Withdraw_AfterBrandGrant_CheckDeniedImmediately_AndHistoryKeepsGrant()
    {
        var leadId = await CreateLeadAsync();
        var parent = Participants(leadId).Single(p => p.IsPrimaryContact);
        var hh = Household(_manager);

        (await hh.RecordConsentsAsync(leadId, new RecordCrmConsentRequest
        {
            ParticipantId = parent.Id, ContactPointType = "Email",
            Events = { Grant("MARKETING_SAME_BRAND", "Email", brand: "SHD_KOREA") }
        })).Success.Should().BeTrue();
        (await Ledger().CheckAsync("Email", "binh@example.com", "MARKETING_SAME_BRAND", "Email", "SHD_KOREA")).Allowed.Should().BeTrue();

        // Rút lại "tất cả kênh, tất cả thương hiệu"
        var w = await hh.RecordConsentsAsync(leadId, new RecordCrmConsentRequest
        {
            ParticipantId = parent.Id, ContactPointType = "Email",
            Events = { new ConsentEventInput { PurposeCode = "MARKETING_SAME_BRAND", Action = "Withdraw", CaptureMethod = "VerbalCall", Note = "Khách yêu cầu dừng" } }
        });
        w.Success.Should().BeTrue(w.Message);

        var check = await Ledger().CheckAsync("Email", "binh@example.com", "MARKETING_SAME_BRAND", "Email", "SHD_KOREA");
        check.Allowed.Should().BeFalse();
        check.Status.Should().Be("Withdrawn");
        _context.PrvConsentEvents.Count(e => e.PurposeCode == "MARKETING_SAME_BRAND" && e.Action == "Grant").Should().Be(1);
    }

    [Fact]
    public async Task MinorStudent_GrantWithoutGuardian_IsRejected_WithGuardianSucceeds()
    {
        var dob = DateTime.UtcNow.AddHours(7).Date.AddYears(-15);
        var leadId = await CreateLeadAsync(studentName: "Lê Minh Châu", studentDob: dob);
        var ps = Participants(leadId);
        var student = ps.Single(p => p.IsStudent);
        var mother = ps.Single(p => p.IsLegalGuardian);
        var hh = Household(_manager);

        var denied = await hh.RecordConsentsAsync(leadId, new RecordCrmConsentRequest
        {
            ParticipantId = student.Id, Events = { Grant("MARKETING_SAME_BRAND", "Phone") }
        });
        denied.ErrorCode.Should().Be("PRIVACY_GUARDIAN_REQUIRED");
        _context.PrvConsentEvents.Count().Should().Be(0);

        var ok = await hh.RecordConsentsAsync(leadId, new RecordCrmConsentRequest
        {
            ParticipantId = student.Id, Events = { Grant("MARKETING_SAME_BRAND", "Phone", guardian: mother.Id) }
        });
        ok.Success.Should().BeTrue(ok.Message);
        _context.PrvConsentEvents.Single().GuardianParticipantId.Should().Be(mother.Id);
    }

    [Fact]
    public void ConsentEvent_HasNoPublicMutators()
    {
        typeof(PrvConsentEvent).GetProperties().Where(p => p.SetMethod?.IsPublic == true).Should().BeEmpty();
        typeof(PrvConsentEvent).GetMethods().Where(m => m.DeclaringType == typeof(PrvConsentEvent) && !m.IsSpecialName && m.IsPublic).Should().BeEmpty();
    }

    [Fact]
    public void Evaluator_LatestApplicableEventWins_UnknownIsNeverConsent()
    {
        var cp = Guid.NewGuid();
        var t0 = DateTime.UtcNow;
        var grantEmail = new PrvConsentEvent(cp, "Party", Guid.NewGuid(), "MARKETING_SAME_BRAND", "Email", "SHD_KOREA", _le, "Grant", "WebForm",
            null, null, null, null, null, t0);
        var withdrawAll = new PrvConsentEvent(cp, "Party", Guid.NewGuid(), "MARKETING_SAME_BRAND", null, null, _le, "Withdraw", "VerbalCall",
            null, null, null, null, null, t0.AddMinutes(1));
        var grantZalo = new PrvConsentEvent(cp, "Party", Guid.NewGuid(), "MARKETING_SAME_BRAND", "Zalo", null, _le, "Grant", "VerbalCall",
            null, null, null, null, null, t0.AddMinutes(2));
        var states = new[] { new PrvConsentState(grantEmail), new PrvConsentState(withdrawAll), new PrvConsentState(grantZalo) };

        PrvConsentEvaluator.Check(states, "MARKETING_SAME_BRAND", "Email", "SHD_KOREA").Allowed.Should().BeFalse();
        PrvConsentEvaluator.Check(states, "MARKETING_SAME_BRAND", "Zalo", "SHD_KOREA").Allowed.Should().BeTrue();
        PrvConsentEvaluator.Check(states, "SHARE_WITH_PARTNER_INSTITUTION", null, null).Status.Should().Be("Unknown");
        PrvConsentEvaluator.Summarize(states, new[] { "MARKETING_SAME_BRAND", "SHARE_WITH_PARTNER_INSTITUTION" }).Should().Be("Partial");
        PrvConsentEvaluator.Summarize(Array.Empty<PrvConsentState>(), new[] { "MARKETING_SAME_BRAND" }).Should().Be("Unknown");
    }

    [Fact]
    public async Task MergedLead_SurvivorSeesConsentOfBothContactPoints()
    {
        var a = await CreateLeadAsync(phone: "0911000111", consents: new() { Grant("CONSULT_ON_REQUEST") });
        var b = await CreateLeadAsync(phone: "0922000222", name: "Lê Văn Dũng", consents: new() { Grant("MARKETING_SAME_BRAND", "Phone") });
        // Lead b: người để lại thông tin là bố (khác mẹ ở lead a)
        var bParent = Participants(b).Single(p => p.IsPrimaryContact);
        (await Household(_manager).UpdateParticipantAsync(b, bParent.Id, new SaveCrmParticipantRequest
        {
            FullName = "Lê Văn Dũng", RelationToStudent = "Father", PhoneNumber = "0922000222", IsPrimaryContact = true,
            RowVersion = Convert.ToBase64String(bParent.RowVersion)
        })).Success.Should().BeTrue();

        var merge = await new CrmDuplicateService(_context, As(_manager), _perms.Object).MergeAsync(new CrmLeadMergeRequest
        {
            SurvivorId = a, MergedIds = new() { b }, Reason = "Cùng một gia đình"
        });
        merge.Success.Should().BeTrue(merge.Message);
        merge.Data!.MovedParticipants.Should().Be(2);

        var consents = await Household(_manager).GetConsentsAsync(a);
        consents.Success.Should().BeTrue(consents.Message);
        consents.Data!.Contacts.Select(c => c.ContactValue).Should().Contain(new[] { "+84911000111", "+84922000222" });
        consents.Data.Events.Select(e => e.PurposeCode).Should().Contain(new[] { "CONSULT_ON_REQUEST", "MARKETING_SAME_BRAND" });
        Participants(a).Count(p => p.IsStudent).Should().Be(1);
        Participants(a).Count(p => p.IsPrimaryContact).Should().Be(1);
    }

    // ================================================================== Gate + hiện thực hóa Party

    [Fact]
    public async Task QuoteGate_RequiresPayer_AndStudentName()
    {
        await PublishKoreaPipelineAsync();
        var leadId = await QualifiedLeadAsync(studentName: null);
        var opp = await ConvertAsync(leadId);

        var preview = (await Opp(_manager).PreviewTransitionAsync(opp.Id, new CrmStageTransitionPreviewRequest { ToStageCode = "QUOTE" })).Data!;
        var payer = preview.Requirements.Single(r => r.RequirementType == "RequiredParticipant");
        payer.Status.Should().Be("Fail");
        payer.Message.Should().Contain("họ tên");

        var student = Participants(leadId).Single(p => p.IsStudent);
        await Household(_manager).UpdateParticipantAsync(leadId, student.Id, new SaveCrmParticipantRequest
        {
            FullName = "Lê Minh Châu", RowVersion = Convert.ToBase64String(student.RowVersion)
        });
        preview = (await Opp(_manager).PreviewTransitionAsync(opp.Id, new CrmStageTransitionPreviewRequest { ToStageCode = "QUOTE" })).Data!;
        preview.Requirements.Single(r => r.RequirementType == "RequiredParticipant").Message.Should().Contain("người chi trả");

        var mother = Participants(leadId).Single(p => p.IsPrimaryContact);
        (await Household(_manager).UpdateParticipantAsync(leadId, mother.Id, new SaveCrmParticipantRequest
        {
            FullName = mother.FullName, RelationToStudent = "Mother", PhoneNumber = mother.PhoneNumber, Email = mother.Email,
            IsPrimaryContact = true, IsLegalGuardian = true, IsPayer = true, RowVersion = Convert.ToBase64String(mother.RowVersion)
        })).Success.Should().BeTrue();
        preview = (await Opp(_manager).PreviewTransitionAsync(opp.Id, new CrmStageTransitionPreviewRequest { ToStageCode = "QUOTE" })).Data!;
        preview.Requirements.Single(r => r.RequirementType == "RequiredParticipant").Status.Should().Be("Pass");
    }

    [Fact]
    public async Task Won_RequiresConsentAndStudentName_ThenRealizesPartiesWithRelationships()
    {
        await PublishKoreaPipelineAsync();
        var leadId = await QualifiedLeadAsync(studentName: null);
        var opp = await ConvertAsync(leadId);

        // Thiếu tên học sinh → không vượt được (BR-CRM-031)
        var r1 = await Opp(_manager).TransitionAsync(opp.Id, Move(opp.Id, "CONTRACT_SIGNED"));
        r1.Success.Should().BeFalse();
        var withOverride = Move(opp.Id, "CONTRACT_SIGNED");
        withOverride.GateOverride = new CrmStageGateOverrideDto { Reason = "Khách đã ký, bổ sung tên học sinh sau" };
        (await Opp(_manager).TransitionAsync(opp.Id, withOverride)).ErrorCode.Should().Be("CRM_PARTY_DECISION_REQUIRED");

        var ps = Participants(leadId);
        var student = ps.Single(p => p.IsStudent);
        var mother = ps.Single(p => p.IsPrimaryContact);
        var hh = Household(_manager);
        await hh.UpdateParticipantAsync(leadId, student.Id, new SaveCrmParticipantRequest
        {
            FullName = "Lê Minh Châu", DateOfBirth = new DateTime(2007, 5, 1), RowVersion = Convert.ToBase64String(student.RowVersion)
        });
        await hh.UpdateParticipantAsync(leadId, mother.Id, new SaveCrmParticipantRequest
        {
            FullName = mother.FullName, RelationToStudent = "Mother", PhoneNumber = mother.PhoneNumber, Email = mother.Email,
            IsPrimaryContact = true, IsLegalGuardian = true, IsPayer = true, RowVersion = Convert.ToBase64String(mother.RowVersion)
        });

        // Chưa có đồng ý chia sẻ hồ sơ → chặn
        (await Opp(_manager).TransitionAsync(opp.Id, Move(opp.Id, "CONTRACT_SIGNED"))).ErrorCode.Should().Be("CRM_STAGE_GATE_FAILED");
        (await hh.RecordConsentsAsync(leadId, new RecordCrmConsentRequest
        {
            ParticipantId = mother.Id, Events = { Grant("SHARE_WITH_PARTNER_INSTITUTION") }
        })).Success.Should().BeTrue();

        var won = await Opp(_manager).TransitionAsync(opp.Id, Move(opp.Id, "CONTRACT_SIGNED"));
        won.Success.Should().BeTrue(won.Message);

        var after = Participants(leadId);
        after.Should().OnlyContain(p => p.PartyId != null);
        var studentPartyId = after.Single(x => x.IsStudent).PartyId;
        var studentParty = _context.Parties.AsNoTracking().Include(p => p.Relationships).Include(p => p.Roles)
            .Single(p => p.Id == studentPartyId);
        studentParty.Code.Should().StartWith("STU-");
        studentParty.Roles.Should().Contain(r => r.RoleType == "Student");
        var rel = studentParty.Relationships.Single();
        rel.RelationshipType.Should().Be("Mother");
        rel.IsLegalGuardian.Should().BeTrue();
        rel.IsFinancialSponsor.Should().BeTrue();
        _context.CrmOpportunities.AsNoTracking().Single(o => o.Id == opp.Id).StudentPartyId.Should().Be(studentParty.Id);
        // Đồng ý được gắn thêm chủ thể Party (không chép lịch sử)
        _context.PrvConsentEvents.Count(e => e.SubjectType == "Party" && e.CaptureMethod == "SubjectLink").Should().Be(1);
    }

    [Fact]
    public async Task Realize_DuplicateIdNumber_BlocksWon_UseExistingLinksPartyWithoutCreating()
    {
        await PublishKoreaPipelineAsync(doc => doc.Requirements.RemoveAll(r => r.StageCode == "CONTRACT_SIGNED"));
        var existing = new Party(PartyType.Person, "STU-OLD-0001");
        existing.AttachPerson(new Person(existing.Id, "Châu", "Lê Minh"));
        _context.Parties.Add(existing);
        _context.SaveChanges();
        _partyCandidates.Add(new DuplicateCandidateRow
        {
            PartyId = existing.Id, FullName = "Lê Minh Châu", IdNumber = "001207001234", MatchIdNumber = true, IsStudent = true
        });

        var leadId = await QualifiedLeadAsync();
        var opp = await ConvertAsync(leadId);
        var student = Participants(leadId).Single(p => p.IsStudent);
        await Household(_manager).UpdateParticipantAsync(leadId, student.Id, new SaveCrmParticipantRequest
        {
            FullName = "Lê Minh Châu", IdNumber = "001207001234", RowVersion = Convert.ToBase64String(student.RowVersion)
        });

        var plan = (await Household(_manager).PreviewRealizeAsync(opp.Id)).Data!;
        plan.Participants.Single(p => p.IsStudent).Status.Should().Be(CrmRealizeStatuses.NeedsDecision);
        plan.IsBlocked.Should().BeTrue();
        (await Opp(_manager).TransitionAsync(opp.Id, Move(opp.Id, "CONTRACT_SIGNED"))).ErrorCode.Should().Be("CRM_PARTY_DECISION_REQUIRED");

        var partiesBefore = _context.Parties.Count();
        var realized = await Household(_manager).RealizeAsync(opp.Id, new CrmRealizePartiesRequest
        {
            Decisions = { new CrmRealizeDecisionDto { ParticipantId = student.Id, Decision = "UseExisting", PartyId = existing.Id } },
            RowVersion = Rv<CrmOpportunity>(opp.Id)
        });
        realized.Success.Should().BeTrue(realized.Message);
        realized.Data!.LinkedExistingCount.Should().Be(1);
        _context.Parties.Count().Should().Be(partiesBefore + 1); // chỉ tạo Party cho mẹ, học sinh dùng hồ sơ cũ
        _context.PartyDuplicateDecisions.AsNoTracking().Should().ContainSingle(d => d.Decision == "UseExisting" && d.MatchedPartyId == existing.Id);

        (await Opp(_manager).TransitionAsync(opp.Id, Move(opp.Id, "CONTRACT_SIGNED"))).Success.Should().BeTrue();
    }

    [Fact]
    public async Task Won_LinksConsentRecordedForStudentOnGuardianPhone()
    {
        await PublishKoreaPipelineAsync(doc => doc.Requirements.RemoveAll(r => r.StageCode == "CONTRACT_SIGNED"));
        var leadId = await QualifiedLeadAsync();
        var opp = await ConvertAsync(leadId);
        var ps = Participants(leadId);
        var student = ps.Single(p => p.IsStudent);
        var mother = ps.Single(p => p.IsPrimaryContact);
        // Học sinh không có SĐT riêng → sự kiện ghi trên SĐT của mẹ, chủ thể là học sinh
        (await Household(_manager).RecordConsentsAsync(leadId, new RecordCrmConsentRequest
        {
            ParticipantId = student.Id, Events = { Grant("SHARE_WITH_PARTNER_INSTITUTION", guardian: mother.Id) }
        })).Success.Should().BeTrue();

        (await Opp(_manager).TransitionAsync(opp.Id, Move(opp.Id, "CONTRACT_SIGNED"))).Success.Should().BeTrue();

        var studentPartyId = Participants(leadId).Single(p => p.IsStudent).PartyId;
        _context.PrvConsentEvents.AsNoTracking()
            .Should().ContainSingle(e => e.SubjectType == "Party" && e.SubjectId == studentPartyId && e.CaptureMethod == "SubjectLink");
    }

    // ================================================================== CR-FND03-02 + FEAT-12 A2

    [Fact]
    public async Task WorkflowMigrate_ToTerminalState_IsRejected_ToOpenState_WritesHistory()
    {
        var pipeline = await PublishKoreaPipelineAsync();
        var opp = await ConvertAsync(await QualifiedLeadAsync());
        var draft = (await Pipes(_admin).CreateDraftAsync(pipeline.Id)).Data!;
        await PublishVersionAsync(draft.VersionId, null);
        var wf = new WorkflowExecutionService(_context, As(_admin), _perms.Object);
        var instanceId = _context.CrmOpportunities.AsNoTracking().Single(o => o.Id == opp.Id).WfInstanceId!.Value;

        (await wf.PrepareMigrateVersionAsync(instanceId, new MigrateWorkflowVersionRequest { TargetVersion = 2, TargetState = "CONTRACT_SIGNED" }))
            .ErrorCode.Should().Be("WORKFLOW_TERMINAL_STATE");
        var ok = await wf.PrepareMigrateVersionAsync(instanceId, new MigrateWorkflowVersionRequest { TargetVersion = 2, TargetState = "ROADMAP" });
        ok.Success.Should().BeTrue(ok.Message);
        await _context.SaveChangesAsync();

        var instance = _context.WorkflowInstances.AsNoTracking().Single(i => i.Id == instanceId);
        instance.DefinitionVersion.Should().Be(2);
        instance.CurrentState.Should().Be("ROADMAP");
        _context.WorkflowHistories.AsNoTracking().Should().Contain(h => h.InstanceId == instanceId && h.Action == "MIGRATE_VERSION");
    }

    [Fact]
    public async Task PipelineMigration_DryRunReportsMissingStage_ThenMigratesWithManualMap()
    {
        var pipeline = await PublishKoreaPipelineAsync();
        var opp = await ConvertAsync(await QualifiedLeadAsync());
        var v1 = opp.PipelineVersionId;

        // v2: đổi mã stage khởi đầu SURVEY → DISCOVERY (stage cũ bị xóa → phải ánh xạ tay)
        var draft = (await Pipes(_admin).CreateDraftAsync(pipeline.Id)).Data!;
        await PublishVersionAsync(draft.VersionId, doc =>
        {
            doc.Stages.Single(s => s.StageCode == "SURVEY").StageCode = "DISCOVERY";
            doc.Requirements.Where(r => r.StageCode == "SURVEY").ToList().ForEach(r => r.StageCode = "DISCOVERY");
        });

        var svc = new CrmPipelineMigrationService(_context, As(_admin), _perms.Object, new WorkflowExecutionService(_context, As(_admin), _perms.Object),
            Opp(_admin));
        var sources = (await svc.GetSourcesAsync(pipeline.Id)).Data!;
        sources.Sources.Should().ContainSingle(s => s.VersionId == v1 && s.OpenOpportunityCount == 1);

        var dry = (await svc.MigrateAsync(pipeline.Id, new CrmPipelineMigrationRequest { FromVersionId = v1, DryRun = true })).Data!;
        dry.TotalOpen.Should().Be(1);
        dry.Stages.Single(s => s.FromStageCode == "SURVEY").MappingSource.Should().Be("Missing");
        dry.MissingMappings.Should().HaveCount(1);
        (await svc.MigrateAsync(pipeline.Id, new CrmPipelineMigrationRequest { FromVersionId = v1, DryRun = false }))
            .ErrorCode.Should().Be("CRM_MIGRATION_MAP_INCOMPLETE");

        var run = await svc.MigrateAsync(pipeline.Id, new CrmPipelineMigrationRequest
        {
            FromVersionId = v1, DryRun = false, StageMap = { ["SURVEY"] = "DISCOVERY" }
        });
        run.Success.Should().BeTrue(run.Message);
        run.Data!.Migrated.Should().Be(1);

        var migrated = _context.CrmOpportunities.AsNoTracking().Single(o => o.Id == opp.Id);
        migrated.PipelineVersionId.Should().Be(draft.VersionId);
        migrated.StageCode.Should().Be("DISCOVERY");
        var instance = _context.WorkflowInstances.AsNoTracking().Single(i => i.Id == migrated.WfInstanceId);
        instance.DefinitionVersion.Should().Be(2);
        instance.CurrentState.Should().Be("DISCOVERY");

        // Sau khi chuyển: chuyển stage bình thường theo phiên bản mới
        (await Opp(_manager).TransitionAsync(opp.Id, Move(opp.Id, "ROADMAP"))).Success.Should().BeTrue();
    }

    [Fact]
    public async Task PipelineMigration_RequiresConfigurePermission()
    {
        var pipeline = await PublishKoreaPipelineAsync();
        var svc = new CrmPipelineMigrationService(_context, As(_counselor), _perms.Object, new WorkflowExecutionService(_context, As(_counselor), _perms.Object));
        (await svc.MigrateAsync(pipeline.Id, new CrmPipelineMigrationRequest { FromVersionId = pipeline.CurrentPublishedVersionId!.Value }))
            .ErrorCode.Should().Be("FORBIDDEN");
    }
}
