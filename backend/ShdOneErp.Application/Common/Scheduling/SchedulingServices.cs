using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.System;

namespace ShdOneErp.Application.Common.Scheduling;

// FND-CAL + FND-TMR (CRM Phase B — B0, DEC-15).

public static class SchedulingPermissions
{
    public const string CalendarManage = "system.calendar.manage";
}

public interface IBusinessCalendarService
{
    /// <summary>Lịch áp dụng: chi nhánh → khối → pháp nhân → lịch mặc định → VN_DEFAULT trong code.</summary>
    Task<CalendarSnapshot> ResolveAsync(Guid? legalEntityId, Guid? businessUnitId, Guid? branchId, CancellationToken ct = default);
    Task<CalendarSnapshot?> LoadAsync(Guid calendarId, CancellationToken ct = default);
}

/// <summary>Hẹn giờ bền vững. Không SaveChanges — lưu cùng nghiệp vụ.</summary>
public interface ITimerService
{
    /// <summary>Đặt hẹn giờ; hẹn giờ đang chờ cùng (loại, thực thể, khóa) bị hủy.</summary>
    Task ScheduleAsync(string timerType, string entityType, Guid entityId, DateTime dueAtUtc, object? payload, string correlationKey, CancellationToken ct = default);

    /// <summary>Hủy các hẹn giờ đang chờ của thực thể (lọc theo loại nếu có).</summary>
    Task<int> CancelAsync(Guid entityId, IReadOnlyCollection<string>? timerTypes = null, CancellationToken ct = default);
}

/// <summary>Xử lý một loại hẹn giờ. Worker gọi trong scope riêng, rồi lưu thay đổi của handler + trạng thái hẹn giờ một lần.</summary>
public interface ITimerHandler
{
    string TimerType { get; }
    Task HandleAsync(SysTimer timer, CancellationToken ct);
}

public class BusinessCalendarService : IBusinessCalendarService
{
    private readonly IShdOneErpDbContext _context;

    public BusinessCalendarService(IShdOneErpDbContext context) => _context = context;

    public async Task<CalendarSnapshot> ResolveAsync(Guid? legalEntityId, Guid? businessUnitId, Guid? branchId, CancellationToken ct = default)
    {
        var scopeIds = new List<Guid>();
        if (branchId is { } br) scopeIds.Add(br);
        if (businessUnitId is { } bu) scopeIds.Add(businessUnitId.Value);
        if (legalEntityId is { } le) scopeIds.Add(le);

        Guid? calendarId = null;
        if (scopeIds.Count > 0)
        {
            var assignments = await _context.BusinessCalendarAssignments.AsNoTracking()
                .Where(a => scopeIds.Contains(a.ScopeId)).ToListAsync(ct);
            calendarId = (branchId is { } b ? assignments.FirstOrDefault(a => a.ScopeType == BusinessCalendarAssignment.ScopeTypes.Branch && a.ScopeId == b) : null)?.CalendarId
                         ?? (businessUnitId is { } u ? assignments.FirstOrDefault(a => a.ScopeType == BusinessCalendarAssignment.ScopeTypes.BusinessUnit && a.ScopeId == u) : null)?.CalendarId
                         ?? (legalEntityId is { } l ? assignments.FirstOrDefault(a => a.ScopeType == BusinessCalendarAssignment.ScopeTypes.LegalEntity && a.ScopeId == l) : null)?.CalendarId;
        }
        calendarId ??= await _context.BusinessCalendars.AsNoTracking().Where(c => c.IsDefault && c.IsActive).Select(c => (Guid?)c.Id).FirstOrDefaultAsync(ct);
        if (calendarId is { } id && await LoadAsync(id, ct) is { } snap)
            return snap;
        return CalendarSnapshot.VietnamDefault();
    }

    public async Task<CalendarSnapshot?> LoadAsync(Guid calendarId, CancellationToken ct = default)
    {
        var cal = await _context.BusinessCalendars.AsNoTracking().Include(c => c.Hours).Include(c => c.Holidays)
            .FirstOrDefaultAsync(c => c.Id == calendarId && c.IsActive, ct);
        return cal is null ? null : ToSnapshot(cal);
    }

