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
  rowVersionBase64: string | null;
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
  rowVersionBase64: string | null;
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
  canSave: boolean;
}

export interface CalendarSaveResult {
  id: string;
  warnings: string[];
}
