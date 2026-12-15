import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Skeleton } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/utils';
import type { TaRosterDay, TaRosterRequest, TaRosterRow, TaRosterSummary } from '../types';
import { formatNumberVi, excelCellTooltip, excelHeaderTooltip, formatOffsetRange } from '../../shared';
import {
  describeRosterCell,
  describeRosterOverride,
  rosterCellKind,
  ROSTER_EMPLOYEE_LETTER,
  rosterDayCellTooltip,
  rosterDayLetter,
  rosterTotalLetter,
  shortShiftLabel,
  type RosterCellKind,
  type RosterColumn,
  type RosterView,
} from '../utils/roster';
import {
  describeRosterRequests,
  rosterLeaveCellTooltip,
  formatHoursShort,
  rosterDayDots,
  rosterDayHours,
  rosterDayMarkers,
  rosterLeaveCellText,
  rosterModeRequests,
  rosterCompactShiftRange,
  rosterMarker,
  rosterOtChipLabel,
  rosterOtIsCompOff,
  rosterPersonTotals,
  rosterRequestKey,
  ROSTER_TOTAL_MEASURE,
  type RosterMode,
} from '../utils/rosterOverlay';
import type { ServerSort } from '../../shared';
import { OverrideCorner, ROSTER_HATCH, ShiftChip } from './RosterParts';
import { RosterMarkerChip, RosterMarkerRow } from './RosterMarkers';
import { RosterSummaryRow, type RosterSummaryState } from './RosterSummaryRow';
import {
  ROSTER_EMPLOYEE_COL as EMPLOYEE_COL,
  ROSTER_EMPLOYEE_STICKY_LEFT as EMPLOYEE_STICKY_LEFT,
  ROSTER_GRID_LINE as GRID_LINE,
  ROSTER_ROW_NO_COL as ROW_NO_COL,
  ROSTER_TOTAL_COL as TOTAL_COL,
} from './rosterGridClasses';

/** Khóa sắp xếp của cột nhân viên (ánh xạ sang cột server ở `RosterTab`). */
export type RosterSortKey = 'employee' | 'code' | 'orgUnit';

export interface RosterActiveCell {
  employeeId: string;
  /** "yyyy-MM-dd". */
  date: string;
}

interface RosterGridProps {
  view: RosterView;
  /** Chế độ xem (roster tổng hợp): nội dung ô theo chế độ; `shifts` = đúng như bảng phân ca trước đây. */
  mode: RosterMode;
  /** Đơn của các nhân viên trên trang, gom theo `rosterRequestKey(nhân viên, ngày)`. */
  requestsByKey: Map<string, TaRosterRequest[]>;
  columns: RosterColumn[];
  rows: TaRosterRow[];
  today: string;
  /** Lần tải đầu: khung xương cùng cấu trúc cột với lưới thật. */
  loading?: boolean;
  /** Đang tải kỳ / trang khác, lưới còn giữ dữ liệu cũ. */
  stale?: boolean;
  active: RosterActiveCell | null;
  onCellClick: (employeeId: string, date: string, element: HTMLElement) => void;
  /**
   * Gán phép nhanh (§9 — chỉ chế độ Nghỉ phép, người có `ta.leave_request.create`): bấm ô trống hoặc kéo qua nhiều ô của
   * CÙNG một dòng gọi `onAssign` với khoảng ngày (nhỏ → lớn); ô đã có phép vẫn mở ngăn chi tiết ngày. Tắt = như hôm nay.
   */
  assignEnabled?: boolean;
  onAssign?: (employeeId: string, fromDate: string, toDate: string) => void;
  sort: ServerSort;
  onSortChange: (next: { field: string; direction: 'asc' | 'desc' }) => void;
  ariaLabel: string;
  /** Dòng tổng mỗi ngày cho cả tập đã lọc (hàng thứ hai của `<thead>`, R9). */
  summary: TaRosterSummary | undefined;
  summaryState: RosterSummaryState;
  /** Dòng tổng còn là của bộ lọc / kỳ trước trong lúc tải lại. */
  summaryStale?: boolean;
  onSummaryRetry: () => void;
  summaryCollapsed: boolean;
  onSummaryToggle: () => void;
}

/**
 * Bố cục cột (bảng `table-fixed`, bề rộng lấy từ hàng tiêu đề):
 * - cột nhân viên 148px dưới md (tên một dòng, mã dòng dưới), 240px từ md;
 * - cột tổng 148px ở kiểu tuần (một dòng, đủ chỗ cho "· lễ 0,5"), 72px ở 2 tuần / tháng (hai dòng) để nhường chỗ cho cột ngày;
 * - cột ngày chia đều phần còn lại nhưng không hẹp hơn 120 / 76 / 44px (tuần / 2 tuần / tháng): bảng có
 *   `min-width` = cột nhân viên + cột tổng + số ngày × bề rộng tối thiểu, hẹp hơn thì cuộn ngang TRONG thẻ.
 * `--roster-days` (số cột ngày) được gán trên <table>. Chuỗi lớp viết nguyên văn để Tailwind quét được; lớp cột dùng chung với
 * dòng tổng nằm ở `rosterGridClasses.ts` (cột # chỉ hiện từ md, cột nhân viên dính ngay sau nó).
 */
