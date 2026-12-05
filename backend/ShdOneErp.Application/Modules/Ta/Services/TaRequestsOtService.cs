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
/// Đơn làm thêm giờ (TA_CORE_SPEC_V1 §3.4, TA-DEC-09, gói TA-4, T24) — chỉ phần RIÊNG của loại đơn này:
///  - theo khoảng giờ (giờ kết thúc ≤ giờ bắt đầu = qua nửa đêm) hoặc theo số giờ trước / giữa / sau giờ làm;
///  - trả lương hoặc nghỉ bù — nghỉ bù chỉ khi pháp nhân của nhân viên bật <c>CompOffEnabled</c>;
///  - đăng ký sau ngày làm thêm chỉ trong hạn <c>OtLateRegistrationDays</c>, đơn được gắn cờ và vẫn phải duyệt;
///  - không chồng với đơn OT khác đang chờ / đã duyệt của cùng nhân viên.
/// Không kiểm ca của ngày (Q-OT-2: ngày không có ca cho 0 phút OT tới khi HR gán ca) và không chặn trần OT (Q-OT-3).
/// Gửi / duyệt / từ chối / hủy, kiểm quyền và lưu một transaction là việc của <see cref="ITaApprovalKernel"/>.
/// Engine chưa đọc đơn OT (T25); quy đổi nghỉ bù × hệ số OT là việc của T25 / T26.
/// </summary>
public class TaOtRequestService : ITaOtRequestService
{
    private static readonly TaRequestTypeDescriptor Type = TaRequestTypes.Ot;

    private readonly IShdOneErpDbContext _context;
    private readonly ITaApprovalKernel _kernel;

    public TaOtRequestService(IShdOneErpDbContext context, ITaApprovalKernel kernel)
    {
        _context = context;
        _kernel = kernel;
    }

    // ------------------------------------------------------------------ Lập đơn

    public Task<Result<TaOtRequestResultDto>> CreateMineAsync(CreateMyTaOtRequestRequest r, CancellationToken ct = default)
        => CreateAsync(r, TaRequestActor.Self, null, ct);

    public Task<Result<TaOtRequestResultDto>> CreateForEmployeeAsync(CreateTaOtRequestRequest r, CancellationToken ct = default)
        => CreateAsync(r, TaRequestActor.Hr, r.EmployeeId, ct);

    private async Task<Result<TaOtRequestResultDto>> CreateAsync(CreateMyTaOtRequestRequest r, TaRequestActor actor, Guid? employeeId, CancellationToken ct)
    {
        var owner = await _kernel.ResolveOwnerAsync(Type, actor, employeeId, ct);
        if (!owner.Success) return Fail(owner);

        var parsed = Parse(r);
        if (!parsed.Success) return Fail(parsed);
        var values = parsed.Data!;

        var settingError = await CheckSettingsAsync(owner.Data!.LegalEntityId, values.WorkDate, values.Compensation, ct);
        if (settingError != null) return Fail(settingError);

        var request = new TaOtRequest(owner.Data.EmployeeId, owner.Data.LegalEntityId, values, IsLate(values.WorkDate), owner.Data.ActorUserId);

        Guid? approverUserId = null;
        if (r.Submit)
        {
            var routing = await _kernel.SubmitAsync(request, Type, actor, rowVersionBase64: null, token => CheckOverlapAsync(request, token), ct);
            if (!routing.Success) return Fail(routing);
            approverUserId = routing.Data!.ApproverUserId;
        }

        _context.TaOtRequests.Add(request);
        var saved = await _kernel.SaveAsync(ct);
        if (!saved.Success) return Fail(saved);
        return Result<TaOtRequestResultDto>.Ok(ToResult(request, approverUserId),
            r.Submit ? SubmittedMessage(request, approverUserId) : "Đã lưu đơn làm thêm giờ ở dạng nháp. Đơn chưa được gửi duyệt.");
    }

    // ------------------------------------------------------------------ Gửi duyệt đơn nháp

