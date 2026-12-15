import React from 'react';
import { cn } from '@/lib/utils';
import { pct, type OrgUnitSummary } from './reportModel';

const SPARK_TONE = {
  success: 'stroke-emerald-500',
  danger: 'stroke-red-500',
  info: 'stroke-sky-500',
  neutral: 'stroke-slate-400',
} as const;

const SPARK_DOT: Record<keyof typeof SPARK_TONE, string> = {
  success: 'fill-emerald-500',
  danger: 'fill-red-500',
  info: 'fill-sky-500',
  neutral: 'fill-slate-400',
};

/**
 * Đường xu hướng nhỏ trong thẻ KPI (trang trí cho mắt — số liệu đọc được nằm ở biểu đồ lớn và tooltip).
 * Giá trị null (kỳ không có mẫu số) là khoảng trống, không vẽ thành 0.
 */
export const Sparkline: React.FC<{ values: (number | null | undefined)[]; tone?: keyof typeof SPARK_TONE; className?: string }> = ({
  values,
  tone = 'neutral',
  className,
}) => {
  const W = 64;
  const H = 18;
  const nums = values.filter((v): v is number => v != null);
  if (values.length < 2 || nums.length < 2) return null;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  const x = (i: number) => (i * W) / (values.length - 1);
  const y = (v: number) => H - 2 - ((v - min) / span) * (H - 4);
  let d = '';
  let pen = false;
  values.forEach((v, i) => {
    if (v == null) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
    pen = true;
  });
  const last = values[values.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className={cn('shrink-0 overflow-visible', className)} aria-hidden>
      <path d={d} fill="none" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={SPARK_TONE[tone]} />
      {last != null && <circle cx={x(values.length - 1)} cy={y(last)} r={2} className={SPARK_DOT[tone]} />}
    </svg>
  );
};

/** Hoàn thành kế hoạch theo đơn vị: thanh ngang + số quá hạn; bấm để lọc báo cáo theo đơn vị đó. */
export const OrgUnitBars: React.FC<{
  rows: OrgUnitSummary[];
  onSelect?: (row: OrgUnitSummary) => void;
}> = ({ rows, onSelect }) => (
  <ul className="space-y-1">
    {rows.map((r) => {
      const v = r.completionRate ?? 0;
      const clickable = Boolean(onSelect && r.orgUnitId);
      const body = (
        <>
          <div className="flex items-baseline justify-between gap-2 min-w-0">
            <span className="truncate text-[13px] font-medium text-slate-700 dark:text-slate-200">{r.name}</span>
            <span className="shrink-0 tabular-nums text-xs text-slate-500">
              {r.overdue > 0 && <span className="mr-2 font-semibold text-red-600 dark:text-red-400">{r.overdue} quá hạn</span>}
              <span className={cn('font-semibold', r.completionRate == null ? 'text-slate-400' : 'text-slate-700 dark:text-slate-200')}>{pct(r.completionRate)}</span>
            </span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-700/70 overflow-hidden">
            <div
              className={cn('h-full rounded-full', v >= 80 ? 'bg-emerald-500' : v >= 50 ? 'bg-sky-500' : 'bg-amber-500')}
              style={{ width: `${Math.max(0, Math.min(100, v))}%` }}
            />
          </div>
        </>
      );
      const title = `${r.name}: ${r.planDone}/${r.planned} việc kế hoạch đã xong · ${r.done} việc hoàn thành · ${r.people} nhân sự${r.attention ? ` · ${r.attention} cần chú ý` : ''}`;
      return (
        <li key={r.orgUnitId || 'none'}>
          {clickable ? (
            <button
              type="button"
              title={`${title} — bấm để lọc theo đơn vị`}
              onClick={() => onSelect?.(r)}
              className="w-full text-left rounded-md px-1.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              {body}
            </button>
          ) : (
            <div title={title} className="px-1.5 py-1">{body}</div>
          )}
        </li>
      );
    })}
  </ul>
);