/** Huy hiệu chữ cột (A, B, C…) — cùng kiểu với DataGrid dùng chung. */
const LETTER_BADGE = 'select-none rounded bg-slate-200/70 px-1 font-mono text-[10px] font-bold leading-[14px] text-slate-600 dark:bg-slate-800 dark:text-slate-300';
const TABLE_MIN_WIDTH: Record<RosterView, string> = {
  week: 'min-w-[calc(296px+var(--roster-days)*120px)] md:min-w-[calc(424px+var(--roster-days)*120px)]',
  '2weeks': 'min-w-[calc(220px+var(--roster-days)*76px)] md:min-w-[calc(348px+var(--roster-days)*76px)]',
  month: 'min-w-[calc(220px+var(--roster-days)*44px)] md:min-w-[calc(348px+var(--roster-days)*44px)]',
};
/** Khung ô ngày — dùng chung cho ô thật và khung xương để không nhảy layout khi dữ liệu về. */
const CELL_BOX: Record<RosterView, string> = {
  week: 'min-h-[40px] items-start gap-0.5 px-1 py-0.5 short:min-h-[34px]',
  '2weeks': 'min-h-[30px] items-center px-0.5 short:min-h-[26px]',
  month: 'min-h-[30px] items-center px-0.5 short:min-h-[26px]',
};

const HEAD_BASE = 'sticky top-0 z-20 border-b border-r px-1 py-1 align-middle font-normal short:py-0.5';
const HEAD_TONE = {
  normal: 'bg-slate-50 text-slate-600 dark:bg-slate-850 dark:text-slate-300',
  weekend: 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-200',
  holiday: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-200',
  today: 'bg-primary text-primary-foreground',
};

const CELL_BASE =
  'relative flex w-full min-w-0 cursor-pointer flex-col justify-center rounded-md border text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60';
const CELL_KIND: Record<RosterCellKind, string> = {
  Work: 'border-transparent hover:border-slate-300 dark:hover:border-slate-600',
  Off: 'border-transparent hover:border-slate-300 dark:hover:border-slate-600',
  Holiday: 'border-rose-200 bg-rose-50 hover:border-rose-300 dark:border-rose-900 dark:bg-rose-950/40 dark:hover:border-rose-700',
  Unassigned: 'border-dashed border-amber-400 bg-amber-50 hover:border-amber-500 dark:border-amber-700 dark:bg-amber-950/30 dark:hover:border-amber-500',
  NotEmployed: cn('border-transparent hover:border-slate-300 dark:hover:border-slate-600', ROSTER_HATCH),
};
const CELL_COMPENSATORY = 'border-sky-200 bg-sky-50 hover:border-sky-300 dark:border-sky-900 dark:bg-sky-950/40 dark:hover:border-sky-700';
/** Ô nằm trong khoảng đang kéo chọn để gán phép (đứng sau lớp loại ô để thắng nền / viền). */
const CELL_SELECTED = 'border-primary bg-primary/15 hover:border-primary dark:border-primary dark:bg-primary/25';

const headTone = (col: RosterColumn) => (col.isToday ? HEAD_TONE.today : col.isHoliday ? HEAD_TONE.holiday : col.isWeekend ? HEAD_TONE.weekend : HEAD_TONE.normal);
/** Tô nhẹ cả cột: hôm nay theo màu chủ đạo, cuối tuần xám — ô lễ / chưa gán tự tô ở từng ô. */
const columnTint = (col: RosterColumn) =>
  col.isToday ? 'bg-primary/[0.08] dark:bg-primary/[0.16]' : col.isWeekend ? 'bg-slate-100/70 dark:bg-slate-800/50' : '';

const SORT_ITEMS: { key: RosterSortKey; label: string; shortLabel: string; what: string }[] = [
  { key: 'employee', label: 'Nhân viên', shortLabel: 'Tên', what: 'tên nhân viên' },
  { key: 'code', label: 'Mã', shortLabel: 'Mã', what: 'mã nhân viên' },
  { key: 'orgUnit', label: 'Đơn vị', shortLabel: 'ĐV', what: 'đơn vị' },
];

type RosterHeadProps = Pick<
  RosterGridProps,
  'view' | 'mode' | 'columns' | 'sort' | 'onSortChange' | 'summary' | 'summaryState' | 'summaryStale' | 'onSummaryRetry' | 'summaryCollapsed' | 'onSummaryToggle'
>;

