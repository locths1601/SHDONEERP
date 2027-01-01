using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Domain.Entities.EOffice;

// Lịch công tác (EO-09..EO-11) — SPEC – Lịch công tác v0.3. Bảng tạo ở migration 20261210_0199.

/// <summary>Cách chọn địa điểm của một loại sự kiện (SPEC §2.1).</summary>
public static class CalendarLocationModes
{
    public const string Room = "Room";
    public const string RoomOrOnline = "RoomOrOnline";
    public const string External = "External";
    public const string None = "None";
    public static bool IsValid(string? v) => v is Room or RoomOrOnline or External or None;
}

/// <summary>Địa điểm thực tế của một sự kiện.</summary>
public static class CalendarLocationKinds
{
    public const string Room = "Room";
    public const string Online = "Online";
    public const string External = "External";
    public const string None = "None";
    public static bool IsValid(string? v) => v is Room or Online or External or None;

    /// <summary>Địa điểm nào được phép với cách chọn của loại.</summary>
    public static bool Allowed(string locationMode, string kind) => locationMode switch
    {
        CalendarLocationModes.Room => kind == Room,
        CalendarLocationModes.RoomOrOnline => kind is Room or Online or External,
        CalendarLocationModes.External => kind == External,
        _ => kind == None,
    };
}

public static class CalendarGuestModes
{
    public const string None = "None";
    public const string Optional = "Optional";
    public const string Required = "Required";
    public static bool IsValid(string? v) => v is None or Optional or Required;
}

/// <summary>Chữ người không tham gia thấy: "Bận" hoặc "Vắng mặt".</summary>
public static class CalendarShowAs
{
    public const string Busy = "Busy";
    public const string Away = "Away";
    public static bool IsValid(string? v) => v is Busy or Away;
}

public static class CalendarEventStatuses
{
    public const string Scheduled = "Scheduled";
    public const string Cancelled = "Cancelled";
}

public static class CalendarResponses
{
    public const string Pending = "Pending";
    public const string Accepted = "Accepted";
    public const string Declined = "Declined";
    public const string Tentative = "Tentative";
    public static bool IsAnswer(string? v) => v is Accepted or Declined or Tentative;
}

public static class MeetingRoomKinds
{
    public const string MeetingRoom = "MeetingRoom";
    public const string ReceptionArea = "ReceptionArea";
    public static bool IsValid(string? v) => v is MeetingRoom or ReceptionArea;
}

/// <summary>Mã thiết bị phòng và mã việc chuẩn bị tiếp khách (lưu dạng danh sách cách nhau bằng dấu phẩy).</summary>
public static class CalendarCodeLists
{
    public static readonly IReadOnlyList<string> Equipment = new[] { "Projector", "TV", "VideoConference", "Whiteboard" };
    public static readonly IReadOnlyList<string> Preparation = new[] { "Water", "Greeting", "Parking", "Documents" };

    /// <summary>Giữ mã hợp lệ, bỏ trùng, theo thứ tự chuẩn; rỗng → <c>null</c>.</summary>
    public static string? Normalize(IEnumerable<string>? codes, IReadOnlyList<string> allowed)
    {
        var set = new HashSet<string>(codes ?? Array.Empty<string>(), StringComparer.OrdinalIgnoreCase);
        var kept = allowed.Where(set.Contains).ToList();
        return kept.Count == 0 ? null : string.Join(',', kept);
    }

    public static IReadOnlyList<string> Split(string? value)
        => string.IsNullOrWhiteSpace(value) ? Array.Empty<string>() : value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
}

/// <summary>Cấu hình một loại sự kiện (SPEC §2.1).</summary>
public sealed record CalendarEventTypeValues(
    string Name,
    string Color,
    int SortOrder,
    string LocationMode,
    string GuestMode,
    bool RequirePreparation,
    bool AllowVehicleBooking,
    bool AllowMultiDay,
    string ShowAs,
    bool DefaultPrivate,
    bool EnableAttendance,
    bool ShowInWeeklySchedule,
    bool IsActive);

