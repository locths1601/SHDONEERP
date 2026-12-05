using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Offboarding;
using ShdOneErp.Application.Modules.Hrm.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>E5.3 — Phỏng vấn nghỉ việc: phát phiếu theo mẫu, chụp câu hỏi, nhân viên tự điền, HR xử lý, đóng hồ sơ.</summary>
public partial class HrmOffboardingE5Tests
{
    private sealed class ExitSeed
    {
        public Guid ScaleCatalog, ReasonCatalog;
    }

    /// <summary>Tính năng + chỉ tiêu + danh mục + mẫu STD (lưu qua ExitInterviewSetupService → xuất bản biểu mẫu động v1).</summary>
    private async Task<ExitSeed> SeedExitAsync(World w)
    {
        var c = w.Context;
        // Nhóm HR được xem kết quả phỏng vấn → nhận email khi nhân viên gửi phiếu
        var view = new ShdOneErp.Domain.Entities.Identity.Permission(ExitInterviewService.ViewPermission, "Xem phỏng vấn nghỉ việc", "HRM");
        c.Permissions.Add(view);
        c.UserGroupPermissions.Add(new ShdOneErp.Domain.Entities.Identity.UserGroupPermission(c.UserGroups.Single(g => g.Code == "HR").Id, view.Id));
        c.SystemFeatures.Add(new SystemFeature(Guid.NewGuid(), ExitInterviewSetupService.FeatureCode, "Phỏng vấn nghỉ việc"));
        c.ExitInterviewMetrics.AddRange(
            new ExitInterviewMetric("REASON_PRIMARY", "Lý do chính", ExitInterviewMetricKinds.Choice, 10),
            new ExitInterviewMetric("SAT_JOB", "Hài lòng công việc", ExitInterviewMetricKinds.Scale5, 20),
            new ExitInterviewMetric("WOULD_RETURN", "Quay lại", ExitInterviewMetricKinds.YesNo, 30),
            new ExitInterviewMetric("SUGGESTION", "Góp ý", ExitInterviewMetricKinds.Text, 40));
        var scale = new MasterDataCatalog("HRM_EXIT_SCALE5", "Thang 1–5", ownerModule: "HRM");
        var reasons = new MasterDataCatalog("HRM_EXIT_PRIMARY_REASON", "Lý do chính", ownerModule: "HRM");
        c.MasterDataCatalogs.AddRange(scale, reasons);
        for (var i = 1; i <= 5; i++) c.MasterDataItems.Add(new MasterDataItem(scale.Id, i.ToString(), $"{i} điểm", i.ToString(), i));
        c.MasterDataItems.AddRange(new MasterDataItem(reasons.Id, "PAY", "Thu nhập", null, 1), new MasterDataItem(reasons.Id, "GROWTH", "Phát triển", null, 2));
        await c.SaveChangesAsync();
        c.ChangeTracker.Clear();

        _currentUserId = w.HrUser.Id;
        var saved = await ExitSetup(c).SaveTemplateAsync(null, new SaveExitInterviewTemplateRequest
        {
            Code = "STD", Name = "Mẫu chuẩn", Priority = 1000,
            Questions =
            {
                new() { FieldCode = "reason_primary", Label = "Lý do chính?", ControlType = "RADIO", Required = true, CatalogId = reasons.Id, MetricCode = "REASON_PRIMARY" },
                new() { FieldCode = "sat_job", Label = "Hài lòng công việc", ControlType = "RADIO", Required = true, CatalogId = scale.Id, MetricCode = "SAT_JOB" },
                new() { FieldCode = "would_return", Label = "Quay lại?", ControlType = "BOOLEAN", Required = true, MetricCode = "WOULD_RETURN" },
                new() { FieldCode = "suggestions", Label = "Góp ý", ControlType = "TEXTAREA", MetricCode = "SUGGESTION" },
            },
        });
        saved.Success.Should().BeTrue(saved.Message);
        saved.Data!.PublishedVersionNo.Should().Be(1);
        c.ChangeTracker.Clear();
        return new ExitSeed { ScaleCatalog = scale.Id, ReasonCatalog = reasons.Id };
    }

    private async Task<OffboardingCaseDto> RecordDirectAsync(World w, int daysAhead = 10)
    {
        _currentUserId = w.HrUser.Id;
        var r = await Offboarding(w.Context).CreateDirectAsync(new CreateOffboardingDirectRequest
        {
            EmployeeId = w.EmployeeId, LastDay = Today.AddDays(daysAhead), TerminationReasonId = w.Voluntary.Id, AccountLockMode = AccountLockModes.AtLastDay,
        });
        r.Success.Should().BeTrue(r.Message);
        w.Context.ChangeTracker.Clear();
        return r.Data!;
    }

