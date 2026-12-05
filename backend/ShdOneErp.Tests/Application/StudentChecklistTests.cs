using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Services;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.StudentDirectory;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Cấu hình checklist hồ sơ học viên (SHD-KR-HS-01) & áp checklist cho học viên.
/// </summary>
public class StudentChecklistTests
{
    private static readonly Guid UserId = Guid.Parse("C0C0C0C0-0000-0000-0000-000000000001");

    // ---------------------------------------------------------------------
    // DOMAIN
    // ---------------------------------------------------------------------

    private static ChecklistTemplate BuildDraft(DateOnly from, DateOnly? to = null, string code = "KR-HS-01", int version = 1)
    {
        var t = new ChecklistTemplate(code, version, UserId);
        t.SetHeader("Checklist Hàn Quốc", "korea", null, null, null, from, to, UserId);
        t.ReplaceDefinition(
            new List<ChecklistTemplate.StageDefinition>
            {
                new("GD1", "Tiếp nhận", null, 1, 0, 14),
                new("GD5", "Lãnh sự", null, 5, 77, 97),
            },
            new List<ChecklistTemplate.ItemDefinition>
            {
                new("GD1", "PASSPORT", "Hộ chiếu", "Bản gốc còn hạn", ChecklistRequirementLevel.Required, ChecklistSubmissionTiming.AtIntake, null, null, "02. Passport_<HoTen>", 1),
                new("GD1", "LAND_CERT", "Sổ đỏ", null, ChecklistRequirementLevel.Conditional, ChecklistSubmissionTiming.AtIntake, null, null, null, 2),
                new("GD5", "INCOME_CONFIRM", "Xác nhận thu nhập", null, ChecklistRequirementLevel.Required, ChecklistSubmissionTiming.Later, 90, 90, null, 1),
            });
        return t;
    }

    [Fact]
    public void Template_DraftCanBeEdited_PublishedIsImmutable()
    {
        var t = BuildDraft(new DateOnly(2026, 11, 1));
        t.MarketCode.Should().Be("KOREA");

        t.Publish(UserId);
        t.Status.Should().Be(ChecklistTemplateStatus.Published);

        var act = () => t.SetHeader("Đổi tên", "KOREA", null, null, null, new DateOnly(2026, 11, 1), null, UserId);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TEMPLATE_NOT_EDITABLE");
    }

    [Fact]
    public void Template_RejectsInvalidPeriod_DuplicateDocumentInStage_AndItemDueBeforeStageStart()
    {
        var t = new ChecklistTemplate("X", 1, UserId);
        var badPeriod = () => t.SetHeader("X", "KOREA", null, null, null, new DateOnly(2026, 12, 1), new DateOnly(2026, 11, 1), UserId);
        badPeriod.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("INVALID_EFFECTIVE_PERIOD");

        var duplicate = () => t.ReplaceDefinition(
            new List<ChecklistTemplate.StageDefinition> { new("GD1", "Tiếp nhận", null, 1, 0, 14) },
            new List<ChecklistTemplate.ItemDefinition>
            {
                new("GD1", "PASSPORT", "Hộ chiếu", null, "Required", "AtIntake", null, null, null, 1),
                new("GD1", "passport", "Hộ chiếu (lặp)", null, "Required", "AtIntake", null, null, null, 2),
            });
        duplicate.Should().Throw<BusinessRuleViolationException>();

        var dueBeforeStart = () => t.ReplaceDefinition(
            new List<ChecklistTemplate.StageDefinition> { new("GD5", "Lãnh sự", null, 5, 77, 97) },
            new List<ChecklistTemplate.ItemDefinition> { new("GD5", "TB_TEST", "Khám lao", null, "Required", "Later", 30, null, null, 1) });
        dueBeforeStart.Should().Throw<BusinessRuleViolationException>();
    }

    [Fact]
    public void Template_CannotPublishWithoutRequiredItem()
    {
        var t = new ChecklistTemplate("X", 1, UserId);
        t.SetHeader("X", "KOREA", null, null, null, new DateOnly(2026, 11, 1), null, UserId);
        t.ReplaceDefinition(
            new List<ChecklistTemplate.StageDefinition> { new("GD1", "Tiếp nhận", null, 1, 0, 14) },
            new List<ChecklistTemplate.ItemDefinition> { new("GD1", "BL", "GPKD (nếu có)", null, "Conditional", "AtIntake", null, null, null, 1) });

        var act = () => t.Publish(UserId);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TEMPLATE_INCOMPLETE");
    }

