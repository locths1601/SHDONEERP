using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Xác nhận công của nhân viên (TA_CORE_SPEC_V1 §5.1, TA-DEC-07, ticket T34) — phía ghi. Xem <see cref="ITaPeriodConfirmationService"/>.
///  - Hạn: hôm nay theo giờ pháp nhân + <c>Ta_LegalEntitySettings.ConfirmationDays</c> (chưa có cài đặt = 3, như thủ tục đọc cài đặt).
///    Ngày hạn còn trả lời được; hẹn giờ chạy lúc 00:00 ngày sau hạn (giờ pháp nhân), lưu ở <c>Sys_Timers</c> cùng lần chuyển trạng thái
///    nên không mất khi ứng dụng khởi động lại.
///  - Nhân viên = mọi hồ sơ nhân sự (chưa xoá) gắn với tài khoản đăng nhập; không nhận mã nhân viên từ client.
///  - Nhân viên không có tài khoản không trả lời được và được tự xác nhận khi đến hạn như người im lặng (Q-CONF-1, TBD – default applied).
///  - HR chuyển kỳ sang bước quản lý duyệt trước hạn: các dòng còn chờ được tự xác nhận ngay (cùng dấu "tự động") và hẹn giờ bị hủy.
/// </summary>
public class TaPeriodConfirmationService : ITaPeriodConfirmationService
{
    public const string ManagePermission = TaPeriodWriteService.ManagePermission;
    /// <summary>Số ngày xác nhận khi pháp nhân chưa có cài đặt (mặc định của cột và của <c>sp_Ta_Setup_LegalEntitySetting_*</c>).</summary>
    public const int DefaultConfirmationDays = 3;

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ITimerService _timers;
    private readonly TimeProvider _clock;
    private readonly ITaPeriodLockGuard _periodLock;

