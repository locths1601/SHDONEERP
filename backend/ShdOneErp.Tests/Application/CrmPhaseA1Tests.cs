using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Crm;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.Crm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>CRM Phase A — Sprint A1: chương trình/kỳ nhập học, lõi lead (tạo, nhập, trùng, giao, nhật ký, vòng đời).</summary>
public class CrmPhaseA1Tests : IDisposable
{
    private const string LeadLifecycleJson = @"{
        ""initialState"": ""New"",
        ""states"": [
            { ""code"": ""New"", ""name"": ""Mới"", ""stateType"": 1 },
            { ""code"": ""Assigned"", ""name"": ""Đã giao"", ""stateType"": 2 },
            { ""code"": ""Contacted"", ""name"": ""Đã liên hệ"", ""stateType"": 2 },
            { ""code"": ""Qualified"", ""name"": ""Đủ điều kiện"", ""stateType"": 2 },
            { ""code"": ""Disqualified"", ""name"": ""Không đủ điều kiện"", ""stateType"": 2 },
            { ""code"": ""Lost"", ""name"": ""Thất bại"", ""stateType"": 2 },
            { ""code"": ""Recycled"", ""name"": ""Tái tiếp cận"", ""stateType"": 2 },
            { ""code"": ""Converted"", ""name"": ""Đã chuyển đổi"", ""stateType"": 3 }
        ],
        ""transitions"": [
            { ""fromState"": ""New"", ""toState"": ""Assigned"", ""action"": ""ASSIGN"", ""targetStatus"": 1 },
            { ""fromState"": ""Recycled"", ""toState"": ""Assigned"", ""action"": ""ASSIGN"", ""targetStatus"": 1 },
            { ""fromState"": ""Assigned"", ""toState"": ""Contacted"", ""action"": ""LOG_CONTACT"", ""targetStatus"": 1 },
            { ""fromState"": ""Contacted"", ""toState"": ""Qualified"", ""action"": ""QUALIFY"", ""targetStatus"": 1 },
            { ""fromState"": ""Contacted"", ""toState"": ""Lost"", ""action"": ""MARK_LOST"", ""targetStatus"": 1, ""requiresComment"": true },
            { ""fromState"": ""Qualified"", ""toState"": ""Lost"", ""action"": ""MARK_LOST"", ""targetStatus"": 1, ""requiresComment"": true },
            { ""fromState"": ""Lost"", ""toState"": ""Recycled"", ""action"": ""RECYCLE"", ""targetStatus"": 1 },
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
    private readonly User _otherCounselor;
    private readonly CrmLostReason _lostReason;
    private int _codeSeq;

    public CrmPhaseA1Tests()
    {
        _context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>()
            .UseInMemoryDatabase($"CrmA1_{Guid.NewGuid()}").Options);

        _buKorea = new BusinessUnit(_le, "BU_KR", "Du học Hàn");
        _buGermany = new BusinessUnit(_le, "BU_DE", "Du học Đức");
        _branchHcm = new Branch(_le, "HCM", "Chi nhánh HCM", _buKorea.Id);
        _manager = new User("manager", "manager@shd.vn", "x", "Trưởng nhóm");
        _counselor = new User("counselor", "counselor@shd.vn", "x", "Tư vấn viên A");
        _otherCounselor = new User("counselor2", "counselor2@shd.vn", "x", "Tư vấn viên B");
        _lostReason = new CrmLostReason("NO_RESPONSE", "Other", "Không phản hồi");
        _context.AddRange(_buKorea, _buGermany, _branchHcm, _manager, _counselor, _otherCounselor, _lostReason);
        _context.WorkflowDefinitions.Add(new WorkflowDefinition("CRM_LEAD_LIFECYCLE", "Vòng đời lead", "CrmLead", "New", LeadLifecycleJson));
        _context.SaveChanges();

        // Trưởng nhóm: đủ quyền theo phạm vi. Tư vấn viên: chỉ làm việc với lead của mình.
        foreach (var p in new[] { CrmPermissions.LeadView, CrmPermissions.LeadCreate, CrmPermissions.LeadEdit, CrmPermissions.LeadAssign, CrmPermissions.ConsultationCreate })
            _grants.Add((_manager.Id, p));
        foreach (var u in new[] { _counselor.Id, _otherCounselor.Id })
        {
            _grants.Add((u, CrmPermissions.LeadOwn));
            _grants.Add((u, CrmPermissions.LeadCreate));
        }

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

    // ------------------------------------------------------------------ setup helpers

    private Mock<ICurrentUser> UserMock(Guid userId)
    {
        var m = new Mock<ICurrentUser>();
        m.Setup(x => x.UserId).Returns(userId);
        m.Setup(x => x.IsAdmin).Returns(false);
        return m;
    }

    private CrmLeadService LeadService(User as_)
    {
        var current = UserMock(as_.Id).Object;
        var workflow = new WorkflowExecutionService(_context, current, _perms.Object);
        var codes = new Mock<ICrmLeadCodeGenerator>();
        codes.Setup(c => c.NextAsync(It.IsAny<CancellationToken>())).ReturnsAsync(() => $"LD-TEST-{++_codeSeq:D5}");
        var read = new Mock<ICrmLeadReadService>();
        read.Setup(r => r.GetByIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, CancellationToken _) =>
            {
                var l = _context.CrmLeads.AsNoTracking().FirstOrDefault(x => x.Id == id);
                return l is null ? null : new CrmLeadDetailDto
                {
                    Id = l.Id, LeadCode = l.LeadCode, FullName = l.FullName, Phone = l.PhoneNumber, PhoneE164 = l.PhoneE164,
                    Status = l.Status, AssignedToUserId = l.AssignedToUserId, RowVersion = Convert.ToBase64String(l.RowVersion)
                };
            });
        return new CrmLeadService(_context, current, _perms.Object, workflow, codes.Object, read.Object);
    }