function RosterHead({
  view,
  mode,
  columns,
  sort,
  onSortChange,
  summary,
  summaryState,
  summaryStale,
  onSummaryRetry,
  summaryCollapsed,
  onSummaryToggle,
}: RosterHeadProps) {
  // Dòng tổng dính ngay dưới hàng ngày: ĐO chiều cao hàng ngày (đổi theo md / short: / kiểu xem), không đoán hằng số.
  const dayRowRef = useRef<HTMLTableRowElement>(null);
  const [dayRowHeight, setDayRowHeight] = useState(0);
  useLayoutEffect(() => {
    const el = dayRowRef.current;
    if (!el) return;
    const measure = () => setDayRowHeight(el.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const cycle = (key: RosterSortKey) => {
    if (sort.columnKey !== key) onSortChange({ field: key, direction: 'asc' });
    else if (sort.direction === 'asc') onSortChange({ field: key, direction: 'desc' });
    else onSortChange({ field: '', direction: 'asc' });
  };
  return (
    <thead>
      <tr ref={dayRowRef}>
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
          title={excelHeaderTooltip(ROSTER_EMPLOYEE_LETTER, 'Nhân viên', [], 'Bấm Nhân viên / Mã / Đơn vị để sắp xếp')}
          className={cn(HEAD_BASE, GRID_LINE, HEAD_TONE.normal, EMPLOYEE_COL, EMPLOYEE_STICKY_LEFT, 'z-30 px-2 text-left')}
        >
          <div className="flex min-w-0 items-center gap-1.5 md:gap-2.5">
            <span className={cn(LETTER_BADGE, 'hidden shrink-0 md:inline')} aria-hidden>
              {ROSTER_EMPLOYEE_LETTER}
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
          const letter = rosterDayLetter(index);
          const [dayTitle, ...extraLines] = col.title.split(' · ');
          return (
          <th
            key={col.date}
            scope="col"
            title={excelHeaderTooltip(letter, dayTitle, extraLines)}
            aria-label={col.title}
            data-testid={`ta-roster-head-${col.date}`}
            data-today={col.isToday ? 'true' : undefined}
            data-holiday={col.isHoliday ? 'true' : undefined}
            className={cn(
              HEAD_BASE,
              GRID_LINE,
              headTone(col),
              'text-center',
              col.isToday && col.isHoliday && 'ring-2 ring-inset ring-rose-400'
            )}
          >
            {/* Chữ cột kiểu Excel: màn thấp ẩn đi để giữ số dòng nhìn thấy; tooltip vẫn có địa chỉ ô. */}
            <span className="mb-0.5 hidden justify-center md:flex short:hidden" aria-hidden>
              <span className={LETTER_BADGE}>{letter}</span>
            </span>
            {view === 'month' ? (
              <>
                <span className="block text-xs font-bold leading-tight tabular-nums">{col.dayNumber}</span>
                <span className="block text-[10px] font-medium uppercase leading-tight opacity-80">{col.weekdayShort}</span>
              </>
            ) : (
              <>
                <span className="block text-2xs font-bold uppercase leading-tight">{col.weekdayShort}</span>
                <span className="block text-2xs leading-tight tabular-nums opacity-80">{col.dayMonth}</span>
              </>
            )}
          </th>
          );
        })}
        <th
          scope="col"
          title={excelHeaderTooltip(rosterTotalLetter(columns.length), 'Tổng', ROSTER_TOTAL_MEASURE[mode])}
          data-testid="ta-roster-total-head"
          className={cn(HEAD_BASE, GRID_LINE, HEAD_TONE.normal, TOTAL_COL[view], 'border-l px-2 text-right text-2xs font-semibold uppercase tracking-wide lg:right-0 lg:z-30')}
        >
          <span className={cn(LETTER_BADGE, 'mr-1 hidden md:inline short:hidden')} aria-hidden>
            {rosterTotalLetter(columns.length)}
          </span>
          Tổng
        </th>
      </tr>
      <RosterSummaryRow
        view={view}
        mode={mode}
        columns={columns}
        summary={summary}
        state={summaryState}
        stale={summaryStale}
        onRetry={onSummaryRetry}
        collapsed={summaryCollapsed}
        onToggle={onSummaryToggle}
        top={dayRowHeight}
      />
    </thead>
  );
}

interface CellContentProps {
  day: TaRosterDay;
  kind: RosterCellKind;
  view: RosterView;
  isCompensatory: boolean;
  /**
   * Dòng phụ thay cho dòng mặc định (giờ ca / tên ngày lễ) — roster tổng hợp đặt dấu hiệu đơn vào đây để ô vẫn chỉ có
   * hai dòng (cao như ô thường ở 1280×540). Ô tuần có ca khi đó đưa giờ ca gọn lên cùng dòng với chip ("HC 08–17:30"),
   * đúng phác hoạ spec §6.4: ca + giờ trên, dấu hiệu dưới.
   */
  secondLine?: React.ReactNode;
}

