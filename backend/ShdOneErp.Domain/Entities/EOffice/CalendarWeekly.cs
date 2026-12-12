using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.EOffice;

// Lịch công tác — lịch tuần và ủy quyền (EO-11b, LCT-13 / LCT-14). Bảng tạo ở migration 20261210_0200.

/// <summary>
/// Ủy quyền lịch (LCT-14): người ủy quyền cho người được ủy quyền tạo, đổi, hủy sự kiện thay mình và xem cả sự kiện riêng tư của mình.
/// Thu hồi có hiệu lực ngay (hàm quyền xem đọc trực tiếp bảng này). Một người ủy quyền được cho nhiều người.
/// </summary>
public class EOfficeCalendarDelegation : BaseEntity
{
    public const int MaxActivePerPrincipal = 10;

    public Guid PrincipalUserId { get; private set; }
    public Guid DelegateUserId { get; private set; }
    public DateTime? RevokedAtUtc { get; private set; }
    public Guid? RevokedByUserId { get; private set; }

    private EOfficeCalendarDelegation() { }

    public EOfficeCalendarDelegation(Guid principalUserId, Guid delegateUserId)
    {
        if (principalUserId == Guid.Empty || delegateUserId == Guid.Empty)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_DELEGATE", "Chọn người được ủy quyền.");
        if (principalUserId == delegateUserId)
            throw new BusinessRuleViolationException("CALENDAR_DELEGATE_SELF", "Không ủy quyền cho chính mình.");
        PrincipalUserId = principalUserId;
        DelegateUserId = delegateUserId;
    }

    public bool IsActive => RevokedAtUtc == null;

    public void Revoke(Guid byUserId)
    {
        if (!IsActive)
            throw new BusinessRuleViolationException("CALENDAR_DELEGATION_REVOKED", "Ủy quyền đã được thu hồi.");
        RevokedAtUtc = DateTime.UtcNow;
        RevokedByUserId = byUserId;
        MarkUpdated();
    }
}

public static class CalendarEventLogActions
{
    public const string Created = "Created";
    public const string Updated = "Updated";
    public const string Cancelled = "Cancelled";
}

/// <summary>Nhật ký thao tác trên sự kiện: ai làm, làm thay ai ("do X tạo thay Y", LCT-14). Chỉ thêm.</summary>
public class EOfficeCalendarEventLog : BaseEntity
{
    public Guid EventId { get; private set; }
    public string Action { get; private set; } = CalendarEventLogActions.Created;
    public Guid ActorUserId { get; private set; }
    public Guid? OnBehalfOfUserId { get; private set; }

    private EOfficeCalendarEventLog() { }

    public EOfficeCalendarEventLog(Guid eventId, string action, Guid actorUserId, Guid? onBehalfOfUserId)
    {
        if (action is not (CalendarEventLogActions.Created or CalendarEventLogActions.Updated or CalendarEventLogActions.Cancelled))
            throw new BusinessRuleViolationException("CALENDAR_INVALID_LOG", "Thao tác không hợp lệ.");
        EventId = eventId;
        Action = action;
        ActorUserId = actorUserId;
        OnBehalfOfUserId = onBehalfOfUserId == actorUserId ? null : onBehalfOfUserId;
    }
}

/// <summary>Một người được đưa vào lịch công tác tuần của pháp nhân (Ban Giám đốc… — LCT-13).</summary>
public class EOfficeCalendarWeeklyMember : BaseEntity
{
    public const int MaxPerLegalEntity = 50;

    public Guid LegalEntityId { get; private set; }
    public Guid UserId { get; private set; }
    public string? DisplayTitle { get; private set; }
    public int SortOrder { get; private set; }

    private EOfficeCalendarWeeklyMember() { }

    public EOfficeCalendarWeeklyMember(Guid legalEntityId, Guid userId, string? displayTitle, int sortOrder)
    {
        if (legalEntityId == Guid.Empty || userId == Guid.Empty)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_WEEKLY_MEMBER", "Người trong lịch tuần không hợp lệ.");
        LegalEntityId = legalEntityId;
        UserId = userId;
        Update(displayTitle, sortOrder);
    }

