using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Application.Modules.Ta.Validators;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Đơn giải trình công (TA_CORE_SPEC_V1 §3.4, gói TA-4, T28) — chỉ phần RIÊNG của loại đơn này:
///  - nhân viên quên chấm vào / ra / cả hai của một ngày ĐÃ tới và đề xuất giờ (giờ ra có thể sang ngày kế tiếp);
///  - không trùng với đơn giải trình khác đang chờ / đã duyệt cùng ngày, cùng phía (vào / ra);
///  - DUYỆT: mỗi giờ đề xuất thành một log nguồn <c>Explanation</c> gắn với đơn, thêm vào DbContext rồi lưu MỘT lần cùng với
///    trạng thái đơn và quy trình (một transaction). Giờ đã có log còn hiệu lực đúng phút đó thì không tạo thêm (index
///    <see cref="TaAttendanceLog.ActiveMinuteIndexName"/>); lần ghi đồng thời thắng index → cả lần duyệt không được lưu;
///  - HỦY đơn đã duyệt: hủy (void) đúng các log còn hiệu lực có <c>ExplanationId</c> = đơn này, lý do tự động, cùng lần lưu.
/// Log được tạo / hủy qua factory và hàm <c>Void</c> của <see cref="TaAttendanceLog"/> nên tự phát
/// <c>TaAttendanceLogChangedEvent</c> vào outbox như log của khu vực log (T05) và bảng công được tính lại (T18).
/// Không cần quyền <c>ta.log.*</c>: người duyệt đơn quyết định log, quyền là quyền của loại đơn (kiểm ở nhân duyệt).
/// Gửi / duyệt / từ chối / hủy, kiểm quyền và lưu là việc của <see cref="ITaApprovalKernel"/>.
/// </summary>
public class TaExplanationService : ITaExplanationService
{
    private static readonly TaRequestTypeDescriptor Type = TaRequestTypes.Explanation;

    private readonly IShdOneErpDbContext _context;
    private readonly ITaApprovalKernel _kernel;

    public TaExplanationService(IShdOneErpDbContext context, ITaApprovalKernel kernel)
    {
        _context = context;
        _kernel = kernel;
    }

    // ------------------------------------------------------------------ Lập đơn

    public Task<Result<TaExplanationResultDto>> CreateMineAsync(CreateMyTaExplanationRequest r, CancellationToken ct = default)
        => CreateAsync(r, TaRequestActor.Self, null, ct);

    public Task<Result<TaExplanationResultDto>> CreateForEmployeeAsync(CreateTaExplanationRequest r, CancellationToken ct = default)
        => CreateAsync(r, TaRequestActor.Hr, r.EmployeeId, ct);

    private async Task<Result<TaExplanationResultDto>> CreateAsync(CreateMyTaExplanationRequest r, TaRequestActor actor, Guid? employeeId, CancellationToken ct)
    {
        var owner = await _kernel.ResolveOwnerAsync(Type, actor, employeeId, ct);
        if (!owner.Success) return Fail(owner);

        var parsed = Parse(r);
        if (!parsed.Success) return Fail(parsed);

        var request = new TaAttendanceExplanation(owner.Data!.EmployeeId, owner.Data.LegalEntityId, parsed.Data!, owner.Data.ActorUserId);

        Guid? approverUserId = null;
        if (r.Submit)
        {
            var routing = await _kernel.SubmitAsync(request, Type, actor, rowVersionBase64: null, token => CheckOverlapAsync(request, token), ct);
            if (!routing.Success) return Fail(routing);
            approverUserId = routing.Data!.ApproverUserId;
        }

        _context.TaAttendanceExplanations.Add(request);
        var saved = await _kernel.SaveAsync(ct);
        if (!saved.Success) return Fail(saved);
        return Result<TaExplanationResultDto>.Ok(ToResult(request, approverUserId),
            r.Submit ? SubmittedMessage(approverUserId) : "Đã lưu đơn giải trình ở dạng nháp. Đơn chưa được gửi duyệt.");
    }

    // ------------------------------------------------------------------ Gửi duyệt đơn nháp