/** Nội dung ô của "Bảng phân ca" (như trước roster tổng hợp); `secondLine` thêm / thay dòng phụ. */
function CellContent({ day, kind, view, isCompensatory, secondLine }: CellContentProps) {
  const wide = view === 'week';
  if (kind === 'NotEmployed' || kind === 'Unassigned') {
    return (
      <>
        {kind === 'NotEmployed' ? (
          <span className="text-2xs text-slate-400 dark:text-slate-500">—</span>
        ) : (
          <span className="max-w-full truncate text-2xs font-medium text-amber-700 dark:text-amber-300">{view === 'month' ? '?' : 'Chưa gán'}</span>
        )}
        {secondLine}
      </>
    );
  }
  const holidayMark = kind === 'Holiday' && <span className="shrink-0 text-2xs font-semibold text-rose-600 dark:text-rose-300">Lễ</span>;
  if (!day.shiftCode) {
    if (!wide) {
      return (
        <>
          {holidayMark || <span className="text-2xs text-slate-400 dark:text-slate-500">Nghỉ</span>}
          {secondLine}
        </>
      );
    }
    return (
      <>
        <span className="flex w-full min-w-0 items-center gap-1">
          {holidayMark || <span className="text-2xs text-slate-400 dark:text-slate-500">Nghỉ</span>}
          {isCompensatory && <span className="shrink-0 text-2xs font-medium text-sky-700 dark:text-sky-300">Làm bù</span>}
        </span>
        {secondLine ??
          (kind === 'Holiday' && day.holidayName && (
            <span className="block w-full truncate text-2xs text-rose-600/90 dark:text-rose-300/90">{day.holidayName}</span>
          ))}
      </>
    );
  }
  if (!wide) {
    return (
      <>
        <ShiftChip code={day.shiftCode} label={view === 'month' ? shortShiftLabel(day.shiftCode) : undefined} />
        {secondLine}
      </>
    );
  }
  const range = formatOffsetRange(day.startOffsetMinutes, day.endOffsetMinutes);
  if (secondLine) {
    const compactRange = rosterCompactShiftRange(day.startOffsetMinutes, day.endOffsetMinutes);
    return (
      <>
        <span className="flex w-full min-w-0 items-center gap-1">
          <ShiftChip code={day.shiftCode} className="shrink-0" title={range ? `${day.shiftCode} · ${range}` : undefined} />
          {holidayMark}
          {isCompensatory && <span className="shrink-0 text-2xs font-medium text-sky-700 dark:text-sky-300">Bù</span>}
          {compactRange && (
            <span className="min-w-0 truncate text-2xs tabular-nums text-slate-600 dark:text-slate-300" data-testid="ta-roster-cell-range">
              {compactRange}
            </span>
          )}
        </span>
        {secondLine}
      </>
    );
  }
  return (
    <>
      <span className="flex w-full min-w-0 items-center gap-1">
        <ShiftChip code={day.shiftCode} />
        {holidayMark}
        {isCompensatory && <span className="shrink-0 text-2xs font-medium text-sky-700 dark:text-sky-300">Bù</span>}
        {day.shiftCardCount != null && (
          <span className="ml-auto shrink-0 pr-1.5 text-2xs tabular-nums text-slate-500 dark:text-slate-400">{formatNumberVi(day.shiftCardCount)} công</span>
        )}
      </span>
      <span className="block w-full truncate text-2xs tabular-nums text-slate-600 dark:text-slate-300">{range || '—'}</span>
    </>
  );
}

const NO_REQUESTS: readonly TaRosterRequest[] = [];

type ModeCellProps = CellContentProps & { requests: readonly TaRosterRequest[] };

/**
 * Số dấu hiệu OT tối đa trên dòng dấu hiệu của một ô: tuần 2 (khung giờ gọn), 2 tuần 2 (số giờ "2h"), tháng 1 (cột 44px
 * chỉ đủ một "2h" + "+N"). Phần còn lại → "+N".
 */
const OT_VISIBLE: Record<RosterView, number> = { week: 2, '2weeks': 2, month: 1 };

/**
 * Chế độ "Lịch tăng ca" (spec §6.4): MỖI đơn OT là một dấu hiệu riêng — chỉ khung giờ gọn ("18–20", ô tuần) hoặc số giờ
 * ("2h", ô hẹp). Hình thức bù theo MÀU (cam = trả lương, tím = nghỉ bù), trạng thái theo nét viền (liền = đã duyệt,
 * đứt = chờ duyệt); toàn văn (giờ, hình thức bù, trạng thái) ở tooltip của dấu hiệu và nhãn đọc được của ô.
 * Bố cục như Lịch tổng hợp: dòng 1 = ô ca (chip + giờ ca gọn ở ô tuần), dòng 2 = các dấu hiệu OT + "+N" (tooltip liệt kê đủ).
 * Ngày không có OT hiện như phân ca.
 */
function OtCellContent({ requests, ...base }: ModeCellProps) {
  const ots = rosterModeRequests(requests, 'ot');
  if (ots.length === 0 || base.kind === 'NotEmployed') return <CellContent {...base} />;
  const wide = base.view === 'week';
  const visible = ots.slice(0, OT_VISIBLE[base.view]);
  const hidden = ots.length - visible.length;
  const markers = (
    <span className={cn('flex w-full min-w-0 items-center gap-0.5', !wide && 'justify-center')}>
      {visible.map((r) => (
        <RosterMarkerChip key={r.requestId} marker={rosterMarker(r)} variant={rosterOtIsCompOff(r) ? 'compOff' : 'default'}>
          {rosterOtChipLabel(r, wide)}
        </RosterMarkerChip>
      ))}
      {hidden > 0 && (
        <span
          className="shrink-0 text-[10px] font-medium leading-none text-slate-500 dark:text-slate-400"
          title={ots.map((r) => rosterMarker(r).title).join('; ')}
          data-testid="ta-roster-ot-more"
        >
          +{hidden}
        </span>
      )}
    </span>
  );
  return <CellContent {...base} secondLine={markers} />;
}

/**
 * Chế độ "Giờ làm việc": dòng chính = giờ kế hoạch ("8h"; ngày lễ "Lễ"; ngày không bắt buộc "0h" làm mờ),
 * dòng phụ (chỉ khi có) = phần có thể mất nếu phép chờ duyệt được duyệt.
 */
