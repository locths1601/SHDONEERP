import React, { memo, useMemo } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Skeleton } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/utils';
import { excelCellTooltip, excelHeaderTooltip, type ServerSort } from '../../shared';
import type { TaTimecardGridRow } from '../types';
import {
  TIMECARD_EMPLOYEE_LETTER,
  TIMECARD_TOTAL_COLUMNS,
  describeTimecardCell,
  indexTimecardDays,
  timecardCellCode,
  timecardCellKind,
  timecardDayCellTooltip,
  timecardDayLetter,
  timecardTotalLetter,
  type TimecardCellKind,
  type TimecardColumn,
} from '../utils/timecardGrid';

/** Khóa sắp xếp của cột nhân viên (ánh xạ sang cột server ở `TimecardGridView`). */
export type TimecardSortKey = 'employee' | 'code' | 'orgUnit';

export interface TimecardActiveCell {
  employeeId: string;
  /** "yyyy-MM-dd". */
  date: string;
}

interface TimecardGridProps {
  columns: TimecardColumn[];
  rows: TaTimecardGridRow[];
  /** Lần tải đầu: khung xương cùng cấu trúc cột với lưới thật. */
  loading?: boolean;
  /** Đang tải tháng / trang khác, lưới còn giữ dữ liệu cũ. */
  stale?: boolean;
  /** Ô đang mở ngăn chi tiết. */
  active: TimecardActiveCell | null;
  onCellClick: (employeeId: string, date: string) => void;
  sort: ServerSort;
  onSortChange: (next: { field: string; direction: 'asc' | 'desc' }) => void;
  ariaLabel: string;
}

/**
 * Bố cục cột (bảng `table-fixed`, bề rộng lấy từ hàng tiêu đề) — cùng quy ước với bảng phân ca:
 * - cột số dòng 36px (từ md), cột nhân viên 148px dưới md / 220px từ md, cả hai dính trái;
 * - cột ngày chia đều phần còn lại nhưng không hẹp hơn 38px; mỗi cột tổng 52px, cột "Công" cuối cùng dính phải từ lg;
 * - bảng có `min-width` = các cột cố định + số ngày × 38px, hẹp hơn thì cuộn ngang TRONG thẻ (không cuộn cấp trang).
 * `--tc-days` (số cột ngày) và `--tc-totals` (số cột tổng) được gán trên <table>. Chuỗi lớp viết nguyên văn để Tailwind quét được.
 */
const ROW_NO_COL = 'hidden w-9 md:table-cell';
const EMPLOYEE_COL = 'w-[148px] md:w-[220px]';
const EMPLOYEE_STICKY_LEFT = 'left-0 md:left-9';
const TOTAL_COL = 'w-[52px]';
const TABLE_MIN_WIDTH = 'min-w-[calc(148px+var(--tc-days)*38px+var(--tc-totals)*52px)] md:min-w-[calc(256px+var(--tc-days)*38px+var(--tc-totals)*52px)]';
/** Huy hiệu chữ cột (A, B, C…) — cùng kiểu với DataGrid dùng chung. */
const LETTER_BADGE = 'select-none rounded bg-slate-200/70 px-1 font-mono text-[10px] font-bold leading-[14px] text-slate-600 dark:bg-slate-800 dark:text-slate-300';
/** Khung ô ngày — dùng chung cho ô thật và khung xương để không nhảy layout khi dữ liệu về. */
const CELL_BOX = 'min-h-[30px] items-center px-0.5 short:min-h-[26px]';

const GRID_LINE = 'border-slate-200/80 dark:border-slate-800';
const HEAD_BASE = 'sticky top-0 z-20 border-b border-r px-1 py-1 align-middle font-normal short:py-0.5';
const HEAD_TONE = {
  normal: 'bg-slate-50 text-slate-600 dark:bg-slate-850 dark:text-slate-300',
  weekend: 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-200',
  holiday: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-200',
  today: 'bg-primary text-primary-foreground',
};
const STICKY_BODY = 'bg-white group-hover:bg-slate-50 dark:bg-slate-900 dark:group-hover:bg-slate-800';

const CELL_BASE =
  'relative flex w-full min-w-0 cursor-pointer justify-center rounded-md border text-center text-2xs font-semibold tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60';
