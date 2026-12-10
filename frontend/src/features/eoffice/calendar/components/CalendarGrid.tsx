import { useMemo } from 'react';
import { Lock, MapPin, Video } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  addDays,
  chipClass,
  dayMonth,
  hhmm,
  startOfMonth,
  startOfWeek,
  todayVn,
  vnParts,
  WEEKDAY_SHORT,
  type DayKey,
} from '../calendarUi';
import type { CalendarEventListItem } from '../types';

export type CalendarMode = 'day' | 'week' | 'month';

interface Props {
  mode: CalendarMode;
  anchor: DayKey;
  events: CalendarEventListItem[];
  onSelectEvent: (id: string) => void;
  /** Bấm vào ô trống: thêm lịch bắt đầu ở ngày / phút đó (phút làm tròn 30). Không truyền = không cho thêm. */
  onCreateAt?: (day: DayKey, minutes: number | null) => void;
  /** Khung giờ hiện mặc định (phút), ví dụ khung đặt phòng 07:00–20:00. */
  workStartMinutes?: number;
  workEndMinutes?: number;
}

const HOUR_PX = 44;

/** Ngày đầu / ngày sau cùng mà lưới đang hiển thị (để tính khoảng tải dữ liệu). */
export function visibleRange(mode: CalendarMode, anchor: DayKey): { from: DayKey; to: DayKey; days: DayKey[] } {
  if (mode === 'day') return { from: anchor, to: addDays(anchor, 1), days: [anchor] };
  if (mode === 'week') {
    const from = startOfWeek(anchor);
    const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    return { from, to: addDays(from, 7), days };
  }
  const from = startOfWeek(startOfMonth(anchor));
  const days = Array.from({ length: 42 }, (_, i) => addDays(from, i));
  return { from, to: addDays(from, 42), days };
}

interface Placed {
  event: CalendarEventListItem;
  top: number;
  height: number;
  col: number;
  cols: number;
  startMin: number;
  endMin: number;
}

/** Sự kiện có giờ trong một ngày → vị trí trên cột; các sự kiện chồng nhau chia đều bề ngang. */
export function layoutDay(day: DayKey, events: CalendarEventListItem[], fromMin: number): Placed[] {
  const items = events
    .map((e) => {
      const s = vnParts(e.startUtc);
      const en = vnParts(e.endUtc);
      const startMin = s.day < day ? 0 : s.minutes;
      const endMin = en.day > day ? 1440 : en.minutes;
      return { event: e, startMin, endMin: Math.max(endMin, startMin + 15) };
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const placed: Placed[] = [];
  let cluster: Placed[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((p) => p.col + 1));
    cluster.forEach((p) => (p.cols = cols));
    placed.push(...cluster);
    cluster = [];
  };
  for (const it of items) {
    if (it.startMin >= clusterEnd && cluster.length) flush();
    const used = new Set(cluster.filter((p) => p.endMin > it.startMin).map((p) => p.col));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({
      event: it.event,
      startMin: it.startMin,
      endMin: it.endMin,
      top: ((it.startMin - fromMin) / 60) * HOUR_PX,
      height: Math.max(18, ((it.endMin - it.startMin) / 60) * HOUR_PX - 2),
      col,
      cols: 1,
    });
    clusterEnd = Math.max(clusterEnd, it.endMin);
  }
  if (cluster.length) flush();
  return placed;
}

const isTimed = (e: CalendarEventListItem) => !e.isAllDay && vnParts(e.startUtc).day === vnParts(new Date(new Date(e.endUtc).getTime() - 1)).day;

/** Sự kiện có mặt trong ngày (theo giờ Việt Nam). */
const coversDay = (e: CalendarEventListItem, day: DayKey) =>
  vnParts(e.startUtc).day <= day && vnParts(new Date(new Date(e.endUtc).getTime() - 1)).day >= day;

function EventIcon({ e }: { e: CalendarEventListItem }) {
  if (e.isPrivate && e.accessLevel === 'Full') return <Lock className="h-3 w-3 shrink-0" aria-label="Riêng tư" />;
  if (e.locationKind === 'Online') return <Video className="h-3 w-3 shrink-0" aria-label="Trực tuyến" />;
  if (e.locationKind === 'External') return <MapPin className="h-3 w-3 shrink-0" aria-label="Bên ngoài" />;
  return null;
}

function Chip({ e, onSelect, compact }: { e: CalendarEventListItem; onSelect: (id: string) => void; compact?: boolean }) {
  const cancelled = e.status === 'Cancelled';
  const declined = e.myResponse === 'Declined';
  const where = e.roomName ?? (e.locationKind === 'Online' ? 'Trực tuyến' : e.address);
  const tip = [e.title, `${hhmm(vnParts(e.startUtc).minutes)}–${hhmm(vnParts(e.endUtc).minutes)}`, where, e.hostName].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      onClick={(ev) => {
        ev.stopPropagation();
        onSelect(e.id);
      }}
      title={tip}
      className={cn(
        'flex w-full min-w-0 items-center gap-1 rounded-sm border-l-[3px] px-1 text-left text-2xs leading-4 hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500',
        chipClass(e.eventTypeColor),
        compact ? 'h-[18px]' : 'h-full flex-col items-start py-0.5',
        (cancelled || declined) && 'opacity-60',
        e.myResponse === 'Pending' && 'border-dashed',
      )}
    >
      <span className={cn('flex w-full min-w-0 items-center gap-1 font-medium', cancelled && 'line-through')}>
        <EventIcon e={e} />
        <span className="truncate">{e.title}</span>
      </span>
      {!compact && where && <span className="w-full truncate opacity-80">{where}</span>}
    </button>
  );
}