    public static CalendarSnapshot ToSnapshot(BusinessCalendar cal) => new(
        cal.Code,
        CalendarSnapshot.ResolveTimeZone(cal.TimeZoneId),
        cal.Hours.GroupBy(h => h.DayOfWeek).ToDictionary(g => g.Key,
            g => (IReadOnlyList<(TimeSpan, TimeSpan)>)g.OrderBy(h => h.StartTime).Select(h => (h.StartTime, h.EndTime)).ToList()),
        cal.Holidays.GroupBy(h => DateOnly.FromDateTime(h.Date)).ToDictionary(g => g.Key, g => g.First().IsWorkingDay));
}

public class TimerService : ITimerService
{
    private readonly IShdOneErpDbContext _context;

    public TimerService(IShdOneErpDbContext context) => _context = context;

    public async Task ScheduleAsync(string timerType, string entityType, Guid entityId, DateTime dueAtUtc, object? payload, string correlationKey,
        CancellationToken ct = default)
    {
        var existing = await _context.SysTimers
            .Where(t => t.TimerType == timerType && t.EntityId == entityId && t.CorrelationKey == correlationKey && t.Status == SysTimer.Statuses.Pending)
            .ToListAsync(ct);
        foreach (var e in existing.Concat(_context.SysTimers.Local.Where(t => t.TimerType == timerType && t.EntityId == entityId
                     && t.CorrelationKey == correlationKey && t.Status == SysTimer.Statuses.Pending)).Distinct())
            e.Cancel();
        _context.SysTimers.Add(new SysTimer(timerType, entityType, entityId, dueAtUtc,
            payload is null ? null : JsonSerializer.Serialize(payload), correlationKey));
    }

    public async Task<int> CancelAsync(Guid entityId, IReadOnlyCollection<string>? timerTypes = null, CancellationToken ct = default)
    {
        var types = timerTypes?.ToList();
        var pending = await _context.SysTimers
            .Where(t => t.EntityId == entityId && t.Status == SysTimer.Statuses.Pending && (types == null || types.Contains(t.TimerType)))
            .ToListAsync(ct);
        var local = _context.SysTimers.Local.Where(t => t.EntityId == entityId && t.Status == SysTimer.Statuses.Pending
                                                         && (types == null || types.Contains(t.TimerType)));
        var all = pending.Concat(local).Distinct().ToList();
        foreach (var t in all) t.Cancel();
        return all.Count;
    }
}

// ---------------------------------------------------------------- quản trị lịch (SCR-SYS-CAL)

public class BusinessCalendarDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string TimeZoneId { get; set; } = string.Empty;
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public bool IsDefault { get; set; }
    public bool IsActive { get; set; }
    public int HolidayCount { get; set; }
    public int AssignmentCount { get; set; }
    public string? WeeklySummary { get; set; }
    public List<BusinessCalendarHourDto> Hours { get; set; } = new();
    public List<BusinessCalendarHolidayDto> Holidays { get; set; } = new();
    public List<BusinessCalendarAssignmentDto> Assignments { get; set; } = new();
    public string? RowVersion { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public byte[]? RowVersionBytes { get; set; }
}

public class BusinessCalendarHourDto
{
    public int DayOfWeek { get; set; }
    /// <summary>"HH:mm".</summary>
    public string Start { get; set; } = "08:00";
    public string End { get; set; } = "18:00";
}

public class BusinessCalendarHolidayDto
{
    public Guid? Id { get; set; }
    public DateTime Date { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool IsWorkingDay { get; set; }
}

public class BusinessCalendarAssignmentDto
{
    public Guid? Id { get; set; }
    public string ScopeType { get; set; } = "BusinessUnit";
    public Guid ScopeId { get; set; }
    public string? ScopeName { get; set; }
}

public class SaveBusinessCalendarRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string TimeZoneId { get; set; } = "SE Asia Standard Time";
    public Guid? LegalEntityId { get; set; }
    public bool IsDefault { get; set; }
    public bool IsActive { get; set; } = true;
    public List<BusinessCalendarHourDto> Hours { get; set; } = new();
    public List<BusinessCalendarHolidayDto> Holidays { get; set; } = new();
    public List<BusinessCalendarAssignmentDto> Assignments { get; set; } = new();
    public string? RowVersion { get; set; }
}

