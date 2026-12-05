using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Ghi danh mục thiết lập chấm công (TA_CORE_SPEC_V1 §3.1–3.2, gói TA-1).
/// Quy tắc chung:
///  - Mục dùng chung (LegalEntityId = null) cần quyền <c>ta.setup.manage</c> ở scope Global; mục riêng cần quyền đó tại pháp nhân.
///  - Mã không trùng giữa mục dùng chung và mục riêng; mã và phạm vi bất biến sau khi tạo.
///  - Mục được tham chiếu (rule, bộ hệ số OT, ca, mẫu ngày) phải đang dùng và là mục dùng chung hoặc cùng pháp nhân.
///  - Không xóa; chỉ ngừng / kích hoạt. Không ngừng mục đang được mục khác (đang dùng) tham chiếu.
/// </summary>
public class TaSetupWriteService : ITaSetupWriteService
{
    public const string ManagePermission = "ta.setup.manage";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public TaSetupWriteService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    private Guid? UserId => _currentUser.UserId;

    // ------------------------------------------------------------ Rule nhận log

    public Task<Result<Guid>> CreateLogRuleAsync(CreateTaLogRuleRequest r, CancellationToken ct = default)
        => CreateAsync(_context.TaLogRules, r,
            () => Task.FromResult<Result?>(null),
            () => new TaLogRule(r.LegalEntityId, r.Code, r.Name, r.BeforeTimeInMinutes, r.AfterTimeInMinutes, r.BeforeTimeOutMinutes,
                r.AfterTimeOutMinutes, r.RejectDuplicateWithinMinutes, UserId), ct);

    public Task<Result> UpdateLogRuleAsync(Guid id, UpdateTaLogRuleRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.TaLogRules, id, r.RowVersionBase64, _ => Task.FromResult<Result?>(null),
            e => e.Update(r.Name, r.BeforeTimeInMinutes, r.AfterTimeInMinutes, r.BeforeTimeOutMinutes, r.AfterTimeOutMinutes,
                r.RejectDuplicateWithinMinutes, UserId), ct);

    // ------------------------------------------------------------ Rule trễ / sớm

    public Task<Result<Guid>> CreateLateEarlyRuleAsync(CreateTaLateEarlyRuleRequest r, CancellationToken ct = default)
        => CreateAsync(_context.TaLateEarlyRules, r,
            () => Task.FromResult<Result?>(null),
            () => new TaLateEarlyRule(r.LegalEntityId, r.Code, r.Name, r.AllowLateInMinutes, r.AllowEarlyOutMinutes,
                r.BasedOnShiftEndPoints, r.ApplyOnHoliday, UserId), ct);

    public Task<Result> UpdateLateEarlyRuleAsync(Guid id, UpdateTaLateEarlyRuleRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.TaLateEarlyRules, id, r.RowVersionBase64, _ => Task.FromResult<Result?>(null),
            e => e.Update(r.Name, r.AllowLateInMinutes, r.AllowEarlyOutMinutes, r.BasedOnShiftEndPoints, r.ApplyOnHoliday, UserId), ct);

    // ------------------------------------------------------------ Rule chung

    public Task<Result<Guid>> CreateGeneralRuleAsync(CreateTaGeneralRuleRequest r, CancellationToken ct = default)
        => CreateAsync(_context.TaGeneralRules, r,
            () => Task.FromResult<Result?>(null),
            () => new TaGeneralRule(r.LegalEntityId, r.Code, r.Name, ToValues(r), UserId), ct);

    public Task<Result> UpdateGeneralRuleAsync(Guid id, UpdateTaGeneralRuleRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.TaGeneralRules, id, r.RowVersionBase64, _ => Task.FromResult<Result?>(null),
            e => e.Update(r.Name, ToValues(r), UserId), ct);

    private static TaGeneralRuleValues ToValues(ITaGeneralRuleFields r) => new(
        r.WorkingRoundingMinutes, r.WorkingRoundingFormula, r.CardCountDecimals, r.CardCountRoundingFormula, r.HalfCardCountRounding,
        r.OtMinimumMinutes, r.OtBlockMinutes, r.OtRoundingFormula, r.CardCountMode ?? TaCardCountModes.Ratio,
        r.Thresholds?.Select(t => new TaCardCountThreshold(t.MinMinutes, t.CardCount)).ToList(),
        r.CardCountIfMissingLog);

