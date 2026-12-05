using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Ghi lịch làm việc (TA_CORE_SPEC_V1 §3.2, §4.1, gói TA-1).
///  - Gán lịch theo phạm vi Employee / OrgUnit / Branch / LegalEntity / Global, có khoảng hiệu lực.
///    Cùng một đối tượng không được có 2 gán lịch chồng lấn; tạo gán lịch mới bắt đầu sau một gán lịch đang mở
///    (chưa có ngày kết thúc) thì gán lịch cũ tự kết thúc vào ngày trước đó.
///  - Đổi ca theo ngày (DailyOverride) cho từng nhân viên, có upsert hàng loạt.
///  - Quyền <c>ta.schedule.edit</c> tại pháp nhân của đối tượng; gán lịch Global cần quyền ở scope Global.
/// </summary>
public class TaScheduleWriteService : ITaScheduleWriteService
{
    public const string EditPermission = "ta.schedule.edit";
    public const int MaxBulkEmployees = 200;
    public const int MaxBulkDays = 62;

    /// <summary>Thời gian tối đa chờ người khác ghi xong gán lịch của cùng một đối tượng.</summary>
    private static readonly TimeSpan TargetLockTimeout = TimeSpan.FromSeconds(15);
    private const string TargetBusyMessage = "Đối tượng này đang được người khác gán lịch. Vui lòng thử lại sau giây lát.";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ITaPeriodLockGuard _periodLock;

