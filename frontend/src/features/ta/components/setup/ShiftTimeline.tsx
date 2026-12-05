import { cn } from '@/lib/utils';
import type { ShiftSegmentKind, ShiftTimeline as ShiftTimelineModel } from '../../utils/shiftTimeline';
import { formatDuration, formatOffset, formatOffsetRange } from '../../utils/timeOffset';

export const SEGMENT_KIND_LABELS: Record<ShiftSegmentKind, string> = {
  work: 'Làm việc',
  break: 'Nghỉ giữa ca',
  ot: 'OT',
};

/** Màu đoạn trên thanh thời gian (có cặp dark:) — dùng lại cho viền trái của từng dòng khoảng. */
export const SEGMENT_BAR_CLASS: Record<ShiftSegmentKind, string> = {
  work: 'bg-emerald-500 dark:bg-emerald-400',
  break: 'bg-slate-400 dark:bg-slate-500',
  ot: 'bg-amber-500 dark:bg-amber-400',
};

export const SEGMENT_ROW_BORDER_CLASS: Record<ShiftSegmentKind, string> = {
  work: 'border-l-emerald-500 dark:border-l-emerald-400',
  break: 'border-l-slate-400 dark:border-l-slate-500',
  ot: 'border-l-amber-500 dark:border-l-amber-400',
};

interface Props {
  timeline: ShiftTimelineModel;
  /** Chỉ số các khoảng đang có lỗi (tô viền đỏ trên thanh). */
  invalidIndexes?: ReadonlySet<number>;
  className?: string;
}

/**
 * Thanh thời gian của ca (0–24h, hoặc 0–48h khi ca có mốc sang hôm sau): đoạn làm việc / nghỉ / OT theo màu,
 * kèm tóm tắt giờ ca, giờ công chuẩn, tổng nghỉ và tổng OT. Chỉ để xem — chỉnh sửa ở các dòng bên dưới.
 */
export function ShiftTimeline({ timeline, invalidIndexes, className }: Props) {
  const { segments, ticks, spanMinutes } = timeline;
  const label = segments.length
    ? `Thanh thời gian ca ${spanMinutes > 1440 ? '0–48 giờ' : '0–24 giờ'}: ` +
      segments.map((sg) => `${formatOffsetRange(sg.start, sg.end)} ${sg.kind === 'ot' ? `OT${sg.otIndex}` : SEGMENT_KIND_LABELS[sg.kind].toLowerCase()}`).join('; ')
    : 'Thanh thời gian ca: chưa có khoảng hợp lệ';

  return (
    <div className={cn('space-y-1.5', className)} data-testid="ta-shift-timeline">
      {/* Tóm tắt — một dòng, tràn thì cuộn ngang trong khung */}
      <dl className="flex min-w-0 items-center gap-x-4 overflow-x-auto whitespace-nowrap text-xs text-slate-600 scrollbar-none dark:text-slate-300">
        <div className="flex shrink-0 items-center gap-1">
          <dt>Giờ ca:</dt>
          <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-100" data-testid="ta-shift-span">
            {timeline.shiftStart !== null && timeline.shiftEnd !== null
              ? `${formatOffsetRange(timeline.shiftStart, timeline.shiftEnd)} (${formatDuration(timeline.shiftMinutes)})`
              : '—'}
          </dd>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <dt>Giờ công chuẩn:</dt>
          <dd className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-300" data-testid="ta-shift-theory-minutes">
            {formatDuration(timeline.workMinutes)}
          </dd>
        </div>
        {timeline.breakMinutes > 0 && (
          <div className="flex shrink-0 items-center gap-1">
            <dt>Nghỉ:</dt>
            <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{formatDuration(timeline.breakMinutes)}</dd>
          </div>
        )}
        {timeline.otMinutes > 0 && (
          <div className="flex shrink-0 items-center gap-1">
            <dt>OT:</dt>
            <dd className="font-semibold tabular-nums text-amber-700 dark:text-amber-300">{formatDuration(timeline.otMinutes)}</dd>
          </div>
        )}
      </dl>

      <div role="img" aria-label={label}>
        <div className="relative h-5 overflow-hidden rounded-md border border-slate-200 bg-slate-100 short:h-4 dark:border-slate-700 dark:bg-slate-800">
          {ticks.slice(1, -1).map((t) => (
            <span
              key={t.minutes}
              aria-hidden
              className={cn(
                'absolute inset-y-0 w-px',
                t.isDayBoundary ? 'bg-slate-500 dark:bg-slate-300' : 'bg-slate-300/80 dark:bg-slate-600/80'
              )}
              style={{ left: `${t.leftPct}%` }}
            />
          ))}
          {segments.map((sg) => (
            <span
              key={sg.index}
              data-kind={sg.kind}
              title={`${formatOffsetRange(sg.start, sg.end)} · ${sg.kind === 'ot' ? `OT${sg.otIndex}` : SEGMENT_KIND_LABELS[sg.kind]} · ${formatDuration(sg.end - sg.start)}`}
              className={cn(
                'absolute inset-y-0 opacity-90',
                SEGMENT_BAR_CLASS[sg.kind],
                invalidIndexes?.has(sg.index) && 'ring-2 ring-inset ring-rose-600 dark:ring-rose-400'
              )}
              style={{ left: `${sg.leftPct}%`, width: `max(${sg.widthPct}%, 2px)` }}
            />
          ))}
        </div>
        <div className="relative h-4 text-[10px] tabular-nums text-slate-500 dark:text-slate-400" aria-hidden>
          {ticks.map((t, i) => (
            <span
              key={t.minutes}
              className={cn(
                'absolute top-0.5 whitespace-nowrap',
                i === 0 ? '' : i === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2',
                t.isDayBoundary && 'font-semibold text-slate-700 dark:text-slate-200'
              )}
              style={{ left: `${t.leftPct}%` }}
            >
              {t.isDayBoundary ? '00 (+1)' : t.label}
            </span>
          ))}
        </div>
      </div>

      <ul className="flex min-w-0 items-center gap-x-3 overflow-x-auto whitespace-nowrap text-[11px] text-slate-600 scrollbar-none dark:text-slate-300" aria-label="Chú giải thanh thời gian">
        {(['work', 'break', 'ot'] as ShiftSegmentKind[]).map((k) => (
          <li key={k} className="inline-flex shrink-0 items-center gap-1">
            <span className={cn('h-2.5 w-2.5 rounded-sm', SEGMENT_BAR_CLASS[k])} aria-hidden />
            {SEGMENT_KIND_LABELS[k]}
          </li>
        ))}
        {timeline.shiftStart !== null && (
          <li className="shrink-0 text-slate-400 dark:text-slate-500">
            Trục {spanMinutes > 1440 ? '00:00 → 24:00 hôm sau' : `00:00 → ${formatOffset(1439).slice(0, 2)}:59`}
          </li>
        )}
      </ul>
    </div>
  );
}