    // ------------------------------------------------------------ Bộ hệ số OT

    public Task<Result<Guid>> CreateOtScaleSetAsync(CreateTaOtScaleSetRequest r, CancellationToken ct = default)
        => CreateAsync(_context.TaOtScaleSets, r,
            () => Task.FromResult<Result?>(null),
            () => new TaOtScaleSet(r.LegalEntityId, r.Code, r.Name, ToLines(r.Lines), UserId), ct);

    public Task<Result> UpdateOtScaleSetAsync(Guid id, UpdateTaOtScaleSetRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.TaOtScaleSets.Include(x => x.Lines), id, r.RowVersionBase64,
            async set =>
            {
                // Không bỏ mức OT mà ca đang dùng sử dụng
                var keep = (r.Lines ?? new()).Select(l => l.OtIndex).ToHashSet();
                var shifts = await _context.TaShifts.AsNoTracking().Include(s => s.Periods)
                    .Where(s => s.OtScaleSetId == set.Id && s.IsActive).ToListAsync(ct);
                var broken = shifts.Where(s => s.UsedOtIndexes.Any(i => !keep.Contains(i))).Select(s => s.Code).ToList();
                return broken.Count > 0
                    ? Result.Fail("OT_INDEX_IN_USE", $"Không thể bỏ mức OT đang được ca sử dụng: {string.Join(", ", broken)}.")
                    : null;
            },
            e => e.Update(r.Name, ToLines(r.Lines), UserId), ct);

    private static IEnumerable<TaOtScaleLineValues> ToLines(IEnumerable<TaOtScaleLineDto>? lines)
        => (lines ?? Enumerable.Empty<TaOtScaleLineDto>())
            .Select(l => new TaOtScaleLineValues(l.OtIndex, l.Name, l.DayType, l.IsNight, l.RatePercent)).ToList();

    // ------------------------------------------------------------ Ca

    public Task<Result<Guid>> CreateShiftAsync(CreateTaShiftRequest r, CancellationToken ct = default)
        => CreateAsync(_context.TaShifts, r,
            () => CheckShiftReferencesAsync(r.LegalEntityId, r, ct),
            () => new TaShift(r.LegalEntityId, r.Code, r.Name, ToValues(r), UserId), ct);

    public Task<Result> UpdateShiftAsync(Guid id, UpdateTaShiftRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.TaShifts.Include(x => x.Periods), id, r.RowVersionBase64,
            shift => CheckShiftReferencesAsync(shift.LegalEntityId, r, ct),
            e => e.Update(r.Name, ToValues(r), UserId), ct);

    private static TaShiftValues ToValues(ITaShiftFields r) => new(
        r.Description, r.ShiftCardCount, r.LogRuleId, r.LateEarlyRuleId, r.GeneralRuleId, r.OtScaleSetId, r.IsAttendanceExempt,
        (r.Periods ?? new()).Select(p => new TaShiftPeriodValues(p.StartOffsetMinutes, p.EndOffsetMinutes, p.IsWorking,
            p.UseForCardCount, p.IsRequired, p.OtIndex, p.AutoApproveOt)).ToList());

    private async Task<Result?> CheckShiftReferencesAsync(Guid? shiftLegalEntityId, ITaShiftFields r, CancellationToken ct)
    {
        var check = await CheckReferenceAsync(_context.TaLogRules, r.LogRuleId, shiftLegalEntityId, "Quy tắc nhận log", ct)
                    ?? await CheckReferenceAsync(_context.TaLateEarlyRules, r.LateEarlyRuleId, shiftLegalEntityId, "Quy tắc trễ / sớm", ct)
                    ?? await CheckReferenceAsync(_context.TaGeneralRules, r.GeneralRuleId, shiftLegalEntityId, "Quy tắc chung", ct)
                    ?? await CheckReferenceAsync(_context.TaOtScaleSets, r.OtScaleSetId, shiftLegalEntityId, "Bộ hệ số OT", ct);
        if (check != null) return check;

        if (r.OtScaleSetId.HasValue)
        {
            var set = await _context.TaOtScaleSets.AsNoTracking().Include(s => s.Lines).FirstAsync(s => s.Id == r.OtScaleSetId.Value, ct);
            var missing = (r.Periods ?? new()).Where(p => p.OtIndex > 0 && !set.HasOtIndex(p.OtIndex))
                .Select(p => $"OT{p.OtIndex}").Distinct().ToList();
            if (missing.Count > 0)
                return Result.Fail("OT_INDEX_NOT_IN_SCALE", $"Bộ hệ số OT '{set.Code}' chưa khai báo {string.Join(", ", missing)}.");
        }
        return null;
    }

