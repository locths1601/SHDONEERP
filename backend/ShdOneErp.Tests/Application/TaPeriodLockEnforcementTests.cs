using System.Reflection;
using System.Text.RegularExpressions;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Application.Modules.Workflow.Interfaces;
using ShdOneErp.Application.Modules.Workflow.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.System;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Infrastructure.Persistence.Interceptors;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T31 — khóa kỳ công có hiệu lực trên MỌI đường ghi của module TA. Một bảng: mỗi endpoint ghi đã merge mà thay đổi được dữ liệu
/// của một ngày công có đúng một dòng gọi đúng service mà action đó gọi, với dữ liệu nằm trong kỳ đã khóa; dòng phải trả
/// <c>TA_PERIOD_LOCKED</c> và không lưu gì. Endpoint ghi không gắn với ngày công nằm trong <see cref="NotDated"/> kèm lý do.
/// <see cref="EveryTaWriteEndpoint_IsInTheLockTable_OrExemptWithAReason"/> đối chiếu hai danh sách với các controller thật, nên
/// endpoint ghi mới của TA không thể lọt mà không có dòng ở đây.
/// </summary>
public class TaPeriodLockEnforcementTests
{
    // ------------------------------------------------------------------ Bảng endpoint → lần gọi trong kỳ đã khóa

    // Dựng khi dùng lần đầu: các trường tĩnh phía dưới (loại đơn, payload) phải khởi tạo xong trước.
    private static readonly Lazy<Dictionary<string, Func<LockWorld, Task<Result>>>> LazyCases = new(BuildCases);
    private static Dictionary<string, Func<LockWorld, Task<Result>>> Cases => LazyCases.Value;

    /// <summary>Endpoint ghi của TA không chạm dữ liệu của một ngày công — không kiểm khóa kỳ.</summary>
    private static readonly Dictionary<string, string> NotDated = new()
    {
        ["TaApprovalLevelRulesController.CreateRule"] = "Quy tắc cấp duyệt là cấu hình, không gắn ngày công.",
        ["TaApprovalLevelRulesController.UpdateRule"] = "Quy tắc cấp duyệt là cấu hình, không gắn ngày công.",
        ["TaApprovalLevelRulesController.DeleteRule"] = "Quy tắc cấp duyệt là cấu hình, không gắn ngày công.",
        ["TaDevicesController.CreateDevice"] = "Thiết bị chấm công là cấu hình, không gắn ngày công.",
        ["TaDevicesController.UpdateDevice"] = "Thiết bị chấm công là cấu hình, không gắn ngày công.",
        ["TaDevicesController.RegenerateKey"] = "Khóa API của thiết bị không gắn ngày công.",
        ["TaDevicesController.SetStatus"] = "Bật / tắt thiết bị không gắn ngày công.",
        ["TaLeaveBalancesController.CreateEntitlement"] = "Quỹ phép theo năm, không gắn ngày công.",
        ["TaLeaveBalancesController.UpdateEntitlement"] = "Quỹ phép theo năm, không gắn ngày công.",
        ["TaLeaveBalancesController.ImportPreview"] = "Quỹ phép theo năm; xem trước không ghi gì.",
        ["TaLeaveBalancesController.ImportCommit"] = "Quỹ phép theo năm, không gắn ngày công.",
        ["TaSetupController.SimulateShift"] = "Giả lập một ngày của ca: chỉ đọc, không ghi gì.",
        ["TaLogsController.SaveProfile"] = "Hồ sơ chấm công (mã máy, quyền chấm web) không gắn ngày công.",
        ["TaLogsController.ImportPreview"] = "Xem trước không ghi gì; dòng thuộc kỳ đã khóa hiện kết quả PeriodLocked (test riêng bên dưới).",
        ["TaScheduleController.ImportPreview"] = "Xem trước không ghi gì; ngày thuộc kỳ đã khóa là dòng lỗi (test riêng bên dưới).",
        ["TaScheduleController.ImportRowsPreview"] = "Xem trước không ghi gì; ngày thuộc kỳ đã khóa là ô lỗi (cùng kiểm tra với ImportPreview).",
        ["TaScheduleController.GridPreview"] = "Xem trước không ghi gì; ngày thuộc kỳ đã khóa là ô lỗi (cùng kiểm tra với ImportRowsPreview, chỉ khác quyền).",
        ["TaPeriodsController.Create"] = "Tạo kỳ mới; chồng lên kỳ đã có bị chặn ở T30.",
        ["TaPeriodsController.Transition"] = "Chính là thao tác khóa / mở lại kỳ.",
        ["TaLeaveRequestsController.UploadAttachment"] = "Tệp được tải lên trước khi lập đơn, chưa gắn ngày nào.",
        ["TaMissionRequestsController.UploadAttachment"] = "Tệp được tải lên trước khi lập đơn, chưa gắn ngày nào.",
        ["MyTaRequestsController.UploadMyAttachment"] = "Tệp được tải lên trước khi lập đơn, chưa gắn ngày nào.",
        ["TaLeaveRequestsController.Reject"] = RejectReason,
        ["TaMissionRequestsController.Reject"] = RejectReason,
        ["TaOtRequestsController.Reject"] = RejectReason,
        ["TaExplanationsController.Reject"] = RejectReason,
        ["TaLateEarlyRequestsController.Reject"] = RejectReason,
        ["MyTaRequestsController.RejectLeaveRequest"] = RejectReason,
        ["MyTaRequestsController.RejectMissionRequest"] = RejectReason,
        ["MyTaRequestsController.RejectOtRequest"] = RejectReason,
        ["MyTaRequestsController.RejectExplanation"] = RejectReason,
        ["MyTaRequestsController.RejectLateEarlyRequest"] = RejectReason,
        ["TaSetupController.CreateLogRule"] = SetupReason,
        ["TaSetupController.CreateLateEarlyRule"] = SetupReason,
        ["TaSetupController.CreateGeneralRule"] = SetupReason,
        ["TaSetupController.CreateOtScaleSet"] = SetupReason,
        ["TaSetupController.CreateShift"] = SetupReason,
        ["TaSetupController.CreateDailyPattern"] = SetupReason,
        ["TaSetupController.CreateWeeklyPattern"] = SetupReason,
        ["TaSetupController.CreateLeaveType"] = SetupReason,
        ["TaSetupController.UpdateLogRule"] = SetupReason,
        ["TaSetupController.UpdateLateEarlyRule"] = SetupReason,
        ["TaSetupController.UpdateGeneralRule"] = SetupReason,
        ["TaSetupController.UpdateOtScaleSet"] = SetupReason,
        ["TaSetupController.UpdateShift"] = SetupReason,
        ["TaSetupController.UpdateDailyPattern"] = SetupReason,
        ["TaSetupController.UpdateWeeklyPattern"] = SetupReason,
        ["TaSetupController.UpdateLeaveType"] = SetupReason,
        ["TaSetupController.SaveLegalEntitySetting"] = SetupReason,
        ["TaSetupController.Activate"] = SetupReason,
        ["TaSetupController.Deactivate"] = SetupReason,
    };

    private const string RejectReason = "Từ chối đơn đang chờ không đổi bảng công của ngày nào (đơn chưa từng có hiệu lực).";
    private const string SetupReason = "Danh mục cấu hình; ngày thuộc kỳ đã khóa không bao giờ được tính lại nên đổi cấu hình không đổi bảng công đã khóa.";

    public static IEnumerable<object[]> LockedEndpoints() => Cases.Keys.OrderBy(k => k).Select(k => new object[] { k });

