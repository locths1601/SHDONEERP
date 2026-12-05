using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Đơn vào trễ / ra sớm (TA_CORE_SPEC_V1 §3.4, D4, gói TA-4, T27) — chỉ phần RIÊNG của loại đơn này:
///  - khoảng ngày [FromDate, ToDate] (tối đa <see cref="TaLateEarlyRequest.MaxDays"/> ngày), số phút vào trễ / ra sớm mỗi ngày
///    0–480, tổng &gt; 0, loại lý do; giới hạn giống CHECK của bảng (<see cref="TaLateEarlyRequest.Check"/>);
///  - không chồng ngày với đơn vào trễ / ra sớm khác đang chờ / đã duyệt của cùng nhân viên (kiểm khi gửi duyệt);
///  - ngày đã qua được phép như đơn nghỉ (Q-LEAVE-1; khóa kỳ công là T31); hủy theo luật chung của nhân duyệt.
/// Đơn đã duyệt có hiệu lực qua engine (phase Allowance, migration 0168); duyệt / hủy đơn đã duyệt phát event vào outbox và
/// handler chung của T20 tính lại các ngày của đơn. Gửi / duyệt / từ chối / hủy, kiểm quyền và lưu là việc của
/// <see cref="ITaApprovalKernel"/>.
/// </summary>
public class TaLateEarlyRequestService : ITaLateEarlyRequestService
{
    private static readonly TaRequestTypeDescriptor Type = TaRequestTypes.LateEarly;

    private readonly IShdOneErpDbContext _context;
    private readonly ITaApprovalKernel _kernel;

    public TaLateEarlyRequestService(IShdOneErpDbContext context, ITaApprovalKernel kernel)
    {
        _context = context;
        _kernel = kernel;
    }

    // ------------------------------------------------------------------ Lập đơn

    public Task<Result<TaLateEarlyResultDto>> CreateMineAsync(CreateMyTaLateEarlyRequestRequest r, CancellationToken ct = default)
        => CreateAsync(r, TaRequestActor.Self, null, ct);

    public Task<Result<TaLateEarlyResultDto>> CreateForEmployeeAsync(CreateTaLateEarlyRequestRequest r, CancellationToken ct = default)
        => CreateAsync(r, TaRequestActor.Hr, r.EmployeeId, ct);

    private async Task<Result<TaLateEarlyResultDto>> CreateAsync(CreateMyTaLateEarlyRequestRequest r, TaRequestActor actor, Guid? employeeId, CancellationToken ct)
    {
        var owner = await _kernel.ResolveOwnerAsync(Type, actor, employeeId, ct);
        if (!owner.Success) return Fail(owner);

        var values = TaLateEarlyRequest.Normalize(new TaLateEarlyValues(
            DateOnly.FromDateTime(r.FromDate), DateOnly.FromDateTime(r.ToDate), r.LateInMinutes, r.EarlyOutMinutes, r.ReasonType, r.Reason));
        if (TaLateEarlyRequest.Check(values) is { } rule)
            return Result<TaLateEarlyResultDto>.Fail(rule.Code, rule.Message, new List<ErrorDetail> { new(rule.Field, rule.Message) });

        var request = new TaLateEarlyRequest(owner.Data!.EmployeeId, owner.Data.LegalEntityId, values, owner.Data.ActorUserId);

        Guid? approverUserId = null;
        if (r.Submit)
        {
            var routing = await _kernel.SubmitAsync(request, Type, actor, rowVersionBase64: null, token => CheckOverlapAsync(request, token), ct);
            if (!routing.Success) return Fail(routing);
            approverUserId = routing.Data!.ApproverUserId;
        }

        _context.TaLateEarlyRequests.Add(request);
        var saved = await _kernel.SaveAsync(ct);
        if (!saved.Success) return Fail(saved);
        return Result<TaLateEarlyResultDto>.Ok(ToResult(request, approverUserId),
            r.Submit ? SubmittedMessage(approverUserId) : "Đã lưu đơn vào trễ / ra sớm ở dạng nháp. Đơn chưa được gửi duyệt.");
    }

    // ------------------------------------------------------------------ Gửi duyệt đơn nháp

