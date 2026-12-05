import type { TaDayType } from '../shared';

/**
 * Kiểu dữ liệu của khu vực Bảng công (T11 — bộ tính công, lát cắt đầu tiên).
 * Số phút là số nguyên; số công (`*CardCount`) là số thập phân (0,5 công…).
 */

/** Mã trạng thái tính công của một ngày; `null` = ngày bình thường. Backend có thể thêm mã mới → giữ kiểu chuỗi. */
export type TaCalculationStatus = 'NoSchedule' | 'InvalidPeriodBalance' | 'MissingIn' | 'MissingOut' | 'NeedsExplanation' | 'Exempt';

/** Một dòng bảng công: kết quả tính của một nhân viên trong một ngày công. */
export interface TaTimecardDay {
  id: string;
  employeeId: string;
  /** Ngày công, dạng ISO lúc 00:00 không múi giờ ("2026-12-04T00:00:00"). */
  workDate: string;
  legalEntityId: string;
  orgUnitId: string | null;
  branchId: string | null;
  periodId: string | null;
  dailyPatternId: string | null;
  shiftId: string | null;
  shiftName: string | null;
  dayType: TaDayType;
  holidayName: string | null;
  /** Giờ vào đầu tiên / giờ ra cuối cùng (giờ địa phương, có thể rơi sang ngày khác ngày công với ca đêm). */
  firstIn: string | null;
  lastOut: string | null;
  logPairsJson: string | null;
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
  totalMinutesForCardCount: number;
  nightMinutes: number;
  nightNonOtMinutes: number;
  realLateMinutes: number;
  calculatedLateMinutes: number;
  realEarlyMinutes: number;
  calculatedEarlyMinutes: number;
  otRealMinutes: number;
  otApprovedMinutes: number;
  ot1Minutes: number;
  ot2Minutes: number;
  ot3Minutes: number;
  ot4Minutes: number;
  ot5Minutes: number;
  ot6Minutes: number;
  ot7Minutes: number;
  ot8Minutes: number;
  ot9Minutes: number;
  ot10Minutes: number;
  otCompOffMinutes: number;
  shiftCardCount: number;
  workingCardCount: number;
  leavePaidCardCount: number;
  leaveUnpaidCardCount: number;
  leaveSocialInsuranceCardCount: number;
  missionCardCount: number;
  absentCardCount: number;
  /** Công lễ (T15) — cột riêng, đã nằm trong `recognizedCardCount`. */
  holidayCardCount: number;
  recognizedCardCount: number;
  calculationStatus: TaCalculationStatus | (string & {}) | null;
  debugNote: string | null;
  hasOverlapConflict: boolean;
  hasOutOfZoneLog: boolean;
  hasOverride: boolean;
  calculatedAtUtc: string | null;
  rowVersionBase64: string;
}

export type TaCalcTrigger = 'Manual' | 'Nightly' | 'RequestApproved' | 'LogChanged';
export type TaCalcRunStatus = 'Queued' | 'Running' | 'Succeeded' | 'Failed' | 'Skipped';

/** Một lượt chạy bộ tính công. */
export interface TaCalcRun {
  id: string;
  trigger: TaCalcTrigger;
  legalEntityId: string;
  fromDate: string;
  toDate: string;
  employeeCount: number;
  dayRowCount: number;
  status: TaCalcRunStatus;
  startedAtUtc: string | null;
  finishedAtUtc: string | null;
  durationMs: number | null;
}

/** Yêu cầu tính lại: `legalEntityId` để `null` thì server suy từ nhân viên; ngày dạng "yyyy-MM-dd". */
export interface RecalculateTaTimecardRequest {
  legalEntityId?: string | null;
  employeeIds: string[];
  fromDate: string;
  toDate: string;
}

// ------------------------------------------------------------------ Lưới bảng công (nhân viên × ngày) — T16

export type TaTimecardGridSortBy = 'EmployeeCode' | 'EmployeeName' | 'OrgUnitName';

