using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Application.Modules.Hrm.Profile;
using ShdOneErp.Application.Modules.Party360.Duplicates;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Party;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// HRM-EMP-001 E4 — trang hồ sơ: sửa từng thẻ, lý do bắt buộc khi sửa CCCD / họ tên / ngày sinh, CCCD cũ giữ lại khi đổi CCCD mới,
/// lịch sử từng ô (che giá trị nhạy cảm theo quyền), gia đình & người phụ thuộc, trình độ, bản nháp tiếp nhận chỉ người tạo thấy.
/// </summary>
public class HrmEmployeeRecordE4Tests
{
    private static readonly Guid LegalEntityA = Guid.NewGuid();
    private readonly Guid _hr = Guid.NewGuid();
    private Guid _currentUserId;
    private readonly HashSet<string> _denied = new();

    public HrmEmployeeRecordE4Tests()
    {
        _currentUserId = _hr;
    }

    private sealed class World
    {
        public ShdOneErpDbContext Context = null!;
        public Employee Employee = null!;
        public Party Party = null!;
    }

    private async Task<World> CreateWorldAsync()
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var le = new LegalEntity("SHDHCM", "SHD HCM", status: EntityStatus.Active);
        typeof(LegalEntity).GetProperty("Id")!.SetValue(le, LegalEntityA);
        context.LegalEntities.Add(le);

        var party = new Party(PartyType.Person, "P-0001");
        party.AttachPerson(new Person(party.Id, "An", "Nguyễn Văn", new DateTime(1995, 5, 15), "Male", "Việt Nam"));
        party.AddIdentification("CitizenId", "079095000111", new DateTime(2021, 1, 10), null, "Cục Cảnh sát QLHC về TTXH");
        party.AddContactMethod(ContactType.Phone, "0912345678", true);
        party.AddContactMethod(ContactType.Email, "an@shd.vn", true);
        context.Parties.Add(party);

