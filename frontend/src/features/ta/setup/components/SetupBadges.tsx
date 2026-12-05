import { StatusBadge, type StatusTone } from '@/components/common/StatusBadge';
import type { TaBadgeSize } from '../../shared';
import { CARD_COUNT_MODE_LABELS, LEAVE_PAY_TYPE_LABELS } from '../constants';
import type { TaCardCountMode, TaLeavePayType } from '../types';

/**
 * Nhãn phân loại của các danh mục thiết lập — `StatusBadge` có tông ngữ nghĩa (Rule 20 mục 1).
 * Các mã ở đây mang nghĩa riêng của chấm công nên ép `tone` tại một chỗ thay vì tô màu rải rác.
 */

export const LEAVE_PAY_TYPE_TONE: Record<TaLeavePayType, StatusTone> = {
  Paid: 'success',
  Unpaid: 'neutral',
  SocialInsurance: 'info',
};

export const CARD_COUNT_MODE_TONE: Record<TaCardCountMode, StatusTone> = {
  Ratio: 'info',
  HalfStep: 'purple',
  Threshold: 'warning',
  PresenceFixed: 'success',
};

export function LeavePayTypeBadge({ payType, size = 'sm' }: { payType: TaLeavePayType; size?: TaBadgeSize }) {
  return <StatusBadge status={payType} label={LEAVE_PAY_TYPE_LABELS[payType] ?? payType} tone={LEAVE_PAY_TYPE_TONE[payType] ?? 'neutral'} size={size} />;
}

export function CardCountModeBadge({ mode, suffix, size = 'sm' }: { mode: TaCardCountMode; suffix?: string; size?: TaBadgeSize }) {
  return (
    <StatusBadge
      status={mode}
      label={`${CARD_COUNT_MODE_LABELS[mode] ?? mode}${suffix ?? ''}`}
      tone={CARD_COUNT_MODE_TONE[mode] ?? 'neutral'}
      size={size}
    />
  );
}