    public async Task<Result<TaExplanationResultDto>> SubmitAsync(Guid id, TaRequestActor actor, TaRequestSubmitRequest r, CancellationToken ct = default)
    {
        var request = await _context.TaAttendanceExplanations.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Fail("NOT_FOUND", "Không tìm thấy đơn giải trình.");

        var routing = await _kernel.SubmitAsync(request, Type, actor, r.RowVersionBase64 ?? string.Empty, token => CheckOverlapAsync(request, token), ct);
        if (!routing.Success) return Fail(routing);

        var saved = await _kernel.SaveAsync(ct);
        return saved.Success
            ? Result<TaExplanationResultDto>.Ok(ToResult(request, routing.Data!.ApproverUserId), SubmittedMessage(routing.Data.ApproverUserId))
            : Fail(saved);
    }

    // ------------------------------------------------------------------ Duyệt → log

    public async Task<Result> ApproveAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default)
    {
        var request = await _context.TaAttendanceExplanations.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Result.Fail("NOT_FOUND", "Không tìm thấy đơn giải trình.");

        var decided = await _kernel.DecideAsync(request, Type, approve: true, r, ct);
        if (!decided.Success) return decided;

        // Giờ nào nhân viên đã có log còn hiệu lực đúng phút đó (vd. máy chấm công gửi muộn) thì không tạo log thứ hai.
        var times = request.ProposedTimes();
        var existing = await _context.TaAttendanceLogs.AsNoTracking()
            .Where(l => l.EmployeeId == request.EmployeeId && l.Status == TaLogStatuses.Active && times.Contains(l.LogTime))
            .Select(l => l.LogTime)
            .ToListAsync(ct);
        var created = 0;
        foreach (var time in times.Where(t => !existing.Contains(t)))
        {
            _context.TaAttendanceLogs.Add(TaAttendanceLog.CreateFromExplanation(request.EmployeeId, request.LegalEntityId, time, request.Id, request.DecidedByUserId));
            created++;
        }

        try
        {
            var saved = await _kernel.SaveAsync(ct);
            if (!saved.Success) return saved;
        }
        catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex))
        {
            // Một lần ghi log khác (máy chấm công, HR nhập tay) vừa chiếm đúng phút đó: cả lần duyệt không được lưu.
            return Result.Fail("CONCURRENCY_CONFLICT", "Nhân viên vừa có thêm log chấm công trùng giờ đề xuất. Vui lòng tải lại và duyệt lại — giờ đã có log sẽ không bị tạo trùng.");
        }

        var skipped = times.Count - created;
        return Result.Ok(skipped == 0
            ? $"{decided.Message} Đã tạo {created} log chấm công từ đơn."
            : $"{decided.Message} Đã tạo {created} log chấm công từ đơn; {skipped} giờ đề xuất đã có log nên không tạo thêm.");
    }

    public async Task<Result> RejectAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default)
    {
        var request = await _context.TaAttendanceExplanations.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Result.Fail("NOT_FOUND", "Không tìm thấy đơn giải trình.");
        var decided = await _kernel.DecideAsync(request, Type, approve: false, r, ct);
        if (!decided.Success) return decided;
        var saved = await _kernel.SaveAsync(ct);
        return saved.Success ? decided : saved;
    }

    // ------------------------------------------------------------------ Hủy → hủy log của đơn

    public async Task<Result> CancelAsync(Guid id, TaRequestActor actor, TaRequestCancelRequest r, CancellationToken ct = default)
    {
        var request = await _context.TaAttendanceExplanations.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Result.Fail("NOT_FOUND", "Không tìm thấy đơn giải trình.");

        var wasApproved = request.Status == TaRequestStatuses.Approved;
        var cancelled = await _kernel.CancelAsync(request, Type, actor, r, ct);
        if (!cancelled.Success) return cancelled;

        if (wasApproved)
        {
            // Chỉ log do CHÍNH đơn này tạo và còn hiệu lực; log HR đã hủy tay giữ nguyên lý do cũ.
            var logs = await _context.TaAttendanceLogs
                .Where(l => l.ExplanationId == request.Id && l.Status == TaLogStatuses.Active)
                .ToListAsync(ct);
            var reason = request.AutoVoidReason();
            foreach (var log in logs) log.Void(reason, request.DecidedByUserId);
        }

        var saved = await _kernel.SaveAsync(ct);
        return saved.Success ? cancelled : saved;
    }

    // ------------------------------------------------------------------ Quy tắc của đơn giải trình

    /// <summary>
    /// Đọc giờ "HH:mm" thành giờ của ngày giải trình (giờ ra + 1 ngày khi chọn "ra ngày hôm sau"), chuẩn hóa và kiểm như CHECK;
    /// ngày chưa tới thì chưa có gì để giải trình.
    /// </summary>
    private static Result<TaExplanationValues> Parse(CreateMyTaExplanationRequest r)
    {
        var workDate = DateOnly.FromDateTime(r.WorkDate);
        // TBD – default applied: ticket không nêu; như log nhập tay (LOG_TIME_IN_FUTURE) — ngày chưa tới không có log để thiếu.
        if (workDate > TaClock.Today())
            return FieldFail<TaExplanationValues>("WORK_DATE_IN_FUTURE", "workDate", "Chỉ giải trình được ngày đã qua hoặc hôm nay.");

        var type = r.MissingType?.Trim() ?? string.Empty;
        var midnight = workDate.ToDateTime(TimeOnly.MinValue);
        DateTime? proposedIn = null, proposedOut = null;
        if (TaExplanationMissingTypes.HasIn(type))
        {
            var minutes = TaOtRequestRules.ParseTime(r.ProposedInTime);
            if (minutes == null) return FieldFail<TaExplanationValues>("INVALID_TIME", "proposedInTime", "Phải nhập giờ vào đề xuất (HH:mm).");
            proposedIn = midnight.AddMinutes(minutes.Value);
        }
        if (TaExplanationMissingTypes.HasOut(type))
        {
            var minutes = TaOtRequestRules.ParseTime(r.ProposedOutTime);
            if (minutes == null) return FieldFail<TaExplanationValues>("INVALID_TIME", "proposedOutTime", "Phải nhập giờ ra đề xuất (HH:mm).");
            proposedOut = midnight.AddMinutes(minutes.Value + (r.OutNextDay ? 1440 : 0));
        }

        var values = TaAttendanceExplanation.Normalize(new TaExplanationValues(workDate, type, proposedIn, proposedOut, r.Reason));
        return TaAttendanceExplanation.Check(values) is { } rule
            ? FieldFail<TaExplanationValues>(rule.Code, rule.Field, rule.Message)
            : Result<TaExplanationValues>.Ok(values);
    }

    /// <summary>Chỉ kiểm khi gửi duyệt: không trùng ngày + phía với đơn giải trình khác đang chờ / đã duyệt của cùng nhân viên.</summary>
    private async Task<Result?> CheckOverlapAsync(TaAttendanceExplanation request, CancellationToken ct)
    {
        var others = await _context.TaAttendanceExplanations.AsNoTracking()
            .Where(x => x.EmployeeId == request.EmployeeId && x.Id != request.Id && x.WorkDate == request.WorkDate
                        && (x.Status == TaRequestStatuses.Submitted || x.Status == TaRequestStatuses.Approved))
            .ToListAsync(ct);
        return others.Any(request.Clashes)
            ? Result.Fail("EXPLANATION_OVERLAP", $"Đã có đơn giải trình khác ngày {request.WorkDate:dd/MM/yyyy} cho cùng lần chấm đang chờ duyệt hoặc đã duyệt.")
            : null;
    }

    // ------------------------------------------------------------------ Hỗ trợ

    private static string SubmittedMessage(Guid? approverUserId)
        => approverUserId.HasValue
            ? "Đã gửi đơn giải trình tới quản lý trực tiếp."
            : "Đã gửi đơn giải trình. Chưa xác định được quản lý trực tiếp có tài khoản nên đơn được chuyển cho Phòng Nhân sự duyệt.";

    private static TaExplanationResultDto ToResult(TaAttendanceExplanation request, Guid? approverUserId) => new()
    {
        Id = request.Id,
        Status = request.Status,
        ApproverUserId = approverUserId
    };

    private static Result<T> FieldFail<T>(string code, string field, string message)
        => Result<T>.Fail(code, message, new List<ErrorDetail> { new(field, message) });

    private static Result<TaExplanationResultDto> Fail(string code, string message) => Result<TaExplanationResultDto>.Fail(code, message);
    private static Result<TaExplanationResultDto> Fail(Result error) => Result<TaExplanationResultDto>.Fail(error.ErrorCode!, error.Message!, error.Details);
}
