import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';
import type {
  CreateLeaveRequestPayload,
  CreateMyLeaveRequestPayload,
  MyLeaveRequestQuery,
  TaLeaveRequestDetail,
  TaLeaveRequestListItem,
  TaLeaveRequestQuery,
  CreateMissionRequestPayload,
  CreateMyMissionRequestPayload,
  MyTaRequestListItem,
  MyTaRequestQuery,
  TaLeaveRequestResult,
  TaLeaveTypeOption,
  TaAttachmentRequestType,
  CreateMyOtRequestPayload,
  CreateOtRequestPayload,
  TaOtRequestDetail,
  TaOtRequestListItem,
  TaOtRequestOptions,
  TaOtRequestQuery,
  TaOtRequestResult,
  TaMissionRequestDetail,
  TaMissionRequestListItem,
  TaMissionRequestQuery,
  TaMissionRequestResult,
  TaRequestAttachment,
  TaRequestAttachmentFile,
  TaRequestCancelPayload,
  TaRequestDecisionPayload,
  TaRequestInboxItem,
  CreateExplanationPayload,
  CreateMyExplanationPayload,
  TaExplanationDetail,
  TaExplanationListItem,
  TaExplanationQuery,
  TaExplanationResult,
  CreateLateEarlyPayload,
  CreateMyLateEarlyPayload,
  TaLateEarlyDetail,
  TaLateEarlyListItem,
  TaLateEarlyQuery,
  TaLateEarlyResult,
} from '../types';

const HR_URL = '/ta/leave-requests';
const HR_MISSION_URL = '/ta/mission-requests';
const HR_OT_URL = '/ta/ot-requests';
const HR_EXPLANATION_URL = '/ta/explanations';
const HR_LATE_EARLY_URL = '/ta/late-early-requests';
const ME_URL = '/me/ta';

const HR_URLS: Record<TaAttachmentRequestType, string> = { Leave: HR_URL, Mission: HR_MISSION_URL };

/** Đường dẫn tệp đính kèm của một đơn theo đường gọi: HR theo loại đơn, tự phục vụ dùng chung một endpoint. */
const attachmentsUrl = (scope: 'me' | 'hr', requestType: TaAttachmentRequestType, requestId: string) =>
  scope === 'hr' ? `${HR_URLS[requestType]}/${requestId}/attachments` : `${ME_URL}/requests/${requestType}/${requestId}/attachments`;

/**
 * Tải một tệp đính kèm về máy. Đi qua `apiClient.fetchRaw` (cùng token và cơ chế làm mới phiên với mọi request khác);
 * lỗi trả về phong bì `{ error: { code, message } }` được đọc ra để màn gọi báo.
 */
