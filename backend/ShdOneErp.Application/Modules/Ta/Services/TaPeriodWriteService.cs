using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Kỳ công — phía ghi (TA_CORE_SPEC_V1 §5.1, ticket T30). Mọi thao tác cần <c>ta.period.manage</c> tại pháp nhân của kỳ.
///  - Tạo: HR tạo (không sinh tự động — Q-PERIOD-1, TBD – default applied); không chồng lấn kỳ khác cùng pháp nhân, tối đa
///    62 ngày. Đọc – kiểm tra – ghi chạy một mình trên pháp nhân (khóa ứng dụng) để hai người tạo cùng lúc không lọt chồng lấn.
///    Ngày công đã tính trước khi có kỳ được gắn vào kỳ ngay khi tạo; các lần tính sau, engine tự gắn kỳ cho mọi ngày nó ghi.
///  - Chuyển trạng thái: chỉ theo vòng đời của <see cref="TaTimecardPeriod"/>. Khóa kỳ bị từ chối khi còn đơn vị chưa duyệt
///    (T35) hoặc còn khiếu nại chưa xử lý (T34). Mở lại cần lý do; nhật ký thay đổi ghi trạng thái cũ / mới và lý do.
///  - Vào EmployeeConfirming: mở xác nhận công (<see cref="ITaPeriodConfirmationService.PrepareOpenAsync"/>, T34). Rời bước này bị từ
///    chối khi còn khiếu nại chưa xử lý; người chưa trả lời được tự xác nhận (<see cref="ITaPeriodConfirmationService.PrepareCloseAsync"/>).
///  - Vào ManagerApproving: tạo đối tượng duyệt cho từng đơn vị (<see cref="ITaPeriodApprovalService.PrepareSyncAsync"/>, T35) trong
///    cùng lần lưu. Khóa còn bị từ chối khi có nhân viên có ngày công chưa thuộc đơn vị duyệt nào.
///  - Mở lại KHÔNG đụng tới xác nhận của nhân viên và đối tượng duyệt theo đơn vị: xác nhận được giữ; việc đưa đơn vị về chờ
///    duyệt chỉ xảy ra khi dữ liệu của đơn vị đó thay đổi (Q-UNIT-2, TBD – default applied; T35: khi lưu ngày công).
/// </summary>
public class TaPeriodWriteService : ITaPeriodWriteService
{
    public const string ManagePermission = "ta.period.manage";
    private static readonly TimeSpan LegalEntityLockTimeout = TimeSpan.FromSeconds(10);

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ITaPeriodReadService _read;
    private readonly ITaPeriodApprovalService _approvals;
    private readonly ITaPeriodConfirmationService _confirmations;