    // ------------------------------------------------------------ Mẫu ngày

    public Task<Result<Guid>> CreateDailyPatternAsync(CreateTaDailyPatternRequest r, CancellationToken ct = default)
        => CreateAsync(_context.TaDailyPatterns, r,
            () => CheckReferenceAsync(_context.TaShifts, r.ShiftId, r.LegalEntityId, "Ca", ct),
            () => new TaDailyPattern(r.LegalEntityId, r.Code, r.Name, r.ShiftId, r.RequiredOneShift, UserId), ct);

    public Task<Result> UpdateDailyPatternAsync(Guid id, UpdateTaDailyPatternRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.TaDailyPatterns, id, r.RowVersionBase64,
            p => CheckReferenceAsync(_context.TaShifts, r.ShiftId, p.LegalEntityId, "Ca", ct),
            e => e.Update(r.Name, r.ShiftId, r.RequiredOneShift, UserId), ct);

    // ------------------------------------------------------------ Mẫu tuần

    public Task<Result<Guid>> CreateWeeklyPatternAsync(CreateTaWeeklyPatternRequest r, CancellationToken ct = default)
        => CreateAsync(_context.TaWeeklyPatterns, r,
            () => CheckDayPatternsAsync(DayIds(r), r.LegalEntityId, ct),
            () => new TaWeeklyPattern(r.LegalEntityId, r.Code, r.Name, DayIds(r), UserId), ct);

    public Task<Result> UpdateWeeklyPatternAsync(Guid id, UpdateTaWeeklyPatternRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.TaWeeklyPatterns, id, r.RowVersionBase64,
            w => CheckDayPatternsAsync(DayIds(r), w.LegalEntityId, ct),
            e => e.Update(r.Name, DayIds(r), UserId), ct);

    private static IReadOnlyList<Guid> DayIds(ITaWeeklyPatternFields r)
        => new[] { r.MonPatternId, r.TuePatternId, r.WedPatternId, r.ThuPatternId, r.FriPatternId, r.SatPatternId, r.SunPatternId };

    private async Task<Result?> CheckDayPatternsAsync(IReadOnlyList<Guid> ids, Guid? ownerLegalEntityId, CancellationToken ct)
    {
        foreach (var id in ids.Where(x => x != Guid.Empty).Distinct())
        {
            var check = await CheckReferenceAsync(_context.TaDailyPatterns, id, ownerLegalEntityId, "Mẫu ngày", ct);
            if (check != null) return check;
        }
        return null;
    }

    // ------------------------------------------------------------ Loại nghỉ

    public Task<Result<Guid>> CreateLeaveTypeAsync(CreateTaLeaveTypeRequest r, CancellationToken ct = default)
        => CreateAsync(_context.TaLeaveTypes, r,
            () => Task.FromResult<Result?>(null),
            () => new TaLeaveType(r.LegalEntityId, r.Code, r.Name, ToValues(r), UserId), ct);

    public Task<Result> UpdateLeaveTypeAsync(Guid id, UpdateTaLeaveTypeRequest r, CancellationToken ct = default)
        => UpdateAsync(_context.TaLeaveTypes, id, r.RowVersionBase64, _ => Task.FromResult<Result?>(null),
            e => e.Update(r.Name, ToValues(r), UserId), ct);

    private static TaLeaveTypeValues ToValues(ITaLeaveTypeFields r) => new(
        r.PayType, r.DeductBalance, r.AllowDay, r.AllowHalfDay, r.AllowHour, r.RequiresAttachment, r.MaxDaysPerRequest, r.OrderIndex);