    /// <param name="periodLock">Kiểm kỳ đã khóa (T30/T31) — DI luôn cấp; NULL = bộ mặc định trên cùng DbContext.</param>
    public TaScheduleWriteService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver,
        ITaPeriodLockGuard? periodLock = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _periodLock = periodLock ?? new TaPeriodLockGuard(context);
    }

    private Guid? UserId => _currentUser.UserId;

    // ------------------------------------------------------------ Gán lịch

    public async Task<Result<Guid>> CreateAssignmentAsync(CreateTaScheduleAssignmentRequest r, CancellationToken ct = default)
    {
        var scopeType = r.ScopeType?.Trim() ?? string.Empty;
        if (!TaScheduleScopeTypes.All.Contains(scopeType))
            return Result<Guid>.Fail("INVALID_SCOPE_TYPE", "Phạm vi gán lịch không hợp lệ.");

        var scope = await ResolveScopeLegalEntityAsync(scopeType, r.ScopeId, ct);
        if (!scope.Success) return Result<Guid>.Fail(scope.ErrorCode!, scope.Message!);
        var legalEntityId = scope.Data;

        if (!await CanEditAsync(legalEntityId, ct)) return Result<Guid>.Fail("FORBIDDEN", ForbiddenMessage(legalEntityId));

        var patternCheck = await CheckWeeklyPatternAsync(r.WeeklyPatternId, legalEntityId, ct);
        if (patternCheck != null) return Result<Guid>.Fail(patternCheck.ErrorCode!, patternCheck.Message!);

        var from = DateOnly.FromDateTime(r.EffectiveFrom);
        DateOnly? to = r.EffectiveTo.HasValue ? DateOnly.FromDateTime(r.EffectiveTo.Value) : null;
        var scopeId = scopeType == TaScheduleScopeTypes.Global ? null : r.ScopeId;

        var entity = new TaScheduleAssignment(scopeType, scopeId, legalEntityId, r.WeeklyPatternId, from, to, r.Note, UserId);

        return await AloneOnTargetAsync(scopeType, scopeId, Result<Guid>.Fail("CONCURRENCY_CONFLICT", TargetBusyMessage), async () =>
        {
            // T31: gán lịch mới (và phần gán lịch cũ bị tự kết thúc, nằm trong cùng khoảng) đổi lịch của các ngày [from, to].
            if (await RefuseIfLockedAsync(legalEntityId, new[] { (from, to) }, ct) is { } locked)
                return Result<Guid>.Fail(locked.ErrorCode!, locked.Message!);

            var siblings = await _context.TaScheduleAssignments
                .Where(a => a.ScopeType == scopeType && a.ScopeId == scopeId).ToListAsync(ct);
            var overlapping = siblings.Where(a => a.Overlaps(from, to)).ToList();

            // Trường hợp đổi lịch thông thường: gán lịch đang mở bắt đầu trước ngày mới → tự kết thúc vào ngày trước đó.
            var autoClosed = overlapping.Where(a => a.EffectiveTo == null && a.EffectiveFrom < from).ToList();
            var conflicts = overlapping.Except(autoClosed).ToList();
            if (conflicts.Count > 0)
                return Result<Guid>.Fail("SCHEDULE_OVERLAP", OverlapMessage(conflicts[0]));
            if (autoClosed.Count > 1)
                return Result<Guid>.Fail("SCHEDULE_OVERLAP", "Đối tượng đang có nhiều gán lịch mở cùng lúc. Hãy chỉnh lại dữ liệu trước.");

            foreach (var previous in autoClosed)
            {
                // Gán lịch mới có ngày kết thúc nằm trong gán lịch đang mở thì không tự cắt (sẽ để trống lịch sau đó) → báo lỗi.
                if (to.HasValue)
                    return Result<Guid>.Fail("SCHEDULE_OVERLAP", OverlapMessage(previous));
                previous.Update(previous.WeeklyPatternId, previous.EffectiveFrom, from.AddDays(-1), previous.Note, UserId);
            }

            _context.TaScheduleAssignments.Add(entity);
            await _context.SaveChangesAsync(ct);
            return Result<Guid>.Ok(entity.Id, autoClosed.Count > 0
                ? $"Đã gán lịch. Gán lịch trước đó tự kết thúc ngày {from.AddDays(-1):dd/MM/yyyy}."
                : "Đã gán lịch.");
        }, ct);
    }

    public async Task<Result> UpdateAssignmentAsync(Guid id, UpdateTaScheduleAssignmentRequest r, CancellationToken ct = default)
    {
        // Đối tượng của một gán lịch không bao giờ đổi, nên đọc trước khi khóa là đủ để biết khóa đối tượng nào.
        var target = await _context.TaScheduleAssignments.AsNoTracking().Where(a => a.Id == id)
            .Select(a => new { a.ScopeType, a.ScopeId, a.LegalEntityId }).FirstOrDefaultAsync(ct);
        if (target == null) return NotFound("Không tìm thấy gán lịch.");
        if (!await CanEditAsync(target.LegalEntityId, ct)) return Forbidden(target.LegalEntityId);

        return await AloneOnTargetAsync(target.ScopeType, target.ScopeId, Result.Fail("CONCURRENCY_CONFLICT", TargetBusyMessage), async () =>
        {
            var entity = await _context.TaScheduleAssignments.FirstOrDefaultAsync(a => a.Id == id, ct);
            if (entity == null) return NotFound("Không tìm thấy gán lịch.");

            var concurrency = TaRowVersion.Check(entity.RowVersion, r.RowVersionBase64);
            if (concurrency != null) return concurrency;

            var patternCheck = await CheckWeeklyPatternAsync(r.WeeklyPatternId, entity.LegalEntityId, ct);
            if (patternCheck != null) return patternCheck;

            var from = DateOnly.FromDateTime(r.EffectiveFrom);
            DateOnly? to = r.EffectiveTo.HasValue ? DateOnly.FromDateTime(r.EffectiveTo.Value) : null;
            var conflict = (await _context.TaScheduleAssignments
                    .Where(a => a.Id != id && a.ScopeType == entity.ScopeType && a.ScopeId == entity.ScopeId).ToListAsync(ct))
                .FirstOrDefault(a => a.Overlaps(from, to));
            if (conflict != null) return Result.Fail("SCHEDULE_OVERLAP", OverlapMessage(conflict));

            // T31: chỉ những ngày đổi lịch thật (khoảng thêm / bớt; cả hai khoảng khi đổi mẫu tuần) không được thuộc kỳ đã khóa —
            // sửa ghi chú, hay kéo dài ngày kết thúc sau kỳ đã khóa, vẫn được.
            var changed = TaPeriodLock.ChangedRanges(entity.EffectiveFrom, entity.EffectiveTo, from, to, entity.WeeklyPatternId != r.WeeklyPatternId);
            if (await RefuseIfLockedAsync(entity.LegalEntityId, changed, ct) is { } locked) return locked;

            entity.Update(r.WeeklyPatternId, from, to, r.Note, UserId);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã cập nhật gán lịch.");
        }, ct);
    }

    /// <summary>
    /// Chạy <paramref name="work"/> (đọc gán lịch hiện có → kiểm tra chồng lấn → ghi) một mình trên đối tượng: người thứ
    /// hai ghi cùng đối tượng chờ người thứ nhất xong rồi mới đọc, nên thấy dữ liệu đã ghi và nhận <c>SCHEDULE_OVERLAP</c>
    /// như khi thao tác tuần tự, thay vì cả hai cùng lọt qua bước kiểm tra (T37, spec §9.3).
    /// Kết quả thất bại thì giao dịch được hủy.
    /// </summary>
    /// <param name="busy">Trả về khi chờ quá <see cref="TargetLockTimeout"/> mà người khác vẫn đang ghi.</param>
    private async Task<TResult> AloneOnTargetAsync<TResult>(string scopeType, Guid? scopeId, TResult busy, Func<Task<TResult>> work, CancellationToken ct)
        where TResult : Result
    {
        var database = _context.Database;
        // EF InMemory (unit test): không có giao dịch và không có ghi đồng thời.
        if ((database.ProviderName ?? string.Empty).Contains("InMemory", StringComparison.OrdinalIgnoreCase))
            return await work();

        // Người gọi đã mở giao dịch: khóa theo giao dịch đó; commit / rollback là việc của người gọi.
        if (database.CurrentTransaction != null)
            return await _context.LockTaScheduleTargetAsync(scopeType, scopeId, TargetLockTimeout, ct) ? await work() : busy;

        var attempts = 0;
        return await database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            // Lần thử lại sau lỗi kết nối tạm thời: bỏ thay đổi dở của lần trước để đọc lại từ đầu dưới khóa mới.
            if (attempts++ > 0)
                foreach (var stale in _context.ChangeTracker.Entries<TaScheduleAssignment>().ToList())
                    stale.State = EntityState.Detached;

            await using var tx = await database.BeginTransactionAsync(ct);
            if (!await _context.LockTaScheduleTargetAsync(scopeType, scopeId, TargetLockTimeout, ct)) return busy;

            var result = await work();
            if (result.Success) await tx.CommitAsync(ct);
            else await tx.RollbackAsync(ct);
            return result;
        });
    }

    public async Task<Result> DeleteAssignmentAsync(Guid id, string rowVersionBase64, CancellationToken ct = default)
    {
        var entity = await _context.TaScheduleAssignments.FirstOrDefaultAsync(a => a.Id == id, ct);
        if (entity == null) return NotFound("Không tìm thấy gán lịch.");
        if (!await CanEditAsync(entity.LegalEntityId, ct)) return Forbidden(entity.LegalEntityId);

        var concurrency = TaRowVersion.Check(entity.RowVersion, rowVersionBase64);
        if (concurrency != null) return concurrency;
        if (await RefuseIfLockedAsync(entity.LegalEntityId, new[] { (entity.EffectiveFrom, entity.EffectiveTo) }, ct) is { } locked) return locked;

        _context.TaScheduleAssignments.Remove(entity);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã xóa gán lịch.");
    }

    // ------------------------------------------------------------ Đổi ca theo ngày

    public async Task<Result<BulkUpsertTaDailyOverridesResult>> BulkUpsertDailyOverridesAsync(BulkUpsertTaDailyOverridesRequest r, CancellationToken ct = default)
    {
        var employeeIds = (r.EmployeeIds ?? new()).Where(x => x != Guid.Empty).Distinct().ToList();
        if (employeeIds.Count == 0)
            return Fail<BulkUpsertTaDailyOverridesResult>("EMPLOYEES_REQUIRED", "Phải chọn ít nhất một nhân viên.");
        if (employeeIds.Count > MaxBulkEmployees)
            return Fail<BulkUpsertTaDailyOverridesResult>("TOO_MANY_EMPLOYEES", $"Mỗi lần tối đa {MaxBulkEmployees} nhân viên.");

        var from = DateOnly.FromDateTime(r.FromDate);
        var to = DateOnly.FromDateTime(r.ToDate);
        if (to < from)
            return Fail<BulkUpsertTaDailyOverridesResult>("INVALID_DATE_RANGE", "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        if (to.DayNumber - from.DayNumber + 1 > MaxBulkDays)
            return Fail<BulkUpsertTaDailyOverridesResult>("DATE_RANGE_TOO_LONG", $"Mỗi lần tối đa {MaxBulkDays} ngày.");

        var source = string.IsNullOrWhiteSpace(r.Source) ? TaDailyOverrideSources.Manual : r.Source.Trim();
        if (source != TaDailyOverrideSources.Manual && source != TaDailyOverrideSources.MissionWeekend)
            return Fail<BulkUpsertTaDailyOverridesResult>("INVALID_OVERRIDE_SOURCE", "Nguồn đổi ca chỉ được là Thủ công hoặc Công tác cuối tuần.");

        var isoDays = (r.IsoDaysOfWeek ?? new()).Distinct().ToList();
        if (isoDays.Any(d => d is < 1 or > 7))
            return Fail<BulkUpsertTaDailyOverridesResult>("INVALID_DAY_OF_WEEK", "Thứ trong tuần phải từ 1 (Thứ 2) đến 7 (Chủ nhật).");

        var dates = Enumerable.Range(0, to.DayNumber - from.DayNumber + 1).Select(i => from.AddDays(i))
            .Where(d => isoDays.Count == 0 || isoDays.Contains(IsoDay(d))).ToList();
        if (dates.Count == 0)
            return Fail<BulkUpsertTaDailyOverridesResult>("NO_DATES", "Khoảng ngày không có ngày nào khớp các thứ đã chọn.");

        var employees = await _context.Employees.AsNoTracking()
            .Where(e => employeeIds.Contains(e.Id) && !e.IsDeleted)
            .Select(e => new { e.Id, e.LegalEntityId }).ToListAsync(ct);
        if (employees.Count != employeeIds.Count)
            return Fail<BulkUpsertTaDailyOverridesResult>("EMPLOYEE_NOT_FOUND", "Có nhân viên không tồn tại hoặc đã bị xóa.");

        foreach (var le in employees.Select(e => e.LegalEntityId).Distinct())
        {
            if (!await CanEditAsync(le, ct))
                return Fail<BulkUpsertTaDailyOverridesResult>("FORBIDDEN", ForbiddenMessage(le));
            var patternCheck = await CheckDailyPatternAsync(r.DailyPatternId, le, ct);
            if (patternCheck != null)
                return Fail<BulkUpsertTaDailyOverridesResult>(patternCheck.ErrorCode!, patternCheck.Message!);
        }

        // Ghi theo lô, theo đúng thứ tự nhân viên gửi lên (T37): mỗi lô một giao dịch, có kết quả riêng.
        var legalEntityOf = employees.ToDictionary(e => e.Id, e => e.LegalEntityId);
        var days = employeeIds.SelectMany(id => dates.Select(date => new TaDailyOverrideDay(id, legalEntityOf[id], date, r.DailyPatternId, r.Reason))).ToList();
        // T31: một ngày thuộc kỳ đã khóa (theo pháp nhân của nhân viên) → không đổi ca ngày nào, như mọi lỗi kiểm tra khác ở trên.
        var lockedDay = await FirstLockedDayAsync(days, ct);
        if (lockedDay != null) return Fail<BulkUpsertTaDailyOverridesResult>(lockedDay.ErrorCode!, lockedDay.Message!);
        var result = new BulkUpsertTaDailyOverridesResult();
        await new TaDailyOverrideChunkWriter(_context).WriteAsync(days, source, UserId, result, ct);

        if (result.Chunks.All(chunk => !chunk.Saved))
            // Người khác vừa đổi ca cho cùng nhân viên / ngày (unique EmployeeId + WorkDate) ở mọi lô: không có gì được lưu.
            return Fail<BulkUpsertTaDailyOverridesResult>(TaDailyOverrideChunkWriter.ConflictCode, "Có ngày vừa được người khác đổi ca. Vui lòng tải lại và thử lại.");
        var saved = $"Đã đổi ca: thêm {result.Created}, cập nhật {result.Updated} ngày.";
        return Result<BulkUpsertTaDailyOverridesResult>.Ok(result, result.Failed == 0
            ? saved
            : $"{saved} {TaDailyOverrideChunkWriter.DescribeNotSaved(result)} Hãy tải lại rồi đổi ca lại cho các nhân viên này.");
    }

    public async Task<Result> UpdateDailyOverrideAsync(Guid id, UpdateTaDailyOverrideRequest r, CancellationToken ct = default)
    {
        var entity = await _context.TaDailyOverrides.FirstOrDefaultAsync(o => o.Id == id, ct);
        if (entity == null) return NotFound("Không tìm thấy đổi ca.");
        if (!await CanEditAsync(entity.LegalEntityId, ct)) return Forbidden(entity.LegalEntityId);

        var concurrency = TaRowVersion.Check(entity.RowVersion, r.RowVersionBase64);
        if (concurrency != null) return concurrency;
        if (await _periodLock.RefuseIfLockedAsync(entity.LegalEntityId, entity.WorkDate, entity.WorkDate, ct) is { } locked) return locked;

        var patternCheck = await CheckDailyPatternAsync(r.DailyPatternId, entity.LegalEntityId, ct);
        if (patternCheck != null) return patternCheck;

        entity.Update(r.DailyPatternId, r.Reason, UserId);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã cập nhật đổi ca.");
    }

    public async Task<Result> DeleteDailyOverrideAsync(Guid id, string rowVersionBase64, CancellationToken ct = default)
    {
        var entity = await _context.TaDailyOverrides.FirstOrDefaultAsync(o => o.Id == id, ct);
        if (entity == null) return NotFound("Không tìm thấy đổi ca.");
        if (!await CanEditAsync(entity.LegalEntityId, ct)) return Forbidden(entity.LegalEntityId);

        var concurrency = TaRowVersion.Check(entity.RowVersion, rowVersionBase64);
        if (concurrency != null) return concurrency;
        if (await _periodLock.RefuseIfLockedAsync(entity.LegalEntityId, entity.WorkDate, entity.WorkDate, ct) is { } locked) return locked;

        _context.TaDailyOverrides.Remove(entity);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã bỏ đổi ca, ngày này quay về lịch theo gán lịch.");
    }

    // ------------------------------------------------------------ Helpers

    /// <summary>
    /// T31: lỗi <c>TA_PERIOD_LOCKED</c> khi một trong các khoảng ngày (NULL = không có ngày kết thúc) chạm kỳ đã khóa của pháp nhân
    /// của gán lịch; gán lịch Global (không pháp nhân) xét kỳ đã khóa của mọi pháp nhân.
    /// </summary>
    private async Task<Result?> RefuseIfLockedAsync(Guid? legalEntityId, IEnumerable<(DateOnly From, DateOnly? To)> ranges, CancellationToken ct)
    {
        foreach (var (from, to) in ranges)
        {
            var locked = await _periodLock.ListLockedAsync(legalEntityId is { } le ? new[] { le } : null, from, to, ct);
            if (locked.Count > 0) return TaPeriodLock.Error(locked[0]);
        }
        return null;
    }

    /// <summary>T31: lỗi <c>TA_PERIOD_LOCKED</c> cho ngày đổi ca đầu tiên thuộc kỳ đã khóa của pháp nhân nhân viên; NULL = không có.</summary>
    internal static async Task<Result?> FirstLockedDayAsync(ITaPeriodLockGuard periodLock, IReadOnlyCollection<TaDailyOverrideDay> days, CancellationToken ct)
    {
        if (days.Count == 0) return null;
        var locked = await periodLock.ListLockedAsync(days.Select(d => d.LegalEntityId).Distinct().ToList(),
            days.Min(d => d.WorkDate), days.Max(d => d.WorkDate), ct);
        if (locked.Count == 0) return null;
        foreach (var day in days)
            if (TaPeriodLock.Covering(locked, day.LegalEntityId, day.WorkDate) is { } period) return TaPeriodLock.Error(period);
        return null;
    }

    private Task<Result?> FirstLockedDayAsync(IReadOnlyCollection<TaDailyOverrideDay> days, CancellationToken ct)
        => FirstLockedDayAsync(_periodLock, days, ct);

    /// <summary>ISO: 1 = Thứ 2 … 7 = Chủ nhật.</summary>
    public static int IsoDay(DateOnly date) => date.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)date.DayOfWeek;

    /// <summary>Pháp nhân của đối tượng được gán lịch; null với Global.</summary>
    private async Task<Result<Guid?>> ResolveScopeLegalEntityAsync(string scopeType, Guid? scopeId, CancellationToken ct)
    {
        if (scopeType == TaScheduleScopeTypes.Global)
            return scopeId.HasValue
                ? Result<Guid?>.Fail("GLOBAL_SCOPE_HAS_ID", "Lịch dùng chung toàn tập đoàn không gắn với đối tượng cụ thể.")
                : Result<Guid?>.Ok(null);
        if (!scopeId.HasValue || scopeId.Value == Guid.Empty)
            return Result<Guid?>.Fail("SCOPE_ID_REQUIRED", "Phải chọn đối tượng được gán lịch.");

        var id = scopeId.Value;
        Guid? le = scopeType switch
        {
            TaScheduleScopeTypes.Employee => await _context.Employees.Where(e => e.Id == id && !e.IsDeleted).Select(e => (Guid?)e.LegalEntityId).FirstOrDefaultAsync(ct),
            TaScheduleScopeTypes.OrgUnit => await _context.OrgUnits.Where(o => o.Id == id).Select(o => (Guid?)o.LegalEntityId).FirstOrDefaultAsync(ct),
            TaScheduleScopeTypes.Branch => await _context.Branches.Where(b => b.Id == id && !b.IsDeleted).Select(b => (Guid?)b.LegalEntityId).FirstOrDefaultAsync(ct),
            TaScheduleScopeTypes.LegalEntity => await _context.LegalEntities.Where(l => l.Id == id).Select(l => (Guid?)l.Id).FirstOrDefaultAsync(ct),
            _ => null
        };
        return le.HasValue
            ? Result<Guid?>.Ok(le)
            : Result<Guid?>.Fail("SCOPE_NOT_FOUND", "Đối tượng được gán lịch không tồn tại.");
    }

    private async Task<Result?> CheckWeeklyPatternAsync(Guid patternId, Guid? ownerLegalEntityId, CancellationToken ct)
    {
        var p = await _context.TaWeeklyPatterns.AsNoTracking().FirstOrDefaultAsync(x => x.Id == patternId, ct);
        if (p == null) return Result.Fail("REFERENCE_NOT_FOUND", "Mẫu tuần không tồn tại.");
        if (!p.IsActive) return Result.Fail("REFERENCE_INACTIVE", $"Mẫu tuần '{p.Code}' đang ngừng sử dụng.");
        if (!p.IsUsableFrom(ownerLegalEntityId))
            return Result.Fail("REFERENCE_SCOPE_MISMATCH", $"Mẫu tuần '{p.Code}' thuộc pháp nhân khác; chỉ được chọn mẫu dùng chung hoặc cùng pháp nhân.");
        return null;
    }

    private async Task<Result?> CheckDailyPatternAsync(Guid patternId, Guid ownerLegalEntityId, CancellationToken ct)
    {
        var p = await _context.TaDailyPatterns.AsNoTracking().FirstOrDefaultAsync(x => x.Id == patternId, ct);
        if (p == null) return Result.Fail("REFERENCE_NOT_FOUND", "Mẫu ngày không tồn tại.");
        if (!p.IsActive) return Result.Fail("REFERENCE_INACTIVE", $"Mẫu ngày '{p.Code}' đang ngừng sử dụng.");
        if (!p.IsUsableFrom(ownerLegalEntityId))
            return Result.Fail("REFERENCE_SCOPE_MISMATCH", $"Mẫu ngày '{p.Code}' thuộc pháp nhân khác với nhân viên.");
        return null;
    }

    private static string OverlapMessage(TaScheduleAssignment other)
        => $"Đối tượng đã có gán lịch hiệu lực từ {other.EffectiveFrom:dd/MM/yyyy}"
           + (other.EffectiveTo.HasValue ? $" đến {other.EffectiveTo:dd/MM/yyyy}" : " (chưa có ngày kết thúc)")
           + " chồng lấn khoảng này.";

    private Task<bool> CanEditAsync(Guid? legalEntityId, CancellationToken ct)
        => TaPermissions.HasAsync(_permissionResolver, UserId, EditPermission, legalEntityId, ct);

    private static string ForbiddenMessage(Guid? legalEntityId) => legalEntityId.HasValue
        ? $"Bạn không có quyền {EditPermission} tại pháp nhân này."
        : $"Lịch dùng chung tập đoàn cần quyền {EditPermission} ở phạm vi toàn hệ thống (Global).";

    private static Result Forbidden(Guid? legalEntityId) => Result.Fail("FORBIDDEN", ForbiddenMessage(legalEntityId));

    private static Result NotFound(string message) => Result.Fail("NOT_FOUND", message);

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);
}