async function downloadFile(path: string, fileName: string): Promise<void> {
  let response: Response;
  try {
    response = await apiClient.fetchRaw(path);
  } catch {
    throw Object.assign(new Error('Không thể kết nối đến máy chủ. Vui lòng thử lại.'), { code: 'NETWORK_ERROR' });
  }
  if (!response.ok) {
    let message = response.status === 403 ? 'Bạn không có quyền tải tệp này.' : response.status === 404 ? 'Không tìm thấy tệp đính kèm.' : 'Không tải được tệp đính kèm.';
    let code: string | undefined;
    let traceId: string | undefined;
    try {
      const json = await response.json();
      message = json?.error?.message || message;
      code = json?.error?.code;
      traceId = json?.traceId;
    } catch {
      /* thân lỗi không phải JSON */
    }
    throw Object.assign(new Error(message), { status: response.status, code, traceId });
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Tệp đính kèm của một đơn (nghỉ / công tác; đơn OT không có): liệt kê và tải — backend chỉ trả cho người xem được đơn. */
export const taRequestAttachmentService = {
  list: (scope: 'me' | 'hr', requestType: TaAttachmentRequestType, requestId: string) =>
    apiClient.get<TaRequestAttachmentFile[]>(attachmentsUrl(scope, requestType, requestId)),
  download: (scope: 'me' | 'hr', requestType: TaAttachmentRequestType, requestId: string, file: Pick<TaRequestAttachmentFile, 'documentId' | 'fileName'>) =>
    downloadFile(`${attachmentsUrl(scope, requestType, requestId)}/${file.documentId}`, file.fileName),
};

/** Đơn công tác — đường HR (mỗi endpoint có quyền `ta.mission_request.*` riêng). */
export const taMissionRequestService = {
  list: (q: TaMissionRequestQuery) => apiClient.get<PagedData<TaMissionRequestListItem>>(HR_MISSION_URL, { ...q }),
  get: (id: string) => apiClient.get<TaMissionRequestDetail>(`${HR_MISSION_URL}/${id}`),
  create: (payload: CreateMissionRequestPayload) => apiClient.post<TaMissionRequestResult>(HR_MISSION_URL, payload),
  uploadAttachment: (employeeId: string, file: File) =>
    apiClient.upload<TaRequestAttachment>(`${HR_MISSION_URL}/attachments?employeeId=${encodeURIComponent(employeeId)}`, fileForm(file)),
  submit: (id: string, rowVersionBase64: string) => apiClient.post<TaMissionRequestResult>(`${HR_MISSION_URL}/${id}/submit`, { rowVersionBase64 }),
  approve: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${HR_MISSION_URL}/${id}/approve`, payload),
  reject: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${HR_MISSION_URL}/${id}/reject`, payload),
  cancel: (id: string, payload: TaRequestCancelPayload) => apiClient.post<void>(`${HR_MISSION_URL}/${id}/cancel`, payload),
};

/** Đơn làm thêm giờ — đường HR (mỗi endpoint có quyền `ta.ot_request.*` riêng). Đơn OT không có tệp đính kèm. */
export const taOtRequestService = {
  list: (q: TaOtRequestQuery) => apiClient.get<PagedData<TaOtRequestListItem>>(HR_OT_URL, { ...q }),
  get: (id: string) => apiClient.get<TaOtRequestDetail>(`${HR_OT_URL}/${id}`),
  options: (employeeId: string) => apiClient.get<TaOtRequestOptions>(`${HR_OT_URL}/options`, { employeeId }),
  create: (payload: CreateOtRequestPayload) => apiClient.post<TaOtRequestResult>(HR_OT_URL, payload),
  submit: (id: string, rowVersionBase64: string) => apiClient.post<TaOtRequestResult>(`${HR_OT_URL}/${id}/submit`, { rowVersionBase64 }),
  approve: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${HR_OT_URL}/${id}/approve`, payload),
  reject: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${HR_OT_URL}/${id}/reject`, payload),
  cancel: (id: string, payload: TaRequestCancelPayload) => apiClient.post<void>(`${HR_OT_URL}/${id}/cancel`, payload),
};

/**
 * Đơn giải trình công — đường HR (mỗi endpoint có quyền `ta.explanation.*` riêng). Duyệt tạo log chấm công nguồn Giải trình;
 * hủy đơn đã duyệt hủy luôn các log đó. Không có tệp đính kèm.
 */
export const taExplanationService = {
  list: (q: TaExplanationQuery) => apiClient.get<PagedData<TaExplanationListItem>>(HR_EXPLANATION_URL, { ...q }),
  get: (id: string) => apiClient.get<TaExplanationDetail>(`${HR_EXPLANATION_URL}/${id}`),
  create: (payload: CreateExplanationPayload) => apiClient.post<TaExplanationResult>(HR_EXPLANATION_URL, payload),
  submit: (id: string, rowVersionBase64: string) => apiClient.post<TaExplanationResult>(`${HR_EXPLANATION_URL}/${id}/submit`, { rowVersionBase64 }),
  approve: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${HR_EXPLANATION_URL}/${id}/approve`, payload),
  reject: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${HR_EXPLANATION_URL}/${id}/reject`, payload),
  cancel: (id: string, payload: TaRequestCancelPayload) => apiClient.post<void>(`${HR_EXPLANATION_URL}/${id}/cancel`, payload),
};

