/**
 * Chấm công — khu vực Thiết lập: ca, mẫu lịch, quy tắc, bộ hệ số OT, loại nghỉ, cài đặt pháp nhân.
 * Khớp với backend: api/v1/ta/setup/{key} (TaSetupDtos.cs).
 */
import type { TaDayType } from '../shared';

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
  /** Đơn loại này trừ sổ nghỉ bù (T26). Chỉ loại có lương và không trừ quỹ phép. */
  debitsCompOff: boolean;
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

// ------------------------------------------------------------------ Giả lập một ngày của ca đã lưu
// POST api/v1/ta/setup/shifts/{id}/simulate (TaShiftSimulationDtos.cs). Mọi giờ là PHÚT kể từ 00:00 của ngày công
// (0 … 2880; > 1440 = hôm sau), giống `startOffsetMinutes` của ca.

/** Required = ngày làm bắt buộc · Optional = ngày nghỉ tuần có ca · Holiday = ngày lễ. */
export type TaSimDayKind = 'Required' | 'Optional' | 'Holiday';
export type TaSimSession = 'AM' | 'PM';
export type TaSimLeaveUnit = 'Day' | 'HalfDay' | 'Hour';
export type TaSimMissionUnit = 'Hour' | 'HalfDay' | 'Day' | 'MultiDay';
export type TaSimOtMode = 'TimeRange' | 'ByHour';
export type TaSimCompensation = 'Pay' | 'CompOff';

export interface TaSimPunch {
  minute: number;
  outOfZone: boolean;
}

export interface TaSimLeave {
  leaveTypeId: string;
  unit: TaSimLeaveUnit;
  halfDaySession: TaSimSession | null;
  startMinute: number | null;
  endMinute: number | null;
}

export interface TaSimMission {
  unit: TaSimMissionUnit;
  halfDaySession: TaSimSession | null;
  startMinute: number | null;
  endMinute: number | null;
}

export interface TaSimOt {
  mode: TaSimOtMode;
  startMinute: number | null;
  endMinute: number | null;
  beforeHours: number | null;
  centerHours: number | null;
  afterHours: number | null;
  compensation: TaSimCompensation;
}

export interface TaSimLateEarly {
  lateInMinutes: number;
  earlyOutMinutes: number;
}

export interface TaShiftSimulationRequest {
  legalEntityId: string;
  dayKind: TaSimDayKind;
  punches: TaSimPunch[];
  leaves: TaSimLeave[];
  missions: TaSimMission[];
  ots: TaSimOt[];
  /** null = không có đơn trễ / sớm. */
  lateEarly: TaSimLateEarly | null;
}

/** Dòng ngày giả lập — cùng cột với dòng bảng công (`employeeId` / `dailyPatternId` luôn rỗng, không hiển thị). */
export interface TaSimDay {
  workDate: string;
  shiftId?: string | null;
  shiftName?: string | null;
  dayType: string;
  holidayName?: string | null;
  firstIn?: string | null;
  lastOut?: string | null;
  requiredMinutes: number;
  rawLogMinutes: number;
  workingMinutes: number;
  nonOtMinutes: number;
  leaveMinutes: number;
  paidLeaveMinutes: number;
  unpaidLeaveMinutes: number;
  socialInsuranceLeaveMinutes: number;
  missionMinutes: number;
  absentMinutes: number;
  nightMinutes: number;
  realLateMinutes: number;
  calculatedLateMinutes: number;
  realEarlyMinutes: number;
  calculatedEarlyMinutes: number;
  otRealMinutes: number;
  otApprovedMinutes: number;
  otCompOffMinutes: number;
  shiftCardCount: number;
  workingCardCount: number;
  leavePaidCardCount: number;
  leaveUnpaidCardCount: number;
  leaveSocialInsuranceCardCount: number;
  missionCardCount: number;
  absentCardCount: number;
  holidayCardCount: number;
  recognizedCardCount: number;
  calculationStatus?: string | null;
  debugNote?: string | null;
  hasOverlapConflict: boolean;
  hasOutOfZoneLog: boolean;
}

/** Phút OT theo đơn; `otRequestId` null = khoảng tự duyệt OT của ca. */
export interface TaSimOtRow {
  otRequestId?: string | null;
  compensation: string;
  periodSeq: number;
  otIndex?: number | null;
  ratePercent?: number | null;
  rawMinutes: number;
  realMinutes: number;
  approvedMinutes: number;
}

/** Một khoảng của ca sau khi tính (bộ debug PeriodCalculation). */
export interface TaSimPeriodRow {
  periodSeq: number;
  pStart: string;
  pEnd: string;
  isWorking: boolean;
  isRequired: boolean;
  useForCardCount: boolean;
  otIndex: number;
  periodMinutes: number;
  workMinutes: number;
  paidMinutes: number;
  siMinutes: number;
  unpaidMinutes: number;
  missionMinutes: number;
  absentMinutes: number;
  nightMinutes: number;
  lateMinutes: number;
  earlyMinutes: number;
}

/** Một đoạn thời gian bộ tính công đã chia (bộ debug Timeline). */
export interface TaSimSegmentRow {
  periodSeq: number;
  segStart: string;
  segEnd: string;
  segMinutes: number;
  /** Break | Leave | Mission | Working | Absent | Outside. */
  segType?: string | null;
  leavePay?: string | null;
  hasOt: boolean;
  nightMinutes: number;
}

export interface TaShiftSimulationResult {
  day: TaSimDay;
  otRows: TaSimOtRow[];
  /** Phút được cộng vào sổ nghỉ bù — đã nhân hệ số (90 phút × 150% = 135). */
  compOffCreditMinutes: number;
  periods: TaSimPeriodRow[];
  segments: TaSimSegmentRow[];
}
