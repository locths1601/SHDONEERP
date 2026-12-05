import { StatusBadge } from '@/components/common';
import { PERIOD_STATUS_META } from '../constants';
import type { TaPeriodStatus } from '../types';

/** Trạng thái kỳ công có màu ngữ nghĩa (rule 20): đang mở · nhân viên xác nhận · quản lý duyệt · đã khóa. */
export function PeriodStatusBadge({ status, size = 'sm' }: { status: TaPeriodStatus; size?: 'sm' | 'md' }) {
  const meta = PERIOD_STATUS_META[status] ?? { label: status, tone: 'neutral' as const, hint: '' };
  return (
    <span title={meta.hint} className="inline-flex">
      <StatusBadge status={status} label={meta.label} tone={meta.tone} size={size} />
    </span>
  );
}
