using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>Cách người lập đơn công tác chọn thời gian: đơn vị của đơn, buổi (nửa ngày) hoặc giờ đã nhập (theo giờ).</summary>
public sealed record TaMissionIntervalSpec(string Unit, string? HalfDaySession, int? StartMinuteOfDay, int? EndMinuteOfDay);

/// <summary>
/// Sinh khoảng của đơn công tác — hàm thuần, không đọc DB.
///  - Cả ngày / nhiều ngày / nửa ngày: theo lịch đã resolve, dùng chung <see cref="TaRequestIntervalGenerator"/> với đơn nghỉ
///    (chỉ ngày làm việc có ca mới sinh khoảng; nửa ngày tách ở giờ nghỉ đầu tiên của ca).
///  - Theo giờ: ĐÚNG giờ đã nhập, không cắt theo ca — công tác có thể ngoài giờ làm hoặc vào ngày nghỉ.
///    Giờ kết thúc không lớn hơn giờ bắt đầu = kết thúc vào ngày kế tiếp.
/// </summary>
public static class TaMissionIntervalGenerator
{
    private const int MinutesPerDay = 1440;

    public static IReadOnlyList<TaRequestIntervalValues> Generate(TaMissionIntervalSpec spec, DateOnly fromDate, DateOnly toDate, IEnumerable<TaRequestScheduleDay> days)
    {
        switch (spec.Unit)
        {
            case TaMissionUnits.Hour:
                if (spec.StartMinuteOfDay is not { } start || spec.EndMinuteOfDay is not { } end || start == end) return Array.Empty<TaRequestIntervalValues>();
                if (end < start) end += MinutesPerDay;
                var midnight = fromDate.ToDateTime(TimeOnly.MinValue);
                return new[] { new TaRequestIntervalValues(fromDate, TaLeaveUnits.Hour, null, midnight.AddMinutes(start), midnight.AddMinutes(end), end - start, 0m) };
            case TaMissionUnits.HalfDay:
                return TaRequestIntervalGenerator.Generate(new TaRequestIntervalSpec(TaLeaveUnits.HalfDay, spec.HalfDaySession, null, null), InRange(days, fromDate, fromDate));
            case TaMissionUnits.Day:
                return TaRequestIntervalGenerator.Generate(new TaRequestIntervalSpec(TaLeaveUnits.Day, null, null, null), InRange(days, fromDate, fromDate));
            case TaMissionUnits.MultiDay:
                return TaRequestIntervalGenerator.Generate(new TaRequestIntervalSpec(TaLeaveUnits.Day, null, null, null), InRange(days, fromDate, toDate));
            default:
                throw new ArgumentException($"Đơn vị '{spec.Unit}' không hợp lệ.", nameof(spec));
        }
    }

    private static IEnumerable<TaRequestScheduleDay> InRange(IEnumerable<TaRequestScheduleDay> days, DateOnly from, DateOnly to)
        => days.Where(d => d.WorkDate >= from && d.WorkDate <= to);
}

/// <summary>
/// Đơn công tác / làm việc từ xa (TA_CORE_SPEC_V1 §3.4, gói TA-4, T22) — chỉ phần RIÊNG của loại đơn này: quy tắc trường
/// (chi phí ↔ loại tiền, nước ngoài ↔ quốc gia, địa điểm), sinh khoảng công tác, chồng lấn với đơn công tác khác của cùng
/// nhân viên. Gửi / duyệt / từ chối / hủy, kiểm quyền và lưu một transaction là việc của <see cref="ITaApprovalKernel"/>.
/// Duyệt và hủy-sau-duyệt phát sự kiện qua outbox; engine chưa đọc đơn công tác (T23).
/// </summary>
public class TaMissionRequestService : ITaMissionRequestService
{
    public const int MaxRangeDays = 366;

    private static readonly TaRequestTypeDescriptor Type = TaRequestTypes.Mission;

    private readonly IShdOneErpDbContext _context;
    private readonly ITaApprovalKernel _kernel;
    private readonly ITaRequestAttachmentService _attachments;
    private readonly ITaRequestScheduleReader _schedule;

    public TaMissionRequestService(IShdOneErpDbContext context, ITaApprovalKernel kernel, ITaRequestAttachmentService attachments, ITaRequestScheduleReader schedule)
    {
        _context = context;
        _kernel = kernel;
        _attachments = attachments;
        _schedule = schedule;
    }

    // ------------------------------------------------------------------ Lập đơn