public class CalendarPreviewRequest
{
    public Guid? CalendarId { get; set; }
    public Guid? LegalEntityId { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public Guid? BranchId { get; set; }
    public DateTime StartUtc { get; set; }
    public int Minutes { get; set; }
}

public class CalendarPreviewResultDto
{
    public string CalendarCode { get; set; } = string.Empty;
    public DateTime StartUtc { get; set; }
    public DateTime EffectiveStartUtc { get; set; }
    public DateTime DueUtc { get; set; }
    public string TimeZoneId { get; set; } = string.Empty;
}

public interface IBusinessCalendarAdminService
{
    Task<Result<Guid>> CreateAsync(SaveBusinessCalendarRequest request, CancellationToken ct = default);
    Task<Result<Guid>> UpdateAsync(Guid id, SaveBusinessCalendarRequest request, CancellationToken ct = default);
    Task<Result<CalendarPreviewResultDto>> PreviewAsync(CalendarPreviewRequest request, CancellationToken ct = default);
}

public interface IBusinessCalendarReadService
{
    Task<IReadOnlyList<BusinessCalendarDto>> GetListAsync(CancellationToken ct = default);
    Task<BusinessCalendarDto?> GetByIdAsync(Guid id, CancellationToken ct = default);
}

public class BusinessCalendarAdminService : IBusinessCalendarAdminService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IBusinessCalendarService _calendars;

