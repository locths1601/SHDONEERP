using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Đơn nghỉ (TA_CORE_SPEC_V1 §3.4, gói TA-4) — chỉ phần RIÊNG của loại đơn này: loại nghỉ và quy tắc của nó (đơn vị cho phép,
/// bắt buộc đính kèm, số ngày tối đa), sinh khoảng nghỉ từ lịch đã resolve, chồng lấn với đơn nghỉ khác của cùng nhân viên.
/// Gửi / duyệt / từ chối / hủy, kiểm quyền và lưu một transaction là việc của <see cref="ITaApprovalKernel"/>.
/// </summary>
public class TaLeaveRequestService : ITaLeaveRequestService
{
    /// <summary>Giới hạn kỹ thuật của một đơn (loại nghỉ có thể giới hạn chặt hơn bằng MaxDaysPerRequest).</summary>
    public const int MaxRangeDays = 366;

    private static readonly TaRequestTypeDescriptor Type = TaRequestTypes.Leave;

    private readonly IShdOneErpDbContext _context;
    private readonly ITaApprovalKernel _kernel;
    private readonly ITaRequestAttachmentService _attachments;
    private readonly ITaRequestScheduleReader _schedule;
    private readonly ITaLeaveBalanceGuard? _balance;

    /// <param name="balance">Cổng quỹ phép (T21, khu vực Balance) — DI luôn cấp; NULL chỉ khi dựng tay không kiểm quỹ.</param>
    public TaLeaveRequestService(IShdOneErpDbContext context, ITaApprovalKernel kernel, ITaRequestAttachmentService attachments, ITaRequestScheduleReader schedule,
        ITaLeaveBalanceGuard? balance = null)
    {
        _context = context;
        _kernel = kernel;
        _attachments = attachments;
        _schedule = schedule;
        _balance = balance;
    }

    // ------------------------------------------------------------------ Lập đơn

    public Task<Result<TaLeaveRequestResultDto>> CreateMineAsync(CreateMyTaLeaveRequestRequest r, CancellationToken ct = default)
        => CreateAsync(r, TaRequestActor.Self, null, false, ct);

    public Task<Result<TaLeaveRequestResultDto>> CreateForEmployeeAsync(CreateTaLeaveRequestRequest r, CancellationToken ct = default)
        => CreateAsync(r, TaRequestActor.Hr, r.EmployeeId, r.ApproveNow, ct);

    private async Task<Result<TaLeaveRequestResultDto>> CreateAsync(CreateMyTaLeaveRequestRequest r, TaRequestActor actor, Guid? employeeId, bool approveNow, CancellationToken ct)
    {
        var owner = await _kernel.ResolveOwnerAsync(Type, actor, employeeId, ct);
        if (!owner.Success) return Fail(owner);
        if (approveNow && !r.Submit) return Fail("APPROVE_NOW_REQUIRES_SUBMIT", "Muốn duyệt luôn thì đơn phải được gửi duyệt (không lưu nháp).");

        var spec = ParseSpec(r);
        if (!spec.Success) return Fail(spec);
        var from = DateOnly.FromDateTime(r.FromDate);
        var to = DateOnly.FromDateTime(r.ToDate);
        if (to < from) return Fail("INVALID_DATE_RANGE", "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        if (spec.Data!.Unit != TaLeaveUnits.Day && to != from)
            return Fail("SINGLE_DAY_REQUIRED", "Nghỉ nửa ngày hoặc theo giờ chỉ lập cho một ngày.");
        if (to.DayNumber - from.DayNumber + 1 > MaxRangeDays)
            return Fail("DATE_RANGE_TOO_LONG", $"Mỗi đơn tối đa {MaxRangeDays} ngày.");

        var leaveType = await _context.TaLeaveTypes.AsNoTracking().FirstOrDefaultAsync(t => t.Id == r.LeaveTypeId, ct);
        var typeError = CheckLeaveType(leaveType, owner.Data!.LegalEntityId, spec.Data.Unit);
        if (typeError != null) return Fail(typeError);

        var attachmentIds = (r.AttachmentDocumentIds ?? new()).Where(id => id != Guid.Empty).Distinct().ToList();
        if (attachmentIds.Count > TaLeaveRequest.MaxAttachments)
            return Fail("TOO_MANY_ATTACHMENTS", $"Mỗi đơn tối đa {TaLeaveRequest.MaxAttachments} tệp đính kèm.");
        if (await _attachments.ValidateAsync(attachmentIds, owner.Data.LegalEntityId, ct) is { } attachmentError) return Fail(attachmentError);

        var request = new TaLeaveRequest(owner.Data.EmployeeId, owner.Data.LegalEntityId, r.LeaveTypeId, from, to, r.Reason, attachmentIds, owner.Data.ActorUserId);
        var intervalError = await ApplyIntervalsAsync(request, leaveType!, spec.Data, owner.Data.ActorUserId, ct);
        if (intervalError != null) return Fail(intervalError);

        Guid? approverUserId = null;
        if (r.Submit)
        {
            var routing = await _kernel.SubmitAsync(request, Type, actor, rowVersionBase64: null, token => CheckBeforeSubmitAsync(request, leaveType!, token), ct);
            if (!routing.Success) return Fail(routing);
            approverUserId = routing.Data!.ApproverUserId;
        }

        _context.TaLeaveRequests.Add(request);
        var saved = await _kernel.SaveAsync(ct);
        if (!saved.Success) return Fail(saved);
        if (approveNow) return await ApproveRightAfterCreateAsync(request, approverUserId, ct);
        return Result<TaLeaveRequestResultDto>.Ok(ToResult(request, approverUserId),
            r.Submit ? SubmittedMessage(approverUserId) : "Đã lưu đơn nghỉ ở dạng nháp. Đơn chưa được gửi duyệt.");
    }

    /// <summary>
    /// Gán phép nhanh: đơn đã lập + gửi + lưu; duyệt bằng đúng <see cref="ApproveAsync"/> (quyền duyệt theo pháp nhân, không tự duyệt, kỳ khóa, nhiều cấp
    /// do kernel kiểm). Duyệt không được thì KHÔNG hủy đơn: trả thành công với trạng thái đã gửi kèm lý do.
    /// </summary>
    private async Task<Result<TaLeaveRequestResultDto>> ApproveRightAfterCreateAsync(TaLeaveRequest request, Guid? approverUserId, CancellationToken ct)
    {
        var decision = new TaRequestDecisionRequest { RowVersionBase64 = Convert.ToBase64String(request.RowVersion) };
        var approved = await ApproveAsync(request.Id, decision, ct);
        var dto = ToResult(request, approverUserId);
        if (!approved.Success)
        {
            dto.ApproveNowFailedReason = approved.Message;
            return Result<TaLeaveRequestResultDto>.Ok(dto, $"Đã lập và gửi đơn nghỉ nhưng chưa duyệt được: {approved.Message}");
        }
        return Result<TaLeaveRequestResultDto>.Ok(dto,
            request.Status == TaRequestStatuses.Approved ? "Đã gán phép và duyệt đơn nghỉ." : "Đã gửi đơn nghỉ; đơn đã qua một cấp duyệt và đang chờ cấp tiếp theo.");
    }

    // ------------------------------------------------------------------ Gửi duyệt đơn nháp

    public async Task<Result<TaLeaveRequestResultDto>> SubmitAsync(Guid id, TaRequestActor actor, TaRequestSubmitRequest r, CancellationToken ct = default)
    {
        var request = await _context.TaLeaveRequests.Include(x => x.Intervals).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Fail("NOT_FOUND", "Không tìm thấy đơn nghỉ.");

        // Quy tắc riêng chạy SAU khi nhân duyệt đã kiểm quyền / phiên bản / trạng thái — người ngoài không dò được nội dung đơn.
        var routing = await _kernel.SubmitAsync(request, Type, actor, r.RowVersionBase64 ?? string.Empty, async token =>
        {
            var leaveType = await _context.TaLeaveTypes.AsNoTracking().FirstOrDefaultAsync(t => t.Id == request.LeaveTypeId, token);
            var spec = SpecOf(request);
            // Lịch có thể đã đổi từ lúc lưu nháp: khoảng nghỉ được tính lại theo lịch tại thời điểm gửi.
            return CheckLeaveType(leaveType, request.LegalEntityId, spec.Unit)
                   ?? await ApplyIntervalsAsync(request, leaveType!, spec, request.UpdatedByUserId ?? request.CreatedByUserId, token)
                   ?? await CheckBeforeSubmitAsync(request, leaveType!, token);
        }, ct);
        if (!routing.Success) return Fail(routing);

        var saved = await _kernel.SaveAsync(ct);
        return saved.Success
            ? Result<TaLeaveRequestResultDto>.Ok(ToResult(request, routing.Data!.ApproverUserId), SubmittedMessage(routing.Data.ApproverUserId))
            : Fail(saved);
    }

    // ------------------------------------------------------------------ Duyệt / từ chối / hủy

    public Task<Result> ApproveAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default) => DecideAsync(id, true, r, ct);

    public Task<Result> RejectAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default) => DecideAsync(id, false, r, ct);

    private async Task<Result> DecideAsync(Guid id, bool approve, TaRequestDecisionRequest r, CancellationToken ct)
    {
        var request = await _context.TaLeaveRequests.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Result.Fail("NOT_FOUND", "Không tìm thấy đơn nghỉ.");
        var decided = await _kernel.DecideAsync(request, Type, approve, r, ct);
        if (!decided.Success) return decided;
        var saved = await _kernel.SaveAsync(ct);
        return saved.Success ? decided : saved;
    }

    public async Task<Result> CancelAsync(Guid id, TaRequestActor actor, TaRequestCancelRequest r, CancellationToken ct = default)
    {
        var request = await _context.TaLeaveRequests.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Result.Fail("NOT_FOUND", "Không tìm thấy đơn nghỉ.");
        var cancelled = await _kernel.CancelAsync(request, Type, actor, r, ct);
        if (!cancelled.Success) return cancelled;
        var saved = await _kernel.SaveAsync(ct);
        return saved.Success ? cancelled : saved;
    }

    // ------------------------------------------------------------------ Quy tắc của đơn nghỉ

    private static Result? CheckLeaveType(TaLeaveType? leaveType, Guid legalEntityId, string unit)
    {
        if (leaveType == null) return Result.Fail("REFERENCE_NOT_FOUND", "Loại nghỉ không tồn tại.");
        if (leaveType.LegalEntityId.HasValue && leaveType.LegalEntityId != legalEntityId)
            return Result.Fail("REFERENCE_SCOPE_MISMATCH", "Loại nghỉ này thuộc pháp nhân khác với nhân viên.");
        if (!leaveType.IsActive) return Result.Fail("REFERENCE_INACTIVE", $"Loại nghỉ {leaveType.Code} đã ngừng dùng.");
        var allowed = unit switch
        {
            TaLeaveUnits.Day => leaveType.AllowDay,
            TaLeaveUnits.HalfDay => leaveType.AllowHalfDay,
            _ => leaveType.AllowHour
        };
        return allowed ? null : Result.Fail("LEAVE_UNIT_NOT_ALLOWED", $"Loại nghỉ {leaveType.Name} không cho nghỉ {UnitLabel(unit)}.");
    }

    /// <summary>Tính khoảng nghỉ theo lịch đã resolve của nhân viên và gắn vào đơn; kiểm số ngày tối đa của loại nghỉ.</summary>
    private async Task<Result?> ApplyIntervalsAsync(TaLeaveRequest request, TaLeaveType leaveType, TaRequestIntervalSpec spec, Guid? userId, CancellationToken ct)
    {
        var days = await _schedule.GetDaysAsync(request.EmployeeId, request.FromDate, request.ToDate, ct);
        var intervals = TaRequestIntervalGenerator.Generate(spec, days);
        if (intervals.Count == 0)
            return Result.Fail("NO_WORKING_TIME", spec.Unit == TaLeaveUnits.Day
                ? "Khoảng ngày đã chọn không có ngày làm việc nào theo lịch (ngày nghỉ tuần, ngày lễ hoặc chưa gán lịch)."
                : "Thời gian đã chọn không nằm trong giờ làm việc của ca ngày đó.");

        var totalDays = Math.Round(intervals.Sum(i => i.Days), 3, MidpointRounding.AwayFromZero);
        if (leaveType.MaxDaysPerRequest is { } max && totalDays > max)
            return Result.Fail("MAX_DAYS_EXCEEDED", $"Loại nghỉ {leaveType.Name} cho tối đa {max:0.###} ngày mỗi đơn; đơn này là {totalDays:0.###} ngày.");

        request.SetIntervals(intervals, userId);
        return null;
    }

    /// <summary>Chỉ kiểm khi gửi duyệt (đơn nháp chưa cần đủ): bắt buộc đính kèm và chồng lấn với đơn nghỉ khác đang chờ / đã duyệt.</summary>
    private async Task<Result?> CheckBeforeSubmitAsync(TaLeaveRequest request, TaLeaveType leaveType, CancellationToken ct)
    {
        if (leaveType.RequiresAttachment && request.GetAttachmentDocumentIds().Count == 0)
            return Result.Fail("ATTACHMENT_REQUIRED", $"Loại nghỉ {leaveType.Name} bắt buộc có tệp đính kèm.");

        // Ca qua đêm có thể kéo sang ngày kế tiếp → nới mỗi đầu một ngày rồi so theo giờ của từng khoảng.
        var from = request.FromDate.AddDays(-1);
        var to = request.ToDate.AddDays(1);
        var others = await _context.TaLeaveRequests.AsNoTracking().Include(x => x.Intervals)
            .Where(x => x.EmployeeId == request.EmployeeId && x.Id != request.Id
                        && (x.Status == TaRequestStatuses.Submitted || x.Status == TaRequestStatuses.Approved)
                        && x.FromDate <= to && x.ToDate >= from)
            .ToListAsync(ct);
        foreach (var mine in request.Intervals)
        {
            var clash = others.SelectMany(o => o.Intervals).FirstOrDefault(i => i.Overlaps(mine.StartAt, mine.EndAt));
            if (clash != null)
                return Result.Fail("LEAVE_OVERLAP", $"Ngày {mine.WorkDate:dd/MM/yyyy} đã có đơn nghỉ khác ({clash.StartAt:HH:mm}–{clash.EndAt:HH:mm}) đang chờ duyệt hoặc đã duyệt.");
        }
        // Quỹ phép: loại nghỉ có trừ quỹ thì đơn không được vượt số còn lại (đơn chờ duyệt giữ chỗ) — T21.
        return _balance == null ? null : await _balance.CheckAsync(request, leaveType, ct);
    }

    // ------------------------------------------------------------------ Hỗ trợ

    private static Result<TaRequestIntervalSpec> ParseSpec(CreateMyTaLeaveRequestRequest r)
    {
        var unit = r.Unit?.Trim() ?? string.Empty;
        switch (unit)
        {
            case TaLeaveUnits.Day:
                return Result<TaRequestIntervalSpec>.Ok(new TaRequestIntervalSpec(unit, null, null, null));
            case TaLeaveUnits.HalfDay:
                var session = r.HalfDaySession?.Trim().ToUpperInvariant();
                return session != null && TaHalfDaySessions.All.Contains(session)
                    ? Result<TaRequestIntervalSpec>.Ok(new TaRequestIntervalSpec(unit, session, null, null))
                    : Result<TaRequestIntervalSpec>.Fail("INVALID_HALF_DAY_SESSION", "Nghỉ nửa ngày phải chọn buổi sáng hoặc buổi chiều.");
            case TaLeaveUnits.Hour:
                if (!TryParseTime(r.StartTime, out var start) || !TryParseTime(r.EndTime, out var end) || start == end)
                    return Result<TaRequestIntervalSpec>.Fail("INVALID_TIME_RANGE", "Nghỉ theo giờ phải có giờ bắt đầu và giờ kết thúc (HH:mm) khác nhau.");
                return Result<TaRequestIntervalSpec>.Ok(new TaRequestIntervalSpec(unit, null, start, end));
            default:
                return Result<TaRequestIntervalSpec>.Fail("INVALID_LEAVE_UNIT", "Đơn vị nghỉ phải là cả ngày, nửa ngày hoặc theo giờ.");
        }
    }

    private static bool TryParseTime(string? value, out int minuteOfDay)
    {
        minuteOfDay = 0;
        if (!TimeOnly.TryParseExact(value?.Trim(), new[] { "HH:mm", "H:mm", "HH:mm:ss" }, CultureInfo.InvariantCulture, DateTimeStyles.None, out var time)) return false;
        minuteOfDay = time.Hour * 60 + time.Minute;
        return true;
    }

    /// <summary>Cách chọn khoảng của một đơn đã lưu (đơn vị nằm trên các dòng khoảng nghỉ).</summary>
    private static TaRequestIntervalSpec SpecOf(TaLeaveRequest request)
    {
        var first = request.Intervals.OrderBy(i => i.StartAt).First();
        if (first.Unit != TaLeaveUnits.Hour) return new TaRequestIntervalSpec(first.Unit, first.HalfDaySession, null, null);
        var last = request.Intervals.OrderBy(i => i.EndAt).Last();
        return new TaRequestIntervalSpec(first.Unit, null, first.StartAt.Hour * 60 + first.StartAt.Minute, last.EndAt.Hour * 60 + last.EndAt.Minute);
    }

    private static string UnitLabel(string unit) => unit switch
    {
        TaLeaveUnits.Day => "cả ngày",
        TaLeaveUnits.HalfDay => "nửa ngày",
        _ => "theo giờ"
    };

    private static string SubmittedMessage(Guid? approverUserId) => approverUserId.HasValue
        ? "Đã gửi đơn nghỉ tới quản lý trực tiếp."
        : "Đã gửi đơn nghỉ. Chưa xác định được quản lý trực tiếp có tài khoản nên đơn được chuyển cho Phòng Nhân sự duyệt.";

    private static TaLeaveRequestResultDto ToResult(TaLeaveRequest request, Guid? approverUserId) => new()
    {
        Id = request.Id,
        Status = request.Status,
        TotalMinutes = request.TotalMinutes,
        TotalDays = request.TotalDays,
        ApproverUserId = approverUserId
    };

    private static Result<TaLeaveRequestResultDto> Fail(string code, string message) => Result<TaLeaveRequestResultDto>.Fail(code, message);
    private static Result<TaLeaveRequestResultDto> Fail(Result error) => Result<TaLeaveRequestResultDto>.Fail(error.ErrorCode!, error.Message!);
}
