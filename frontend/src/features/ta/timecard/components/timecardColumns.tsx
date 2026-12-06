import { AlertTriangle } from 'lucide-react';
import type { Column } from '@/components/common/DataGrid';
import { cn } from '@/lib/utils';
import { DAY_TYPE_LABELS, ISO_WEEKDAYS, dateOnly, formatDateVi, formatNumberVi, formatWeekdayDateVi, isoDayOfWeek } from '../../shared';
import type { TaTimecardDay } from '../types';
import { calculationStatusMeta, formatLogTime, formatMinutes } from '../utils/timecard';
import { CalculationStatusBadge, TimecardDayTypeBadge } from './TimecardBadges';

/** Các cột của lưới bảng công: mỗi dòng một ngày công. Số căn phải, chữ số cùng độ rộng (`tabular-nums`). */

const NUMBER_TEXT = 'whitespace-nowrap text-xs tabular-nums';
const DEFAULT_TEXT = 'text-slate-700 dark:text-slate-200';
const ZERO_TEXT = 'text-slate-300 dark:text-slate-600';

const Dash = () => <span className={cn('text-xs', ZERO_TEXT)}>—</span>;

/** Ô số phút dạng "giờ:phút"; 0 hiện gạch mờ để giá trị khác 0 nổi lên — trừ khi `keepZero` (0 vẫn cần đọc tooltip). */
function MinutesCell({ value, title, className, keepZero }: { value: number; title?: string; className?: string; keepZero?: boolean }) {
  if (!value && !keepZero) return <Dash />;
  return (
    <span title={title} className={cn(NUMBER_TEXT, value ? className ?? DEFAULT_TEXT : ZERO_TEXT)}>
      {formatMinutes(value)}
    </span>
  );
}

/** Ô số công (0,5 · 1 …); 0 hiện gạch mờ. */
function CardCell({ value, className }: { value: number; className?: string }) {
  if (!value) return <Dash />;
  return <span className={cn(NUMBER_TEXT, className ?? DEFAULT_TEXT)}>{formatNumberVi(value)}</span>;
}

/** Ô giờ vào / ra: "HH:mm", khác ngày công thì kèm "(+1)"; tooltip ghi đủ ngày giờ. */
function LogTimeCell({ value, workDate, what }: { value: string | null; workDate: string; what: string }) {
  const text = formatLogTime(value, workDate);
  if (!text) return <Dash />;
  return (
    <span className={cn(NUMBER_TEXT, DEFAULT_TEXT)} title={`${what} ${text.slice(0, 5)} ngày ${formatDateVi(value)}`}>
      {text}
    </span>
  );
}

/** Các cờ cảnh báo đi kèm một dòng (ngoài `calculationStatus`). */
const dayFlags = (d: TaTimecardDay): string[] =>
  [d.hasOverlapConflict && 'Có dữ liệu chồng giờ', d.hasOutOfZoneLog && 'Có log ngoài vị trí chấm công'].filter((x): x is string => Boolean(x));

const statusTitle = (d: TaTimecardDay): string =>
  [calculationStatusMeta(d.calculationStatus).label, ...dayFlags(d), d.hasOverride && 'Có giá trị sửa tay', d.debugNote]
    .filter((x): x is string => Boolean(x))
    .join(' · ');