    private static Dictionary<string, JsonElement> Answers(object o) =>
        JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(JsonSerializer.Serialize(o))!;

    [Fact]
    public async Task Record_IssuesInterview_WithQuestionSnapshot_EmployeeSubmits_MetricsNormalized()
    {
        var w = await CreateWorldAsync();
        await SeedExitAsync(w);
        var created = await RecordDirectAsync(w);
        created.ExitInterviewStatus.Should().Be(ExitInterviewStatuses.Pending);
        w.Context.EmailMessages.Should().Contain(m => m.ToAddress == "an@shd.vn" && m.Category == "EXIT_INTERVIEW_INVITE");

        // Nhân viên thấy phiếu, câu hỏi chụp từ phiên bản 1 kèm lựa chọn
        _currentUserId = w.EmployeeUser.Id;
        var mine = (await ExitInterviews(w.Context).GetMineAsync()).Data!.Should().ContainSingle().Subject;
        mine.CanRespond.Should().BeTrue();
        mine.DueDate.Should().Be(Today.AddDays(10));
        mine.Questions.Select(q => q.FieldCode).Should().Equal("reason_primary", "sat_job", "would_return", "suggestions");
        mine.Questions[1].Options.Should().HaveCount(5);
        mine.Questions[1].MetricKind.Should().Be(ExitInterviewMetricKinds.Scale5);

        // Thiếu câu bắt buộc / lựa chọn sai → báo lỗi, không lưu
        var bad = await ExitInterviews(w.Context).SubmitAsync(mine.Id, new SubmitExitInterviewRequest { Answers = Answers(new { reason_primary = "XXX", sat_job = "4" }) });
        bad.ErrorCode.Should().Be("ANSWERS_INVALID");
        bad.Message.Should().Contain("lựa chọn không hợp lệ").And.Contain("Quay lại?");

        var ok = await ExitInterviews(w.Context).SubmitAsync(mine.Id, new SubmitExitInterviewRequest
        {
            Answers = Answers(new { reason_primary = "pay", sat_job = "4", would_return = true, suggestions = "  Tăng đào tạo  ", unknown_field = "bỏ qua" }),
        });
        ok.Success.Should().BeTrue(ok.Message);
        ok.Data!.Status.Should().Be(ExitInterviewStatuses.Submitted);
        ok.Data.Answers["reason_primary"].GetString().Should().Be("PAY", "chuẩn hóa về mã lựa chọn");
        ok.Data.Answers.Should().NotContainKey("unknown_field");
        w.Context.ChangeTracker.Clear();
        var values = w.Context.ExitInterviewMetricValues.AsNoTracking().ToList();
        values.Single(v => v.MetricCode == "SAT_JOB").NumericValue.Should().Be(4);
        values.Single(v => v.MetricCode == "WOULD_RETURN").NumericValue.Should().Be(1);
        values.Single(v => v.MetricCode == "REASON_PRIMARY").OptionLabel.Should().Be("Thu nhập");
        values.Single(v => v.MetricCode == "SUGGESTION").TextValue.Should().Be("Tăng đào tạo");
        w.Context.EmailMessages.Should().Contain(m => m.ToAddress == "hr@shd.vn" && m.Category == "EXIT_INTERVIEW_SUBMITTED");

        // Gửi lại (còn hạn, chưa khóa) → thay giá trị chỉ tiêu, không nhân đôi
        (await ExitInterviews(w.Context).SubmitAsync(mine.Id, new SubmitExitInterviewRequest
        {
            Answers = Answers(new { reason_primary = "GROWTH", sat_job = "2", would_return = false }),
        })).Success.Should().BeTrue();
        w.Context.ChangeTracker.Clear();
        w.Context.ExitInterviewMetricValues.AsNoTracking().Count().Should().Be(3);
        w.Context.ExitInterviewMetricValues.AsNoTracking().Single(v => v.MetricCode == "SAT_JOB").NumericValue.Should().Be(2);
    }

