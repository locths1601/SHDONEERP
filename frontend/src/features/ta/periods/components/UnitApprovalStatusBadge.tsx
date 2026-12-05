import { StatusBadge } from '@/components/common';
import { UNIT_APPROVAL_STATUS_META } from '../constants';
import type { TaUnitApprovalStatus } from '../types';

/** Trạng thái duyệt bảng công của một đơn vị (rule 20): chờ duyệt · đang duyệt · đã duyệt · bị từ chối. */
export function UnitApprovalStatusBadge({ status, size = 'sm' }: { status: TaUnitApprovalStatus; size?: 'sm' | 'md' }) {
  const meta = UNIT_APPROVAL_STATUS_META[status] ?? { label: status, tone: 'neutral' as const, hint: '' };
  return (
    <span title={meta.hint} className="inline-flex">
      <StatusBadge status={status} label={meta.label} tone={meta.tone} size={size} />
    </span>
  );
}
