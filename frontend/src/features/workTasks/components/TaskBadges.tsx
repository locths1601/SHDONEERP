import React from 'react';
import { AlertTriangle, Repeat } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { cn } from '@/lib/utils';
import {
  PRIORITY_LABELS,
  PRIORITY_VARIANT,
  STATUS_LABELS,
  STATUS_VARIANT,
  TREND_LABELS,
  TREND_REASON_LABELS,
  type TaskPriority,
  type TaskStatus,
} from '../types';

export const TaskStatusBadge: React.FC<{ status: TaskStatus; overdue?: boolean }> = ({ status, overdue }) => (
  <span className="inline-flex items-center gap-1">
    <Badge size="sm" variant={STATUS_VARIANT[status] ?? 'default'} className="whitespace-nowrap">
      {STATUS_LABELS[status] ?? status}
    </Badge>
    {overdue && (
      <Badge size="sm" variant="danger" className="whitespace-nowrap">
        <AlertTriangle className="w-3 h-3" aria-hidden /> Quá hạn
      </Badge>
    )}
  </span>
);

export const TaskPriorityBadge: React.FC<{ priority: TaskPriority }> = ({ priority }) => (
  <Badge size="sm" variant={PRIORITY_VARIANT[priority] ?? 'default'} className="whitespace-nowrap">
    {PRIORITY_LABELS[priority] ?? priority}
  </Badge>
);

export const RecurringMark: React.FC<{ source?: string }> = ({ source }) =>
  source === 'Recurring' ? (
    <span title="Công việc định kỳ" aria-label="Công việc định kỳ" className="inline-flex text-violet-500">
      <Repeat className="w-3.5 h-3.5" />
    </span>
  ) : null;

export const TrendBadge: React.FC<{ trend: string; reason?: string }> = ({ trend, reason }) => {
  const t = TREND_LABELS[trend] ?? { label: trend, variant: 'neutral' as const };
  const why = reason ? TREND_REASON_LABELS[reason] : undefined;
  return (
    <span title={why} className="relative inline-flex">
      <Badge size="sm" variant={t.variant} className="whitespace-nowrap">
        {t.label}
      </Badge>
      {why && <span className="sr-only">: {why}</span>}
    </span>
  );
};

export const ProgressBar: React.FC<{ value: number; className?: string }> = ({ value, className }) => {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={cn('flex items-center gap-2 min-w-[90px]', className)}>
      <div className="h-1.5 flex-1 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
        <div
          className={cn('h-full rounded-full', v >= 100 ? 'bg-emerald-500' : v >= 50 ? 'bg-sky-500' : 'bg-amber-500')}
          style={{ width: `${v}%` }}
        />
      </div>
      <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300 w-9 text-right">{v}%</span>
    </div>
  );
};

/** Thanh % tải: Thấp < 60 · Hợp lý 60–100 · Quá tải > 100. */
export const LoadBar: React.FC<{ percent: number; level: string }> = ({ percent, level }) => {
  const fill =
    level === 'Overloaded'
      ? 'bg-gradient-to-r from-orange-400 to-red-500'
      : level === 'Balanced'
        ? 'bg-gradient-to-r from-emerald-400 to-emerald-500'
        : 'bg-gradient-to-r from-sky-300 to-sky-400';
  const pill =
    level === 'Overloaded'
      ? 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
      : level === 'Balanced'
        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
        : 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300';
  const label = level === 'Overloaded' ? 'Quá tải' : level === 'Balanced' ? 'Hợp lý' : 'Thấp';
  return (
    <div className="flex items-center gap-2 min-w-[160px]" title={`Tải ${percent}% năng lực tuần`}>
      <div className="relative h-2 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div className={cn('h-full rounded-full transition-[width] duration-500', fill)} style={{ width: `${Math.max(Math.min(percent, 100), percent > 0 ? 3 : 0)}%` }} />
        {/* Vạch 60% — ngưỡng tải hợp lý */}
        <span className="absolute top-0 bottom-0 left-[60%] w-px bg-white/90 dark:bg-slate-900/80" aria-hidden />
      </div>
      <span className="text-xs tabular-nums w-10 text-right font-semibold text-slate-700 dark:text-slate-200">{percent}%</span>
      <span className={cn('text-[11px] font-medium rounded-md px-1.5 py-px w-[58px] text-center whitespace-nowrap', pill)}>{label}</span>
    </div>
  );
};

/** Chênh lệch kỳ này so kỳ trước: ▲ +2 / ▼ -1. `higherIsBetter` đổi màu cho chỉ số tiêu cực (quá hạn).
 *  Rule 25 §6: không đổi (0) thì không hiện chữ "±0" — chỉ để lại cho trình đọc màn hình. */
export const Delta: React.FC<{ prev: number; cur: number; higherIsBetter?: boolean }> = ({ prev, cur, higherIsBetter = true }) => {
  const d = cur - prev;
  if (d === 0) return <span className="sr-only">không đổi so với kỳ trước</span>;
  const good = higherIsBetter ? d > 0 : d < 0;
  return (
    <span className={cn('text-[11px] font-medium tabular-nums', good ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400')}>
      {d > 0 ? '▲ +' : '▼ '}
      {Number.isInteger(d) ? d : d.toFixed(1)}
    </span>
  );
};
