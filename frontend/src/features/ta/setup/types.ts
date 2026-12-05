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
