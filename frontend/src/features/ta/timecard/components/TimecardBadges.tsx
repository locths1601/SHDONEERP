import { StatusBadge } from '@/components/common/StatusBadge';
import { DAY_TYPE_LABELS, type TaBadgeSize, type TaDayType } from '../../shared';
import { TIMECARD_DAY_TYPE_TONE } from '../constants';
import { calculationStatusMeta } from '../utils/timecard';

/**
 * Nhãn trạng thái của bảng công — luôn là `StatusBadge` có tông ngữ nghĩa (Rule 20 mục 1). Mã trạng thái tính công
 * mang nghĩa riêng của chấm công nên ép `tone` tại một chỗ (`constants.ts`) thay vì tô màu rải rác.
 */

/** Loại ngày (ngày thường / nghỉ tuần / lễ). */
export function TimecardDayTypeBadge({ dayType, size = 'sm' }: { dayType: TaDayType | string; size?: TaBadgeSize }) {
  const known = dayType as TaDayType;
  return <StatusBadge status={dayType} label={DAY_TYPE_LABELS[known] ?? dayType} tone={TIMECARD_DAY_TYPE_TONE[known] ?? 'neutral'} size={size} />;
}

/** Trạng thái tính công của một ngày; không có mã = "Bình thường". */
export function CalculationStatusBadge({ status, size = 'sm' }: { status: string | null | undefined; size?: TaBadgeSize }) {
  const meta = calculationStatusMeta(status);
  return <StatusBadge status={meta.code} label={meta.label} tone={meta.tone} size={size} />;
}
