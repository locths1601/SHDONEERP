using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Calendar;

// =====================================================================
// Ủy quyền lịch (EO-11b, LCT-14)
// =====================================================================

public sealed class CalendarDelegationPersonDto
{
    public Guid Id { get; set; }
    public Guid PrincipalUserId { get; set; }
    /// <summary>Người ở phía bên kia: người được ủy quyền (danh sách "Tôi đã ủy quyền") hoặc người ủy quyền ("Ủy quyền cho tôi").</summary>
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string? EmployeeCode { get; set; }
    public string? OrgUnitName { get; set; }
    public string? JobTitle { get; set; }
    public bool IsActive { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public sealed class CalendarDelegationOverviewDto
{
    /// <summary>Người xem có quyền eoffice.meeting.delegate (ở ít nhất một pháp nhân) — được thêm người ủy quyền.</summary>
    public bool CanDelegate { get; set; }
    public List<CalendarDelegationPersonDto> MyDelegates { get; set; } = new();
    public List<CalendarDelegationPersonDto> Principals { get; set; } = new();
}

public sealed class CreateCalendarDelegationRequest
{
    public Guid DelegateUserId { get; set; }
}

public sealed class RevokeCalendarDelegationRequest
{
    public string? RowVersionBase64 { get; set; }
}

// =====================================================================
// Lịch công tác tuần (EO-11b, LCT-13)
// =====================================================================

public sealed class CalendarWeeklyLegalEntityDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool IsHome { get; set; }
    public bool CanPublish { get; set; }
}

public sealed class CalendarWeeklyMemberDto
{
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string? EmployeeCode { get; set; }
    public string? JobTitle { get; set; }
    public string? DisplayTitle { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
}

public sealed class SaveCalendarWeeklyMembersRequest
{
    public Guid LegalEntityId { get; set; }
    /// <summary>Danh sách theo thứ tự hiển thị; thay toàn bộ danh sách cũ.</summary>
    public List<CalendarWeeklyMemberInput> Members { get; set; } = new();
}

public sealed class CalendarWeeklyMemberInput
{
    public Guid UserId { get; set; }
    public string? DisplayTitle { get; set; }
}

/// <summary>Một dòng của lịch tuần: một sự kiện trong một ngày, một buổi (Sáng / Chiều / Cả ngày).</summary>
public sealed class CalendarWeeklyItemDto
{
    public Guid MemberUserId { get; set; }
    public string MemberName { get; set; } = string.Empty;
    public string? MemberTitle { get; set; }
    public int MemberSortOrder { get; set; }
    public Guid? EventId { get; set; }
    public DateTime ItemDate { get; set; }
    public string Session { get; set; } = CalendarWeeklySessions.Morning;
    public DateTime StartUtc { get; set; }
    public DateTime EndUtc { get; set; }
    public bool IsAllDay { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? LocationText { get; set; }
    public string? HostName { get; set; }
    public string? EventTypeName { get; set; }
    public string EventTypeColor { get; set; } = "neutral";
    public bool IsMasked { get; set; }
}

/// <summary>Dòng bản nháp đọc từ SP (một sự kiện × một người trong danh sách), trước khi tách theo ngày và buổi.</summary>
public sealed class CalendarWeeklyDraftRow
{
    public Guid MemberUserId { get; set; }
    public string MemberName { get; set; } = string.Empty;
    public string? MemberTitle { get; set; }
    public int MemberSortOrder { get; set; }
    public Guid EventId { get; set; }
    public DateTime StartUtc { get; set; }
    public DateTime EndUtc { get; set; }
    public bool IsAllDay { get; set; }
    public bool IsMasked { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? LocationText { get; set; }
    public string? HostName { get; set; }
    public string? EventTypeName { get; set; }
    public string EventTypeColor { get; set; } = "neutral";
}

public sealed class CalendarWeeklyHeaderRow
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public DateTime WeekStartDate { get; set; }
    public string Status { get; set; } = CalendarWeeklyStatuses.Draft;
    public string? Note { get; set; }
    public int PublishCount { get; set; }
    public DateTime? PublishedAtUtc { get; set; }
    public string? PublishedByName { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
}

public sealed class CalendarWeeklyStoredDto
{
    public CalendarWeeklyHeaderRow? Header { get; set; }
    public List<CalendarWeeklyItemDto> Items { get; set; } = new();
}

public sealed class CalendarWeeklyDto
{
    public Guid LegalEntityId { get; set; }
    /// <summary>Thứ Hai của tuần, dạng yyyy-MM-dd (giờ Việt Nam).</summary>
    public string WeekStart { get; set; } = string.Empty;
    /// <summary>Draft khi chưa công bố hoặc đã thu hồi.</summary>
    public string Status { get; set; } = CalendarWeeklyStatuses.Draft;
    public string? Note { get; set; }
    public int PublishCount { get; set; }
    public DateTime? PublishedAtUtc { get; set; }
    public string? PublishedByName { get; set; }
    public string? RowVersionBase64 { get; set; }
    public bool CanPublish { get; set; }
    public List<CalendarWeeklyMemberDto> Members { get; set; } = new();
    /// <summary>Bản đã công bố (người không soạn chỉ thấy khi đang công bố).</summary>
    public List<CalendarWeeklyItemDto> Published { get; set; } = new();
    /// <summary>Bản nháp tính từ lịch hiện tại — chỉ người có quyền công bố; <c>null</c> với người xem.</summary>
    public List<CalendarWeeklyItemDto>? Draft { get; set; }
    /// <summary>Lịch hiện tại khác bản đã công bố (chỉ tính cho người có quyền công bố).</summary>
    public bool HasChangesSincePublish { get; set; }
}

public sealed class PublishCalendarWeeklyRequest
{
    public Guid LegalEntityId { get; set; }
    public string WeekStart { get; set; } = string.Empty;
    public string? Note { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public sealed class UnpublishCalendarWeeklyRequest
{
    public Guid LegalEntityId { get; set; }
    public string WeekStart { get; set; } = string.Empty;
    public string? RowVersionBase64 { get; set; }
}