    private CrmProgramService ProgramService(Guid userId) => new(_context, UserMock(userId).Object, _perms.Object);

    private CreateCrmLeadRequest NewLead(string phone = "0912 345 678", Guid? assignTo = null, bool unassigned = false) => new()
    {
        FullName = "Nguyễn Văn An",
        PhoneNumber = phone,
        LegalEntityId = _le,
        BusinessUnitId = _buKorea.Id,
        BranchId = _branchHcm.Id,
        AssignToUserId = assignTo,
        LeaveUnassigned = unassigned
    };

    private string Rv(Guid leadId) => Convert.ToBase64String(_context.CrmLeads.AsNoTracking().First(l => l.Id == leadId).RowVersion);

    // ------------------------------------------------------------------ phone

    [Theory]
    [InlineData("0912 345 678", "+84912345678")]
    [InlineData("84912345678", "+84912345678")]
    [InlineData("+84 912.345.678", "+84912345678")]
    [InlineData("0084912345678", "+84912345678")]
    [InlineData("+82 10 1234 5678", "+821012345678")]
    [InlineData("012345", null)]
    [InlineData("0112345678", null)]
    [InlineData("912345678", null)]
    public void PhoneNormalizer_ToE164(string raw, string? expected) =>
        PhoneNormalizer.ToE164(raw).Should().Be(expected);

    [Fact]
    public void PhoneNormalizer_Mask_KeepsHeadAndTail() =>
        PhoneNormalizer.Mask("0912345678").Should().Be("091****678");

    // ------------------------------------------------------------------ lead create / duplicate

