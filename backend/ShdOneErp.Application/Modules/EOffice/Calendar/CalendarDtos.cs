using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Calendar;

// =====================================================================
// Thiết lập: loại sự kiện, phòng (EO-09)
// =====================================================================

public sealed class CalendarEventTypeDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Color { get; set; } = "info";
    public int SortOrder { get; set; }
    public string LocationMode { get; set; } = CalendarLocationModes.RoomOrOnline;
    public string GuestMode { get; set; } = CalendarGuestModes.Optional;
    public bool RequirePreparation { get; set; }
    public bool AllowVehicleBooking { get; set; }
    public bool AllowMultiDay { get; set; }
    public string ShowAs { get; set; } = CalendarShowAs.Busy;
    public bool DefaultPrivate { get; set; }
    public bool EnableAttendance { get; set; }
    public bool ShowInWeeklySchedule { get; set; }
    public bool IsActive { get; set; }
    public int EventCount { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public sealed class SaveCalendarEventTypeRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Color { get; set; } = "info";
    public int SortOrder { get; set; }
    public string LocationMode { get; set; } = CalendarLocationModes.RoomOrOnline;
    public string GuestMode { get; set; } = CalendarGuestModes.Optional;
    public bool RequirePreparation { get; set; }
    public bool AllowVehicleBooking { get; set; }
    public bool AllowMultiDay { get; set; }
    public string ShowAs { get; set; } = CalendarShowAs.Busy;
    public bool DefaultPrivate { get; set; }
    public bool EnableAttendance { get; set; }
    public bool ShowInWeeklySchedule { get; set; } = true;
    public bool IsActive { get; set; } = true;
    public string? RowVersionBase64 { get; set; }

    public CalendarEventTypeValues ToValues() => new(Name, Color, SortOrder, LocationMode, GuestMode, RequirePreparation, AllowVehicleBooking,
        AllowMultiDay, ShowAs, DefaultPrivate, EnableAttendance, ShowInWeeklySchedule, IsActive);
}