/** Màu ô theo loại — đỏ: phải xử lý / vắng; hồng: lễ; xanh dương: công tác (nền) / miễn chấm công (chữ); tím: nghỉ phép; xám: nghỉ / chưa tính. */
const CELL_KIND: Record<TimecardCellKind, string> = {
  NotCalculated: 'border-dashed border-slate-200 text-slate-300 hover:border-slate-400 dark:border-slate-700 dark:text-slate-600 dark:hover:border-slate-500',
  Issue: 'border-amber-400 bg-amber-50 text-amber-800 hover:border-amber-500 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:border-amber-500',
  Exempt: 'border-transparent text-sky-700 hover:border-slate-300 dark:text-sky-300 dark:hover:border-slate-600',
  Holiday: 'border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-300 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200 dark:hover:border-rose-700',
  Work: 'border-transparent text-slate-800 hover:border-slate-300 dark:text-slate-100 dark:hover:border-slate-600',
  Mission: 'border-sky-200 bg-sky-50 text-sky-800 hover:border-sky-300 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200 dark:hover:border-sky-700',
  Leave: 'border-violet-200 bg-violet-50 text-violet-800 hover:border-violet-300 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200 dark:hover:border-violet-700',
  Absent: 'border-rose-300 bg-rose-100 text-rose-800 hover:border-rose-400 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:border-rose-600',
  Off: 'border-transparent font-normal text-slate-400 hover:border-slate-300 dark:text-slate-500 dark:hover:border-slate-600',
};
const ISSUE_DANGER = 'border-rose-400 bg-rose-50 text-rose-800 hover:border-rose-500 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200 dark:hover:border-rose-500';
/** Trạng thái "đỏ" (dữ liệu sai / thiếu); các trạng thái cần xử lý còn lại dùng tông hổ phách. */
const DANGER_STATUSES: ReadonlySet<string> = new Set(['MissingIn', 'MissingOut', 'InvalidPeriodBalance']);

const headTone = (col: TimecardColumn) => (col.isToday ? HEAD_TONE.today : col.isHoliday ? HEAD_TONE.holiday : col.isWeekend ? HEAD_TONE.weekend : HEAD_TONE.normal);
/** Tô nhẹ cả cột: hôm nay theo màu chủ đạo, cuối tuần xám. */
const columnTint = (col: TimecardColumn) =>
  col.isToday ? 'bg-primary/[0.08] dark:bg-primary/[0.16]' : col.isWeekend ? 'bg-slate-100/70 dark:bg-slate-800/50' : '';

const SORT_ITEMS: { key: TimecardSortKey; label: string; shortLabel: string; what: string }[] = [
  { key: 'employee', label: 'Nhân viên', shortLabel: 'Tên', what: 'tên nhân viên' },
  { key: 'code', label: 'Mã', shortLabel: 'Mã', what: 'mã nhân viên' },
  { key: 'orgUnit', label: 'Đơn vị', shortLabel: 'ĐV', what: 'đơn vị' },
];

const lastTotalIndex = TIMECARD_TOTAL_COLUMNS.length - 1;
/** Cột tổng cuối ("Công") dính phải từ lg. */
const totalSticky = (index: number) => (index === lastTotalIndex ? 'lg:sticky lg:right-0' : '');

