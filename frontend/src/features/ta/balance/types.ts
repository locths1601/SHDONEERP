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

// ---------------------------------------------------------------- Sổ nghỉ bù (T26) — mọi số tính bằng PHÚT (đã nhân hệ số mức OT)

export type TaCompOffSortBy =
  | 'EmployeeCode'
  | 'EmployeeName'
  | 'LegalEntityName'
  | 'OrgUnitName'
  | 'EarnedMinutes'
  | 'UsedMinutes'
  | 'AdjustedMinutes'
  | 'BalanceMinutes'
  | 'PendingMinutes'
  | 'AvailableMinutes'
  | 'ExpiringSoonMinutes'
  | 'NextExpireDate';

export interface TaCompOffBalanceQuery {
  legalEntityId?: string;
  orgUnitId?: string;
  searchTerm?: string;
  /** Chỉ nhân viên có phút sắp hết hạn hoặc đã quá hạn. */
  expiringOnly?: boolean;
  sortBy?: TaCompOffSortBy;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber?: number;
  pageSize?: number;
}

/** Tổng sổ nghỉ bù của một nhân viên tại hôm nay. */
export interface TaCompOffBalanceRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  employeeStatus: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  orgUnitId: string | null;
  orgUnitName: string | null;
  /** Σ phút OT bù đã nhân hệ số. */
  earnedMinutes: number;
  /** Σ phút đã dùng qua đơn nghỉ bù đã vào sổ (số dương). */
  usedMinutes: number;
  /** Σ điều chỉnh của HR (+ / −). */
  adjustedMinutes: number;
  /** Số dư = Σ mọi dòng sổ. */
  balanceMinutes: number;
  /** Đơn nghỉ bù chờ duyệt, hoặc đã duyệt mà tính công chưa ghi vào sổ. */
  pendingMinutes: number;
  /** Còn xin được = số dư − giữ chỗ. */
  availableMinutes: number;
  expiringSoonMinutes: number;
  /** Phút quá hạn — v1 chỉ cảnh báo, không tự trừ. */
  expiredMinutes: number;
  nextExpireDate: string | null;
}

export type TaCompOffSourceType = 'Ot' | 'LeaveUse' | 'Adjust' | 'Expire';
export type TaCompOffExpiryState = 'Expired' | 'ExpiringSoon';

export interface TaCompOffEntry {
  id: string;
  employeeId: string;
  legalEntityId: string;
  entryDate: string;
  minutes: number;
  sourceType: TaCompOffSourceType;
  sourceId: string | null;
  leaveTypeName: string | null;
  expireDate: string | null;
  /** Phần còn lại của dòng cộng (dùng trước hết hạn trước). */
  remainingMinutes: number;
  expiryState: TaCompOffExpiryState | null;
  note: string | null;
  createdByUserId: string | null;
  createdByName: string | null;
  createdAtUtc: string;
  updatedAtUtc: string | null;
}

export interface TaCompOffLedger {
  summary: TaCompOffBalanceRow;
  entries: TaCompOffEntry[];
}

export interface CreateTaCompOffAdjustmentPayload {
  employeeId: string;
  /** Khác 0; âm = trừ bớt. */
  minutes: number;
  /** yyyy-MM-dd; bỏ trống = hôm nay. */
  entryDate?: string | null;
  note: string;
}