/**
 * Đơn vào trễ / ra sớm — đường HR (mỗi endpoint có quyền `ta.late_early_request.*` riêng). Đơn đã duyệt cộng số phút của đơn
 * vào ngưỡng miễn trễ / sớm của mọi ngày trong khoảng; duyệt hoặc hủy đơn đã duyệt thì bảng công được tính lại.
 */
export const taLateEarlyRequestService = {
  list: (q: TaLateEarlyQuery) => apiClient.get<PagedData<TaLateEarlyListItem>>(HR_LATE_EARLY_URL, { ...q }),
  get: (id: string) => apiClient.get<TaLateEarlyDetail>(`${HR_LATE_EARLY_URL}/${id}`),
  create: (payload: CreateLateEarlyPayload) => apiClient.post<TaLateEarlyResult>(HR_LATE_EARLY_URL, payload),
  submit: (id: string, rowVersionBase64: string) => apiClient.post<TaLateEarlyResult>(`${HR_LATE_EARLY_URL}/${id}/submit`, { rowVersionBase64 }),
  approve: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${HR_LATE_EARLY_URL}/${id}/approve`, payload),
  reject: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${HR_LATE_EARLY_URL}/${id}/reject`, payload),
  cancel: (id: string, payload: TaRequestCancelPayload) => apiClient.post<void>(`${HR_LATE_EARLY_URL}/${id}/cancel`, payload),
};

const fileForm = (file: File): FormData => {
  const form = new FormData();
  form.append('file', file);
  return form;
};

/** Đơn nghỉ — đường HR (mỗi endpoint có quyền `ta.leave_request.*` riêng). */
export const taLeaveRequestService = {
  list: (q: TaLeaveRequestQuery) => apiClient.get<PagedData<TaLeaveRequestListItem>>(HR_URL, { ...q }),
  get: (id: string) => apiClient.get<TaLeaveRequestDetail>(`${HR_URL}/${id}`),
  leaveTypeOptions: (employeeId: string) => apiClient.get<TaLeaveTypeOption[]>(`${HR_URL}/leave-type-options`, { employeeId }),
  create: (payload: CreateLeaveRequestPayload) => apiClient.post<TaLeaveRequestResult>(HR_URL, payload),
  uploadAttachment: (employeeId: string, file: File) =>
    apiClient.upload<TaRequestAttachment>(`${HR_URL}/attachments?employeeId=${encodeURIComponent(employeeId)}`, fileForm(file)),
  submit: (id: string, rowVersionBase64: string) => apiClient.post<TaLeaveRequestResult>(`${HR_URL}/${id}/submit`, { rowVersionBase64 }),
  approve: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${HR_URL}/${id}/approve`, payload),
  reject: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${HR_URL}/${id}/reject`, payload),
  cancel: (id: string, payload: TaRequestCancelPayload) => apiClient.post<void>(`${HR_URL}/${id}/cancel`, payload),
};