function HoursCellContent({ requests, ...base }: ModeCellProps) {
  if (base.kind === 'NotEmployed' || base.kind === 'Unassigned') return <CellContent {...base} />;
  const { plannedMinutes, atRiskMinutes, isHoliday } = rosterDayHours(base.day, requests);
  if (isHoliday) return <span className="text-xs font-semibold text-rose-600 dark:text-rose-300">Lễ</span>;
  const muted = base.day.requiredMinutes <= 0;
  return (
    <>
      <span
        data-muted={muted ? 'true' : undefined}
        className={cn('text-xs tabular-nums', muted ? 'text-slate-400 dark:text-slate-500' : 'font-semibold text-slate-800 dark:text-slate-100')}
      >
        {formatHoursShort(plannedMinutes)}
      </span>
      {atRiskMinutes > 0 && (
        <span className="max-w-full truncate text-2xs font-medium tabular-nums text-amber-700 dark:text-amber-300">
          {base.view === 'week' ? `có thể −${formatHoursShort(atRiskMinutes)}` : `−${formatHoursShort(atRiskMinutes)}`}
        </span>
      )}
    </>
  );
}

/** Số đơn nghỉ vẽ được trên ô chế độ Nghỉ phép khi có nhiều đơn: tuần 2 (mỗi đơn một dòng), 2 tuần 2, tháng 1; còn lại "+N". */
const LEAVE_VISIBLE: Record<RosterView, number> = { week: 2, '2weeks': 2, month: 1 };

/**
 * Chế độ "Nghỉ phép" (spec §9): KHÔNG ca, giờ ca, công tác / OT / trễ sớm — chỉ đơn nghỉ. Ô tuần một đơn: dấu hiệu loại phép
 * (nét liền = đã duyệt, nét đứt = chờ duyệt) + dòng cả ngày / buổi / giờ; nhiều đơn hoặc ô hẹp: dấu hiệu gọn ("Sáng", "2h",
 * "PM") + "+N". Ô không có phép để trống — ngày nghỉ / lễ / chưa gán chỉ còn nền tô của ô. Toàn văn ở tooltip từng dấu hiệu.
 */
function LeaveCellContent({ requests, view }: Pick<ModeCellProps, 'requests' | 'view'>) {
  const leaves = rosterModeRequests(requests, 'leave');
  if (leaves.length === 0) return null;
  const wide = view === 'week';
  if (wide && leaves.length === 1) {
    const r = leaves[0];
    const text = rosterLeaveCellText(r);
    return (
      <>
        <RosterMarkerChip marker={rosterMarker(r, true)}>{text.head}</RosterMarkerChip>
        <span className="block w-full truncate text-2xs tabular-nums text-slate-600 dark:text-slate-300">{text.detail}</span>
      </>
    );
  }
  const visible = leaves.slice(0, LEAVE_VISIBLE[view]);
  const hidden = leaves.length - visible.length;
  const chip = (r: TaRosterRequest) => {
    const text = rosterLeaveCellText(r);
    return wide ? `${text.head} · ${text.short}` : view === '2weeks' ? text.short : text.tiny;
  };
  return (
    <span className={cn('flex w-full min-w-0 gap-0.5', wide ? 'flex-col items-start' : 'items-center justify-center')}>
      {visible.map((r) => (
        <RosterMarkerChip key={r.requestId} marker={rosterMarker(r, true)}>
          {chip(r)}
        </RosterMarkerChip>
      ))}
      {hidden > 0 && (
        <span
          className="shrink-0 text-[10px] font-medium leading-none text-slate-500 dark:text-slate-400"
          title={leaves.map((r) => rosterMarker(r, true).title).join('; ')}
        >
          +{hidden}
        </span>
      )}
    </span>
  );
}

/** Ô theo chế độ: tổng hợp = ô ca + dấu hiệu đơn; nghỉ phép = chỉ đơn nghỉ; tăng ca; giờ làm; phân ca = như trước. */
function ModeCellContent({ mode, requests, ...base }: ModeCellProps & { mode: RosterMode }) {
  if (mode === 'shifts') return <CellContent {...base} />;
  if (mode === 'leave') return <LeaveCellContent requests={requests} view={base.view} />;
  if (mode === 'hours') return <HoursCellContent {...base} requests={requests} />;
  if (mode === 'ot') return <OtCellContent {...base} requests={requests} />;
  const compact = base.view !== 'week';
  const { markers, overflow } = compact ? rosterDayDots(requests, mode) : rosterDayMarkers(requests, mode);
  return <CellContent {...base} secondLine={markers.length ? <RosterMarkerRow markers={markers} overflow={overflow} compact={compact} /> : undefined} />;
}

/** Dòng thêm cho tooltip / nhãn đọc được của ô theo chế độ (toàn văn các đơn, kể cả phần "+N"; giờ kế hoạch). */
function modeCellExtras(mode: RosterMode, day: TaRosterDay, kind: RosterCellKind, requests: readonly TaRosterRequest[]): string[] {
  if (mode === 'shifts') return [];
  if (mode === 'hours') {
    if (kind === 'NotEmployed' || kind === 'Unassigned') return [];
    const { plannedMinutes, atRiskMinutes, isHoliday } = rosterDayHours(day, requests);
    if (isHoliday) return ['Giờ kế hoạch: Lễ (0 giờ)'];
    const risk = atRiskMinutes > 0 ? ` · có thể mất ${formatHoursShort(atRiskMinutes)} nếu phép chờ duyệt được duyệt` : '';
    return [`Giờ kế hoạch: ${formatHoursShort(plannedMinutes)}${risk}`];
  }
  return describeRosterRequests(requests, mode);
}

