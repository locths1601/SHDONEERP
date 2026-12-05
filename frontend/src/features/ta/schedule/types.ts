/**
 * Chấm công — khu vực Lịch làm việc: gán lịch, đổi ca theo ngày, lịch đã resolve, bảng phân ca.
 * Khớp với backend: api/v1/ta/schedule/* (TaScheduleDtos.cs).
 */
import type { TaDayType } from '../shared';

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

/** Kết quả của một lô ghi đổi ca: một nhân viên không bị tách ra hai lô; lô bị tranh chấp thì không lưu (T37). */
export interface TaOverrideWriteChunk {
  /** Thứ tự lô, từ 1. */
  index: number;
  employeeIds: string[];
  /** Số ngày (nhân viên × ngày) của lô. */
  days: number;
  created: number;
  updated: number;
  saved: boolean;
  errorCode?: string | null;
  errorMessage?: string | null;
}

/**
 * Kết quả ghi đổi ca hàng loạt (màn hình và nhập Excel). `created` / `updated` chỉ tính các lô đã lưu;
 * `failed` = số ngày thuộc các lô không lưu được (không có hoặc 0 = mọi ngày đã lưu).
 */
export interface TaOverrideWriteResult {
  created: number;
  updated: number;
  failed?: number;
  chunks?: TaOverrideWriteChunk[];
}

export type BulkUpsertTaDailyOverridesResult = TaOverrideWriteResult;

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
  /** Chỉ các nhân viên này (T40; tối đa 100 id mỗi lần — lưới nhập gửi từng nhóm 50). Phạm vi quyền vẫn áp dụng. */
  employeeIds?: string[];
  fromDate: string;
  toDate: string;
  sortBy?: 'EmployeeCode' | 'EmployeeName' | 'OrgUnitName';
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}

// ------------------------------------------------------------------ Nhập đổi ca từ Excel (TaScheduleImportDtos.cs)

/** Việc sẽ làm với một dòng hợp lệ: thêm đổi ca mới hoặc ghi đè đổi ca đang có của ngày đó. */
export type TaOverrideImportAction = 'Create' | 'Update';

export interface TaOverrideImportRow {
  /** Số dòng trong tệp (dòng 1 là tiêu đề). */
  rowNumber: number;
  employeeCode: string;
  employeeId?: string | null;
  employeeName?: string | null;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  /** Nội dung ô ngày đúng như trong tệp. */
  dateText: string;
  workDate?: string | null;
  patternCode: string;
  dailyPatternId?: string | null;
  dailyPatternName?: string | null;
  /** Mã ca của mẫu ngày; trống = ngày nghỉ. */
  shiftCode?: string | null;
  reason?: string | null;
  action?: TaOverrideImportAction | null;
  /** Mẫu ngày và nguồn của đổi ca đang có ở ngày này (khi `action` = 'Update'). */
  currentPatternCode?: string | null;
  currentSource?: TaOverrideSource | null;
  errors: string[];
  isValid: boolean;
}

/** Kết quả xem trước tệp nhập đổi ca. Chỉ lưu được khi `canCommit` (không còn dòng lỗi). */
export interface TaOverrideImportPreview {
  fileName: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  toCreate: number;
  toUpdate: number;
  employeeCount: number;
  fromDate?: string | null;
  toDate?: string | null;
  canCommit: boolean;
  rows: TaOverrideImportRow[];
}

export interface TaOverrideImportCommitResult extends TaOverrideWriteResult {
  employeeCount: number;
  fromDate: string;
  toDate: string;
}

// ------------------------------------------------------------------ Nhập đổi ca bằng lưới (T39)

/** Một ô đã sửa của lưới nhập đổi ca: nhân viên × ngày ("yyyy-MM-dd") × mã mẫu ngày. */
export interface TaOverrideImportRowInput {
  employeeCode: string;
  workDate: string;
  patternCode: string;
  reason?: string | null;
}

/**
 * POST …/daily-overrides/import/rows/{preview|commit}. `rowNumber` của từng dòng kết quả = vị trí (đếm từ 0)
 * của dòng đó trong `rows`.
 */
export interface TaOverrideImportRowsRequest {
  rows: TaOverrideImportRowInput[];
}

/** Mẫu ngày người nhập được dùng (GET …/daily-overrides/import/patterns — cùng danh mục với file mẫu). */
export interface TaOverrideImportPattern {
  id: string;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  code: string;
  name: string;
  shiftCode?: string | null;
  shiftName?: string | null;
  startOffsetMinutes?: number | null;
  endOffsetMinutes?: number | null;
}