/** Lưới Lịch công tác (EO-11): ngày / tuần dạng cột giờ, tháng dạng ô ngày. Dữ liệu đã che theo quyền ở máy chủ. */
export function CalendarGrid({ mode, anchor, events, onSelectEvent, onCreateAt, workStartMinutes = 7 * 60, workEndMinutes = 20 * 60 }: Props) {
  const today = todayVn();
  const { days } = useMemo(() => visibleRange(mode, anchor), [mode, anchor]);

  if (mode === 'month') {
    const month = anchor.slice(0, 7);
    return (
      <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800" role="grid" aria-label="Lịch tháng">
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-2xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900" role="row">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => <div key={d} className="py-1" role="columnheader">{WEEKDAY_SHORT[d]}</div>)}
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
          {days.map((day) => {
            const list = events.filter((e) => coversDay(e, day)).sort((a, b) => a.startUtc.localeCompare(b.startUtc));
            const outside = day.slice(0, 7) !== month;
            return (
              <div
                key={day}
                role="gridcell"
                aria-label={day}
                onClick={onCreateAt ? () => onCreateAt(day, null) : undefined}
                className={cn(
                  'flex min-h-[72px] min-w-0 flex-col gap-0.5 border-b border-r border-slate-100 p-1 dark:border-slate-800',
                  outside && 'bg-slate-50/60 dark:bg-slate-900/40',
                  onCreateAt && 'cursor-pointer hover:bg-sky-50/40 dark:hover:bg-sky-950/20',
                )}
              >
                <span className={cn('self-start rounded px-1 text-2xs tabular-nums', day === today ? 'bg-sky-600 font-semibold text-white' : outside ? 'text-slate-400' : 'text-slate-600 dark:text-slate-300')}>
                  {Number(day.slice(8, 10))}
                </span>
                {list.slice(0, 3).map((e) => <Chip key={e.id} e={e} onSelect={onSelectEvent} compact />)}
                {list.length > 3 && <span className="px-1 text-2xs text-slate-500">+{list.length - 3} lịch khác</span>}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const timed = events.filter(isTimed);
  const allDay = events.filter((e) => !isTimed(e));
  let fromMin = Math.floor(Math.min(workStartMinutes, 8 * 60) / 60) * 60;
  let toMin = Math.ceil(Math.max(workEndMinutes, 18 * 60) / 60) * 60;
  for (const e of timed) {
    fromMin = Math.min(fromMin, Math.floor(vnParts(e.startUtc).minutes / 60) * 60);
    toMin = Math.max(toMin, Math.ceil(vnParts(e.endUtc).minutes / 60) * 60 || 1440);
  }
  const hours = Array.from({ length: (toMin - fromMin) / 60 }, (_, i) => fromMin + i * 60);
  const cols = `3rem repeat(${days.length}, minmax(0, 1fr))`;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
      <div className="grid border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900" style={{ gridTemplateColumns: cols }}>
        <div />
        {days.map((day) => (
          <div key={day} className="min-w-0 border-l border-slate-200 px-1 py-1 text-center dark:border-slate-800">
            <div className={cn('text-2xs font-semibold', day === today ? 'text-sky-700 dark:text-sky-300' : 'text-slate-500')}>
              {WEEKDAY_SHORT[new Date(`${day}T00:00:00Z`).getUTCDay()]} {dayMonth(day)}
            </div>
            <div className="mt-0.5 space-y-0.5">
              {allDay.filter((e) => coversDay(e, day)).map((e) => <Chip key={e.id} e={e} onSelect={onSelectEvent} compact />)}
            </div>
          </div>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative grid" style={{ gridTemplateColumns: cols, height: hours.length * HOUR_PX }}>
          <div className="relative">
            {hours.map((h, i) => (
              <div key={h} className="absolute right-1 -translate-y-1/2 text-2xs tabular-nums text-slate-400" style={{ top: i * HOUR_PX }}>
                {i === 0 ? '' : hhmm(h)}
              </div>
            ))}
          </div>
          {days.map((day) => (
            <div
              key={day}
              className={cn('relative border-l border-slate-200 dark:border-slate-800', day === today && 'bg-sky-50/30 dark:bg-sky-950/10', onCreateAt && 'cursor-pointer')}
              onClick={
                onCreateAt
                  ? (ev) => {
                      const rect = (ev.currentTarget as HTMLDivElement).getBoundingClientRect();
                      const minute = fromMin + Math.floor(((ev.clientY - rect.top) / HOUR_PX) * 2) * 30;
                      onCreateAt(day, Math.max(0, Math.min(1410, minute)));
                    }
                  : undefined
              }
              aria-label={`Ngày ${day}`}
            >
              {hours.map((h, i) => (
                <div key={h} className={cn('absolute inset-x-0 border-t border-slate-100 dark:border-slate-800/70', (h < workStartMinutes || h >= workEndMinutes) && 'bg-slate-50/70 dark:bg-slate-900/40')}
                  style={{ top: i * HOUR_PX, height: HOUR_PX }} />
              ))}
              {layoutDay(day, timed.filter((e) => coversDay(e, day)), fromMin).map((p) => (
                <div
                  key={p.event.id}
                  className="absolute px-px"
                  style={{ top: p.top, height: p.height, left: `${(p.col / p.cols) * 100}%`, width: `${100 / p.cols}%` }}
                >
                  <Chip e={p.event} onSelect={onSelectEvent} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