    [Fact]
    public async Task Hr_CompleteLocksAnswers_HidesFromEmployee_AndClosesCaseAfterLastDay()
    {
        var w = await CreateWorldAsync();
        await SeedExitAsync(w);
        await RecordDirectAsync(w);
        _currentUserId = w.EmployeeUser.Id;
        var id = (await ExitInterviews(w.Context).GetMineAsync()).Data!.Single().Id;
        (await ExitInterviews(w.Context).SubmitAsync(id, new SubmitExitInterviewRequest
        {
            Answers = Answers(new { reason_primary = "PAY", sat_job = "5", would_return = true }),
        })).Success.Should().BeTrue();

        // Nhân viên / quản lý không có quyền xem phía HR
        _currentUserId = w.ManagerUser.Id;
        (await ExitInterviews(w.Context).GetAsync(id)).ErrorCode.Should().Be("FORBIDDEN");
        (await ExitInterviews(w.Context).CompleteAsync(id, new ExitInterviewNoteRequest())).ErrorCode.Should().Be("FORBIDDEN");

        _currentUserId = w.HrUser.Id;
        var detail = (await ExitInterviews(w.Context).GetAsync(id)).Data!;
        detail.CanComplete.Should().BeTrue();
        detail.Answers["sat_job"].GetString().Should().Be("5");
        var done = await ExitInterviews(w.Context).CompleteAsync(id, new ExitInterviewNoteRequest { Note = "Rủi ro mất người do lương", RowVersionBase64 = detail.RowVersionBase64 });
        done.Success.Should().BeTrue(done.Message);
        done.Data!.Status.Should().Be(ExitInterviewStatuses.Completed);
        done.Data.HrNote.Should().Be("Rủi ro mất người do lương");

        _currentUserId = w.EmployeeUser.Id;
        var mine = (await ExitInterviews(w.Context).GetMyAsync(id)).Data!;
        mine.Answers.Should().BeEmpty("sau khi HR hoàn tất nhân viên không xem lại câu trả lời");
        mine.CanRespond.Should().BeFalse();
        (await ExitInterviews(w.Context).SubmitAsync(id, new SubmitExitInterviewRequest { Answers = Answers(new { reason_primary = "PAY", sat_job = "1", would_return = true }) }))
            .ErrorCode.Should().Be("EXIT_INTERVIEW_LOCKED");

        // Phiếu xong trước ngày nghỉ → hồ sơ vẫn "Đã ghi nhận"; qua ngày làm việc cuối job đóng luôn
        w.Context.ChangeTracker.Clear();
        w.Context.OffboardingCases.AsNoTracking().Single().Status.Should().Be(OffboardingStatuses.Recorded);
        await new HrmScheduledStatusService(w.Context).ApplyDueAsync(Today.AddDays(11));
        w.Context.ChangeTracker.Clear();
        w.Context.OffboardingCases.AsNoTracking().Single().Status.Should().Be(OffboardingStatuses.Closed);
    }

    [Fact]
    public async Task Hr_RemindExtendWaive_AndLeftCaseClosesOnWaive()
    {
        var w = await CreateWorldAsync();
        await SeedExitAsync(w);
        await RecordDirectAsync(w, daysAhead: 1);
        await new HrmScheduledStatusService(w.Context).ApplyDueAsync(Today.AddDays(2));
        w.Context.ChangeTracker.Clear();
        w.Context.OffboardingCases.AsNoTracking().Single().Status.Should().Be(OffboardingStatuses.Left, "còn phiếu phỏng vấn chưa xong");

        _currentUserId = w.HrUser.Id;
        var id = w.Context.ExitInterviews.AsNoTracking().Single().Id;
        var reminded = await ExitInterviews(w.Context).RemindAsync(id);
        reminded.Success.Should().BeTrue(reminded.Message);
        reminded.Data!.ReminderCount.Should().Be(1);
        w.Context.EmailMessages.Should().Contain(m => m.Category == "EXIT_INTERVIEW_REMINDER");

        (await ExitInterviews(w.Context).ExtendAsync(id, new ExtendExitInterviewRequest { DueDate = Today.AddDays(-1) })).ErrorCode.Should().Be("DUE_DATE_PAST");
        var extended = await ExitInterviews(w.Context).ExtendAsync(id, new ExtendExitInterviewRequest { DueDate = Today.AddDays(5) });
        extended.Data!.DueDate.Should().Be(Today.AddDays(5));

        (await ExitInterviews(w.Context).WaiveAsync(id, new ExitInterviewReasonRequest { Reason = " " })).ErrorCode.Should().Be("WAIVE_REASON_REQUIRED");
        var waived = await ExitInterviews(w.Context).WaiveAsync(id, new ExitInterviewReasonRequest { Reason = "Nhân viên đã nghỉ, không liên lạc được" });
        waived.Success.Should().BeTrue(waived.Message);
        waived.Data!.Status.Should().Be(ExitInterviewStatuses.Waived);
        w.Context.ChangeTracker.Clear();
        w.Context.OffboardingCases.AsNoTracking().Single().Status.Should().Be(OffboardingStatuses.Closed, "đã qua ngày nghỉ + phiếu xong → đóng ngay");
        (await ExitInterviews(w.Context).RemindAsync(id)).ErrorCode.Should().Be("EXIT_INTERVIEW_FINAL");
    }

