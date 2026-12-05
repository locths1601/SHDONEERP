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
