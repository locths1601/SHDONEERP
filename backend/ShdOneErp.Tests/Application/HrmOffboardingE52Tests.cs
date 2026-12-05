using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.Hrm.Offboarding;
using ShdOneErp.Application.Modules.Hrm.Services;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>E5.2 — Hủy nghỉ việc (hoàn tác theo ảnh chụp), đổi người duyệt, nhập Excel.</summary>
public partial class HrmOffboardingE5Tests
{
    private CreateOffboardingDirectRequest Direct(World w, int daysAhead = 20, string lockMode = AccountLockModes.Immediate) => new()
    {
        EmployeeId = w.EmployeeId, LastDay = Today.AddDays(daysAhead), TerminationReasonId = w.ContractEnd.Id, AccountLockMode = lockMode,
    };

    // ================================================================== Hủy nghỉ việc

    [Fact]
    public async Task CancelRecorded_RestoresEmploymentAssignmentsAndAccount_AllowsNewCase()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.HrUser.Id;
        var created = await Offboarding(w.Context).CreateDirectAsync(Direct(w));
        created.Success.Should().BeTrue(created.Message);
        created.Data!.CanCancel.Should().BeTrue();
        w.Context.ChangeTracker.Clear();
        w.Context.WorkAssignments.AsNoTracking().Where(a => a.EmployeeId == w.EmployeeId).Should().OnlyContain(a => a.EffectiveTo == Today.AddDays(20));

        (await Offboarding(w.Context).CancelRecordedAsync(created.Data.Id, new CancelOffboardingRequest())).ErrorCode.Should().Be("CANCEL_REASON_REQUIRED");
        _currentUserId = w.ManagerUser.Id;
        (await Offboarding(w.Context).CancelRecordedAsync(created.Data.Id, new CancelOffboardingRequest { Reason = "x" })).ErrorCode.Should().Be("FORBIDDEN");

        _currentUserId = w.HrUser.Id;
        var cancelled = await Offboarding(w.Context).CancelRecordedAsync(created.Data.Id, new CancelOffboardingRequest { Reason = "Nhân viên ở lại" });
        cancelled.Success.Should().BeTrue(cancelled.Message);
        cancelled.Data!.Status.Should().Be(OffboardingStatuses.Cancelled);
        cancelled.Message.Should().Contain("mở lại");

        w.Context.ChangeTracker.Clear();
        var employment = w.Context.Employments.AsNoTracking().Single(m => m.EmployeeId == w.EmployeeId);
        employment.EndDate.Should().BeNull();
        employment.TerminationReasonId.Should().BeNull();
        employment.OffboardingCaseId.Should().BeNull();
        employment.Status.Should().Be(EmploymentStatuses.Active);
        employment.IsPrimary.Should().BeTrue();
        w.Context.WorkAssignments.AsNoTracking().Where(a => a.EmployeeId == w.EmployeeId).Should().OnlyContain(a => a.EffectiveTo == null);
        w.Context.Users.AsNoTracking().Single(u => u.Id == w.EmployeeUser.Id).IsActive.Should().BeTrue("đã khóa ngay → hủy thì mở lại");
        w.Context.EmploymentEvents.AsNoTracking().Should().Contain(e => e.EventCode == "EMPLOYMENT_TERMINATION_CANCELLED");
        w.Context.EmailMessages.Should().Contain(m => m.Category == "OFFBOARDING_CANCELLED" && m.ToAddress == "an@shd.vn");