/** Đơn TA — tự phục vụ: đơn của chính mình và đơn được giao cho mình duyệt. Không endpoint nào nhận mã nhân viên. */
export const myTaRequestService = {
  listLeave: (q: MyLeaveRequestQuery) => apiClient.get<PagedData<TaLeaveRequestListItem>>(`${ME_URL}/leave-requests`, { ...q }),
  getLeave: (id: string) => apiClient.get<TaLeaveRequestDetail>(`${ME_URL}/leave-requests/${id}`),
  leaveTypeOptions: () => apiClient.get<TaLeaveTypeOption[]>(`${ME_URL}/leave-type-options`),
  createLeave: (payload: CreateMyLeaveRequestPayload) => apiClient.post<TaLeaveRequestResult>(`${ME_URL}/leave-requests`, payload),
  uploadAttachment: (file: File) => apiClient.upload<TaRequestAttachment>(`${ME_URL}/request-attachments`, fileForm(file)),
  submitLeave: (id: string, rowVersionBase64: string) => apiClient.post<TaLeaveRequestResult>(`${ME_URL}/leave-requests/${id}/submit`, { rowVersionBase64 }),
  cancelLeave: (id: string, payload: TaRequestCancelPayload) => apiClient.post<void>(`${ME_URL}/leave-requests/${id}/cancel`, payload),
  /** Đơn của tôi — đơn nghỉ, công tác và làm thêm giờ chung một danh sách, lọc theo `requestType`. */
  listMine: (q: MyTaRequestQuery) => apiClient.get<PagedData<MyTaRequestListItem>>(`${ME_URL}/requests`, { ...q }),
  getMission: (id: string) => apiClient.get<TaMissionRequestDetail>(`${ME_URL}/mission-requests/${id}`),
  createMission: (payload: CreateMyMissionRequestPayload) => apiClient.post<TaMissionRequestResult>(`${ME_URL}/mission-requests`, payload),
  submitMission: (id: string, rowVersionBase64: string) => apiClient.post<TaMissionRequestResult>(`${ME_URL}/mission-requests/${id}/submit`, { rowVersionBase64 }),
  cancelMission: (id: string, payload: TaRequestCancelPayload) => apiClient.post<void>(`${ME_URL}/mission-requests/${id}/cancel`, payload),
  approveMission: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${ME_URL}/approvals/mission-requests/${id}/approve`, payload),
  rejectMission: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${ME_URL}/approvals/mission-requests/${id}/reject`, payload),
  otOptions: () => apiClient.get<TaOtRequestOptions>(`${ME_URL}/ot-request-options`),
  getOt: (id: string) => apiClient.get<TaOtRequestDetail>(`${ME_URL}/ot-requests/${id}`),
  createOt: (payload: CreateMyOtRequestPayload) => apiClient.post<TaOtRequestResult>(`${ME_URL}/ot-requests`, payload),
  submitOt: (id: string, rowVersionBase64: string) => apiClient.post<TaOtRequestResult>(`${ME_URL}/ot-requests/${id}/submit`, { rowVersionBase64 }),
  cancelOt: (id: string, payload: TaRequestCancelPayload) => apiClient.post<void>(`${ME_URL}/ot-requests/${id}/cancel`, payload),
  approveOt: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${ME_URL}/approvals/ot-requests/${id}/approve`, payload),
  rejectOt: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${ME_URL}/approvals/ot-requests/${id}/reject`, payload),
  getExplanation: (id: string) => apiClient.get<TaExplanationDetail>(`${ME_URL}/explanations/${id}`),
  createExplanation: (payload: CreateMyExplanationPayload) => apiClient.post<TaExplanationResult>(`${ME_URL}/explanations`, payload),
  submitExplanation: (id: string, rowVersionBase64: string) => apiClient.post<TaExplanationResult>(`${ME_URL}/explanations/${id}/submit`, { rowVersionBase64 }),
  cancelExplanation: (id: string, payload: TaRequestCancelPayload) => apiClient.post<void>(`${ME_URL}/explanations/${id}/cancel`, payload),
  approveExplanation: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${ME_URL}/approvals/explanations/${id}/approve`, payload),
  rejectExplanation: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${ME_URL}/approvals/explanations/${id}/reject`, payload),
  getLateEarly: (id: string) => apiClient.get<TaLateEarlyDetail>(`${ME_URL}/late-early-requests/${id}`),
  createLateEarly: (payload: CreateMyLateEarlyPayload) => apiClient.post<TaLateEarlyResult>(`${ME_URL}/late-early-requests`, payload),
  submitLateEarly: (id: string, rowVersionBase64: string) => apiClient.post<TaLateEarlyResult>(`${ME_URL}/late-early-requests/${id}/submit`, { rowVersionBase64 }),
  cancelLateEarly: (id: string, payload: TaRequestCancelPayload) => apiClient.post<void>(`${ME_URL}/late-early-requests/${id}/cancel`, payload),
  approveLateEarly: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${ME_URL}/approvals/late-early-requests/${id}/approve`, payload),
  rejectLateEarly: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${ME_URL}/approvals/late-early-requests/${id}/reject`, payload),
  approvals: () => apiClient.get<TaRequestInboxItem[]>(`${ME_URL}/approvals`),
  approveLeave: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${ME_URL}/approvals/leave-requests/${id}/approve`, payload),
  rejectLeave: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${ME_URL}/approvals/leave-requests/${id}/reject`, payload),
};