    // ------------------------------------------------------------ Cài đặt pháp nhân

    public async Task<Result> SaveLegalEntitySettingAsync(Guid legalEntityId, SaveTaLegalEntitySettingRequest r, CancellationToken ct = default)
    {
        if (!await CanManageAsync(legalEntityId, ct)) return Forbidden(legalEntityId);
        if (!await _context.LegalEntities.AnyAsync(x => x.Id == legalEntityId, ct))
            return Result.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");
        if (r.DefaultCalendarId.HasValue)
        {
            var calendarOk = await _context.BusinessCalendars.AnyAsync(c => c.Id == r.DefaultCalendarId.Value && c.IsActive
                && (c.LegalEntityId == null || c.LegalEntityId == legalEntityId), ct);
            if (!calendarOk)
                return Result.Fail("CALENDAR_NOT_FOUND", "Lịch nghỉ lễ không tồn tại, đã ngừng dùng hoặc thuộc pháp nhân khác.");
        }

        var values = new TaLegalEntitySettingValues(r.NightStartMinutes, r.NightEndMinutes, r.PeriodStartDay, r.CompOffEnabled,
            r.CompOffExpiryMonths, r.ConfirmationDays, r.OtLateRegistrationDays, r.MobilePhotoRequired, r.DefaultCalendarId);

        var existing = await _context.TaLegalEntitySettings.FirstOrDefaultAsync(x => x.LegalEntityId == legalEntityId, ct);
        if (existing == null)
        {
            _context.TaLegalEntitySettings.Add(new TaLegalEntitySetting(legalEntityId, values, UserId));
        }
        else
        {
            var concurrency = TaRowVersion.Check(existing.RowVersion, r.RowVersionBase64);
            if (concurrency != null) return concurrency;
            existing.Update(values, UserId);
        }

        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (existing == null && TaDbErrors.IsDuplicateKey(ex))
        {
            // Người khác vừa lưu cài đặt lần đầu cho pháp nhân này (unique theo LegalEntityId).
            return Result.Fail("CONCURRENCY_CONFLICT", "Cài đặt của pháp nhân vừa được người khác lưu. Vui lòng tải lại trang.");
        }
        return Result.Ok("Đã lưu cài đặt chấm công của pháp nhân.");
    }

    // ------------------------------------------------------------ Trạng thái

    public async Task<Result> ChangeStatusAsync(string catalogKey, Guid id, bool activate, ChangeTaStatusRequest request, CancellationToken ct = default)
    {
        TaConfigItem? item = catalogKey.ToLowerInvariant() switch
        {
            TaSetupKeys.LogRules => await _context.TaLogRules.FirstOrDefaultAsync(x => x.Id == id, ct),
            TaSetupKeys.LateEarlyRules => await _context.TaLateEarlyRules.FirstOrDefaultAsync(x => x.Id == id, ct),
            TaSetupKeys.GeneralRules => await _context.TaGeneralRules.FirstOrDefaultAsync(x => x.Id == id, ct),
            TaSetupKeys.OtScaleSets => await _context.TaOtScaleSets.FirstOrDefaultAsync(x => x.Id == id, ct),
            TaSetupKeys.Shifts => await _context.TaShifts.FirstOrDefaultAsync(x => x.Id == id, ct),
            TaSetupKeys.DailyPatterns => await _context.TaDailyPatterns.FirstOrDefaultAsync(x => x.Id == id, ct),
            TaSetupKeys.WeeklyPatterns => await _context.TaWeeklyPatterns.FirstOrDefaultAsync(x => x.Id == id, ct),
            TaSetupKeys.LeaveTypes => await _context.TaLeaveTypes.FirstOrDefaultAsync(x => x.Id == id, ct),
            _ => null
        };
        if (item == null) return NotFound();
        if (!await CanManageAsync(item.LegalEntityId, ct)) return Forbidden(item.LegalEntityId);

        var concurrency = TaRowVersion.Check(item.RowVersion, request.RowVersionBase64);
        if (concurrency != null) return concurrency;

        if (activate)
        {
            // Kích hoạt lại không được tạo ra mục đang dùng trỏ tới mục đã ngừng (vd. ngừng ca → ngừng rule → bật lại ca).
            var broken = await FindBrokenReferencesAsync(item, ct);
            if (broken != null) return broken;
            item.Activate(UserId);
        }
        else
        {
            var dependents = await FindActiveDependentsAsync(item, ct);
            if (dependents != null) return Result.Fail("HAS_DEPENDENT_RECORDS", dependents);
            item.Deactivate(UserId);
        }

        await _context.SaveChangesAsync(ct);
        return Result.Ok(activate ? "Đã kích hoạt." : "Đã ngừng sử dụng.");
    }

