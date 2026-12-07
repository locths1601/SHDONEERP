/** Kiểu của khu vực đơn từ TA (nhân duyệt dùng chung + đơn nghỉ + đơn công tác + đơn làm thêm giờ) — khớp DTO ở `TaRequestsDtos.cs` / `TaRequestsMissionDtos.cs` / `TaRequestsOtDtos.cs`. */

export type TaRequestStatus = 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Cancelled';

/** Loại đơn TA trong hộp chờ duyệt. */
export type TaRequestType = 'Leave' | 'Mission' | 'Ot' | 'LateEarly' | 'Explanation';

export type TaLeaveUnit = 'Day' | 'HalfDay' | 'Hour';
export type TaHalfDaySession = 'AM' | 'PM';

/** Đường gọi API: 'me' = tự phục vụ / người duyệt được giao (`/me/ta`), 'hr' = HR có quyền (`/ta/leave-requests`, `/ta/mission-requests`). */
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
  /** Đơn vào trễ / ra sớm: số phút được phép mỗi ngày; loại đơn khác: null. */
  lateInMinutes?: number | null;
  earlyOutMinutes?: number | null;
  reason: string | null;
  submittedAtUtc: string | null;
  assignedToMe: boolean;
  rowVersionBase64: string | null;
  /** Cấp duyệt hiện tại / số cấp của đơn (T29) — đơn một cấp: 1/1. Tên cấp: mô tả điều kiện của cấp bổ sung (cấp 1: null). */
  approvalLevel?: number;
  approvalLevelCount?: number;
  approvalLevelName?: string | null;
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
  /**
   * Gán phép nhanh trên bảng phân ca (spec roster overlay §9): lập + gửi + duyệt luôn bằng đúng bước duyệt của đơn
   * (cần `ta.leave_request.approve`). Chỉ gửi kèm `submit: true` (ngược lại 400 `APPROVE_NOW_REQUIRES_SUBMIT`); bỏ trống = false.
   */
  approveNow?: boolean;
}

export interface TaLeaveRequestResult {
  id: string;
  status: TaRequestStatus;
  totalMinutes: number;
  totalDays: number;
  approverUserId: string | null;
  /**
   * Chỉ đường HR (§9): gửi `approveNow` mà bước duyệt không qua (thiếu quyền duyệt theo pháp nhân, tự duyệt đơn của mình,
   * kỳ khoá…) → đơn vẫn được lập + gửi (`status = "Submitted"`), đây là thông báo lỗi của bước duyệt; còn lại null.
   * Đường tự phục vụ (`/me`) không có trường này.
   */
  approveNowFailedReason?: string | null;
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

// ------------------------------------------------------------------ Đơn công tác / làm việc từ xa (T22)

export type TaMissionKind = 'Domestic' | 'Overseas' | 'Wfh';
export type TaMissionUnit = 'Hour' | 'HalfDay' | 'Day' | 'MultiDay';

export interface TaMissionRequestListItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  department: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  missionKind: TaMissionKind;
  unit: TaMissionUnit;
  fromDate: string;
  toDate: string;
  /** Đầu khoảng đầu tiên / cuối khoảng cuối cùng (giờ địa phương); null khi đơn chưa có khoảng. */
  startAt: string | null;
  endAt: string | null;
  totalMinutes: number;
  dayCount: number;
  location: string | null;
  countryCode: string | null;
  purpose: string | null;
  estimatedCost: number | null;
  currencyCode: string | null;
  status: TaRequestStatus;
  submittedAtUtc: string | null;
  decidedAtUtc: string | null;
  decidedByUserId: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
  approverUserId: string | null;
  approverName: string | null;
  createdAtUtc: string;
  rowVersionBase64: string | null;
}

export interface TaMissionRequestInterval {
  workDate: string;
  startAt: string;
  endAt: string;
  minutes: number;
}

export interface TaMissionRequestDetail extends TaMissionRequestListItem {
  contactName: string | null;
  contactPhone: string | null;
  createdByUserId: string | null;
  createdByName: string | null;
  attachmentCount: number;
  isMine: boolean;
  canDecide: boolean;
  canHrCancel: boolean;
  canHrSubmit: boolean;
  intervals: TaMissionRequestInterval[];
  history: TaRequestHistoryEntry[];
}

