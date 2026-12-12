import type { EOfficeAttachment } from '../files';

// Lịch công tác (EO-09..EO-11) — khớp DTO backend (Modules/EOffice/Calendar/CalendarDtos.cs).

export type CalendarLocationMode = 'Room' | 'RoomOrOnline' | 'External' | 'None';
export type CalendarLocationKind = 'Room' | 'Online' | 'External' | 'None';
export type CalendarGuestMode = 'None' | 'Optional' | 'Required';
export type CalendarShowAs = 'Busy' | 'Away';
export type CalendarEventStatus = 'Scheduled' | 'Cancelled';
export type CalendarResponse = 'Pending' | 'Accepted' | 'Declined' | 'Tentative';
export type CalendarAccessLevel = 'Full' | 'Limited' | 'Busy';
export type CalendarView = 'Mine' | 'Room' | 'User';
export type MeetingRoomKind = 'MeetingRoom' | 'ReceptionArea';

export interface CalendarEventType {
  id: string;
  code: string;
  name: string;
  color: string;
  sortOrder: number;
  locationMode: CalendarLocationMode;
  guestMode: CalendarGuestMode;
  requirePreparation: boolean;
  allowVehicleBooking: boolean;
  allowMultiDay: boolean;
  showAs: CalendarShowAs;
  defaultPrivate: boolean;
  enableAttendance: boolean;
  showInWeeklySchedule: boolean;
  isActive: boolean;
  eventCount: number;
  rowVersionBase64: string | null;
}

export type SaveCalendarEventTypeRequest = Omit<CalendarEventType, 'id' | 'eventCount' | 'rowVersionBase64'> & { rowVersionBase64: string | null };

export interface MeetingRoom {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  name: string;
  kind: MeetingRoomKind;
  capacity: number;
  equipmentCodes: string[];
  location: string | null;
  sortOrder: number;
  isActive: boolean;
  upcomingCount: number;
  rowVersionBase64: string | null;
}

export interface SaveMeetingRoomRequest {
  legalEntityId: string;
  name: string;
  kind: MeetingRoomKind;
  capacity: number;
  equipment: string[];
  location: string | null;
  sortOrder: number;
  isActive: boolean;
  rowVersionBase64: string | null;
}

export interface CalendarLegalEntityOption {
  id: string;
  name: string;
  isHome: boolean;
  roomBookingStartMinutes: number;
  roomBookingEndMinutes: number;
}

export interface CalendarOrgUnit {
  id: string;
  name: string;
  legalEntityId: string;
  legalEntityName: string;
  parentOrgUnitId: string | null;
  memberCount: number;
}

export interface CalendarUserCandidate {
  userId: string;
  fullName: string;
  employeeCode: string | null;
  orgUnitName: string | null;
  jobTitle: string | null;
}

export interface CalendarRangeQuery {
  fromUtc: string;
  toUtc: string;
  view: CalendarView;
  roomId?: string | null;
  userId?: string | null;
  eventTypeId?: string | null;
  includeCancelled?: boolean;
}

export interface CalendarEventListItem {
  id: string;
  startUtc: string;
  endUtc: string;
  isAllDay: boolean;
  status: CalendarEventStatus;
  accessLevel: CalendarAccessLevel;
  showAs: CalendarShowAs;
  isPrivate: boolean;
  title: string;
  eventTypeId: string | null;
  eventTypeName: string | null;
  eventTypeColor: string;
  locationKind: CalendarLocationKind | null;
  roomId: string | null;
  roomName: string | null;
  address: string | null;
  hostUserId: string | null;
  hostName: string | null;
  legalEntityId: string | null;
  myResponse: CalendarResponse | null;
  isHost: boolean;
  participantCount: number | null;
}

export interface CalendarParticipant {
  userId: string;
  fullName: string;
  employeeCode: string | null;
  orgUnitName: string | null;
  jobTitle: string | null;
  response: CalendarResponse;
  respondedAtUtc: string | null;
}