        var employee = new Employee("SHD260001", party.Id, null, LegalEntityA, null, null, "Phòng Tuyển sinh", "Nhân viên", "Salesman", "FullTime",
            null, DateTime.UtcNow.Date.AddDays(-100), "Active", true, 50, true, null);
        context.Employees.Add(employee);
        await context.SaveChangesAsync();
        return new World { Context = context, Employee = employee, Party = party };
    }

    private HrmProfileService Service(World w, IHrmProfileReadService? read = null)
    {
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(() => _currentUserId);
        user.Setup(u => u.Username).Returns("hr.an");
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, Guid? _, Guid? _, Guid? _, CancellationToken _) => !_denied.Contains(code));
        var duplicates = new Mock<IPartyDuplicateService>();
        duplicates.Setup(d => d.EnforceAsync(It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<DuplicateCheckInput>(), It.IsAny<DuplicateResolution?>(),
                It.IsAny<IReadOnlyCollection<Guid>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result<IReadOnlyList<PendingDuplicateDecision>>.Ok(Array.Empty<PendingDuplicateDecision>()));
        return new HrmProfileService(w.Context, user.Object, permissions.Object, read ?? Mock.Of<IHrmProfileReadService>(), duplicates.Object);
    }

    private static UpdatePersonalInfoRequest Personal(World w, Func<UpdatePersonalInfoRequest, UpdatePersonalInfoRequest> change)
        => change(new UpdatePersonalInfoRequest
        {
            FirstName = "An", LastName = "Nguyễn Văn", DateOfBirth = new DateTime(1995, 5, 15), Gender = "Male", Nationality = "Việt Nam",
        });

    private static async Task<List<EmployeeFieldChange>> HistoryAsync(World w)
        => await w.Context.EmployeeFieldChanges.AsNoTracking().OrderBy(h => h.FieldKey).ToListAsync();

    // ================================================================== Thẻ Thông tin cá nhân

    [Fact]
    public async Task RenamingWithoutReason_IsRejected_WithTypoReason_IsSavedWithHistory()
    {
        var w = await CreateWorldAsync();
        var svc = Service(w);

        var noReason = await svc.UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with { FirstName = "Ân" }));
        noReason.ErrorCode.Should().Be("REASON_REQUIRED");

        var ok = await svc.UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with { FirstName = "Ân", ReasonCode = ProfileChangeReasons.Typo }));
        ok.Success.Should().BeTrue(ok.Message);

        var person = await w.Context.Persons.AsNoTracking().SingleAsync(p => p.PartyId == w.Party.Id);
        person.FirstName.Should().Be("Ân");
        var history = await HistoryAsync(w);
        history.Should().ContainSingle();
        history[0].FieldKey.Should().Be("personal.firstName");
        history[0].OldValue.Should().Be("An");
        history[0].NewValue.Should().Be("Ân");
        history[0].ReasonCode.Should().Be(ProfileChangeReasons.Typo);
        history[0].ChangedByName.Should().Be("hr.an");
    }

    [Fact]
    public async Task GenderChange_NeedsNoReason_OtherReasonNeedsNote_NewIdReasonNeedsNewNumber()
    {
        var w = await CreateWorldAsync();
        var svc = Service(w);

        (await svc.UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with { Gender = "Female" }))).Success.Should().BeTrue();
        (await svc.UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with { Gender = "Female", DateOfBirth = new DateTime(1995, 6, 15), ReasonCode = ProfileChangeReasons.Other })))
            .ErrorCode.Should().Be("REASON_NOTE_REQUIRED");
        (await svc.UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with { Gender = "Female", DateOfBirth = new DateTime(1995, 6, 15), ReasonCode = ProfileChangeReasons.NewId })))
            .ErrorCode.Should().Be("REASON_NEW_ID_NEEDS_ID");
        (await svc.UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with { Gender = "Female", DateOfBirth = DateTime.UtcNow.Date.AddYears(-10), ReasonCode = ProfileChangeReasons.Typo })))
            .ErrorCode.Should().Be("DOB_INVALID");

        var history = await HistoryAsync(w);
        history.Should().ContainSingle(h => h.FieldKey == "personal.gender" && h.OldValue == "Nam" && h.NewValue == "Nữ" && h.ReasonCode == null);
    }

    [Fact]
    public async Task NewCitizenId_KeepsOldNumberInactive_TypoCorrectsInPlace()
    {
        var w = await CreateWorldAsync();
        var svc = Service(w);

        var renewed = await svc.UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with
        {
            CitizenId = "079095000222", CitizenIdIssueDate = new DateTime(2026, 3, 1), CitizenIdIssuingAuthority = "Bộ Công an", ReasonCode = ProfileChangeReasons.NewId,
        }));
        renewed.Success.Should().BeTrue(renewed.Message);
        var ids = await w.Context.Set<PartyIdentification>().AsNoTracking().Where(i => i.PartyId == w.Party.Id).ToListAsync();
        ids.Should().HaveCount(2);
        ids.Should().ContainSingle(i => i.IdentificationNumber == "079095000111" && !i.IsActive, "CCCD cũ giữ lại ở trạng thái hết hiệu lực");
        ids.Should().ContainSingle(i => i.IdentificationNumber == "079095000222" && i.IsActive && i.IssueDate == new DateTime(2026, 3, 1) && i.IssuingAuthority == "Bộ Công an");

        var typo = await svc.UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with
        {
            CitizenId = "079095000223", CitizenIdIssueDate = new DateTime(2026, 3, 1), CitizenIdIssuingAuthority = "Bộ Công an", ReasonCode = ProfileChangeReasons.Typo,
        }));
        typo.Success.Should().BeTrue(typo.Message);
        ids = await w.Context.Set<PartyIdentification>().AsNoTracking().Where(i => i.PartyId == w.Party.Id).ToListAsync();
        ids.Should().HaveCount(2, "nhập sai thì sửa đè, không giữ số sai");
        ids.Should().ContainSingle(i => i.IsActive).Which.IdentificationNumber.Should().Be("079095000223");

        (await HistoryAsync(w)).Where(h => h.FieldKey == "personal.citizenId").Should().HaveCount(2).And.OnlyContain(h => h.IsSensitive);
    }

    [Fact]
    public async Task FillingEmptyDobAndCitizenId_NeedsNoReason()
    {
        var w = await CreateWorldAsync();
        var person = await w.Context.Persons.SingleAsync(p => p.PartyId == w.Party.Id);
        person.Update("An", "Nguyễn Văn", null, "Male", "Việt Nam");
        foreach (var id in w.Context.Set<PartyIdentification>().Where(i => i.PartyId == w.Party.Id)) id.SetActive(false);
        await w.Context.SaveChangesAsync();

        var ok = await Service(w).UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with { DateOfBirth = new DateTime(1996, 1, 2), CitizenId = "079096000333" }));
        ok.Success.Should().BeTrue(ok.Message);
        (await HistoryAsync(w)).Should().OnlyContain(h => h.ReasonCode == null);
    }

    [Fact]
    public async Task CitizenIdChange_RequiresPiiEditPermission_AndValidFormat()
    {
        var w = await CreateWorldAsync();
        _denied.Add(HrmProfileService.PiiEditPermission);
        var svc = Service(w);
        (await svc.UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with { CitizenId = "079095000222", ReasonCode = ProfileChangeReasons.NewId })))
            .ErrorCode.Should().Be("FORBIDDEN_PII");

        _denied.Clear();
        (await Service(w).UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with { CitizenId = "07909", ReasonCode = ProfileChangeReasons.NewId })))
            .ErrorCode.Should().Be("CITIZEN_ID_INVALID");
    }

    [Fact]
    public async Task StaleRowVersion_IsRejected_AndNoEditPermission_IsForbidden()
    {
        var w = await CreateWorldAsync();
        (await Service(w).UpdateContactAsync(w.Employee.Id, new UpdateContactInfoRequest
        {
            PhoneNumber = "0987654321", RowVersionBase64 = Convert.ToBase64String(new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 }),
        })).ErrorCode.Should().Be("CONCURRENCY_CONFLICT");

        _denied.Add(HrmProfileService.EmployeeEditPermission);
        (await Service(w).UpdateContactAsync(w.Employee.Id, new UpdateContactInfoRequest { PhoneNumber = "0987654321" }))
            .ErrorCode.Should().Be("FORBIDDEN");
    }

    // ================================================================== Thẻ Liên hệ

    [Fact]
    public async Task Contact_PhoneRequired_ClearingEmailRemovesPrimary_HistoryRecorded()
    {
        var w = await CreateWorldAsync();
        var svc = Service(w);
        (await svc.UpdateContactAsync(w.Employee.Id, new UpdateContactInfoRequest { PhoneNumber = " " })).ErrorCode.Should().Be("PHONE_REQUIRED");
        (await svc.UpdateContactAsync(w.Employee.Id, new UpdateContactInfoRequest { PhoneNumber = "0912345678", Email = "abc" })).ErrorCode.Should().Be("EMAIL_INVALID");

        var ok = await svc.UpdateContactAsync(w.Employee.Id, new UpdateContactInfoRequest { PhoneNumber = "0987 654 321", Email = "" });
        ok.Success.Should().BeTrue(ok.Message);

        var contacts = await w.Context.Set<PartyContactMethod>().AsNoTracking().Where(c => c.PartyId == w.Party.Id).ToListAsync();
        contacts.Where(c => c.ContactType == ContactType.Email && c.IsPrimary).Should().BeEmpty();
        contacts.Should().ContainSingle(c => c.ContactType == ContactType.Phone && c.IsPrimary).Which.Value.Should().Be("0987 654 321");
        var history = await HistoryAsync(w);
        history.Select(h => h.FieldKey).Should().BeEquivalentTo(new[] { "contact.email", "contact.phone" });
        history.Single(h => h.FieldKey == "contact.email").NewValue.Should().BeNull();
    }

    // ================================================================== Địa chỉ, gia đình, trình độ, nhận lead

    [Fact]
    public async Task Address_EmergencyNeedsNameAndPhone_OnlyOnePrimaryPerType_DeleteIsLogged()
    {
        var w = await CreateWorldAsync();
        var svc = Service(w);
        (await svc.SaveAddressAsync(w.Employee.Id, null, new SaveAddressRequest { AddressType = "EmergencyContact", ContactPersonName = "Mẹ" }))
            .ErrorCode.Should().Be("EMERGENCY_CONTACT_REQUIRED");

        var first = await svc.SaveAddressAsync(w.Employee.Id, null, new SaveAddressRequest { AddressType = "PermanentResidence", AddressLine = "12 Lê Lợi, Q.1", IsPrimary = true });
        var second = await svc.SaveAddressAsync(w.Employee.Id, null, new SaveAddressRequest { AddressType = "PermanentResidence", AddressLine = "5 Hai Bà Trưng, Q.3", IsPrimary = true });
        first.Success.Should().BeTrue(first.Message);
        second.Success.Should().BeTrue(second.Message);
        var addresses = await w.Context.EmployeeAddresses.AsNoTracking().Where(a => a.EmployeeId == w.Employee.Id).ToListAsync();
        addresses.Should().ContainSingle(a => a.IsPrimary).Which.Id.Should().Be(second.Data);

        (await svc.DeleteAddressAsync(w.Employee.Id, first.Data, null)).Success.Should().BeTrue();
        (await HistoryAsync(w)).Should().Contain(h => h.FieldKey == "address.PermanentResidence" && h.OldValue == "12 Lê Lợi, Q.1" && h.NewValue == "(đã xóa)");
    }

    [Fact]
    public async Task Dependent_ValidatesTaxRange_KeepsCitizenIdWhenNotSent_HistoryIsSensitive()
    {
        var w = await CreateWorldAsync();
        var svc = Service(w);
        (await svc.SaveDependentAsync(w.Employee.Id, null, new SaveDependentRequest
        {
            FullName = "Nguyễn Văn Bình", Relationship = "CHILD", IsTaxDependent = true,
            TaxDependentFrom = new DateTime(2026, 6, 1), TaxDependentTo = new DateTime(2026, 1, 1),
        })).ErrorCode.Should().Be("DEPENDENT_TAX_RANGE_INVALID");

        var added = await svc.SaveDependentAsync(w.Employee.Id, null, new SaveDependentRequest
        {
            FullName = "Nguyễn Văn Bình", Relationship = "CHILD", DateOfBirth = new DateTime(2020, 2, 2), CitizenId = "079220000999",
            IsTaxDependent = true, TaxDependentFrom = new DateTime(2026, 1, 1),
        });
        added.Success.Should().BeTrue(added.Message);

        var updated = await svc.SaveDependentAsync(w.Employee.Id, added.Data, new SaveDependentRequest
        {
            FullName = "Nguyễn Văn Bình", Relationship = "CHILD", DateOfBirth = new DateTime(2020, 2, 2), CitizenId = null, PhoneNumber = "0909000111",
            IsTaxDependent = true, TaxDependentFrom = new DateTime(2026, 1, 1),
        });
        updated.Success.Should().BeTrue(updated.Message);
        var d = await w.Context.EmployeeDependents.AsNoTracking().SingleAsync();
        d.CitizenId.Should().Be("079220000999", "người không gửi ô CCCD thì giữ nguyên số đã có");
        d.PhoneNumber.Should().Be("0909000111");
        (await HistoryAsync(w)).Should().HaveCount(2).And.OnlyContain(h => h.IsSensitive && h.FieldKey == $"dependent.{d.Id}");
    }

    [Fact]
    public async Task Education_FirstBecomesHighest_NewHighestUnsetsOthers()
    {
        var w = await CreateWorldAsync();
        var svc = Service(w);
        (await svc.SaveEducationAsync(w.Employee.Id, null, new SaveEducationRequest { Level = "BACHELOR" })).ErrorCode.Should().Be("EDUCATION_DETAIL_REQUIRED");

        var bachelor = await svc.SaveEducationAsync(w.Employee.Id, null, new SaveEducationRequest { Level = "BACHELOR", Major = "Ngôn ngữ Hàn", School = "ĐH KHXH&NV", GraduationYear = 2017 });
        (await w.Context.EmployeeEducations.AsNoTracking().SingleAsync(x => x.Id == bachelor.Data)).IsHighest.Should().BeTrue();

        var master = await svc.SaveEducationAsync(w.Employee.Id, null, new SaveEducationRequest { Level = "MASTER", Major = "Quản trị kinh doanh", GraduationYear = 2022, IsHighest = true });
        var all = await w.Context.EmployeeEducations.AsNoTracking().ToListAsync();
        all.Should().ContainSingle(x => x.IsHighest).Which.Id.Should().Be(master.Data);
    }

    [Fact]
    public async Task SalesSettings_TurningOffSalesmanAlsoStopsAutoAssign()
    {
        var w = await CreateWorldAsync();
        var ok = await Service(w).UpdateSalesSettingsAsync(w.Employee.Id, new UpdateSalesSettingsRequest { IsSalesman = false, MaxActiveLeads = 0, IsAutoLeadAssigned = true, Notes = "Chuyển sang vận hành" });
        ok.Success.Should().BeTrue(ok.Message);
        var e = await w.Context.Employees.AsNoTracking().SingleAsync();
        e.IsSalesman.Should().BeFalse();
        e.IsAutoLeadAssigned.Should().BeFalse();
        e.Notes.Should().Be("Chuyển sang vận hành");
        (await HistoryAsync(w)).Select(h => h.FieldKey).Should().Contain(new[] { "sales.isSalesman", "sales.isAutoLeadAssigned", "sales.maxActiveLeads", "notes" });
    }

    // ================================================================== Đọc: che thông tin nhạy cảm

    [Fact]
    public async Task Profile_And_History_MaskSensitiveValues_WithoutPiiView()
    {
        var w = await CreateWorldAsync();
        var read = new Mock<IHrmProfileReadService>();
        read.Setup(r => r.GetProfileAsync(w.Employee.Id, It.IsAny<CancellationToken>())).ReturnsAsync(new ProfileRaw
        {
            Header = new ProfileHeaderRow
            {
                EmployeeId = w.Employee.Id, EmployeeCode = "SHD260001", LegalEntityId = LegalEntityA, FirstName = "An", LastName = "Nguyễn Văn",
                CitizenId = "079095000111", CitizenIdIssueDate = new DateTime(2021, 1, 10), RowVersion = new byte[] { 1 },
            },
            Identifications = new[] { new ProfileIdentificationRow { Number = "079095000000", IsActive = false } },
            Dependents = new[] { new ProfileDependentDto { FullName = "Bình", Relationship = "CHILD", CitizenId = "079220000999" } },
        });
        read.Setup(r => r.GetFieldHistoryAsync(w.Employee.Id, null, It.IsAny<CancellationToken>())).ReturnsAsync(new[]
        {
            new FieldChangeRow { FieldKey = "personal.citizenId", FieldLabel = "Số CCCD", OldValue = "079095000000", NewValue = "079095000111", IsSensitive = true, ReasonCode = "NEW_ID" },
            new FieldChangeRow { FieldKey = "contact.phone", FieldLabel = "Số điện thoại", OldValue = "0912", NewValue = "0987" },
        });

        _denied.Add(HrmProfileService.PiiViewPermission);
        var svc = Service(w, read.Object);
        var profile = (await svc.GetProfileAsync(w.Employee.Id)).Data!;
        profile.CitizenId.Should().Be("•••••••••111");
        profile.CitizenIdIssueDate.Should().BeNull();
        profile.FormerCitizenIds.Should().BeEmpty();
        profile.Dependents.Single().CitizenId.Should().Be("•••••••••999");
        profile.Dependents.Single().RelationshipLabel.Should().Be("Con");
        profile.CanViewPii.Should().BeFalse();

        var history = (await svc.GetFieldHistoryAsync(w.Employee.Id, null)).Data!;
        history[0].NewValue.Should().Be("•••••••••111");
        history[0].ReasonLabel.Should().Be("Đổi CCCD mới");
        history[1].NewValue.Should().Be("0987");

        _denied.Clear();
        (await Service(w, read.Object).GetProfileAsync(w.Employee.Id)).Data!.FormerCitizenIds.Should().ContainSingle(f => f.Number == "079095000000");
    }

    // ================================================================== Tiếp nhận: số HĐ tự cấp, ngày cấp / nơi cấp CCCD

    [Fact]
    public async Task Onboard_BlankContractNumber_IsAllocated_AndCitizenIdIssueInfoIsSaved()
    {
        var w = await CreateWorldAsync();
        var hire = new DateTime(2026, 12, 1);
        var result = await HrmTestServices.CreateEmployeeWriteService(w.Context).OnboardAsync(new OnboardEmployeeRequest
        {
            Employee = new CreateEmployeeRequest
            {
                EmployeeCode = "NV900", FirstName = "Bình", LastName = "Trần Văn", LegalEntityId = LegalEntityA, Department = "Phòng Tuyển sinh",
                JobTitle = "Chuyên viên", EmploymentType = "FullTime", JoinedDate = hire, Status = "Probation", PhoneNumber = "0911222333",
                CitizenId = "079096000444", CitizenIdIssueDate = new DateTime(2022, 5, 1), CitizenIdIssuingAuthority = "Cục Cảnh sát QLHC về TTXH",
                Nationality = "Việt Nam",
            },
            Contract = new CreateEmploymentContractRequest
            {
                ContractNumber = "", ContractType = "PROBATION", SignDate = hire, EffectiveFrom = hire, EffectiveTo = hire.AddDays(59), Status = "Signed",
            },
        }, actorUserId: _hr);

        result.Success.Should().BeTrue(result.Message);
        var contract = await w.Context.EmploymentContracts.AsNoTracking().SingleAsync();
        contract.ContractNumber.Should().Be("SHDHCM/2026/HĐ-0001", "không có loại HĐ trong danh mục thì dùng mẫu mặc định");
        var id = await w.Context.Set<PartyIdentification>().AsNoTracking().SingleAsync(i => i.IdentificationNumber == "079096000444");
        id.IssueDate.Should().Be(new DateTime(2022, 5, 1));
        id.IssuingAuthority.Should().Be("Cục Cảnh sát QLHC về TTXH");
    }

    // ================================================================== Bản nháp tiếp nhận

    [Fact]
    public async Task OnboardingDraft_IsVisibleOnlyToOwner()
    {
        var w = await CreateWorldAsync();
        var saved = await Service(w).SaveDraftAsync(null, new SaveOnboardingDraftRequest { DisplayName = "Trần Thị B", PayloadJson = "{\"step\":1}", LegalEntityId = LegalEntityA });
        saved.Success.Should().BeTrue(saved.Message);
        (await Service(w).SaveDraftAsync(saved.Data, new SaveOnboardingDraftRequest { DisplayName = "Trần Thị Bích", PayloadJson = "{\"step\":2}" })).Success.Should().BeTrue();
        (await Service(w).ListDraftsAsync()).Should().ContainSingle(d => d.DisplayName == "Trần Thị Bích");

        _currentUserId = Guid.NewGuid();
        (await Service(w).ListDraftsAsync()).Should().BeEmpty();
        (await Service(w).GetDraftAsync(saved.Data)).ErrorCode.Should().Be("NOT_FOUND");
        (await Service(w).SaveDraftAsync(saved.Data, new SaveOnboardingDraftRequest { DisplayName = "x", PayloadJson = "{}" })).ErrorCode.Should().Be("NOT_FOUND");

        _currentUserId = _hr;
        (await Service(w).GetDraftAsync(saved.Data)).Data!.PayloadJson.Should().Be("{\"step\":2}");
        (await Service(w).DeleteDraftAsync(saved.Data)).Success.Should().BeTrue();
        (await Service(w).ListDraftsAsync()).Should().BeEmpty();
    }

    [Fact]
    public async Task UpdatePersonal_ReligionAndMaritalStatus_ValidatesMasterDataAndLogsHistory()
    {
        var w = await CreateWorldAsync();
        var relCat = new ShdOneErp.Domain.Entities.System.MasterDataCatalog("PERSON_RELIGION", "Tôn giáo", null, "PARTY");
        var msCat = new ShdOneErp.Domain.Entities.System.MasterDataCatalog("STUDENT_MARITAL_STATUS", "Tình trạng hôn nhân", null, "STUDENT");
        var phatGiao = new ShdOneErp.Domain.Entities.System.MasterDataItem(relCat.Id, "PHAT_GIAO", "Phật giáo", null, 20);
        var daHonNhan = new ShdOneErp.Domain.Entities.System.MasterDataItem(msCat.Id, "DAO_HON", "Đã hôn nhân", null, 20);
        w.Context.MasterDataCatalogs.AddRange(relCat, msCat);
        w.Context.MasterDataItems.AddRange(phatGiao, daHonNhan);
        await w.Context.SaveChangesAsync();

        var svc = Service(w);

        var invalid = await svc.UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with { ReligionItemId = daHonNhan.Id }));
        invalid.Success.Should().BeFalse();
        invalid.ErrorCode.Should().Be("INVALID_MASTER_DATA_ITEM");

        var ok = await svc.UpdatePersonalAsync(w.Employee.Id, Personal(w, r => r with
        {
            ReligionItemId = phatGiao.Id,
            MaritalStatusItemId = daHonNhan.Id,
        }));
        ok.Success.Should().BeTrue(ok.Message);

        var person = await w.Context.Persons.AsNoTracking().SingleAsync(p => p.PartyId == w.Party.Id);
        person.ReligionItemId.Should().Be(phatGiao.Id);
        person.MaritalStatusItemId.Should().Be(daHonNhan.Id);

        var hist = await HistoryAsync(w);
        hist.Should().Contain(h => h.FieldKey == "personal.religion" && h.NewValue == "Phật giáo");
        hist.Should().Contain(h => h.FieldKey == "personal.maritalStatus" && h.NewValue == "Đã hôn nhân");
    }
}