        // Hồ sơ đã hủy không chặn ghi nhận lần sau; chạy job qua ngày cũ không chấm dứt nữa
        await new HrmScheduledStatusService(w.Context).ApplyDueAsync(Today.AddDays(21));
        w.Context.ChangeTracker.Clear();
        w.Context.Employments.AsNoTracking().Single(m => m.EmployeeId == w.EmployeeId).Status.Should().Be(EmploymentStatuses.Active);
        var again = await Offboarding(w.Context).CreateDirectAsync(Direct(w, 40, AccountLockModes.AtLastDay));
        again.Success.Should().BeTrue(again.Message);
        again.Data!.CaseNumber.Should().EndWith("NV-0002");
    }

    [Fact]
    public async Task CancelRecorded_NotAllowedOnceLastDayPassed()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.HrUser.Id;
        var request = Direct(w);
        request.SubmittedDate = Today.AddDays(-10);
        request.LastDay = Today.AddDays(-1);
        var created = await Offboarding(w.Context).CreateDirectAsync(request);
        created.Success.Should().BeTrue(created.Message);
        created.Data!.Status.Should().Be(OffboardingStatuses.Left);
        created.Data.CanCancel.Should().BeFalse();
        (await Offboarding(w.Context).CancelRecordedAsync(created.Data.Id, new CancelOffboardingRequest { Reason = "Nhầm" }))
            .ErrorCode.Should().Be("CANCEL_NOT_ALLOWED");
    }

    // ================================================================== Đổi người duyệt

    [Fact]
    public async Task Reassign_PendingStep_ToAnotherUser_WhoCanThenApprove()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.EmployeeUser.Id;
        var created = await Offboarding(w.Context).SaveMyAsync(null, MyRequest(w));
        var step1 = created.Data!.Steps.Single(s => s.StepNo == 1);

        _currentUserId = w.ManagerUser.Id;
        (await Offboarding(w.Context).ReassignAsync(created.Data.Id, new ReassignApprovalRequest { TaskId = step1.Id, UserId = w.HrUser.Id }))
            .ErrorCode.Should().Be("FORBIDDEN", "chỉ HR đổi người duyệt");

        _currentUserId = w.HrUser.Id;
        (await Offboarding(w.Context).GetAsync(created.Data.Id)).Data!.CanReassign.Should().BeTrue();
        (await Offboarding(w.Context).ReassignAsync(created.Data.Id, new ReassignApprovalRequest { TaskId = step1.Id, UserId = w.EmployeeUser.Id }))
            .ErrorCode.Should().Be("SELF_APPROVER");
        var moved = await Offboarding(w.Context).ReassignAsync(created.Data.Id, new ReassignApprovalRequest { TaskId = step1.Id, UserId = w.HrUser.Id });
        moved.Success.Should().BeTrue(moved.Message);
        moved.Data!.Steps.Single(s => s.StepNo == 1).ApproverDisplay.Should().Be("Lê HR");
        w.Context.EmailMessages.Count(m => m.ToAddress == "hr@shd.vn" && m.Category == "OFFBOARDING_APPROVAL_REQUEST").Should().Be(1);

        _currentUserId = w.ManagerUser.Id;
        (await Offboarding(w.Context).ApproveAsync(created.Data.Id, new DecideOffboardingRequest())).ErrorCode.Should().Be("FORBIDDEN", "không còn là người duyệt");
        _currentUserId = w.HrUser.Id;
        var approved = await Offboarding(w.Context).ApproveAsync(created.Data.Id, new DecideOffboardingRequest { Comment = "Thay quản lý nghỉ phép" });
        approved.Success.Should().BeTrue(approved.Message);
        approved.Data!.CurrentStepNo.Should().Be(2);
    }

    // ================================================================== Nhập Excel

    private sealed class BytesFile : IUploadedFile
    {
        private readonly byte[] _bytes;
        public BytesFile(string name, byte[] bytes) { FileName = name; _bytes = bytes; }
        public string FileName { get; }
        public string ContentType => "application/octet-stream";
        public long Length => _bytes.Length;
        public Stream OpenReadStream() => new MemoryStream(_bytes);
    }

    private OffboardingImportService Import(ShdOneErpDbContext context)
    {
        var (user, permissions) = Auth();
        return new OffboardingImportService(context, user.Object, permissions.Object, Offboarding(context));
    }

    private static byte[] Sheet(params string?[][] rows) => StudentExcelPackageHelper.BuildXlsx(new StudentExcelPackageHelper.ExcelSheetInput("Nghỉ việc",
        new[]
        {
            "Mã NV *", "Ngày nộp đơn", "Ngày làm việc cuối *", "Mã lý do *", "Ghi chú", "Được tái tuyển (Có/Không)", "Phỏng vấn nghỉ việc (Cần/Không)",
            "Lý do miễn phỏng vấn", "Khóa tài khoản (Ngay/Cuối ngày)",
        },
        rows.Select(r => (IReadOnlyList<string?>)r).ToList()));

    [Fact]
    public async Task Import_PreviewFlagsEachRow_CommitCreatesValidRowsOnly()
    {
        var w = await CreateWorldAsync();
        _currentUserId = w.ManagerUser.Id;
        (await Import(w.Context).TemplateAsync()).ErrorCode.Should().Be("FORBIDDEN");

        _currentUserId = w.HrUser.Id;
        var template = await Import(w.Context).TemplateAsync();
        template.Success.Should().BeTrue(template.Message);
        var reasonSheet = StudentExcelPackageHelper.ParseFile(template.Data!.Content, "t.xlsx");
        reasonSheet.Headers.Should().Contain("Mã NV *", "sheet đầu là sheet nhập");

        var last = Today.AddDays(15).ToString("dd/MM/yyyy");
        var file = Sheet(
            new[] { "NV01", null, last, "INV_END", "Hết HĐ", "Không", null, null, "Cuối ngày" },
            new[] { "KHONGCO", null, last, "INV_END", null, null, null, null, null },
            new[] { "QL01", null, last, "INV_END", null, null, null, null, null },
            new[] { "NV01", null, last, "INV_END", null, null, null, null, "Ngay" },
            new[] { "QL01", null, "31/02/2026", "XYZ", null, "Có lẽ", null, null, "Ngay" },
            new[] { "QL01", null, last, "VOL_BETTER", null, null, "Không", null, "Ngay" });
        var preview = await Import(w.Context).PreviewAsync(new BytesFile("nghi-viec.xlsx", file));
        preview.Success.Should().BeTrue(preview.Message);
        var rows = preview.Data!.Rows;
        rows.Select(r => r.RowNumber).Should().Equal(2, 3, 4, 5, 6, 7);
        rows[0].IsValid.Should().BeTrue(string.Join("; ", rows[0].Errors));
        rows[0].EmployeeName.Should().Be("Nguyễn Văn An");
        rows[0].RehireEligible.Should().BeFalse();
        rows[0].AccountLockMode.Should().Be(AccountLockModes.AtLastDay);
        rows[1].Errors.Should().Contain(e => e.Contains("Không tìm thấy mã nhân viên KHONGCO"));
        rows[2].Errors.Should().Contain(e => e.Contains("Khóa tài khoản"), "QL01 có tài khoản đăng nhập");
        rows[3].Errors.Should().Contain("Trùng nhân viên với dòng 2.");
        rows[4].Errors.Should().Contain(e => e.Contains("31/02/2026")).And.Contain(e => e.Contains("XYZ")).And.Contain(e => e.Contains("Được tái tuyển"));
        rows[5].Errors.Should().Contain(e => e.Contains("Lý do miễn phỏng vấn"));
        preview.Data.ValidRows.Should().Be(1);

        var valid = rows.Where(r => r.IsValid).Select(r => new OffboardingImportCommitRow
        {
            RowNumber = r.RowNumber, EmployeeId = r.EmployeeId!.Value, EmploymentId = r.EmploymentId, SubmittedDate = r.SubmittedDate!.Value,
            LastDay = r.LastDay!.Value, TerminationReasonId = r.TerminationReasonId!.Value, ReasonNote = r.ReasonNote, RehireEligible = r.RehireEligible,
            ExitInterviewRequired = r.ExitInterviewRequired, AccountLockMode = r.AccountLockMode,
        }).ToList();
        var commit = await Import(w.Context).CommitAsync(new OffboardingImportCommitRequest { Rows = valid });
        commit.Success.Should().BeTrue(commit.Message);
        commit.Data!.Created.Should().Be(1);
        w.Context.ChangeTracker.Clear();
        var saved = w.Context.OffboardingCases.AsNoTracking().Single();
        saved.Channel.Should().Be(OffboardingChannels.Import);
        saved.RehireEligible.Should().BeFalse();
        saved.Status.Should().Be(OffboardingStatuses.Recorded);

        // Lưu lại lần nữa: dòng đó lỗi (đã có ngày nghỉ) nhưng không làm hỏng cả lô
        var replay = await Import(w.Context).CommitAsync(new OffboardingImportCommitRequest { Rows = valid });
        replay.Data!.Failed.Should().Be(1);
        replay.Data.Rows.Single().Message.Should().NotBeNullOrEmpty();
    }

    [Fact]
    public void Import_ParsesVietnameseHeadersAndDates()
    {
        OffboardingImportService.Key("Ngày làm việc cuối *").Should().Be(OffboardingImportService.Key("ngay lam viec cuoi"));
        OffboardingImportService.Key("Được tái tuyển (Có/Không)").Should().Be("duoc tai tuyen");
        OffboardingImportService.TryDate("05/12/2026", out var d1).Should().BeTrue();
        d1.Should().Be(new DateTime(2026, 12, 5));
        OffboardingImportService.TryDate("2026-12-05", out var d2).Should().BeTrue();
        d2.Should().Be(d1);
        OffboardingImportService.TryDate("46361", out var d3).Should().BeTrue("ô ngày Excel dạng số");
        d3.Year.Should().Be(2026);
        OffboardingImportService.TryDate("31/02/2026", out _).Should().BeFalse();
    }
}
