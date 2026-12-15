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
  /** true = chỉ log ngoài vị trí. */
  isOutOfZone?: boolean;
  sortBy?: TaLogSortBy;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}

/** GET /ta/logs/export (T09): cùng bộ lọc với danh sách, không phân trang / sắp xếp. Khoảng ngày bắt buộc — tên tệp mang nó. */
export type TaAttendanceLogExportQuery = Omit<TaAttendanceLogQuery, 'sortBy' | 'sortOrder' | 'pageNumber' | 'pageSize' | 'fromDate' | 'toDate'> & {
  fromDate: string;
  toDate: string;
};

/** POST /ta/logs. `logTime` = giờ địa phương không kèm múi giờ, "yyyy-MM-ddTHH:mm:00". */
export interface AddTaManualLogRequest {
  employeeId: string;
  logTime: string;
}

/** POST /ta/logs/{id}/void. */
export interface VoidTaAttendanceLogRequest {
  reason: string;
}

// ---------------------------------------------------------------- Nhập log từ tệp (T06)

/** Kết quả của một dòng trong tệp log. Chỉ `Accepted` thành log; các kết quả khác bị bỏ qua, không làm hỏng cả tệp. */
export type TaLogImportRowResult = 'Accepted' | 'Duplicate' | 'UnknownCode' | 'OutsideEmployment' | 'Invalid' | 'PeriodLocked';

export interface TaLogImportRow {
  /** Số dòng trong tệp (dòng 1 là tiêu đề). */
  rowNumber: number;
  /** Mã trên máy chấm công đúng như trong tệp. */
  attendanceCode: string;
  /** Nội dung ô thời gian đúng như trong tệp. */
  timeText: string;
  /** Giờ địa phương tới phút, không kèm múi giờ; null khi không đọc được. Không đưa qua `new Date()`. */
  logTime: string | null;
  employeeId: string | null;
  employeeCode: string | null;
  employeeName: string | null;
  result: TaLogImportRowResult;
  /** Lý do bị bỏ qua; null với dòng được nhận. */
  message: string | null;
}

export interface TaLogImportCounts {
  totalRows: number;
  acceptedRows: number;
  duplicateRows: number;
  unknownCodeRows: number;
  outsideEmploymentRows: number;
  invalidRows: number;
  /** Dòng có ngày thuộc kỳ công đã khóa (T31) — log không được thêm vào kỳ đã khóa. */
  periodLockedRows: number;
  rejectedRows: number;
}

/** POST /ta/logs/import/preview — không ghi gì. */
export interface TaLogImportPreview extends TaLogImportCounts {
  fileName: string;
  legalEntityId: string;
  legalEntityName: string | null;
  employeeCount: number;
  fromDate: string | null;
  toDate: string | null;
  canCommit: boolean;
  rows: TaLogImportRow[];
}

/** POST /ta/logs/import/commit — một đợt nhập và số dòng đã thành log / bị bỏ qua. */
export interface TaLogImportCommitResult extends TaLogImportCounts {
  batchId: string;
  employeeCount: number;
  fromDate: string | null;
  toDate: string | null;
}

/** Một dòng bị bỏ qua được lưu lại trong đợt nhập (`errorsJson`, tối đa 100 dòng mỗi đợt). */
export interface TaLogImportBatchError {
  row: number;
  code: string;
  time: string;
  result: TaLogImportRowResult;
  message: string | null;
}

/** Một dòng của tab "Lịch sử nhập" (GET /ta/logs/import/batches). */
export interface TaLogImportBatchRow {
  id: string;
  legalEntityId: string;
  legalEntityName: string | null;
  fileName: string;
  totalRows: number;
  acceptedRows: number;
  rejectedRows: number;
  status: 'Committed' | 'RolledBack';
  /** JSON mảng `TaLogImportBatchError`; null khi không dòng nào bị bỏ qua. */
  errorsJson: string | null;
  createdByUserId: string;
  createdByName: string | null;
  createdAtUtc: string;
}

export type TaLogImportBatchSortBy = 'CreatedAtUtc' | 'FileName' | 'LegalEntityName' | 'TotalRows' | 'AcceptedRows' | 'RejectedRows';

export interface TaLogImportBatchQuery {
  legalEntityId?: string;
  sortBy?: TaLogImportBatchSortBy;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}

// ---------------------------------------------------------------- "Công của tôi" + chấm công web (T07)

/** GET /me/ta/attendance. Cả hai ngày hoặc không ngày nào (= tháng hiện tại); tối đa 62 ngày. Không có mã nhân viên. */
export interface MyTaAttendanceQuery {
  /** "yyyy-MM-dd", tính cả hai đầu. */
  fromDate?: string;
  toDate?: string;
}