    public async Task<Result<TaOtRequestResultDto>> SubmitAsync(Guid id, TaRequestActor actor, TaRequestSubmitRequest r, CancellationToken ct = default)
    {
        var request = await _context.TaOtRequests.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Fail("NOT_FOUND", "Không tìm thấy đơn làm thêm giờ.");

        // Quy tắc riêng chạy SAU khi nhân duyệt đã kiểm quyền / phiên bản / trạng thái. Cài đặt và "hôm nay" có thể đã khác lúc
        // lưu nháp: nghỉ bù và hạn đăng ký bổ sung được kiểm lại, cờ đăng ký bổ sung tính lại tại lúc gửi.
        var routing = await _kernel.SubmitAsync(request, Type, actor, r.RowVersionBase64 ?? string.Empty, async token =>
        {
            if (await CheckSettingsAsync(request.LegalEntityId, request.WorkDate, request.Compensation, token) is { } settingError) return settingError;
            request.SetLateRegistration(IsLate(request.WorkDate), request.UpdatedByUserId ?? request.CreatedByUserId);
            return await CheckOverlapAsync(request, token);
        }, ct);
        if (!routing.Success) return Fail(routing);

        var saved = await _kernel.SaveAsync(ct);
        return saved.Success
            ? Result<TaOtRequestResultDto>.Ok(ToResult(request, routing.Data!.ApproverUserId), SubmittedMessage(request, routing.Data.ApproverUserId))
            : Fail(saved);
    }

    // ------------------------------------------------------------------ Duyệt / từ chối / hủy