    public BusinessCalendarAdminService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IBusinessCalendarService calendars)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _calendars = calendars;
    }

    public async Task<Result<Guid>> CreateAsync(SaveBusinessCalendarRequest request, CancellationToken ct = default)
    {
        if (!await CanManageAsync(ct))
            return Result<Guid>.Fail("FORBIDDEN", "Quản lý lịch làm việc cần quyền system.calendar.manage.");
        var code = (request.Code ?? string.Empty).Trim().ToUpperInvariant();
        if (await _context.BusinessCalendars.AnyAsync(c => c.Code == code, ct))
            return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã lịch {code} đã tồn tại.");
        BusinessCalendar cal;
        try
        {
            cal = new BusinessCalendar(code, request.Name, request.TimeZoneId, request.LegalEntityId, _currentUser.UserId);
            var applied = await ApplyAsync(cal, request, isNew: true, ct);
            if (applied is not null) return Result<Guid>.Fail("VALIDATION_ERROR", applied);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", ex.Message);
        }
        _context.BusinessCalendars.Add(cal);
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(cal.Id, $"Đã tạo lịch {cal.Code}.");
    }

    public async Task<Result<Guid>> UpdateAsync(Guid id, SaveBusinessCalendarRequest request, CancellationToken ct = default)
    {
        if (!await CanManageAsync(ct))
            return Result<Guid>.Fail("FORBIDDEN", "Quản lý lịch làm việc cần quyền system.calendar.manage.");
        var cal = await _context.BusinessCalendars.Include(c => c.Hours).Include(c => c.Holidays).FirstOrDefaultAsync(c => c.Id == id, ct);
        if (cal is null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy lịch.");
        if (!RowVersionMatches(cal.RowVersion, request.RowVersion))
            return Result<Guid>.Fail("CONCURRENCY_CONFLICT", "Lịch đã bị người khác sửa, vui lòng tải lại.");
        try
        {
            cal.Update(request.Name, request.TimeZoneId, request.LegalEntityId, request.IsActive, _currentUser.UserId);
            var applied = await ApplyAsync(cal, request, isNew: false, ct);
            if (applied is not null) return Result<Guid>.Fail("VALIDATION_ERROR", applied);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", ex.Message);
        }
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result<Guid>.Fail("CONCURRENCY_CONFLICT", "Lịch đã bị người khác sửa, vui lòng tải lại.");
        }
        return Result<Guid>.Ok(cal.Id, "Đã lưu lịch.");
    }

    public async Task<Result<CalendarPreviewResultDto>> PreviewAsync(CalendarPreviewRequest request, CancellationToken ct = default)
    {
        if (request.Minutes is < 0 or > 60 * 24 * 60)
            return Result<CalendarPreviewResultDto>.Fail("VALIDATION_ERROR", "Số phút phải trong 0–86400.");
        var snap = request.CalendarId is { } cid
            ? await _calendars.LoadAsync(cid, ct)
            : await _calendars.ResolveAsync(request.LegalEntityId, request.BusinessUnitId, request.BranchId, ct);
        if (snap is null) return Result<CalendarPreviewResultDto>.Fail("NOT_FOUND", "Không tìm thấy lịch.");
        var start = DateTime.SpecifyKind(request.StartUtc, DateTimeKind.Utc);
        return Result<CalendarPreviewResultDto>.Ok(new CalendarPreviewResultDto
        {
            CalendarCode = snap.Code,
            StartUtc = start,
            EffectiveStartUtc = BusinessCalendarMath.AddWorkingMinutes(snap, start, 0),
            DueUtc = BusinessCalendarMath.AddWorkingMinutes(snap, start, request.Minutes),
            TimeZoneId = snap.TimeZone.Id
        });
    }

    private async Task<string?> ApplyAsync(BusinessCalendar cal, SaveBusinessCalendarRequest r, bool isNew, CancellationToken ct)
    {
        var hours = new List<(int, TimeSpan, TimeSpan)>();
        foreach (var h in r.Hours)
        {
            if (!TimeSpan.TryParse(h.Start, out var s) || !TimeSpan.TryParse(h.End, out var e))
                return $"Giờ không hợp lệ ở {h.Start}–{h.End}.";
            hours.Add((h.DayOfWeek, s, e));
        }
        if (hours.Count == 0) return "Lịch phải có ít nhất một khung giờ làm việc.";
        cal.ReplaceHours(hours);

        if (r.Holidays.GroupBy(h => h.Date.Date).Any(g => g.Count() > 1))
            return "Mỗi ngày chỉ khai báo một lần trong danh sách ngày nghỉ / làm bù.";
        cal.Holidays.Clear();
        foreach (var h in r.Holidays)
            cal.Holidays.Add(new BusinessCalendarHoliday(cal.Id, h.Date, h.Name, h.IsWorkingDay));

        if (r.IsDefault && !cal.IsDefault)
        {
            foreach (var other in await _context.BusinessCalendars.Where(c => c.IsDefault && c.Id != cal.Id).ToListAsync(ct))
                other.SetDefault(false);
            cal.SetDefault(true);
        }
        else if (!r.IsDefault && cal.IsDefault)
        {
            cal.SetDefault(false);
        }

        // Gán phạm vi: mỗi phạm vi chỉ một lịch — gán sang lịch này thì chuyển khỏi lịch cũ
        var scopeIds = r.Assignments.Select(a => a.ScopeId).ToList();
        var existing = await _context.BusinessCalendarAssignments.Where(a => a.CalendarId == cal.Id || scopeIds.Contains(a.ScopeId)).ToListAsync(ct);
        foreach (var a in existing.Where(a => a.CalendarId == cal.Id && !r.Assignments.Any(x => x.ScopeId == a.ScopeId && x.ScopeType == a.ScopeType)))
            _context.BusinessCalendarAssignments.Remove(a);
        foreach (var a in r.Assignments)
        {
            var hit = existing.FirstOrDefault(x => x.ScopeId == a.ScopeId && x.ScopeType == a.ScopeType);
            if (hit is null)
                _context.BusinessCalendarAssignments.Add(new BusinessCalendarAssignment(cal.Id, a.ScopeType, a.ScopeId));
            else if (hit.CalendarId != cal.Id)
                hit.Reassign(cal.Id);
        }
        return null;
    }

    private async Task<bool> CanManageAsync(CancellationToken ct) =>
        _currentUser.IsAdmin
        || (_currentUser.UserId is { } uid && await _permissions.HasAnyScopePermissionAsync(uid, SchedulingPermissions.CalendarManage, ct));

    private static bool RowVersionMatches(byte[] current, string? expected)
    {
        if (string.IsNullOrWhiteSpace(expected)) return true;
        try { return current.SequenceEqual(Convert.FromBase64String(expected)); }
        catch (FormatException) { return false; }
    }
}