/// <summary>Loại sự kiện: danh mục cấu hình dùng chung toàn SHD (LCT-01b). Hành vi form và lịch đọc từ các cờ ở đây.</summary>
public class EOfficeCalendarEventType : BaseEntity
{
    public static readonly IReadOnlyList<string> Colors = new[] { "info", "success", "warning", "danger", "purple", "neutral" };

    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string Color { get; private set; } = "info";
    public int SortOrder { get; private set; }
    public string LocationMode { get; private set; } = CalendarLocationModes.RoomOrOnline;
    public string GuestMode { get; private set; } = CalendarGuestModes.Optional;
    public bool RequirePreparation { get; private set; }
    public bool AllowVehicleBooking { get; private set; }
    public bool AllowMultiDay { get; private set; }
    public string ShowAs { get; private set; } = CalendarShowAs.Busy;
    public bool DefaultPrivate { get; private set; }
    public bool EnableAttendance { get; private set; }
    public bool ShowInWeeklySchedule { get; private set; } = true;
    public bool IsActive { get; private set; } = true;

    private EOfficeCalendarEventType() { }

    public EOfficeCalendarEventType(string code, CalendarEventTypeValues values)
    {
        var normalized = (code ?? string.Empty).Trim().ToUpperInvariant();
        if (normalized.Length is 0 or > 50 || !normalized.All(ch => char.IsAsciiLetterOrDigit(ch) || ch is '_' or '-'))
            throw new BusinessRuleViolationException("CALENDAR_INVALID_TYPE_CODE", "Mã loại chỉ gồm chữ không dấu, số, \"-\" hoặc \"_\", tối đa 50 ký tự.");
        Code = normalized;
        Update(values);
    }

    public void Update(CalendarEventTypeValues v)
    {
        var name = (v.Name ?? string.Empty).Trim();
        if (name.Length is 0 or > 100)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_TYPE_NAME", "Tên loại bắt buộc, tối đa 100 ký tự.");
        if (!Colors.Contains(v.Color))
            throw new BusinessRuleViolationException("CALENDAR_INVALID_TYPE_COLOR", "Màu không hợp lệ.");
        if (v.SortOrder is < 0 or > 9999)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_TYPE_SORT", "Thứ tự từ 0 đến 9999.");
        if (!CalendarLocationModes.IsValid(v.LocationMode) || !CalendarGuestModes.IsValid(v.GuestMode) || !CalendarShowAs.IsValid(v.ShowAs))
            throw new BusinessRuleViolationException("CALENDAR_INVALID_TYPE_FLAGS", "Cấu hình địa điểm, khách hoặc chữ hiển thị không hợp lệ.");

        Name = name;
        Color = v.Color;
        SortOrder = v.SortOrder;
        LocationMode = v.LocationMode;
        GuestMode = v.GuestMode;
        RequirePreparation = v.RequirePreparation;
        AllowVehicleBooking = v.AllowVehicleBooking;
        AllowMultiDay = v.AllowMultiDay;
        ShowAs = v.ShowAs;
        DefaultPrivate = v.DefaultPrivate;
        EnableAttendance = v.EnableAttendance;
        ShowInWeeklySchedule = v.ShowInWeeklySchedule;
        IsActive = v.IsActive;
        MarkUpdated();
    }
}

public sealed record MeetingRoomValues(string Name, string Kind, int Capacity, IReadOnlyList<string>? Equipment, string? Location, int SortOrder, bool IsActive);