interface RosterRowProps {
  row: TaRosterRow;
  view: RosterView;
  mode: RosterMode;
  requestsByKey: Map<string, TaRosterRequest[]>;
  columns: RosterColumn[];
  today: string;
  /** Ngày của ô đang mở ngăn chi tiết ngày trên dòng này; null với mọi dòng khác (giữ memo cho các dòng không đổi). */
  activeDate: string | null;
  /** Khoảng ngày đang kéo chọn để gán phép trên dòng này ("yyyy-MM-dd", from ≤ to); null với mọi dòng khác. */
  selection: { from: string; to: string } | null;
  /** Tab Nghỉ phép và người xem được gán phép: tooltip ô trống nói "Bấm để gán phép". */
  canAssign: boolean;
  /** Màn hẹp: tên nhân viên và mã xếp 2 dòng. */
  stackedName: boolean;
  /** Số dòng trong trang (1, 2, 3…) — dùng cho cột # và địa chỉ ô kiểu Excel trong tooltip. */
  rowNumber: number;
}

const RosterRowView = memo(function RosterRowView({
  row,
  view,
  mode,
  requestsByKey,
  columns,
  today,
  activeDate,
  selection,
  canAssign,
  stackedName,
  rowNumber,
}: RosterRowProps) {
  const person = useMemo(() => rosterPersonTotals(mode, row, requestsByKey), [mode, row, requestsByKey]);
  const orgTitle = [row.legalEntityName, row.branchName, row.orgUnitName, row.jobTitle].filter(Boolean).join(' · ');
  const totalsText = person.text;
  const totalsSub = view === 'week' ? person.sub : person.subNarrow;
  return (
    <tr className="group" data-testid={`ta-roster-row-${row.employeeId}`}>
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
        title={excelCellTooltip(`${ROSTER_EMPLOYEE_LETTER}${rowNumber}`, 'Nhân viên', `${row.employeeName ?? ''} (${row.employeeCode})`, [orgTitle])}
        className={cn(
          'sticky z-10 border-b border-r bg-white px-2 py-1 text-left align-middle font-normal group-hover:bg-slate-50 short:py-0.5 dark:bg-slate-900 dark:group-hover:bg-slate-800',
          EMPLOYEE_STICKY_LEFT,
          GRID_LINE
        )}
      >
        <div className="min-w-0">
          <EmployeeNameTag
            employeeId={row.employeeId}
            name={row.employeeName}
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
        const day = row.days[index];
        const tdClass = cn('border-b border-r p-0.5 align-middle', GRID_LINE, columnTint(col));
        if (!day) return <td key={col.date} className={tdClass} />;
        const kind = rosterCellKind(day);
        const requests = mode === 'shifts' ? NO_REQUESTS : requestsByKey.get(rosterRequestKey(row.employeeId, col.date)) ?? NO_REQUESTS;
        const address = `${rosterDayLetter(index)}${rowNumber}`;
        const dateTitle = col.title.split(' · ')[0];
        // Nghỉ phép (§9): tooltip và nhãn đọc được chỉ nói phép của ngày, không nói ca.
        const leaveText =
          mode === 'leave'
            ? rosterLeaveCellTooltip({ address, dateTitle, person: `${row.employeeName ?? ''} (${row.employeeCode})`, day, kind, requests, canAssign })
            : null;
        const extras = leaveText ? [] : modeCellExtras(mode, day, kind, requests);
        const label = leaveText ? leaveText.label : [describeRosterCell(row, day, today), ...extras].join(' · ');
        const employed = kind !== 'NotEmployed';
        const isCompensatory = day.isCompensatoryWorkingDay && (kind === 'Work' || kind === 'Off');
        const isActive = activeDate === col.date;
        const isSelected = Boolean(selection && col.date >= selection.from && col.date <= selection.to);
        // Nghỉ phép (§9): ô không nói về ca → không dấu đổi ca / chấm làm bù (nền tô của ngày vẫn giữ).
        const shiftMarks = mode !== 'leave';
        return (
          <td key={col.date} className={tdClass}>
            <button
              type="button"
              data-roster-cell=""
              data-emp={row.employeeId}
              data-date={col.date}
              data-kind={kind}
              data-selected={isSelected ? 'true' : undefined}
              data-testid={`ta-roster-cell-${row.employeeId}-${col.date}`}
              aria-label={label}
              aria-haspopup="dialog"
              aria-expanded={isActive}
              // Tooltip kiểu Excel như DataGrid: "D3: Thứ 4, 09/12/2026" ⏎ "Giá trị: …" ⏎ nguồn lịch ⏎ gợi ý.
              title={leaveText ? leaveText.title : rosterDayCellTooltip(address, dateTitle, day, extras)}
              className={cn(
                CELL_BASE,
                CELL_BOX[view],
                isCompensatory ? CELL_COMPENSATORY : CELL_KIND[kind],
                isActive && 'ring-2 ring-primary/70',
                isSelected && CELL_SELECTED
              )}
            >
              <ModeCellContent mode={mode} requests={requests} day={day} kind={kind} view={view} isCompensatory={isCompensatory} />
              {shiftMarks && employed && day.source === 'DailyOverride' && (
                <OverrideCorner title={describeRosterOverride(day)} testId={`ta-roster-override-${row.employeeId}-${col.date}`} />
              )}
              {shiftMarks && isCompensatory && view !== 'week' && (
                <span title="Ngày làm bù" className="absolute left-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-sky-500 dark:bg-sky-400" />
              )}
            </button>
          </td>
        );
      })}
      <td
        className={cn(
          'whitespace-nowrap border-b border-l bg-white px-2 py-1 text-right align-middle text-2xs leading-tight tabular-nums text-slate-700 group-hover:bg-slate-50 short:py-0.5 lg:sticky lg:right-0 lg:z-10 dark:bg-slate-900 dark:text-slate-200 dark:group-hover:bg-slate-800',
          GRID_LINE
        )}
        title={excelCellTooltip(`${rosterTotalLetter(columns.length)}${rowNumber}`, 'Tổng', totalsText, [person.title])}
        aria-label={totalsText}
        data-testid={`ta-roster-total-${row.employeeId}`}
      >
        {/* Nhãn gọn: một nhãn chính + tối đa một dòng phụ (Rule 25 §6); toàn văn ở nhãn đọc được và tooltip. */}
        <span
          className={cn('block truncate font-medium', person.empty && 'font-normal text-slate-400 dark:text-slate-500')}
          data-empty={person.empty ? 'true' : undefined}
          data-testid={`ta-roster-total-main-${row.employeeId}`}
        >
          {person.main}
        </span>
        {totalsSub && (
          <span className="block truncate text-slate-500 dark:text-slate-400" data-testid={`ta-roster-total-sub-${row.employeeId}`}>
            {totalsSub}
          </span>
        )}
      </td>
    </tr>
  );
});

