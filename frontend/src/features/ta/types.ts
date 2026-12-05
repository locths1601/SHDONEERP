/**
 * Chấm công (TA-1) — thiết lập & lịch làm việc.
 * Khớp với backend: api/v1/ta/setup/{key}, api/v1/ta/schedule/* (TaSetupDtos.cs, TaScheduleDtos.cs).
 */

// ------------------------------------------------------------------ Thiết lập

export type TaCatalogKey =
  | 'log-rules'
  | 'late-early-rules'
  | 'general-rules'
  | 'ot-scale-sets'
  | 'shifts'
  | 'daily-patterns'
  | 'weekly-patterns'
  | 'leave-types';

/** Tab của màn thiết lập = 8 danh mục + cài đặt pháp nhân. */
export type TaSetupTabKey = TaCatalogKey | 'legal-entity-settings';

export interface TaSetupListFilter {
  legalEntityId?: string;
  includeInactive: boolean;
  searchTerm?: string;
}

export interface TaConfigItem {
  id: string;
  /** null = dùng chung tập đoàn. */
  legalEntityId: string | null;
  legalEntityName?: string | null;
  code: string;
  name: string;
  isActive: boolean;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
  rowVersionBase64: string | null;
}

export interface TaLogRule extends TaConfigItem {
  beforeTimeInMinutes: number;
  afterTimeInMinutes: number;
  beforeTimeOutMinutes: number;
  afterTimeOutMinutes: number;
  rejectDuplicateWithinMinutes: number;
}

export interface TaLateEarlyRule extends TaConfigItem {
  allowLateInMinutes: number;
  allowEarlyOutMinutes: number;
  basedOnShiftEndPoints: boolean;
  applyOnHoliday: boolean;
}

/** 0 = làm tròn lên, 1 = làm tròn, 2 = làm tròn xuống (TaRoundingFormulas). */
export type TaRoundingFormula = 0 | 1 | 2;
export type TaCardCountMode = 'Ratio' | 'HalfStep' | 'Threshold' | 'PresenceFixed';

export interface TaCardCountThreshold {
  minMinutes: number;
  cardCount: number;
}

export interface TaGeneralRule extends TaConfigItem {
  workingRoundingMinutes: number;
  workingRoundingFormula: number;
  cardCountDecimals: number;
  cardCountRoundingFormula: number;
  halfCardCountRounding: boolean;
  otMinimumMinutes: number;
  otBlockMinutes: number;
  otRoundingFormula: number;
  cardCountMode: TaCardCountMode;
  thresholds: TaCardCountThreshold[];
  cardCountIfMissingLog?: number | null;
}

export type TaDayType = 'Workday' | 'Weekend' | 'Holiday';

export interface TaOtScaleLine {
  otIndex: number;
  name: string;
  dayType: TaDayType;
  isNight: boolean;
  ratePercent: number;
}

export interface TaOtScaleSet extends TaConfigItem {
  lines: TaOtScaleLine[];
}

export interface TaShiftPeriod {
  seq: number;
  startOffsetMinutes: number;
  endOffsetMinutes: number;
  isWorking: boolean;
  useForCardCount: boolean;
  isRequired: boolean;
  /** 0 = không phải OT. */
  otIndex: number;
  autoApproveOt: boolean;
}

export interface TaShift extends TaConfigItem {
  description?: string | null;
  shiftCardCount: number;
  theoryNonOtMinutes: number;
  isAttendanceExempt: boolean;
  logRuleId?: string | null;
  logRuleCode?: string | null;
  lateEarlyRuleId?: string | null;
  lateEarlyRuleCode?: string | null;
  generalRuleId?: string | null;
  generalRuleCode?: string | null;
  otScaleSetId?: string | null;
  otScaleSetCode?: string | null;
  startOffsetMinutes?: number | null;
  endOffsetMinutes?: number | null;
  periods: TaShiftPeriod[];
}

export interface TaDailyPattern extends TaConfigItem {
  /** null = ngày nghỉ. */
  shiftId?: string | null;
  shiftCode?: string | null;
  shiftName?: string | null;
  requiredOneShift: boolean;
  startOffsetMinutes?: number | null;
  endOffsetMinutes?: number | null;
  shiftCardCount?: number | null;
}

