import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Button, Skeleton } from '@/components/common';
import { cn } from '@/lib/utils';
import type { TaRosterSummary, TaRosterSummaryDay } from '../types';
import { dateOnly, formatNumberVi } from '../../shared';
import type { RosterColumn, RosterView } from '../utils/roster';
import { rosterSummaryCell, type RosterMode } from '../utils/rosterOverlay';
import { ROSTER_EMPLOYEE_STICKY_LEFT, ROSTER_GRID_LINE, ROSTER_ROW_NO_COL } from './rosterGridClasses';

export type RosterSummaryState = 'loading' | 'error' | 'forbidden' | 'ready';

interface Props {
  view: RosterView;
  mode: RosterMode;
  columns: RosterColumn[];
  summary: TaRosterSummary | undefined;
  state: RosterSummaryState;
  /** Dữ liệu còn là của bộ lọc / kỳ trước trong lúc tải lại. */
  stale?: boolean;
  onRetry: () => void;
  collapsed: boolean;
  onToggle: () => void;
  /** Chiều cao đo được của hàng tiêu đề ngày — dòng tổng dính ngay dưới nó. */
  top: number;
}

/** Mọi ô của dòng tổng dính trên (dưới hàng ngày); nền đặc để các dòng nhân viên trượt bên dưới không lộ ra. */
const CELL = 'sticky z-20 border-b-2 border-r bg-slate-50 px-1 py-0.5 align-middle dark:bg-slate-850';
const MESSAGE = 'px-2 text-left text-2xs';

/** Tăng ca / giờ làm / nghỉ phép: dòng phụ là phần chờ duyệt (cảnh báo, tô hổ phách); tổng hợp: dòng phụ là các nhóm ngoại lệ. */
const subIsWarning = (mode: RosterMode) => mode === 'ot' || mode === 'hours' || mode === 'leave';

function DayCell({ mode, view, col, day, summary, top }: { mode: RosterMode; view: RosterView; col: RosterColumn; day: TaRosterSummaryDay | undefined; summary: TaRosterSummary; top: number }) {
  const testId = `ta-roster-summary-${col.date}`;
  const base = cn(CELL, ROSTER_GRID_LINE, 'text-center tabular-nums', col.isToday && 'text-primary');
  if (!day) {
    return (
      <td className={base} style={{ top }} data-testid={testId} title="Không có số liệu ngày này">
        <span className="text-2xs text-slate-400 dark:text-slate-500">—</span>
      </td>
    );
  }
  const { main, sub, subNarrow, title } = rosterSummaryCell(mode, day, summary.shiftCounts);
  const muted = main === '0' || main === '0h';
  const warning = subIsWarning(mode);
  const SUB = 'block truncate text-[10px] leading-tight';
  /** Dòng phụ hẹp ("−3", "?2", "chờ 2h", "có thể −8h") luôn là ngoại lệ → tông cảnh báo; dòng nhóm đầy đủ của ô tuần tông xám. */
  const WARN_TONE = 'font-medium text-amber-700 dark:text-amber-300';
  const SUB_TONE = warning ? WARN_TONE : 'text-slate-500 dark:text-slate-400';
  return (
    <td className={base} style={{ top }} data-testid={testId} title={title} aria-label={title}>
      <span
        className={cn(
          'block truncate text-xs leading-tight',
          muted ? 'text-slate-400 dark:text-slate-500' : 'font-semibold text-slate-800 dark:text-slate-100',
          mode === 'shifts' && 'text-2xs'
        )}
      >
        {main}
      </span>
      {/*
        Một dòng phụ dữ liệu (Rule 25 §6). Tăng ca / giờ làm / nghỉ phép: phần chờ duyệt, mọi kiểu xem. Tổng hợp: ô tuần đủ chỗ hiện
        đủ nhóm ("Nghỉ 3 · có thể vắng 2 · CT 1"); ô hẹp và màn thấp / hẹp chỉ còn ngoại lệ vắng quan trọng nhất ("−3" / "?2",
        tông cảnh báo) — ngoại lệ đang xảy ra nên KHÔNG ẩn ở `short:` (Rule 25 §6); không có vắng thì không có dòng phụ.
      */}
      {view === 'week' && !warning ? (
        <>
          {sub && (
            <span className={cn(SUB, SUB_TONE, 'short:hidden max-sm:hidden')} data-testid={`${testId}-sub`}>
              {sub}
            </span>
          )}
          {subNarrow && (
            <span className={cn(SUB, WARN_TONE, 'hidden short:block max-sm:block')} data-testid={`${testId}-sub-narrow`}>
              {subNarrow}
            </span>
          )}
        </>
      ) : (
        (view === 'week' ? sub : subNarrow) && (
          <span className={cn(SUB, view === 'week' ? SUB_TONE : WARN_TONE)} data-testid={`${testId}-sub`}>
            {view === 'week' ? sub : subNarrow}
          </span>
        )
      )}
    </td>
  );
}