    [Fact]
    public void ApplyFrom_SnapshotsItems_ComputesDueDates_AndConditionalStartsNotApplicable()
    {
        var t = BuildDraft(new DateOnly(2026, 11, 1));
        t.Publish(UserId);
        var enrollment = new DateOnly(2026, 11, 10);

        var checklist = StudentChecklist.ApplyFrom(t, Guid.NewGuid(), enrollment, UserId);

        checklist.TemplateVersionNo.Should().Be(1);
        checklist.Items.Should().HaveCount(3);

        var passport = checklist.Items.Single(i => i.DocumentCode == "PASSPORT");
        passport.Status.Should().Be(ChecklistItemStatus.Pending);
        passport.StageStartDate.Should().Be(enrollment);
        passport.DueDate.Should().Be(enrollment.AddDays(14), because: "hạn theo giai đoạn GĐ1 (2 tuần sau nhập học)");

        checklist.Items.Single(i => i.DocumentCode == "LAND_CERT").Status
            .Should().Be(ChecklistItemStatus.NotApplicable, because: "hạng mục 'nếu có' chỉ tính khi được xác nhận áp dụng");

        var income = checklist.Items.Single(i => i.DocumentCode == "INCOME_CONFIRM");
        income.DueDate.Should().Be(enrollment.AddDays(90), because: "hạn bổ sung riêng của hạng mục ghi đè hạn giai đoạn");
        income.StageStartDate.Should().Be(enrollment.AddDays(77));
    }

    [Fact]
    public void ApplyFrom_RejectsDraftOrNotEffectiveTemplate()
    {
        var draft = BuildDraft(new DateOnly(2026, 11, 1));
        var notPublished = () => StudentChecklist.ApplyFrom(draft, Guid.NewGuid(), new DateOnly(2026, 11, 10), UserId);
        notPublished.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TEMPLATE_NOT_PUBLISHED");

        var published = BuildDraft(new DateOnly(2026, 11, 1), new DateOnly(2026, 12, 31));
        published.Publish(UserId);
        var outside = () => StudentChecklist.ApplyFrom(published, Guid.NewGuid(), new DateOnly(2027, 1, 5), UserId);
        outside.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TEMPLATE_NOT_EFFECTIVE");
    }

    [Fact]
    public void ChangeEnrollmentDate_ShiftsAllDeadlines()
    {
        var t = BuildDraft(new DateOnly(2026, 11, 1));
        t.Publish(UserId);
        var checklist = StudentChecklist.ApplyFrom(t, Guid.NewGuid(), new DateOnly(2026, 11, 10), UserId);

        checklist.ChangeEnrollmentDate(new DateOnly(2026, 11, 20));

        var passport = checklist.Items.Single(i => i.DocumentCode == "PASSPORT");
        passport.DueDate.Should().Be(new DateOnly(2026, 12, 4));
        checklist.Items.Single(i => i.DocumentCode == "INCOME_CONFIRM").StageStartDate.Should().Be(new DateOnly(2027, 2, 5));
    }

    [Fact]
    public void ItemProgress_EnforcesRequiredNotWaivable_SupplementNeedsNote_AndTracksReviewer()
    {
        var t = BuildDraft(new DateOnly(2026, 11, 1));
        t.Publish(UserId);
        var checklist = StudentChecklist.ApplyFrom(t, Guid.NewGuid(), new DateOnly(2026, 11, 10), UserId);
        var passport = checklist.Items.Single(i => i.DocumentCode == "PASSPORT");
        var today = new DateOnly(2026, 11, 12);

        var waive = () => passport.UpdateProgress(ChecklistItemStatus.NotApplicable, null, null, null, UserId, today);
        waive.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("REQUIRED_ITEM_NOT_WAIVABLE");

        var noNote = () => passport.UpdateProgress(ChecklistItemStatus.NeedsSupplement, null, null, " ", UserId, today);
        noNote.Should().Throw<BusinessRuleViolationException>();

        var futureIssued = () => passport.UpdateProgress(ChecklistItemStatus.Passed, today.AddDays(1), null, null, UserId, today);
        futureIssued.Should().Throw<BusinessRuleViolationException>();

        passport.UpdateProgress(ChecklistItemStatus.Passed, null, null, "Bản gốc đạt", UserId, today);
        passport.Status.Should().Be(ChecklistItemStatus.Passed);
        passport.ReceivedDate.Should().Be(today);
        passport.ReceivedByUserId.Should().Be(UserId);
        passport.CheckedByUserId.Should().Be(UserId);

        passport.UpdateProgress(ChecklistItemStatus.Pending, null, null, null, UserId, today);
        passport.ReceivedDate.Should().BeNull();
        passport.CheckedByUserId.Should().BeNull();

        var land = checklist.Items.Single(i => i.DocumentCode == "LAND_CERT");
        land.UpdateProgress(ChecklistItemStatus.Pending, null, null, null, UserId, today);
        land.Status.Should().Be(ChecklistItemStatus.Pending, because: "hạng mục 'nếu có' được kích hoạt khi học viên có giấy tờ này");
    }

