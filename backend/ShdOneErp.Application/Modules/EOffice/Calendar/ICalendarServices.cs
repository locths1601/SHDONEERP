using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.EOffice.Calendar;

/// <summary>Đọc Lịch công tác qua stored procedure (rule 15). Mọi SP tự lọc và che dữ liệu theo quyền của <c>userId</c>.</summary>
public interface ICalendarReader
{
    Task<IReadOnlyList<CalendarEventTypeDto>> GetEventTypesAsync(bool includeInactive, CancellationToken ct = default);
    Task<IReadOnlyList<MeetingRoomDto>> GetRoomsAsync(Guid userId, bool manageOnly, bool includeInactive, Guid? legalEntityId, CancellationToken ct = default);
    Task<IReadOnlyList<CalendarLegalEntityOptionDto>> GetLegalEntityOptionsAsync(Guid userId, bool forRoomManage, CancellationToken ct = default);
    Task<IReadOnlyList<CalendarOrgUnitDto>> GetOrgUnitsAsync(Guid userId, CancellationToken ct = default);
    Task<IReadOnlyList<CalendarUserCandidateDto>> SearchUsersAsync(Guid userId, string? searchTerm, Guid? orgUnitId, CancellationToken ct = default);
    Task<IReadOnlyList<CalendarEventListItemDto>> GetRangeAsync(Guid userId, CalendarRangeQuery query, CancellationToken ct = default);
    Task<CalendarEventDto?> GetByIdAsync(Guid eventId, Guid userId, CancellationToken ct = default);
    Task<CalendarAccessRow?> GetAccessAsync(Guid eventId, Guid userId, CancellationToken ct = default);
    Task<IReadOnlyList<CalendarBusyRow>> GetBusyAsync(Guid userId, IReadOnlyCollection<Guid> userIds, DateTime fromUtc, DateTime toUtc, Guid? excludeEventId,
        CancellationToken ct = default);
    Task<IReadOnlyList<CalendarRoomBusyRow>> GetRoomBusyAsync(Guid userId, Guid roomId, DateTime fromUtc, DateTime toUtc, Guid? excludeEventId,
        CancellationToken ct = default);
}

/// <summary>Lịch công tác (EO-09..EO-11): thiết lập loại và phòng, thêm / sửa / hủy / trả lời sự kiện, xem lịch, kiểm tra trùng.</summary>
public interface ICalendarService
{
    // EO-09 thiết lập
    Task<IReadOnlyList<CalendarEventTypeDto>> GetEventTypesAsync(bool includeInactive, CancellationToken ct = default);
    Task<Result<Guid>> CreateEventTypeAsync(SaveCalendarEventTypeRequest request, CancellationToken ct = default);
    Task<Result> UpdateEventTypeAsync(Guid id, SaveCalendarEventTypeRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<MeetingRoomDto>> GetRoomsAsync(bool manageOnly, bool includeInactive, Guid? legalEntityId, CancellationToken ct = default);
    Task<Result<Guid>> CreateRoomAsync(SaveMeetingRoomRequest request, CancellationToken ct = default);
    Task<Result> UpdateRoomAsync(Guid id, SaveMeetingRoomRequest request, CancellationToken ct = default);

    // Ô chọn
    Task<IReadOnlyList<CalendarLegalEntityOptionDto>> GetLegalEntityOptionsAsync(bool forRoomManage, CancellationToken ct = default);
    Task<IReadOnlyList<CalendarOrgUnitDto>> GetOrgUnitsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<CalendarUserCandidateDto>> SearchUsersAsync(string? searchTerm, Guid? orgUnitId, CancellationToken ct = default);

    // EO-11 xem
    Task<Result<IReadOnlyList<CalendarEventListItemDto>>> GetRangeAsync(CalendarRangeQuery query, CancellationToken ct = default);
    Task<Result<CalendarEventDto>> GetEventAsync(Guid id, CancellationToken ct = default);

    // EO-10 thêm / sửa / hủy / trả lời
    Task<Result<CalendarCheckResultDto>> CheckAsync(CalendarCheckRequest request, CancellationToken ct = default);
    Task<Result<CalendarSaveResultDto>> CreateEventAsync(SaveCalendarEventRequest request, CancellationToken ct = default);
    Task<Result<CalendarSaveResultDto>> UpdateEventAsync(Guid id, SaveCalendarEventRequest request, CancellationToken ct = default);
    Task<Result> CancelEventAsync(Guid id, CalendarCancelRequest request, CancellationToken ct = default);
    Task<Result> RespondAsync(Guid id, CalendarRespondRequest request, CancellationToken ct = default);
}
