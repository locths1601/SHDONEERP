using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Calendar;

/// <summary>
/// Lịch công tác tuần (EO-11b, LCT-13). Bản nháp tính trực tiếp từ lịch (SP, đã che sự kiện riêng tư); công bố = chụp lại bản nháp vào
/// EOffice_CalendarWeeklyItems. Người xem (eoffice.meeting.view tại pháp nhân) chỉ thấy bản đang công bố; người soạn
/// (eoffice.meeting.publish tại pháp nhân) thấy cả bản nháp và biết lịch đã đổi sau lần công bố.
/// </summary>
public sealed class CalendarWeeklyService : ICalendarWeeklyService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly ICalendarReader _reader;

    public CalendarWeeklyService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, ICalendarReader reader)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _reader = reader;
    }

    /// <summary>Hôm nay theo giờ Việt Nam; test thay được.</summary>
    public Func<DateTime> UtcNow { get; set; } = () => DateTime.UtcNow;

    private static TimeZoneInfo Zone => CalendarService.BusinessTimeZone;

    public async Task<IReadOnlyList<CalendarWeeklyLegalEntityDto>> GetLegalEntitiesAsync(CancellationToken ct = default)
        => _currentUser.UserId is { } me ? await _reader.GetWeeklyLegalEntitiesAsync(me, ct) : Array.Empty<CalendarWeeklyLegalEntityDto>();

    public async Task<Result<CalendarWeeklyDto>> GetWeekAsync(Guid legalEntityId, string? weekStart, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<CalendarWeeklyDto>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        if (legalEntityId == Guid.Empty || !await Has(EOfficePermissions.MeetingView, legalEntityId, ct))
            return Result<CalendarWeeklyDto>.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.MeetingView} tại pháp nhân này.");
        var monday = ParseWeek(weekStart);
        if (monday == null) return Result<CalendarWeeklyDto>.Fail("CALENDAR_INVALID_WEEK", "Tuần không hợp lệ (yyyy-MM-dd).");

        var canPublish = await Has(EOfficePermissions.MeetingPublish, legalEntityId, ct);
        var stored = await _reader.GetWeeklyAsync(me, legalEntityId, monday.Value, ct);
        var members = await _reader.GetWeeklyMembersAsync(me, legalEntityId, ct);

        var dto = new CalendarWeeklyDto
        {
            LegalEntityId = legalEntityId,
            WeekStart = monday.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            CanPublish = canPublish,
            Members = members.ToList(),
        };
        if (stored.Header is { } h)
        {
            dto.Status = h.Status;
            dto.Note = h.Note;
            dto.PublishCount = h.PublishCount;
            dto.PublishedAtUtc = h.PublishedAtUtc;
            dto.PublishedByName = h.PublishedByName;
            dto.RowVersionBase64 = h.RowVersion != null ? Convert.ToBase64String(h.RowVersion) : null;
        }
        // Người xem chỉ thấy bản đang công bố (SP đã lọc); người soạn thấy cả bản chụp đã thu hồi.
        dto.Published = stored.Items;

        if (canPublish)
        {
            dto.Draft = await BuildDraftAsync(me, legalEntityId, monday.Value, ct);
            dto.HasChangesSincePublish = stored.Header != null && Signature(dto.Draft) != Signature(dto.Published);
        }
        return Result<CalendarWeeklyDto>.Ok(dto);
    }

    public async Task<Result> SaveMembersAsync(SaveCalendarWeeklyMembersRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is null) return Result.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        if (request.LegalEntityId == Guid.Empty || !await Has(EOfficePermissions.MeetingPublish, request.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.MeetingPublish} tại pháp nhân này.");

        var wanted = (request.Members ?? new List<CalendarWeeklyMemberInput>())
            .Where(m => m.UserId != Guid.Empty)
            .GroupBy(m => m.UserId).Select(g => g.First())
            .ToList();
        if (wanted.Count > EOfficeCalendarWeeklyMember.MaxPerLegalEntity)
            return Result.Fail("CALENDAR_WEEKLY_TOO_MANY_MEMBERS", $"Lịch tuần tối đa {EOfficeCalendarWeeklyMember.MaxPerLegalEntity} người.");
        var ids = wanted.Select(m => m.UserId).ToList();
        var activeCount = await _context.Users.CountAsync(u => ids.Contains(u.Id) && u.IsActive, ct);
        if (activeCount != ids.Count)
            return Result.Fail("CALENDAR_INVALID_WEEKLY_MEMBER", "Có người không tồn tại hoặc đã ngừng hoạt động.");

        return await Guard(async () =>
        {
            var existing = await _context.EOfficeCalendarWeeklyMembers.Where(m => m.LegalEntityId == request.LegalEntityId).ToListAsync(ct);
            foreach (var gone in existing.Where(m => !ids.Contains(m.UserId)))
                _context.EOfficeCalendarWeeklyMembers.Remove(gone);
            for (var i = 0; i < wanted.Count; i++)
            {
                var input = wanted[i];
                var row = existing.FirstOrDefault(m => m.UserId == input.UserId);
                if (row == null)
                    _context.EOfficeCalendarWeeklyMembers.Add(new EOfficeCalendarWeeklyMember(request.LegalEntityId, input.UserId, input.DisplayTitle, (i + 1) * 10));
                else
                    row.Update(input.DisplayTitle, (i + 1) * 10);
            }
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã lưu danh sách lịch tuần.");
        });
    }

    public async Task<Result> PublishAsync(PublishCalendarWeeklyRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        if (request.LegalEntityId == Guid.Empty || !await Has(EOfficePermissions.MeetingPublish, request.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.MeetingPublish} tại pháp nhân này.");
        var monday = ParseWeek(request.WeekStart);
        if (monday == null || string.IsNullOrWhiteSpace(request.WeekStart))
            return Result.Fail("CALENDAR_INVALID_WEEK", "Tuần không hợp lệ (yyyy-MM-dd).");

        var schedule = await _context.EOfficeCalendarWeeklySchedules.Include(s => s.Items)
            .FirstOrDefaultAsync(s => s.LegalEntityId == request.LegalEntityId && s.WeekStartDate == monday.Value, ct);
        if (schedule != null)
        {
            var conflict = EOfficeConcurrency.Check(schedule.RowVersion, request.RowVersionBase64);
            if (conflict != null) return conflict;
        }

        var draft = await BuildDraftAsync(me, request.LegalEntityId, monday.Value, ct);
        return await Guard(async () =>
        {
            if (schedule == null)
            {
                schedule = new EOfficeCalendarWeeklySchedule(request.LegalEntityId, monday.Value);
                _context.EOfficeCalendarWeeklySchedules.Add(schedule);
            }
            schedule.Publish(request.Note, draft.Select(ToValues).ToList(), me);
            await _context.SaveChangesAsync(ct);
            return Result.Ok(schedule.PublishCount > 1 ? "Đã công bố lại lịch tuần." : "Đã công bố lịch tuần.");
        });
    }

    public async Task<Result> UnpublishAsync(UnpublishCalendarWeeklyRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        if (request.LegalEntityId == Guid.Empty || !await Has(EOfficePermissions.MeetingPublish, request.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.MeetingPublish} tại pháp nhân này.");
        var monday = ParseWeek(request.WeekStart);
        if (monday == null || string.IsNullOrWhiteSpace(request.WeekStart))
            return Result.Fail("CALENDAR_INVALID_WEEK", "Tuần không hợp lệ (yyyy-MM-dd).");

        var schedule = await _context.EOfficeCalendarWeeklySchedules
            .FirstOrDefaultAsync(s => s.LegalEntityId == request.LegalEntityId && s.WeekStartDate == monday.Value, ct);
        if (schedule == null) return Result.Fail("CALENDAR_WEEKLY_NOT_PUBLISHED", "Lịch tuần chưa được công bố.");
        var conflict = EOfficeConcurrency.Check(schedule.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        return await Guard(async () =>
        {
            schedule.Unpublish(me);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã thu hồi lịch tuần.");
        });
    }

    // =====================================================================
    // Nội bộ
    // =====================================================================

    private Task<bool> Has(string code, Guid legalEntityId, CancellationToken ct)
        => EOfficePermissions.HasAsync(_permissions, _currentUser.UserId, code, legalEntityId, ct);

    /// <summary>Thứ Hai của tuần chứa ngày đã cho (yyyy-MM-dd); bỏ trống = tuần hiện tại (giờ Việt Nam); sai định dạng = <c>null</c>.</summary>
    private DateTime? ParseWeek(string? value)
    {
        DateTime day;
        if (string.IsNullOrWhiteSpace(value))
            day = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(UtcNow(), DateTimeKind.Utc), Zone).Date;
        else if (!DateTime.TryParseExact(value.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out day))
            return null;
        return MondayOf(day);
    }

    public static DateTime MondayOf(DateTime day)
    {
        var offset = ((int)day.DayOfWeek + 6) % 7;
        return DateTime.SpecifyKind(day.Date.AddDays(-offset), DateTimeKind.Unspecified);
    }

    private async Task<List<CalendarWeeklyItemDto>> BuildDraftAsync(Guid me, Guid legalEntityId, DateTime monday, CancellationToken ct)
    {
        var fromUtc = ToUtc(monday);
        var toUtc = ToUtc(monday.AddDays(7));
        var rows = await _reader.GetWeeklyDraftAsync(me, legalEntityId, fromUtc, toUtc, ct);
        return Split(rows, monday);
    }

    /// <summary>
    /// Tách mỗi sự kiện thành các dòng theo ngày trong tuần (giờ Việt Nam) và theo buổi: cả ngày (sự kiện cả ngày, phủ hết ngày,
    /// hoặc bắt đầu trước 12:00 và kết thúc sau 13:00), Sáng (bắt đầu trước 12:00), Chiều (còn lại).
    /// </summary>
    public static List<CalendarWeeklyItemDto> Split(IEnumerable<CalendarWeeklyDraftRow> rows, DateTime monday)
    {
        var weekEnd = monday.AddDays(7);
        var items = new List<CalendarWeeklyItemDto>();
        foreach (var r in rows)
        {
            var localStart = ToLocal(r.StartUtc);
            var localEnd = ToLocal(r.EndUtc);
            if (localEnd <= localStart) continue;
            var first = localStart.Date < monday ? monday : localStart.Date;
            var last = localEnd.AddTicks(-1).Date;
            if (last >= weekEnd) last = weekEnd.AddDays(-1);
            for (var day = first; day <= last; day = day.AddDays(1))
            {
                var ps = localStart > day ? localStart : day;
                var pe = localEnd < day.AddDays(1) ? localEnd : day.AddDays(1);
                var session = r.IsAllDay || (ps == day && pe == day.AddDays(1)) || (ps.Hour < 12 && pe > day.AddHours(13))
                    ? CalendarWeeklySessions.AllDay
                    : ps.Hour < 12 ? CalendarWeeklySessions.Morning : CalendarWeeklySessions.Afternoon;
                items.Add(new CalendarWeeklyItemDto
                {
                    MemberUserId = r.MemberUserId,
                    MemberName = r.MemberName,
                    MemberTitle = r.MemberTitle,
                    MemberSortOrder = r.MemberSortOrder,
                    EventId = r.EventId,
                    ItemDate = day,
                    Session = session,
                    StartUtc = r.StartUtc,
                    EndUtc = r.EndUtc,
                    IsAllDay = r.IsAllDay,
                    Title = r.Title,
                    LocationText = r.LocationText,
                    HostName = r.HostName,
                    EventTypeName = r.EventTypeName,
                    EventTypeColor = r.EventTypeColor,
                    IsMasked = r.IsMasked,
                });
            }
        }
        return items
            .OrderBy(i => i.ItemDate)
            .ThenBy(i => i.Session == CalendarWeeklySessions.AllDay ? 0 : i.Session == CalendarWeeklySessions.Morning ? 1 : 2)
            .ThenBy(i => i.StartUtc).ThenBy(i => i.MemberSortOrder).ThenBy(i => i.MemberName, StringComparer.Ordinal)
            .ToList();
    }

    /// <summary>Dấu vân tay để biết lịch hiện tại có khác bản đã công bố không.</summary>
    public static string Signature(IEnumerable<CalendarWeeklyItemDto> items)
        => string.Join('\n', items
            .Select(i => string.Join('|', i.MemberUserId, i.EventId, i.ItemDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), i.Session,
                i.StartUtc.Ticks, i.EndUtc.Ticks, i.Title, i.LocationText, i.HostName, i.MemberTitle))
            .OrderBy(x => x, StringComparer.Ordinal));

    private static CalendarWeeklyItemValues ToValues(CalendarWeeklyItemDto i) => new(i.MemberUserId, i.MemberName, i.MemberTitle, i.MemberSortOrder,
        i.EventId, i.ItemDate, i.Session, i.StartUtc, i.EndUtc, i.IsAllDay, i.Title, i.LocationText, i.HostName, i.EventTypeName, i.EventTypeColor,
        i.IsMasked);

    private static DateTime ToLocal(DateTime utc) => TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), Zone);
    private static DateTime ToUtc(DateTime local) => TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(local, DateTimeKind.Unspecified), Zone);

    private static async Task<Result> Guard(Func<Task<Result>> action)
    {
        try
        {
            return await action();
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail(EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage);
        }
        catch (DbUpdateException ex) when (EOfficeConcurrency.IsDuplicateKey(ex))
        {
            // Hai người công bố cùng một tuần lần đầu cùng lúc: người sau tải lại.
            return Result.Fail(EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage);
        }
    }
}