    public async Task<Result<TaLateEarlyResultDto>> SubmitAsync(Guid id, TaRequestActor actor, TaRequestSubmitRequest r, CancellationToken ct = default)
    {
        var request = await _context.TaLateEarlyRequests.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Fail("NOT_FOUND", NotFound);

        var routing = await _kernel.SubmitAsync(request, Type, actor, r.RowVersionBase64 ?? string.Empty, token => CheckOverlapAsync(request, token), ct);
        if (!routing.Success) return Fail(routing);

        var saved = await _kernel.SaveAsync(ct);
        return saved.Success
            ? Result<TaLateEarlyResultDto>.Ok(ToResult(request, routing.Data!.ApproverUserId), SubmittedMessage(routing.Data.ApproverUserId))
            : Fail(saved);
    }

    // ------------------------------------------------------------------ Duyệt / từ chối / hủy (luật chung của nhân duyệt)

    public Task<Result> ApproveAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default) => DecideAsync(id, approve: true, r, ct);

    public Task<Result> RejectAsync(Guid id, TaRequestDecisionRequest r, CancellationToken ct = default) => DecideAsync(id, approve: false, r, ct);

    private async Task<Result> DecideAsync(Guid id, bool approve, TaRequestDecisionRequest r, CancellationToken ct)
    {
        var request = await _context.TaLateEarlyRequests.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Result.Fail("NOT_FOUND", NotFound);
        var decided = await _kernel.DecideAsync(request, Type, approve, r, ct);
        if (!decided.Success) return decided;
        var saved = await _kernel.SaveAsync(ct);
        return saved.Success ? decided : saved;
    }

    public async Task<Result> CancelAsync(Guid id, TaRequestActor actor, TaRequestCancelRequest r, CancellationToken ct = default)
    {
        var request = await _context.TaLateEarlyRequests.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (request == null) return Result.Fail("NOT_FOUND", NotFound);
        var cancelled = await _kernel.CancelAsync(request, Type, actor, r, ct);
        if (!cancelled.Success) return cancelled;
        var saved = await _kernel.SaveAsync(ct);
        return saved.Success ? cancelled : saved;
    }

    // ------------------------------------------------------------------ Quy tắc của đơn vào trễ / ra sớm

    /// <summary>
    /// Chỉ kiểm khi gửi duyệt: không chồng ngày với đơn vào trễ / ra sớm khác đang chờ / đã duyệt của cùng nhân viên
    /// (TBD – default applied: engine cộng dồn các đơn phủ cùng ngày, chặn ở đây để mỗi ngày có tối đa một đơn).
    /// </summary>
    private async Task<Result?> CheckOverlapAsync(TaLateEarlyRequest request, CancellationToken ct)
    {
        var clash = await _context.TaLateEarlyRequests.AsNoTracking()
            .Where(x => x.EmployeeId == request.EmployeeId && x.Id != request.Id
                        && (x.Status == TaRequestStatuses.Submitted || x.Status == TaRequestStatuses.Approved)
                        && x.FromDate <= request.ToDate && x.ToDate >= request.FromDate)
            .OrderBy(x => x.FromDate)
            .Select(x => new { x.FromDate, x.ToDate })
            .FirstOrDefaultAsync(ct);
        return clash == null
            ? null
            : Result.Fail("LATE_EARLY_OVERLAP",
                $"Đã có đơn vào trễ / ra sớm khác ({clash.FromDate:dd/MM/yyyy} – {clash.ToDate:dd/MM/yyyy}) đang chờ duyệt hoặc đã duyệt trùng khoảng ngày này.");
    }

    // ------------------------------------------------------------------ Hỗ trợ

    private const string NotFound = "Không tìm thấy đơn vào trễ / ra sớm.";

    private static string SubmittedMessage(Guid? approverUserId)
        => approverUserId.HasValue
            ? "Đã gửi đơn vào trễ / ra sớm tới quản lý trực tiếp."
            : "Đã gửi đơn vào trễ / ra sớm. Chưa xác định được quản lý trực tiếp có tài khoản nên đơn được chuyển cho Phòng Nhân sự duyệt.";

    private static TaLateEarlyResultDto ToResult(TaLateEarlyRequest request, Guid? approverUserId) => new()
    {
        Id = request.Id,
        Status = request.Status,
        ApproverUserId = approverUserId
    };

    private static Result<TaLateEarlyResultDto> Fail(string code, string message) => Result<TaLateEarlyResultDto>.Fail(code, message);
    private static Result<TaLateEarlyResultDto> Fail(Result error) => Result<TaLateEarlyResultDto>.Fail(error.ErrorCode!, error.Message!, error.Details);
}
