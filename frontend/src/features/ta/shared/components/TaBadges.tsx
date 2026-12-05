import { StatusBadge } from '@/components/common/StatusBadge';

/**
 * Nhãn trạng thái / phân loại dùng chung của module TA — luôn là `StatusBadge` có tông ngữ nghĩa (Rule 20 mục 1).
 * Nhãn mang nghĩa riêng của một khu vực nằm ở khu vực đó (`setup/components/SetupBadges`, `schedule/components/ScheduleBadges`).
 */

export type TaBadgeSize = 'sm' | 'md';

/** Phạm vi của mục thiết lập: dùng chung tập đoàn hay riêng một pháp nhân. */
export function TaScopeBadge({
  legalEntityId,
  legalEntityName,
  size = 'sm',
}: {
  legalEntityId: string | null | undefined;
  legalEntityName?: string | null;
  size?: TaBadgeSize;
}) {
  if (!legalEntityId) return <StatusBadge status="GroupWide" label="Chung tập đoàn" tone="neutral" size={size} />;
  const name = legalEntityName ?? 'Riêng pháp nhân';
  return (
    <span className="inline-flex min-w-0 max-w-[150px]" title={`Riêng pháp nhân: ${name}`}>
      <StatusBadge status="LegalEntity" label={name} tone="info" size={size} className="max-w-full [&>span:last-child]:min-w-0 [&>span:last-child]:truncate" />
    </span>
  );
}

/** Cờ có / không (vd. "Trừ phép", "Bắt buộc đi làm"): có = xanh, không = xám. */
export function YesNoBadge({ value, yes = 'Có', no = 'Không', size = 'sm' }: { value: boolean; yes?: string; no?: string; size?: TaBadgeSize }) {
  return <StatusBadge status={value ? 'Yes' : 'No'} label={value ? yes : no} tone={value ? 'success' : 'neutral'} size={size} />;
}

/** Nhãn "Nghỉ" / "Ngày nghỉ" của mẫu ngày không có ca. */
export function OffDayBadge({ label = 'Nghỉ', size = 'sm' }: { label?: string; size?: TaBadgeSize }) {
  return <StatusBadge status="Off" label={label} tone="neutral" size={size} />;
}