/** GET /ta/timecards — phân trang THEO NHÂN VIÊN; khoảng ngày tối đa 62 ngày. */
export interface TaTimecardGridQuery {
  legalEntityId?: string;
  /** Gồm cả các đơn vị con. */
  orgUnitId?: string;
  /** Mã / tên nhân viên. */
  searchTerm?: string;
  fromDate: string;
  toDate: string;
  sortBy?: TaTimecardGridSortBy;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}

/**
 * Một ô của lưới: ngày công ĐÃ TÍNH của nhân viên. Mọi số là GIÁ TRỊ HIỆU LỰC (sửa tay đang hiệu lực nếu có, ngược lại
 * giá trị bộ tính công). Trường `null` ở server không có trong JSON → khai báo tuỳ chọn.
 */
export interface TaTimecardGridDay {
  id: string;
  /** "2026-12-04" hoặc "2026-12-04T00:00:00". */
  workDate: string;
  dayType: TaDayType;
  holidayName?: string | null;
  shiftName?: string | null;
  firstIn?: string | null;
  lastOut?: string | null;
  calculationStatus?: TaCalculationStatus | (string & {}) | null;
  /** Có ít nhất một giá trị đang được sửa tay. */
  hasOverride: boolean;
  hasOverlapConflict: boolean;
  hasOutOfZoneLog: boolean;
  workingMinutes: number;
  lateMinutes: number;
  earlyMinutes: number;
  /** Tổng 10 mức OT (không gồm OT nghỉ bù). */
  otMinutes: number;
  workingCardCount: number;
  leavePaidCardCount: number;
  leaveUnpaidCardCount: number;
  leaveSocialInsuranceCardCount: number;
  missionCardCount: number;
  absentCardCount: number;
  /** Công lễ — cột riêng, đồng thời đã nằm trong `recognizedCardCount`. */
  holidayCardCount: number;
  /** Công được hưởng = công làm + phép có lương + công tác + công lễ. */
  recognizedCardCount: number;
}

/** Một dòng của lưới: một nhân viên, các ngày đã tính trong khoảng (có thể thiếu ngày) và tổng theo nhân viên. */
export interface TaTimecardGridRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  orgUnitId: string | null;
  orgUnitName: string | null;
  jobTitle: string | null;
  dayCount: number;
  totalWorkingCardCount: number;
  totalLeavePaidCardCount: number;
  totalLeaveUnpaidCardCount: number;
  totalLeaveSocialInsuranceCardCount: number;
  totalMissionCardCount: number;
  totalAbsentCardCount: number;
  totalHolidayCardCount: number;
  totalRecognizedCardCount: number;
  totalLateMinutes: number;
  totalEarlyMinutes: number;
  totalOtMinutes: number;
  totalOtCompOffMinutes: number;
  totalNightMinutes: number;
  /** Số ngày có trạng thái tính công cần xem lại. */
  issueDayCount: number;
  days: TaTimecardGridDay[];
}

// ------------------------------------------------------------------ Chi tiết một ngày công — T16

/** Giá trị hiệu lực của một ngày công: sửa tay đang hiệu lực, không có thì giá trị bộ tính công. */
export interface TaTimecardEffectiveValues {
  workingMinutes: number;
  nonOtMinutes: number;
  leaveMinutes: number;
  paidLeaveMinutes: number;
  unpaidLeaveMinutes: number;
  socialInsuranceLeaveMinutes: number;
  missionMinutes: number;
  absentMinutes: number;
  nightMinutes: number;
  nightNonOtMinutes: number;
  calculatedLateMinutes: number;
  calculatedEarlyMinutes: number;
  ot1Minutes: number;
  ot2Minutes: number;
  ot3Minutes: number;
  ot4Minutes: number;
  ot5Minutes: number;
  ot6Minutes: number;
  ot7Minutes: number;
  ot8Minutes: number;
  ot9Minutes: number;
  ot10Minutes: number;
  totalOtMinutes: number;
  otCompOffMinutes: number;
  workingCardCount: number;
  leavePaidCardCount: number;
  leaveUnpaidCardCount: number;
  leaveSocialInsuranceCardCount: number;
  missionCardCount: number;
  absentCardCount: number;
  holidayCardCount: number;
  recognizedCardCount: number;
}

