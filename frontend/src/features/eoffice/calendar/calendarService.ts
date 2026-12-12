import { apiClient } from '@/lib/apiClient';
import type {
  CalendarCheckRequest,
  CalendarCheckResult,
  CalendarDelegationOverview,
  CalendarEvent,
  CalendarEventListItem,
  CalendarEventType,
  CalendarLegalEntityOption,
  CalendarOrgUnit,
  CalendarRangeQuery,
  CalendarResponse,
  CalendarSaveResult,
  CalendarUserCandidate,
  CalendarWeek,
  CalendarWeeklyLegalEntity,
  MeetingRoom,
  SaveCalendarEventRequest,
  SaveCalendarEventTypeRequest,
  SaveMeetingRoomRequest, CalendarSeriesScope } from './types';

/** Gốc API Lịch công tác; cũng là `basePath` của tệp đính kèm sự kiện (`/uploads`, `/attachments/...`). */
export const CALENDAR_BASE = '/eoffice/calendar';

const clean = (params: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export const calendarService = {
  // EO-09 — loại sự kiện, phòng
  getEventTypes: () => apiClient.get<CalendarEventType[]>(`${CALENDAR_BASE}/event-types`),
  getAllEventTypes: () => apiClient.get<CalendarEventType[]>(`${CALENDAR_BASE}/settings/event-types`),
  createEventType: (payload: SaveCalendarEventTypeRequest) => apiClient.post<string>(`${CALENDAR_BASE}/settings/event-types`, payload),
  updateEventType: (id: string, payload: SaveCalendarEventTypeRequest) => apiClient.put<void>(`${CALENDAR_BASE}/settings/event-types/${id}`, payload),

  getRooms: (legalEntityId?: string | null) => apiClient.get<MeetingRoom[]>(`${CALENDAR_BASE}/rooms`, clean({ legalEntityId })),
  getManagedRooms: () => apiClient.get<MeetingRoom[]>(`${CALENDAR_BASE}/settings/rooms`),
  createRoom: (payload: SaveMeetingRoomRequest) => apiClient.post<string>(`${CALENDAR_BASE}/settings/rooms`, payload),
  updateRoom: (id: string, payload: SaveMeetingRoomRequest) => apiClient.put<void>(`${CALENDAR_BASE}/settings/rooms/${id}`, payload),

  // Ô chọn
  /** Pháp nhân thêm lịch được; khi tạo thay thì tính theo quyền của người ủy quyền. */
  getLegalEntityOptions: (onBehalfOfUserId?: string | null) =>
    apiClient.get<CalendarLegalEntityOption[]>(`${CALENDAR_BASE}/legal-entity-options`, clean({ onBehalfOfUserId })),
  getRoomLegalEntities: () => apiClient.get<CalendarLegalEntityOption[]>(`${CALENDAR_BASE}/settings/room-legal-entities`),
  getOrgUnits: () => apiClient.get<CalendarOrgUnit[]>(`${CALENDAR_BASE}/org-units`),
  searchUsers: (search: string, orgUnitId?: string | null) =>
    apiClient.get<CalendarUserCandidate[]>(`${CALENDAR_BASE}/user-candidates`, clean({ search, orgUnitId })),

  // EO-11 — xem
  getRange: (query: CalendarRangeQuery) => apiClient.get<CalendarEventListItem[]>(`${CALENDAR_BASE}/events`, clean({ ...query })),
  getEvent: (id: string) => apiClient.get<CalendarEvent>(`${CALENDAR_BASE}/events/${id}`),

  // EO-10 — kiểm tra, thêm, sửa, hủy, trả lời
  check: (payload: CalendarCheckRequest) => apiClient.post<CalendarCheckResult>(`${CALENDAR_BASE}/events/check`, payload),
  createEvent: (payload: SaveCalendarEventRequest) => apiClient.post<CalendarSaveResult>(`${CALENDAR_BASE}/events`, payload),
  updateEvent: (id: string, payload: SaveCalendarEventRequest) => apiClient.put<CalendarSaveResult>(`${CALENDAR_BASE}/events/${id}`, payload),
  cancelEvent: (id: string, reason: string, rowVersionBase64: string | null, seriesScope: CalendarSeriesScope | null = null) =>
    apiClient.post<void>(`${CALENDAR_BASE}/events/${id}/cancel`, { reason, rowVersionBase64, seriesScope }),
  respond: (id: string, response: CalendarResponse) => apiClient.post<void>(`${CALENDAR_BASE}/events/${id}/respond`, { response }),

  /** Điểm danh: userId rỗng = tự điểm danh; present=false bỏ điểm danh (chủ trì). */
  setAttendance: (id: string, userId: string | null, present: boolean) =>
    apiClient.post<void>(`${CALENDAR_BASE}/events/${id}/attendance`, { userId, present }),

  // EO-11b — ủy quyền lịch
  getDelegations: () => apiClient.get<CalendarDelegationOverview>(`${CALENDAR_BASE}/delegations`),
  createDelegation: (delegateUserId: string) => apiClient.post<string>(`${CALENDAR_BASE}/delegations`, { delegateUserId }),
  revokeDelegation: (id: string, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${CALENDAR_BASE}/delegations/${id}/revoke`, { rowVersionBase64 }),

  // EO-11b — lịch công tác tuần
  getWeeklyLegalEntities: () => apiClient.get<CalendarWeeklyLegalEntity[]>(`${CALENDAR_BASE}/weekly/legal-entities`),
  getWeek: (legalEntityId: string, weekStart: string) => apiClient.get<CalendarWeek>(`${CALENDAR_BASE}/weekly`, clean({ legalEntityId, weekStart })),
  saveWeeklyMembers: (legalEntityId: string, members: { userId: string; displayTitle: string | null }[]) =>
    apiClient.put<void>(`${CALENDAR_BASE}/weekly/members`, { legalEntityId, members }),
  publishWeek: (legalEntityId: string, weekStart: string, note: string | null, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${CALENDAR_BASE}/weekly/publish`, { legalEntityId, weekStart, note, rowVersionBase64 }),
  unpublishWeek: (legalEntityId: string, weekStart: string, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${CALENDAR_BASE}/weekly/unpublish`, { legalEntityId, weekStart, rowVersionBase64 }),
};