function TimecardHead({ columns, sort, onSortChange }: Pick<TimecardGridProps, 'columns' | 'sort' | 'onSortChange'>) {
  const cycle = (key: TimecardSortKey) => {
    if (sort.columnKey !== key) onSortChange({ field: key, direction: 'asc' });
    else if (sort.direction === 'asc') onSortChange({ field: key, direction: 'desc' });
    else onSortChange({ field: '', direction: 'asc' });
  };
  return (
    <thead>
      <tr>
        <th
          scope="col"
          title="Số dòng trong trang"
          aria-label="Số dòng"
          className={cn(HEAD_BASE, GRID_LINE, HEAD_TONE.normal, ROW_NO_COL, 'left-0 z-30 text-center font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400')}
        >
          #
        </th>
        <th
          scope="col"
          aria-sort={sort.columnKey ? (sort.direction === 'desc' ? 'descending' : 'ascending') : undefined}
          title={excelHeaderTooltip(TIMECARD_EMPLOYEE_LETTER, 'Nhân viên', [], 'Bấm Nhân viên / Mã / Đơn vị để sắp xếp')}
          className={cn(HEAD_BASE, GRID_LINE, HEAD_TONE.normal, EMPLOYEE_COL, EMPLOYEE_STICKY_LEFT, 'z-30 px-2 text-left')}
        >
          <div className="flex min-w-0 items-center gap-1.5 md:gap-2.5">
            <span className={cn(LETTER_BADGE, 'hidden shrink-0 md:inline')} aria-hidden>
              {TIMECARD_EMPLOYEE_LETTER}
            </span>
            {SORT_ITEMS.map((item) => {
              const isActive = sort.columnKey === item.key;
              const state = isActive ? (sort.direction === 'desc' ? 'đang giảm dần' : 'đang tăng dần') : 'chưa sắp xếp';
              const Arrow = sort.direction === 'desc' ? ArrowDown : ArrowUp;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => cycle(item.key)}
                  aria-pressed={isActive}
                  aria-label={`Sắp xếp theo ${item.what} (${state})`}
                  title={`Sắp xếp theo ${item.what} (${state})`}
                  className={cn(
                    'inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded text-2xs font-semibold uppercase tracking-wide hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 dark:hover:text-white',
                    isActive ? 'text-primary' : 'text-slate-500 dark:text-slate-400'
                  )}
                >
                  <span className="md:hidden">{item.shortLabel}</span>
                  <span className="hidden md:inline">{item.label}</span>
                  {isActive && <Arrow className="h-3 w-3" aria-hidden />}
                </button>
              );
            })}
          </div>
        </th>
        {columns.map((col, index) => {
          const letter = timecardDayLetter(index);
          const [dayTitle, ...extraLines] = col.title.split(' · ');
          return (
            <th
              key={col.date}
              scope="col"
              title={excelHeaderTooltip(letter, dayTitle, extraLines)}
              aria-label={col.title}
              data-testid={`ta-timecard-head-${col.date}`}
              data-today={col.isToday ? 'true' : undefined}
              data-holiday={col.isHoliday ? 'true' : undefined}
              className={cn(HEAD_BASE, GRID_LINE, headTone(col), 'text-center', col.isToday && col.isHoliday && 'ring-2 ring-inset ring-rose-400')}
            >
              {/* Chữ cột kiểu Excel: màn thấp ẩn đi để giữ số dòng nhìn thấy; tooltip vẫn có địa chỉ ô. */}
              <span className="mb-0.5 hidden justify-center md:flex short:hidden" aria-hidden>
                <span className={LETTER_BADGE}>{letter}</span>
              </span>
              <span className="block text-xs font-bold leading-tight tabular-nums">{col.dayNumber}</span>
              <span className="block text-[10px] font-medium uppercase leading-tight opacity-80">{col.weekdayShort}</span>
            </th>
          );
        })}
        {TIMECARD_TOTAL_COLUMNS.map((total, index) => {
          const letter = timecardTotalLetter(columns.length, index);
          return (
            <th
              key={total.key}
              scope="col"
              title={excelHeaderTooltip(letter, total.title, [total.hint, 'Tổng trong tháng đang xem, theo giá trị hiệu lực (đã áp sửa tay)'])}
              aria-label={total.title}
              data-testid={`ta-timecard-total-head-${total.key}`}
              className={cn(
                HEAD_BASE,
                GRID_LINE,
                HEAD_TONE.normal,
                TOTAL_COL,
                totalSticky(index),
                index === 0 && 'border-l',
                index === lastTotalIndex && 'lg:z-30 lg:border-l',
                'text-right text-2xs font-semibold uppercase tracking-wide'
              )}
            >
              <span className="mb-0.5 hidden justify-end md:flex short:hidden" aria-hidden>
                <span className={LETTER_BADGE}>{letter}</span>
              </span>
              <span className="block truncate leading-tight">{total.header}</span>
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

interface TimecardRowProps {
  row: TaTimecardGridRow;
  columns: TimecardColumn[];
  /** Ngày của ô đang mở ngăn chi tiết trên dòng này; null với mọi dòng khác (giữ memo cho các dòng không đổi). */
  activeDate: string | null;
  /** Màn hẹp: tên nhân viên và mã xếp 2 dòng. */
  stackedName: boolean;
  /** Số dòng trong trang (1, 2, 3…) — dùng cho cột # và địa chỉ ô kiểu Excel trong tooltip. */
  rowNumber: number;
}

const TimecardRowView = memo(function TimecardRowView({ row, columns, activeDate, stackedName, rowNumber }: TimecardRowProps) {
  const days = useMemo(() => indexTimecardDays(row.days), [row.days]);
  const orgTitle = [row.legalEntityName, row.orgUnitName, row.jobTitle].filter(Boolean).join(' · ');
  return (
    <tr className="group" data-testid={`ta-timecard-row-${row.employeeId}`}>
      <td
        title={`Dòng ${rowNumber}`}
        className={cn(
          ROW_NO_COL,
          'sticky left-0 z-10 border-b border-r bg-slate-50 text-center align-middle font-mono text-[10px] tabular-nums text-slate-500 dark:bg-slate-850 dark:text-slate-400',
          GRID_LINE
        )}
      >
        {rowNumber}
      </td>
      <th
        scope="row"
        title={excelCellTooltip(`${TIMECARD_EMPLOYEE_LETTER}${rowNumber}`, 'Nhân viên', `${row.employeeName ?? ''} (${row.employeeCode})`, [
          orgTitle,
          row.issueDayCount > 0 && `${row.issueDayCount} ngày cần xem lại`,
        ])}
        className={cn('sticky z-10 border-b border-r px-2 py-1 text-left align-middle font-normal short:py-0.5', STICKY_BODY, EMPLOYEE_STICKY_LEFT, GRID_LINE)}
      >
        <div className="min-w-0">
          <EmployeeNameTag
            employeeId={row.employeeId}
            name={row.employeeName ?? row.employeeCode}
            code={row.employeeCode}
            nameClassName="text-xs"
            // Cột hẹp (< md, 148px): tên một dòng, mã xuống dòng dưới — để chung dòng thì tên chỉ còn 2 ký tự.
            layout={stackedName ? 'stacked' : 'inline'}
            className={stackedName ? 'max-w-full' : undefined}
          />
          <div className="hidden truncate text-2xs leading-tight text-slate-500 md:block short:hidden dark:text-slate-400" title={orgTitle}>
            {row.orgUnitName || row.legalEntityName || '—'}
          </div>
        </div>
      </th>
      {columns.map((col, index) => {
        const day = days.get(col.date);
        const kind = timecardCellKind(day);
        const isActive = activeDate === col.date;
        const dayTitle = col.title.split(' · ')[0];
        const danger = kind === 'Issue' && DANGER_STATUSES.has(day?.calculationStatus ?? '');
        return (
          <td key={col.date} className={cn('border-b border-r p-0.5 align-middle', GRID_LINE, columnTint(col))}>
            <button
              type="button"
              data-timecard-cell=""
              data-emp={row.employeeId}
              data-date={col.date}
              data-kind={kind}
              data-testid={`ta-timecard-cell-${row.employeeId}-${col.date}`}
              aria-label={describeTimecardCell(row, col.title, day)}
              aria-haspopup="dialog"
              aria-expanded={isActive}
              // Tooltip kiểu Excel như DataGrid: "D3: Thứ 4, 09/12/2026" ⏎ "Giá trị: …" ⏎ ca, giờ vào / ra ⏎ trạng thái ⏎ gợi ý.
              title={timecardDayCellTooltip(`${timecardDayLetter(index)}${rowNumber}`, dayTitle, day)}
              className={cn(CELL_BASE, CELL_BOX, danger ? ISSUE_DANGER : CELL_KIND[kind], isActive && 'ring-2 ring-primary/70')}
            >
              <span className="min-w-0 truncate">{timecardCellCode(day) || '·'}</span>
              {day?.hasOverride && (
                <span
                  data-testid={`ta-timecard-override-${row.employeeId}-${col.date}`}
                  className="absolute right-0 top-0 h-0 w-0 rounded-tr-[5px] border-l-[8px] border-t-[8px] border-l-transparent border-t-amber-500 dark:border-t-amber-400"
                />
              )}
              {day && day.lateMinutes + day.earlyMinutes > 0 && (
                <span data-mark="late-early" className="absolute bottom-0.5 left-0.5 h-1.5 w-1.5 rounded-full bg-amber-500 dark:bg-amber-400" />
              )}
              {day && day.otMinutes > 0 && <span data-mark="ot" className="absolute bottom-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-sky-500 dark:bg-sky-400" />}
            </button>
          </td>
        );
      })}
      {TIMECARD_TOTAL_COLUMNS.map((total, index) => {
        const text = total.format(row);
        return (
          <td
            key={total.key}
            title={excelCellTooltip(`${timecardTotalLetter(columns.length, index)}${rowNumber}`, total.title, text || '0', [total.hint])}
            data-testid={`ta-timecard-total-${total.key}-${row.employeeId}`}
            className={cn(
              'whitespace-nowrap border-b border-r px-1.5 py-1 text-right align-middle text-2xs tabular-nums short:py-0.5',
              GRID_LINE,
              totalSticky(index),
              index === 0 && 'border-l',
              index === lastTotalIndex
                ? cn('font-bold text-slate-900 lg:z-10 lg:border-l dark:text-white', STICKY_BODY)
                : cn('font-medium', total.tone ?? 'text-slate-700 dark:text-slate-200')
            )}
          >
            {text || <span className="font-normal text-slate-300 dark:text-slate-600">—</span>}
          </td>
        );
      })}
    </tr>
  );
});

function SkeletonRows({ columns }: Pick<TimecardGridProps, 'columns'>) {
  return (
    <>
      {Array.from({ length: 8 }, (_, r) => (
        <tr key={r}>
          <td className={cn(ROW_NO_COL, 'sticky left-0 z-10 border-b border-r bg-slate-50 dark:bg-slate-850', GRID_LINE)} />
          <th scope="row" className={cn('sticky z-10 border-b border-r bg-white px-2 py-1 text-left align-middle short:py-0.5 dark:bg-slate-900', EMPLOYEE_STICKY_LEFT, GRID_LINE)}>
            {/* Cùng chiều cao với dòng tên (20px) + dòng đơn vị (~14px) của lưới thật */}
            <div className="min-w-0">
              <Skeleton className={cn('h-5', r % 2 ? 'w-4/5' : 'w-3/5')} />
              <Skeleton className="mt-0.5 hidden h-3 w-2/5 md:block short:hidden" />
            </div>
          </th>
          {columns.map((col, c) => (
            <td key={col.date} className={cn('border-b border-r p-0.5 align-middle', GRID_LINE, columnTint(col))}>
              <div className={cn('flex w-full justify-center border border-transparent', CELL_BOX)}>
                <Skeleton className={cn('h-[18px] w-full max-w-[24px]', (r + c) % 4 === 0 && 'opacity-50')} />
              </div>
            </td>
          ))}
          {TIMECARD_TOTAL_COLUMNS.map((total, index) => (
            <td key={total.key} className={cn('border-b border-r px-1.5 py-1 align-middle', GRID_LINE, totalSticky(index), index === lastTotalIndex && 'bg-white dark:bg-slate-900')}>
              <Skeleton className="ml-auto h-3.5 w-full max-w-[28px]" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/**
 * Lưới bảng công: `<table>` thật trong MỘT vùng cuộn (cuộn ngang chỉ xảy ra ở đây, không ở cấp trang), hàng tiêu đề dính trên,
 * cột số dòng + nhân viên dính trái, cột "Công" dính phải từ lg. Mỗi ô ngày là một nút nhẹ; bấm ô được bắt ở `<tbody>`
 * (uỷ quyền sự kiện) và ngăn chi tiết dùng chung nằm ở `TimecardGridView`.
 */
export function TimecardGrid({ columns, rows, loading, stale, active, onCellClick, sort, onSortChange, ariaLabel }: TimecardGridProps) {
  // Cùng mốc `md` với độ rộng cột nhân viên (148px → 220px).
  const stackedName = !useMediaQuery('(min-width: 768px)');
  const handleBodyClick = (e: React.MouseEvent<HTMLTableSectionElement>) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>('button[data-timecard-cell]');
    if (cell?.dataset.emp && cell.dataset.date) onCellClick(cell.dataset.emp, cell.dataset.date);
  };
  return (
    // `isolate`: z-index của ô dính chỉ có nghĩa trong lưới, không đè lên header ứng dụng khi cuộn trang.
    <div className="relative isolate min-h-0 min-w-0 flex-1 overflow-auto" data-testid="ta-timecard-scroll">
      <table
        className={cn('w-full table-fixed border-separate border-spacing-0 text-xs transition-opacity', TABLE_MIN_WIDTH, stale && 'opacity-60')}
        style={{ '--tc-days': columns.length, '--tc-totals': TIMECARD_TOTAL_COLUMNS.length } as React.CSSProperties}
        aria-label={ariaLabel}
        aria-busy={loading || stale || undefined}
        data-testid={loading ? 'ta-timecard-skeleton' : 'ta-timecard-table'}
      >
        <TimecardHead columns={columns} sort={sort} onSortChange={onSortChange} />
        {loading ? (
          <tbody>
            <SkeletonRows columns={columns} />
          </tbody>
        ) : (
          <tbody onClick={handleBodyClick}>
            {rows.map((row, rowIndex) => (
              <TimecardRowView
                key={row.employeeId}
                rowNumber={rowIndex + 1}
                row={row}
                columns={columns}
                activeDate={active && active.employeeId === row.employeeId ? active.date : null}
                stackedName={stackedName}
              />
            ))}
          </tbody>
        )}
      </table>
    </div>
  );
}
