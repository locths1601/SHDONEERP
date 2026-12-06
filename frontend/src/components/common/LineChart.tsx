import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface LineSeries {
  key: string;
  label: string;
  /** Màu nét (hex) — dùng chung cho sáng/tối. */
  color: string;
  values: number[];
  /** Trục phải (khi độ lớn khác hẳn các đường còn lại, vd. tổng lũy kế). */
  axis?: 'left' | 'right';
  dashed?: boolean;
  /** Tô vùng chuyển màu dưới đường. */
  area?: boolean;
  /** Hiện nhãn giá trị (dạng viên thuốc) tại từng điểm. */
  showValues?: boolean;
}

interface LineChartProps {
  labels: string[];
  series: LineSeries[];
  height?: number;
  /** Nhãn đầy đủ cho tooltip (mặc định = labels). */
  tooltipLabels?: string[];
  formatValue?: (v: number) => string;
  /**
   * Miền trục tung: 'zero' bắt đầu từ 0 (đếm số lượng theo kỳ);
   * 'auto' ôm sát dữ liệu (thấy rõ dao động của chỉ số lớn, vd. tổng lũy kế).
   */
  yDomain?: { left?: 'zero' | 'auto'; right?: 'zero' | 'auto' };
  loading?: boolean;
  className?: string;
  /** Bấm vào một kỳ (điểm) trên biểu đồ — dùng để mở chi tiết dữ liệu của kỳ đó. */
  onPointClick?: (index: number) => void;
}

const PAD = { top: 24, right: 14, bottom: 24, left: 36 };

/** Chia trục theo bước "đẹp" (1, 2, 2.5, 5 × 10^n), hỗ trợ miền không bắt đầu từ 0. */
const niceScale = (rawMin: number, rawMax: number, ticks = 4) => {
  let min = rawMin;
  let max = rawMax;
  if (max === min) {
    // Đường phẳng: nới đều hai phía để đường nằm giữa vùng vẽ.
    const pad = Math.max(1, Math.abs(max) * 0.1);
    min = Math.max(0, min - pad);
    max = max + pad;
  }
  const raw = (max - min) / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  let hi = Math.ceil(max / step) * step;
  if (hi === max && rawMax > 0) hi += step; // chừa khoảng trống cho nhãn giá trị ở đỉnh
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Number(v.toFixed(6)));
  return { min: lo, max: hi, ticks: out };
};

