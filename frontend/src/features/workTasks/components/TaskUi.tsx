import React from 'react';
import { Link } from 'react-router-dom';
import { Flag } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PRIORITY_LABELS, STATUS_LABELS, type TaskPriority, type TaskStatus } from '../types';

/**
 * Bộ thành phần giao diện gọn cho module Công việc.
 * Nguyên tắc: mật độ cao, chữ 13px, viền mảnh, màu chỉ dùng cho ý nghĩa (trạng thái / mức độ),
 * số liệu quan trọng nổi bật bằng độ đậm thay vì khối màu lớn.
 */

// ------------------------------------------------------------------ Avatar

const AVATAR_TONES = [
  'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-200',
  'bg-violet-100 text-violet-700 dark:bg-violet-900/60 dark:text-violet-200',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200',
  'bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-200',
  'bg-teal-100 text-teal-700 dark:bg-teal-900/60 dark:text-teal-200',
  'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-200',
];

const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};

export const initialsOf = (name?: string | null) =>
  (name ?? '?')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || '?';

export const Avatar: React.FC<{ name?: string | null; size?: 'xs' | 'sm' | 'md'; className?: string; title?: string }> = ({ name, size = 'sm', className, title }) => (
  <span
    title={title ?? name ?? ''}
    className={cn(
      'inline-flex items-center justify-center rounded-full font-semibold shrink-0 select-none',
      size === 'xs' ? 'w-5 h-5 text-[9px]' : size === 'sm' ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-xs',
      AVATAR_TONES[hash(name ?? '') % AVATAR_TONES.length],
      className
    )}
  >
    {initialsOf(name)}
  </span>
);

export const AvatarName: React.FC<{ name?: string | null; you?: boolean; className?: string }> = ({ name, you, className }) => (
  <span className={cn('inline-flex items-center gap-1.5 min-w-0', className)}>
    <Avatar name={name} size="xs" />
    <span className="truncate">{you ? 'Tôi' : name}</span>
  </span>
);

// ------------------------------------------------------------------ Trạng thái & ưu tiên

const STATUS_DOT: Record<TaskStatus, string> = {
  Todo: 'bg-slate-300 dark:bg-slate-600',
  InProgress: 'bg-sky-500',
  Blocked: 'bg-red-500',
  InReview: 'bg-amber-500',
  PendingApproval: 'bg-amber-500',
  Done: 'bg-emerald-500',
  Cancelled: 'bg-slate-300',
};

/** Chấm màu + nhãn trạng thái — nhẹ hơn badge viền. */
export const StatusDot: React.FC<{ status: TaskStatus; showLabel?: boolean; className?: string }> = ({ status, showLabel = true, className }) => (
  <span className={cn('inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap', className)}>
    <span className={cn('w-2 h-2 rounded-full shrink-0', STATUS_DOT[status])} aria-hidden />
    {showLabel ? STATUS_LABELS[status] : <span className="sr-only">{STATUS_LABELS[status]}</span>}
  </span>
);

const FLAG_TONE: Record<TaskPriority, string> = {
  Low: 'text-slate-300 dark:text-slate-600',
  Normal: 'text-slate-300 dark:text-slate-600',
  High: 'text-amber-500',
  Urgent: 'text-red-500',
};

/** Cờ ưu tiên — chỉ nổi màu với Cao / Khẩn cấp. */
export const PriorityFlag: React.FC<{ priority: TaskPriority; className?: string }> = ({ priority, className }) => (
  <Flag
    className={cn('w-3.5 h-3.5 shrink-0', FLAG_TONE[priority], (priority === 'High' || priority === 'Urgent') && 'fill-current', className)}
    aria-label={`Ưu tiên ${PRIORITY_LABELS[priority]}`}
  />
);

// ------------------------------------------------------------------ Dải KPI gọn

export type StatTone = 'neutral' | 'danger' | 'warning' | 'info' | 'success' | 'violet';