/// <summary>Phòng họp hoặc khu tiếp khách của một pháp nhân (LCT-01). Phòng ngừng hoạt động không chọn được khi đặt.</summary>
public class EOfficeMeetingRoom : BaseEntity
{
    public Guid LegalEntityId { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public string Kind { get; private set; } = MeetingRoomKinds.MeetingRoom;
    public int Capacity { get; private set; }
    public string? Equipment { get; private set; }
    public string? Location { get; private set; }
    public int SortOrder { get; private set; }
    public bool IsActive { get; private set; } = true;
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private EOfficeMeetingRoom() { }

    public EOfficeMeetingRoom(Guid legalEntityId, MeetingRoomValues values, Guid? userId)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("EOFFICE_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        LegalEntityId = legalEntityId;
        CreatedByUserId = userId;
        Apply(values);
    }

    public void Update(MeetingRoomValues values, Guid? userId)
    {
        Apply(values);
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    private void Apply(MeetingRoomValues v)
    {
        var name = (v.Name ?? string.Empty).Trim();
        if (name.Length is 0 or > 100)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_ROOM_NAME", "Tên phòng bắt buộc, tối đa 100 ký tự.");
        if (!MeetingRoomKinds.IsValid(v.Kind))
            throw new BusinessRuleViolationException("CALENDAR_INVALID_ROOM_KIND", "Loại phòng không hợp lệ.");
        if (v.Capacity is < 1 or > 2000)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_ROOM_CAPACITY", "Sức chứa từ 1 đến 2000 người.");
        var location = string.IsNullOrWhiteSpace(v.Location) ? null : v.Location.Trim();
        if (location is { Length: > 200 })
            throw new BusinessRuleViolationException("CALENDAR_INVALID_ROOM_LOCATION", "Vị trí tối đa 200 ký tự.");
        if (v.SortOrder is < 0 or > 9999)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_ROOM_SORT", "Thứ tự từ 0 đến 9999.");

        Name = name;
        Kind = v.Kind;
        Capacity = v.Capacity;
        Equipment = CalendarCodeLists.Normalize(v.Equipment, CalendarCodeLists.Equipment);
        Location = location;
        SortOrder = v.SortOrder;
        IsActive = v.IsActive;
    }
}

public sealed record CalendarGuestInput(string FullName, string? Organization, string? JobTitle, int Companions);

/// <summary>Nội dung một sự kiện như người dùng nhập (đã chuẩn hoá giờ về UTC ở tầng Application).</summary>
public sealed record CalendarEventContent(
    Guid EventTypeId,
    string Title,
    DateTime StartUtc,
    DateTime EndUtc,
    bool IsAllDay,
    string LocationKind,
    Guid? RoomId,
    string? OnlineUrl,
    string? Address,
    Guid HostUserId,
    string? Agenda,
    bool IsPrivate,
    IReadOnlyList<Guid> ParticipantUserIds,
    IReadOnlyList<CalendarGuestInput> Guests,
    IReadOnlyList<string>? PreparationItems,
    string? PreparationNote);

/// <summary>Kết quả của một lần sửa: ai mới được mời, ai bị bỏ, giờ / địa điểm có đổi không (để gửi thông báo đúng người).</summary>
public sealed record CalendarEventChange(IReadOnlyList<Guid> AddedUserIds, IReadOnlyList<Guid> RemovedUserIds, IReadOnlyList<Guid> KeptUserIds,
    bool ScheduleChanged);

/// <summary>Một sự kiện trên Lịch công tác (LCT-03..LCT-09). Hủy là đổi trạng thái, không xoá.</summary>
public class EOfficeCalendarEvent : BaseEntity
{
    public const int TitleMaxLength = 200;
    public const int AgendaMaxLength = 4000;
    public const int ReasonMaxLength = 500;
    public const int MaxParticipants = 200;
    public const int MaxGuests = 50;
    public const int SlotMinutes = 5;
    public static readonly TimeSpan MaxDuration = TimeSpan.FromDays(31);

    private readonly List<EOfficeCalendarParticipant> _participants = new();
    private readonly List<EOfficeCalendarGuest> _guests = new();
    private readonly List<EOfficeCalendarRoomSlot> _roomSlots = new();

    public Guid LegalEntityId { get; private set; }
    public Guid EventTypeId { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public DateTime StartUtc { get; private set; }
    public DateTime EndUtc { get; private set; }
    public bool IsAllDay { get; private set; }
    public string LocationKind { get; private set; } = CalendarLocationKinds.None;
    public Guid? RoomId { get; private set; }
    public string? OnlineUrl { get; private set; }
    public string? Address { get; private set; }
    public Guid HostUserId { get; private set; }
    public Guid CreatedByUserId { get; private set; }
    /// <summary>Người được tạo thay khi người tạo là người được ủy quyền (LCT-14); <c>null</c> khi tự tạo.</summary>
    public Guid? OnBehalfOfUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }
    public string? Agenda { get; private set; }
    public bool IsPrivate { get; private set; }
    public string ShowAs { get; private set; } = CalendarShowAs.Busy;
    public bool AttendanceEnabled { get; private set; }
    public string? PreparationItems { get; private set; }
    public string? PreparationNote { get; private set; }
    public string Status { get; private set; } = CalendarEventStatuses.Scheduled;
    public string? CancelReason { get; private set; }
    public DateTime? CancelledAtUtc { get; private set; }
    public Guid? CancelledByUserId { get; private set; }
    /// <summary>Chuỗi lặp lại (LCT-07) mà sự kiện này là một lần; <c>null</c> khi không lặp.</summary>
    public Guid? SeriesId { get; private set; }

    public IReadOnlyCollection<EOfficeCalendarParticipant> Participants => _participants.AsReadOnly();
    public IReadOnlyCollection<EOfficeCalendarGuest> Guests => _guests.AsReadOnly();
    public IReadOnlyCollection<EOfficeCalendarRoomSlot> RoomSlots => _roomSlots.AsReadOnly();

    private EOfficeCalendarEvent() { }

    public EOfficeCalendarEvent(Guid legalEntityId, EOfficeCalendarEventType type, CalendarEventContent content, Guid actorUserId,
        Guid? onBehalfOfUserId = null)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("EOFFICE_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        if (!type.IsActive)
            throw new BusinessRuleViolationException("CALENDAR_TYPE_INACTIVE", "Loại sự kiện đã ngừng dùng.");
        LegalEntityId = legalEntityId;
        CreatedByUserId = actorUserId;
        OnBehalfOfUserId = onBehalfOfUserId == actorUserId ? null : onBehalfOfUserId;
        Apply(type, content);
        SyncParticipants(content.HostUserId, content.ParticipantUserIds);

        AddDomainEvent(new CalendarEventScheduledEvent
        {
            CalendarEventId = Id,
            ActorUserId = actorUserId,
            LegalEntityId = legalEntityId,
            InvitedUserIds = _participants.Select(p => p.UserId).Where(id => id != actorUserId).ToList(),
            NeedsPreparation = PreparationItems != null || PreparationNote != null,
        });
    }

    public bool IsCancelled => Status == CalendarEventStatuses.Cancelled;

    /// <summary>Gắn sự kiện mới tạo vào chuỗi lặp lại (LCT-07).</summary>
    public void AttachToSeries(Guid seriesId)
    {
        if (SeriesId != null && SeriesId != seriesId)
            throw new BusinessRuleViolationException("CALENDAR_SERIES_LOCKED", "Sự kiện đã thuộc một chuỗi lặp lại khác.");
        SeriesId = seriesId;
    }

    /// <summary>Sửa sự kiện. Đổi giờ hoặc địa điểm thì câu trả lời của người tham gia (trừ chủ trì) về "Chưa trả lời".</summary>
    public CalendarEventChange Update(EOfficeCalendarEventType type, CalendarEventContent content, Guid actorUserId)
    {
        EnsureNotCancelled();
        if (type.Id != EventTypeId && !type.IsActive)
            throw new BusinessRuleViolationException("CALENDAR_TYPE_INACTIVE", "Loại sự kiện đã ngừng dùng.");

        var before = (StartUtc, EndUtc, LocationKind, RoomId, OnlineUrl, Address);
        var oldUsers = _participants.Select(p => p.UserId).ToHashSet();

        Apply(type, content);
        SyncParticipants(content.HostUserId, content.ParticipantUserIds);

        var scheduleChanged = before != (StartUtc, EndUtc, LocationKind, RoomId, OnlineUrl, Address);
        if (scheduleChanged)
            foreach (var p in _participants.Where(p => p.UserId != HostUserId))
                p.ResetResponse();

        var newUsers = _participants.Select(p => p.UserId).ToHashSet();
        var change = new CalendarEventChange(
            newUsers.Except(oldUsers).ToList(),
            oldUsers.Except(newUsers).ToList(),
            newUsers.Intersect(oldUsers).ToList(),
            scheduleChanged);

        UpdatedByUserId = actorUserId;
        MarkUpdated();
        AddDomainEvent(new CalendarEventChangedEvent
        {
            CalendarEventId = Id,
            ActorUserId = actorUserId,
            LegalEntityId = LegalEntityId,
            AddedUserIds = change.AddedUserIds.Where(id => id != actorUserId).ToList(),
            RemovedUserIds = change.RemovedUserIds.Where(id => id != actorUserId).ToList(),
            KeptUserIds = change.KeptUserIds.Where(id => id != actorUserId).ToList(),
            ScheduleChanged = scheduleChanged,
            NeedsPreparation = scheduleChanged && (PreparationItems != null || PreparationNote != null),
        });
        return change;
    }

    /// <summary>Hủy (LCT-08): bắt buộc lý do; giải phóng phòng; sự kiện vẫn xem được trong lịch sử.</summary>
    public void Cancel(string? reason, Guid actorUserId)
    {
        EnsureNotCancelled();
        var trimmed = (reason ?? string.Empty).Trim();
        if (trimmed.Length is 0 or > ReasonMaxLength)
            throw new BusinessRuleViolationException("CALENDAR_REASON_REQUIRED", $"Nhập lý do hủy, tối đa {ReasonMaxLength} ký tự.");

        Status = CalendarEventStatuses.Cancelled;
        CancelReason = trimmed;
        CancelledAtUtc = DateTime.UtcNow;
        CancelledByUserId = actorUserId;
        _roomSlots.Clear();
        MarkUpdated();
        AddDomainEvent(new CalendarEventCancelledEvent
        {
            CalendarEventId = Id,
            ActorUserId = actorUserId,
            LegalEntityId = LegalEntityId,
            NotifyUserIds = _participants.Select(p => p.UserId).Where(id => id != actorUserId).ToList(),
            Reason = trimmed,
            HadPreparation = PreparationItems != null || PreparationNote != null,
        });
    }

    /// <summary>Người tham gia trả lời Tham gia / Từ chối / Chưa chắc (LCT-15).</summary>
    public void Respond(Guid userId, string response)
    {
        EnsureNotCancelled();
        if (!CalendarResponses.IsAnswer(response))
            throw new BusinessRuleViolationException("CALENDAR_INVALID_RESPONSE", "Câu trả lời không hợp lệ.");
        var participant = _participants.FirstOrDefault(p => p.UserId == userId)
            ?? throw new BusinessRuleViolationException("CALENDAR_NOT_PARTICIPANT", "Bạn không có trong danh sách tham gia.");
        if (participant.Response == response) return;
        participant.SetResponse(response);
        MarkUpdated();
        if (userId != HostUserId)
            AddDomainEvent(new CalendarEventRespondedEvent
            {
                CalendarEventId = Id,
                ActorUserId = userId,
                LegalEntityId = LegalEntityId,
                HostUserId = HostUserId,
                Response = response,
            });
    }

    /// <summary>Các ô 5 phút mà sự kiện giữ phòng: [bắt đầu, kết thúc). Giờ phải theo bước 5 phút.</summary>
    public static IReadOnlyList<DateTime> SlotsFor(DateTime startUtc, DateTime endUtc)
    {
        var slots = new List<DateTime>();
        for (var t = startUtc; t < endUtc; t = t.AddMinutes(SlotMinutes)) slots.Add(t);
        return slots;
    }

    public static bool IsOnSlotGrid(DateTime utc) => utc.Second == 0 && utc.Millisecond == 0 && utc.Minute % SlotMinutes == 0;

    private void EnsureNotCancelled()
    {
        if (IsCancelled)
            throw new BusinessRuleViolationException("CALENDAR_EVENT_CANCELLED", "Sự kiện đã bị hủy.");
    }

    private void Apply(EOfficeCalendarEventType type, CalendarEventContent c)
    {
        var title = (c.Title ?? string.Empty).Trim();
        if (title.Length is 0 or > TitleMaxLength)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_TITLE", $"Tiêu đề bắt buộc, tối đa {TitleMaxLength} ký tự.");
        if (c.EndUtc <= c.StartUtc)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_TIME", "Giờ kết thúc phải sau giờ bắt đầu.");
        if (c.EndUtc - c.StartUtc > MaxDuration)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_TIME", "Một sự kiện kéo dài tối đa 31 ngày.");
        if (c.IsAllDay && !type.AllowMultiDay)
            throw new BusinessRuleViolationException("CALENDAR_ALL_DAY_NOT_ALLOWED", $"Loại \"{type.Name}\" không đặt cả ngày.");
        if (c.HostUserId == Guid.Empty)
            throw new BusinessRuleViolationException("CALENDAR_HOST_REQUIRED", "Chọn người chủ trì.");

        if (!CalendarLocationKinds.IsValid(c.LocationKind) || !CalendarLocationKinds.Allowed(type.LocationMode, c.LocationKind))
            throw new BusinessRuleViolationException("CALENDAR_INVALID_LOCATION", type.LocationMode switch
            {
                CalendarLocationModes.Room => $"Loại \"{type.Name}\" phải chọn phòng họp hoặc khu tiếp khách.",
                CalendarLocationModes.External => $"Loại \"{type.Name}\" phải nhập địa chỉ bên ngoài.",
                CalendarLocationModes.None => $"Loại \"{type.Name}\" không có địa điểm.",
                _ => "Địa điểm không hợp lệ.",
            });

        Guid? roomId = null;
        string? onlineUrl = null, address = null;
        switch (c.LocationKind)
        {
            case CalendarLocationKinds.Room:
                if (c.RoomId is not { } r || r == Guid.Empty)
                    throw new BusinessRuleViolationException("CALENDAR_ROOM_REQUIRED", "Chọn phòng.");
                if (!IsOnSlotGrid(c.StartUtc) || !IsOnSlotGrid(c.EndUtc))
                    throw new BusinessRuleViolationException("CALENDAR_ROOM_SLOT_GRID", "Giờ đặt phòng phải theo bước 5 phút.");
                roomId = r;
                onlineUrl = NormalizeUrl(c.OnlineUrl);
                break;
            case CalendarLocationKinds.Online:
                onlineUrl = NormalizeUrl(c.OnlineUrl)
                    ?? throw new BusinessRuleViolationException("CALENDAR_ONLINE_URL_REQUIRED", "Nhập link họp trực tuyến.");
                break;
            case CalendarLocationKinds.External:
                address = string.IsNullOrWhiteSpace(c.Address) ? null : c.Address.Trim();
                if (address is null or { Length: > 300 })
                    throw new BusinessRuleViolationException("CALENDAR_ADDRESS_REQUIRED", "Nhập địa chỉ, tối đa 300 ký tự.");
                break;
        }

        var agenda = string.IsNullOrWhiteSpace(c.Agenda) ? null : c.Agenda.Trim();
        if (agenda is { Length: > AgendaMaxLength })
            throw new BusinessRuleViolationException("CALENDAR_INVALID_AGENDA", $"Nội dung tối đa {AgendaMaxLength} ký tự.");

        var guests = (c.Guests ?? Array.Empty<CalendarGuestInput>())
            .Where(g => !string.IsNullOrWhiteSpace(g.FullName) || !string.IsNullOrWhiteSpace(g.Organization))
            .ToList();
        if (type.GuestMode == CalendarGuestModes.None && guests.Count > 0)
            throw new BusinessRuleViolationException("CALENDAR_GUESTS_NOT_ALLOWED", $"Loại \"{type.Name}\" không có khách bên ngoài.");
        if (type.GuestMode == CalendarGuestModes.Required && guests.Count == 0)
            throw new BusinessRuleViolationException("CALENDAR_GUESTS_REQUIRED", $"Loại \"{type.Name}\" cần ít nhất một khách bên ngoài.");
        if (guests.Count > MaxGuests)
            throw new BusinessRuleViolationException("CALENDAR_TOO_MANY_GUESTS", $"Tối đa {MaxGuests} khách.");

        var prepItems = type.RequirePreparation ? CalendarCodeLists.Normalize(c.PreparationItems, CalendarCodeLists.Preparation) : null;
        var prepNote = type.RequirePreparation && !string.IsNullOrWhiteSpace(c.PreparationNote) ? c.PreparationNote.Trim() : null;
        if (prepNote is { Length: > 1000 })
            throw new BusinessRuleViolationException("CALENDAR_INVALID_PREPARATION", "Ghi chú chuẩn bị tối đa 1000 ký tự.");

        EventTypeId = type.Id;
        Title = title;
        StartUtc = c.StartUtc;
        EndUtc = c.EndUtc;
        IsAllDay = c.IsAllDay;
        LocationKind = c.LocationKind;
        RoomId = roomId;
        OnlineUrl = onlineUrl;
        Address = address;
        HostUserId = c.HostUserId;
        Agenda = agenda;
        IsPrivate = c.IsPrivate;
        ShowAs = type.ShowAs;
        AttendanceEnabled = type.EnableAttendance;
        PreparationItems = prepItems;
        PreparationNote = prepNote;

        SyncGuests(guests);
        SyncRoomSlots();
    }

    private static string? NormalizeUrl(string? value)
    {
        var url = string.IsNullOrWhiteSpace(value) ? null : value.Trim();
        if (url == null) return null;
        if (url.Length > 500 || !Uri.TryCreate(url, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp))
            throw new BusinessRuleViolationException("CALENDAR_INVALID_URL", "Link họp phải là địa chỉ http(s) hợp lệ, tối đa 500 ký tự.");
        return url;
    }

    private void SyncParticipants(Guid hostUserId, IReadOnlyList<Guid>? userIds)
    {
        var wanted = (userIds ?? Array.Empty<Guid>()).Where(id => id != Guid.Empty).Append(hostUserId).Distinct().ToList();
        if (wanted.Count > MaxParticipants)
            throw new BusinessRuleViolationException("CALENDAR_TOO_MANY_PARTICIPANTS", $"Tối đa {MaxParticipants} người tham gia.");

        _participants.RemoveAll(p => !wanted.Contains(p.UserId));
        foreach (var id in wanted.Where(id => _participants.All(p => p.UserId != id)))
            _participants.Add(new EOfficeCalendarParticipant(Id, id, id == hostUserId ? CalendarResponses.Accepted : CalendarResponses.Pending));
        foreach (var host in _participants.Where(p => p.UserId == hostUserId && p.Response == CalendarResponses.Pending))
            host.SetResponse(CalendarResponses.Accepted);
    }

    private void SyncGuests(IReadOnlyList<CalendarGuestInput> guests)
    {
        _guests.Clear();
        for (var i = 0; i < guests.Count; i++)
            _guests.Add(new EOfficeCalendarGuest(Id, guests[i], i));
    }

    /// <summary>Giữ đúng các ô phòng của giờ hiện tại: chỉ thêm ô mới, bỏ ô không còn dùng (không xoá rồi thêm lại cùng ô).</summary>
    private void SyncRoomSlots()
    {
        if (RoomId is not { } roomId || IsCancelled)
        {
            _roomSlots.Clear();
            return;
        }

        var wanted = SlotsFor(StartUtc, EndUtc).ToHashSet();
        _roomSlots.RemoveAll(s => s.RoomId != roomId || !wanted.Contains(s.SlotStartUtc));
        var have = _roomSlots.Select(s => s.SlotStartUtc).ToHashSet();
        foreach (var slot in wanted.Where(s => !have.Contains(s)).OrderBy(s => s))
            _roomSlots.Add(new EOfficeCalendarRoomSlot(Id, roomId, slot));
    }
}

public class EOfficeCalendarParticipant : BaseEntity
{
    public Guid EventId { get; private set; }
    public Guid UserId { get; private set; }
    public string Response { get; private set; } = CalendarResponses.Pending;
    public DateTime? RespondedAtUtc { get; private set; }

    private EOfficeCalendarParticipant() { }

    public EOfficeCalendarParticipant(Guid eventId, Guid userId, string response)
    {
        EventId = eventId;
        UserId = userId;
        Response = response;
        RespondedAtUtc = response == CalendarResponses.Pending ? null : DateTime.UtcNow;
    }

    public void SetResponse(string response)
    {
        Response = response;
        RespondedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }

    public void ResetResponse()
    {
        if (Response == CalendarResponses.Pending) return;
        Response = CalendarResponses.Pending;
        RespondedAtUtc = null;
        MarkUpdated();
    }
}

public class EOfficeCalendarGuest : BaseEntity
{
    public Guid EventId { get; private set; }
    public string FullName { get; private set; } = string.Empty;
    public string? Organization { get; private set; }
    public string? JobTitle { get; private set; }
    public int Companions { get; private set; }
    public int SortOrder { get; private set; }

    private EOfficeCalendarGuest() { }

    public EOfficeCalendarGuest(Guid eventId, CalendarGuestInput g, int sortOrder)
    {
        var name = (g.FullName ?? string.Empty).Trim();
        var organization = string.IsNullOrWhiteSpace(g.Organization) ? null : g.Organization.Trim();
        if (name.Length == 0) name = organization ?? string.Empty;
        if (name.Length is 0 or > 150 || organization is { Length: > 200 } || (g.JobTitle?.Trim().Length ?? 0) > 150)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_GUEST", "Tên khách bắt buộc (tối đa 150 ký tự), đơn vị tối đa 200, chức vụ tối đa 150.");
        if (g.Companions is < 0 or > 500)
            throw new BusinessRuleViolationException("CALENDAR_INVALID_GUEST", "Số người đi cùng từ 0 đến 500.");
        EventId = eventId;
        FullName = name;
        Organization = organization;
        JobTitle = string.IsNullOrWhiteSpace(g.JobTitle) ? null : g.JobTitle.Trim();
        Companions = g.Companions;
        SortOrder = sortOrder;
    }
}

/// <summary>Một ô 5 phút của phòng do một sự kiện giữ. Unique (phòng, ô) ở DB → hai người đặt trùng thì người sau lỗi (LCT-05).</summary>
public class EOfficeCalendarRoomSlot : BaseEntity
{
    public Guid EventId { get; private set; }
    public Guid RoomId { get; private set; }
    public DateTime SlotStartUtc { get; private set; }

    private EOfficeCalendarRoomSlot() { }

    public EOfficeCalendarRoomSlot(Guid eventId, Guid roomId, DateTime slotStartUtc)
    {
        EventId = eventId;
        RoomId = roomId;
        SlotStartUtc = slotStartUtc;
    }
}