/** Nội dung đơn công tác nhân viên tự lập — không có mã nhân viên (backend lấy từ tài khoản đăng nhập). */
export interface CreateMyMissionRequestPayload {
  missionKind: TaMissionKind;
  unit: TaMissionUnit;
  fromDate: string;
  toDate: string;
  halfDaySession: TaHalfDaySession | null;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  countryCode: string | null;
  purpose: string | null;
  estimatedCost: number | null;
  currencyCode: string | null;
  contactName: string | null;
  contactPhone: string | null;
  attachmentDocumentIds: string[];
  submit: boolean;
}

/** HR lập thay nhân viên. */
export interface CreateMissionRequestPayload extends CreateMyMissionRequestPayload {
  employeeId: string;
}

export interface TaMissionRequestResult {
  id: string;
  status: TaRequestStatus;
  totalMinutes: number;
  dayCount: number;
  approverUserId: string | null;
}

export interface TaMissionRequestQuery {
  legalEntityId?: string;
  employeeId?: string;
  missionKind?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  searchTerm?: string;
  sortBy?: string;
  sortOrder?: string;
  pageNumber: number;
  pageSize: number;
}

// ------------------------------------------------------------------ Dùng chung mọi loại đơn

/** Loại đơn đã có màn lập / xem — từ T27 là mọi loại của `TaRequestType`. */
export type TaListedRequestType = 'Leave' | 'Mission' | 'Ot' | 'Explanation' | 'LateEarly';

/** Loại đơn có tệp đính kèm (đơn OT không có). */
export type TaAttachmentRequestType = 'Leave' | 'Mission';

/** Một đơn trong "Đơn của tôi" — đơn nghỉ, công tác và làm thêm giờ chung một bộ cột. */
export interface MyTaRequestListItem {
  requestType: TaListedRequestType;
  id: string;
  /** Đơn nghỉ: tên loại nghỉ; đơn công tác: mã loại công tác (Domestic | Overseas | Wfh); đơn OT: hình thức (Pay | CompOff). */
  title: string | null;
  /** Địa điểm công tác; đơn nghỉ: null. */
  place: string | null;
  fromDate: string;
  toDate: string;
  unit: string | null;
  halfDaySession: TaHalfDaySession | null;
  startAt: string | null;
  endAt: string | null;
  totalMinutes: number;
  /** Số ngày quy đổi của đơn nghỉ; đơn công tác: null. */
  totalDays: number | null;
  /** Số ngày công có khoảng công tác; đơn vào trễ / ra sớm: số ngày lịch của khoảng; đơn nghỉ: null. */
  dayCount: number | null;
  /** Đơn vào trễ / ra sớm: số phút được phép mỗi ngày; loại đơn khác: null. */
  lateInMinutes?: number | null;
  earlyOutMinutes?: number | null;
  /** Lý do nghỉ / mục đích công tác / lý do làm thêm. */
  reason: string | null;
  status: TaRequestStatus;
  submittedAtUtc: string | null;
  decidedByUserId: string | null;
  decidedByName: string | null;
  approverUserId: string | null;
  approverName: string | null;
  createdAtUtc: string;
  rowVersionBase64: string | null;
}

export interface MyTaRequestQuery {
  requestType?: string;
  status?: string;
  pageNumber: number;
  pageSize: number;
}

/** Một tệp đính kèm của đơn (chỉ trả cho người xem được đơn). */
export interface TaRequestAttachmentFile {
  documentId: string;
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
  uploadedAtUtc: string;
}

// ------------------------------------------------------------------ Đơn làm thêm giờ (T24)

/** TimeRange = theo khoảng giờ; ByHour = theo số giờ trước / giữa / sau giờ làm. */
export type TaOtMode = 'TimeRange' | 'ByHour';
/** Pay = trả lương; CompOff = nghỉ bù (chỉ khi pháp nhân bật). */
export type TaOtCompensation = 'Pay' | 'CompOff';

export interface TaOtRequestListItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  department: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  workDate: string;
  mode: TaOtMode;
  /** Giờ địa phương (theo khoảng giờ); theo số giờ: null. */
  startAt: string | null;
  endAt: string | null;
  beforeNonOtHours: number | null;
  centerNonOtHours: number | null;
  afterNonOtHours: number | null;
  /** Số phút xin làm thêm. */
  requestedMinutes: number;
  compensation: TaOtCompensation;
  /** Đăng ký sau ngày làm thêm (trong hạn cấu hình) — vẫn phải duyệt. */
  isLateRegistration: boolean;
  reason: string | null;
  status: TaRequestStatus;
  submittedAtUtc: string | null;
  decidedAtUtc: string | null;
  decidedByUserId: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
  approverUserId: string | null;
  approverName: string | null;
  createdAtUtc: string;
  rowVersionBase64: string | null;
}