/** Nhân viên gắn với tài khoản đăng nhập + công tắc của hồ sơ chấm công. */
export interface MyTaAttendanceEmployee {
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  /** Chưa có hồ sơ chấm công = không được chấm trên web. */
  hasProfile: boolean;
  webCheckInAllowed: boolean;
  isAttendanceExempt: boolean;
}

/** Một ngày: lịch đã resolve + công đã tính (giá trị hiệu lực, sau sửa tay) nếu ngày đã được tính. */
export interface MyTaAttendanceDay {
  /** "2026-12-01T00:00:00". */
  workDate: string;
  hasEmployment: boolean;
  /** null = chưa có lịch. */
  dayType: 'Workday' | 'Weekend' | 'Holiday' | null;
  shiftCode: string | null;
  shiftName: string | null;
  startOffsetMinutes: number | null;
  endOffsetMinutes: number | null;
  holidayName: string | null;
  isCompensatoryWorkingDay: boolean;
  isCalculated: boolean;
  calculationStatus: string | null;
  /** Giờ địa phương không múi giờ. */
  firstIn: string | null;
  lastOut: string | null;
  recognizedCardCount: number | null;
  lateMinutes: number | null;
  earlyMinutes: number | null;
}

export interface MyTaAttendanceLog {
  id: string;
  /** Giờ địa phương của pháp nhân, tới phút, KHÔNG kèm múi giờ. Không đưa qua `new Date()`. */
  logTime: string;
  source: TaLogSource;
  status: TaLogStatus;
  isOutOfZone: boolean;
  deviceName: string | null;
  voidReason: string | null;
}

export interface MyTaAttendance {
  /** Hôm nay theo giờ của pháp nhân, "yyyy-MM-dd" — không lấy từ đồng hồ trình duyệt. */
  today: string;
  /** Giờ địa phương của pháp nhân lúc đọc, "yyyy-MM-ddTHH:mm:00". */
  now: string;
  fromDate: string;
  toDate: string;
  /** null = tài khoản chưa gắn hồ sơ nhân sự. */
  employee: MyTaAttendanceEmployee | null;
  days: MyTaAttendanceDay[];
  /** Kể cả log đã hủy, giờ tăng dần. */
  logs: MyTaAttendanceLog[];
}

/** POST /me/ta/check-in — không có thân request. */
export interface TaWebCheckInResult {
  logId: string;
  logTime: string;
}

// ---------------------------------------------------------------- Thiết bị chấm công (T08)

/** Một thiết bị (GET /ta/logs/devices). Không bao giờ chứa khóa API hay hash của khóa — chỉ biết đã có khóa hay chưa. */
export interface TaDeviceRow {
  id: string;
  legalEntityId: string;
  legalEntityName: string | null;
  branchId: string | null;
  branchName: string | null;
  serial: string;
  name: string;
  hasApiKey: boolean;
  /** Lần cuối thiết bị đẩy log (UTC); null = chưa đẩy lần nào. */
  lastSeenAtUtc: string | null;
  isActive: boolean;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  rowVersionBase64: string | null;
}

export type TaDeviceSortBy = 'Name' | 'Serial' | 'LegalEntityName' | 'BranchName' | 'LastSeenAtUtc' | 'IsActive' | 'CreatedAtUtc';

export interface TaDeviceQuery {
  legalEntityId?: string;
  /** Tên hoặc số sê-ri. */
  searchTerm?: string;
  /** Bỏ trống = mọi trạng thái. */
  isActive?: boolean;
  sortBy?: TaDeviceSortBy;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}

/** POST /ta/logs/devices. Pháp nhân không đổi được sau khi tạo. */
export interface CreateTaDeviceRequest {
  legalEntityId: string;
  branchId: string | null;
  serial: string;
  name: string;
}

/** PUT /ta/logs/devices/{id}. Không đụng tới khóa. */
export interface UpdateTaDeviceRequest {
  branchId: string | null;
  serial: string;
  name: string;
  rowVersionBase64: string | null;
}

/** POST /ta/logs/devices/{id}/status. */
export interface SetTaDeviceActiveRequest {
  isActive: boolean;
  rowVersionBase64: string | null;
}

/**
 * Khóa vừa cấp — máy chủ trả về DUY NHẤT một lần (tạo thiết bị / tạo lại khóa) và không lưu khóa gốc. Chỉ giữ trong state của
 * hộp thoại hiện khóa; không đưa vào cache của TanStack Query, URL hay localStorage.
 */
export interface TaDeviceKeyIssued {
  deviceId: string;
  apiKey: string;
  /** Header máy gửi khóa: "X-Device-Key". */
  headerName: string;
}
