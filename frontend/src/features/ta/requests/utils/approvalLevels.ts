import { formatNumberVi } from '../../shared';
import {
  APPROVAL_CONDITION_LABELS,
  APPROVAL_CONDITION_REQUEST_TYPE,
  APPROVAL_NOTE_MAX_LENGTH,
  APPROVAL_SORT_ORDER_MAX,
  APPROVAL_THRESHOLD_MAX,
} from '../constants';
import type { SaveTaApprovalLevelRulePayload, TaApprovalCondition, TaListedRequestType, TaRequestInboxItem } from '../types';

/** Nhãn "Cấp x/y" của một đơn chờ duyệt; đơn chỉ có một cấp (mặc định T19) không cần nhãn. */
export function approvalLevelBadge(item: Pick<TaRequestInboxItem, 'approvalLevel' | 'approvalLevelCount'>): string | null {
  const count = item.approvalLevelCount ?? 1;
  if (count <= 1) return null;
  return `Cấp ${item.approvalLevel ?? 1}/${count}`;
}

const CONDITIONS = Object.keys(APPROVAL_CONDITION_LABELS) as TaApprovalCondition[];

/** Điều kiện chọn được cho một loại đơn: "Mọi đơn" + điều kiện riêng của loại đơn đó (cùng luật CONDITION_NOT_FOR_TYPE của backend). */
export function conditionsForRequestType(requestType: TaListedRequestType | string): TaApprovalCondition[] {
  return CONDITIONS.filter((c) => {
    const owner = APPROVAL_CONDITION_REQUEST_TYPE[c];
    return !owner || owner === requestType;
  });
}

export const conditionNeedsThreshold = (condition: TaApprovalCondition | string): boolean =>
  condition === 'LeaveDaysAbove' || condition === 'OtMonthHoursAbove';

/** Đơn vị của ngưỡng: ngày nghỉ hoặc giờ OT trong tháng. */
export const thresholdUnit = (condition: TaApprovalCondition | string): string => (condition === 'OtMonthHoursAbove' ? 'giờ' : 'ngày');

/** Mô tả điều kiện — cùng câu backend ghi vào chuỗi cấp đã chốt (TaApprovalLevelRule.Describe). */
export function describeApprovalCondition(rule: { conditionType: TaApprovalCondition | string; threshold: number | null }): string {
  switch (rule.conditionType) {
    case 'LeaveDaysAbove':
      return `Nghỉ trên ${formatNumberVi(rule.threshold)} ngày`;
    case 'OtMonthHoursAbove':
      return `OT trong tháng trên ${formatNumberVi(rule.threshold)} giờ`;
    case 'MissionOverseas':
      return 'Công tác nước ngoài';
    default:
      return 'Mọi đơn';
  }
}

export interface ApprovalLevelFormValues {
  legalEntityId: string;
  requestType: TaListedRequestType;
  conditionType: TaApprovalCondition;
  threshold: number | null;
  /** '' = người có quyền duyệt thay của pháp nhân. */
  approverEmployeeId: string;
  sortOrder: number | null;
  isActive: boolean;
  note: string;
}

export type ApprovalLevelFormErrors = Partial<Record<keyof ApprovalLevelFormValues, string>>;

/** Kiểm form — cùng luật với TaApprovalLevelRule.Check (backend). */
export function validateApprovalLevelForm(v: ApprovalLevelFormValues): ApprovalLevelFormErrors {
  const errors: ApprovalLevelFormErrors = {};
  if (!v.legalEntityId) errors.legalEntityId = 'Phải chọn pháp nhân.';
  if (!conditionsForRequestType(v.requestType).includes(v.conditionType)) errors.conditionType = 'Điều kiện này không dùng cho loại đơn đã chọn.';
  if (conditionNeedsThreshold(v.conditionType)) {
    const unit = thresholdUnit(v.conditionType);
    if (v.threshold === null || !Number.isFinite(v.threshold)) errors.threshold = `Nhập số ${unit}.`;
    else if (v.threshold <= 0 || v.threshold > APPROVAL_THRESHOLD_MAX) errors.threshold = `Số ${unit} phải lớn hơn 0 và tối đa ${formatNumberVi(APPROVAL_THRESHOLD_MAX)}.`;
    else if (Math.abs(Math.round(v.threshold * 100) - v.threshold * 100) > 1e-6) errors.threshold = 'Tối đa 2 chữ số thập phân.';
  }
  if (v.sortOrder === null || !Number.isInteger(v.sortOrder) || v.sortOrder < 1 || v.sortOrder > APPROVAL_SORT_ORDER_MAX)
    errors.sortOrder = `Thứ tự là số nguyên từ 1 đến ${APPROVAL_SORT_ORDER_MAX}.`;
  if (v.note.trim().length > APPROVAL_NOTE_MAX_LENGTH) errors.note = `Ghi chú tối đa ${APPROVAL_NOTE_MAX_LENGTH} ký tự.`;
  return errors;
}

export function buildApprovalLevelPayload(v: ApprovalLevelFormValues, rowVersionBase64: string | null): SaveTaApprovalLevelRulePayload {
  return {
    legalEntityId: v.legalEntityId,
    requestType: v.requestType,
    conditionType: v.conditionType,
    threshold: conditionNeedsThreshold(v.conditionType) ? v.threshold : null,
    approverEmployeeId: v.approverEmployeeId || null,
    sortOrder: v.sortOrder ?? 1,
    isActive: v.isActive,
    note: v.note.trim() || null,
    rowVersionBase64,
  };
}

/** Tên trường của request (backend) → ô của form. */
const SERVER_FIELDS: Record<string, keyof ApprovalLevelFormValues> = {
  legalentityid: 'legalEntityId',
  requesttype: 'requestType',
  conditiontype: 'conditionType',
  threshold: 'threshold',
  approveremployeeid: 'approverEmployeeId',
  sortorder: 'sortOrder',
  note: 'note',
};

/** Lỗi theo ô do backend trả (`details[].field`) → lỗi của form. */
export function approvalLevelServerFieldErrors(error: unknown): ApprovalLevelFormErrors {
  const details = error && typeof error === 'object' ? (error as { details?: { field?: string; message?: string }[] }).details : undefined;
  const errors: ApprovalLevelFormErrors = {};
  for (const d of Array.isArray(details) ? details : []) {
    const field = SERVER_FIELDS[(d.field ?? '').replace(/[^a-z]/gi, '').toLowerCase()];
    if (field && d.message && !errors[field]) errors[field] = d.message;
  }
  return errors;
}