    [Fact]
    public void Retire_SetsEffectiveToToday_AndOverlapDetectionHandlesOpenEnded()
    {
        var t = BuildDraft(new DateOnly(2026, 11, 1));
        t.Publish(UserId);

        t.OverlapsWith(new DateOnly(2030, 1, 1), null).Should().BeTrue(because: "hiệu lực không thời hạn");
        t.OverlapsWith(new DateOnly(2026, 1, 1), new DateOnly(2026, 10, 31)).Should().BeFalse();

        t.Retire(new DateOnly(2026, 12, 15), UserId);
        t.Status.Should().Be(ChecklistTemplateStatus.Retired);
        t.EffectiveTo.Should().Be(new DateOnly(2026, 12, 15));
    }

    [Fact]
    public void DossierMilestone_Forward_RecordsHistory_BackwardWithoutNoteAllowed_SameMilestoneRejected()
    {
        var profile = new StudentProfile(Guid.NewGuid(), Guid.NewGuid());
        var thuHoSo = Guid.NewGuid();
        var nopTruong = Guid.NewGuid();

        var h1 = profile.ChangeDossierMilestone(thuHoSo, 1, null, null, UserId);
        h1.FromItemId.Should().BeNull();
        h1.IsBackward.Should().BeFalse();
        profile.DossierMilestoneItemId.Should().Be(thuHoSo);
        profile.DossierMilestoneChangedAtUtc.Should().NotBeNull();

        var h2 = profile.ChangeDossierMilestone(nopTruong, 5, 1, null, UserId);
        h2.FromItemId.Should().Be(thuHoSo);

        // Lùi mốc không bắt buộc ghi lý do (quyết định chủ sản phẩm 05/12/2026); lịch sử vẫn đánh dấu lùi.
        var h3 = profile.ChangeDossierMilestone(thuHoSo, 1, 5, "  ", UserId);
        h3.IsBackward.Should().BeTrue();
        h3.Note.Should().BeNull();

        var h4 = profile.ChangeDossierMilestone(nopTruong, 5, 1, null, UserId);
        var h5 = profile.ChangeDossierMilestone(thuHoSo, 1, 5, "Trường yêu cầu nộp lại hồ sơ", UserId);
        h4.IsBackward.Should().BeFalse();
        h5.IsBackward.Should().BeTrue();
        h5.Note.Should().Be("Trường yêu cầu nộp lại hồ sơ");

        var same = () => profile.ChangeDossierMilestone(thuHoSo, 1, 1, null, UserId);
        same.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("MILESTONE_UNCHANGED");
    }

    [Fact]
    public void DossierPlanning_ValidatesAbsentDaysAndVisaResult()
    {
        var profile = new StudentProfile(Guid.NewGuid(), Guid.NewGuid());

        var badAbsent = () => profile.SetDossierPlanning(-1, null, null, null, null, null, UserId);
        badAbsent.Should().Throw<BusinessRuleViolationException>();

        var badVisa = () => profile.SetDossierPlanning(null, null, null, "Approved", null, null, UserId);
        badVisa.Should().Throw<BusinessRuleViolationException>();

        var dateWithoutResult = () => profile.SetDossierPlanning(null, null, null, null, new DateOnly(2026, 11, 1), null, UserId);
        dateWithoutResult.Should().Throw<BusinessRuleViolationException>();

        var intake = Guid.NewGuid();
        profile.SetDossierPlanning(7, intake, null, "Granted", new DateOnly(2026, 11, 1), new DateOnly(2027, 2, 25), UserId);
        profile.HighSchoolAbsentDays.Should().Be(7);
        profile.IntakeTermItemId.Should().Be(intake);
        profile.VisaResult.Should().Be("Granted");
        profile.DepartureDate.Should().Be(new DateOnly(2027, 2, 25));
    }