    public Task<Result<TaMissionRequestResultDto>> CreateMineAsync(CreateMyTaMissionRequestRequest r, CancellationToken ct = default)
        => CreateAsync(r, TaRequestActor.Self, null, ct);

    public Task<Result<TaMissionRequestResultDto>> CreateForEmployeeAsync(CreateTaMissionRequestRequest r, CancellationToken ct = default)
        => CreateAsync(r, TaRequestActor.Hr, r.EmployeeId, ct);

    private async Task<Result<TaMissionRequestResultDto>> CreateAsync(CreateMyTaMissionRequestRequest r, TaRequestActor actor, Guid? employeeId, CancellationToken ct)
    {
        var owner = await _kernel.ResolveOwnerAsync(Type, actor, employeeId, ct);
        if (!owner.Success) return Fail(owner);

        var values = TaMissionRequest.Normalize(new TaMissionValues(r.MissionKind, r.Unit, DateOnly.FromDateTime(r.FromDate), DateOnly.FromDateTime(r.ToDate),
            r.Location, r.CountryCode, r.Purpose, r.EstimatedCost, r.CurrencyCode, r.ContactName, r.ContactPhone));
        if (TaMissionRequest.Check(values) is { } rule) return Fail(rule.Code, rule.Message);
        if (values.ToDate.DayNumber - values.FromDate.DayNumber + 1 > MaxRangeDays)
            return Fail("DATE_RANGE_TOO_LONG", $"Mỗi đơn tối đa {MaxRangeDays} ngày.");
        var spec = ParseSpec(values.Unit, r);
        if (!spec.Success) return Fail(spec);

        var attachmentIds = (r.AttachmentDocumentIds ?? new()).Where(id => id != Guid.Empty).Distinct().ToList();
        if (attachmentIds.Count > TaMissionRequest.MaxAttachments)
            return Fail("TOO_MANY_ATTACHMENTS", $"Mỗi đơn tối đa {TaMissionRequest.MaxAttachments} tệp đính kèm.");
        if (await _attachments.ValidateAsync(attachmentIds, owner.Data!.LegalEntityId, ct) is { } attachmentError) return Fail(attachmentError);

        var request = new TaMissionRequest(owner.Data.EmployeeId, owner.Data.LegalEntityId, values, attachmentIds, owner.Data.ActorUserId);
        var intervalError = await ApplyIntervalsAsync(request, spec.Data!, owner.Data.ActorUserId, ct);
        if (intervalError != null) return Fail(intervalError);

        Guid? approverUserId = null;
        if (r.Submit)
        {
            var routing = await _kernel.SubmitAsync(request, Type, actor, rowVersionBase64: null, token => CheckOverlapAsync(request, token), ct);
            if (!routing.Success) return Fail(routing);
            approverUserId = routing.Data!.ApproverUserId;
        }

        _context.TaMissionRequests.Add(request);
        var saved = await _kernel.SaveAsync(ct);
        if (!saved.Success) return Fail(saved);
        return Result<TaMissionRequestResultDto>.Ok(ToResult(request, approverUserId),
            r.Submit ? SubmittedMessage(approverUserId) : "Đã lưu đơn công tác ở dạng nháp. Đơn chưa được gửi duyệt.");
    }

    // ------------------------------------------------------------------ Gửi duyệt đơn nháp

    public async Task<Result<TaMissionRequestResultDto>> SubmitAsync(Guid id, TaRequestActor actor, TaRequestSubmitRequest r, CancellationToken ct = default)
    {
        var request = await _context.TaMissionRequests.Include(x => x.Intervals).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Fail("NOT_FOUND", "Không tìm thấy đơn công tác.");

        // Quy tắc riêng chạy SAU khi nhân duyệt đã kiểm quyền / phiên bản / trạng thái — người ngoài không dò được nội dung đơn.
        var routing = await _kernel.SubmitAsync(request, Type, actor, r.RowVersionBase64 ?? string.Empty, async token =>
        {
            // Lịch có thể đã đổi từ lúc lưu nháp: khoảng theo lịch được tính lại tại thời điểm gửi.
            var spec = await SpecOfAsync(request, token);
            return await ApplyIntervalsAsync(request, spec, request.UpdatedByUserId ?? request.CreatedByUserId, token)
                   ?? await CheckOverlapAsync(request, token);
        }, ct);
        if (!routing.Success) return Fail(routing);

        var saved = await _kernel.SaveAsync(ct);
        return saved.Success
            ? Result<TaMissionRequestResultDto>.Ok(ToResult(request, routing.Data!.ApproverUserId), SubmittedMessage(routing.Data.ApproverUserId))
            : Fail(saved);
    }

