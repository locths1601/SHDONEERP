import { StatusBadge } from '@/components/common';
import { CONFIRMATION_STATUS_META } from '../constants';
import type { TaConfirmationStatus } from '../types';

/** Trạng thái xác nhận công của một nhân viên (rule 20): chờ · đã xác nhận · tự xác nhận · khiếu nại · đã xử lý. */
export function ConfirmationStatusBadge({ status, size = 'sm' }: { status: TaConfirmationStatus; size?: 'sm' | 'md' }) {
  const meta = CONFIRMATION_STATUS_META[status] ?? { label: status, tone: 'neutral' as const, hint: '' };
  return (
    <span title={meta.hint} className="inline-flex">
      <StatusBadge status={status} label={meta.label} tone={meta.tone} size={size} />
    </span>
  );
}