const TONE: Record<StatTone, { active: string; num: string }> = {
  neutral: { active: 'border-slate-200 dark:border-slate-700', num: 'text-slate-900 dark:text-white' },
  danger: { active: 'border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30', num: 'text-red-600 dark:text-red-400' },
  warning: { active: 'border-orange-200 bg-orange-50/70 dark:border-orange-900 dark:bg-orange-950/30', num: 'text-orange-600 dark:text-orange-400' },
  info: { active: 'border-sky-200 bg-sky-50/70 dark:border-sky-900 dark:bg-sky-950/30', num: 'text-sky-700 dark:text-sky-300' },
  success: { active: 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30', num: 'text-emerald-600 dark:text-emerald-400' },
  violet: { active: 'border-violet-200 bg-violet-50/70 dark:border-violet-900 dark:bg-violet-950/30', num: 'text-violet-600 dark:text-violet-300' },
};

export interface StatItem {
  key: string;
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  tone?: StatTone;
  /** Tô màu khi giá trị > 0; số 0 hiển thị mờ. */
  muted?: boolean;
  to?: string;
  onClick?: () => void;
  hint?: string;
}

/** Dải chỉ số nhỏ gọn (cao ~36px) — thay cho thẻ KPI lớn. */
export const StatStrip: React.FC<{ items: StatItem[]; className?: string }> = ({ items, className }) => (
  <div className={cn('flex items-stretch gap-1.5 overflow-x-auto min-w-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}>
    {items.map((it) => {
      const tone = TONE[it.muted ? 'neutral' : it.tone ?? 'neutral'];
      const body = (
        <>
          {it.icon && <span className={cn('shrink-0', it.muted ? 'text-slate-400' : tone.num)}>{it.icon}</span>}
          <span className={cn('text-[15px] font-semibold tabular-nums leading-none', it.muted ? 'text-slate-400' : tone.num)}>{it.value}</span>
          <span className={cn('text-xs whitespace-nowrap', it.muted ? 'text-slate-400' : 'text-slate-600 dark:text-slate-300')}>{it.label}</span>
        </>
      );
      const cls = cn(
        'inline-flex items-center gap-1.5 h-9 short:h-8 px-2.5 rounded-lg border bg-white dark:bg-slate-900 shrink-0 transition-colors',
        tone.active,
        (it.to || it.onClick) && 'hover:border-slate-400 dark:hover:border-slate-500 cursor-pointer'
      );
      if (it.to)
        return (
          <Link key={it.key} to={it.to} className={cls} title={it.hint}>
            {body}
          </Link>
        );
      if (it.onClick)
        return (
          <button key={it.key} type="button" onClick={it.onClick} className={cls} title={it.hint}>
            {body}
          </button>
        );
      return (
        <div key={it.key} className={cls} title={it.hint}>
          {body}
        </div>
      );
    })}
  </div>
);

// ------------------------------------------------------------------ Khung section

export const Section: React.FC<{
  title: React.ReactNode;
  icon?: React.ReactNode;
  count?: number;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  tone?: 'default' | 'danger';
}> = ({ title, icon, count, actions, children, className, bodyClassName, tone = 'default' }) => (
  <section
    className={cn(
      'rounded-xl border bg-white dark:bg-slate-900 min-w-0 flex flex-col shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
      tone === 'danger' ? 'border-red-200 dark:border-red-900/70' : 'border-slate-200/80 dark:border-slate-800',
      className
    )}
  >
    <header className="flex items-center gap-2 px-3.5 h-10 short:h-9 border-b border-slate-100 dark:border-slate-800 shrink-0">
      {icon && <span className="shrink-0">{icon}</span>}
      <h2 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate">{title}</h2>
      {count !== undefined && (
        <span className="text-[11px] font-medium tabular-nums rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-1.5">{count}</span>
      )}
      <div className="ml-auto flex items-center gap-1">{actions}</div>
    </header>
    <div className={cn('flex-1 min-h-0', bodyClassName)}>{children}</div>
  </section>
);

// ------------------------------------------------------------------ Segmented control

export interface SegmentOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  count?: number;
  /** Màu số đếm khi > 0 (vd. 'text-red-600'). */
  countTone?: string;
  title?: string;
}

/**
 * Nhóm nút dạng "viên thuốc" một hàng (thay cho nhiều chip rời) — gọn, dễ quét mắt.
 * Không xuống dòng; đặt trong vùng `overflow-x-auto` nếu có thể thiếu chỗ.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className,
  iconOnlyBelow,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  className?: string;
  /** Ẩn nhãn chữ dưới breakpoint này (chỉ còn icon + title). */
  iconOnlyBelow?: 'sm' | 'md' | 'lg';
}) {
  const hideLabel = iconOnlyBelow === 'sm' ? 'hidden sm:inline' : iconOnlyBelow === 'md' ? 'hidden md:inline' : iconOnlyBelow === 'lg' ? 'hidden lg:inline' : '';
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn('inline-flex items-center gap-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-0.5 shrink-0', className)}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.title ?? (typeof o.label === 'string' ? o.label : undefined)}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400',
              size === 'sm' ? 'h-[23px] short:h-[18px] px-2 text-xs' : 'h-6 short:h-[23px] px-2.5 text-[13px]',
              active
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-200/80 dark:ring-slate-700'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            {o.icon}
            <span className={cn(o.icon ? hideLabel : '')}>{o.label}</span>
            {o.count !== undefined && (
              <span className={cn('tabular-nums text-[11px]', o.count > 0 && o.countTone ? cn(o.countTone, 'font-semibold') : 'opacity-60')}>{o.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ Nhóm pill chọn (trong popover lọc)

export function OptionPills<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; dot?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value || 'any'}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.value)}
              className={cn(
                'inline-flex items-center gap-1.5 h-[23px] px-2.5 rounded-full border text-[12px] font-medium transition-colors',
                active
                  ? 'bg-slate-900 border-slate-900 text-white dark:bg-white dark:border-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
              )}
            >
              {o.dot && <span className={cn('w-2 h-2 rounded-full', o.dot)} aria-hidden />}
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export const STATUS_DOT_CLASS = STATUS_DOT;

/** Vòng tiến độ nhỏ (SVG). */
export const ProgressRing: React.FC<{ value: number; size?: number; stroke?: number; className?: string; label?: React.ReactNode }> = ({
  value,
  size = 40,
  stroke = 4,
  className,
  label,
}) => {
  const v = Math.max(0, Math.min(100, value));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className={cn('relative inline-flex items-center justify-center shrink-0', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} className="fill-none stroke-slate-200 dark:stroke-slate-700" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (v / 100) * c}
          className={cn('fill-none transition-[stroke-dashoffset] duration-500', v >= 100 ? 'stroke-emerald-500' : 'stroke-sky-500')}
        />
      </svg>
      <span className="absolute text-[10px] font-semibold tabular-nums">{label ?? `${v}%`}</span>
    </span>
  );
};