export interface TaOtRequestDetail extends TaOtRequestListItem {
  createdByUserId: string | null;
  createdByName: string | null;
  isMine: boolean;
  canDecide: boolean;
  canHrCancel: boolean;
  canHrSubmit: boolean;
  /** Lũy kế tháng: các đơn OT KHÁC của nhân viên từ ngày 1 của tháng tới ngày làm thêm của đơn này. */
  monthFromDate: string;
  monthApprovedMinutes: number;
  monthPendingMinutes: number;
  history: TaRequestHistoryEntry[];
}

/** Lựa chọn khi lập đơn OT cho một nhân viên. */
export interface TaOtRequestOptions {
  /** false: không xác định được nhân viên / không có quyền lập thay. */
  available: boolean;
  compOffEnabled: boolean;
  lateRegistrationDays: number;
  today: string;
  /** Ngày làm thêm sớm nhất còn đăng ký được. */
  earliestWorkDate: string;
}

/** Nội dung đơn OT nhân viên tự lập — không có mã nhân viên (backend lấy từ tài khoản đăng nhập). */
export interface CreateMyOtRequestPayload {
  workDate: string;
  mode: TaOtMode;
  startTime: string | null;
  endTime: string | null;
  beforeNonOtHours: number | null;
  centerNonOtHours: number | null;
  afterNonOtHours: number | null;
  compensation: TaOtCompensation;
  reason: string | null;
  submit: boolean;
}

/** HR lập thay nhân viên. */
export interface CreateOtRequestPayload extends CreateMyOtRequestPayload {
  employeeId: string;
}

export interface TaOtRequestResult {
  id: string;
  status: TaRequestStatus;
  requestedMinutes: number;
  isLateRegistration: boolean;
  approverUserId: string | null;
}

export interface TaOtRequestQuery {
  legalEntityId?: string;
  employeeId?: string;
  mode?: string;
  compensation?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  searchTerm?: string;
  sortBy?: string;
  sortOrder?: string;
  pageNumber: number;
  pageSize: number;
}

// ------------------------------------------------------------------ Giải trình công (T28)

/** Phía bị thiếu chấm công: In = thiếu giờ vào, Out = thiếu giờ ra, Both = thiếu cả hai. */
export type TaExplanationMissingType = 'In' | 'Out' | 'Both';

export interface TaExplanationListItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  department: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  workDate: string;
  missingType: TaExplanationMissingType;
  /** Giờ địa phương; chỉ có ở phía bị thiếu. Giờ ra có thể thuộc ngày kế tiếp (ca qua đêm). */
  proposedIn: string | null;
  proposedOut: string | null;
  reason: string | null;
  status: TaRequestStatus;
  submittedAtUtc: string | null;
  decidedAtUtc: string | null;
  decidedByUserId: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
  approverUserId: string | null;
  approverName: string | null;
  createdAtUtc: string;
  rowVersionBase64: string | null;
}

/** Một log chấm công do đơn tạo ra khi được duyệt (Voided = đã hủy theo đơn). */
export interface TaExplanationLog {
  id: string;
  logTime: string;
  status: string;
  voidReason: string | null;
}

export interface TaExplanationDetail extends TaExplanationListItem {
  createdByUserId: string | null;
  createdByName: string | null;
  isMine: boolean;
  canDecide: boolean;
  canHrCancel: boolean;
  canHrSubmit: boolean;
  logs: TaExplanationLog[];
  history: TaRequestHistoryEntry[];
}

/** Nội dung đơn giải trình nhân viên tự lập — không có mã nhân viên (backend lấy từ tài khoản đăng nhập). */
export interface CreateMyExplanationPayload {
  workDate: string;
  missingType: TaExplanationMissingType;
  /** "HH:mm" — chỉ khi thiếu giờ vào. */
  proposedInTime: string | null;
  /** "HH:mm" — chỉ khi thiếu giờ ra. */
  proposedOutTime: string | null;
  /** Giờ ra thuộc ngày kế tiếp (ca qua đêm). */
  outNextDay: boolean;
  reason: string | null;
  submit: boolean;
}

/** HR lập thay nhân viên. */
export interface CreateExplanationPayload extends CreateMyExplanationPayload {
  employeeId: string;
}

export interface TaExplanationResult {
  id: string;
  status: TaRequestStatus;
  approverUserId: string | null;
}

