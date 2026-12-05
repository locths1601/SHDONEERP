import { StatusBadge } from '@/components/common';
import { REQUEST_STATUS_LABELS, REQUEST_STATUS_TONES } from '../constants';
import type { TaRequestStatus } from '../types';

/** Trạng thái đơn TA có màu ngữ nghĩa (Rule 20): nháp xám · chờ duyệt hổ phách · đã duyệt xanh · từ chối đỏ · đã hủy xám. */
export function RequestStatusBadge({ status, size = 'sm' }: { status: TaRequestStatus; size?: 'sm' | 'md' }) {
  return <StatusBadge status={status} label={REQUEST_STATUS_LABELS[status] ?? status} tone={REQUEST_STATUS_TONES[status]} size={size} />;
}