    [Fact]
    public async Task TemplateChange_PublishesNewVersion_OldInterviewKeepsSnapshot_SpecificTemplatePreferred()
    {
        var w = await CreateWorldAsync();
        var seed = await SeedExitAsync(w);
        await RecordDirectAsync(w);
        var first = w.Context.ExitInterviews.AsNoTracking().Single();
        first.FormVersionNo.Should().Be(1);

        // Sửa nội dung câu hỏi của mẫu STD → xuất bản phiên bản 2; phiếu đã phát giữ nguyên câu hỏi cũ
        _currentUserId = w.HrUser.Id;
        var std = (await ExitSetup(w.Context).GetTemplatesAsync()).Data!.Single();
        var questions = std.Questions;
        questions[0].Label = "Điều gì khiến bạn quyết định rời đi?";
        var saved = await ExitSetup(w.Context).SaveTemplateAsync(std.Id, new SaveExitInterviewTemplateRequest
        {
            Name = std.Name, Priority = std.Priority, Questions = questions, RowVersionBase64 = std.RowVersionBase64,
        });
        saved.Success.Should().BeTrue(saved.Message);
        saved.Data!.PublishedVersionNo.Should().Be(2);
        w.Context.ChangeTracker.Clear();
        ExitInterviewService.ReadQuestions(w.Context.ExitInterviews.AsNoTracking().Single().QuestionsJson)[0].Label.Should().Be("Lý do chính?");

        // Lưu lại không đổi câu hỏi → không ra phiên bản mới
        var again = (await ExitSetup(w.Context).GetTemplatesAsync()).Data!.Single();
        (await ExitSetup(w.Context).SaveTemplateAsync(again.Id, new SaveExitInterviewTemplateRequest
        {
            Name = "Mẫu chuẩn (đổi tên)", Priority = again.Priority, Questions = again.Questions,
        })).Data!.PublishedVersionNo.Should().Be(2);

        // Chỉ tiêu Có/Không gắn với câu chọn một → báo lỗi kiểu
        (await ExitSetup(w.Context).SaveTemplateAsync(null, new SaveExitInterviewTemplateRequest
        {
            Code = "BAD", Name = "Sai", Questions = { new() { Label = "Quay lại?", ControlType = "RADIO", CatalogId = seed.ScaleCatalog, MetricCode = "WOULD_RETURN" } },
        })).ErrorCode.Should().Be("METRIC_TYPE_MISMATCH");

        // Mẫu riêng cho nhóm lý do "Tự nguyện" được chọn trước mẫu chung
        var vol = w.Context.TerminationReasonGroups.AsNoTracking().Single(g => g.Code == "VOL");
        var special = await ExitSetup(w.Context).SaveTemplateAsync(null, new SaveExitInterviewTemplateRequest
        {
            Code = "VOL", Name = "Nghỉ tự nguyện", ReasonGroupId = vol.Id, Priority = 500,
            Questions = { new() { Label = "Bạn sẽ làm gì tiếp theo?", ControlType = "TEXTAREA", Required = true } },
        });
        special.Success.Should().BeTrue(special.Message);
        special.Data!.FormCode.Should().Be("HRM_EXIT_INTERVIEW_VOL");
        special.Data.Questions.Single().FieldCode.Should().Be("q_01", "mã câu hỏi tự sinh");

        // Hủy nghỉ việc → phiếu cũ hủy; ghi nhận lại → phát phiếu theo mẫu riêng
        var caseId = w.Context.OffboardingCases.AsNoTracking().Single().Id;
        var rv = w.Context.OffboardingCases.AsNoTracking().Single().RowVersion;
        (await Offboarding(w.Context).CancelRecordedAsync(caseId, new CancelOffboardingRequest { Reason = "Ở lại" })).Success.Should().BeTrue();
        w.Context.ChangeTracker.Clear();
        w.Context.ExitInterviews.AsNoTracking().Single().Status.Should().Be(ExitInterviewStatuses.Cancelled);
        await RecordDirectAsync(w);
        w.Context.ExitInterviews.AsNoTracking().Single(x => x.Status == ExitInterviewStatuses.Pending).TemplateName.Should().Be("Nghỉ tự nguyện");
    }

