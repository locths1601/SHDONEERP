/** Kiểu của khu vực đơn từ TA (nhân duyệt dùng chung + đơn nghỉ) — khớp DTO ở `TaRequestsDtos.cs`. */

export type TaRequestStatus = 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Cancelled';

/** Loại đơn TA trong hộp chờ duyệt. */
export type TaRequestType = 'Leave' | 'Mission' | 'Ot' | 'LateEarly' | 'Explanation';

export type TaLeaveUnit = 'Day' | 'HalfDay' | 'Hour';
export type TaHalfDaySession = 'AM' | 'PM';

/** Đường gọi API: 'me' = tự phục vụ / người duyệt được giao (`/me/ta`), 'hr' = HR có quyền (`/ta/leave-requests`). */
export type TaRequestScope = 'me' | 'hr';

export interface TaLeaveRequestListItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  department: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  leaveTypeId: string;
  leaveTypeCode: string;
  leaveTypeName: string;
  payType: string | null;
  fromDate: string;
  toDate: string;
  unit: TaLeaveUnit | null;
  halfDaySession: TaHalfDaySession | null;
  totalMinutes: number;
  totalDays: number;
  reason: string | null;
  status: TaRequestStatus;
  submittedAtUtc: string | null;
  decidedAtUtc: string | null;
  decidedByUserId: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
  /** Người duyệt đang được giao (đơn chờ duyệt); null = người có quyền duyệt của pháp nhân. */
  approverUserId: string | null;
  approverName: string | null;
  createdAtUtc: string;
  rowVersionBase64: string | null;
}

export interface TaLeaveRequestInterval {
  workDate: string;
  unit: TaLeaveUnit;
  halfDaySession: TaHalfDaySession | null;
  startAt: string;
  endAt: string;
  minutes: number;
}

export interface TaRequestHistoryEntry {
  action: string;
  fromState: string | null;
  toState: string | null;
  actorUserId: string;
  actorName: string | null;
  comments: string | null;
  occurredAtUtc: string;
}

export interface TaLeaveRequestDetail extends TaLeaveRequestListItem {
  createdByUserId: string | null;
  createdByName: string | null;
  attachmentCount: number;
  isMine: boolean;
  canDecide: boolean;
  canHrCancel: boolean;
  canHrSubmit: boolean;
  intervals: TaLeaveRequestInterval[];
  history: TaRequestHistoryEntry[];
}

export interface TaLeaveTypeOption {
  id: string;
  code: string;
  name: string;
  payType: string;
  allowDay: boolean;
  allowHalfDay: boolean;
  allowHour: boolean;
  requiresAttachment: boolean;
  maxDaysPerRequest: number | null;
}

export interface TaRequestInboxItem {
  requestType: TaRequestType;
  requestId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  department: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  title: string | null;
  fromDate: string;
  toDate: string;
  totalDays: number | null;
  totalMinutes: number | null;
  reason: string | null;
  submittedAtUtc: string | null;
  assignedToMe: boolean;
  rowVersionBase64: string | null;
}

export interface TaRequestAttachment {
  documentId: string;
  fileName: string;
  fileSizeBytes: number;
}

/** Nội dung đơn nghỉ nhân viên tự lập — không có mã nhân viên (backend lấy từ tài khoản đăng nhập). */
export interface CreateMyLeaveRequestPayload {
  leaveTypeId: string;
  fromDate: string;
  toDate: string;
  unit: TaLeaveUnit;
  halfDaySession: TaHalfDaySession | null;
  startTime: string | null;
  endTime: string | null;
  reason: string | null;
  attachmentDocumentIds: string[];
  submit: boolean;
}

/** HR lập thay nhân viên. */
export interface CreateLeaveRequestPayload extends CreateMyLeaveRequestPayload {
  employeeId: string;
}

export interface TaLeaveRequestResult {
  id: string;
  status: TaRequestStatus;
  totalMinutes: number;
  totalDays: number;
  approverUserId: string | null;
}

export interface TaLeaveRequestQuery {
  legalEntityId?: string;
  employeeId?: string;
  leaveTypeId?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  searchTerm?: string;
  sortBy?: string;
  sortOrder?: string;
  pageNumber: number;
  pageSize: number;
}

export interface MyLeaveRequestQuery {
  status?: string;
  pageNumber: number;
  pageSize: number;
}

export interface TaRequestDecisionPayload {
  comment: string | null;
  rowVersionBase64: string;
}

export interface TaRequestCancelPayload {
  reason: string | null;
  rowVersionBase64: string;
}