export const TIMECARD_COLUMNS: Column<TaTimecardDay>[] = [
  {
    key: 'workDate',
    header: 'Ngày',
    width: '128px',
    // Chuỗi yyyy-MM-dd để sắp xếp trên lưới đúng thứ tự thời gian.
    accessorFn: (d) => dateOnly(d.workDate),
    render: (d) => {
      const iso = isoDayOfWeek(d.workDate);
      return (
        <span className="whitespace-nowrap font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200" title={formatWeekdayDateVi(d.workDate, iso)}>
          <span className={cn('mr-1 inline-block w-6', iso >= 6 ? 'text-rose-500 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400')}>
            {ISO_WEEKDAYS[iso - 1]?.short}
          </span>
          {formatDateVi(d.workDate)}
        </span>
      );
    },
  },
  {
    key: 'dayType',
    header: 'Loại ngày',
    minWidth: '150px',
    accessorFn: (d) => [DAY_TYPE_LABELS[d.dayType] ?? d.dayType, d.holidayName].filter(Boolean).join(' — '),
    render: (d) => (
      <span className="flex min-w-0 items-center gap-1.5">
        <TimecardDayTypeBadge dayType={d.dayType} />
        {d.holidayName && (
          <span className="min-w-0 truncate text-xs font-medium text-rose-600 dark:text-rose-300" title={d.holidayName}>
            {d.holidayName}
          </span>
        )}
      </span>
    ),
  },
  {
    key: 'shift',
    header: 'Ca',
    minWidth: '120px',
    accessorFn: (d) => d.shiftName ?? '',
    render: (d) =>
      d.shiftName ? (
        <span className="block truncate text-xs text-slate-700 dark:text-slate-200" title={d.shiftName}>
          {d.shiftName}
        </span>
      ) : (
        <Dash />
      ),
  },
  {
    key: 'firstIn',
    header: 'Vào',
    width: '88px',
    align: 'right',
    accessorFn: (d) => formatLogTime(d.firstIn, d.workDate),
    render: (d) => <LogTimeCell value={d.firstIn} workDate={d.workDate} what="Vào lúc" />,
  },
  {
    key: 'lastOut',
    header: 'Ra',
    width: '88px',
    align: 'right',
    accessorFn: (d) => formatLogTime(d.lastOut, d.workDate),
    render: (d) => <LogTimeCell value={d.lastOut} workDate={d.workDate} what="Ra lúc" />,
  },
  {
    key: 'requiredMinutes',
    header: 'Giờ quy định',
    width: '100px',
    align: 'right',
    accessorFn: (d) => d.requiredMinutes,
    render: (d) => <MinutesCell value={d.requiredMinutes} className="text-slate-500 dark:text-slate-400" />,
  },
  {
    key: 'workingMinutes',
    header: 'Giờ làm',
    width: '84px',
    align: 'right',
    accessorFn: (d) => d.workingMinutes,
    render: (d) => <MinutesCell value={d.workingMinutes} className="font-semibold text-slate-800 dark:text-slate-100" />,
  },
  {
    key: 'absentMinutes',
    header: 'Vắng',
    width: '76px',
    align: 'right',
    accessorFn: (d) => d.absentMinutes,
    render: (d) => <MinutesCell value={d.absentMinutes} className="font-medium text-rose-600 dark:text-rose-400" />,
  },
  {
    key: 'lateMinutes',
    header: 'Trễ',
    width: '72px',
    align: 'right',
    accessorFn: (d) => d.calculatedLateMinutes,
    render: (d) => (
      <MinutesCell
        value={d.calculatedLateMinutes}
        keepZero={d.realLateMinutes > 0}
        title={`Trễ tính công ${formatMinutes(d.calculatedLateMinutes)} · thực tế ${formatMinutes(d.realLateMinutes)}`}
        className="font-medium text-amber-700 dark:text-amber-400"
      />
    ),
  },
  {
    key: 'earlyMinutes',
    header: 'Sớm',
    width: '72px',
    align: 'right',
    accessorFn: (d) => d.calculatedEarlyMinutes,
    render: (d) => (
      <MinutesCell
        value={d.calculatedEarlyMinutes}
        keepZero={d.realEarlyMinutes > 0}
        title={`Về sớm tính công ${formatMinutes(d.calculatedEarlyMinutes)} · thực tế ${formatMinutes(d.realEarlyMinutes)}`}
        className="font-medium text-amber-700 dark:text-amber-400"
      />
    ),
  },
  {
    key: 'otApprovedMinutes',
    header: 'OT duyệt',
    width: '84px',
    align: 'right',
    accessorFn: (d) => d.otApprovedMinutes,
    render: (d) => (
      <MinutesCell
        value={d.otApprovedMinutes}
        keepZero={d.otRealMinutes > 0}
        title={`OT được duyệt ${formatMinutes(d.otApprovedMinutes)} · thực tế ${formatMinutes(d.otRealMinutes)}`}
        className="font-medium text-sky-700 dark:text-sky-400"
      />
    ),
  },
  {
    key: 'workingCardCount',
    header: 'Công',
    width: '68px',
    align: 'right',
    accessorFn: (d) => d.workingCardCount,
    render: (d) => <CardCell value={d.workingCardCount} />,
  },
  {
    key: 'recognizedCardCount',
    header: 'Công hưởng',
    width: '96px',
    align: 'right',
    accessorFn: (d) => d.recognizedCardCount,
    render: (d) => <CardCell value={d.recognizedCardCount} className="font-semibold text-slate-800 dark:text-slate-100" />,
  },
  {
    key: 'status',
    header: 'Trạng thái',
    minWidth: '160px',
    accessorFn: (d) => calculationStatusMeta(d.calculationStatus).label,
    render: (d) => {
      const flags = dayFlags(d);
      return (
        <span className="flex min-w-0 items-center gap-1.5" title={statusTitle(d)}>
          <CalculationStatusBadge status={d.calculationStatus} />
          {flags.length > 0 && <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" role="img" aria-label={flags.join('; ')} />}
        </span>
      );
    },
  },
];
