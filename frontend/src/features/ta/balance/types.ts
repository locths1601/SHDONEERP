/** Kiểu dữ liệu của khu vực Quỹ phép (T21) — khớp DTO backend `TaBalanceDtos.cs`. Mọi số ngày tính bằng NGÀY. */

export type TaBalanceSortBy =
  | 'EmployeeCode'
  | 'EmployeeName'
  | 'LegalEntityName'
  | 'OrgUnitName'
  | 'LeaveTypeName'
  | 'EntitledDays'
  | 'AvailableDays'
  | 'UsedDays'
  | 'PendingDays'
  | 'RemainingDays';

export interface TaLeaveBalanceQuery {
  legalEntityId?: string;
  orgUnitId?: string;
  leaveTypeId?: string;
  year?: number;
  searchTerm?: string;
  sortBy?: TaBalanceSortBy;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber?: number;
  pageSize?: number;
}

/** Quỹ của một nhân viên × một loại nghỉ có trừ quỹ × một năm. */
export interface TaLeaveBalanceRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  employeeStatus: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  orgUnitId: string | null;
  orgUnitName: string | null;
  leaveTypeId: string;
  leaveTypeCode: string;
  leaveTypeName: string;
  year: number;
  /** Tổng quỹ khai báo cho cả năm. */
  entitledDays: number;
  /** Phần quỹ đã tới tháng dùng được (dòng theo tháng chỉ dùng từ tháng đó). */
  availableDays: number;
  /** Ngày nghỉ của đơn đã duyệt. */
  usedDays: number;
  /** Ngày nghỉ của đơn đang chờ duyệt — đang giữ chỗ. */
  pendingDays: number;
  /** Số ngày còn xin thêm được lúc này. */
  remainingDays: number;
}

export interface TaLeaveEntitlement {
  id: string;
  employeeId: string;
  legalEntityId: string;
  leaveTypeId: string;
  year: number;
  /** null = cấp cho cả năm. */
  month: number | null;
  days: number;
  note: string | null;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  rowVersionBase64: string;
}

export interface CreateTaLeaveEntitlementPayload {
  employeeId: string;
  leaveTypeId: string;
  year: number;
  month: number | null;
  days: number;
  note: string | null;
}

export interface UpdateTaLeaveEntitlementPayload {
  days: number;
  note: string | null;
  rowVersionBase64: string;
}

/** Loại nghỉ có trừ quỹ trong phạm vi người dùng được xem. */
export interface TaBalanceLeaveType {
  id: string;
  legalEntityId: string | null;
  legalEntityName: string | null;
  code: string;
  name: string;
  isActive: boolean;
}

/** Bộ (nhân viên, loại nghỉ, năm) đang mở trong ngăn kéo khai báo quỹ. */
export interface EntitlementTarget {
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  leaveTypeId: string;
  leaveTypeName: string;
  year: number;
}

// ---------------------------------------------------------------- Nhập từ Excel

export type TaEntitlementImportAction = 'Create' | 'Update';

export interface TaEntitlementImportRow {
  rowNumber: number;
  employeeCode: string;
  employeeId: string | null;
  employeeName: string | null;
  legalEntityId: string | null;
  legalEntityName: string | null;
  leaveTypeCode: string;
  leaveTypeId: string | null;
  leaveTypeName: string | null;
  yearText: string;
  monthText: string;
  daysText: string;
  year: number | null;
  month: number | null;
  days: number | null;
  note: string | null;
  action: TaEntitlementImportAction | null;
  currentDays: number | null;
  errors: string[];
  isValid: boolean;
}

export interface TaEntitlementImportPreview {
  fileName: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  toCreate: number;
  toUpdate: number;
  employeeCount: number;
  canCommit: boolean;
  rows: TaEntitlementImportRow[];
}

export interface TaEntitlementImportCommitResult {
  created: number;
  updated: number;
  employeeCount: number;
}
