using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Hẹn giờ quá hạn xác nhận công (spec §5.1: "job SysTimer, audit AutoConfirmed", ticket T34). Đặt khi HR mở xác nhận
/// (<see cref="TaPeriodConfirmationService.PrepareOpenAsync"/>), lưu ở <c>Sys_Timers</c> nên còn nguyên sau khi ứng dụng khởi động lại;
/// <c>TimerDispatcher</c> gọi khi đến hạn.
///  - Chạy với danh tính tài khoản dịch vụ <c>svc-ta-calc</c> (T17, A19): nhật ký thay đổi ghi tài khoản này là người tự xác nhận.
///    Không có tài khoản dịch vụ (chưa chạy migration 0136 / bị khóa) = lỗi → dispatcher thử lại, không đổi dòng nào.
///  - Một lần: dòng đổi trạng thái và hẹn giờ thành Fired được lưu CÙNG một lần (khóa phiên bản của hẹn giờ chặn lần chạy thứ hai song
///    song); chạy lại thì không còn dòng chờ nào để đổi.
/// </summary>
public class TaPeriodConfirmationAutoConfirmTimerHandler : ITimerHandler
{
    public const string Type = "TA_PERIOD_CONFIRMATION_DUE";
    public const string CorrelationKey = "auto-confirm";

    private readonly IShdOneErpDbContext _context;
    private readonly ITaPeriodConfirmationService _confirmations;
    private readonly ITaServiceUser _serviceUser;
    private readonly TimeProvider _clock;

    public TaPeriodConfirmationAutoConfirmTimerHandler(IShdOneErpDbContext context, ITaPeriodConfirmationService confirmations,
        ITaServiceUser serviceUser, TimeProvider clock)
    {
        _context = context;
        _confirmations = confirmations;
        _serviceUser = serviceUser;
        _clock = clock;
    }

    public string TimerType => Type;

    public async Task HandleAsync(SysTimer timer, CancellationToken ct)
    {
        var serviceUserId = await _serviceUser.GetUserIdAsync(ct)
            ?? throw new InvalidOperationException(
                "Không có tài khoản dịch vụ chấm công đang hoạt động (svc-ta-calc, migration 20261205_0136) — chưa tự xác nhận công được.");

        using var actor = SystemActor.Begin(serviceUserId);
        await _confirmations.AutoConfirmOverdueAsync(timer.EntityId, _clock.GetUtcNow().UtcDateTime, ct);
        timer.MarkFired();
        await _context.SaveChangesAsync(ct);
    }
}