    /// <param name="periodLock">Kiểm kỳ đã khóa trong giao dịch ghi (T38) — DI luôn cấp; NULL = bộ mặc định trên cùng DbContext.</param>
    public TaPeriodConfirmationService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver,
        ITimerService timers, TimeProvider clock, ITaPeriodLockGuard? periodLock = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _timers = timers;
        _clock = clock;
        _periodLock = periodLock ?? new TaPeriodLockGuard(context);
    }

    // ------------------------------------------------------------------ Móc của chuyển trạng thái kỳ

    public async Task<Result<TaConfirmationOpenedDto>> PrepareOpenAsync(TaTimecardPeriod period, CancellationToken ct = default)
    {
        var employeeIds = await _context.TaTimecardDays.AsNoTracking()
            .Where(d => d.PeriodId == period.Id && !d.IsDeleted)
            .Select(d => d.EmployeeId)
            .Distinct()
            .ToListAsync(ct);
        var existing = await _context.TaTimecardConfirmations.AsNoTracking()
            .Where(c => c.PeriodId == period.Id)
            .Select(c => c.EmployeeId)
            .ToListAsync(ct);
        var created = 0;
        foreach (var employeeId in employeeIds.Except(existing))
        {
            _context.TaTimecardConfirmations.Add(new TaTimecardConfirmation(period.Id, employeeId));
            created++;
        }

        var days = await _context.TaLegalEntitySettings.AsNoTracking()
            .Where(s => s.LegalEntityId == period.LegalEntityId)
            .Select(s => (int?)s.ConfirmationDays)
            .FirstOrDefaultAsync(ct) ?? DefaultConfirmationDays;
        var now = _clock.GetUtcNow();
        var dueDate = LocalToday(period.LegalEntityId, now).AddDays(days);
        try
        {
            period.SetConfirmationDueDate(dueDate);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<TaConfirmationOpenedDto>.Fail(ex.Code, ex.Message);
        }

        await _timers.ScheduleAsync(TaPeriodConfirmationAutoConfirmTimerHandler.Type, nameof(TaTimecardPeriod), period.Id,
            FirstInstantAfter(period.LegalEntityId, dueDate, now), null, TaPeriodConfirmationAutoConfirmTimerHandler.CorrelationKey, ct);

        return Result<TaConfirmationOpenedDto>.Ok(new TaConfirmationOpenedDto
        {
            CreatedCount = created,
            KeptCount = existing.Count,
            DueDate = dueDate.ToDateTime(TimeOnly.MinValue)
        });
    }

    public async Task<Result> PrepareCloseAsync(TaTimecardPeriod period, CancellationToken ct = default)
    {
        var rows = await _context.TaTimecardConfirmations
            .Where(c => c.PeriodId == period.Id && (c.Status == TaConfirmationStatuses.Disputed || c.Status == TaConfirmationStatuses.Pending))
            .ToListAsync(ct);
        var disputes = rows.Count(r => r.Status == TaConfirmationStatuses.Disputed);
        if (disputes > 0)
            return Result.Fail("TA_PERIOD_DISPUTES_OPEN",
                $"Chưa chuyển được kỳ {period.Code} sang bước quản lý duyệt: còn {disputes} khiếu nại bảng công chưa xử lý.");

        var nowUtc = _clock.GetUtcNow().UtcDateTime;
        foreach (var row in rows) row.AutoConfirm(nowUtc);
        await _timers.CancelAsync(period.Id, new[] { TaPeriodConfirmationAutoConfirmTimerHandler.Type }, ct);
        return Result.Ok();
    }

    // ------------------------------------------------------------------ Nhân viên trả lời

    public Task<Result> ConfirmMineAsync(Guid periodId, CancellationToken ct = default)
        => AnswerMineAsync(periodId, (row, _, nowUtc) => row.Confirm(nowUtc), "Đã xác nhận bảng công của kỳ.", ct);

    public Task<Result> DisputeMineAsync(Guid periodId, DisputeTaTimecardRequest request, CancellationToken ct = default)
        => AnswerMineAsync(periodId,
            (row, period, nowUtc) => row.Dispute((request.Dates ?? new List<DateTime>()).Select(DateOnly.FromDateTime), request.Comment,
                period.FromDate, period.ToDate, nowUtc),
            "Đã gửi khiếu nại bảng công. Phòng Nhân sự sẽ xử lý trước khi chuyển kỳ.", ct);

    private async Task<Result> AnswerMineAsync(Guid periodId, Action<TaTimecardConfirmation, TaTimecardPeriod, DateTime> answer, string done,
        CancellationToken ct)
    {
        if (_currentUser.UserId is not { } userId) return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        // Chỉ dòng của nhân viên gắn với CHÍNH tài khoản này; không có = không tồn tại (không phân biệt "của người khác").
        var row = await _context.TaTimecardConfirmations
            .Where(c => c.PeriodId == periodId
                        && _context.Employees.Any(e => e.Id == c.EmployeeId && e.UserId == userId && !e.IsDeleted))
            .FirstOrDefaultAsync(ct);
        if (row == null) return Result.Fail("NOT_FOUND", "Bạn không có bảng công cần xác nhận trong kỳ này.");
        var period = await _context.TaTimecardPeriods.FirstAsync(p => p.Id == periodId, ct);

        // T31: một mã cho mọi thay đổi trong kỳ đã khóa.
        if (period.IsLocked) return TaPeriodLock.Error(new TaLockedPeriod(period.Id, period.Code, period.FromDate, period.ToDate));
        if (period.Status != TaPeriodStatuses.EmployeeConfirming)
            return Result.Fail("TA_CONFIRMATION_CLOSED", $"Kỳ công {period.Code} không còn ở bước nhân viên xác nhận.");
        var now = _clock.GetUtcNow();
        if (period.ConfirmationDueDate is { } due && LocalToday(period.LegalEntityId, now) > due)
            return Result.Fail("TA_CONFIRMATION_OVERDUE",
                $"Đã quá hạn xác nhận công kỳ {period.Code} ({due:dd/MM/yyyy}); bảng công được tự xác nhận. Cần điều chỉnh hãy liên hệ Phòng Nhân sự.");

        try
        {
            answer(row, period, now.UtcDateTime);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
        return await SaveAsync(period, done, ct);
    }

    // ------------------------------------------------------------------ HR xử lý khiếu nại

    public async Task<Result> ResolveAsync(Guid confirmationId, ResolveTaConfirmationRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId) return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var row = await _context.TaTimecardConfirmations.FirstOrDefaultAsync(c => c.Id == confirmationId, ct);
        if (row == null) return Result.Fail("NOT_FOUND", "Không tìm thấy khiếu nại bảng công.");
        var period = await _context.TaTimecardPeriods.AsNoTracking().FirstAsync(p => p.Id == row.PeriodId, ct);
        if (!await TaPermissions.HasAsync(_permissionResolver, userId, ManagePermission, period.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân của kỳ công này.");
        if (TaRowVersion.Check(row.RowVersion, request.RowVersionBase64) is { } stale) return stale;
        if (period.IsLocked) return TaPeriodLock.Error(new TaLockedPeriod(period.Id, period.Code, period.FromDate, period.ToDate));

        try
        {
            row.Resolve(request.ResolutionNote, userId, _clock.GetUtcNow().UtcDateTime);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
        return await SaveAsync(period, "Đã xử lý khiếu nại bảng công.", ct);
    }

    // ------------------------------------------------------------------ Quá hạn

    public async Task<int> AutoConfirmOverdueAsync(Guid periodId, DateTime nowUtc, CancellationToken ct = default)
    {
        var period = await _context.TaTimecardPeriods.AsNoTracking().FirstOrDefaultAsync(p => p.Id == periodId, ct);
        if (period is not { Status: TaPeriodStatuses.EmployeeConfirming, ConfirmationDueDate: { } due }) return 0;
        var now = new DateTimeOffset(DateTime.SpecifyKind(nowUtc, DateTimeKind.Utc));
        if (LocalToday(period.LegalEntityId, now) <= due) return 0;

        var pending = await _context.TaTimecardConfirmations
            .Where(c => c.PeriodId == periodId && c.Status == TaConfirmationStatuses.Pending)
            .ToListAsync(ct);
        return pending.Count(row => row.AutoConfirm(nowUtc));
    }

    // ------------------------------------------------------------------ Tiện ích

    /// <summary>Lưu; T38: kiểm lại kỳ đã khóa trong giao dịch ghi (kỳ có thể vừa bị khóa sau lúc đọc kỳ ở trên).</summary>
    private async Task<Result> SaveAsync(TaTimecardPeriod period, string done, CancellationToken ct)
    {
        try
        {
            if (await _periodLock.SaveChangesUnlessLockedAsync(period.LegalEntityId, period.FromDate, period.ToDate, ct) is { } refused) return refused;
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đã bị người khác thay đổi. Vui lòng tải lại trang.");
        }
        return Result.Ok(done);
    }

    private static DateOnly LocalToday(Guid legalEntityId, DateTimeOffset now)
        => DateOnly.FromDateTime(TaLegalEntityTime.LocalTime(legalEntityId, now));

    /// <summary>Thời điểm UTC của 00:00 ngày sau <paramref name="date"/> theo giờ pháp nhân (lệch giờ lấy tại <paramref name="now"/>).</summary>
    public static DateTime FirstInstantAfter(Guid legalEntityId, DateOnly date, DateTimeOffset now)
    {
        var offset = TaLegalEntityTime.LocalTime(legalEntityId, now) - now.UtcDateTime;
        return DateTime.SpecifyKind(date.AddDays(1).ToDateTime(TimeOnly.MinValue) - offset, DateTimeKind.Utc);
    }
}