    // ------------------------------------------------------------------ Duyệt / từ chối / hủy

    public Task<Result> ApproveAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default) => DecideAsync(id, true, r, ct);

    public Task<Result> RejectAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default) => DecideAsync(id, false, r, ct);

    private async Task<Result> DecideAsync(Guid id, bool approve, TaRequestDecisionRequest r, CancellationToken ct)
    {
        var request = await _context.TaMissionRequests.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Result.Fail("NOT_FOUND", "Không tìm thấy đơn công tác.");
        var decided = await _kernel.DecideAsync(request, Type, approve, r, ct);
        if (!decided.Success) return decided;
        var saved = await _kernel.SaveAsync(ct);
        return saved.Success ? decided : saved;
    }

    public async Task<Result> CancelAsync(Guid id, TaRequestActor actor, TaRequestCancelRequest r, CancellationToken ct = default)
    {
        var request = await _context.TaMissionRequests.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Result.Fail("NOT_FOUND", "Không tìm thấy đơn công tác.");
        var cancelled = await _kernel.CancelAsync(request, Type, actor, r, ct);
        if (!cancelled.Success) return cancelled;
        var saved = await _kernel.SaveAsync(ct);
        return saved.Success ? cancelled : saved;
    }

    // ------------------------------------------------------------------ Quy tắc của đơn công tác

    /// <summary>Tính khoảng công tác (theo lịch đã resolve, hoặc đúng giờ đã nhập với đơn theo giờ) và gắn vào đơn.</summary>
    private async Task<Result?> ApplyIntervalsAsync(TaMissionRequest request, TaMissionIntervalSpec spec, Guid? userId, CancellationToken ct)
    {
        // Đơn theo giờ không phụ thuộc lịch → không cần đọc lịch.
        var days = spec.Unit == TaMissionUnits.Hour
            ? Array.Empty<TaRequestScheduleDay>()
            : await _schedule.GetDaysAsync(request.EmployeeId, request.FromDate, request.ToDate, ct);
        var intervals = TaMissionIntervalGenerator.Generate(spec, request.FromDate, request.ToDate, days);
        if (intervals.Count == 0)
            return Result.Fail("NO_WORKING_TIME", spec.Unit == TaMissionUnits.Hour
                ? "Công tác theo giờ phải có giờ bắt đầu và giờ kết thúc khác nhau."
                : "Khoảng ngày đã chọn không có ngày làm việc nào theo lịch (ngày nghỉ tuần, ngày lễ hoặc chưa gán lịch). Công tác vào ngày nghỉ hãy lập đơn theo giờ.");

        request.SetIntervals(intervals, userId);
        return null;
    }

    /// <summary>Chỉ kiểm khi gửi duyệt: không chồng giờ với đơn công tác khác đang chờ / đã duyệt của cùng nhân viên.</summary>
    private async Task<Result?> CheckOverlapAsync(TaMissionRequest request, CancellationToken ct)
    {
        // Ca qua đêm / công tác theo giờ qua nửa đêm có thể kéo sang ngày kế tiếp → nới mỗi đầu một ngày rồi so theo giờ.
        var from = request.FromDate.AddDays(-1);
        var to = request.ToDate.AddDays(1);
        var others = await _context.TaMissionRequests.AsNoTracking().Include(x => x.Intervals)
            .Where(x => x.EmployeeId == request.EmployeeId && x.Id != request.Id
                        && (x.Status == TaRequestStatuses.Submitted || x.Status == TaRequestStatuses.Approved)
                        && x.FromDate <= to && x.ToDate >= from)
            .ToListAsync(ct);
        foreach (var mine in request.Intervals)
        {
            var clash = others.SelectMany(o => o.Intervals).FirstOrDefault(i => i.Overlaps(mine.StartAt, mine.EndAt));
            if (clash != null)
                return Result.Fail("MISSION_OVERLAP", $"Ngày {mine.WorkDate:dd/MM/yyyy} đã có đơn công tác khác ({clash.StartAt:HH:mm}–{clash.EndAt:HH:mm}) đang chờ duyệt hoặc đã duyệt.");
        }
        return null;
    }

    // ------------------------------------------------------------------ Hỗ trợ

    private static Result<TaMissionIntervalSpec> ParseSpec(string unit, CreateMyTaMissionRequestRequest r)
    {
        switch (unit)
        {
            case TaMissionUnits.HalfDay:
                var session = r.HalfDaySession?.Trim().ToUpperInvariant();
                return session != null && TaHalfDaySessions.All.Contains(session)
                    ? Result<TaMissionIntervalSpec>.Ok(new TaMissionIntervalSpec(unit, session, null, null))
                    : Result<TaMissionIntervalSpec>.Fail("INVALID_HALF_DAY_SESSION", "Công tác nửa ngày phải chọn buổi sáng hoặc buổi chiều.");
            case TaMissionUnits.Hour:
                if (!TryParseTime(r.StartTime, out var start) || !TryParseTime(r.EndTime, out var end) || start == end)
                    return Result<TaMissionIntervalSpec>.Fail("INVALID_TIME_RANGE", "Công tác theo giờ phải có giờ bắt đầu và giờ kết thúc (HH:mm) khác nhau.");
                return Result<TaMissionIntervalSpec>.Ok(new TaMissionIntervalSpec(unit, null, start, end));
            default:
                return Result<TaMissionIntervalSpec>.Ok(new TaMissionIntervalSpec(unit, null, null, null));
        }
    }

    private static bool TryParseTime(string? value, out int minuteOfDay)
    {
        minuteOfDay = 0;
        if (!TimeOnly.TryParseExact(value?.Trim(), new[] { "HH:mm", "H:mm", "HH:mm:ss" }, CultureInfo.InvariantCulture, DateTimeStyles.None, out var time)) return false;
        minuteOfDay = time.Hour * 60 + time.Minute;
        return true;
    }

    /// <summary>
    /// Cách chọn thời gian của một đơn ĐÃ LƯU. Bảng khoảng công tác không có cột buổi (ghi chú S9), nên buổi của đơn nửa ngày
    /// được suy ra: buổi nào theo lịch hiện tại trùng nhiều giờ nhất với khoảng đã lưu.
    /// </summary>
    private async Task<TaMissionIntervalSpec> SpecOfAsync(TaMissionRequest request, CancellationToken ct)
    {
        var first = request.Intervals.OrderBy(i => i.StartAt).First();
        switch (request.Unit)
        {
            case TaMissionUnits.Hour:
                return new TaMissionIntervalSpec(request.Unit, null, first.StartAt.Hour * 60 + first.StartAt.Minute, first.EndAt.Hour * 60 + first.EndAt.Minute);
            case TaMissionUnits.HalfDay:
                var days = await _schedule.GetDaysAsync(request.EmployeeId, request.FromDate, request.FromDate, ct);
                long Shared(string session) => TaMissionIntervalGenerator
                    .Generate(new TaMissionIntervalSpec(request.Unit, session, null, null), request.FromDate, request.FromDate, days)
                    .Sum(i => Math.Max(0, (Min(i.EndAt, first.EndAt) - Max(i.StartAt, first.StartAt)).Ticks));
                return new TaMissionIntervalSpec(request.Unit,
                    Shared(TaHalfDaySessions.Afternoon) > Shared(TaHalfDaySessions.Morning) ? TaHalfDaySessions.Afternoon : TaHalfDaySessions.Morning, null, null);
            default:
                return new TaMissionIntervalSpec(request.Unit, null, null, null);
        }
    }

    private static DateTime Min(DateTime a, DateTime b) => a < b ? a : b;
    private static DateTime Max(DateTime a, DateTime b) => a > b ? a : b;

    private static string SubmittedMessage(Guid? approverUserId) => approverUserId.HasValue
        ? "Đã gửi đơn công tác tới quản lý trực tiếp."
        : "Đã gửi đơn công tác. Chưa xác định được quản lý trực tiếp có tài khoản nên đơn được chuyển cho Phòng Nhân sự duyệt.";

    private static TaMissionRequestResultDto ToResult(TaMissionRequest request, Guid? approverUserId) => new()
    {
        Id = request.Id,
        Status = request.Status,
        TotalMinutes = request.Intervals.Sum(i => i.Minutes),
        DayCount = request.Intervals.Select(i => i.WorkDate).Distinct().Count(),
        ApproverUserId = approverUserId
    };

    private static Result<TaMissionRequestResultDto> Fail(string code, string message) => Result<TaMissionRequestResultDto>.Fail(code, message);
    private static Result<TaMissionRequestResultDto> Fail(Result error) => Result<TaMissionRequestResultDto>.Fail(error.ErrorCode!, error.Message!);
}