export interface TaWeeklyPattern extends TaConfigItem {
  monPatternId: string;
  monPatternCode: string;
  tuePatternId: string;
  tuePatternCode: string;
  wedPatternId: string;
  wedPatternCode: string;
  thuPatternId: string;
  thuPatternCode: string;
  friPatternId: string;
  friPatternCode: string;
  satPatternId: string;
  satPatternCode: string;
  sunPatternId: string;
  sunPatternCode: string;
  workingDayCount: number;
}

export type TaLeavePayType = 'Paid' | 'Unpaid' | 'SocialInsurance';

export interface TaLeaveType extends TaConfigItem {
  payType: TaLeavePayType;
  deductBalance: boolean;
  allowDay: boolean;
  allowHalfDay: boolean;
  allowHour: boolean;
  requiresAttachment: boolean;
  maxDaysPerRequest?: number | null;
  orderIndex: number;
}

export interface TaCatalogItemMap {
  'log-rules': TaLogRule;
  'late-early-rules': TaLateEarlyRule;
  'general-rules': TaGeneralRule;
  'ot-scale-sets': TaOtScaleSet;
  shifts: TaShift;
  'daily-patterns': TaDailyPattern;
  'weekly-patterns': TaWeeklyPattern;
  'leave-types': TaLeaveType;
}

/** Mục bất kỳ của một danh mục (dùng cho lưới / drawer chung). */
export type TaAnyCatalogItem = TaCatalogItemMap[TaCatalogKey];

export interface TaLegalEntitySetting {
  legalEntityId: string;
  legalEntityCode: string;
  legalEntityName: string;
  id?: string | null;
  hasSetting: boolean;
  nightStartMinutes: number;
  nightEndMinutes: number;
  periodStartDay: number;
  compOffEnabled: boolean;
  compOffExpiryMonths: number;
  confirmationDays: number;
  otLateRegistrationDays: number;
  mobilePhotoRequired: boolean;
  defaultCalendarId?: string | null;
  defaultCalendarName?: string | null;
  updatedAtUtc?: string | null;
  rowVersionBase64: string | null;
}

export interface SaveTaLegalEntitySettingRequest {
  nightStartMinutes: number;
  nightEndMinutes: number;
  periodStartDay: number;
  compOffEnabled: boolean;
  compOffExpiryMonths: number;
  confirmationDays: number;
  otLateRegistrationDays: number;
  mobilePhotoRequired: boolean;
  defaultCalendarId: string | null;
  /** null khi pháp nhân chưa có bản ghi cài đặt (hasSetting = false). */
  rowVersionBase64: string | null;
}

// ------------------------------------------------------------------ Lịch làm việc

export type TaScheduleScopeType = 'Global' | 'LegalEntity' | 'Branch' | 'OrgUnit' | 'Employee';

export interface TaScheduleAssignment {
  id: string;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  scopeType: TaScheduleScopeType;
  scopeId?: string | null;
  scopeCode?: string | null;
  scopeName?: string | null;
  weeklyPatternId: string;
  weeklyPatternCode: string;
  weeklyPatternName: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  note?: string | null;
  createdAtUtc?: string;
  updatedAtUtc?: string | null;
  rowVersionBase64: string | null;
}

export interface TaScheduleAssignmentQuery {
  legalEntityId?: string;
  scopeType?: TaScheduleScopeType;
  scopeId?: string;
  activeOn?: string;
  searchTerm?: string;
  /** Cột sắp xếp phía server (whitelist ở SP); bỏ trống = thứ tự mặc định. */
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}

export interface CreateTaScheduleAssignmentRequest {
  scopeType: TaScheduleScopeType;
  scopeId: string | null;
  weeklyPatternId: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  note: string | null;
}

export interface UpdateTaScheduleAssignmentRequest {
  weeklyPatternId: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  note: string | null;
  rowVersionBase64: string;
}

export type TaOverrideSource = 'Manual' | 'Import' | 'MissionWeekend';

export interface TaDailyOverride {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName?: string | null;
  legalEntityId: string;
  legalEntityName?: string | null;
  workDate: string;
  dailyPatternId: string;
  dailyPatternCode: string;
  dailyPatternName: string;
  shiftCode?: string | null;
  shiftName?: string | null;
  source: TaOverrideSource;
  reason?: string | null;
  createdAtUtc?: string;
  updatedAtUtc?: string | null;
  rowVersionBase64: string | null;
}

