using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Nhân viên tự chấm công trên web (TA_CORE_SPEC_V1 §3.3, §6, §7 <c>POST me/ta/check-in</c>; ticket T07). Không nhận đầu vào
/// nào: nhân viên là người đang đăng nhập, giờ là giờ máy chủ. Sự kiện "log thay đổi" do <see cref="TaAttendanceLog"/> tự phát
/// và đi cùng transaction qua outbox, như log nhập tay (T05).
/// </summary>
public class TaLogsCheckInService : ITaLogsCheckInService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ITaCurrentEmployeeResolver _employeeResolver;
    private readonly TimeProvider _clock;
    private readonly ITaPeriodLockGuard _periodLock;

    /// <param name="periodLock">Kiểm kỳ đã khóa (T30/T31) — DI luôn cấp; NULL = bộ mặc định trên cùng DbContext.</param>
    public TaLogsCheckInService(IShdOneErpDbContext context, ITaCurrentEmployeeResolver employeeResolver, TimeProvider clock,
        ITaPeriodLockGuard? periodLock = null)
    {
        _context = context;
        _employeeResolver = employeeResolver;
        _clock = clock;
        _periodLock = periodLock ?? new TaPeriodLockGuard(context);
    }

    public async Task<Result<TaWebCheckInResultDto>> CheckInAsync(CancellationToken ct = default)
    {
        // "Chỉ nhân viên của chính mình": không có cách nào chỉ tới nhân viên khác — nhân viên lấy từ tài khoản đăng nhập.
        var resolved = await _employeeResolver.ResolveAsync(ct);
        if (!resolved.Success)
            return Result<TaWebCheckInResultDto>.Fail(resolved.ErrorCode!, resolved.Message!);
        var me = resolved.Data!;

        // Không có hồ sơ chấm công = không được check-in web (cột mặc định 0, notes 02 §A).
        var webAllowed = await _context.TaEmployeeTimeProfiles.AsNoTracking()
            .AnyAsync(p => p.EmployeeId == me.EmployeeId && p.WebCheckInAllowed, ct);
        if (!webAllowed)
            return Result<TaWebCheckInResultDto>.Fail("WEB_CHECK_IN_NOT_ALLOWED",
                "Bạn chưa được phép chấm công trên web. Hãy liên hệ Phòng Nhân sự để được bật chấm công web trong hồ sơ chấm công.");

        var logTime = TaAttendanceLog.TruncateToMinute(TaLegalEntityTime.LocalTime(me.LegalEntityId, _clock.GetUtcNow()));
        // T31: hôm nay thuộc kỳ đã khóa (hiếm — kỳ khóa trước khi hết kỳ) → không nhận lần chấm.
        var logDate = DateOnly.FromDateTime(logTime);
        if (await _periodLock.FindLockedAsync(me.LegalEntityId, logDate, logDate, ct) is { } locked)
            return TaPeriodLock.Error<TaWebCheckInResultDto>(locked);

        // Kiểm trước để báo lỗi rõ; hai lần bấm đồng thời cùng qua được bước này thì index duy nhất
        // UX_Ta_AttendanceLogs_ActiveEmployeeMinute (migration 0129) chặn lần đến sau — xem catch bên dưới.
        var duplicate = await _context.TaAttendanceLogs.AsNoTracking()
            .AnyAsync(l => l.EmployeeId == me.EmployeeId && l.LogTime == logTime && l.Status == TaLogStatuses.Active, ct);
        if (duplicate) return Duplicate();

        var log = TaAttendanceLog.CreateWeb(me.EmployeeId, me.LegalEntityId, logTime, me.UserId);
        _context.TaAttendanceLogs.Add(log);
        try
        {
            // T38: kiểm lại kỳ đã khóa trong giao dịch ghi (kỳ có thể vừa bị khóa sau bước kiểm ở trên).
            if (await _periodLock.SaveChangesUnlessLockedAsync(me.LegalEntityId, logDate, logDate, ct) is { } refused)
            {
                _context.TaAttendanceLogs.Remove(log);
                return Result<TaWebCheckInResultDto>.Fail(refused.ErrorCode!, refused.Message!);
            }
        }
        catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex))
        {
            return Duplicate();
        }
        return Result<TaWebCheckInResultDto>.Ok(new TaWebCheckInResultDto { LogId = log.Id, LogTime = log.LogTime },
            $"Đã chấm công lúc {logTime:HH:mm} ngày {logTime:dd/MM/yyyy}.");

        Result<TaWebCheckInResultDto> Duplicate() => Result<TaWebCheckInResultDto>.Fail("DUPLICATE_LOG",
            $"Bạn đã chấm công lúc {logTime:HH:mm} ngày {logTime:dd/MM/yyyy}. Mỗi phút chỉ nhận một lần chấm công — hãy đợi sang phút sau nếu cần chấm lại.");
    }
}