/** Đường cong mượt kiểu "monotone" (Fritsch–Carlson): không vượt quá dữ liệu như spline thường. */
const monotonePath = (pts: Array<[number, number]>) => {
  const n = pts.length;
  if (n === 0) return '';
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0];
    slope[i] = (pts[i + 1][1] - pts[i][1]) / (dx[i] || 1);
  }
  const t: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    t[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  }
  t[n - 1] = slope[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / slope[i];
    const b = t[i + 1] / slope[i];
    const h = a * a + b * b;
    if (h > 9) {
      const k = 3 / Math.sqrt(h);
      t[i] = k * a * slope[i];
      t[i + 1] = k * b * slope[i];
    }
  }
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const h = dx[i] / 3;
    d += ` C${(x0 + h).toFixed(1)},${(y0 + t[i] * h).toFixed(1)} ${(x1 - h).toFixed(1)},${(y1 - t[i + 1] * h).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
};

const fmtDefault = (v: number) => v.toLocaleString('vi-VN');

/**
 * Biểu đồ đường SVG (không phụ thuộc thư viện): đường cong mượt, vùng tô chuyển màu,
 * nhãn giá trị tại điểm, hiệu ứng vẽ khi xuất hiện, rê chuột hiện đường dóng + tooltip.
 * Tự co giãn theo khung; trên màn hẹp tự thưa nhãn trục và nhãn giá trị.
 */
export const LineChart: React.FC<LineChartProps> = ({
  labels,
  series,
  height = 220,
  tooltipLabels,
  formatValue = fmtDefault,
  yDomain,
  loading,
  className,
  onPointClick,
}) => {
  const uid = useId().replace(/:/g, '');
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hasRight = series.some((s) => s.axis === 'right');
  const padRight = hasRight ? 42 : PAD.right;
  const innerW = Math.max(0, width - PAD.left - padRight);
  const innerH = height - PAD.top - PAD.bottom;
  const n = labels.length;

  const scales = useMemo(() => {
    const build = (axis: 'left' | 'right') => {
      const vals = series.filter((s) => (s.axis ?? 'left') === axis).flatMap((s) => s.values);
      if (vals.length === 0) return niceScale(0, 1);
      const mode = yDomain?.[axis] ?? 'zero';
      const lo = mode === 'auto' ? Math.min(...vals) : 0;
      return niceScale(Math.max(0, lo), Math.max(...vals));
    };
    return { left: build('left'), right: build('right') };
  }, [series, yDomain]);

  // Điểm cách đều, chừa nửa khoảng hai đầu để nhãn giá trị không bị cắt mép.
  const step = n > 0 ? innerW / n : 0;
  const x = (i: number) => PAD.left + step * (i + 0.5);
  const y = (v: number, axis: 'left' | 'right' = 'left') => {
    const sc = scales[axis];
    return PAD.top + innerH - ((v - sc.min) / (sc.max - sc.min || 1)) * innerH;
  };

  const labelEvery = Math.max(1, Math.ceil(36 / Math.max(1, step)));
  // Nhãn giá trị cần ~30px mỗi điểm; hẹp hơn thì hiện xen kẽ (luôn giữ điểm cuối).
  const valueEvery = Math.max(1, Math.ceil(30 / Math.max(1, step)));

  const onMove = (e: React.MouseEvent<SVGRectElement> | React.TouchEvent<SVGRectElement>) => {
    if (n === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0]?.clientX ?? 0 : e.clientX;
    const idx = Math.floor(((clientX - rect.left) / rect.width) * n);
    setHover(Math.min(n - 1, Math.max(0, idx)));
  };

  const pointsOf = (s: LineSeries) => s.values.map((v, i) => [x(i), y(v, s.axis)] as [number, number]);
  const baseY = PAD.top + innerH;
  // Khoá theo dữ liệu để hiệu ứng vẽ chạy lại khi đổi kỳ Tháng/Năm.
  const animKey = `${labels.join('|')}::${series.map((s) => s.values.join(',')).join(';')}`;

  return (
    <div className={cn('w-full', className)}>
      <style>{`
        @keyframes lc-draw-${uid} { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
        @keyframes lc-fade-${uid} { from { opacity: 0; } to { opacity: 1; } }
        .lc-draw-${uid} { stroke-dasharray: 1; stroke-dashoffset: 1; animation: lc-draw-${uid} 900ms cubic-bezier(.4,0,.2,1) forwards; }
        .lc-fade-${uid} { opacity: 0; animation: lc-fade-${uid} 500ms ease-out 450ms forwards; }
        @media (prefers-reduced-motion: reduce) {
          .lc-draw-${uid} { animation: none; stroke-dashoffset: 0; }
          .lc-fade-${uid} { animation: none; opacity: 1; }
        }
      `}</style>

      {/* Chú giải */}
      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
            <span
              className="inline-block h-[3px] w-4 rounded-full"
              style={{
                background: s.dashed ? `repeating-linear-gradient(90deg, ${s.color} 0 4px, transparent 4px 6px)` : s.color,
              }}
            />
            {s.label}
            {s.axis === 'right' && <span className="text-slate-400">(trục phải)</span>}
          </span>
        ))}
        {/* Rule 25 §6: gợi ý tĩnh không thành dòng chữ — tooltip khi rê chuột đã nói "Bấm để xem danh sách chi tiết". */}
        {onPointClick && <span className="sr-only">Bấm vào một điểm để xem chi tiết</span>}
      </div>

      <div ref={wrapRef} className="relative w-full select-none" style={{ height }}>
        {loading ? (
          <div className="h-full w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
        ) : width > 0 ? (
          <>
            <svg
              key={animKey}
              width={width}
              height={height}
              className="block overflow-visible"
              role="img"
              aria-label={series.map((s) => s.label).join(', ')}
            >
              <defs>
                {series.map((s) => (
                  <linearGradient key={s.key} id={`lc-grad-${uid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={s.color} stopOpacity={0.32} />
                    <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
                  </linearGradient>
                ))}
              </defs>

              {/* Lưới ngang + nhãn trục */}
              {scales.left.ticks.map((t) => (
                <g key={`l${t}`}>
                  <line
                    x1={PAD.left}
                    x2={PAD.left + innerW}
                    y1={y(t)}
                    y2={y(t)}
                    className="stroke-slate-200/80 dark:stroke-slate-700/70"
                    strokeWidth={1}
                  />
                  <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-slate-400 text-[10px] tabular-nums">
                    {formatValue(t)}
                  </text>
                </g>
              ))}
              {hasRight &&
                scales.right.ticks.map((t) => (
                  <text
                    key={`r${t}`}
                    x={PAD.left + innerW + 8}
                    y={y(t, 'right')}
                    dy="0.32em"
                    className="fill-slate-400 text-[10px] tabular-nums"
                  >
                    {formatValue(t)}
                  </text>
                ))}

              {/* Nhãn trục hoành */}
              {labels.map((l, i) =>
                i % labelEvery === 0 || i === n - 1 ? (
                  <text
                    key={`x${i}`}
                    x={x(i)}
                    y={height - 6}
                    textAnchor="middle"
                    className={cn(
                      'text-[10.5px] font-medium',
                      hover === i ? 'fill-slate-800 dark:fill-slate-100' : 'fill-slate-500 dark:fill-slate-400'
                    )}
                  >
                    {l}
                  </text>
                ) : null
              )}

              {/* Đường dóng khi rê chuột */}
              {hover !== null && (
                <line
                  x1={x(hover)}
                  x2={x(hover)}
                  y1={PAD.top - 8}
                  y2={baseY}
                  className="stroke-slate-300 dark:stroke-slate-600"
                  strokeDasharray="3 3"
                  pointerEvents="none"
                />
              )}

              {/* Vùng tô chuyển màu */}
              {series.map((s) => {
                if (!s.area || n === 0) return null;
                const pts = pointsOf(s);
                const d = `${monotonePath(pts)} L${pts[n - 1][0].toFixed(1)},${baseY} L${pts[0][0].toFixed(1)},${baseY} Z`;
                return <path key={`a${s.key}`} d={d} fill={`url(#lc-grad-${uid}-${s.key})`} className={`lc-fade-${uid}`} />;
              })}

              {/* Đường */}
              {series.map((s) => (
                <g key={s.key}>
                  {/* Quầng mờ phía sau nét chính cho cảm giác "nổi" */}
                  {!s.dashed && (
                    <path
                      d={monotonePath(pointsOf(s))}
                      fill="none"
                      stroke={s.color}
                      strokeOpacity={0.18}
                      strokeWidth={7}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      pathLength={1}
                      className={`lc-draw-${uid}`}
                    />
                  )}
                  <path
                    d={monotonePath(pointsOf(s))}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={s.dashed ? 2 : 3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    pathLength={s.dashed ? undefined : 1}
                    strokeDasharray={s.dashed ? '5 4' : undefined}
                    className={s.dashed ? `lc-fade-${uid}` : `lc-draw-${uid}`}
                  />
                </g>
              ))}

              {/* Điểm + nhãn giá trị */}
              {series.map((s) =>
                s.values.map((v, i) => {
                  const cx = x(i);
                  const cy = y(v, s.axis);
                  const active = hover === i;
                  // Bỏ nhãn của điểm bằng 0 cho đỡ rối (vẫn hiện khi rê chuột).
                  const showPill = s.showValues && (active || (v !== 0 && (i % valueEvery === 0 || i === n - 1)));
                  const text = formatValue(v);
                  const pillW = Math.max(20, text.length * 6 + 10);
                  return (
                    <g key={`${s.key}-${i}`} className={`lc-fade-${uid}`} pointerEvents="none">
                      <circle
                        cx={cx}
                        cy={cy}
                        r={active ? 5 : s.showValues ? 3.5 : 2.5}
                        fill={s.dashed ? '#fff' : s.color}
                        stroke={s.dashed ? s.color : '#fff'}
                        strokeWidth={s.dashed ? 1.5 : 2}
                        className={s.dashed ? 'dark:fill-slate-900' : 'dark:stroke-slate-900'}
                      />
                      {showPill && (
                        <g transform={`translate(${cx}, ${cy - 15})`}>
                          <rect x={-pillW / 2} y={-8} width={pillW} height={16} rx={4} fill={s.color} />
                          <rect
                            x={-pillW / 2}
                            y={-8}
                            width={pillW}
                            height={16}
                            rx={4}
                            fill="none"
                            stroke="#fff"
                            strokeOpacity={0.7}
                            strokeWidth={1}
                          />
                          <text y={0} dy="0.35em" textAnchor="middle" className="fill-white text-[10px] font-bold tabular-nums">
                            {text}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })
              )}

              <rect
                x={PAD.left}
                y={0}
                width={innerW}
                height={baseY}
                fill="transparent"
                className={onPointClick ? 'cursor-pointer' : undefined}
                onClick={(e) => {
                  if (!onPointClick || n === 0) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const idx = Math.floor(((e.clientX - rect.left) / rect.width) * n);
                  onPointClick(Math.min(n - 1, Math.max(0, idx)));
                }}
                onMouseMove={onMove}
                onMouseLeave={() => setHover(null)}
                onTouchStart={onMove}
                onTouchMove={onMove}
                onTouchEnd={() => setHover(null)}
              />
            </svg>

            {hover !== null && (
              <div
                className="pointer-events-none absolute z-10 min-w-[150px] rounded-lg border border-slate-200 bg-white/95 px-2.5 py-2 text-xs shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
                style={{
                  top: 4,
                  left: x(hover) > width / 2 ? undefined : x(hover) + 12,
                  right: x(hover) > width / 2 ? width - x(hover) + 12 : undefined,
                }}
              >
                <p className="mb-1 font-semibold text-slate-800 dark:text-slate-100">{(tooltipLabels ?? labels)[hover]}</p>
                {series.map((s) => {
                  const cur = s.values[hover] ?? 0;
                  const prev = hover > 0 ? s.values[hover - 1] : undefined;
                  const diff = prev === undefined ? null : cur - prev;
                  return (
                    <p key={s.key} className="flex items-center justify-between gap-3 text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                        {s.label}
                      </span>
                      <span className="tabular-nums">
                        <b className="text-slate-900 dark:text-slate-50">{formatValue(cur)}</b>
                        {diff !== null && diff !== 0 && (
                          <span className={cn('ml-1 text-[10px] font-semibold', diff > 0 ? 'text-emerald-600' : 'text-rose-600')}>
                            {diff > 0 ? '▲' : '▼'}
                            {formatValue(Math.abs(diff))}
                          </span>
                        )}
                      </span>
                    </p>
                  );
                })}
                {onPointClick && (
                  <p className="mt-1.5 border-t border-slate-100 pt-1 text-[10.5px] text-blue-600 dark:border-slate-800 dark:text-sky-400">
                    Bấm để xem danh sách chi tiết
                  </p>
                )}
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
};

/** Bộ chọn chu kỳ Tháng / Năm (segmented). */
export type ChartPeriod = 'month' | 'year';
export const PeriodToggle: React.FC<{ value: ChartPeriod; onChange: (v: ChartPeriod) => void }> = ({ value, onChange }) => (
  <div role="radiogroup" aria-label="Chu kỳ" className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
    {(
      [
        ['month', 'Tháng'],
        ['year', 'Năm'],
      ] as const
    ).map(([k, label]) => (
      <button
        key={k}
        type="button"
        role="radio"
        aria-checked={value === k}
        onClick={() => onChange(k)}
        className={cn(
          'h-6 rounded px-2.5 text-[11px] font-medium transition-colors',
          value === k
            ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
        )}
      >
        {label}
      </button>
    ))}
  </div>
);