    public Task<Result> ApproveAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default) => DecideAsync(id, true, r, ct);

    public Task<Result> RejectAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default) => DecideAsync(id, false, r, ct);

    private async Task<Result> DecideAsync(Guid id, bool approve, TaRequestDecisionRequest r, CancellationToken ct)
    {
        var request = await _context.TaOtRequests.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Result.Fail("NOT_FOUND", "Không tìm thấy đơn làm thêm giờ.");
        var decided = await _kernel.DecideAsync(request, Type, approve, r, ct);
        if (!decided.Success) return decided;
        var saved = await _kernel.SaveAsync(ct);
        return saved.Success ? decided : saved;
    }

    public async Task<Result> CancelAsync(Guid id, TaRequestActor actor, TaRequestCancelRequest r, CancellationToken ct = default)
    {
        var request = await _context.TaOtRequests.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Result.Fail("NOT_FOUND", "Không tìm thấy đơn làm thêm giờ.");
        var cancelled = await _kernel.CancelAsync(request, Type, actor, r, ct);
        if (!cancelled.Success) return cancelled;
        var saved = await _kernel.SaveAsync(ct);
        return saved.Success ? cancelled : saved;
    }

    // ------------------------------------------------------------------ Quy tắc của đơn OT

    /// <summary>Đọc giờ "HH:mm" thành giờ của ngày làm thêm (kết thúc ≤ bắt đầu = ngày kế tiếp) rồi chuẩn hóa và kiểm như CHECK.</summary>
    private static Result<TaOtValues> Parse(CreateMyTaOtRequestRequest r)
    {
        var workDate = DateOnly.FromDateTime(r.WorkDate);
        var mode = r.Mode?.Trim() ?? string.Empty;
        DateTime? startAt = null, endAt = null;
        if (mode == TaOtModes.TimeRange)
        {
            var start = TaOtRequestRules.ParseTime(r.StartTime);
            if (start == null) return FieldFail<TaOtValues>("INVALID_TIME", "startTime", "Phải nhập giờ bắt đầu làm thêm (HH:mm).");
            var end = TaOtRequestRules.ParseTime(r.EndTime);
            if (end == null) return FieldFail<TaOtValues>("INVALID_TIME", "endTime", "Phải nhập giờ kết thúc làm thêm (HH:mm).");
            var midnight = workDate.ToDateTime(TimeOnly.MinValue);
            startAt = midnight.AddMinutes(start.Value);
            endAt = midnight.AddMinutes(end.Value < start.Value ? end.Value + 1440 : end.Value);
        }

        var values = TaOtRequest.Normalize(new TaOtValues(workDate, mode, startAt, endAt, r.BeforeNonOtHours, r.CenterNonOtHours, r.AfterNonOtHours,
            r.Compensation, r.Reason));
        return TaOtRequest.Check(values) is { } rule
            ? FieldFail<TaOtValues>(rule.Code, rule.Field, rule.Message)
            : Result<TaOtValues>.Ok(values);
    }

    /// <summary>
    /// Cài đặt của pháp nhân của nhân viên (không có bản ghi = mặc định: không nghỉ bù, không đăng ký bổ sung):
    /// nghỉ bù chỉ khi đã bật; ngày làm thêm không sớm hơn hôm nay − <c>OtLateRegistrationDays</c> (TA-DEC-09).
    /// Hạn này áp dụng cả khi HR lập thay. Kỳ công đã khóa sẽ do T31 chặn.
    /// </summary>
    private async Task<Result?> CheckSettingsAsync(Guid legalEntityId, DateOnly workDate, string compensation, CancellationToken ct)
    {
        var setting = await _context.TaLegalEntitySettings.AsNoTracking()
            .Where(s => s.LegalEntityId == legalEntityId)
            .Select(s => new { s.CompOffEnabled, s.OtLateRegistrationDays })
            .FirstOrDefaultAsync(ct);

        if (compensation == TaOtCompensations.CompOff && setting?.CompOffEnabled != true)
            return FieldFail("COMP_OFF_DISABLED", "compensation", "Pháp nhân của nhân viên chưa bật nghỉ bù — chỉ chọn được trả lương.");

        var days = setting?.OtLateRegistrationDays ?? 0;
        var earliest = TaClock.Today().AddDays(-days);
        if (workDate < earliest)
            return FieldFail("OT_LATE_REGISTRATION_EXPIRED", "workDate", days == 0
                ? "Làm thêm giờ phải đăng ký trước hoặc trong ngày làm thêm."
                : $"Chỉ được đăng ký bổ sung làm thêm giờ trong {days} ngày sau ngày làm thêm (từ {earliest:dd/MM/yyyy}).");
        return null;
    }

    private static bool IsLate(DateOnly workDate) => workDate < TaClock.Today();

    /// <summary>Chỉ kiểm khi gửi duyệt: không chồng với đơn OT khác đang chờ / đã duyệt của cùng nhân viên.</summary>
    private async Task<Result?> CheckOverlapAsync(TaOtRequest request, CancellationToken ct)
    {
        // Đơn qua nửa đêm có thể chạm ngày kế tiếp → nới mỗi đầu một ngày rồi so theo quy tắc của đơn.
        var from = request.WorkDate.AddDays(-1);
        var to = request.WorkDate.AddDays(1);
        var others = await _context.TaOtRequests.AsNoTracking()
            .Where(x => x.EmployeeId == request.EmployeeId && x.Id != request.Id
                        && (x.Status == TaRequestStatuses.Submitted || x.Status == TaRequestStatuses.Approved)
                        && x.WorkDate >= from && x.WorkDate <= to)
            .ToListAsync(ct);
        var clash = others.FirstOrDefault(request.Clashes);
        if (clash == null) return null;
        var what = clash.Mode == TaOtModes.TimeRange
            ? $"{clash.StartAt:HH:mm}–{clash.EndAt:HH:mm} ngày {clash.WorkDate:dd/MM/yyyy}"
            : $"theo số giờ ngày {clash.WorkDate:dd/MM/yyyy}";
        return Result.Fail("OT_OVERLAP", $"Đã có đơn làm thêm giờ khác ({what}) đang chờ duyệt hoặc đã duyệt trùng thời gian.");
    }

    // ------------------------------------------------------------------ Hỗ trợ

    private static string SubmittedMessage(TaOtRequest request, Guid? approverUserId)
    {
        var sent = approverUserId.HasValue
            ? "Đã gửi đơn làm thêm giờ tới quản lý trực tiếp."
            : "Đã gửi đơn làm thêm giờ. Chưa xác định được quản lý trực tiếp có tài khoản nên đơn được chuyển cho Phòng Nhân sự duyệt.";
        return request.IsLateRegistration ? sent + " Đơn được đánh dấu đăng ký bổ sung." : sent;
    }

    private static TaOtRequestResultDto ToResult(TaOtRequest request, Guid? approverUserId) => new()
    {
        Id = request.Id,
        Status = request.Status,
        RequestedMinutes = request.RequestedMinutes,
        IsLateRegistration = request.IsLateRegistration,
        ApproverUserId = approverUserId
    };

    private static Result FieldFail(string code, string field, string message)
        => Result.Fail(code, message, new List<ErrorDetail> { new(field, message) });

    private static Result<T> FieldFail<T>(string code, string field, string message)
        => Result<T>.Fail(code, message, new List<ErrorDetail> { new(field, message) });

    private static Result<TaOtRequestResultDto> Fail(string code, string message) => Result<TaOtRequestResultDto>.Fail(code, message);
    private static Result<TaOtRequestResultDto> Fail(Result error) => Result<TaOtRequestResultDto>.Fail(error.ErrorCode!, error.Message!, error.Details);
}
