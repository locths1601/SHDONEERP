using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Calendar;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>Đọc Lịch công tác qua SP (migration 20261210_0199, lịch tuần và ủy quyền 0200). Mức xem và việc che dữ liệu tính trong SQL (fn_EOffice_Calendar_Access).</summary>
public sealed class CalendarReader : ICalendarReader
{
    private readonly ISpExecutor _sp;

    public CalendarReader(ISpExecutor sp) => _sp = sp;

    public Task<IReadOnlyList<CalendarEventTypeDto>> GetEventTypesAsync(bool includeInactive, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<CalendarEventTypeDto>("sp_EOffice_Calendar_EventType_GetList", new { IncludeInactive = includeInactive }, ct);

    public Task<IReadOnlyList<MeetingRoomDto>> GetRoomsAsync(Guid userId, bool manageOnly, bool includeInactive, Guid? legalEntityId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<MeetingRoomDto>("sp_EOffice_Calendar_Room_GetList", new
        {
            CurrentUserId = userId, ManageOnly = manageOnly, IncludeInactive = includeInactive, LegalEntityId = legalEntityId,
        }, ct);

    public Task<IReadOnlyList<CalendarLegalEntityOptionDto>> GetLegalEntityOptionsAsync(Guid userId, bool forRoomManage, Guid? onBehalfOfUserId,
        CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<CalendarLegalEntityOptionDto>("sp_EOffice_Calendar_LegalEntityOption_GetList",
            new { CurrentUserId = userId, ForRoomManage = forRoomManage, OnBehalfOfUserId = onBehalfOfUserId }, ct);

    public Task<IReadOnlyList<CalendarOrgUnitDto>> GetOrgUnitsAsync(Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<CalendarOrgUnitDto>("sp_EOffice_Calendar_OrgUnit_GetList", new { CurrentUserId = userId }, ct);

    public Task<IReadOnlyList<CalendarUserCandidateDto>> SearchUsersAsync(Guid userId, string? searchTerm, Guid? orgUnitId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<CalendarUserCandidateDto>("sp_EOffice_Calendar_UserCandidate_Search", new
        {
            CurrentUserId = userId, SearchTerm = searchTerm, OrgUnitId = orgUnitId,
        }, ct);

    public Task<IReadOnlyList<CalendarEventListItemDto>> GetRangeAsync(Guid userId, CalendarRangeQuery q, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<CalendarEventListItemDto>("sp_EOffice_Calendar_Event_GetRange", new
        {
            CurrentUserId = userId, q.FromUtc, q.ToUtc, q.View, q.RoomId, q.UserId, q.EventTypeId, q.IncludeCancelled,
        }, ct);

    public Task<CalendarEventDto?> GetByIdAsync(Guid eventId, Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_EOffice_Calendar_Event_GetById", async reader =>
        {
            var events = await reader.ReadListAsync<CalendarEventDto>();
            var participants = await reader.ReadListAsync<CalendarParticipantDto>();
            var guests = await reader.ReadListAsync<CalendarGuestDto>();
            var logs = await reader.ReadListAsync<CalendarEventLogDto>();
            var attendances = await reader.ReadListAsync<CalendarAttendanceDto>();
            var dto = events.FirstOrDefault();
            if (dto == null) return null;
            dto.Participants = participants.ToList();
            dto.Guests = guests.ToList();
            dto.Logs = logs.ToList();
            dto.Attendances = attendances.ToList();
            return dto;
        }, new { Id = eventId, CurrentUserId = userId }, ct);

    public Task<CalendarAccessRow?> GetAccessAsync(Guid eventId, Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureSingleAsync<CalendarAccessRow>("sp_EOffice_Calendar_Event_GetAccess", new { Id = eventId, CurrentUserId = userId }, ct);

    public async Task<IReadOnlyList<CalendarBusyRow>> GetBusyAsync(Guid userId, IReadOnlyCollection<Guid> userIds, DateTime fromUtc, DateTime toUtc,
        Guid? excludeEventId, CancellationToken ct = default)
        => userIds.Count == 0
            ? Array.Empty<CalendarBusyRow>()
            : await _sp.ExecuteStoredProcedureListAsync<CalendarBusyRow>("sp_EOffice_Calendar_Busy_GetList", new
            {
                CurrentUserId = userId, UserIds = string.Join(',', userIds), FromUtc = fromUtc, ToUtc = toUtc, ExcludeEventId = excludeEventId,
            }, ct);

    public Task<IReadOnlyList<CalendarRoomBusyRow>> GetRoomBusyAsync(Guid userId, Guid roomId, DateTime fromUtc, DateTime toUtc, Guid? excludeEventId,
        CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<CalendarRoomBusyRow>("sp_EOffice_Calendar_RoomBusy_GetList", new
        {
            CurrentUserId = userId, RoomId = roomId, FromUtc = fromUtc, ToUtc = toUtc, ExcludeEventId = excludeEventId,
        }, ct);

    // ---------------------------------------------------------------- EO-11b
    public Task<CalendarDelegationOverviewDto> GetDelegationsAsync(Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_EOffice_Calendar_Delegation_GetMine", async reader =>
        {
            var flag = await reader.ReadListAsync<DelegateFlagRow>();
            var mine = await reader.ReadListAsync<CalendarDelegationPersonDto>();
            var principals = await reader.ReadListAsync<CalendarDelegationPersonDto>();
            return new CalendarDelegationOverviewDto
            {
                CanDelegate = flag.FirstOrDefault()?.CanDelegate ?? false,
                MyDelegates = mine.ToList(),
                Principals = principals.ToList(),
            };
        }, new { CurrentUserId = userId }, ct);

    public Task<IReadOnlyList<CalendarWeeklyLegalEntityDto>> GetWeeklyLegalEntitiesAsync(Guid userId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<CalendarWeeklyLegalEntityDto>("sp_EOffice_Calendar_WeeklyLegalEntity_GetList", new { CurrentUserId = userId }, ct);

    public Task<IReadOnlyList<CalendarWeeklyMemberDto>> GetWeeklyMembersAsync(Guid userId, Guid legalEntityId, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<CalendarWeeklyMemberDto>("sp_EOffice_Calendar_WeeklyMember_GetList",
            new { CurrentUserId = userId, LegalEntityId = legalEntityId }, ct);

    public Task<IReadOnlyList<CalendarWeeklyDraftRow>> GetWeeklyDraftAsync(Guid userId, Guid legalEntityId, DateTime fromUtc, DateTime toUtc,
        CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureListAsync<CalendarWeeklyDraftRow>("sp_EOffice_Calendar_WeeklyDraft_GetList",
            new { CurrentUserId = userId, LegalEntityId = legalEntityId, FromUtc = fromUtc, ToUtc = toUtc }, ct);

    public Task<CalendarWeeklyStoredDto> GetWeeklyAsync(Guid userId, Guid legalEntityId, DateTime weekStartDate, CancellationToken ct = default)
        => _sp.ExecuteStoredProcedureMultipleAsync("sp_EOffice_Calendar_Weekly_Get", async reader =>
        {
            var header = await reader.ReadListAsync<CalendarWeeklyHeaderRow>();
            var items = await reader.ReadListAsync<CalendarWeeklyItemDto>();
            var first = header.FirstOrDefault();
            return new CalendarWeeklyStoredDto { Header = first?.Id == Guid.Empty ? null : first, Items = items.ToList() };
        }, new { CurrentUserId = userId, LegalEntityId = legalEntityId, WeekStartDate = weekStartDate.Date }, ct);

    private sealed class DelegateFlagRow
    {
        public bool CanDelegate { get; set; }
    }
}
