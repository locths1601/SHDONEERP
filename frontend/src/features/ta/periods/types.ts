/** Trạng thái kỳ công (CK_Ta_TimecardPeriods_Status, spec §5.1). */
export type TaPeriodStatus = 'Open' | 'EmployeeConfirming' | 'ManagerApproving' | 'Locked';

/** Một kỳ công (GET /ta/periods, /ta/periods/{id}). Ngày dạng "yyyy-MM-ddT00:00:00". */
export interface TaPeriod {
  id: string;
  legalEntityId: string;
  legalEntityName: string;
  code: string;
  fromDate: string;
  toDate: string;
  dayCount: number;
  status: TaPeriodStatus;
  confirmationDueDate?: string | null;
  lockedAtUtc?: string | null;
  lockedByUserId?: string | null;
  lockedByName?: string | null;
  reopenReason?: string | null;
  /** Số ngày công đã gắn vào kỳ (chưa xoá mềm) và số nhân viên có các ngày đó. */
  timecardDayCount: number;
  employeeCount: number;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
  rowVersionBase64: string;
}

export type TaPeriodSortBy = 'Code' | 'FromDate' | 'Status' | 'LegalEntityName';

export interface TaPeriodQuery {
  legalEntityId?: string;
  status?: TaPeriodStatus;
  year?: number;
  searchTerm?: string;
  sortBy?: TaPeriodSortBy;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber: number;
  pageSize: number;
}

/** Kỳ đề xuất cho form tạo (GET /ta/periods/proposal). */
export interface TaPeriodProposal {
  legalEntityId: string;
  code: string;
  fromDate: string;
  toDate: string;
  periodStartDay: number;
}

export interface CreateTaPeriodPayload {
  legalEntityId: string;
  code: string;
  /** "yyyy-MM-dd". */
  fromDate: string;
  toDate: string;
}

export interface TaPeriodCreated {
  id: string;
  /** Ngày công đã tính trước khi có kỳ, vừa được gắn vào kỳ. */
  linkedDayCount: number;
}

export interface TransitionTaPeriodPayload {
  toStatus: TaPeriodStatus;
  reason?: string;
  rowVersionBase64: string;
}

// ---------------------------------------------------------------- Bảng công đơn vị (T35)

/** Trạng thái duyệt bảng công của một đơn vị (Ta_TimecardApprovals.Status). */
export type TaUnitApprovalStatus = 'Pending' | 'InProgress' | 'Approved' | 'Rejected';

/** Một đơn vị duyệt của kỳ (GET /ta/periods/{id}/approvals, /me/ta/timecard-approvals). Ngày dạng "yyyy-MM-ddT00:00:00". */
export interface TaPeriodApproval {
  id: string;
  periodId: string;
  periodCode: string;
  periodFromDate: string;
  periodToDate: string;
  periodStatus: TaPeriodStatus;
  legalEntityId: string;
  legalEntityName: string;
  orgUnitId: string;
  orgUnitCode: string;
  orgUnitName: string;
  parentOrgUnitName?: string | null;
  status: TaUnitApprovalStatus;
  currentStep?: string | null;
  /** Người được giao duyệt; trống = chưa có trưởng đơn vị → người có quyền duyệt bảng công (HR) duyệt. */
  assignedUserId?: string | null;
  assignedUserName?: string | null;
  assignedToMe: boolean;
  employeeCount: number;
  /** Số lần đã quay về chờ duyệt vì dữ liệu công của đơn vị thay đổi. */
  resetCount: number;
  comment?: string | null;
  approvedAtUtc?: string | null;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
  rowVersionBase64: string;
}

/** Tổng công trong kỳ của một nhân viên thuộc đơn vị duyệt (GET /me/ta/timecard-approvals/{id}/employees). */
export interface TaPeriodApprovalEmployee {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  userId?: string | null;
  dayCount: number;
  recognizedCardCount: number;
  workingCardCount: number;
  leavePaidCardCount: number;
  leaveUnpaidCardCount: number;
  absentCardCount: number;
  holidayCardCount: number;
  lateMinutes: number;
  earlyMinutes: number;
  otApprovedMinutes: number;
}

export interface TaPeriodApprovalDecisionPayload {
  /** Bắt buộc khi từ chối. */
  comment?: string | null;
  rowVersionBase64: string;
}

export interface TaPeriodApprovalSyncResult {
  createdApprovalCount: number;
  addedEmployeeCount: number;
  resetApprovalCount: number;
  employeesWithoutUnitCount: number;
}

// ---------------------------------------------------------------- Xác nhận công của nhân viên (T34)

/** Trạng thái xác nhận công (Ta_TimecardConfirmations.Status). */
export type TaConfirmationStatus = 'Pending' | 'Confirmed' | 'AutoConfirmed' | 'Disputed' | 'Resolved';

/** Tiến độ xác nhận của một kỳ (GET /ta/periods/{id}/confirmations/summary). */
export interface TaPeriodConfirmationSummary {
  periodId: string;
  legalEntityId: string;
  periodCode: string;
  periodStatus: TaPeriodStatus;
  confirmationDueDate?: string | null;
  totalCount: number;
  pendingCount: number;
  confirmedCount: number;
  autoConfirmedCount: number;
  disputedCount: number;
  resolvedCount: number;
  /** Nhân viên có ngày công trong kỳ nhưng chưa có dòng xác nhận (ngày công có sau khi mở xác nhận). */
  employeesWithoutConfirmationCount: number;
}

/** Một dòng xác nhận phía HR (GET /ta/periods/{id}/confirmations). */
export interface TaPeriodConfirmation {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  /** Trống = nhân viên không có tài khoản đăng nhập (tự xác nhận khi đến hạn). */
  employeeUserId?: string | null;
  status: TaConfirmationStatus;
  /** "yyyy-MM-dd". */
  disputedDates: string[];
  comment?: string | null;
  respondedAtUtc?: string | null;
  resolvedByUserId?: string | null;
  resolvedByName?: string | null;
  resolvedAtUtc?: string | null;
  resolutionNote?: string | null;
  rowVersionBase64: string;
}

export interface TaPeriodConfirmationQuery {
  status?: TaConfirmationStatus;
  searchTerm?: string;
  pageNumber: number;
  pageSize: number;
}

/** Xác nhận công của chính người đăng nhập (GET /me/ta/periods/confirmations). */
export interface TaMyConfirmation {
  id: string;
  periodId: string;
  periodCode: string;
  legalEntityId: string;
  legalEntityName: string;
  fromDate: string;
  toDate: string;
  periodStatus: TaPeriodStatus;
  confirmationDueDate?: string | null;
  employeeId: string;
  status: TaConfirmationStatus;
  disputedDates: string[];
  comment?: string | null;
  respondedAtUtc?: string | null;
  resolvedAtUtc?: string | null;
  resolutionNote?: string | null;
  /** Còn trả lời được (kỳ đang chờ nhân viên xác nhận, dòng còn chờ, chưa quá hạn). */
  canRespond: boolean;
}

export interface DisputeTimecardPayload {
  /** "yyyy-MM-dd". */
  dates: string[];
  comment: string;
}

export interface ResolveConfirmationPayload {
  resolutionNote: string;
  rowVersionBase64: string;
}