    /// <summary>Mục sắp kích hoạt lại phải trỏ tới các mục còn tồn tại, đang dùng và đúng phạm vi; null nếu hợp lệ.</summary>
    private async Task<Result?> FindBrokenReferencesAsync(TaConfigItem item, CancellationToken ct)
    {
        switch (item)
        {
            case TaShift shift:
                var check = await CheckReferenceAsync(_context.TaLogRules, shift.LogRuleId, shift.LegalEntityId, "Quy tắc nhận log", ct)
                            ?? await CheckReferenceAsync(_context.TaLateEarlyRules, shift.LateEarlyRuleId, shift.LegalEntityId, "Quy tắc trễ / sớm", ct)
                            ?? await CheckReferenceAsync(_context.TaGeneralRules, shift.GeneralRuleId, shift.LegalEntityId, "Quy tắc chung", ct)
                            ?? await CheckReferenceAsync(_context.TaOtScaleSets, shift.OtScaleSetId, shift.LegalEntityId, "Bộ hệ số OT", ct);
                if (check != null) return check;
                if (shift.OtScaleSetId.HasValue)
                {
                    var set = await _context.TaOtScaleSets.AsNoTracking().Include(s => s.Lines).FirstAsync(s => s.Id == shift.OtScaleSetId.Value, ct);
                    var otIndexes = await _context.TaShifts.AsNoTracking().Where(s => s.Id == shift.Id)
                        .SelectMany(s => s.Periods).Where(p => p.OtIndex > 0).Select(p => p.OtIndex).Distinct().ToListAsync(ct);
                    var missing = otIndexes.Where(i => !set.HasOtIndex(i)).Select(i => $"OT{i}").ToList();
                    if (missing.Count > 0)
                        return Result.Fail("OT_INDEX_NOT_IN_SCALE", $"Bộ hệ số OT '{set.Code}' không còn {string.Join(", ", missing)} mà ca đang dùng.");
                }
                return null;
            case TaDailyPattern pattern:
                return await CheckReferenceAsync(_context.TaShifts, pattern.ShiftId, pattern.LegalEntityId, "Ca", ct);
            case TaWeeklyPattern weekly:
                return await CheckDayPatternsAsync(weekly.DayPatternIds, weekly.LegalEntityId, ct);
            default:
                return null;
        }
    }