export interface CalendarGuest {
  id?: string;
  fullName: string;
  organization: string | null;
  jobTitle: string | null;
  companions: number;
}

export interface CalendarEvent {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  accessLevel: CalendarAccessLevel;
  isHost: boolean;
  isCreator: boolean;
  isParticipant: boolean;
  canManage: boolean;
  canEdit: boolean;
  startUtc: string;
  endUtc: string;
  isAllDay: boolean;
  status: CalendarEventStatus;
  showAs: CalendarShowAs;
  isPrivate: boolean;
  title: string;
  eventTypeId: string | null;
  eventTypeName: string | null;
  eventTypeColor: string;
  locationKind: CalendarLocationKind | null;
  roomId: string | null;
  roomName: string | null;
  onlineUrl: string | null;
  address: string | null;
  hostUserId: string | null;
  hostName: string | null;
  createdByUserId: string | null;
  createdByName: string | null;
  /** Người được tạo thay khi người tạo là người được ủy quyền (LCT-14). */
  onBehalfOfUserId: string | null;
  onBehalfOfName: string | null;
  /** Người đã ủy quyền cho người xem và sở hữu sự kiện này — người xem đang làm thay họ. */
  delegatorUserId: string | null;
  agenda: string | null;
  preparationCodes: string[];
  preparationNote: string | null;
  attendanceEnabled: boolean;
  cancelReason: string | null;
  cancelledAtUtc: string | null;
  cancelledByName: string | null;
  myResponse: CalendarResponse | null;
  participants: CalendarParticipant[];
  guests: CalendarGuest[];
  attachments: EOfficeAttachment[];
  logs: CalendarEventLog[];
  /** Điểm danh (LCT-17): mở trước giờ bắt đầu bao nhiêu phút, ai đã có mặt, người xem tự / điểm danh hộ được không. */
  attendanceOpenMinutes: number;
  /** Chuỗi lặp lại (LCT-07). */
  seriesId: string | null;
  seriesRuleText: string | null;
  seriesFollowingCount: number;
  attendanceOpensAtUtc?: string | null;
  attendances: CalendarAttendance[];
  canCheckIn: boolean;
  canMarkAttendance: boolean;
  rowVersionBase64: string | null;
}

export interface CalendarAttendance {
  userId: string;
  checkedInAtUtc: string;
  markedByUserId: string;
  markedByName: string | null;
}

export type CalendarEventLogAction = 'Created' | 'Updated' | 'Cancelled';

export interface CalendarEventLog {
  action: CalendarEventLogAction;
  actorUserId: string;
  actorName: string;
  onBehalfOfUserId: string | null;
  onBehalfOfName: string | null;
  createdAtUtc: string;
}

export interface SaveCalendarEventRequest {
  legalEntityId: string;
  eventTypeId: string;
  title: string;
  startUtc: string;
  endUtc: string;
  isAllDay: boolean;
  locationKind: CalendarLocationKind;
  roomId: string | null;
  onlineUrl: string | null;
  address: string | null;
  hostUserId: string;
  agenda: string | null;
  isPrivate: boolean;
  participantUserIds: string[];
  guests: CalendarGuest[];
  preparationItems: string[];
  preparationNote: string | null;
  attachmentIds: string[];
  /** Thêm mới thay người đã ủy quyền cho mình; null = tự tạo. */
  onBehalfOfUserId?: string | null;
  /** Thêm mới lặp lại (LCT-07); bỏ qua khi sửa. */
  recurrence?: CalendarRecurrence | null;
  skipConflicts?: boolean;
  /** Sửa một lần của chuỗi: chỉ lần này hay lần này và các lần sau. */
  seriesScope?: CalendarSeriesScope | null;
  rowVersionBase64: string | null;
}

export type CalendarRecurrenceFrequency = 'Daily' | 'Weekly' | 'Monthly';
export type CalendarSeriesScope = 'Occurrence' | 'Following';