/**
 * Dòng tổng mỗi ngày (spec §6.4, R9): hàng thứ hai của `<thead>`, dính dưới hàng ngày, đếm cho CẢ tập đã lọc (không chỉ trang).
 * Thu gọn được (nhớ ở localStorage — `RosterTab`); lỗi / 403 / quá lớn chỉ thay dòng này, không che lưới.
 */
export function RosterSummaryRow({ view, mode, columns, summary, state, stale, onRetry, collapsed, onToggle, top }: Props) {
  const span = columns.length + 1;
  const style = { top };
  const toggleLabel = collapsed ? 'Mở dòng tổng' : 'Thu gọn dòng tổng';
  const count = summary && state === 'ready' ? summary.employeeCount : null;
  const Chevron = collapsed ? ChevronRight : ChevronDown;

  let body: React.ReactNode;
  if (collapsed) {
    body = <td colSpan={span} className={cn(CELL, ROSTER_GRID_LINE)} style={style} />;
  } else if (state === 'forbidden') {
    body = (
      <td colSpan={span} className={cn(CELL, ROSTER_GRID_LINE, MESSAGE, 'text-amber-700 dark:text-amber-300')} style={style} title="Cần quyền xem lịch làm việc (ta.schedule.view)" role="alert">
        Không có quyền xem dòng tổng (403)
      </td>
    );
  } else if (state === 'error') {
    body = (
      <td colSpan={span} className={cn(CELL, ROSTER_GRID_LINE, MESSAGE, 'text-rose-700 dark:text-rose-300')} style={style} role="alert">
        <span className="inline-flex items-center gap-1">
          Không tải được dòng tổng
          <Button variant="link" size="xs" className="px-1" onClick={onRetry}>
            Thử lại
          </Button>
        </span>
      </td>
    );
  } else if (state === 'ready' && summary?.tooLarge) {
    body = (
      <td
        colSpan={span}
        className={cn(CELL, ROSTER_GRID_LINE, MESSAGE, 'text-slate-600 dark:text-slate-300')}
        style={style}
        title={`Bộ lọc đang có ${formatNumberVi(summary.employeeCount)} nhân viên, quá ${formatNumberVi(summary.maxEmployees)} — chọn pháp nhân / đơn vị hoặc tìm theo tên để xem số tổng`}
      >
        Lọc hẹp hơn để xem tổng
      </td>
    );
  } else if (state === 'ready' && summary) {
    const byDate = new Map(summary.days.map((d) => [dateOnly(d.workDate), d]));
    body = (
      <>
        {columns.map((col) => (
          <DayCell key={col.date} mode={mode} view={view} col={col} day={byDate.get(col.date)} summary={summary} top={top} />
        ))}
        <td className={cn(CELL, ROSTER_GRID_LINE, 'border-l lg:right-0 lg:z-30')} style={style} />
      </>
    );
  } else {
    body = (
      <>
        {columns.map((col) => (
          <td key={col.date} className={cn(CELL, ROSTER_GRID_LINE)} style={style} data-testid="ta-roster-summary-skeleton">
            <Skeleton className="mx-auto h-3.5 w-8" />
          </td>
        ))}
        <td className={cn(CELL, ROSTER_GRID_LINE, 'border-l lg:right-0 lg:z-30')} style={style} />
      </>
    );
  }

  return (
    <tr
      data-testid="ta-roster-summary"
      data-state={collapsed ? 'collapsed' : state}
      aria-busy={(!collapsed && (state === 'loading' || stale)) || undefined}
      className={cn('transition-opacity', stale && !collapsed && 'opacity-60')}
    >
      <td className={cn(CELL, ROSTER_GRID_LINE, ROSTER_ROW_NO_COL, 'left-0 z-30')} style={style} />
      <th
        scope="row"
        className={cn(CELL, ROSTER_GRID_LINE, ROSTER_EMPLOYEE_STICKY_LEFT, 'z-30 px-1.5 text-left font-normal')}
        style={style}
        title={
          count != null && summary?.tooLarge
            ? `Bộ lọc đang có ${formatNumberVi(count)} nhân viên, quá ${formatNumberVi(summary.maxEmployees)} — dòng tổng chỉ tính khi lọc hẹp hơn`
            : count != null
              ? `Dòng tổng tính trên toàn bộ ${formatNumberVi(count)} nhân viên khớp bộ lọc (không chỉ trang đang xem)`
              : 'Dòng tổng tính trên toàn bộ nhân viên khớp bộ lọc'
        }
      >
        <span className="flex min-w-0 items-center gap-1">
          <Button variant="ghost" size="xs" className="w-6 shrink-0 px-0" aria-expanded={!collapsed} aria-label={toggleLabel} title={toggleLabel} onClick={onToggle}>
            <Chevron className="h-3.5 w-3.5" aria-hidden />
          </Button>
          {/* Số nhân viên của cả tập lọc đã có ở thanh phân trang — chỉ để trong tooltip (Rule 25 §6: không lặp tổng). */}
          <span className="truncate text-2xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">Tổng</span>
        </span>
      </th>
      {body}
    </tr>
  );
}