    /// <summary>Trả thông báo nếu còn mục đang dùng tham chiếu đến <paramref name="item"/>; null nếu ngừng được.</summary>
    private async Task<string?> FindActiveDependentsAsync(TaConfigItem item, CancellationToken ct)
    {
        var today = TaClock.Today();
        List<string> codes;
        switch (item)
        {
            case TaLogRule:
                codes = await _context.TaShifts.Where(s => s.IsActive && s.LogRuleId == item.Id).Select(s => s.Code).Take(5).ToListAsync(ct);
                return codes.Count > 0 ? $"Quy tắc đang được ca sử dụng: {string.Join(", ", codes)}." : null;
            case TaLateEarlyRule:
                codes = await _context.TaShifts.Where(s => s.IsActive && s.LateEarlyRuleId == item.Id).Select(s => s.Code).Take(5).ToListAsync(ct);
                return codes.Count > 0 ? $"Quy tắc đang được ca sử dụng: {string.Join(", ", codes)}." : null;
            case TaGeneralRule:
                codes = await _context.TaShifts.Where(s => s.IsActive && s.GeneralRuleId == item.Id).Select(s => s.Code).Take(5).ToListAsync(ct);
                return codes.Count > 0 ? $"Quy tắc đang được ca sử dụng: {string.Join(", ", codes)}." : null;
            case TaOtScaleSet:
                codes = await _context.TaShifts.Where(s => s.IsActive && s.OtScaleSetId == item.Id).Select(s => s.Code).Take(5).ToListAsync(ct);
                return codes.Count > 0 ? $"Bộ hệ số OT đang được ca sử dụng: {string.Join(", ", codes)}." : null;
            case TaShift:
                codes = await _context.TaDailyPatterns.Where(p => p.IsActive && p.ShiftId == item.Id).Select(p => p.Code).Take(5).ToListAsync(ct);
                return codes.Count > 0 ? $"Ca đang được mẫu ngày sử dụng: {string.Join(", ", codes)}." : null;
            case TaDailyPattern:
                var id = item.Id;
                codes = await _context.TaWeeklyPatterns.Where(w => w.IsActive && (w.MonPatternId == id || w.TuePatternId == id
                        || w.WedPatternId == id || w.ThuPatternId == id || w.FriPatternId == id || w.SatPatternId == id || w.SunPatternId == id))
                    .Select(w => w.Code).Take(5).ToListAsync(ct);
                if (codes.Count > 0) return $"Mẫu ngày đang được mẫu tuần sử dụng: {string.Join(", ", codes)}.";
                return await _context.TaDailyOverrides.AnyAsync(o => o.DailyPatternId == id && o.WorkDate >= today, ct)
                    ? "Mẫu ngày đang được dùng cho đổi ca từ hôm nay trở đi."
                    : null;
            case TaWeeklyPattern:
                return await _context.TaScheduleAssignments.AnyAsync(a => a.WeeklyPatternId == item.Id
                        && (a.EffectiveTo == null || a.EffectiveTo >= today), ct)
                    ? "Mẫu tuần đang được gán lịch còn hiệu lực. Hãy kết thúc các gán lịch đó trước."
                    : null;
            default:
                return null;
        }
    }

    // ------------------------------------------------------------ Helpers

