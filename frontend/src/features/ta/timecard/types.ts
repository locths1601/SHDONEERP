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