    public void Update(string? displayTitle, int sortOrder)
    {
        var title = string.IsNullOrWhiteSpace(displayTitle) ? null : displayTitle.Trim();
        if (title is { Length: > 100 })
            throw new BusinessRuleViolationException("CALENDAR_INVALID_WEEKLY_MEMBER", "Chức danh hiển thị tối đa 100 ký tự.");
        DisplayTitle = title;
        SortOrder = sortOrder;
        MarkUpdated();
    }
}

public static class CalendarWeeklyStatuses
{
    public const string Draft = "Draft";
    public const string Published = "Published";
}

public static class CalendarWeeklySessions
{
    public const string Morning = "Morning";
    public const string Afternoon = "Afternoon";
    public const string AllDay = "AllDay";
}

/// <summary>Một dòng của bản chụp lịch tuần (một sự kiện trong một ngày, một buổi).</summary>
public sealed record CalendarWeeklyItemValues(
    Guid MemberUserId,
    string MemberName,
    string? MemberTitle,
    int MemberSortOrder,
    Guid? EventId,
    DateTime ItemDate,
    string Session,
    DateTime StartUtc,
    DateTime EndUtc,
    bool IsAllDay,
    string Title,
    string? LocationText,
    string? HostName,
    string? EventTypeName,
    string EventTypeColor,
    bool IsMasked);

/// <summary>
/// Lịch công tác tuần của một pháp nhân (LCT-13). Công bố = chụp lại lịch tại thời điểm đó: người xem thấy bản chụp, đổi lịch sau đó không
/// làm đổi bản đã công bố cho tới khi công bố lại. Thu hồi đưa về Nháp, người xem không thấy nữa.
/// </summary>
public class EOfficeCalendarWeeklySchedule : BaseEntity
{
    public const int NoteMaxLength = 1000;
    public const int MaxItems = 2000;

    private readonly List<EOfficeCalendarWeeklyItem> _items = new();

    public Guid LegalEntityId { get; private set; }
    public DateTime WeekStartDate { get; private set; }
    public string Status { get; private set; } = CalendarWeeklyStatuses.Draft;
    public string? Note { get; private set; }
    public int PublishCount { get; private set; }
    public DateTime? PublishedAtUtc { get; private set; }
    public Guid? PublishedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    public IReadOnlyCollection<EOfficeCalendarWeeklyItem> Items => _items.AsReadOnly();

    private EOfficeCalendarWeeklySchedule() { }

    public EOfficeCalendarWeeklySchedule(Guid legalEntityId, DateTime weekStartDate)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("EOFFICE_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        if (weekStartDate.TimeOfDay != TimeSpan.Zero || weekStartDate.DayOfWeek != DayOfWeek.Monday)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_WEEK", "Tuần phải bắt đầu từ thứ Hai.");
        LegalEntityId = legalEntityId;
        WeekStartDate = DateTime.SpecifyKind(weekStartDate.Date, DateTimeKind.Unspecified);
    }

    public bool IsPublished => Status == CalendarWeeklyStatuses.Published;

    /// <summary>Công bố (hoặc công bố lại): thay toàn bộ bản chụp bằng lịch hiện tại.</summary>
    public void Publish(string? note, IReadOnlyList<CalendarWeeklyItemValues> items, Guid userId)
    {
        var trimmed = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        if (trimmed is { Length: > NoteMaxLength })
            throw new BusinessRuleViolationException("CALENDAR_INVALID_WEEKLY_NOTE", $"Ghi chú tối đa {NoteMaxLength} ký tự.");
        if (items.Count > MaxItems)
            throw new BusinessRuleViolationException("CALENDAR_WEEKLY_TOO_LARGE", $"Lịch tuần tối đa {MaxItems} dòng.");

        _items.Clear();
        foreach (var item in items)
            _items.Add(new EOfficeCalendarWeeklyItem(Id, item));
        Note = trimmed;
        Status = CalendarWeeklyStatuses.Published;
        PublishCount++;
        PublishedAtUtc = DateTime.UtcNow;
        PublishedByUserId = userId;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Thu hồi: người xem không thấy bản đã công bố nữa; bản chụp giữ lại cho người soạn.</summary>
    public void Unpublish(Guid userId)
    {
        if (!IsPublished)
            throw new BusinessRuleViolationException("CALENDAR_WEEKLY_NOT_PUBLISHED", "Lịch tuần chưa được công bố.");
        Status = CalendarWeeklyStatuses.Draft;
        UpdatedByUserId = userId;
        MarkUpdated();
    }
}

