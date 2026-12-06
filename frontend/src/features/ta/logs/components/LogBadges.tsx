import { StatusBadge } from '@/components/common';
import type { StatusTone } from '@/components/common';
import { LOG_IMPORT_RESULT_LABELS, LOG_SOURCE_LABELS, LOG_STATUS_LABELS } from '../constants';
import type { TaLogImportRowResult, TaLogSource, TaLogStatus } from '../types';

/** Nguồn nhập tay / giải trình là log do người khai, tô khác log do máy / ứng dụng ghi để HR nhận ra khi rà soát. */
const SOURCE_TONES: Record<TaLogSource, StatusTone> = {
  Device: 'info',
  Mobile: 'info',
  Web: 'info',
  Import: 'neutral',
  Explanation: 'purple',
  Manual: 'warning',
};

export function LogSourceBadge({ source }: { source: TaLogSource }) {
  return <StatusBadge status={source} label={LOG_SOURCE_LABELS[source] ?? source} tone={SOURCE_TONES[source] ?? 'neutral'} size="sm" />;
}

export function LogStatusBadge({ status }: { status: TaLogStatus }) {
  return <StatusBadge status={status} label={LOG_STATUS_LABELS[status] ?? status} tone={status === 'Voided' ? 'danger' : 'success'} size="sm" />;
}

/** Log ngoài vị trí vẫn được tính công; nhãn chỉ để HR / quản lý rà soát (spec §3.3). Chấm trong phạm vi thì không nêu. */
export function OutOfZoneBadge({ outOfZone }: { outOfZone: boolean }) {
  return outOfZone ? (
    <StatusBadge status="OutOfZone" label="Ngoài vị trí" tone="warning" size="sm" />
  ) : (
    <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
  );
}

/** Dòng bị bỏ qua vì dữ liệu của tệp (mã lạ, sai định dạng) tô đỏ — người nhập phải sửa; trùng log là bình thường khi nhập lại. */
const IMPORT_RESULT_TONES: Record<TaLogImportRowResult, StatusTone> = {
  Accepted: 'success',
  Duplicate: 'neutral',
  UnknownCode: 'danger',
  OutsideEmployment: 'warning',
  Invalid: 'danger',
  PeriodLocked: 'warning',
};

export function LogImportResultBadge({ result }: { result: TaLogImportRowResult }) {
  return <StatusBadge status={result} label={LOG_IMPORT_RESULT_LABELS[result] ?? result} tone={IMPORT_RESULT_TONES[result] ?? 'neutral'} size="sm" />;
}
