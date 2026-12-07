import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { numberVi } from './homeUi';

/**
 * Biểu đồ nhỏ của trang chủ. Màu phân loại lấy theo thứ tự cố định (đã kiểm mù màu bằng validator của skill dataviz,
 * sáng: #257de0 · #f47230 · #00b894; tối: #338ced · #e76624 · #00a888); "Chưa khai báo" luôn xám trung tính.
 * Nhận diện không chỉ bằng màu: luôn có chú giải + số trực tiếp.
 */
export const SERIES_COLORS = {
  s1: 'text-[#257de0] dark:text-[#338ced]',
  s2: 'text-[#f47230] dark:text-[#e76624]',
  s3: 'text-[#00b894] dark:text-[#00a888]',
  neutral: 'text-slate-300 dark:text-slate-600',
} as const;
export type SeriesColor = keyof typeof SERIES_COLORS;

/** Giá trị hex tương ứng (cho LineChart nhận màu dạng chuỗi). */
export const SERIES_HEX = { s1: '#257de0', s2: '#f47230', s3: '#00b894' } as const;

const pct = (v: number, total: number) => (total > 0 ? Math.round((v / total) * 100) : 0);

/* ------------------------------------------------------------------ Vòng tròn tỉ lệ */

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  color: SeriesColor;
  to?: string;
}

