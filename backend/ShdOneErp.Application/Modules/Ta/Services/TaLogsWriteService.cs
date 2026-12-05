using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Ghi log chấm công (TA_CORE_SPEC_V1 §3.3, gói TA-2): HR thêm log bằng tay và hủy (void) log kèm lý do.
/// Log không sửa, không xóa. Sự kiện "log thay đổi" do <see cref="TaAttendanceLog"/> tự phát và đi cùng transaction
/// qua outbox; dòng audit (ai, lúc nào, giá trị cũ / mới) do interceptor của DbContext ghi trong cùng lần lưu.
/// </summary>
public class TaLogsWriteService : ITaLogsWriteService
{
    public const string CreatePermission = "ta.log.create";
    /// <summary>Hủy (void) log dùng mã quyền <c>.delete</c> (spec §6) dù dòng không bị xóa.</summary>
    public const string VoidPermission = "ta.log.delete";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ITaPeriodLockGuard _periodLock;

    /// <param name="periodLock">Kiểm kỳ đã khóa (T30/T31) — DI luôn cấp; NULL = bộ mặc định trên cùng DbContext.</param>
    public TaLogsWriteService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver,
        ITaPeriodLockGuard? periodLock = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _periodLock = periodLock ?? new TaPeriodLockGuard(context);
    }

    private Guid? UserId => _currentUser.UserId;

    public async Task<Result<Guid>> AddManualAsync(AddTaManualLogRequest r, CancellationToken ct = default)
    {
        var employee = await _context.Employees.AsNoTracking()
            .Where(e => e.Id == r.EmployeeId && !e.IsDeleted)
            .Select(e => new { e.Id, e.LegalEntityId, e.EmployeeCode, e.UserId })
            .FirstOrDefaultAsync(ct);
        if (employee == null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy nhân viên.");

        // Cổng thứ hai sau policy của endpoint: quyền phải có tại ĐÚNG pháp nhân của nhân viên (fail-closed).
        if (!await TaPermissions.HasAsync(_permissionResolver, UserId, CreatePermission, employee.LegalEntityId, ct))
            return Result<Guid>.Fail("FORBIDDEN", $"Bạn không có quyền {CreatePermission} tại pháp nhân của nhân viên này.");
        // T38 (TBD – default applied, tách nhiệm vụ): đường HR không thêm log cho hồ sơ của chính người thao tác; tự phục vụ là check-in web.
        if (employee.UserId is { } owner && owner == UserId)
            return Result<Guid>.Fail("FORBIDDEN", "Bạn không thể tự thêm log chấm công cho chính mình. Hãy nhờ một người khác có quyền thêm log.");

        var logTime = TaAttendanceLog.TruncateToMinute(r.LogTime);
        // TBD – default applied: ticket không nêu; log của ngày chưa tới chỉ có thể là nhập nhầm và sẽ làm sai bảng công.
        if (DateOnly.FromDateTime(logTime) > TaClock.Today())
            return Result<Guid>.Fail("LOG_TIME_IN_FUTURE", "Không thêm được log cho ngày chưa tới. Hãy kiểm tra lại ngày chấm công.");
        // T31: ngày của log (theo lịch, không xét ca qua đêm — TBD – default applied) thuộc kỳ đã khóa → từ chối.
        var logDate = DateOnly.FromDateTime(logTime);
        if (await _periodLock.FindLockedAsync(employee.LegalEntityId, logDate, logDate, ct) is { } locked) return TaPeriodLock.Error<Guid>(locked);

        // Kiểm trước để báo lỗi sớm; log đã hủy không tính. Hai lần ghi đồng thời cùng qua được bước này thì index duy nhất
        // UX_Ta_AttendanceLogs_ActiveEmployeeMinute (migration 0129) chặn lần đến sau — xem catch bên dưới.
        var duplicate = await _context.TaAttendanceLogs.AsNoTracking()
            .AnyAsync(l => l.EmployeeId == employee.Id && l.LogTime == logTime && l.Status == TaLogStatuses.Active, ct);
        if (duplicate) return Duplicate();

        var log = TaAttendanceLog.CreateManual(employee.Id, employee.LegalEntityId, logTime, UserId);
        _context.TaAttendanceLogs.Add(log);
        try
        {
            // T38: kiểm lại kỳ đã khóa trong giao dịch ghi (kỳ có thể vừa bị khóa sau bước kiểm ở trên).
            if (await _periodLock.SaveChangesUnlessLockedAsync(employee.LegalEntityId, logDate, logDate, ct) is { } refused)
            {
                _context.TaAttendanceLogs.Remove(log);
                return Result<Guid>.Fail(refused.ErrorCode!, refused.Message!);
            }
        }
        catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex))
        {
            return Duplicate();
        }
        return Result<Guid>.Ok(log.Id, "Đã thêm log chấm công.");

        Result<Guid> Duplicate() => Result<Guid>.Fail("DUPLICATE_LOG",
            $"Nhân viên {employee.EmployeeCode} đã có log chấm công lúc {logTime:HH:mm} ngày {logTime:dd/MM/yyyy}. Mỗi phút chỉ nhận một log còn hiệu lực.");
    }

    public async Task<Result> VoidAsync(Guid logId, VoidTaAttendanceLogRequest r, CancellationToken ct = default)
    {
        var log = await _context.TaAttendanceLogs.FirstOrDefaultAsync(l => l.Id == logId, ct);
        if (log == null) return Result.Fail("NOT_FOUND", "Không tìm thấy log chấm công.");

        // Quyền hủy xét tại pháp nhân GHI TRÊN LOG (nhân viên có thể đã chuyển pháp nhân sau đó).
        if (!await TaPermissions.HasAsync(_permissionResolver, UserId, VoidPermission, log.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"Bạn không có quyền {VoidPermission} tại pháp nhân của log này.");

        var reason = TaAttendanceLog.NormalizeVoidReason(r.Reason);
        if (reason == null) return Result.Fail("VOID_REASON_REQUIRED", "Phải nhập lý do hủy log.");
        if (reason.Length > TaAttendanceLog.VoidReasonMaxLength)
            return Result.Fail("VOID_REASON_TOO_LONG", $"Lý do hủy tối đa {TaAttendanceLog.VoidReasonMaxLength} ký tự.");

        // Thay đổi duy nhất có thể xảy ra với một log là bị hủy, nên "đã hủy" chính là "người khác vừa sửa".
        if (log.Status == TaLogStatuses.Voided) return AlreadyVoided();
        // T31: log thuộc ngày của kỳ đã khóa không hủy được (pháp nhân ghi trên log).
        var logDate = DateOnly.FromDateTime(log.LogTime);
        if (await _periodLock.RefuseIfLockedAsync(log.LegalEntityId, logDate, logDate, ct) is { } locked) return locked;

        log.Void(reason, UserId);
        try
        {
            // T38: kiểm lại kỳ đã khóa trong giao dịch ghi.
            if (await _periodLock.SaveChangesUnlessLockedAsync(log.LegalEntityId, logDate, logDate, ct) is { } refused) return refused;
        }
        catch (DbUpdateConcurrencyException)
        {
            // Hai người hủy cùng lúc: rowversion chặn người đến sau.
            return AlreadyVoided();
        }
        return Result.Ok("Đã hủy log chấm công.");
    }

    private static Result AlreadyVoided()
        => Result.Fail("CONCURRENCY_CONFLICT", "Log này vừa được người khác hủy. Vui lòng tải lại trang.");
}