public class EOfficeCalendarWeeklyItem : BaseEntity
{
    public Guid ScheduleId { get; private set; }
    public Guid MemberUserId { get; private set; }
    public string MemberName { get; private set; } = string.Empty;
    public string? MemberTitle { get; private set; }
    public int MemberSortOrder { get; private set; }
    public Guid? EventId { get; private set; }
    public DateTime ItemDate { get; private set; }
    public string Session { get; private set; } = CalendarWeeklySessions.Morning;
    public DateTime StartUtc { get; private set; }
    public DateTime EndUtc { get; private set; }
    public bool IsAllDay { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public string? LocationText { get; private set; }
    public string? HostName { get; private set; }
    public string? EventTypeName { get; private set; }
    public string EventTypeColor { get; private set; } = "neutral";
    public bool IsMasked { get; private set; }

    private EOfficeCalendarWeeklyItem() { }

    public EOfficeCalendarWeeklyItem(Guid scheduleId, CalendarWeeklyItemValues v)
    {
        if (v.Session is not (CalendarWeeklySessions.Morning or CalendarWeeklySessions.Afternoon or CalendarWeeklySessions.AllDay))
            throw new BusinessRuleViolationException("CALENDAR_INVALID_WEEKLY_ITEM", "Buổi không hợp lệ.");
        ScheduleId = scheduleId;
        MemberUserId = v.MemberUserId;
        MemberName = Clip(v.MemberName, 200) ?? string.Empty;
        MemberTitle = Clip(v.MemberTitle, 100);
        MemberSortOrder = v.MemberSortOrder;
        EventId = v.EventId;
        ItemDate = DateTime.SpecifyKind(v.ItemDate.Date, DateTimeKind.Unspecified);
        Session = v.Session;
        StartUtc = v.StartUtc;
        EndUtc = v.EndUtc;
        IsAllDay = v.IsAllDay;
        Title = Clip(v.Title, 200) ?? string.Empty;
        LocationText = Clip(v.LocationText, 300);
        HostName = Clip(v.HostName, 200);
        EventTypeName = Clip(v.EventTypeName, 100);
        EventTypeColor = Clip(v.EventTypeColor, 20) ?? "neutral";
        IsMasked = v.IsMasked;
    }

    private static string? Clip(string? value, int max)
        => string.IsNullOrEmpty(value) ? value : value.Length <= max ? value : value[..max];
}

/// <summary>
/// Đã nhắc sự kiện cho một giờ bắt đầu (LCT-16). Đổi giờ thì giờ mới chưa có bản ghi nên được nhắc lại.
/// Bảng riêng để job nhắc không đổi rowversion của sự kiện người dùng đang sửa.
/// </summary>
public class EOfficeCalendarReminder : BaseEntity
{
    public Guid EventId { get; private set; }
    public DateTime StartUtc { get; private set; }

    private EOfficeCalendarReminder() { }

    public EOfficeCalendarReminder(Guid eventId, DateTime startUtc)
    {
        EventId = eventId;
        StartUtc = startUtc;
    }
}

/// <summary>Điểm danh (LCT-17): một bản ghi = một người có mặt. Chủ trì điểm danh hộ thì <see cref="MarkedByUserId"/> là chủ trì.</summary>
public class EOfficeCalendarAttendance : BaseEntity
{
    public Guid EventId { get; private set; }
    public Guid UserId { get; private set; }
    public DateTime CheckedInAtUtc { get; private set; }
    public Guid MarkedByUserId { get; private set; }

    private EOfficeCalendarAttendance() { }

    public EOfficeCalendarAttendance(Guid eventId, Guid userId, Guid markedByUserId, DateTime checkedInAtUtc)
    {
        EventId = eventId;
        UserId = userId;
        MarkedByUserId = markedByUserId;
        CheckedInAtUtc = checkedInAtUtc;
    }
}
