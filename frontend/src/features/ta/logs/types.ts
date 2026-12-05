/** Kiểu của khu vực Log chấm công (TA-2). */

/** Một dòng của tab "Hồ sơ chấm công": một nhân viên kèm hồ sơ chấm công nếu đã có (GET /ta/logs/profiles). */
export interface TaEmployeeTimeProfileRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  /** Trạng thái hồ sơ nhân sự: Active | Probation | OnLeave | Resigned. */
  employeeStatus: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  orgUnitId: string | null;
  orgUnitName: string | null;
  jobTitle: string | null;
  /** null = nhân viên chưa có hồ sơ chấm công (lần lưu đầu tiên sẽ tạo). */
  profileId: string | null;
  /** Mã của nhân viên trên máy chấm công. */
  attendanceCode: string | null;
  mobileCheckInAllowed: boolean;
  webCheckInAllowed: boolean;
  isAttendanceExempt: boolean;
  updatedAtUtc: string | null;
  rowVersionBase64: string | null;
}

export type TaProfileSortBy =
  | 'EmployeeCode'
  | 'EmployeeName'
  | 'LegalEntityName'
  | 'OrgUnitName'
  | 'AttendanceCode'
  | 'WebCheckInAllowed'
  | 'MobileCheckInAllowed'
  | 'IsAttendanceExempt';

export interface TaEmployeeTimeProfileQuery {
  legalEntityId?: string;
  /** Lọc theo đơn vị, gồm cả đơn vị con. */
  orgUnitId?: string;
  searchTerm?: string;
  sortBy?: TaProfileSortBy;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}

/** PUT /ta/logs/profiles/{employeeId}. `rowVersionBase64` = null khi nhân viên chưa có hồ sơ. */
export interface SaveTaEmployeeTimeProfileRequest {
  attendanceCode: string | null;
  webCheckInAllowed: boolean;
  mobileCheckInAllowed: boolean;
  isAttendanceExempt: boolean;
  rowVersionBase64: string | null;
}

// ---------------------------------------------------------------- Log chấm công (T05)

/** Nguồn của log. `Manual` = HR nhập tay (Q-LOGSRC). */
export type TaLogSource = 'Device' | 'Mobile' | 'Web' | 'Import' | 'Explanation' | 'Manual';

/** Log không bao giờ bị xóa: bỏ một log là chuyển nó sang `Voided` kèm lý do. */
export type TaLogStatus = 'Active' | 'Voided';

/** Một dòng của tab "Log chấm công" (GET /ta/logs). */
export interface TaAttendanceLogRow {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  /** Giờ địa phương của pháp nhân, tới phút, KHÔNG kèm múi giờ: "2026-12-01T08:03:00". Không đưa qua `new Date()`. */
  logTime: string;
  source: TaLogSource;
  deviceId: string | null;
  deviceName: string | null;
  isOutOfZone: boolean;
  status: TaLogStatus;
  voidReason: string | null;
  voidedAtUtc: string | null;
  voidedByUserId: string | null;
  voidedByName: string | null;
  createdByUserId: string | null;
  createdByName: string | null;
  createdAtUtc: string;
}

export type TaLogSortBy = 'LogTime' | 'EmployeeCode' | 'EmployeeName' | 'LegalEntityName' | 'Source' | 'Status' | 'CreatedAtUtc';

export interface TaAttendanceLogQuery {
  legalEntityId?: string;
  employeeId?: string;
  /** "yyyy-MM-dd", tính cả hai đầu. */
  fromDate?: string;
  toDate?: string;
  source?: TaLogSource;
  status?: TaLogStatus;
  /** true = chỉ log ngoài vùng. */
  isOutOfZone?: boolean;
  sortBy?: TaLogSortBy;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}

/** POST /ta/logs. `logTime` = giờ địa phương không kèm múi giờ, "yyyy-MM-ddTHH:mm:00". */
export interface AddTaManualLogRequest {
  employeeId: string;
  logTime: string;
}

/** POST /ta/logs/{id}/void. */
export interface VoidTaAttendanceLogRequest {
  reason: string;
}
