import { formatNumberVi } from '../../shared';
import type { StartTaCalcRunRequest, TaCalcRunListItem, TaCalcRunScopeKind } from '../types';
import { validateTimecardRange } from './timecard';

/** Hàm thuần của danh sách lần tính công và lệnh tính lại nền (T17). */

/** Làm mới danh sách mỗi 3 giây khi còn lần chạy đang chờ / đang chạy; xong hết thì thôi. */
export const CALC_RUN_POLL_MS = 3000;

export function calcRunPollInterval(items: readonly TaCalcRunListItem[] | undefined): number | false {
  return items?.some((r) => r.status === 'Queued' || r.status === 'Running') ? CALC_RUN_POLL_MS : false;
}

/** Phạm vi của lần chạy theo cách HR đã chọn. */
export function describeRunScope(run: Pick<TaCalcRunListItem, 'scopeKind' | 'scopeEmployeeCount' | 'scopeOrgUnitName'>): string {
  switch (run.scopeKind) {
    case 'Employees':
      return `${formatNumberVi(run.scopeEmployeeCount ?? 0)} nhân viên`;
    case 'OrgUnit':
      return `${run.scopeOrgUnitName ?? 'Một đơn vị'} (kèm đơn vị con)`;
    default:
      return 'Cả pháp nhân';
  }
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Thời gian chạy: "850 ms", "22 giây", "2 phút 05 giây"; trống → ''. */
export function formatRunDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '';
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} giây`;
  return `${Math.floor(seconds / 60)} phút ${pad2(seconds % 60)} giây`;
}

export interface RunErrorText {
  message: string;
  /** "Lô lỗi 2/3 — …" khi một lô bị lỗi (các lô trước đã được lưu). */
  batch: string | null;
}

/** Lỗi của lần chạy để hiện cho HR (thông điệp do máy chủ soạn, không có chi tiết kỹ thuật); null = không lỗi. */
export function describeRunError(run: Pick<TaCalcRunListItem, 'status' | 'errorMessage' | 'failedBatch' | 'batchCount'>): RunErrorText | null {
  if (run.status !== 'Failed') return null;
  return {
    message: run.errorMessage?.trim() || 'Lần tính không thành công.',
    batch: run.failedBatch && run.batchCount ? `Lô lỗi ${run.failedBatch}/${run.batchCount} — các lô trước đã được lưu` : null,
  };
}

// ------------------------------------------------------------------ Form "Tính lại nền"

export type StartRunScope = TaCalcRunScopeKind;

export interface StartRunForm {
  legalEntityId: string;
  scope: StartRunScope;
  orgUnitId: string;
  employeeIds: string[];
  fromDate: string;
  toDate: string;
}

/** Tối đa số nhân viên chọn theo danh sách (backend: StartTaCalcRunRequestValidator.MaxListedEmployees). */
export const MAX_RUN_LISTED_EMPLOYEES = 2000;

export type StartRunFormErrors = Partial<Record<keyof StartRunForm, string>>;

export function validateStartRunForm(form: StartRunForm): StartRunFormErrors {
  const errors: StartRunFormErrors = {};
  if (!form.legalEntityId) errors.legalEntityId = 'Phải chọn pháp nhân.';
  const range = validateTimecardRange(form.fromDate, form.toDate);
  if (range) errors.toDate = range;
  if (form.scope === 'OrgUnit' && !form.orgUnitId) errors.orgUnitId = 'Phải chọn đơn vị.';
  if (form.scope === 'Employees') {
    if (form.employeeIds.length === 0) errors.employeeIds = 'Phải chọn ít nhất một nhân viên.';
    else if (form.employeeIds.length > MAX_RUN_LISTED_EMPLOYEES)
      errors.employeeIds = `Tối đa ${formatNumberVi(MAX_RUN_LISTED_EMPLOYEES)} nhân viên — nhiều hơn thì chọn đơn vị hoặc cả pháp nhân.`;
  }
  return errors;
}

/** Yêu cầu gửi máy chủ: chỉ mang trường của phạm vi đã chọn. */
export function buildStartRunRequest(form: StartRunForm): StartTaCalcRunRequest {
  return {
    legalEntityId: form.legalEntityId,
    employeeIds: form.scope === 'Employees' ? form.employeeIds : null,
    orgUnitId: form.scope === 'OrgUnit' ? form.orgUnitId : null,
    fromDate: form.fromDate,
    toDate: form.toDate,
  };
}