    public TaPeriodWriteService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver, ITaPeriodReadService read,
        ITaPeriodApprovalService approvals, ITaPeriodConfirmationService confirmations)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _read = read;
        _approvals = approvals;
        _confirmations = confirmations;
    }

    // ------------------------------------------------------------------ Tạo kỳ

    public async Task<Result<TaPeriodCreatedDto>> CreateAsync(CreateTaPeriodRequest r, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId) return Fail<TaPeriodCreatedDto>("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (r.LegalEntityId == Guid.Empty || !await HasManageAsync(userId, r.LegalEntityId, ct))
            return Fail<TaPeriodCreatedDto>("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân này.");

        var legalEntityId = r.LegalEntityId;
        var from = DateOnly.FromDateTime(r.FromDate);
        var to = DateOnly.FromDateTime(r.ToDate);
        if (TaTimecardPeriod.RangeError(from, to) is { } rangeError) return Fail<TaPeriodCreatedDto>(rangeError.Code, rangeError.Message);
        var code = (r.Code ?? string.Empty).Trim();
        if (code.Length == 0 || code.Length > TaTimecardPeriod.CodeMaxLength)
            return Fail<TaPeriodCreatedDto>("TA_PERIOD_CODE_INVALID", $"Mã kỳ công bắt buộc, tối đa {TaTimecardPeriod.CodeMaxLength} ký tự.");

        var duplicate = Fail<TaPeriodCreatedDto>("DUPLICATE_CODE", $"Pháp nhân đã có kỳ công mã {code}.");
        var busy = Fail<TaPeriodCreatedDto>("TA_PERIOD_BUSY", "Đang có người khác tạo kỳ công cho pháp nhân này. Vui lòng thử lại sau ít giây.");

        return await AloneOnLegalEntityAsync(legalEntityId, busy, async () =>
        {
            if (await _context.TaTimecardPeriods.AnyAsync(p => p.LegalEntityId == legalEntityId && p.Code == code, ct)) return duplicate;

            var overlapping = await _context.TaTimecardPeriods.AsNoTracking()
                .Where(p => p.LegalEntityId == legalEntityId && p.FromDate <= to && p.ToDate >= from)
                .OrderBy(p => p.FromDate)
                .Select(p => new { p.Code, p.FromDate, p.ToDate })
                .FirstOrDefaultAsync(ct);
            if (overlapping != null)
                return Fail<TaPeriodCreatedDto>("TA_PERIOD_OVERLAP",
                    $"Khoảng ngày chồng lên kỳ {overlapping.Code} ({overlapping.FromDate:dd/MM/yyyy} – {overlapping.ToDate:dd/MM/yyyy}) của cùng pháp nhân.");

            var period = new TaTimecardPeriod(legalEntityId, code, from, to, userId);
            _context.TaTimecardPeriods.Add(period);
            try
            {
                await _context.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex))
            {
                return duplicate;
            }

            // Ngày công tính trước khi có kỳ (Q-PERIOD-1): gắn vào kỳ vừa tạo. Một câu lệnh UPDATE, không nạp từng dòng.
            var linked = await _context.LinkTaTimecardDaysToPeriodAsync(period.Id, legalEntityId, from, to, ct);

            return Result<TaPeriodCreatedDto>.Ok(new TaPeriodCreatedDto { Id = period.Id, LinkedDayCount = linked },
                linked > 0 ? $"Đã tạo kỳ công {code} và gắn {linked} ngày công đã tính." : $"Đã tạo kỳ công {code}.");
        }, ct);
    }

    /// <summary>
    /// Chạy <paramref name="work"/> (đọc các kỳ → kiểm tra → ghi) trong một giao dịch giữ khóa ứng dụng của pháp nhân; thất bại
    /// nghiệp vụ thì hủy giao dịch. Người gọi đã mở giao dịch thì dùng luôn giao dịch đó.
    /// </summary>
    private async Task<Result<T>> AloneOnLegalEntityAsync<T>(Guid legalEntityId, Result<T> busy, Func<Task<Result<T>>> work, CancellationToken ct)
    {
        var database = _context.Database;
        if (database.CurrentTransaction != null)
            return await _context.LockTaPeriodsAsync(legalEntityId, LegalEntityLockTimeout, ct) ? await work() : busy;

        var attempts = 0;
        return await database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            // Lần thử lại sau lỗi kết nối tạm thời: bỏ kỳ đã thêm dở ở lần trước.
            if (attempts++ > 0)
                foreach (var stale in _context.ChangeTracker.Entries<TaTimecardPeriod>().ToList())
                    stale.State = EntityState.Detached;

            await using var tx = await database.BeginTransactionAsync(ct);
            if (!await _context.LockTaPeriodsAsync(legalEntityId, LegalEntityLockTimeout, ct)) return busy;

            var result = await work();
            if (result.Success) await tx.CommitAsync(ct);
            else await tx.RollbackAsync(ct);
            return result;
        });
    }

    // ------------------------------------------------------------------ Chuyển trạng thái

    public async Task<Result> TransitionAsync(Guid id, TransitionTaPeriodRequest r, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId) return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        // Khóa kỳ (T31) chạy dưới khóa ghi bảng công của pháp nhân — cùng khóa mà mọi lần tính (TaTimecardBatchWriter) và sửa tay
        // (TaTimecardOverrideService) giữ khi kiểm kỳ đã khóa rồi ghi. Nên: lần ghi đang dở xong trước rồi mới kiểm điều kiện khóa (đơn
        // vị bị đưa về chờ duyệt thì khóa bị từ chối), và kỳ đã khóa thì lần ghi sau thấy ngay — không lần ghi nào lọt vào kỳ vừa khóa.
        var target = (r.ToStatus ?? string.Empty).Trim();
        if (target == TaPeriodStatuses.Locked
            && await _context.TaTimecardPeriods.AsNoTracking().Where(p => p.Id == id).Select(p => (Guid?)p.LegalEntityId).FirstOrDefaultAsync(ct)
                is { } legalEntityId)
            return await UnderTimecardWriteLockAsync(legalEntityId, () => TransitionCoreAsync(id, r, userId, ct), ct);
        return await TransitionCoreAsync(id, r, userId, ct);
    }

    /// <summary>Chờ tối đa chừng này để lần tính / sửa tay đang ghi của cùng pháp nhân xong rồi mới khóa kỳ.</summary>
    private static readonly TimeSpan TimecardLockTimeout = TimeSpan.FromSeconds(30);

    private async Task<Result> UnderTimecardWriteLockAsync(Guid legalEntityId, Func<Task<Result>> work, CancellationToken ct)
    {
        var busy = Result.Fail("TA_TIMECARD_BUSY", "Bảng công của pháp nhân đang được tính lại hoặc sửa tay. Vui lòng thử khóa kỳ lại sau ít giây.");
        var database = _context.Database;
        // EF InMemory (unit test): không có giao dịch, khóa ứng dụng hay ghi đồng thời.
        if ((database.ProviderName ?? string.Empty).Contains("InMemory", StringComparison.OrdinalIgnoreCase)) return await work();
        // T38: sau khóa ghi bảng công, khóa ĐỘC QUYỀN "trạng thái khóa kỳ" — chờ mọi lần ghi TA khác đang kiểm lại / lưu
        // (ITaPeriodLockGuard.WriteAsync giữ khóa này ở chế độ chia sẻ) xong, và lần ghi đến sau thấy kỳ đã khóa.
        async Task<bool> HoldBothAsync()
            => await _context.LockTaTimecardLegalEntityAsync(legalEntityId, TimecardLockTimeout, ct)
               && await _context.HoldTaPeriodLockStateAsync(legalEntityId, exclusive: true, TimecardLockTimeout, ct);

        if (database.CurrentTransaction != null)
            return await HoldBothAsync() ? await work() : busy;

        var attempts = 0;
        return await database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            // Lần thử lại sau lỗi kết nối tạm thời: đọc lại kỳ từ đầu dưới khóa mới.
            if (attempts++ > 0) _context.ChangeTracker.Clear();

            await using var tx = await database.BeginTransactionAsync(ct);
            if (!await HoldBothAsync()) return busy;
            var result = await work();
            if (result.Success) await tx.CommitAsync(ct);
            else await tx.RollbackAsync(ct);
            return result;
        });
    }

    private async Task<Result> TransitionCoreAsync(Guid id, TransitionTaPeriodRequest r, Guid userId, CancellationToken ct)
    {
        var period = await _context.TaTimecardPeriods.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (period == null) return Result.Fail("NOT_FOUND", "Không tìm thấy kỳ công.");
        if (!await HasManageAsync(userId, period.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân của kỳ công này.");
        if (TaRowVersion.Check(period.RowVersion, r.RowVersionBase64) is { } stale) return stale;

        var target = (r.ToStatus ?? string.Empty).Trim();
        if (!TaTimecardPeriod.CanTransition(period.Status, target))
            return Result.Fail("TA_PERIOD_INVALID_TRANSITION", $"Kỳ công {period.Code} đang {StatusLabel(period.Status)}, không chuyển sang \"{StatusLabel(target)}\" được.");

        if (target == TaPeriodStatuses.Locked && await LockBlockerAsync(period, ct) is { } blocked) return blocked;

        try
        {
            period.TransitionTo(target, r.Reason, userId, DateTime.UtcNow);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }

        // Mở xác nhận (T34): một dòng chờ cho mỗi nhân viên có ngày công, hạn, hẹn giờ tự xác nhận — lưu cùng lần chuyển trạng thái.
        TaConfirmationOpenedDto? opened = null;
        if (target == TaPeriodStatuses.EmployeeConfirming)
        {
            var prepared = await _confirmations.PrepareOpenAsync(period, ct);
            if (!prepared.Success) return Result.Fail(prepared.ErrorCode!, prepared.Message!);
            opened = prepared.Data;
        }

        // Rời bước nhân viên xác nhận (T34): không khi còn khiếu nại chưa xử lý; người chưa trả lời được tự xác nhận.
        if (target == TaPeriodStatuses.ManagerApproving)
        {
            var closed = await _confirmations.PrepareCloseAsync(period, ct);
            if (!closed.Success) return closed;
        }

        // Vào bước quản lý duyệt: mỗi đơn vị có ngày công trong kỳ một đối tượng duyệt (T35) — lưu cùng lần chuyển trạng thái.
        TaPeriodApprovalSyncDto? sync = null;
        if (target == TaPeriodStatuses.ManagerApproving)
        {
            var prepared = await _approvals.PrepareSyncAsync(period, ct);
            if (!prepared.Success) return Result.Fail(prepared.ErrorCode!, prepared.Message!);
            sync = prepared.Data;
        }

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đã bị người khác thay đổi. Vui lòng tải lại trang.");
        }
        catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex))
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Đơn vị duyệt của kỳ vừa được người khác cập nhật. Vui lòng tải lại trang.");
        }
        if (target == TaPeriodStatuses.Open) return Result.Ok($"Đã mở lại kỳ công {period.Code}.");
        if (opened != null)
            return Result.Ok($"Đã mở xác nhận công kỳ {period.Code} cho {opened.CreatedCount + opened.KeptCount} nhân viên, hạn {opened.DueDate:dd/MM/yyyy}.");
        var moved = $"Kỳ công {period.Code} đã chuyển sang \"{StatusLabel(target)}\".";
        if (sync is { EmployeesWithoutUnitCount: > 0 })
            moved += $" {sync.EmployeesWithoutUnitCount} nhân viên chưa có đơn vị nên chưa thuộc đơn vị duyệt nào — gán đơn vị rồi bấm \"Cập nhật đơn vị duyệt\".";
        return Result.Ok(moved);
    }

    /// <summary>Khóa kỳ chỉ khi mọi đơn vị đã duyệt và không còn khiếu nại chưa xử lý (spec §5.1). Không đọc được = từ chối.</summary>
    private async Task<Result?> LockBlockerAsync(TaTimecardPeriod period, CancellationToken ct)
    {
        var blockers = await _read.GetLockBlockersAsync(period.Id, ct);
        if (blockers == null)
            return Result.Fail("FORBIDDEN", "Không kiểm tra được điều kiện khóa kỳ công này với quyền hiện tại.");
        if (blockers.PendingApprovalCount > 0)
            return Result.Fail("TA_PERIOD_UNITS_NOT_APPROVED",
                $"Chưa khóa được kỳ {period.Code}: còn {blockers.PendingApprovalCount} đơn vị chưa duyệt bảng công.");
        if (blockers.EmployeesWithoutApprovalCount > 0)
            return Result.Fail("TA_PERIOD_EMPLOYEES_WITHOUT_UNIT_APPROVAL",
                $"Chưa khóa được kỳ {period.Code}: {blockers.EmployeesWithoutApprovalCount} nhân viên có ngày công chưa thuộc đơn vị duyệt nào — bấm \"Cập nhật đơn vị duyệt\" (nhân viên chưa có đơn vị thì gán đơn vị trước).");
        if (blockers.OpenDisputeCount > 0)
            return Result.Fail("TA_PERIOD_DISPUTES_OPEN",
                $"Chưa khóa được kỳ {period.Code}: còn {blockers.OpenDisputeCount} khiếu nại bảng công chưa xử lý.");
        return null;
    }

    private static string StatusLabel(string status) => status switch
    {
        TaPeriodStatuses.Open => "Đang mở",
        TaPeriodStatuses.EmployeeConfirming => "Nhân viên xác nhận",
        TaPeriodStatuses.ManagerApproving => "Quản lý duyệt",
        TaPeriodStatuses.Locked => "Đã khóa",
        _ => status,
    };

    private Task<bool> HasManageAsync(Guid userId, Guid legalEntityId, CancellationToken ct)
        => TaPermissions.HasAsync(_permissionResolver, userId, ManagePermission, legalEntityId, ct);

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);
}
