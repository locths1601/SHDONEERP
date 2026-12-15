import React, { useMemo } from 'react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { SearchInput } from '@/components/common/Input';
import { CustomSelect } from '@/components/common/CustomSelect';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { cn } from '@/lib/utils';
import type { PeriodUserSummary } from '../../types';
import { Delta, TrendBadge } from '../TaskBadges';
import { SegmentedControl } from '../TaskUi';
import { matchesFocus, matchesSearch, pct, round1, type PeopleFocus } from './reportModel';

const TREND_ORDER: Record<string, number> = { NeedsAttention: 0, Improving: 1, Stable: 2, NoData: 3 };

/** Số kỳ này (đậm; 0 thì mờ) + chênh lệch so kỳ trước khi khác 0. Số kỳ trước nằm trong tooltip. */
const Cell: React.FC<{ prev: number; cur: number; higherIsBetter?: boolean; suffix?: string; title?: string; danger?: boolean }> = ({
  prev, cur, higherIsBetter = true, suffix = '', title, danger,
}) => (
  <span className="inline-flex items-baseline justify-end gap-1.5 tabular-nums whitespace-nowrap" title={title ?? `Kỳ trước: ${prev}${suffix}`}>
    <b className={cn('text-[13px]', cur === 0 ? 'font-normal text-slate-300 dark:text-slate-600' : danger ? 'text-red-600 dark:text-red-400' : 'text-slate-800 dark:text-slate-100')}>
      {cur}{suffix}
    </b>
    <Delta prev={prev} cur={cur} higherIsBetter={higherIsBetter} />
  </span>
);

const RateCell: React.FC<{ prev?: number | null; cur?: number | null; title: string }> = ({ prev, cur, title }) => (
  <span className="inline-flex items-baseline justify-end gap-1.5 tabular-nums whitespace-nowrap" title={title}>
    <b className={cn('text-[13px]', cur == null ? 'font-normal text-slate-300 dark:text-slate-600' : 'text-slate-800 dark:text-slate-100')}>{pct(cur)}</b>
    {prev != null && cur != null && <Delta prev={prev} cur={cur} />}
  </span>
);

