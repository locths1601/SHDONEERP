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