    [Fact]
    public async Task Create_ByCounselor_DefaultsToSelfAssigned_AndStartsWorkflow()
    {
        var result = await LeadService(_counselor).CreateAsync(NewLead());

        result.Success.Should().BeTrue(result.Message);
        var lead = await _context.CrmLeads.SingleAsync();
        lead.PhoneE164.Should().Be("+84912345678");
        lead.Status.Should().Be(CrmLeadStatuses.Assigned);
        lead.AssignedToUserId.Should().Be(_counselor.Id);
        lead.WfInstanceId.Should().NotBeNull();
        (await _context.WorkflowHistories.CountAsync()).Should().Be(2, "Submit (New) + ASSIGN");
        (await _context.CrmLeadTouchpoints.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task Create_CounselorAssigningSomeoneElse_IsForbidden()
    {
        var result = await LeadService(_counselor).CreateAsync(NewLead(assignTo: _otherCounselor.Id));

        result.ErrorCode.Should().Be("FORBIDDEN");
        (await _context.CrmLeads.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Create_SamePhoneSameBuWithin60Days_ReturnsDuplicate()
    {
        await LeadService(_counselor).CreateAsync(NewLead("0912345678"));

        var dup = await LeadService(_otherCounselor).CreateAsync(NewLead("+84 912 345 678"));

        dup.ErrorCode.Should().Be("DUPLICATE_LEAD");
        dup.Message.Should().Contain("Tư vấn viên A");
    }

    [Fact]
    public async Task Create_SamePhoneOtherBu_IsAllowed()
    {
        await LeadService(_manager).CreateAsync(NewLead("0912345678", unassigned: true));
        var req = NewLead("0912345678", unassigned: true);
        req.BusinessUnitId = _buGermany.Id;
        req.BranchId = null;

        var result = await LeadService(_manager).CreateAsync(req);

        result.Success.Should().BeTrue(result.Message);
    }

    [Fact]
    public async Task Create_InvalidPhone_Fails()
    {
        var result = await LeadService(_counselor).CreateAsync(NewLead("12345"));
        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    [Fact]
    public async Task Create_BranchOfOtherBu_Fails()
    {
        var req = NewLead();
        req.BusinessUnitId = _buGermany.Id;
        var result = await LeadService(_manager).CreateAsync(req);
        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    [Fact]
    public async Task Ingest_Duplicate_AddsTouchpointAndKeepsOwner()
    {
        var created = await LeadService(_counselor).CreateAsync(NewLead("0912345678"));

        var ingest = await LeadService(_manager).IngestAsync(new IngestCrmLeadRequest
        {
            FullName = "An", PhoneNumber = "0912345678", BusinessUnitId = _buKorea.Id, UtmSource = "facebook", UtmCampaign = "KR_2027"
        });

        ingest.Success.Should().BeTrue(ingest.Message);
        ingest.Data!.IsDuplicate.Should().BeTrue();
        ingest.Data.LeadId.Should().Be(created.Data!.Id);
        var lead = await _context.CrmLeads.SingleAsync();
        lead.TouchpointCount.Should().Be(2);
        lead.AssignedToUserId.Should().Be(_counselor.Id);
        (await _context.CrmLeadTouchpoints.CountAsync()).Should().Be(2);
    }

    [Fact]
    public async Task Ingest_NewLead_StaysNewAndUnassigned_WithProgramResolvedByCode()
    {
        var program = new CrmProgram("KR_D41", "Du học tiếng Hàn D4-1", "KR", "LanguageStudy", _buKorea.Id, true, 1, null);
        _context.CrmPrograms.Add(program);
        await _context.SaveChangesAsync();

        var ingest = await LeadService(_manager).IngestAsync(new IngestCrmLeadRequest
        {
            FullName = "Bình", PhoneNumber = "0987654321", BusinessUnitId = _buKorea.Id, ProgramCode = "kr_d41", ProgramOfInterest = "Hàn Quốc"
        });

        ingest.Data!.IsDuplicate.Should().BeFalse();
        ingest.Data.Status.Should().Be(CrmLeadStatuses.New);
        var lead = await _context.CrmLeads.SingleAsync();
        lead.ProgramId.Should().Be(program.Id);
        lead.TargetProgram.Should().Be("Hàn Quốc");
        lead.AssignedToUserId.Should().BeNull();
    }

    [Fact]
    public async Task Ingest_AfterLeadLost_CreatesRecycledLeadLinkedToOriginal()
    {
        var created = await LeadService(_counselor).CreateAsync(NewLead("0912345678"));
        var id = created.Data!.Id;
        var svc = LeadService(_counselor);
        await svc.AddConsultationLogAsync(id, new CreateConsultationLogRequest { CallOutcome = "Connected_NotInterested", Notes = "Gia đình chưa có kế hoạch" });
        await svc.ExecuteActionAsync(id, new CrmLeadActionRequest { Action = "MARK_LOST", Comment = "Không có nhu cầu", LostReasonId = _lostReason.Id, RowVersion = Rv(id) });

        var ingest = await LeadService(_manager).IngestAsync(new IngestCrmLeadRequest { FullName = "An", PhoneNumber = "0912345678", BusinessUnitId = _buKorea.Id });

        ingest.Data!.IsDuplicate.Should().BeFalse();
        ingest.Data.IsRecycled.Should().BeTrue();
        (await _context.CrmLeads.SingleAsync(l => l.Id == ingest.Data.LeadId)).OriginalLeadId.Should().Be(id);
    }

    // ------------------------------------------------------------------ assign / log / lifecycle

    [Fact]
    public async Task Assign_ByManager_MovesNewToAssigned()
    {
        var created = await LeadService(_manager).CreateAsync(NewLead(unassigned: true));
        var id = created.Data!.Id;
        (await _context.CrmLeads.SingleAsync()).Status.Should().Be(CrmLeadStatuses.New);

        var result = await LeadService(_manager).AssignAsync(id, new AssignCrmLeadRequest { AssignToUserId = _counselor.Id, RowVersion = Rv(id) });

        result.Success.Should().BeTrue(result.Message);
        var lead = await _context.CrmLeads.AsNoTracking().SingleAsync();
        lead.Status.Should().Be(CrmLeadStatuses.Assigned);
        lead.AssignedToUserId.Should().Be(_counselor.Id);
    }

    [Fact]
    public async Task Assign_ToUserWithoutLeadPermission_Fails()
    {
        var outsider = new User("outsider", "o@shd.vn", "x", "Người ngoài");
        _context.Users.Add(outsider);
        await _context.SaveChangesAsync();
        var created = await LeadService(_manager).CreateAsync(NewLead(unassigned: true));

        var result = await LeadService(_manager).AssignAsync(created.Data!.Id,
            new AssignCrmLeadRequest { AssignToUserId = outsider.Id, RowVersion = Rv(created.Data.Id) });

        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    [Fact]
    public async Task Assign_ByCounselor_IsForbidden()
    {
        var created = await LeadService(_counselor).CreateAsync(NewLead());

        var result = await LeadService(_counselor).AssignAsync(created.Data!.Id,
            new AssignCrmLeadRequest { AssignToUserId = _otherCounselor.Id, RowVersion = Rv(created.Data.Id) });

        result.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task Assign_StaleRowVersion_IsConflict()
    {
        var created = await LeadService(_manager).CreateAsync(NewLead(unassigned: true));

        var result = await LeadService(_manager).AssignAsync(created.Data!.Id,
            new AssignCrmLeadRequest { AssignToUserId = _counselor.Id, RowVersion = Convert.ToBase64String(new byte[] { 1, 2, 3 }) });

        result.ErrorCode.Should().Be("CONCURRENCY_CONFLICT");
    }

    [Fact]
    public async Task ConsultationLog_Connected_MovesAssignedToContacted()
    {
        var created = await LeadService(_counselor).CreateAsync(NewLead());

        var log = await LeadService(_counselor).AddConsultationLogAsync(created.Data!.Id,
            new CreateConsultationLogRequest { Channel = "PhoneCall", CallOutcome = "Connected_Interested", Notes = "Quan tâm kỳ tháng 3/2027", DurationSeconds = 240 });

        log.Success.Should().BeTrue(log.Message);
        var lead = await _context.CrmLeads.AsNoTracking().SingleAsync();
        lead.Status.Should().Be(CrmLeadStatuses.Contacted);
        lead.FirstContactedAtUtc.Should().NotBeNull();
    }

    [Fact]
    public async Task ConsultationLog_NoAnswer_KeepsAssigned()
    {
        var created = await LeadService(_counselor).CreateAsync(NewLead());

        await LeadService(_counselor).AddConsultationLogAsync(created.Data!.Id,
            new CreateConsultationLogRequest { CallOutcome = "NoAnswer", Notes = "Không nghe máy" });

        (await _context.CrmLeads.AsNoTracking().SingleAsync()).Status.Should().Be(CrmLeadStatuses.Assigned);
    }

    [Fact]
    public async Task ConsultationLog_OnUnassignedLead_Fails()
    {
        var created = await LeadService(_manager).CreateAsync(NewLead(unassigned: true));

        var log = await LeadService(_manager).AddConsultationLogAsync(created.Data!.Id,
            new CreateConsultationLogRequest { CallOutcome = "Connected_Interested", Notes = "x" });

        log.ErrorCode.Should().Be("LEAD_NOT_ASSIGNED");
    }

    [Fact]
    public async Task ConsultationLog_ByOtherCounselor_IsForbidden()
    {
        var created = await LeadService(_counselor).CreateAsync(NewLead());

        var log = await LeadService(_otherCounselor).AddConsultationLogAsync(created.Data!.Id,
            new CreateConsultationLogRequest { CallOutcome = "Connected_Interested", Notes = "x" });

        log.ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task MarkLost_WithoutReason_Fails_WithReason_Succeeds()
    {
        var created = await LeadService(_counselor).CreateAsync(NewLead());
        var id = created.Data!.Id;
        var svc = LeadService(_counselor);
        await svc.AddConsultationLogAsync(id, new CreateConsultationLogRequest { CallOutcome = "Connected_NotInterested", Notes = "Không có nhu cầu" });

        var noReason = await svc.ExecuteActionAsync(id, new CrmLeadActionRequest { Action = "MARK_LOST", Comment = "x", RowVersion = Rv(id) });
        noReason.ErrorCode.Should().Be("VALIDATION_ERROR");

        var ok = await svc.ExecuteActionAsync(id, new CrmLeadActionRequest { Action = "mark_lost", Comment = "Không có nhu cầu", LostReasonId = _lostReason.Id, RowVersion = Rv(id) });
        ok.Success.Should().BeTrue(ok.Message);
        var lead = await _context.CrmLeads.AsNoTracking().SingleAsync();
        lead.Status.Should().Be(CrmLeadStatuses.Lost);
        lead.LostReasonId.Should().Be(_lostReason.Id);
    }

    [Fact]
    public async Task Action_NotAllowedFromState_IsInvalidTransition_AndChangesNothing()
    {
        var created = await LeadService(_counselor).CreateAsync(NewLead());
        var id = created.Data!.Id;

        var result = await LeadService(_counselor).ExecuteActionAsync(id, new CrmLeadActionRequest { Action = "QUALIFY", RowVersion = Rv(id) });

        result.ErrorCode.Should().Be("INVALID_TRANSITION");
        (await _context.CrmLeads.AsNoTracking().SingleAsync()).Status.Should().Be(CrmLeadStatuses.Assigned);
    }

    [Fact]
    public async Task Action_SystemOnly_IsRejected()
    {
        var created = await LeadService(_manager).CreateAsync(NewLead());
        var result = await LeadService(_manager).ExecuteActionAsync(created.Data!.Id, new CrmLeadActionRequest { Action = "CONVERT", RowVersion = Rv(created.Data.Id) });
        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    [Fact]
    public async Task Decorate_MasksPhoneForNonOwnerWithoutPii_AndListsActions()
    {
        var created = await LeadService(_counselor).CreateAsync(NewLead("0912345678"));
        await LeadService(_counselor).AddConsultationLogAsync(created.Data!.Id,
            new CreateConsultationLogRequest { CallOutcome = "Connected_Interested", Notes = "x" });

        var forManager = await LeadService(_manager).DecorateAsync(new CrmLeadDetailDto { Id = created.Data.Id, Phone = "0912345678", PhoneE164 = "+84912345678" });
        forManager.IsPhoneMasked.Should().BeTrue();
        forManager.Phone.Should().Be("091****678");
        forManager.Capabilities.CanAssign.Should().BeTrue();
        forManager.AvailableActions.Select(a => a.Action).Should().BeEquivalentTo("QUALIFY", "MARK_LOST");
        forManager.AvailableActions.Single(a => a.Action == "MARK_LOST").RequiresLostReason.Should().BeTrue();

        var forOwner = await LeadService(_counselor).DecorateAsync(new CrmLeadDetailDto { Id = created.Data.Id, Phone = "0912345678" });
        forOwner.IsPhoneMasked.Should().BeFalse();
        forOwner.Capabilities.CanAssign.Should().BeFalse();
        forOwner.Capabilities.CanLogConsultation.Should().BeTrue();
    }

    [Fact]
    public async Task Create_InitialHistoryComment_IsCrmSpecific()
    {
        await LeadService(_counselor).CreateAsync(NewLead());

        var first = await _context.WorkflowHistories.SingleAsync(h => h.Action == "Submit");
        first.Comments.Should().Be("Tạo lead thủ công");
    }

    [Fact]
    public async Task Decorate_LostLead_CannotBeAssigned()
    {
        var created = await LeadService(_counselor).CreateAsync(NewLead());
        var id = created.Data!.Id;
        var svc = LeadService(_counselor);
        await svc.AddConsultationLogAsync(id, new CreateConsultationLogRequest { CallOutcome = "Connected_NotInterested", Notes = "x" });
        await svc.ExecuteActionAsync(id, new CrmLeadActionRequest { Action = "MARK_LOST", Comment = "x", LostReasonId = _lostReason.Id, RowVersion = Rv(id) });

        var detail = await LeadService(_manager).DecorateAsync(new CrmLeadDetailDto { Id = id });

        detail.Capabilities.CanAssign.Should().BeFalse();
        detail.AvailableActions.Select(a => a.Action).Should().Equal("RECYCLE");
    }

    // ------------------------------------------------------------------ programs / intakes

    private async Task<(CrmProgram Program, MasterDataItem Term, MasterDataItem Term2)> SeedProgramAsync()
    {
        var catalog = new MasterDataCatalog("STUDENT_INTAKE_TERM", "Kỳ nhập học");
        var term = new MasterDataItem(catalog.Id, "2027_03", "Tháng 3/2027");
        var term2 = new MasterDataItem(catalog.Id, "2027_06", "Tháng 6/2027");
        var program = new CrmProgram("KR_D41", "Du học tiếng Hàn D4-1", "KR", "LanguageStudy", _buKorea.Id, true, 1, null);
        _context.AddRange(catalog, term, term2, program);
        await _context.SaveChangesAsync();
        return (program, term, term2);
    }

    [Fact]
    public async Task CreateProgram_RequiresGlobalManage()
    {
        var req = new SaveCrmProgramRequest { Code = "DE_AUSB", Name = "Ausbildung", CountryCode = "de", ProgramType = "VocationalStudy", OwningBusinessUnitId = _buGermany.Id };

        (await ProgramService(_manager.Id).CreateProgramAsync(req)).ErrorCode.Should().Be("FORBIDDEN");

        _grants.Add((_manager.Id, CrmPermissions.ProgramManage));
        var ok = await ProgramService(_manager.Id).CreateProgramAsync(req);
        ok.Success.Should().BeTrue(ok.Message);
        ok.Data!.CountryCode.Should().Be("DE");
    }

    [Fact]
    public async Task CreateProgram_InvalidCodeOrCountry_Fails()
    {
        _grants.Add((_manager.Id, CrmPermissions.ProgramManage));
        var svc = ProgramService(_manager.Id);

        (await svc.CreateProgramAsync(new SaveCrmProgramRequest { Code = "1BAD", Name = "x", CountryCode = "KR", ProgramType = "x", OwningBusinessUnitId = _buKorea.Id }))
            .ErrorCode.Should().Be("VALIDATION_ERROR");
        (await svc.CreateProgramAsync(new SaveCrmProgramRequest { Code = "OK_CODE", Name = "x", CountryCode = "KOR", ProgramType = "x", OwningBusinessUnitId = _buKorea.Id }))
            .ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    [Fact]
    public async Task CreateIntake_GeneratesCode_RejectsDuplicateTerm()
    {
        var (program, term, _) = await SeedProgramAsync();
        _grants.Add((_manager.Id, CrmPermissions.ProgramManage));
        var svc = ProgramService(_manager.Id);
        var req = new SaveCrmIntakeRequest { IntakeTermItemId = term.Id, Name = "Kỳ tháng 3/2027", StartDate = new DateTime(2027, 3, 2), ApplicationDeadline = new DateTime(2026, 12, 15) };

        var created = await svc.CreateIntakeAsync(program.Id, req);
        created.Success.Should().BeTrue(created.Message);
        created.Data!.Code.Should().Be("KR_D41_2027_03");
        created.Data.IntakeTermName.Should().Be("Tháng 3/2027");
        created.Data.Status.Should().Be("Planned");

        (await svc.CreateIntakeAsync(program.Id, req)).ErrorCode.Should().Be("CRM_INTAKE_DUPLICATE");
    }

    [Fact]
    public async Task CreateIntake_TermFromOtherCatalog_Fails()
    {
        var (program, _, _) = await SeedProgramAsync();
        var otherCatalog = new MasterDataCatalog("OTHER", "Khác");
        var otherItem = new MasterDataItem(otherCatalog.Id, "X", "X");
        _context.AddRange(otherCatalog, otherItem);
        await _context.SaveChangesAsync();
        _grants.Add((_manager.Id, CrmPermissions.ProgramManage));

        var result = await ProgramService(_manager.Id).CreateIntakeAsync(program.Id,
            new SaveCrmIntakeRequest { IntakeTermItemId = otherItem.Id, Name = "x", StartDate = new DateTime(2027, 3, 1) });

        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    [Fact]
    public async Task CreateIntake_DeadlineAfterStart_Fails()
    {
        var (program, term, _) = await SeedProgramAsync();
        _grants.Add((_manager.Id, CrmPermissions.ProgramManage));

        var result = await ProgramService(_manager.Id).CreateIntakeAsync(program.Id,
            new SaveCrmIntakeRequest { IntakeTermItemId = term.Id, Name = "x", StartDate = new DateTime(2027, 3, 1), ApplicationDeadline = new DateTime(2027, 4, 1) });

        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }

    [Fact]
    public async Task IntakeStatus_PlannedToClosed_IsRejected_OpenToClosed_IsAllowed()
    {
        var (program, term, _) = await SeedProgramAsync();
        _grants.Add((_manager.Id, CrmPermissions.ProgramManage));
        var svc = ProgramService(_manager.Id);
        var intake = (await svc.CreateIntakeAsync(program.Id, new SaveCrmIntakeRequest { IntakeTermItemId = term.Id, Name = "x", StartDate = new DateTime(2027, 3, 1) })).Data!;
        string Rvi() => Convert.ToBase64String(_context.CrmIntakes.AsNoTracking().First(i => i.Id == intake.Id).RowVersion);

        (await svc.ChangeIntakeStatusAsync(intake.Id, new ChangeCrmIntakeStatusRequest { Status = "Closed", RowVersion = Rvi() }))
            .ErrorCode.Should().Be("INVALID_INTAKE_STATUS_TRANSITION");
        (await svc.ChangeIntakeStatusAsync(intake.Id, new ChangeCrmIntakeStatusRequest { Status = "Open", RowVersion = Rvi() })).Success.Should().BeTrue();
        (await svc.ChangeIntakeStatusAsync(intake.Id, new ChangeCrmIntakeStatusRequest { Status = "Closed", RowVersion = Rvi() })).Success.Should().BeTrue();
    }

    [Fact]
    public async Task CloseExpiredIntakes_ClosesOnlyOpenPastDeadline()
    {
        var (program, term, term2) = await SeedProgramAsync();
        var expired = new CrmIntake(program.Id, term.Id, "KR_D41_2027_03", "x", new DateTime(2027, 3, 1), new DateTime(2026, 11, 1), null, null, null, null);
        var future = new CrmIntake(program.Id, term2.Id, "KR_D41_2027_06", "y", new DateTime(2027, 6, 1), new DateTime(2027, 3, 1), null, null, null, null);
        expired.ChangeStatus("Open", null);
        future.ChangeStatus("Open", null);
        _context.AddRange(expired, future);
        await _context.SaveChangesAsync();

        var closed = await ProgramService(_manager.Id).CloseExpiredIntakesAsync(new DateOnly(2026, 11, 30));

        closed.Should().Be(1);
        (await _context.CrmIntakes.AsNoTracking().SingleAsync(i => i.Id == expired.Id)).Status.Should().Be("Closed");
        (await _context.CrmIntakes.AsNoTracking().SingleAsync(i => i.Id == future.Id)).Status.Should().Be("Open");
    }

    [Fact]
    public async Task ManageIntake_WithoutPermissionInProgramBu_IsUnauthorizedScope()
    {
        var (program, term, _) = await SeedProgramAsync();

        var result = await ProgramService(_counselor.Id).CreateIntakeAsync(program.Id,
            new SaveCrmIntakeRequest { IntakeTermItemId = term.Id, Name = "x", StartDate = new DateTime(2027, 3, 1) });

        result.ErrorCode.Should().Be("UNAUTHORIZED_SCOPE");
    }

    [Fact]
    public async Task Create_LeadWithProgramOfOtherBu_Fails()
    {
        var program = new CrmProgram("DE_AUSB", "Ausbildung", "DE", "VocationalStudy", _buGermany.Id, true, 1, null);
        _context.CrmPrograms.Add(program);
        await _context.SaveChangesAsync();
        var req = NewLead();
        req.ProgramId = program.Id;

        var result = await LeadService(_counselor).CreateAsync(req);

        result.ErrorCode.Should().Be("VALIDATION_ERROR");
    }
}
