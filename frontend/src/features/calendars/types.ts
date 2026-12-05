/** FND-CAL — lịch làm việc dùng chung (CRM Phase B — B0, SCR-SYS-CAL). */

export const CALENDAR_PERMISSIONS = {
  /** Đọc: mọi người dùng đăng nhập; ghi: system.calendar.manage. */
  manage: 'system.calendar.manage',
} as const;

export type CalendarScopeType = 'LegalEntity' | 'BusinessUnit' | 'Branch';

export interface BusinessCalendarHourDto {
  /** 0 = Chủ nhật … 6 = Thứ bảy (System.DayOfWeek). */
  dayOfWeek: number;
  start: string;
  end: string;
}

export interface BusinessCalendarHolidayDto {
  id?: string | null;
  /** ISO, có thể kèm giờ (yyyy-MM-ddT00:00:00) — chỉ dùng phần ngày. */
  date: string;
  name: string;
  /** Ngày làm bù (đi làm dù là cuối tuần). */
  isWorkingDay: boolean;
}

export interface BusinessCalendarAssignmentDto {
  id?: string | null;
  scopeType: CalendarScopeType;
  scopeId: string;
  scopeName?: string | null;
}

export interface BusinessCalendarListItemDto {
  id: string;
  code: string;
  name: string;
  timeZoneId: string;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  isDefault: boolean;
  isActive: boolean;
  holidayCount: number;
  assignmentCount: number;
  weeklySummary?: string | null;
  rowVersion?: string | null;
}

export interface BusinessCalendarDto extends BusinessCalendarListItemDto {
  hours: BusinessCalendarHourDto[];
  holidays: BusinessCalendarHolidayDto[];
  assignments: BusinessCalendarAssignmentDto[];
}

export interface SaveBusinessCalendarRequest {
  code: string;
  name: string;
  timeZoneId: string;
  legalEntityId: string | null;
  isDefault: boolean;
  isActive: boolean;
  hours: BusinessCalendarHourDto[];
  holidays: BusinessCalendarHolidayDto[];
  assignments: BusinessCalendarAssignmentDto[];
  rowVersion?: string | null;
}

export interface CalendarPreviewRequest {
  calendarId?: string | null;
  legalEntityId?: string | null;
  businessUnitId?: string | null;
  branchId?: string | null;
  startUtc: string;
  minutes: number;
}

export interface CalendarPreviewResultDto {
  calendarCode: string;
  startUtc: string;
  effectiveStartUtc: string;
  dueUtc: string;
  timeZoneId: string;
}
