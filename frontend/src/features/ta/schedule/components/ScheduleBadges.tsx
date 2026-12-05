import { StatusBadge, type StatusTone } from '@/components/common/StatusBadge';
import type { TaBadgeSize } from '../../shared';
import { OVERRIDE_SOURCE_LABELS, RESOLVED_SOURCE_LABELS, SCOPE_TYPE_LABELS } from '../constants';
import type { TaOverrideSource, TaResolvedSource, TaScheduleScopeType } from '../types';
import {
  ASSIGNMENT_STATUS_LABELS,
  RESOLVED_DAY_KIND_LABELS,
  describeAssignmentStatus,
  getAssignmentStatus,
  type TaAssignmentStatus,
  type TaResolvedDayKind,
} from '../utils/schedule';

/**
 * Nhãn trạng thái / phân loại của lịch làm việc — `StatusBadge` có tông ngữ nghĩa (Rule 20 mục 1).
 * Các mã ở đây mang nghĩa riêng của chấm công nên ép `tone` tại một chỗ thay vì tô màu rải rác.
 */

/** Tầng gán lịch: càng cụ thể càng nổi (nhân viên → đơn vị → chi nhánh → pháp nhân → toàn tập đoàn). */
export const SCOPE_TYPE_TONE: Record<TaScheduleScopeType, StatusTone> = {
  Employee: 'info',
  OrgUnit: 'purple',
  Branch: 'success',
  LegalEntity: 'neutral',
  Global: 'neutral',
};

/** Nguồn lịch của một ngày: đổi ca = cảnh báo (ngoại lệ), chưa gán = đỏ (cần xử lý), còn lại theo tầng gán lịch. */
export const RESOLVED_SOURCE_TONE: Record<TaResolvedSource, StatusTone> = {
  DailyOverride: 'warning',
  ...SCOPE_TYPE_TONE,
  None: 'danger',
};

export const OVERRIDE_SOURCE_TONE: Record<TaOverrideSource, StatusTone> = {
  Manual: 'neutral',
  Import: 'info',
  MissionWeekend: 'purple',
};

export const ASSIGNMENT_STATUS_TONE: Record<TaAssignmentStatus, StatusTone> = {
  Active: 'success',
  Upcoming: 'info',
  Ended: 'neutral',
};

export const DAY_KIND_TONE: Record<TaResolvedDayKind, StatusTone> = {
  Workday: 'success',
  Weekend: 'neutral',
  Holiday: 'danger',
  Compensatory: 'info',
  None: 'warning',
};

export function ScopeTypeBadge({ scopeType, size = 'sm' }: { scopeType: TaScheduleScopeType; size?: TaBadgeSize }) {
  return <StatusBadge status={scopeType} label={SCOPE_TYPE_LABELS[scopeType] ?? scopeType} tone={SCOPE_TYPE_TONE[scopeType] ?? 'neutral'} size={size} />;
}

export function OverrideSourceBadge({ source, size = 'sm' }: { source: TaOverrideSource | string; size?: TaBadgeSize }) {
  const known = source as TaOverrideSource;
  return <StatusBadge status={source} label={OVERRIDE_SOURCE_LABELS[known] ?? source} tone={OVERRIDE_SOURCE_TONE[known] ?? 'neutral'} size={size} />;
}

/** Trạng thái hiệu lực của gán lịch (đang / sắp / đã kết thúc) suy từ khoảng hiệu lực so với hôm nay. */
export function AssignmentStatusBadge({
  effectiveFrom,
  effectiveTo,
  today,
  size = 'sm',
}: {
  effectiveFrom: string;
  effectiveTo?: string | null;
  today?: string;
  size?: TaBadgeSize;
}) {
  const status = getAssignmentStatus(effectiveFrom, effectiveTo, today);
  return (
    <span title={describeAssignmentStatus(effectiveFrom, effectiveTo, today)}>
      <StatusBadge status={status} label={ASSIGNMENT_STATUS_LABELS[status]} tone={ASSIGNMENT_STATUS_TONE[status]} size={size} />
    </span>
  );
}

/** Nguồn lịch của một ngày (nhãn ngắn trên ô lịch, nhãn dài trong chi tiết / chú giải). */
export function ResolvedSourceBadge({
  source,
  long,
  title,
  size = 'sm',
  className,
}: {
  source: TaResolvedSource;
  long?: boolean;
  title?: string;
  size?: TaBadgeSize;
  className?: string;
}) {
  const meta = RESOLVED_SOURCE_LABELS[source] ?? RESOLVED_SOURCE_LABELS.None;
  return (
    <span title={title ?? meta.long} className="inline-flex shrink-0">
      <StatusBadge status={source} label={long ? meta.long : meta.short} tone={RESOLVED_SOURCE_TONE[source] ?? 'neutral'} size={size} className={className} />
    </span>
  );
}

export function DayKindBadge({ kind, label, size = 'sm' }: { kind: TaResolvedDayKind; label?: string; size?: TaBadgeSize }) {
  return <StatusBadge status={kind} label={label ?? RESOLVED_DAY_KIND_LABELS[kind]} tone={DAY_KIND_TONE[kind]} size={size} />;
}