    [Theory]
    [MemberData(nameof(LockedEndpoints))]
    public async Task EveryDatedWriteEndpoint_RefusesAChangeInsideALockedPeriod_WithTaPeriodLocked_AndSavesNothing(string endpoint)
    {
        using var world = new LockWorld();

        var result = await Cases[endpoint](world);

        result.ErrorCode.Should().Be(TaPeriodLock.ErrorCode, $"{endpoint} trả: {result.ErrorCode} — {result.Message}");
        result.Message.Should().Contain(world.Period.Code, "thông báo phải nêu kỳ đã khóa để người dùng biết vì sao");
        world.SavesAfterLock.Should().Be(0, $"{endpoint} không được lưu gì khi bị từ chối");
    }

    // ------------------------------------------------------------------ T38: kỳ bị khóa giữa lúc kiểm ở service và lúc lưu

    /// <summary>Dòng của bảng mà phép thử "khóa giữa chừng" không áp dụng, kèm lý do.</summary>
    private static readonly Dictionary<string, string> NotLockedMidWrite = new()
    {
        ["TaTimecardController.SetOverride"] = UnderTimecardLock,
        ["TaTimecardController.RemoveOverride"] = UnderTimecardLock,
        ["TaTimecardController.Recalculate"] = RunReason,
        ["TaTimecardController.StartRun"] = RunReason,
        ["TaScheduleController.CreateAssignment"] = OtherLane,
        ["TaScheduleController.UpdateAssignment"] = OtherLane,
        ["TaScheduleController.DeleteAssignment"] = OtherLane,
        ["TaScheduleController.BulkUpsertDailyOverrides"] = OtherLane,
        ["TaScheduleController.UpdateDailyOverride"] = OtherLane,
        ["TaScheduleController.DeleteDailyOverride"] = OtherLane,
        ["TaScheduleController.ImportCommit"] = OtherLane,
        ["TaScheduleController.ImportRowsCommit"] = OtherLane,
        ["TaScheduleController.GridCommit"] = OtherLane,
        ["TaCompOffLedgerController.Adjust"] = OtherLane,
        ["MyTaRequestsController.CancelMyLeaveRequest"] = SelfCancelReason,
        ["MyTaRequestsController.CancelMyMissionRequest"] = SelfCancelReason,
        ["MyTaRequestsController.CancelMyOtRequest"] = SelfCancelReason,
        ["MyTaRequestsController.CancelMyExplanation"] = SelfCancelReason,
        ["MyTaRequestsController.CancelMyLateEarlyRequest"] = SelfCancelReason,
        ["MyTaTimecardApprovalsController.ApproveTimecard"] = SharedSaveReason,
        ["MyTaTimecardApprovalsController.RejectTimecard"] = SharedSaveReason,
        ["TaPeriodApprovalsController.ResubmitPeriodApproval"] = SharedSaveReason,
        ["TaPeriodConfirmationsController.ResolvePeriodConfirmation"] = SharedSaveReason,
    };

    private const string SharedSaveReason =
        "Bảng không dựng đơn vị có quy trình / bị từ chối / dòng khiếu nại, nên service từ chối trước khi lưu; cùng SaveAsync(period) có kiểm lại trong giao dịch, đã được thử qua SyncPeriodApprovals / ConfirmMyTimecard / DisputeMyTimecard.";

    private const string SelfCancelReason =
        "Ngày của bảng là ngày đã qua: nhân viên tự hủy đơn đã duyệt bị từ chối CANCEL_REQUIRES_HR dù kỳ có khóa hay không; HR hủy (cùng nhân duyệt, cùng SaveAsync) có trong phép thử.";

    private const string UnderTimecardLock =
        "Kiểm kỳ khóa một lần, ngay trong giao dịch giữ khóa ghi bảng công của pháp nhân — cùng khóa mà thao tác khóa kỳ giữ; không có khoảng hở để mô phỏng.";
    private const string RunReason =
        "Chỉ tạo / xếp hàng một lần chạy; ngày công được ghi dưới khóa ghi bảng công (TaTimecardBatchWriter kiểm lại kỳ khóa ở đó), lần chạy mà mọi ngày vừa bị khóa kết thúc Skipped.";
    private const string OtherLane =
        "Ngoài làn của T38 (lịch / sổ nghỉ bù): chỉ kiểm ở service — ticket tiếp theo của làn đó gọi ITaPeriodLockGuard.SaveChangesUnlessLockedAsync / WriteAsync.";

    public static IEnumerable<object[]> LockedMidWriteEndpoints()
        => Cases.Keys.Where(k => !NotLockedMidWrite.ContainsKey(k)).OrderBy(k => k).Select(k => new object[] { k });

    /// <summary>
    /// T38: kỳ bị khóa NGAY SAU lần kiểm đầu tiên của service (bộ kiểm khóa kỳ khóa kỳ trong kho dữ liệu rồi mới trả lời tiếp) mà
    /// lần ghi vẫn bị từ chối với <c>TA_PERIOD_LOCKED</c> và không lưu gì: mọi đường ghi kiểm lại trong giao dịch ghi qua
    /// <see cref="ITaPeriodLockGuard.WriteAsync"/>. Trên SQL Server khung đó còn giữ khóa chia sẻ mà thao tác khóa kỳ giữ độc quyền
    /// (Integration/TaPeriodLockStateSqlIntegrationTests).
    /// </summary>
    [Theory]
    [MemberData(nameof(LockedMidWriteEndpoints))]
    public async Task EveryDatedWriteEndpoint_StillRefuses_WhenThePeriodIsLockedBetweenTheServiceCheckAndTheSave(string endpoint)
    {
        using var world = new LockWorld(lockMidWrite: true,
            statusBeforeLock: endpoint.StartsWith("MyTaPeriodConfirmationsController.") ? TaPeriodStatuses.EmployeeConfirming : TaPeriodStatuses.ManagerApproving);

        var result = await Cases[endpoint](world);

        world.LockedMidWrite.Should().BeTrue($"{endpoint}: kỳ phải bị khóa giữa chừng (service phải đi qua bộ kiểm khóa kỳ trước khi lưu)");
        result.ErrorCode.Should().Be(TaPeriodLock.ErrorCode, $"{endpoint} trả: {result.ErrorCode} — {result.Message}");
        world.SavesAfterLock.Should().Be(0, $"{endpoint} không được lưu gì sau khi kỳ bị khóa");
    }

    [Fact]
    public void TheMidWriteExemptions_NameOnlyRowsOfTheLockTable()
        => NotLockedMidWrite.Keys.Should().BeSubsetOf(Cases.Keys);

    [Fact]
    public void EveryTaWriteEndpoint_IsInTheLockTable_OrExemptWithAReason()
    {
        var name = new Regex("^(My)?Ta[A-Z]");
        var writeEndpoints = typeof(TaLogsController).Assembly.GetTypes()
            .Where(t => typeof(ControllerBase).IsAssignableFrom(t) && !t.IsAbstract && name.IsMatch(t.Name))
            .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
                .Where(m => m.GetCustomAttributes<HttpMethodAttribute>().Any(a => a.HttpMethods.Any(h => h != "GET")))
                .Select(m => $"{t.Name}.{m.Name}"))
            .ToHashSet();