export interface TaDailyOverrideQuery {
  legalEntityId?: string;
  employeeId?: string;
  fromDate?: string;
  toDate?: string;
  searchTerm?: string;
  /** Cột sắp xếp phía server (whitelist ở SP); bỏ trống = thứ tự mặc định. */
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}

export interface BulkUpsertTaDailyOverridesRequest {
  employeeIds: string[];
  fromDate: string;
  toDate: string;
  dailyPatternId: string;
  source: 'Manual';
  reason: string | null;
  /** 1 = Thứ 2 … 7 = Chủ nhật; null = mọi ngày. */
  isoDaysOfWeek: number[] | null;
}

export interface BulkUpsertTaDailyOverridesResult {
  created: number;
  updated: number;
}

export interface UpdateTaDailyOverrideRequest {
  dailyPatternId: string;
  reason: string | null;
  rowVersionBase64: string;
}

export type TaResolvedSource = 'DailyOverride' | 'Employee' | 'OrgUnit' | 'Branch' | 'LegalEntity' | 'Global' | 'None';

export interface TaResolvedScheduleDay {
  workDate: string;
  isoDayOfWeek: number;
  employeeId?: string;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  orgUnitId?: string | null;
  orgUnitName?: string | null;
  hasEmployment: boolean;
  source: TaResolvedSource;
  overrideId?: string | null;
  overrideSource?: string | null;
  overrideReason?: string | null;
  assignmentId?: string | null;
  assignmentScopeType?: string | null;
  weeklyPatternId?: string | null;
  weeklyPatternCode?: string | null;
  weeklyPatternName?: string | null;
  dailyPatternId?: string | null;
  dailyPatternCode?: string | null;
  dailyPatternName?: string | null;
  requiredOneShift: boolean;
  shiftId?: string | null;
  shiftCode?: string | null;
  shiftName?: string | null;
  shiftCardCount?: number | null;
  startOffsetMinutes?: number | null;
  endOffsetMinutes?: number | null;
  calendarId?: string | null;
  holidayName?: string | null;
  isCompensatoryWorkingDay: boolean;
  dayType?: TaDayType | null;
}

// ------------------------------------------------------------------ Bảng phân ca (roster)

/** Một ngày của một nhân viên trên bảng phân ca — tập con của `TaResolvedScheduleDay` (cùng ý nghĩa từng trường). */
export interface TaRosterDay {
  workDate: string;
  /** 1 = Thứ 2 … 7 = Chủ nhật. */
  isoDayOfWeek: number;
  hasEmployment: boolean;
  source: TaResolvedSource;
  overrideId?: string | null;
  overrideSource?: TaOverrideSource | null;
  overrideReason?: string | null;
  assignmentScopeType?: string | null;
  weeklyPatternCode?: string | null;
  weeklyPatternName?: string | null;
  dailyPatternId?: string | null;
  dailyPatternCode?: string | null;
  dailyPatternName?: string | null;
  requiredOneShift: boolean;
  shiftId?: string | null;
  shiftCode?: string | null;
  shiftName?: string | null;
  shiftCardCount?: number | null;
  /** Phút kể từ 00:00 của ngày công; > 1440 = sang hôm sau. */
  startOffsetMinutes?: number | null;
  endOffsetMinutes?: number | null;
  holidayName?: string | null;
  isCompensatoryWorkingDay: boolean;
  dayType?: TaDayType | null;
}

/** Một dòng của bảng phân ca = một nhân viên, `days` đủ mỗi ngày một phần tử theo thứ tự trong khoảng xem. */
export interface TaRosterRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  legalEntityId: string;
  legalEntityName?: string | null;
  orgUnitId?: string | null;
  orgUnitName?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  jobTitle?: string | null;
  days: TaRosterDay[];
}

/** GET /ta/schedule/roster — phân trang THEO NHÂN VIÊN; khoảng ngày tối đa 31 ngày. */
export interface TaRosterQuery {
  legalEntityId?: string;
  branchId?: string;
  /** Gồm cả các đơn vị con. */
  orgUnitId?: string;
  /** Mã / tên nhân viên. */
  searchTerm?: string;
  fromDate: string;
  toDate: string;
  sortBy?: 'EmployeeCode' | 'EmployeeName' | 'OrgUnitName';
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}