/** Tab "Theo nhân sự": một hàng công cụ (tìm + lọc nhanh) và lưới; bấm dòng mở chi tiết người. */
export const ReportPeople: React.FC<{
  users: PeriodUserSummary[];
  isLoading: boolean;
  focus: PeopleFocus;
  onFocusChange: (f: PeopleFocus) => void;
  search: string;
  onSearchChange: (v: string) => void;
  onOpenPerson: (u: PeriodUserSummary) => void;
  /** Liên kết mở chi tiết người: lưới chế độ Excel nuốt click ô, nên tên là liên kết thật (mở tab mới / Back được). */
  personHref: (u: PeriodUserSummary) => string;
  activeUserId: string | null;
}> = ({ users, isLoading, focus, onFocusChange, search, onSearchChange, onOpenPerson, personHref, activeUserId }) => {
  const counts = useMemo(
    () => ({
      active: users.filter((u) => matchesFocus(u, 'active')).length,
      attention: users.filter((u) => u.trend === 'NeedsAttention').length,
      improving: users.filter((u) => u.trend === 'Improving').length,
      idle: users.filter((u) => u.trend === 'NoData').length,
      all: users.length,
    }),
    [users]
  );
  const rows = useMemo(
    () =>
      users
        .filter((u) => matchesFocus(u, focus) && matchesSearch(u, search))
        .sort((a, b) => (TREND_ORDER[a.trend] ?? 9) - (TREND_ORDER[b.trend] ?? 9) || b.curOverdue - a.curOverdue || a.fullName.localeCompare(b.fullName, 'vi')),
    [users, focus, search]
  );

  const columns: Column<PeriodUserSummary>[] = [
    {
      key: 'name',
      header: 'Nhân sự',
      minWidth: '200px',
      stickyLeft: true,
      sortable: true,
      accessorFn: (u) => u.fullName,
      render: (u) => <EmployeeNameTag name={u.fullName} code={u.employeeCode} userId={u.userId} to={personHref(u)} layout="stacked" />,
    },
    {
      key: 'org',
      header: 'Đơn vị',
      minWidth: '140px',
      sortable: true,
      hideable: true,
      accessorFn: (u) => u.orgUnitName ?? '',
      render: (u) => <span className="block truncate text-[13px] text-slate-600 dark:text-slate-300" title={u.orgUnitName ?? undefined}>{u.orgUnitName || '—'}</span>,
    },
    {
      key: 'done', header: 'Đã xong', width: '104px', align: 'right', sortable: true, accessorFn: (u) => u.curDone,
      render: (u) => <Cell prev={u.prevDone} cur={u.curDone} title={`Việc hoàn thành trong kỳ (kỳ trước: ${u.prevDone})`} />,
    },
    {
      // Số việc kế hoạch nằm trong tooltip: một cột tỷ lệ thay cho hai cột "Việc KH" + "% kế hoạch".
      key: 'completion', header: 'Kế hoạch', width: '104px', align: 'right', sortable: true, accessorFn: (u) => u.curCompletionRate ?? -1,
      render: (u) => (
        <RateCell
          prev={u.prevCompletionRate}
          cur={u.curCompletionRate}
          title={`${u.curPlanDone}/${u.curPlanned} việc kế hoạch của kỳ đã xong (kỳ trước: ${u.prevPlanDone}/${u.prevPlanned})`}
        />
      ),
    },
    {
      key: 'ontime', header: 'Đúng hạn', width: '100px', align: 'right', sortable: true, accessorFn: (u) => u.curOnTimeRate ?? -1,
      render: (u) => <RateCell prev={u.prevOnTimeRate} cur={u.curOnTimeRate} title={`Trên ${u.curDueDone} việc xong có hạn (kỳ trước: ${pct(u.prevOnTimeRate)})`} />,
    },
    {
      key: 'overdue', header: 'Quá hạn', width: '110px', align: 'right', sortable: true, accessorFn: (u) => u.curOverdue,
      render: (u) => (
        <span className="inline-flex flex-col items-end leading-tight">
          <Cell prev={u.prevOverdue} cur={u.curOverdue} higherIsBetter={false} danger title={`Tồn cuối kỳ (kỳ trước: ${u.prevOverdue}) · mới quá hạn trong kỳ: ${u.curNewOverdue}`} />
          {u.curNewOverdue > 0 && <span className="text-[11px] text-red-600 dark:text-red-400 whitespace-nowrap">+{u.curNewOverdue} mới</span>}
        </span>
      ),
    },
    {
      key: 'hours', header: 'Giờ', width: '90px', align: 'right', sortable: true, accessorFn: (u) => Number(u.curHours),
      render: (u) => <Cell prev={round1(Number(u.prevHours))} cur={round1(Number(u.curHours))} suffix="h" />,
    },
    {
      key: 'difficulty', header: 'Khó khăn', width: '104px', align: 'right', sortable: true, accessorFn: (u) => u.curDifficulties + (u.blockedNow ?? 0),
      render: (u) => (
        <span className="inline-flex flex-col items-end leading-tight">
          <Cell prev={u.prevDifficulties} cur={u.curDifficulties} higherIsBetter={false} danger title={`Nhật ký báo khó khăn trong kỳ (kỳ trước: ${u.prevDifficulties})`} />
          {!!u.blockedNow && <span className="text-[11px] text-amber-600 dark:text-amber-400 whitespace-nowrap">{u.blockedNow} đang vướng</span>}
        </span>
      ),
    },
    {
      key: 'trend', header: 'Xu hướng', width: '130px', sortable: true, accessorFn: (u) => TREND_ORDER[u.trend] ?? 9,
      render: (u) => <TrendBadge trend={u.trend} reason={u.trendReason} />,
    },
  ];

  const focusOptions: { value: PeopleFocus; label: string; count: number; countTone?: string; title?: string }[] = [
    { value: 'active', label: 'Có hoạt động', count: counts.active, title: 'Ẩn người không có việc, nhật ký, quá hạn hay việc vướng' },
    { value: 'attention', label: 'Cần chú ý', count: counts.attention, countTone: 'text-red-600' },
    { value: 'improving', label: 'Tiến bộ', count: counts.improving, countTone: 'text-emerald-600' },
    { value: 'idle', label: 'Chưa hoạt động', count: counts.idle },
    { value: 'all', label: 'Tất cả', count: counts.all },
  ];

  return (
    <DataGrid<PeriodUserSummary>
        density="compact"
        toolbarExtraLeft={
          // Một hàng công cụ duy nhất (Rule 25 "2 hàng"): tìm + lọc nhanh nằm trong toolbar của lưới.
          <div className="flex items-center gap-2 min-w-0">
            <SearchInput value={search} onChange={onSearchChange} placeholder="Tên, mã NV…" aria-label="Tìm nhân sự" className="w-28 sm:w-56 shrink-0" />
            {/* Điện thoại: thanh lọc nhanh không đủ chỗ cạnh các nút của lưới → ô chọn gọn. */}
            <CustomSelect
              size="sm"
              ariaLabel="Lọc nhân sự"
              value={focus}
              onChange={(v) => onFocusChange(v as PeopleFocus)}
              options={focusOptions.map((o) => ({ value: o.value, label: `${o.label} (${o.count})` }))}
              containerClassName="sm:hidden w-36 shrink-0"
            />
            <div className="max-sm:hidden flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <SegmentedControl<PeopleFocus> ariaLabel="Lọc nhân sự" value={focus} onChange={onFocusChange} options={focusOptions} />
            </div>
          </div>
        }
        columns={columns}
        data={rows}
        rowKey={(u) => u.userId}
        isLoading={isLoading}
        onRowClick={onOpenPerson}
        activeRowKey={activeUserId}
        emptyTitle={search ? 'Không tìm thấy nhân sự' : 'Không có ai trong nhóm này'}
        emptyDescription={search ? 'Thử tên hoặc mã nhân viên khác.' : 'Đổi bộ lọc nhanh hoặc chọn "Tất cả".'}
      />
  );
};