function SkeletonRows({ view, columns }: Pick<RosterGridProps, 'view' | 'columns'>) {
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
              <div className={cn('flex w-full flex-col justify-center border border-transparent', CELL_BOX[view])}>
                <Skeleton className={cn('h-[18px]', view === 'week' ? 'w-10' : 'w-full max-w-[28px]', (r + c) % 4 === 0 && 'opacity-50')} />
                {view === 'week' && <Skeleton className="h-3 w-4/5" />}
              </div>
            </td>
          ))}
          <td className={cn('border-b border-l bg-white px-2 py-1 align-middle lg:sticky lg:right-0 lg:z-10 dark:bg-slate-900', GRID_LINE)}>
            <Skeleton className="ml-auto h-3.5 w-full max-w-[80px]" />
          </td>
        </tr>
      ))}
    </>
  );
}

const cellOf = (target: EventTarget | null): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>('button[data-roster-cell]') : null;

interface DragState {
  employeeId: string;
  anchor: string;
  current: string;
  /** Đã từng sang ô khác (một lần kéo thật, không phải bấm). */
  moved: boolean;
}

/**
 * Kéo chọn khoảng ngày trên MỘT dòng (spec §9): nhấn chuột trái trên một ô bắt đầu, di qua ô khác CÙNG dòng thì mở rộng
 * (ô dòng khác bỏ qua), thả chuột (ở đâu cũng được) gọi `onAssign` với ngày nhỏ → lớn nếu đã kéo sang ô khác; nhấn rồi thả tại
 * chỗ là bấm ô (để `click` xử lý). Esc huỷ lần kéo. `consumeClick()` nuốt đúng một `click` phát ra ngay sau lần thả kết thúc kéo.
 */
function useRosterDragSelect(enabled: boolean, onAssign: ((employeeId: string, fromDate: string, toDate: string) => void) | undefined) {
  const [state, setState] = useState<DragState | null>(null);
  const stateRef = useRef<DragState | null>(null);
  const suppressClick = useRef(false);
  const onAssignRef = useRef(onAssign);
  onAssignRef.current = onAssign;
  const update = (next: DragState | null) => {
    stateRef.current = next;
    setState(next);
  };

  const dragging = state !== null;
  useEffect(() => {
    if (!dragging) return;
    const finish = () => {
      const s = stateRef.current;
      update(null);
      // Kéo đi rồi quay về đúng ô ban đầu = bấm ô (để `click` xử lý: ô trống gán một ngày, ô có phép mở chi tiết ngày).
      if (!s?.moved || s.current === s.anchor) return;
      const [from, to] = s.anchor <= s.current ? [s.anchor, s.current] : [s.current, s.anchor];
      suppressClick.current = true;
      // `click` (nếu có) phát ngay sau `mouseup` trong cùng lượt; quá lượt đó thì thôi nuốt.
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
      onAssignRef.current?.(s.employeeId, from, to);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') update(null);
    };
    document.addEventListener('mouseup', finish);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mouseup', finish);
      document.removeEventListener('keydown', onKey);
    };
  }, [dragging]);

  // Tắt (đổi chế độ, mất quyền) giữa lúc kéo → bỏ lần kéo.
  useEffect(() => {
    if (!enabled && stateRef.current) update(null);
  }, [enabled]);

  const onMouseDown = (e: React.MouseEvent) => {
    if (!enabled || e.button !== 0) return;
    const cell = cellOf(e.target);
    // Ngày chưa có quá trình công tác không gán phép được: không bắt đầu kéo từ đó.
    if (!cell?.dataset.emp || !cell.dataset.date || cell.dataset.kind === 'NotEmployed') return;
    update({ employeeId: cell.dataset.emp, anchor: cell.dataset.date, current: cell.dataset.date, moved: false });
  };
  const onMouseOver = (e: React.MouseEvent) => {
    const s = stateRef.current;
    if (!s) return;
    const cell = cellOf(e.target);
    const date = cell?.dataset.date;
    // …và không kéo rộng vào đó: khoảng dừng ở ngày cuối còn hợp đồng.
    if (!date || cell.dataset.emp !== s.employeeId || cell.dataset.kind === 'NotEmployed' || date === s.current) return;
    update({ ...s, current: date, moved: s.moved || date !== s.anchor });
  };
  const consumeClick = () => {
    if (!suppressClick.current) return false;
    suppressClick.current = false;
    return true;
  };

  const selection = useMemo(() => {
    if (!state) return null;
    const [from, to] = state.anchor <= state.current ? [state.anchor, state.current] : [state.current, state.anchor];
    return { employeeId: state.employeeId, from, to };
  }, [state]);

  return { selection, onMouseDown, onMouseOver, consumeClick };
}