export interface TaExplanationQuery {
  legalEntityId?: string;
  employeeId?: string;
  missingType?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  searchTerm?: string;
  sortBy?: string;
  sortOrder?: string;
  pageNumber: number;
  pageSize: number;
}

// ------------------------------------------------------------------ Đơn vào trễ / ra sớm (T27)

/** Lý do của đơn: nuôi con nhỏ, việc cá nhân, khác (bắt buộc ghi lý do). */
export type TaLateEarlyReasonType = 'ChildCare' | 'Personal' | 'Other';

export interface TaLateEarlyListItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  department: string | null;
  legalEntityId: string;
  legalEntityName: string | null;
  fromDate: string;
  toDate: string;
  /** Số ngày lịch của khoảng (gồm cả hai đầu). */
  dayCount: number;
  /** Số phút được vào trễ / ra sớm thêm mỗi ngày — cộng vào ngưỡng miễn của quy tắc khi đơn được duyệt. */
  lateInMinutes: number;
  earlyOutMinutes: number;
  reasonType: TaLateEarlyReasonType;
  reason: string | null;
  status: TaRequestStatus;
  submittedAtUtc: string | null;
  decidedAtUtc: string | null;
  decidedByUserId: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
  approverUserId: string | null;
  approverName: string | null;
  createdAtUtc: string;
  rowVersionBase64: string | null;
}

export interface TaLateEarlyDetail extends TaLateEarlyListItem {
  createdByUserId: string | null;
  createdByName: string | null;
  isMine: boolean;
  canDecide: boolean;
  canHrCancel: boolean;
  canHrSubmit: boolean;
  history: TaRequestHistoryEntry[];
}

/** Nội dung đơn nhân viên tự lập — không có mã nhân viên (backend lấy từ tài khoản đăng nhập). */
export interface CreateMyLateEarlyPayload {
  fromDate: string;
  toDate: string;
  lateInMinutes: number;
  earlyOutMinutes: number;
  reasonType: TaLateEarlyReasonType;
  reason: string | null;
  submit: boolean;
}

/** HR lập thay nhân viên. */
export interface CreateLateEarlyPayload extends CreateMyLateEarlyPayload {
  employeeId: string;
}

export interface TaLateEarlyResult {
  id: string;
  status: TaRequestStatus;
  approverUserId: string | null;
}

export interface TaLateEarlyQuery {
  legalEntityId?: string;
  employeeId?: string;
  reasonType?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  searchTerm?: string;
  sortBy?: string;
  sortOrder?: string;
  pageNumber: number;
  pageSize: number;
}

// ------------------------------------------------------------------ Cấp duyệt bổ sung theo điều kiện (T29)
// Khớp backend: api/v1/ta/approval-levels (TaRequestsApprovalLevelDtos.cs).

export type TaApprovalCondition = 'Always' | 'LeaveDaysAbove' | 'MissionOverseas' | 'OtMonthHoursAbove';

export interface TaApprovalLevelRule {
  id: string;
  legalEntityId: string;
  legalEntityName: string | null;
  requestType: TaListedRequestType;
  conditionType: TaApprovalCondition;
  /** Ngày (nghỉ) hoặc giờ (OT trong tháng); null với điều kiện không cần ngưỡng. */
  threshold: number | null;
  /** null = người có quyền duyệt thay của pháp nhân (Phòng Nhân sự). */
  approverEmployeeId: string | null;
  approverEmployeeCode: string | null;
  approverName: string | null;
  /** Người duyệt đã chọn không còn tài khoản đang hoạt động — đơn mới chuyển cấp này cho người có quyền duyệt thay. */
  approverHasNoAccount: boolean;
  sortOrder: number;
  isActive: boolean;
  note: string | null;
  /** Người đăng nhập có ta.setup.manage tại pháp nhân của quy tắc. */
  canManage: boolean;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  rowVersionBase64: string | null;
}

export interface TaApprovalLevelRuleQuery {
  legalEntityId?: string;
  requestType?: string;
  isActive?: boolean;
  searchTerm?: string;
  sortBy?: string;
  sortOrder?: string;
  pageNumber: number;
  pageSize: number;
}

export interface SaveTaApprovalLevelRulePayload {
  legalEntityId: string;
  requestType: TaListedRequestType;
  conditionType: TaApprovalCondition;
  threshold: number | null;
  approverEmployeeId: string | null;
  sortOrder: number;
  isActive: boolean;
  note: string | null;
  rowVersionBase64: string | null;
}
