import { StatusBadge } from '@/components/common';
import { EMPLOYEE_STATUS_LABELS } from '@/lib/hrmLabels';

/** Miễn chấm công: chỉ nêu khi có (số ít nhân viên) để cột không nhiễu — Rule 20: trạng thái luôn có màu ngữ nghĩa. */
export function ExemptBadge({ exempt }: { exempt: boolean }) {
  return exempt ? (
    <StatusBadge status="Exempt" label="Miễn chấm công" tone="warning" size="sm" />
  ) : (
    <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
  );
}

/** Nhân viên đã nghỉ việc vẫn giữ mã máy cho tới khi HR gỡ — đánh dấu để HR nhận ra. */
export function ResignedBadge({ status }: { status: string | null | undefined }) {
  if (status !== 'Resigned') return null;
  const label = EMPLOYEE_STATUS_LABELS.Resigned;
  return <StatusBadge status="Resigned" label={label.label} tone={label.tone} size="sm" />;
}