/// <summary>Ủy quyền lịch (EO-11b, LCT-14). Chỉ người ủy quyền thêm / thu hồi ủy quyền của mình.</summary>
public sealed class CalendarDelegationService : ICalendarDelegationService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly ICalendarReader _reader;

    public CalendarDelegationService(IShdOneErpDbContext context, ICurrentUser currentUser, ICalendarReader reader)
    {
        _context = context;
        _currentUser = currentUser;
        _reader = reader;
    }

    public async Task<CalendarDelegationOverviewDto> GetMineAsync(CancellationToken ct = default)
        => _currentUser.UserId is { } me ? await _reader.GetDelegationsAsync(me, ct) : new CalendarDelegationOverviewDto();

    public async Task<Result<Guid>> CreateAsync(CreateCalendarDelegationRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<Guid>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        var overview = await _reader.GetDelegationsAsync(me, ct);
        if (!overview.CanDelegate)
            return Result<Guid>.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.MeetingDelegate}.");
        if (request.DelegateUserId == me)
            return Result<Guid>.Fail("CALENDAR_DELEGATE_SELF", "Không ủy quyền cho chính mình.");
        if (!await _context.Users.AnyAsync(u => u.Id == request.DelegateUserId && u.IsActive, ct))
            return Result<Guid>.Fail("CALENDAR_INVALID_DELEGATE", "Người được ủy quyền không tồn tại hoặc đã ngừng hoạt động.");
        if (overview.MyDelegates.Any(d => d.UserId == request.DelegateUserId))
            return Result<Guid>.Fail("DUPLICATE_CODE", "Người này đã được bạn ủy quyền.");
        if (overview.MyDelegates.Count >= EOfficeCalendarDelegation.MaxActivePerPrincipal)
            return Result<Guid>.Fail("CALENDAR_TOO_MANY_DELEGATES", $"Tối đa {EOfficeCalendarDelegation.MaxActivePerPrincipal} người được ủy quyền.");

        try
        {
            var delegation = new EOfficeCalendarDelegation(me, request.DelegateUserId);
            _context.EOfficeCalendarDelegations.Add(delegation);
            await _context.SaveChangesAsync(ct);
            return Result<Guid>.Ok(delegation.Id, "Đã ủy quyền lịch.");
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateException ex) when (EOfficeConcurrency.IsDuplicateKey(ex))
        {
            return Result<Guid>.Fail("DUPLICATE_CODE", "Người này đã được bạn ủy quyền.");
        }
    }

    public async Task<Result> RevokeAsync(Guid id, RevokeCalendarDelegationRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        // Thu hồi không cần quyền delegate: người đã mất quyền vẫn phải thu hồi được ủy quyền cũ của mình.
        var delegation = await _context.EOfficeCalendarDelegations.FirstOrDefaultAsync(d => d.Id == id && d.PrincipalUserId == me, ct);
        if (delegation == null) return Result.Fail("NOT_FOUND", "Không tìm thấy ủy quyền của bạn.");
        if (!string.IsNullOrWhiteSpace(request.RowVersionBase64))
        {
            var conflict = EOfficeConcurrency.Check(delegation.RowVersion, request.RowVersionBase64);
            if (conflict != null) return conflict;
        }

        try
        {
            delegation.Revoke(me);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã thu hồi ủy quyền.");
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result.Fail(ex.Code, ex.Message);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail(EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage);
        }
    }
}