    [Fact]
    public void AttachDocument_MovesPendingToSubmitted_AndKeepsPassedStatus()
    {
        var t = BuildDraft(new DateOnly(2026, 11, 1));
        t.Publish(UserId);
        var checklist = StudentChecklist.ApplyFrom(t, Guid.NewGuid(), new DateOnly(2026, 11, 10), UserId);
        var today = new DateOnly(2026, 11, 12);

        var passport = checklist.Items.Single(i => i.DocumentCode == "PASSPORT");
        var doc = Guid.NewGuid();
        passport.AttachDocument(doc, UserId, today);
        passport.DocumentId.Should().Be(doc);
        passport.Status.Should().Be(ChecklistItemStatus.Submitted);
        passport.ReceivedDate.Should().Be(today);

        passport.UpdateProgress(ChecklistItemStatus.Passed, null, null, null, UserId, today);
        passport.AttachDocument(Guid.NewGuid(), UserId, today);
        passport.Status.Should().Be(ChecklistItemStatus.Passed, because: "thay bản scan không làm mất kết quả kiểm tra");
    }

    // ---------------------------------------------------------------------
    // APPLICATION SERVICE (EF InMemory)
    // ---------------------------------------------------------------------

    private static ShdOneErpDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static (StudentChecklistWriteService Service, Mock<IPermissionResolver> Perm) BuildService(ShdOneErpDbContext db, bool allow = true)
    {
        var user = new Mock<ICurrentUser>();
        user.SetupGet(u => u.UserId).Returns(UserId);
        user.SetupGet(u => u.IsAuthenticated).Returns(true);

        var perm = new Mock<IPermissionResolver>();
        perm.Setup(p => p.HasAnyScopePermissionAsync(UserId, It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(allow);
        perm.Setup(p => p.HasGlobalPermissionAsync(UserId, It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(allow);
        perm.Setup(p => p.HasPermissionAsync(UserId, It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(allow);

        return (new StudentChecklistWriteService(db, user.Object, perm.Object), perm);
    }

    private static SaveChecklistTemplateRequest NewRequest(string code, DateTime from, DateTime? to = null) => new()
    {
        Code = code,
        Name = $"Checklist {code}",
        MarketCode = "KOREA",
        EffectiveFrom = from,
        EffectiveTo = to,
        Stages = new() { new() { Code = "GD1", Name = "Tiếp nhận", DisplayOrder = 1, StartOffsetDays = 0, DueOffsetDays = 14 } },
        Items = new() { new() { StageCode = "GD1", DocumentCode = "PASSPORT", DocumentName = "Hộ chiếu", RequirementLevel = "Required", SubmissionTiming = "AtIntake", DisplayOrder = 1 } }
    };

    private static async Task PublishAsync(ShdOneErpDbContext db, StudentChecklistWriteService svc, Guid id)
    {
        var entity = await db.ChecklistTemplates.SingleAsync(t => t.Id == id);
        entity.RowVersion = new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 };
        var result = await svc.PublishTemplateAsync(id, new ChecklistTemplateActionRequest { RowVersion = Convert.ToBase64String(entity.RowVersion) });
        result.Success.Should().BeTrue(result.Message);
    }

    [Fact]
    public async Task Publish_RejectsOverlap_WithOtherCode_ButAutoClosesPreviousVersionOfSameCode()
    {
        await using var db = CreateDb();
        var (svc, _) = BuildService(db);

        var a = await svc.CreateTemplateAsync(NewRequest("KR-A", new DateTime(2026, 1, 1)));
        a.Success.Should().BeTrue(a.Message);
        await PublishAsync(db, svc, a.Data);

        var b = await svc.CreateTemplateAsync(NewRequest("KR-B", new DateTime(2026, 6, 1)));
        var bEntity = await db.ChecklistTemplates.SingleAsync(t => t.Id == b.Data);
        bEntity.RowVersion = new byte[] { 9, 9, 9, 9, 9, 9, 9, 9 };
        var overlap = await svc.PublishTemplateAsync(b.Data, new ChecklistTemplateActionRequest { RowVersion = Convert.ToBase64String(bEntity.RowVersion) });
        overlap.Success.Should().BeFalse();
        overlap.ErrorCode.Should().Be("TEMPLATE_PERIOD_OVERLAP");

        // Phiên bản 2 cùng mã KR-A: v1 tự kết thúc hiệu lực trước ngày bắt đầu v2.
        var v2 = await svc.CreateNewVersionAsync(a.Data);
        v2.Success.Should().BeTrue(v2.Message);
        await PublishAsync(db, svc, v2.Data);

        var v1 = await db.ChecklistTemplates.SingleAsync(t => t.Id == a.Data);
        var v2Entity = await db.ChecklistTemplates.SingleAsync(t => t.Id == v2.Data);
        v2Entity.VersionNo.Should().Be(2);
        v1.EffectiveTo.Should().Be(v2Entity.EffectiveFrom.AddDays(-1));
    }

    [Fact]
    public async Task Copy_PublishedTemplate_CreatesDraftV1_WithNewCode_AndFullDefinition()
    {
        await using var db = CreateDb();
        var (svc, _) = BuildService(db);

        var a = await svc.CreateTemplateAsync(NewRequest("KR-A", new DateTime(2026, 1, 1)));
        await PublishAsync(db, svc, a.Data);

        var copy = await svc.CopyTemplateAsync(a.Data, new CopyChecklistTemplateRequest { Code = " jp-a " });
        copy.Success.Should().BeTrue(copy.Message);

        var entity = await db.ChecklistTemplates.Include(t => t.Stages).Include(t => t.Items).SingleAsync(t => t.Id == copy.Data);
        entity.Code.Should().Be("JP-A");
        entity.VersionNo.Should().Be(1);
        entity.Status.Should().Be(ChecklistTemplateStatus.Draft);
        entity.Name.Should().Be("Checklist KR-A (bản sao)");
        entity.MarketCode.Should().Be("KOREA");
        entity.Stages.Should().ContainSingle(s => s.Code == "GD1");
        entity.Items.Should().ContainSingle(i => i.DocumentCode == "PASSPORT");

        // Bộ gốc giữ nguyên trạng thái.
        (await db.ChecklistTemplates.SingleAsync(t => t.Id == a.Data)).Status.Should().Be(ChecklistTemplateStatus.Published);
    }

    [Fact]
    public async Task Copy_RejectsExistingOrEmptyCode()
    {
        await using var db = CreateDb();
        var (svc, _) = BuildService(db);

        var a = await svc.CreateTemplateAsync(NewRequest("KR-A", new DateTime(2026, 1, 1)));
        await svc.CreateTemplateAsync(NewRequest("KR-B", new DateTime(2026, 1, 1)));

        var dup = await svc.CopyTemplateAsync(a.Data, new CopyChecklistTemplateRequest { Code = "kr-b", Name = "X" });
        dup.Success.Should().BeFalse();
        dup.ErrorCode.Should().Be("DUPLICATE_CODE");

        var empty = await svc.CopyTemplateAsync(a.Data, new CopyChecklistTemplateRequest { Code = "  " });
        empty.Success.Should().BeFalse();
        empty.ErrorCode.Should().Be("VALIDATION_ERROR");

        var named = await svc.CopyTemplateAsync(a.Data, new CopyChecklistTemplateRequest { Code = "KR-C", Name = "  Checklist Nhật  " });
        named.Success.Should().BeTrue(named.Message);
        (await db.ChecklistTemplates.SingleAsync(t => t.Id == named.Data)).Name.Should().Be("Checklist Nhật");
    }

    [Fact]
    public async Task Apply_PicksEffectiveTemplate_ByEnrollmentDate_AndBlocksSecondApply()
    {
        await using var db = CreateDb();
        var (svc, _) = BuildService(db);

        var t = await svc.CreateTemplateAsync(NewRequest("KR-A", new DateTime(2026, 1, 1), new DateTime(2026, 12, 31)));
        await PublishAsync(db, svc, t.Data);

        var partyId = Guid.NewGuid();
        db.StudentProfiles.Add(new StudentProfile(partyId, Guid.NewGuid()));
        await db.SaveChangesAsync();

        var outside = await svc.ApplyToStudentAsync(partyId, new ApplyStudentChecklistRequest { EnrollmentDate = new DateTime(2027, 2, 1) });
        outside.Success.Should().BeFalse();
        outside.ErrorCode.Should().Be("NO_APPLICABLE_TEMPLATE");

        var ok = await svc.ApplyToStudentAsync(partyId, new ApplyStudentChecklistRequest { EnrollmentDate = new DateTime(2026, 11, 10) });
        ok.Success.Should().BeTrue(ok.Message);

        var profile = await db.StudentProfiles.SingleAsync(p => p.PartyId == partyId);
        profile.EnrollmentDate.Should().Be(new DateOnly(2026, 11, 10));
        var checklist = await db.StudentChecklists.Include(c => c.Items).SingleAsync(c => c.PartyId == partyId);
        checklist.Items.Single().DueDate.Should().Be(new DateOnly(2026, 11, 24));

        var again = await svc.ApplyToStudentAsync(partyId, new ApplyStudentChecklistRequest());
        again.ErrorCode.Should().Be("CHECKLIST_ALREADY_APPLIED");
    }

    [Fact]
    public async Task Apply_IsForbidden_WithoutStudentScopePermission()
    {
        await using var db = CreateDb();
        var (svc, _) = BuildService(db, allow: false);

        var partyId = Guid.NewGuid();
        db.StudentProfiles.Add(new StudentProfile(partyId, Guid.NewGuid()));
        await db.SaveChangesAsync();

        var result = await svc.ApplyToStudentAsync(partyId, new ApplyStudentChecklistRequest());
        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("FORBIDDEN");

        var create = await svc.CreateTemplateAsync(NewRequest("KR-X", new DateTime(2026, 1, 1)));
        create.ErrorCode.Should().Be("FORBIDDEN");
    }

    /// <summary>
    /// Regression (QA 22/11/2026 — BUG-CK-01): "Lưu bản nháp" bộ checklist (kể cả bản vừa sao chép)
    /// luôn báo 409 "Dữ liệu đã được người khác cập nhật".
    /// Lỗi gốc: ReplaceDefinition thay toàn bộ giai đoạn/hạng mục bằng entity mới có Id do domain sinh sẵn;
    /// thiếu ValueGeneratedNever nên EF coi chúng là bản ghi CÓ SẴN (Modified) -> UPDATE 0 dòng
    /// -> DbUpdateConcurrencyException -> CONCURRENCY_CONFLICT.
    /// </summary>
    [Fact]
    public async Task UpdateDraft_ReplacingStagesAndItems_IsSaved_NotConcurrencyConflict()
    {
        var dbName = Guid.NewGuid().ToString();
        DbContextOptions<ShdOneErpDbContext> Options() =>
            new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(dbName).Options;

        Guid id;
        await using (var db1 = new ShdOneErpDbContext(Options()))
        {
            var (svc1, _) = BuildService(db1);
            var created = await svc1.CreateTemplateAsync(NewRequest("KR-HS-00", new DateTime(2026, 11, 22)));
            created.Success.Should().BeTrue(created.Message);
            id = created.Data;
        }

        // Request mới (DbContext mới) — đúng như người dùng mở bản nháp rồi bấm "Lưu bản nháp".
        await using var db2 = new ShdOneErpDbContext(Options());
        var (svc2, _) = BuildService(db2);
        var entity = await db2.ChecklistTemplates.SingleAsync(t => t.Id == id);
        entity.RowVersion = new byte[] { 1, 1, 1, 1, 1, 1, 1, 1 };

        var request = NewRequest("KR-HS-00", new DateTime(2026, 1, 1), new DateTime(2026, 10, 31));
        request.RowVersion = Convert.ToBase64String(entity.RowVersion);
        request.Stages.Add(new() { Code = "GD2", Name = "Hồ sơ trường", DisplayOrder = 2, StartOffsetDays = 15, DueOffsetDays = 45 });
        request.Items.Add(new() { StageCode = "GD2", DocumentCode = "TRANSCRIPT", DocumentName = "Bảng điểm", RequirementLevel = "Required", SubmissionTiming = "Later", DueOffsetDays = 30, DisplayOrder = 1 });

        var result = await svc2.UpdateTemplateAsync(id, request);

        result.Success.Should().BeTrue(result.Message);
        await using var db3 = new ShdOneErpDbContext(Options());
        var saved = await db3.ChecklistTemplates.Include(t => t.Stages).Include(t => t.Items).SingleAsync(t => t.Id == id);
        saved.EffectiveFrom.Should().Be(new DateOnly(2026, 1, 1));
        saved.EffectiveTo.Should().Be(new DateOnly(2026, 10, 31));
        saved.Stages.Select(s => s.Code).Should().BeEquivalentTo(new[] { "GD1", "GD2" });
        saved.Items.Select(i => i.DocumentCode).Should().BeEquivalentTo(new[] { "PASSPORT", "TRANSCRIPT" });
    }
}