        Cases.Keys.Intersect(NotDated.Keys).Should().BeEmpty("một endpoint chỉ ở một trong hai danh sách");
        writeEndpoints.Should().BeEquivalentTo(Cases.Keys.Concat(NotDated.Keys),
            "mọi endpoint ghi của TA phải có dòng trong bảng khóa kỳ hoặc lý do miễn — và không còn dòng nào cho endpoint đã bỏ");
    }

    // ------------------------------------------------------------------ Những gì kỳ đã khóa vẫn cho làm

    [Fact]
    public async Task RejectingAPendingRequest_AndCancellingADraftOrPendingOne_StillWorkInsideALockedPeriod()
    {
        using var w = new LockWorld();
        var pendingLeave = await w.ArrangeAsync(RequestKinds[0], RequestState.Submitted);
        var pendingMission = await w.ArrangeAsync(RequestKinds[1], RequestState.Submitted);
        var draftOt = await w.ArrangeAsync(RequestKinds[2], RequestState.Draft);
        await w.LockAsync();

        w.SignIn(w.ManagerUser);
        var rejected = await w.Leave().RejectAsync(pendingLeave, new TaRequestDecisionRequest { Comment = "Sai ngày", RowVersionBase64 = "" });
        rejected.Success.Should().BeTrue(rejected.Message);
        w.SignIn(w.EmployeeUser);
        var cancelledPending = await w.Mission().CancelAsync(pendingMission, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = "" });
        cancelledPending.Success.Should().BeTrue(cancelledPending.Message);
        var cancelledDraft = await w.Ot().CancelAsync(draftOt, TaRequestActor.Self, new TaRequestCancelRequest { RowVersionBase64 = "" });
        cancelledDraft.Success.Should().BeTrue(cancelledDraft.Message);
    }

    [Fact]
    public async Task AScheduleAssignment_MayStillChangeItsNote_OrEndAfterTheLockedPeriod()
    {
        using var w = new LockWorld();
        var assignment = w.AddAssignment(LockWorld.Today.AddDays(-60), null);
        await w.LockAsync();
        var service = w.Schedule();

        var noteOnly = await service.UpdateAssignmentAsync(assignment.Id, new UpdateTaScheduleAssignmentRequest
        {
            WeeklyPatternId = w.Week.Id, EffectiveFrom = LockWorld.D(LockWorld.Today.AddDays(-60)), Note = "Ghi chú mới", RowVersionBase64 = ""
        });
        noteOnly.Success.Should().BeTrue(noteOnly.Message);

        var endsLater = await service.UpdateAssignmentAsync(assignment.Id, new UpdateTaScheduleAssignmentRequest
        {
            WeeklyPatternId = w.Week.Id, EffectiveFrom = LockWorld.D(LockWorld.Today.AddDays(-60)), EffectiveTo = LockWorld.D(LockWorld.Today.AddDays(30)),
            RowVersionBase64 = ""
        });
        endsLater.Success.Should().BeTrue(endsLater.Message);
    }

    [Fact]
    public async Task LogImportPreview_MarksRowsOfTheLockedPeriodPeriodLocked_AndKeepsTheOthers()
    {
        using var w = new LockWorld();
        await w.LockAsync();

        var preview = await w.LogImport().PreviewAsync(w.LogFile(LockWorld.Day, LockWorld.Today.AddDays(-30)), w.Le);

        preview.Success.Should().BeTrue(preview.Message);
        preview.Data!.Rows.Select(r => r.Result).Should().Equal(TaLogImportRowResults.PeriodLocked, TaLogImportRowResults.Accepted);
        preview.Data.Rows[0].Message.Should().Contain(w.Period.Code);
        (preview.Data.PeriodLockedRows, preview.Data.AcceptedRows, preview.Data.CanCommit).Should().Be((1, 1, true));
    }

    [Fact]
    public async Task DevicePush_SkipsOnlyTheLogsOfTheLockedPeriod_AndTheBatchStillSucceeds()
    {
        using var w = new LockWorld();
        var device = w.AddDevice();
        await w.LockAsync();

        var result = await w.Push(device, LockWorld.Day, LockWorld.Today.AddDays(-30));

        result.Success.Should().BeTrue(result.Message);
        (result.Data!.AcceptedRows, result.Data.PeriodLockedRows).Should().Be((1, 1));
        result.Data.Skipped.Should().ContainSingle().Which.Result.Should().Be(TaLogImportRowResults.PeriodLocked);
        w.C.TaAttendanceLogs.AsNoTracking().Select(l => l.LogTime.Date).ToList().Should().Equal(LockWorld.D(LockWorld.Today.AddDays(-30)));
    }

    [Fact]
    public async Task DailyOverrideImportPreview_ReportsADayOfTheLockedPeriodAsARowError()
    {
        using var w = new LockWorld();
        await w.LockAsync();

        var preview = await w.OverrideImport().PreviewAsync(w.OverrideFile(LockWorld.Day));

        preview.Success.Should().BeTrue(preview.Message);
        preview.Data!.CanCommit.Should().BeFalse();
        preview.Data.Rows.Single().Errors.Should().ContainSingle().Which.Should().Contain(w.Period.Code);
    }

    [Fact]
    public async Task DailyOverrideImportRowsPreview_ReportsADayOfTheLockedPeriodAsAnErrorOnThatCell()
    {
        using var w = new LockWorld();
        await w.LockAsync();

        var preview = await w.OverrideImport().PreviewRowsAsync(w.OverrideRows(LockWorld.Day));

        preview.Success.Should().BeTrue(preview.Message);
        preview.Data!.CanCommit.Should().BeFalse();
        preview.Data.Rows.Single().Errors.Should().ContainSingle().Which.Should().Contain(w.Period.Code);
    }

    [Fact]
    public void ChangedRanges_AreTheDaysWhoseScheduleActuallyChanges()
    {
        var d = new DateOnly(2099, 3, 1);
        TaPeriodLock.ChangedRanges(d, null, d, null, contentChanged: false).Should().BeEmpty();
        TaPeriodLock.ChangedRanges(d, d.AddDays(9), d, d.AddDays(19), false).Should().Equal((d.AddDays(10), (DateOnly?)d.AddDays(19)));
        TaPeriodLock.ChangedRanges(d, null, d, d.AddDays(9), false).Should().Equal((d.AddDays(10), (DateOnly?)null));
        TaPeriodLock.ChangedRanges(d, d.AddDays(9), d.AddDays(5), d.AddDays(9), false).Should().Equal((d, (DateOnly?)d.AddDays(4)));
        TaPeriodLock.ChangedRanges(d, d.AddDays(1), d.AddDays(5), d.AddDays(6), false)
            .Should().Equal((d, (DateOnly?)d.AddDays(1)), (d.AddDays(5), (DateOnly?)d.AddDays(6)));
        TaPeriodLock.ChangedRanges(d, d.AddDays(9), d, d.AddDays(9), contentChanged: true)
            .Should().Equal((d, (DateOnly?)d.AddDays(9)), (d, (DateOnly?)d.AddDays(9)));
    }

    // ------------------------------------------------------------------ Dựng bảng

    private enum RequestState { Draft, Submitted, Approved }

    /// <summary>Một loại đơn: tên action ở controller HR / tự phục vụ và cách gọi service của loại đó.</summary>
    private sealed record RequestKind(
        string HrController, string MyCreate, string MySubmit, string MyCancel, string MyApprove,
        Func<LockWorld, bool, Guid?, Task<Result<Guid>>> Create,
        Func<LockWorld, Guid, TaRequestActor, Task<Result>> Submit,
        Func<LockWorld, Guid, Task<Result>> Approve,
        Func<LockWorld, Guid, TaRequestActor, Task<Result>> Cancel);

    private static readonly TaRequestDecisionRequest Decision = new() { RowVersionBase64 = "" };
    private static TaRequestCancelRequest CancelWithReason() => new() { Reason = "Hủy theo yêu cầu", RowVersionBase64 = "" };
    private static TaRequestSubmitRequest SubmitNow() => new() { RowVersionBase64 = "" };

    private static async Task<Result<Guid>> IdOf<T>(Task<Result<T>> call, Func<T, Guid> id)
    {
        var r = await call;
        return r.Success ? Result<Guid>.Ok(id(r.Data!)) : Result<Guid>.Fail(r.ErrorCode!, r.Message!);
    }

    private static readonly RequestKind[] RequestKinds =
    {
        new("TaLeaveRequestsController", "CreateMyLeaveRequest", "SubmitMyLeaveRequest", "CancelMyLeaveRequest", "ApproveLeaveRequest",
            (w, submit, employeeId) => IdOf(employeeId is { } e
                ? w.Leave().CreateForEmployeeAsync(new CreateTaLeaveRequestRequest { EmployeeId = e, LeaveTypeId = w.LeaveType.Id, FromDate = LockWorld.D(LockWorld.Day), ToDate = LockWorld.D(LockWorld.Day), Unit = "Day", Submit = submit })
                : w.Leave().CreateMineAsync(new CreateMyTaLeaveRequestRequest { LeaveTypeId = w.LeaveType.Id, FromDate = LockWorld.D(LockWorld.Day), ToDate = LockWorld.D(LockWorld.Day), Unit = "Day", Submit = submit }),
                d => d.Id),
            async (w, id, actor) => await w.Leave().SubmitAsync(id, actor, SubmitNow()),
            (w, id) => w.Leave().ApproveAsync(id, Decision),
            (w, id, actor) => w.Leave().CancelAsync(id, actor, CancelWithReason())),
        new("TaMissionRequestsController", "CreateMyMissionRequest", "SubmitMyMissionRequest", "CancelMyMissionRequest", "ApproveMissionRequest",
            (w, submit, employeeId) => IdOf(employeeId is { } e
                ? w.Mission().CreateForEmployeeAsync(new CreateTaMissionRequestRequest { EmployeeId = e, MissionKind = "Domestic", Unit = "Day", FromDate = LockWorld.D(LockWorld.Day), ToDate = LockWorld.D(LockWorld.Day), Location = "Đà Nẵng", Purpose = "Gặp khách hàng", Submit = submit })
                : w.Mission().CreateMineAsync(new CreateMyTaMissionRequestRequest { MissionKind = "Domestic", Unit = "Day", FromDate = LockWorld.D(LockWorld.Day), ToDate = LockWorld.D(LockWorld.Day), Location = "Đà Nẵng", Purpose = "Gặp khách hàng", Submit = submit }),
                d => d.Id),
            async (w, id, actor) => await w.Mission().SubmitAsync(id, actor, SubmitNow()),
            (w, id) => w.Mission().ApproveAsync(id, Decision),
            (w, id, actor) => w.Mission().CancelAsync(id, actor, CancelWithReason())),
        new("TaOtRequestsController", "CreateMyOtRequest", "SubmitMyOtRequest", "CancelMyOtRequest", "ApproveOtRequest",
            (w, submit, employeeId) => IdOf(employeeId is { } e
                ? w.Ot().CreateForEmployeeAsync(new CreateTaOtRequestRequest { EmployeeId = e, WorkDate = LockWorld.D(LockWorld.Day), Mode = "ByHour", AfterNonOtHours = 2, Compensation = "Pay", Reason = "Chốt số liệu", Submit = submit })
                : w.Ot().CreateMineAsync(new CreateMyTaOtRequestRequest { WorkDate = LockWorld.D(LockWorld.Day), Mode = "ByHour", AfterNonOtHours = 2, Compensation = "Pay", Reason = "Chốt số liệu", Submit = submit }),
                d => d.Id),
            async (w, id, actor) => await w.Ot().SubmitAsync(id, actor, SubmitNow()),
            (w, id) => w.Ot().ApproveAsync(id, Decision),
            (w, id, actor) => w.Ot().CancelAsync(id, actor, CancelWithReason())),
        new("TaExplanationsController", "CreateMyExplanation", "SubmitMyExplanation", "CancelMyExplanation", "ApproveExplanation",
            (w, submit, employeeId) => IdOf(employeeId is { } e
                ? w.Explanation().CreateForEmployeeAsync(new CreateTaExplanationRequest { EmployeeId = e, WorkDate = LockWorld.D(LockWorld.Day), MissingType = "Both", ProposedInTime = "08:00", ProposedOutTime = "17:30", Reason = "Quên chấm công", Submit = submit })
                : w.Explanation().CreateMineAsync(new CreateMyTaExplanationRequest { WorkDate = LockWorld.D(LockWorld.Day), MissingType = "Both", ProposedInTime = "08:00", ProposedOutTime = "17:30", Reason = "Quên chấm công", Submit = submit }),
                d => d.Id),
            async (w, id, actor) => await w.Explanation().SubmitAsync(id, actor, SubmitNow()),
            (w, id) => w.Explanation().ApproveAsync(id, Decision),
            (w, id, actor) => w.Explanation().CancelAsync(id, actor, CancelWithReason())),
        new("TaLateEarlyRequestsController", "CreateMyLateEarlyRequest", "SubmitMyLateEarlyRequest", "CancelMyLateEarlyRequest", "ApproveLateEarlyRequest",
            (w, submit, employeeId) => IdOf(employeeId is { } e
                ? w.LateEarly().CreateForEmployeeAsync(new CreateTaLateEarlyRequestRequest { EmployeeId = e, FromDate = LockWorld.D(LockWorld.Day), ToDate = LockWorld.D(LockWorld.Day), LateInMinutes = 30, ReasonType = "ChildCare", Reason = "Đưa con đi học", Submit = submit })
                : w.LateEarly().CreateMineAsync(new CreateMyTaLateEarlyRequestRequest { FromDate = LockWorld.D(LockWorld.Day), ToDate = LockWorld.D(LockWorld.Day), LateInMinutes = 30, ReasonType = "ChildCare", Reason = "Đưa con đi học", Submit = submit }),
                d => d.Id),
            async (w, id, actor) => await w.LateEarly().SubmitAsync(id, actor, SubmitNow()),
            (w, id) => w.LateEarly().ApproveAsync(id, Decision),
            (w, id, actor) => w.LateEarly().CancelAsync(id, actor, CancelWithReason())),
    };

    private static Dictionary<string, Func<LockWorld, Task<Result>>> BuildCases()
    {
        var cases = new Dictionary<string, Func<LockWorld, Task<Result>>>
        {
            // ---- Log chấm công
            ["TaLogsController.AddLog"] = async w =>
            {
                await w.LockAsync();
                return await w.Logs().AddManualAsync(new AddTaManualLogRequest { EmployeeId = w.Employee.Id, LogTime = LockWorld.D(LockWorld.Day).AddHours(8) });
            },
            ["TaLogsController.VoidLog"] = async w =>
            {
                var log = w.AddLog(LockWorld.Day);
                await w.LockAsync();
                return await w.Logs().VoidAsync(log.Id, new VoidTaAttendanceLogRequest { Reason = "Nhập nhầm" });
            },
            ["TaLogsController.ImportCommit"] = async w =>
            {
                await w.LockAsync();
                return await w.LogImport().CommitAsync(w.LogFile(LockWorld.Day), w.Le);
            },
            ["TaDevicePushController.Push"] = async w =>
            {
                var device = w.AddDevice();
                await w.LockAsync();
                var pushed = await w.Push(device, LockWorld.Day);
                // Đẩy log là lô: log của kỳ đã khóa chỉ bị bỏ qua theo dòng (lô vẫn thành công) — dòng của nó mang lý do khóa kỳ.
                return pushed.Data is { AcceptedRows: 0, PeriodLockedRows: 1 } data
                    ? Result.Fail(TaPeriodLock.ErrorCode, data.Skipped.Single().Message!)
                    : Result.Fail("NOT_REFUSED", pushed.Message ?? pushed.ErrorCode ?? string.Empty);
            },
            ["MyTaAttendanceController.CheckIn"] = async w =>
            {
                await w.LockAsync();
                w.SignIn(w.EmployeeUser);
                return await new TaLogsCheckInService(w.C, w.EmployeeResolver(), TimeProvider.System, w.Guard).CheckInAsync();
            },

            // ---- Lịch làm việc
            ["TaScheduleController.CreateAssignment"] = async w =>
            {
                await w.LockAsync();
                return await w.Schedule().CreateAssignmentAsync(new CreateTaScheduleAssignmentRequest
                {
                    ScopeType = TaScheduleScopeTypes.Employee, ScopeId = w.Employee.Id, WeeklyPatternId = w.Week.Id, EffectiveFrom = LockWorld.D(LockWorld.Day)
                });
            },
            ["TaScheduleController.UpdateAssignment"] = async w =>
            {
                var assignment = w.AddAssignment(LockWorld.Today.AddDays(-60), null);
                await w.LockAsync();
                return await w.Schedule().UpdateAssignmentAsync(assignment.Id, new UpdateTaScheduleAssignmentRequest
                {
                    WeeklyPatternId = w.Week2.Id, EffectiveFrom = LockWorld.D(LockWorld.Today.AddDays(-60)), RowVersionBase64 = ""
                });
            },
            ["TaScheduleController.DeleteAssignment"] = async w =>
            {
                var assignment = w.AddAssignment(LockWorld.Today.AddDays(-60), null);
                await w.LockAsync();
                return await w.Schedule().DeleteAssignmentAsync(assignment.Id, "");
            },
            ["TaScheduleController.BulkUpsertDailyOverrides"] = async w =>
            {
                await w.LockAsync();
                return await w.Schedule().BulkUpsertDailyOverridesAsync(new BulkUpsertTaDailyOverridesRequest
                {
                    EmployeeIds = new() { w.Employee.Id }, FromDate = LockWorld.D(LockWorld.Day), ToDate = LockWorld.D(LockWorld.Day), DailyPatternId = w.Off.Id, Reason = "Đổi ca"
                });
            },
            ["TaScheduleController.UpdateDailyOverride"] = async w =>
            {
                var change = w.AddOverride(LockWorld.Day);
                await w.LockAsync();
                return await w.Schedule().UpdateDailyOverrideAsync(change.Id, new UpdateTaDailyOverrideRequest { DailyPatternId = w.Off2.Id, Reason = "Đổi lại", RowVersionBase64 = "" });
            },
            ["TaScheduleController.DeleteDailyOverride"] = async w =>
            {
                var change = w.AddOverride(LockWorld.Day);
                await w.LockAsync();
                return await w.Schedule().DeleteDailyOverrideAsync(change.Id, "");
            },
            ["TaScheduleController.ImportCommit"] = async w =>
            {
                await w.LockAsync();
                return await w.OverrideImport().CommitAsync(w.OverrideFile(LockWorld.Day));
            },
            ["TaScheduleController.ImportRowsCommit"] = async w =>
            {
                await w.LockAsync();
                return await w.OverrideImport().CommitRowsAsync(w.OverrideRows(LockWorld.Day));
            },
            ["TaScheduleController.GridCommit"] = async w =>
            {
                await w.LockAsync();
                return await w.OverrideImport().CommitGridAsync(w.OverrideRows(LockWorld.Day));
            },

            // ---- Bảng công
            ["TaTimecardController.Recalculate"] = async w =>
            {
                await w.LockAsync();
                return await new TaTimecardCalculationService(w.C, w.CurrentUser.Object, w.Permissions.Object, Mock.Of<ITaTimecardEngine>(),
                        NullLogger<TaTimecardCalculationService>.Instance)
                    .RecalculateAsync(new RecalculateTaTimecardRequest { EmployeeIds = new() { w.Employee.Id }, FromDate = LockWorld.D(LockWorld.Day), ToDate = LockWorld.D(LockWorld.Day) });
            },
            ["TaTimecardController.StartRun"] = async w =>
            {
                await w.LockAsync();
                return await new TaCalcRunService(w.C, w.CurrentUser.Object, w.Permissions.Object, Mock.Of<ITaCalcRunReadService>())
                    .StartAsync(new StartTaCalcRunRequest { LegalEntityId = w.Le, FromDate = LockWorld.D(LockWorld.Day), ToDate = LockWorld.D(LockWorld.Day) });
            },
            ["TaTimecardController.SetOverride"] = async w =>
            {
                var day = w.AddTimecardDay(LockWorld.Day);
                await w.LockAsync();
                return await w.Overrides().SetAsync(day.Id, new SetTaTimecardOverrideRequest
                {
                    FieldName = "WorkingCardCount", Value = 1m, Reason = "HR xác nhận", RowVersionBase64 = LockWorld.Version(day.RowVersion)
                });
            },
            ["TaTimecardController.RemoveOverride"] = async w =>
            {
                var day = w.AddTimecardDay(LockWorld.Day);
                await w.LockAsync();
                return await w.Overrides().RemoveAsync(day.Id, "WorkingCardCount", LockWorld.Version(day.RowVersion));
            },

            // ---- Sổ nghỉ bù
            ["TaCompOffLedgerController.Adjust"] = async w =>
            {
                await w.LockAsync();
                return await new TaCompOffLedgerService(w.C, w.CurrentUser.Object, w.Permissions.Object, Mock.Of<ITaCompOffLedgerReadService>())
                    .AdjustAsync(new CreateTaCompOffAdjustmentRequest { EmployeeId = w.Employee.Id, Minutes = 60, EntryDate = LockWorld.D(LockWorld.Day), Note = "Điều chỉnh" });
            },

            // ---- Kỳ công: duyệt đơn vị, xác nhận của nhân viên
            ["TaPeriodApprovalsController.SyncPeriodApprovals"] = async w =>
            {
                await w.LockAsync();
                return await w.Approvals().SyncAsync(w.Period.Id);
            },
            ["TaPeriodApprovalsController.ResubmitPeriodApproval"] = async w =>
            {
                var approval = w.AddUnitApproval();
                await w.LockAsync();
                return await w.Approvals().ResubmitAsync(approval.Id, new TaPeriodApprovalResubmitRequest { RowVersionBase64 = "" });
            },
            ["MyTaTimecardApprovalsController.ApproveTimecard"] = async w =>
            {
                var approval = w.AddUnitApproval();
                await w.LockAsync();
                return await w.Approvals().ApproveAsync(approval.Id, new TaPeriodApprovalDecisionRequest { RowVersionBase64 = "" });
            },
            ["MyTaTimecardApprovalsController.RejectTimecard"] = async w =>
            {
                var approval = w.AddUnitApproval();
                await w.LockAsync();
                return await w.Approvals().RejectAsync(approval.Id, new TaPeriodApprovalDecisionRequest { Comment = "Sai", RowVersionBase64 = "" });
            },
            ["TaPeriodConfirmationsController.ResolvePeriodConfirmation"] = async w =>
            {
                var confirmation = w.AddConfirmation();
                await w.LockAsync();
                return await w.Confirmations().ResolveAsync(confirmation.Id, new ResolveTaConfirmationRequest { ResolutionNote = "Đã xem", RowVersionBase64 = "" });
            },
            ["MyTaPeriodConfirmationsController.ConfirmMyTimecard"] = async w =>
            {
                w.AddConfirmation();
                await w.LockAsync();
                w.SignIn(w.EmployeeUser);
                return await w.Confirmations().ConfirmMineAsync(w.Period.Id);
            },
            ["MyTaPeriodConfirmationsController.DisputeMyTimecard"] = async w =>
            {
                w.AddConfirmation();
                await w.LockAsync();
                w.SignIn(w.EmployeeUser);
                return await w.Confirmations().DisputeMineAsync(w.Period.Id, new DisputeTaTimecardRequest { Dates = new() { LockWorld.D(LockWorld.Day) }, Comment = "Thiếu công" });
            },
        };

        // ---- Đơn: lập (nháp — chặn lúc lưu; gửi ngay — chặn lúc gửi), gửi, duyệt, hủy đơn đã duyệt; HR và tự phục vụ.
        foreach (var kind in RequestKinds)
        {
            cases[$"{kind.HrController}.Create"] = async w =>
            {
                await w.LockAsync();
                w.SignIn(w.HrUser);
                return await kind.Create(w, false, w.Employee.Id);
            };
            cases[$"{kind.HrController}.Submit"] = async w =>
            {
                var id = await w.ArrangeAsync(kind, RequestState.Draft);
                await w.LockAsync();
                w.SignIn(w.HrUser);
                return await kind.Submit(w, id, TaRequestActor.Hr);
            };
            cases[$"{kind.HrController}.Approve"] = async w =>
            {
                var id = await w.ArrangeAsync(kind, RequestState.Submitted);
                await w.LockAsync();
                w.SignIn(w.HrUser);
                return await kind.Approve(w, id);
            };
            cases[$"{kind.HrController}.Cancel"] = async w =>
            {
                var id = await w.ArrangeAsync(kind, RequestState.Approved);
                await w.LockAsync();
                w.SignIn(w.HrUser);
                return await kind.Cancel(w, id, TaRequestActor.Hr);
            };
            cases[$"MyTaRequestsController.{kind.MyCreate}"] = async w =>
            {
                await w.LockAsync();
                w.SignIn(w.EmployeeUser);
                return await kind.Create(w, true, null);
            };
            cases[$"MyTaRequestsController.{kind.MySubmit}"] = async w =>
            {
                var id = await w.ArrangeAsync(kind, RequestState.Draft);
                await w.LockAsync();
                w.SignIn(w.EmployeeUser);
                return await kind.Submit(w, id, TaRequestActor.Self);
            };
            cases[$"MyTaRequestsController.{kind.MyCancel}"] = async w =>
            {
                var id = await w.ArrangeAsync(kind, RequestState.Approved);
                await w.LockAsync();
                w.SignIn(w.EmployeeUser);
                return await kind.Cancel(w, id, TaRequestActor.Self);
            };
            cases[$"MyTaRequestsController.{kind.MyApprove}"] = async w =>
            {
                var id = await w.ArrangeAsync(kind, RequestState.Submitted);
                await w.LockAsync();
                w.SignIn(w.ManagerUser);
                return await kind.Approve(w, id);
            };
        }
        return cases;
    }

    // ------------------------------------------------------------------ Thế giới thử: một pháp nhân, một kỳ [hôm nay − 20, hôm nay]

    /// <summary>
    /// T38: bộ kiểm khóa kỳ thật, bọc lại để khóa kỳ giữa chừng: lần đọc đầu tiên trả lời theo dữ liệu lúc hỏi rồi mới khóa kỳ; lần
    /// lưu đầu tiên (nếu service chưa hỏi gì) khóa kỳ trước rồi mới chạy khung ghi thật.
    /// </summary>
    private sealed class LocksMidWrite : ITaPeriodLockGuard
    {
        private readonly ITaPeriodLockGuard _inner;
        private readonly Func<Task> _lock;

        public LocksMidWrite(ITaPeriodLockGuard inner, Func<Task> lockNow)
        {
            _inner = inner;
            _lock = lockNow;
        }

        private async Task<T> AnswerThenLockAsync<T>(Task<T> answer)
        {
            var result = await answer;
            await _lock();
            return result;
        }

        public Task<bool> IsLockedAsync(Guid legalEntityId, DateOnly date, CancellationToken ct = default)
            => AnswerThenLockAsync(_inner.IsLockedAsync(legalEntityId, date, ct));

        public Task<TaLockedPeriod?> FindLockedAsync(Guid legalEntityId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default)
            => AnswerThenLockAsync(_inner.FindLockedAsync(legalEntityId, fromDate, toDate, ct));

        public Task<IReadOnlyList<TaLockedPeriod>> ListLockedAsync(IReadOnlyCollection<Guid>? legalEntityIds, DateOnly fromDate, DateOnly? toDate,
            CancellationToken ct = default)
            => AnswerThenLockAsync(_inner.ListLockedAsync(legalEntityIds, fromDate, toDate, ct));

        public async Task<Result> WriteAsync(IReadOnlyCollection<Guid> legalEntityIds, Func<Task<Result>> write, CancellationToken ct = default)
        {
            await _lock();
            return await _inner.WriteAsync(legalEntityIds, write, ct);
        }

        public async Task<Result?> SaveChangesUnlessLockedAsync(Guid legalEntityId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default)
        {
            await _lock();
            return await _inner.SaveChangesUnlessLockedAsync(legalEntityId, fromDate, toDate, ct);
        }
    }

    private sealed class SaveCounter : SaveChangesInterceptor
    {
        public bool Counting { get; set; }
        public int Count { get; private set; }

        public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
        {
            if (Counting) Count++;
            return base.SavingChanges(eventData, result);
        }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (Counting) Count++;
            return base.SavingChangesAsync(eventData, result, cancellationToken);
        }
    }

    /// <summary>Lịch cố định thay cho stored procedure: mọi ngày là ngày làm việc 08:00–12:00, 13:00–17:00.</summary>
    private sealed class EveryDayOfficeHours : ITaRequestScheduleReader
    {
        public Task<IReadOnlyList<TaRequestScheduleDay>> GetDaysAsync(Guid employeeId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default)
        {
            var days = new List<TaRequestScheduleDay>();
            for (var d = fromDate; d <= toDate; d = d.AddDays(1))
                days.Add(new TaRequestScheduleDay
                {
                    WorkDate = d, HasEmployment = true, DayType = "Workday",
                    Periods = new()
                    {
                        new() { StartOffsetMinutes = 480, EndOffsetMinutes = 720, IsWorking = true },
                        new() { StartOffsetMinutes = 720, EndOffsetMinutes = 780, IsWorking = false },
                        new() { StartOffsetMinutes = 780, EndOffsetMinutes = 1020, IsWorking = true },
                    }
                });
            return Task.FromResult<IReadOnlyList<TaRequestScheduleDay>>(days);
        }
    }

    private sealed class Upload : IUploadedFile
    {
        private readonly byte[] _bytes;
        public Upload(string fileName, byte[] bytes) { FileName = fileName; _bytes = bytes; }
        public string FileName { get; }
        public string ContentType => "application/octet-stream";
        public long Length => _bytes.Length;
        public Stream OpenReadStream() => new MemoryStream(_bytes);
    }

    private sealed class LockWorld : IDisposable
    {
        public static readonly DateOnly Today = TaClock.Today();
        /// <summary>Ngày của mọi dữ liệu bị chặn: nằm trong kỳ đã khóa.</summary>
        public static readonly DateOnly Day = Today.AddDays(-5);
        private const string AttendanceCode = "9031";

        public readonly Guid Le = Guid.NewGuid();
        public readonly Mock<ICurrentUser> CurrentUser = new();
        public readonly Mock<IPermissionResolver> Permissions = new();
        public readonly ShdOneErpDbContext C;
        public readonly User EmployeeUser, ManagerUser, HrUser;
        public readonly Employee Employee;
        public readonly TaTimecardPeriod Period;
        public readonly TaLeaveType LeaveType;
        public readonly TaDailyPattern Off, Off2;
        public readonly TaWeeklyPattern Week, Week2;
        private readonly SaveCounter _saves = new();
        private readonly DbContextOptions<ShdOneErpDbContext> _options;
        private readonly bool _lockMidWrite;
        private readonly string _statusBeforeLock;
        private bool _armed;
        private Guid? _signedIn;

        /// <summary>Bộ kiểm khóa kỳ mà mọi service của thế giới này dùng (như DI cấp).</summary>
        public readonly ITaPeriodLockGuard Guard;
        /// <summary>T38: kỳ đã bị khóa giữa chừng (sau lần kiểm đầu tiên của service).</summary>
        public bool LockedMidWrite { get; private set; }

        /// <param name="lockMidWrite">T38: <see cref="LockAsync"/> chỉ "hẹn" khóa; kỳ bị khóa trong kho dữ liệu ngay sau lần đầu
        /// service hỏi bộ kiểm khóa kỳ (hoặc ngay khi service bắt đầu lưu qua nó), trong khi entity kỳ service đã đọc vẫn ở trạng thái cũ.</param>
        /// <param name="statusBeforeLock">Trạng thái kỳ mà service đọc được trước khi kỳ bị khóa giữa chừng.</param>
        public LockWorld(bool lockMidWrite = false, string statusBeforeLock = TaPeriodStatuses.ManagerApproving)
        {
            _lockMidWrite = lockMidWrite;
            _statusBeforeLock = statusBeforeLock;
            CurrentUser.Setup(u => u.UserId).Returns(() => _signedIn);
            // Mọi người có mọi quyền ở pháp nhân thử: bảng này kiểm khóa kỳ, không kiểm quyền (đã có test quyền riêng của từng khu vực).
            Permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
            Permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
            Permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);

            _options = new DbContextOptionsBuilder<ShdOneErpDbContext>()
                .UseInMemoryDatabase(Guid.NewGuid().ToString())
                .AddInterceptors(new AuditSaveChangesInterceptor(CurrentUser.Object), _saves)
                .Options;
            C = new ShdOneErpDbContext(_options);
            Guard = lockMidWrite ? new LocksMidWrite(new TaPeriodLockGuard(C), LockInTheStoreIfArmedAsync) : new TaPeriodLockGuard(C);

            var legalEntity = new LegalEntity("T31", "Pháp nhân T31", status: ShdOneErp.Domain.Enums.EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(legalEntity, Le);
            C.LegalEntities.Add(legalEntity);

            EmployeeUser = AddUser("nv");
            ManagerUser = AddUser("ql");
            HrUser = AddUser("hr");
            var manager = AddEmployee("QL031", ManagerUser.Id, null);
            Employee = AddEmployee("NV031", EmployeeUser.Id, manager.Id);
            C.TaEmployeeTimeProfiles.Add(new TaEmployeeTimeProfile(Employee.Id, Le, AttendanceCode, false, true, false, null));
            // OT bổ sung cho ngày đã qua được trong 60 ngày.
            C.TaLegalEntitySettings.Add(new TaLegalEntitySetting(Le, new TaLegalEntitySettingValues(22 * 60, 6 * 60, 1, false, 0, 3, 60, false, null), null));

            LeaveType = new TaLeaveType(null, "PN31", "Phép năm", new TaLeaveTypeValues(TaLeavePayTypes.Paid, true, true, true, true, false, null, 0), null);
            C.TaLeaveTypes.Add(LeaveType);
            Off = new TaDailyPattern(Le, "OFF31", "Nghỉ", null, false, null);
            Off2 = new TaDailyPattern(Le, "OFF31B", "Nghỉ B", null, false, null);
            C.TaDailyPatterns.AddRange(Off, Off2);
            Week = new TaWeeklyPattern(Le, "W31", "Tuần A", Enumerable.Repeat(Off.Id, 7).ToList(), null);
            Week2 = new TaWeeklyPattern(Le, "W31B", "Tuần B", Enumerable.Repeat(Off2.Id, 7).ToList(), null);
            C.TaWeeklyPatterns.AddRange(Week, Week2);

            foreach (var (code, entityType, permission) in new[]
                     {
                         ("TA_LEAVE_REQUEST_APPROVAL", "TaLeaveRequest", "ta.leave_request.approve"),
                         ("TA_MISSION_REQUEST_APPROVAL", "TaMissionRequest", "ta.mission_request.approve"),
                         ("TA_OT_REQUEST_APPROVAL", "TaOtRequest", "ta.ot_request.approve"),
                         ("TA_EXPLANATION_APPROVAL", "TaAttendanceExplanation", "ta.explanation.approve"),
                         ("TA_LATE_EARLY_REQUEST_APPROVAL", "TaLateEarlyRequest", "ta.late_early_request.approve"),
                     })
                C.WorkflowDefinitions.Add(new WorkflowDefinition(code, code, entityType, "PendingApproval", WorkflowJson(permission)));

            Period = new TaTimecardPeriod(Le, "T31-KHOA", Today.AddDays(-20), Today, null);
            C.TaTimecardPeriods.Add(Period);
            C.SaveChanges();
            SignIn(HrUser);
        }

        public void Dispose() => C.Dispose();

        public static DateTime D(DateOnly d) => d.ToDateTime(TimeOnly.MinValue);
        public static string Version(byte[]? rowVersion) => Convert.ToBase64String(rowVersion ?? Array.Empty<byte>());

        /// <summary>Số lần lưu kể từ khi kỳ bị khóa.</summary>
        public int SavesAfterLock => _saves.Count;

        public void SignIn(User user) => _signedIn = user.Id;

        /// <summary>Khóa kỳ (đi đủ các bước như HR) rồi bắt đầu đếm lần lưu.</summary>
        public async Task LockAsync()
        {
            if (_lockMidWrite)
            {
                // Service đọc kỳ ở trạng thái trước khi khóa; kỳ bị khóa sau, trong kho dữ liệu (LockInTheStoreIfArmedAsync).
                foreach (var step in new[] { TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving })
                {
                    if (Period.Status == _statusBeforeLock) break;
                    Period.TransitionTo(step, null, HrUser.Id, DateTime.UtcNow);
                }
                await C.SaveChangesAsync();
                _armed = true;
                return;
            }
            foreach (var step in new[] { TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked })
                Period.TransitionTo(step, null, HrUser.Id, DateTime.UtcNow);
            await C.SaveChangesAsync();
            Period.IsLocked.Should().BeTrue();
            _saves.Counting = true;
        }

        /// <summary>Người khác khóa kỳ (DbContext riêng, cùng kho dữ liệu) — một lần, khi đã hẹn.</summary>
        private async Task LockInTheStoreIfArmedAsync()
        {
            if (!_armed || LockedMidWrite) return;
            LockedMidWrite = true;
            await using var other = new ShdOneErpDbContext(_options);
            var period = await other.TaTimecardPeriods.SingleAsync(p => p.Id == Period.Id);
            foreach (var step in new[] { TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked })
                if (TaTimecardPeriod.CanTransition(period.Status, step)) period.TransitionTo(step, null, HrUser.Id, DateTime.UtcNow);
            await other.SaveChangesAsync();
            period.IsLocked.Should().BeTrue();
            _saves.Counting = true;
        }

        private static string WorkflowJson(string permission) => $$"""
            {
                "version": 1, "initialState": "PendingApproval",
                "states": [
                    { "code": "PendingApproval", "name": "Chờ duyệt", "stateType": 1 },
                    { "code": "Approved", "name": "Đã duyệt", "stateType": 3 },
                    { "code": "Rejected", "name": "Từ chối", "stateType": 4 },
                    { "code": "Cancelled", "name": "Đã hủy", "stateType": 5 }
                ],
                "transitions": [
                    { "id": "approve", "fromState": "PendingApproval", "toState": "Approved", "action": "Approve", "requiredPermission": "{{permission}}", "targetStatus": 2, "requiresComment": false },
                    { "id": "reject", "fromState": "PendingApproval", "toState": "Rejected", "action": "Reject", "requiredPermission": "{{permission}}", "targetStatus": 3, "requiresComment": true }
                ]
            }
            """;

        private User AddUser(string name)
        {
            var user = new User($"{name}{Guid.NewGuid():N}"[..12], $"{name}@thu.local", "x", $"Người {name}");
            C.Users.Add(user);
            return user;
        }

        private Employee AddEmployee(string code, Guid userId, Guid? managerId)
        {
            var e = new Employee(code, Guid.NewGuid(), userId, Le, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", managerId,
                new DateTime(2024, 1, 1), "Active", false, 0, false, null);
            C.Employees.Add(e);
            return e;
        }

        // ---- Dữ liệu sẵn có trước khi khóa kỳ

        public TaAttendanceLog AddLog(DateOnly day)
        {
            var log = TaAttendanceLog.CreateManual(Employee.Id, Le, D(day).AddHours(8), HrUser.Id);
            C.TaAttendanceLogs.Add(log);
            C.SaveChanges();
            return log;
        }

        public TaDevice AddDevice()
        {
            var device = new TaDevice(Le, "ZK-T31", "Máy cổng", null, null);
            // Vừa "thấy" máy: lần đẩy trong phút này không ghi lại giờ thấy lần cuối (để bảng đếm đúng lần lưu của log).
            device.MarkSeen(DateTime.UtcNow, TimeSpan.FromMinutes(1));
            C.TaDevices.Add(device);
            C.SaveChanges();
            return device;
        }

        public TaScheduleAssignment AddAssignment(DateOnly from, DateOnly? to)
        {
            var assignment = new TaScheduleAssignment(TaScheduleScopeTypes.Employee, Employee.Id, Le, Week.Id, from, to, null, HrUser.Id);
            C.TaScheduleAssignments.Add(assignment);
            C.SaveChanges();
            return assignment;
        }

        public TaDailyOverride AddOverride(DateOnly day)
        {
            var change = new TaDailyOverride(Employee.Id, Le, day, Off.Id, TaDailyOverrideSources.Manual, "Đổi tay", HrUser.Id);
            C.TaDailyOverrides.Add(change);
            C.SaveChanges();
            return change;
        }

        public TaTimecardDay AddTimecardDay(DateOnly day)
        {
            var row = new TaTimecardDay(Employee.Id, day,
                new TaTimecardDayValues { LegalEntityId = Le, WorkingMinutes = 465, WorkingCardCount = 0.99m, RecognizedCardCount = 0.99m },
                Guid.NewGuid(), DateTime.UtcNow)
            {
                RowVersion = Guid.NewGuid().ToByteArray()[..8]
            };
            C.TaTimecardDays.Add(row);
            C.SaveChanges();
            return row;
        }

        public TaTimecardApproval AddUnitApproval()
        {
            var approval = new TaTimecardApproval(Period.Id, Guid.NewGuid());
            C.TaTimecardApprovals.Add(approval);
            C.SaveChanges();
            return approval;
        }

        public TaTimecardConfirmation AddConfirmation()
        {
            var confirmation = new TaTimecardConfirmation(Period.Id, Employee.Id);
            C.TaTimecardConfirmations.Add(confirmation);
            C.SaveChanges();
            return confirmation;
        }

        /// <summary>Đơn của nhân viên ở trạng thái cần (lập, gửi, duyệt bằng chính service) — trước khi kỳ bị khóa.</summary>
        public async Task<Guid> ArrangeAsync(RequestKind kind, RequestState state)
        {
            SignIn(EmployeeUser);
            var created = await kind.Create(this, state != RequestState.Draft, null);
            created.Success.Should().BeTrue($"{kind.HrController}: lập đơn để chuẩn bị phải thành công ({created.ErrorCode}: {created.Message})");
            if (state == RequestState.Approved)
            {
                SignIn(ManagerUser);
                var approved = await kind.Approve(this, created.Data);
                approved.Success.Should().BeTrue($"{kind.HrController}: duyệt đơn để chuẩn bị phải thành công ({approved.ErrorCode}: {approved.Message})");
            }
            SignIn(HrUser);
            return created.Data;
        }

        // ---- Tệp nhập

        public IUploadedFile LogFile(params DateOnly[] days)
            => new Upload("log.xlsx", StudentExcelPackageHelper.BuildXlsx(new StudentExcelPackageHelper.ExcelSheetInput("Log chấm công",
                new[] { TaLogsImportService.ColCode, TaLogsImportService.ColTime },
                days.Select(d => (IReadOnlyList<string?>)new[] { AttendanceCode, $"{d:dd/MM/yyyy} 08:00" }).ToList())));

        public IUploadedFile OverrideFile(DateOnly day)
            => new Upload("doi-ca.xlsx", StudentExcelPackageHelper.BuildXlsx(new StudentExcelPackageHelper.ExcelSheetInput("Đổi ca",
                new[] { TaDailyOverrideImportService.ColEmployee, TaDailyOverrideImportService.ColDate, TaDailyOverrideImportService.ColPattern, TaDailyOverrideImportService.ColReason },
                new List<IReadOnlyList<string?>> { new[] { Employee.EmployeeCode, $"{day:dd/MM/yyyy}", Off.Code, "Đổi ca" } })));

        public TaDailyOverrideImportRowsRequest OverrideRows(DateOnly day) => new()
        {
            Rows = { new TaDailyOverrideImportRowInput { EmployeeCode = Employee.EmployeeCode, WorkDate = $"{day:yyyy-MM-dd}", PatternCode = Off.Code, Reason = "Đổi ca" } }
        };

        public Task<Result<TaDevicePushResultDto>> Push(TaDevice device, params DateOnly[] days)
            => new TaLogsDevicePushService(C, TimeProvider.System, Guard).PushAsync(new TaAuthenticatedDevice(device.Id, Le), new TaDevicePushRequest
            {
                Logs = days.Select(d => new TaDevicePushLogDto { AttendanceCode = AttendanceCode, Time = $"{d:yyyy-MM-dd}T08:00" }).ToList()
            });

        // ---- Service đúng như DI dựng (bộ kiểm khóa kỳ mặc định trên cùng DbContext)

        public ITaCurrentEmployeeResolver EmployeeResolver() => new TaCurrentEmployeeResolver(C, CurrentUser.Object);
        public TaLogsWriteService Logs() => new(C, CurrentUser.Object, Permissions.Object, Guard);
        public TaLogsImportService LogImport() => new(C, CurrentUser.Object, Permissions.Object, Guard);
        public TaScheduleWriteService Schedule() => new(C, CurrentUser.Object, Permissions.Object);
        public TaDailyOverrideImportService OverrideImport() => new(C, CurrentUser.Object, Permissions.Object, Mock.Of<ITaScheduleReadService>());
        public TaTimecardOverrideService Overrides() => new(C, CurrentUser.Object, Permissions.Object, new TaPeriodLockGuard(C));
        public TaPeriodApprovalService Approvals() => new(C, CurrentUser.Object, Permissions.Object, Mock.Of<ITaUnitApprovalPolicy>(), Mock.Of<IWorkflowExecutionService>(), Guard);
        public TaPeriodConfirmationService Confirmations() => new(C, CurrentUser.Object, Permissions.Object, new TimerService(C), TimeProvider.System, Guard);

        private TaApprovalKernel Kernel() => new(C, CurrentUser.Object, Permissions.Object, EmployeeResolver(),
            new WorkflowExecutionService(C, CurrentUser.Object, Permissions.Object, new[] { new TaRequestWorkflowOwner() }), periodLock: Guard);

        private TaRequestAttachmentService Attachments(ITaApprovalKernel kernel)
            => new(C, CurrentUser.Object, kernel, Mock.Of<IDocumentStorageService>(), Mock.Of<ITaRequestAttachmentListReader>());

        public TaLeaveRequestService Leave()
        {
            var kernel = Kernel();
            return new TaLeaveRequestService(C, kernel, Attachments(kernel), new EveryDayOfficeHours());
        }

        public TaMissionRequestService Mission()
        {
            var kernel = Kernel();
            return new TaMissionRequestService(C, kernel, Attachments(kernel), new EveryDayOfficeHours());
        }

        public TaOtRequestService Ot() => new(C, Kernel());
        public TaExplanationService Explanation() => new(C, Kernel());
        public TaLateEarlyRequestService LateEarly() => new(C, Kernel());
    }
}