    private async Task<Result<Guid>> CreateAsync<T>(DbSet<T> set, TaCreateRequestBase request, Func<Task<Result?>> validate,
        Func<T> factory, CancellationToken ct)
        where T : TaConfigItem
    {
        var legalEntityId = request.LegalEntityId;
        if (!await CanManageAsync(legalEntityId, ct)) return Result<Guid>.Fail("FORBIDDEN", ForbiddenMessage(legalEntityId));

        if (legalEntityId.HasValue && !await _context.LegalEntities.AnyAsync(x => x.Id == legalEntityId.Value, ct))
            return Result<Guid>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");

        var code = TaConfigItem.NormalizeCode(request.Code);
        var duplicate = legalEntityId.HasValue
            ? await set.AnyAsync(x => x.Code == code && (x.LegalEntityId == null || x.LegalEntityId == legalEntityId), ct)
            : await set.AnyAsync(x => x.Code == code, ct);
        if (duplicate)
            return Result<Guid>.Fail("DUPLICATE_CODE", legalEntityId.HasValue
                ? $"Mã '{code}' đã tồn tại trong danh mục dùng chung hoặc của pháp nhân này."
                : $"Mã '{code}' đã được sử dụng (ở danh mục dùng chung hoặc mục riêng của một pháp nhân).");

        var check = await validate();
        if (check != null) return Result<Guid>.Fail(check.ErrorCode!, check.Message!);

        var entity = factory();
        set.Add(entity);
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Hai người tạo cùng mã cùng lúc: kiểm tra trùng ở trên đều qua, unique index của DB chặn người sau.
            if (await set.AsNoTracking().AnyAsync(x => x.Id != entity.Id && x.Code == code && x.LegalEntityId == legalEntityId, ct))
                return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã '{code}' vừa được người khác tạo. Vui lòng chọn mã khác.");
            throw;
        }
        return Result<Guid>.Ok(entity.Id, "Tạo mới thành công.");
    }

    private async Task<Result> UpdateAsync<T>(IQueryable<T> query, Guid id, string? rowVersionBase64, Func<T, Task<Result?>> validate,
        Action<T> apply, CancellationToken ct)
        where T : TaConfigItem
    {
        var entity = await query.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (entity == null) return NotFound();
        if (!await CanManageAsync(entity.LegalEntityId, ct)) return Forbidden(entity.LegalEntityId);

        var concurrency = TaRowVersion.Check(entity.RowVersion, rowVersionBase64);
        if (concurrency != null) return concurrency;

        var check = await validate(entity);
        if (check != null) return check;

        apply(entity);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Cập nhật thành công.");
    }

    /// <summary>Mục tham chiếu (nếu có) phải tồn tại, đang dùng, và là mục dùng chung hoặc cùng pháp nhân với mục chủ.</summary>
    private static async Task<Result?> CheckReferenceAsync<T>(DbSet<T> set, Guid? id, Guid? ownerLegalEntityId, string label, CancellationToken ct)
        where T : TaConfigItem
    {
        if (!id.HasValue) return null;
        var target = await set.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id.Value, ct);
        if (target == null)
            return Result.Fail("REFERENCE_NOT_FOUND", $"{label} không tồn tại.");
        if (!target.IsActive)
            return Result.Fail("REFERENCE_INACTIVE", $"{label} '{target.Code}' đang ngừng sử dụng.");
        if (!target.IsUsableFrom(ownerLegalEntityId))
            return Result.Fail("REFERENCE_SCOPE_MISMATCH", $"{label} '{target.Code}' thuộc pháp nhân khác; chỉ được chọn mục dùng chung hoặc cùng pháp nhân.");
        return null;
    }

    private Task<bool> CanManageAsync(Guid? legalEntityId, CancellationToken ct)
    {
        if (!UserId.HasValue) return Task.FromResult(false);
        return legalEntityId.HasValue
            ? _permissionResolver.HasPermissionAsync(UserId.Value, ManagePermission, legalEntityId.Value, cancellationToken: ct)
            : _permissionResolver.HasGlobalPermissionAsync(UserId.Value, ManagePermission, ct);
    }

    private static string ForbiddenMessage(Guid? legalEntityId) => legalEntityId.HasValue
        ? $"Bạn không có quyền {ManagePermission} tại pháp nhân này."
        : $"Mục dùng chung tập đoàn cần quyền {ManagePermission} ở phạm vi toàn hệ thống (Global).";

    private static Result Forbidden(Guid? legalEntityId) => Result.Fail("FORBIDDEN", ForbiddenMessage(legalEntityId));

    private static Result NotFound() => Result.Fail("NOT_FOUND", "Không tìm thấy mục cấu hình.");
}

internal static class TaRowVersion
{
    public static Result? Check(byte[] current, string? rowVersionBase64)
    {
        byte[] client;
        try
        {
            client = Convert.FromBase64String((rowVersionBase64 ?? string.Empty).Trim().Replace(' ', '+'));
        }
        catch (FormatException)
        {
            return Result.Fail("INVALID_ROW_VERSION", "Phiên bản dữ liệu không hợp lệ. Vui lòng tải lại trang.");
        }

        return current.SequenceEqual(client)
            ? null
            : Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đã bị người khác thay đổi. Vui lòng tải lại trang.");
    }
}

/// <summary>"Hôm nay" theo giờ Việt Nam — máy chủ chạy UTC nên 00:00–07:00 giờ VN vẫn là ngày hôm trước theo UTC.</summary>
internal static class TaClock
{
    private static readonly TimeZoneInfo Vietnam = ShdOneErp.Application.Common.Scheduling.CalendarSnapshot.ResolveTimeZone("SE Asia Standard Time");

    public static DateOnly Today() => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Vietnam));
}

internal static class TaDbErrors
{
    /// <summary>Vi phạm unique index / unique constraint của SQL Server (lỗi 2601 / 2627).</summary>
    public static bool IsDuplicateKey(DbUpdateException ex)
    {
        if (ex is DbUpdateConcurrencyException) return false;
        var message = ex.InnerException?.Message ?? string.Empty;
        return message.Contains("duplicate key", StringComparison.OrdinalIgnoreCase)
               || message.Contains("UNIQUE KEY constraint", StringComparison.OrdinalIgnoreCase);
    }
}