/** weekDays: 1 = Thứ Hai … 7 = Chủ nhật; untilDate yyyy-MM-dd theo giờ Việt Nam. */
export interface CalendarRecurrence {
  frequency: CalendarRecurrenceFrequency;
  interval: number;
  weekDays: number[];
  untilDate: string | null;
  count: number | null;
}

export interface CalendarCheckRequest {
  legalEntityId: string;
  startUtc: string;
  endUtc: string;
  isAllDay: boolean;
  roomId: string | null;
  hostUserId: string | null;
  participantUserIds: string[];
  guestCount: number;
  excludeEventId: string | null;
  onBehalfOfUserId?: string | null;
  recurrence?: CalendarRecurrence | null;
}

export interface CalendarInterval {
  startUtc: string;
  endUtc: string;
  label: string | null;
}

export interface CalendarCheckResult {
  errors: string[];
  roomConflicts: CalendarInterval[];
  busyParticipants: { userId: string; fullName: string; intervals: CalendarInterval[] }[];
  capacityWarning: string | null;
  suggestions: CalendarInterval[];
  seriesOccurrences: number;
  seriesError: string | null;
  seriesRuleText: string | null;
  seriesConflicts: { startUtc: string; endUtc: string; reason: string }[];
  canSave: boolean;
}

export interface CalendarSaveResult {
  id: string;
  warnings: string[];
  occurrenceCount: number;
  skippedCount: number;
}

// ------------------------------------------------------------------ EO-11b — ủy quyền lịch (LCT-14)

export interface CalendarDelegationPerson {
  id: string;
  principalUserId: string;
  /** Người ở phía bên kia: người được ủy quyền (myDelegates) hoặc người ủy quyền (principals). */
  userId: string;
  fullName: string;
  employeeCode: string | null;
  orgUnitName: string | null;
  jobTitle: string | null;
  isActive: boolean;
  createdAtUtc: string;
  rowVersionBase64: string | null;
}

export interface CalendarDelegationOverview {
  canDelegate: boolean;
  myDelegates: CalendarDelegationPerson[];
  principals: CalendarDelegationPerson[];
}

// ------------------------------------------------------------------ EO-11b — lịch công tác tuần (LCT-13)

export type CalendarWeeklyStatus = 'Draft' | 'Published';
export type CalendarWeeklySession = 'Morning' | 'Afternoon' | 'AllDay';

export interface CalendarWeeklyLegalEntity {
  id: string;
  name: string;
  isHome: boolean;
  canPublish: boolean;
}

export interface CalendarWeeklyMember {
  userId: string;
  fullName: string;
  employeeCode: string | null;
  jobTitle: string | null;
  displayTitle: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface CalendarWeeklyItem {
  memberUserId: string;
  memberName: string;
  memberTitle: string | null;
  memberSortOrder: number;
  eventId: string | null;
  /** Ngày (giờ Việt Nam), dạng ISO; chỉ dùng 10 ký tự đầu. */
  itemDate: string;
  session: CalendarWeeklySession;
  startUtc: string;
  endUtc: string;
  isAllDay: boolean;
  title: string;
  locationText: string | null;
  hostName: string | null;
  eventTypeName: string | null;
  eventTypeColor: string;
  isMasked: boolean;
}

export interface CalendarWeek {
  legalEntityId: string;
  /** Thứ Hai của tuần, yyyy-MM-dd. */
  weekStart: string;
  status: CalendarWeeklyStatus;
  note: string | null;
  publishCount: number;
  publishedAtUtc: string | null;
  publishedByName: string | null;
  rowVersionBase64: string | null;
  canPublish: boolean;
  members: CalendarWeeklyMember[];
  published: CalendarWeeklyItem[];
  /** Chỉ người có quyền công bố; null với người xem. */
  draft: CalendarWeeklyItem[] | null;
  hasChangesSincePublish: boolean;
}