    [Fact]
    public async Task Employee_Decline_ClosesNothingBeforeLastDay_AndDueReminderSentOnce()
    {
        var w = await CreateWorldAsync();
        await SeedExitAsync(w);
        await RecordDirectAsync(w, daysAhead: 2);
        _currentUserId = w.HrUser.Id;
        var svc = ExitInterviews(w.Context);
        (await svc.SendDueRemindersAsync(Today)).Should().Be(1);
        (await svc.SendDueRemindersAsync(Today)).Should().Be(0, "chỉ nhắc tự động một lần");

        _currentUserId = w.EmployeeUser.Id;
        var id = (await ExitInterviews(w.Context).GetMineAsync()).Data!.Single().Id;
        var declined = await ExitInterviews(w.Context).DeclineAsync(id, new ExitInterviewReasonRequest { Reason = "Không muốn trả lời" });
        declined.Success.Should().BeTrue(declined.Message);
        declined.Data!.Status.Should().Be(ExitInterviewStatuses.Declined);
        w.Context.ChangeTracker.Clear();
        w.Context.OffboardingCases.AsNoTracking().Single().Status.Should().Be(OffboardingStatuses.Recorded);

        // Người khác không mở được phiếu của nhân viên
        _currentUserId = w.ManagerUser.Id;
        (await ExitInterviews(w.Context).GetMyAsync(id)).ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public async Task NoTemplate_IssuesEmptyInterview_HrCanWaive()
    {
        var w = await CreateWorldAsync();
        await RecordDirectAsync(w);
        var interview = w.Context.ExitInterviews.AsNoTracking().Single();
        interview.TemplateId.Should().BeNull();
        interview.QuestionsJson.Should().Be("[]");
        _currentUserId = w.EmployeeUser.Id;
        (await ExitInterviews(w.Context).SubmitAsync(interview.Id, new SubmitExitInterviewRequest())).ErrorCode.Should().Be("NO_QUESTIONS");
        _currentUserId = w.HrUser.Id;
        (await ExitInterviews(w.Context).WaiveAsync(interview.Id, new ExitInterviewReasonRequest { Reason = "Chưa có mẫu" })).Success.Should().BeTrue();
    }

    [Fact]
    public async Task Import_WorksWithImportPermissionOnly_Rule40()
    {
        var w = await CreateWorldAsync();
        var importer = Guid.NewGuid();
        w.Context.Users.Add(new ShdOneErp.Domain.Entities.Identity.User("imp", "imp@shd.vn", "x", "Người nhập"));
        await w.Context.SaveChangesAsync();
        importer = w.Context.Users.Single(u => u.Username == "imp").Id;

        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(importer);
        var permissions = new Mock<IPermissionResolver>();
        bool Has(string code) => code == OffboardingService.ImportPermission;
        permissions.Setup(p => p.HasPermissionAsync(importer, It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, Guid? _, Guid? _, Guid? _, CancellationToken _) => Has(code));
        permissions.Setup(p => p.HasAnyScopePermissionAsync(importer, It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, string code, CancellationToken _) => Has(code));
        var read = new EfOffboardingReadService(w.Context);
        var offboarding = new OffboardingService(w.Context, user.Object, permissions.Object, new ApprovalChainService(w.Context, user.Object, permissions.Object, read),
            HrmTestServices.CreateEmployeeWriteService(w.Context), new ShdOneErp.Application.Common.Email.EmailQueue(w.Context), read);
        var import = new OffboardingImportService(w.Context, user.Object, permissions.Object, offboarding);

        var result = await import.CommitAsync(new OffboardingImportCommitRequest
        {
            Rows = { new OffboardingImportCommitRow { RowNumber = 2, EmployeeId = w.ManagerId, LastDay = Today.AddDays(20), TerminationReasonId = w.ContractEnd.Id, AccountLockMode = AccountLockModes.AtLastDay } },
        });
        result.Success.Should().BeTrue(result.Message);
        result.Data!.Created.Should().Be(1, string.Join("; ", result.Data.Rows.Select(r => r.Message)));
        w.Context.OffboardingCases.AsNoTracking().Single().Channel.Should().Be(OffboardingChannels.Import);

        // Chỉ có .import thì không tạo trực tiếp được (cần .manage)
        (await offboarding.CreateDirectAsync(new CreateOffboardingDirectRequest { EmployeeId = w.EmployeeId, LastDay = Today.AddDays(20), TerminationReasonId = w.ContractEnd.Id }))
            .ErrorCode.Should().Be("FORBIDDEN");
    }
}