/**
 * Lưới phân ca: `<table>` thật trong MỘT vùng cuộn (cuộn ngang chỉ xảy ra ở đây, không ở cấp trang),
 * hàng tiêu đề dính trên, cột nhân viên dính trái, cột tổng dính phải từ lg.
 * Mọi ô chỉ là một nút nhẹ; bấm ô được bắt ở `<tbody>` (uỷ quyền sự kiện) và ngăn chi tiết ngày dùng chung nằm ở `RosterTab`.
 */
export function RosterGrid({
  view,
  mode,
  requestsByKey,
  columns,
  rows,
  today,
  loading,
  stale,
  active,
  onCellClick,
  assignEnabled = false,
  onAssign,
  sort,
  onSortChange,
  ariaLabel,
  summary,
  summaryState,
  summaryStale,
  onSummaryRetry,
  summaryCollapsed,
  onSummaryToggle,
}: RosterGridProps) {
  // Cùng mốc `md` với độ rộng cột nhân viên (148px → 240px).
  const stackedName = !useMediaQuery('(min-width: 768px)');
  const canAssign = assignEnabled && Boolean(onAssign) && mode === 'leave';
  const drag = useRosterDragSelect(canAssign, onAssign);

  const handleBodyClick = (e: React.MouseEvent<HTMLTableSectionElement>) => {
    const cell = cellOf(e.target);
    if (!cell?.dataset.emp || !cell.dataset.date) return;
    // Lần thả chuột vừa kết thúc một lần kéo chọn (đã mở ngăn gán phép) — không coi là bấm ô.
    if (drag.consumeClick()) return;
    const { emp, date } = cell.dataset;
    // Gán phép nhanh: ô trống (không có đơn nghỉ) của ngày có quá trình công tác → ngăn "Gán phép" cho đúng ngày đó.
    // Enter / Space trên ô cũng đi qua đây (nút bấm bằng bàn phím phát sự kiện click).
    if (canAssign && cell.dataset.kind !== 'NotEmployed') {
      const leaves = rosterModeRequests(requestsByKey.get(rosterRequestKey(emp, date)) ?? NO_REQUESTS, 'leave');
      if (leaves.length === 0) {
        onAssign!(emp, date, date);
        return;
      }
    }
    onCellClick(emp, date, cell);
  };
  return (
    // `isolate`: z-index của ô dính (tiêu đề / cột nhân viên) chỉ có nghĩa trong lưới, không đè lên header ứng dụng khi cuộn trang.
    <div className="relative isolate min-h-0 min-w-0 flex-1 overflow-auto" data-testid="ta-roster-scroll">
      <table
        className={cn('w-full table-fixed border-separate border-spacing-0 text-xs', TABLE_MIN_WIDTH[view])}
        style={{ '--roster-days': columns.length } as React.CSSProperties}
        aria-label={ariaLabel}
        aria-busy={loading || stale || undefined}
        data-testid={loading ? 'ta-roster-skeleton' : 'ta-roster-table'}
        data-view={view}
        data-mode={mode}
      >
        <RosterHead
          view={view}
          mode={mode}
          columns={columns}
          sort={sort}
          onSortChange={onSortChange}
          summary={summary}
          summaryState={summaryState}
          summaryStale={summaryStale}
          onSummaryRetry={onSummaryRetry}
          summaryCollapsed={summaryCollapsed}
          onSummaryToggle={onSummaryToggle}
        />
        {loading ? (
          <tbody>
            <SkeletonRows view={view} columns={columns} />
          </tbody>
        ) : (
          // Chỉ làm mờ thân lưới: dòng tổng (trong `<thead>`) tự mờ theo dữ liệu của nó — không mờ chồng hai lớp.
          <tbody
            onClick={handleBodyClick}
            onMouseDown={drag.onMouseDown}
            onMouseOver={drag.onMouseOver}
            // Đang cho kéo chọn: chặn bôi đen chữ khi kéo qua các ô.
            className={cn('transition-opacity', stale && 'opacity-60', canAssign && 'select-none')}
            data-testid="ta-roster-body"
          >

            {rows.map((row, rowIndex) => (
              <RosterRowView
                key={row.employeeId}
                rowNumber={rowIndex + 1}
                row={row}
                view={view}
                mode={mode}
                requestsByKey={requestsByKey}
                columns={columns}
                today={today}
                activeDate={active && active.employeeId === row.employeeId ? active.date : null}
                selection={drag.selection && drag.selection.employeeId === row.employeeId ? drag.selection : null}
                canAssign={canAssign}
                stackedName={stackedName}
              />
            ))}
          </tbody>
        )}
      </table>
    </div>
  );
}