public sealed class MeetingRoomDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Kind { get; set; } = MeetingRoomKinds.MeetingRoom;
    public int Capacity { get; set; }
    public string? Equipment { get; set; }
    public IReadOnlyList<string> EquipmentCodes => CalendarCodeLists.Split(Equipment);
    public string? Location { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public int UpcomingCount { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public sealed class SaveMeetingRoomRequest
{
    public Guid LegalEntityId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Kind { get; set; } = MeetingRoomKinds.MeetingRoom;
    public int Capacity { get; set; }
    public List<string>? Equipment { get; set; }
    public string? Location { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public string? RowVersionBase64 { get; set; }

    public MeetingRoomValues ToValues() => new(Name, Kind, Capacity, Equipment, Location, SortOrder, IsActive);
}

// =====================================================================
// Ô chọn của form
// =====================================================================

public sealed class CalendarLegalEntityOptionDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool IsHome { get; set; }
    public int RoomBookingStartMinutes { get; set; }
    public int RoomBookingEndMinutes { get; set; }
}

public sealed class CalendarOrgUnitDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid? ParentOrgUnitId { get; set; }
    public int MemberCount { get; set; }
}

public sealed class CalendarUserCandidateDto
{
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string? EmployeeCode { get; set; }
    public string? OrgUnitName { get; set; }
    public string? JobTitle { get; set; }
}

// =====================================================================
// Xem lịch (EO-11)
// =====================================================================

public static class CalendarViews
{
    public const string Mine = "Mine";
    public const string Room = "Room";
    public const string User = "User";
    public static bool IsValid(string? v) => v is Mine or Room or User;
}

public static class CalendarAccessLevels
{
    public const string Full = "Full";
    public const string Limited = "Limited";
    public const string Busy = "Busy";
}

public sealed class CalendarRangeQuery
{
    public DateTime FromUtc { get; set; }
    public DateTime ToUtc { get; set; }
    public string View { get; set; } = CalendarViews.Mine;
    public Guid? RoomId { get; set; }
    public Guid? UserId { get; set; }
    public Guid? EventTypeId { get; set; }
    public bool IncludeCancelled { get; set; }
}

/// <summary>Một sự kiện trên lưới lịch. Trường bị che theo <see cref="AccessLevel"/> (SQL đã che).</summary>
public sealed class CalendarEventListItemDto
{
    public Guid Id { get; set; }
    public DateTime StartUtc { get; set; }
    public DateTime EndUtc { get; set; }
    public bool IsAllDay { get; set; }
    public string Status { get; set; } = CalendarEventStatuses.Scheduled;
    public string AccessLevel { get; set; } = CalendarAccessLevels.Busy;
    public string ShowAs { get; set; } = CalendarShowAs.Busy;
    public bool IsPrivate { get; set; }
    public string Title { get; set; } = string.Empty;
    public Guid? EventTypeId { get; set; }
    public string? EventTypeName { get; set; }
    public string EventTypeColor { get; set; } = "neutral";
    public string? LocationKind { get; set; }
    public Guid? RoomId { get; set; }
    public string? RoomName { get; set; }
    public string? Address { get; set; }
    public Guid? HostUserId { get; set; }
    public string? HostName { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? MyResponse { get; set; }
    public bool IsHost { get; set; }
    public int? ParticipantCount { get; set; }
}

public sealed class CalendarParticipantDto
{
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string? EmployeeCode { get; set; }
    public string? OrgUnitName { get; set; }
    public string? JobTitle { get; set; }
    public string Response { get; set; } = CalendarResponses.Pending;
    public DateTime? RespondedAtUtc { get; set; }
}

public sealed class CalendarGuestDto
{
    public Guid Id { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string? Organization { get; set; }
    public string? JobTitle { get; set; }
    public int Companions { get; set; }
    public int SortOrder { get; set; }
}

/// <summary>Chi tiết sự kiện (dòng đầu của sp_EOffice_Calendar_Event_GetById + danh sách con + quyền thao tác).</summary>
public sealed class CalendarEventDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public string AccessLevel { get; set; } = CalendarAccessLevels.Busy;
    public bool IsHost { get; set; }
    public bool IsCreator { get; set; }
    public bool IsParticipant { get; set; }
    public bool CanManage { get; set; }
    /// <summary>Người đã ủy quyền cho người xem và sở hữu sự kiện này (chủ trì / người tạo / người được tạo thay) — LCT-14.</summary>
    public Guid? DelegatorUserId { get; set; }
    public DateTime StartUtc { get; set; }
    public DateTime EndUtc { get; set; }
    public bool IsAllDay { get; set; }
    public string Status { get; set; } = CalendarEventStatuses.Scheduled;
    public string ShowAs { get; set; } = CalendarShowAs.Busy;
    public bool IsPrivate { get; set; }
    public string Title { get; set; } = string.Empty;
    public Guid? EventTypeId { get; set; }
    public string? EventTypeName { get; set; }
    public string EventTypeColor { get; set; } = "neutral";
    public string? LocationKind { get; set; }
    public Guid? RoomId { get; set; }
    public string? RoomName { get; set; }
    public string? OnlineUrl { get; set; }
    public string? Address { get; set; }
    public Guid? HostUserId { get; set; }
    public string? HostName { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public Guid? OnBehalfOfUserId { get; set; }
    public string? OnBehalfOfName { get; set; }
    public string? Agenda { get; set; }
    public string? PreparationItems { get; set; }
    public IReadOnlyList<string> PreparationCodes => CalendarCodeLists.Split(PreparationItems);
    public string? PreparationNote { get; set; }
    public bool AttendanceEnabled { get; set; }
    /// <summary>Mở điểm danh trước giờ bắt đầu bao nhiêu phút (thiết lập pháp nhân, LCT-02).</summary>
    public int AttendanceOpenMinutes { get; set; } = 30;
    /// <summary>Chuỗi lặp lại (LCT-07): mô tả và số lần còn lại sau lần này.</summary>
    public Guid? SeriesId { get; set; }
    public string? SeriesRuleText { get; set; }
    public int SeriesFollowingCount { get; set; }
    public DateTime AttendanceOpensAtUtc => StartUtc.AddMinutes(-AttendanceOpenMinutes);
    public string? CancelReason { get; set; }
    public DateTime? CancelledAtUtc { get; set; }
    public string? CancelledByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;

    public List<CalendarParticipantDto> Participants { get; set; } = new();
    public List<CalendarGuestDto> Guests { get; set; } = new();
    public List<EOfficeAttachmentDto> Attachments { get; set; } = new();
    /// <summary>Nhật ký thao tác (chỉ mức Full): ai tạo / đổi / hủy, làm thay ai.</summary>
    public List<CalendarEventLogDto> Logs { get; set; } = new();
    /// <summary>Danh sách có mặt (LCT-17, chỉ mức Full).</summary>
    public List<CalendarAttendanceDto> Attendances { get; set; } = new();
    /// <summary>Người xem tự điểm danh được lúc này (đang trong khung điểm danh, có tên trong danh sách, chưa điểm danh). Service tính.</summary>
    public bool CanCheckIn { get; set; }
    /// <summary>Người xem điểm danh hộ được (chủ trì hoặc người đổi được sự kiện, trong khung điểm danh hộ). Service tính.</summary>
    public bool CanMarkAttendance { get; set; }

    /// <summary>Người xem được đổi, hủy (chủ trì / người tạo có quyền sửa, hoặc quản lý pháp nhân). Service tính.</summary>
    public bool CanEdit { get; set; }
    public string? MyResponse { get; set; }
}

// =====================================================================
// Thêm / sửa / hủy / trả lời (EO-10)
// =====================================================================

public sealed class CalendarGuestRequest
{
    public string FullName { get; set; } = string.Empty;
    public string? Organization { get; set; }
    public string? JobTitle { get; set; }
    public int Companions { get; set; }
}

public sealed class SaveCalendarEventRequest
{
    public Guid LegalEntityId { get; set; }
    public Guid EventTypeId { get; set; }
    public string Title { get; set; } = string.Empty;
    public DateTime StartUtc { get; set; }
    public DateTime EndUtc { get; set; }
    public bool IsAllDay { get; set; }
    public string LocationKind { get; set; } = CalendarLocationKinds.None;
    public Guid? RoomId { get; set; }
    public string? OnlineUrl { get; set; }
    public string? Address { get; set; }
    public Guid HostUserId { get; set; }
    public string? Agenda { get; set; }
    public bool IsPrivate { get; set; }
    public List<Guid>? ParticipantUserIds { get; set; }
    public List<CalendarGuestRequest>? Guests { get; set; }
    public List<string>? PreparationItems { get; set; }
    public string? PreparationNote { get; set; }
    public List<Guid>? AttachmentIds { get; set; }
    /// <summary>Khi thêm mới: tạo thay người đã ủy quyền cho mình (LCT-14). Bỏ trống = tự tạo. Bị bỏ qua khi sửa.</summary>
    public Guid? OnBehalfOfUserId { get; set; }
    /// <summary>Khi thêm mới: lặp lại (LCT-07). Bỏ trống = không lặp. Bị bỏ qua khi sửa.</summary>
    public CalendarRecurrenceRequest? Recurrence { get; set; }
    /// <summary>Khi thêm chuỗi: bỏ qua các lần trùng phòng / ngoài khung giờ thay vì từ chối cả chuỗi.</summary>
    public bool SkipConflicts { get; set; }
    /// <summary>Khi sửa một lần của chuỗi: <c>Occurrence</c> (mặc định) chỉ lần này, <c>Following</c> lần này và các lần sau.</summary>
    public string? SeriesScope { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public static class CalendarSeriesScopes
{
    public const string Occurrence = "Occurrence";
    public const string Following = "Following";
}

/// <summary>Quy tắc lặp lại (LCT-07). WeekDays: 1 = Thứ Hai … 7 = Chủ nhật. UntilDate là ngày theo giờ Việt Nam.</summary>
public sealed class CalendarRecurrenceRequest
{
    public string Frequency { get; set; } = string.Empty;
    public int Interval { get; set; } = 1;
    public List<int>? WeekDays { get; set; }
    public DateTime? UntilDate { get; set; }
    public int? Count { get; set; }
}

/// <summary>Một lần của chuỗi không lưu được (trùng phòng, ngoài khung giờ…).</summary>
public sealed class CalendarSeriesConflictDto
{
    public DateTime StartUtc { get; set; }
    public DateTime EndUtc { get; set; }
    public string Reason { get; set; } = string.Empty;
}

public sealed class CalendarEventLogDto
{
    public string Action { get; set; } = CalendarEventLogActions.Created;
    public Guid ActorUserId { get; set; }
    public string ActorName { get; set; } = string.Empty;
    public Guid? OnBehalfOfUserId { get; set; }
    public string? OnBehalfOfName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public sealed class CalendarCancelRequest
{
    public string? Reason { get; set; }
    /// <summary>Hủy một lần của chuỗi: <c>Occurrence</c> (mặc định) hoặc <c>Following</c> (lần này và các lần sau).</summary>
    public string? SeriesScope { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public sealed class CalendarRespondRequest
{
    public string Response { get; set; } = string.Empty;
}

public sealed class CalendarSaveResultDto
{
    public Guid Id { get; set; }
    /// <summary>Cảnh báo không chặn lưu (trùng lịch người tham gia, vượt sức chứa).</summary>
    public List<string> Warnings { get; set; } = new();
    /// <summary>Chuỗi lặp lại: số lần đã tạo / đã sửa và số lần bỏ qua vì trùng.</summary>
    public int OccurrenceCount { get; set; } = 1;
    public int SkippedCount { get; set; }
}

/// <summary>Kiểm tra trước khi lưu (LCT-04..06): trùng phòng chặn, trùng người cảnh báo, gợi ý khung giờ.</summary>
public sealed class CalendarCheckRequest
{
    public Guid LegalEntityId { get; set; }
    public DateTime StartUtc { get; set; }
    public DateTime EndUtc { get; set; }
    public bool IsAllDay { get; set; }
    public Guid? RoomId { get; set; }
    public Guid? HostUserId { get; set; }
    public List<Guid>? ParticipantUserIds { get; set; }
    public int GuestCount { get; set; }
    public Guid? ExcludeEventId { get; set; }
    /// <summary>Kiểm tra khi tạo thay người đã ủy quyền cho mình (LCT-14).</summary>
    public Guid? OnBehalfOfUserId { get; set; }
    /// <summary>Kiểm tra cả chuỗi lặp lại (LCT-07): các lần sau lần đầu chỉ xét trùng phòng và khung giờ.</summary>
    public CalendarRecurrenceRequest? Recurrence { get; set; }
}

public sealed class CalendarIntervalDto
{
    public DateTime StartUtc { get; set; }
    public DateTime EndUtc { get; set; }
    public string? Label { get; set; }
}

public sealed class CalendarBusyPersonDto
{
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public List<CalendarIntervalDto> Intervals { get; set; } = new();
}

public sealed class CalendarCheckResultDto
{
    /// <summary>Lỗi chặn lưu: ngoài khung giờ đặt phòng, phòng ngừng hoạt động, giờ không theo bước 5 phút…</summary>
    public List<string> Errors { get; set; } = new();
    public List<CalendarIntervalDto> RoomConflicts { get; set; } = new();
    public List<CalendarBusyPersonDto> BusyParticipants { get; set; } = new();
    public string? CapacityWarning { get; set; }
    public List<CalendarIntervalDto> Suggestions { get; set; } = new();
    /// <summary>Chuỗi lặp lại: tổng số lần, lỗi quy tắc lặp (nếu có) và các lần sau lần đầu không lưu được.</summary>
    public int SeriesOccurrences { get; set; }
    public string? SeriesError { get; set; }
    public string? SeriesRuleText { get; set; }
    public List<CalendarSeriesConflictDto> SeriesConflicts { get; set; } = new();
    public bool CanSave => Errors.Count == 0 && RoomConflicts.Count == 0 && SeriesError == null;
}

// =====================================================================
// Dòng đọc nội bộ
// =====================================================================

public sealed class CalendarAccessRow
{
    public Guid EventId { get; set; }
    public string AccessLevel { get; set; } = CalendarAccessLevels.Busy;
    public bool IsHost { get; set; }
    public bool IsCreator { get; set; }
    public bool IsParticipant { get; set; }
    public bool CanManage { get; set; }
    public Guid? DelegatorUserId { get; set; }
}

public sealed class CalendarBusyRow
{
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public Guid EventId { get; set; }
    public DateTime StartUtc { get; set; }
    public DateTime EndUtc { get; set; }
    public string ShowAs { get; set; } = CalendarShowAs.Busy;
    public bool IsAllDay { get; set; }
}

public sealed class CalendarRoomBusyRow
{
    public Guid EventId { get; set; }
    public DateTime StartUtc { get; set; }
    public DateTime EndUtc { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? HostName { get; set; }
}

// =====================================================================
// Điểm danh (LCT-17)
// =====================================================================

public sealed class CalendarAttendanceDto
{
    public Guid UserId { get; set; }
    public DateTime CheckedInAtUtc { get; set; }
    public Guid MarkedByUserId { get; set; }
    public string? MarkedByName { get; set; }
}

/// <summary>Điểm danh: <see cref="UserId"/> rỗng = tự điểm danh; khác mình = chủ trì điểm danh hộ. <see cref="Present"/> = false bỏ điểm danh.</summary>
public sealed class CalendarAttendanceRequest
{
    public Guid? UserId { get; set; }
    public bool Present { get; set; } = true;
}