/** Một giá trị đang được sửa tay. `fieldName` = tên cột kiểu PascalCase của server ("WorkingCardCount"). */
export interface TaTimecardDayOverride {
  id: string;
  fieldName: string;
  overrideValue: number;
  reason: string;
  createdByUserId: string;
  createdByName: string | null;
  createdAtUtc: string;
}

/** Lượt tính đã ghi dòng ngày công (chỉ có trong phần debug). */
export interface TaTimecardDayRun {
  id: string;
  trigger: TaCalcTrigger;
  status: TaCalcRunStatus;
  fromDate: string;
  toDate: string;
  employeeCount: number;
  dayRowCount: number;
  startedAtUtc: string | null;
  finishedAtUtc: string | null;
  durationMs: number | null;
  requestedByUserId: string | null;
  requestedByName: string | null;
}

/** Phần debug — server chỉ trả khi gọi `debug=true` và có quyền ta.timecard.manage tại pháp nhân của ngày. */
export interface TaTimecardDayDebug {
  debugNote: string | null;
  run: TaTimecardDayRun | null;
}

/** Dòng ngày công của bộ tính công kèm thông tin nhân viên. */
export interface TaTimecardDayDetailRow extends TaTimecardDay {
  employeeCode: string;
  employeeName: string | null;
  legalEntityName: string | null;
  orgUnitName: string | null;
}

/** GET /ta/timecards/{employeeId}/{date}: `day` = giá trị bộ tính công (không kèm ghi chú debug), `effective` = giá trị hiệu lực. */
export interface TaTimecardDayDetail {
  day: TaTimecardDayDetailRow;
  effective: TaTimecardEffectiveValues;
  overrides: TaTimecardDayOverride[];
  debug: TaTimecardDayDebug | null;
}

// ------------------------------------------------------------------ Tính lại nền + danh sách lần chạy — T17

/** Phạm vi một lần tính lại nền: danh sách nhân viên, một đơn vị (kèm đơn vị con) hoặc cả pháp nhân. */
export type TaCalcRunScopeKind = 'Employees' | 'OrgUnit' | 'LegalEntity';

/** POST /ta/timecards/runs — trả ngay lần chạy ở trạng thái Queued. Chọn `employeeIds` HOẶC `orgUnitId` (hoặc không cái nào). */
export interface StartTaCalcRunRequest {
  legalEntityId: string;
  employeeIds?: string[] | null;
  orgUnitId?: string | null;
  fromDate: string;
  toDate: string;
}

/** GET /ta/timecards/runs — mới nhất trước; chỉ gồm lần chạy của pháp nhân người dùng được tính lại. */
export interface TaCalcRunQuery {
  legalEntityId?: string;
  status?: TaCalcRunStatus;
  trigger?: TaCalcTrigger;
  pageNumber: number;
  pageSize: number;
}

export interface TaCalcRunListItem {
  id: string;
  trigger: TaCalcTrigger;
  status: TaCalcRunStatus;
  legalEntityId: string;
  legalEntityName: string | null;
  fromDate: string;
  toDate: string;
  scopeKind: TaCalcRunScopeKind;
  scopeEmployeeCount: number | null;
  scopeOrgUnitId: string | null;
  scopeOrgUnitName: string | null;
  /** Đã tính và lưu tới lúc này (tăng sau mỗi lô 200 nhân viên khi đang chạy). */
  employeeCount: number;
  dayRowCount: number;
  createdAtUtc: string;
  startedAtUtc: string | null;
  finishedAtUtc: string | null;
  durationMs: number | null;
  /** null = lần chạy của hệ thống (đêm / sự kiện), chạy dưới tài khoản dịch vụ tính công. */
  requestedByUserId: string | null;
  requestedByName: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  failedBatch: number | null;
  batchCount: number | null;
}

// ------------------------------------------------------------------ Sửa tay — T32

/** PUT /ta/timecards/{dayId}/overrides — `fieldName` = tên cột PascalCase, `rowVersionBase64` = phiên bản ngày công đang xem. */
export interface SetTaTimecardOverrideRequest {
  fieldName: string;
  value: number;
  reason: string;
  rowVersionBase64: string;
}

export interface TaTimecardOverrideResult {
  timecardDayId: string;
  overrideId: string | null;
}