/** Vòng tròn tỉ lệ (≤ 4 phần): khe 2px giữa các phần, tổng ở giữa, chú giải kèm số + %. */
export const DonutChart: React.FC<{ slices: DonutSlice[]; centerLabel: string; size?: number }> = ({ slices, centerLabel, size = 132 }) => {
  const [hover, setHover] = useState<string | null>(null);
  const total = slices.reduce((s, x) => s + x.value, 0);
  const stroke = 16;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = total > 0 && slices.filter((s) => s.value > 0).length > 1 ? 2 : 0;
  let offset = 0;
  const active = slices.find((s) => s.key === hover);

  return (
    <div className="flex min-w-0 items-center gap-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${centerLabel}: ${slices.map((s) => `${s.label} ${s.value}`).join(', ')}`}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-foreground/[0.06]" />
          {total > 0 &&
            slices.map((s) => {
              if (s.value <= 0) return null;
              const len = (s.value / total) * c;
              const dash = Math.max(0, len - gap);
              const el = (
                <circle
                  key={s.key}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={hover === s.key ? stroke + 3 : stroke}
                  strokeDasharray={`${dash} ${c - dash}`}
                  strokeDashoffset={-offset}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  className={cn(SERIES_COLORS[s.color], 'cursor-default transition-[stroke-width] duration-150')}
                  onMouseEnter={() => setHover(s.key)}
                  onMouseLeave={() => setHover(null)}
                >
                  <title>{`${s.label}: ${numberVi(s.value)} (${pct(s.value, total)}%)`}</title>
                </circle>
              );
              offset += len;
              return el;
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl font-semibold leading-6 tabular-nums text-foreground">
            {active ? `${pct(active.value, total)}%` : numberVi(total)}
          </span>
          <span className="max-w-[80%] truncate text-[11px] text-muted-foreground">{active ? active.label : centerLabel}</span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-1">
        {slices.map((s) => {
          const row = (
            <>
              <span className={cn('h-2.5 w-2.5 shrink-0 rounded-sm bg-current', SERIES_COLORS[s.color])} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-xs text-foreground/90">{s.label}</span>
              <span className={cn('text-xs font-semibold tabular-nums', s.value === 0 ? 'text-muted-foreground/60' : 'text-foreground')}>
                {numberVi(s.value)}
              </span>
              <span className="w-9 text-right text-[11px] tabular-nums text-muted-foreground">{pct(s.value, total)}%</span>
            </>
          );
          const cls = cn(
            'flex min-h-7 items-center gap-2 rounded-md px-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring',
            hover === s.key && 'bg-foreground/[0.04]'
          );
          return (
            <li key={s.key} onMouseEnter={() => setHover(s.key)} onMouseLeave={() => setHover(null)}>
              {s.to ? (
                <Link to={s.to} className={cn(cls, 'hover:bg-foreground/[0.04]')}>
                  {row}
                </Link>
              ) : (
                <div className={cls}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/* ------------------------------------------------------------------ Thanh ngang (độ lớn, một sắc độ) */

export interface BarItem {
  key: string;
  label: string;
  value: number;
  to?: string;
  /** Làm nhạt thanh (vd. trạng thái đã đóng) — vẫn cùng sắc độ. */
  muted?: boolean;
}

/** Danh sách thanh ngang: nhãn trên thanh, số bên phải, % trong tooltip. Độ dài theo giá trị lớn nhất. */
export const HBarList: React.FC<{ items: BarItem[]; total?: number; className?: string }> = ({ items, total, className }) => {
  const max = Math.max(1, ...items.map((i) => i.value));
  const sum = total ?? items.reduce((s, i) => s + i.value, 0);
  return (
    <ul className={cn('space-y-1', className)}>
      {items.map((it) => {
        const inner = (
          <>
            <span className="relative min-w-0 flex-1">
              <span
                className={cn('absolute inset-y-0 left-0 rounded', it.muted ? 'bg-primary/[0.07]' : 'bg-primary/15 dark:bg-primary/25')}
                style={{ width: `${Math.max(it.value > 0 ? 2 : 0, (it.value / max) * 100)}%` }}
                aria-hidden="true"
              />
              <span className="relative block truncate px-2 py-1 text-xs text-foreground/90">{it.label}</span>
            </span>
            <span className={cn('w-12 shrink-0 text-right text-xs font-semibold tabular-nums', it.value === 0 ? 'text-muted-foreground/60' : 'text-foreground')}>
              {numberVi(it.value)}
            </span>
          </>
        );
        const title = `${it.label}: ${numberVi(it.value)} (${pct(it.value, sum)}%)`;
        return (
          <li key={it.key} title={title}>
            {it.to ? (
              <Link to={it.to} className="flex items-center gap-2 rounded-md outline-none hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring">
                {inner}
              </Link>
            ) : (
              <div className="flex items-center gap-2">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

/* ------------------------------------------------------------------ Thanh xếp chồng (cơ cấu) */

export const StackedBar: React.FC<{ parts: { key: string; label: string; value: number; className: string; to?: string }[] }> = ({ parts }) => {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div>
      <div className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-foreground/[0.06]">
        {total > 0 &&
          parts
            .filter((p) => p.value > 0)
            .map((p) => (
              <div key={p.key} className={cn('h-full first:rounded-l-full last:rounded-r-full', p.className)} style={{ width: `${(p.value / total) * 100}%` }} title={`${p.label}: ${numberVi(p.value)} (${pct(p.value, total)}%)`} />
            ))}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {parts.map((p) => {
          const body = (
            <>
              <span className="flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                <span className={cn('h-2 w-2 shrink-0 rounded-sm', p.className)} aria-hidden="true" />
                {p.label}
              </span>
              <span className={cn('block text-sm font-semibold tabular-nums', p.value === 0 ? 'text-muted-foreground/60' : 'text-foreground')}>{numberVi(p.value)}</span>
            </>
          );
          return p.to ? (
            <Link key={p.key} to={p.to} className="min-w-0 rounded-md px-1 py-0.5 hover:bg-foreground/[0.04]" title={`${p.label}: ${pct(p.value, total)}%`}>
              {body}
            </Link>
          ) : (
            <div key={p.key} className="min-w-0 px-1 py-0.5" title={`${p.label}: ${pct(p.value, total)}%`}>
              {body}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Ô số nhỏ trong khối */

export const MiniStat: React.FC<{ label: string; value: React.ReactNode; delta?: React.ReactNode; title?: string; to?: string }> = ({ label, value, delta, title, to }) => {
  const body = (
    <>
      <span className="block truncate text-[11px] text-muted-foreground" title={title ?? label}>{label}</span>
      <span className="flex items-baseline gap-1.5">
        <span className="text-lg font-semibold leading-6 tabular-nums text-foreground short:text-base">{value}</span>
        {delta}
      </span>
    </>
  );
  const cls = 'glass-tile block min-w-0 rounded-lg px-2.5 py-1.5';
  return to ? (
    <Link to={to} className={cn(cls, 'outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
};

/** Chênh lệch so với kỳ trước: chỉ hiện khi khác 0 (Rule 25 mục 6). */
export const Delta: React.FC<{ value: number; suffix?: string; title?: string }> = ({ value, suffix = '', title }) =>
  value === 0 ? null : (
    <span title={title} className={cn('text-[11px] font-semibold tabular-nums', value > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
      {value > 0 ? '+' : '−'}
      {numberVi(Math.abs(value))}
      {suffix}
    </span>
  );
