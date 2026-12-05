import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Gauge, Inbox, OctagonAlert, Search, Users } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { cn, formatDateOnly } from '@/lib/utils';
import { useWorkload } from '../hooks';
import { addDays, mondayOf, todayIso, type WorkloadRow } from '../types';
import { LoadBar } from '../components/TaskBadges';
import { Avatar, SegmentedControl, StatStrip, type StatItem } from '../components/TaskUi';
import { useMediaQuery } from '@/hooks/useMediaQuery';

type Focus = 'all' | 'risk' | 'overloaded' | 'free';

/** Điểm rủi ro để đưa người cần can thiệp lên đầu: quá hạn & vướng nặng hơn quá tải. */
const riskScore = (r: WorkloadRow) => r.overdueCount * 3 + r.blockedCount * 3 + (r.loadLevel === 'Overloaded' ? 2 : 0) + r.inApprovalCount * 0.5;

const Num: React.FC<{ v: number; tone?: 'danger' | 'warning' | 'violet' | 'success' }> = ({ v, tone }) => (
  <span
    className={cn(
      'inline-flex min-w-[1.75rem] justify-center rounded-md px-1.5 py-0.5 text-[12px] tabular-nums',
      v === 0
        ? 'text-slate-300 dark:text-slate-600'
        : tone === 'danger'
          ? 'bg-red-50 text-red-700 font-semibold dark:bg-red-950/40 dark:text-red-300'
          : tone === 'warning'
            ? 'bg-orange-50 text-orange-700 font-semibold dark:bg-orange-950/40 dark:text-orange-300'
            : tone === 'violet'
              ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300'
              : tone === 'success'
                ? 'text-emerald-600 font-medium'
                : 'text-slate-700 dark:text-slate-200'
    )}
  >
    {v}
  </span>
);

/** Workload theo nhân sự trong tuần — người cần can thiệp (quá hạn, vướng, quá tải) lên đầu. */
export const WorkloadPage: React.FC = () => {
  const navigate = useNavigate();
  const [weekStart, setWeekStart] = useState(mondayOf(todayIso()));
  const [search, setSearch] = useState('');
  const [focus, setFocus] = useState<Focus>('all');
  const isWide = useMediaQuery('(min-width: 1024px)');
  const weekEnd = addDays(weekStart, 6);
  const isThisWeek = weekStart === mondayOf(todayIso());
  const { data = [], isLoading, isError, error, refetch } = useWorkload({ from: weekStart, to: weekEnd, searchTerm: search.trim() || undefined });

  const totals = useMemo(() => {
    const avg = data.length ? Math.round(data.reduce((s, r) => s + r.loadPercent, 0) / data.length) : 0;
    return {
      people: data.length,
      overloaded: data.filter((r) => r.loadLevel === 'Overloaded').length,
      risk: data.filter((r) => r.overdueCount > 0 || r.blockedCount > 0).length,
      free: data.filter((r) => r.loadLevel === 'Low').length,
      overdue: data.reduce((s, r) => s + r.overdueCount, 0),
      blocked: data.reduce((s, r) => s + r.blockedCount, 0),
      approval: data.reduce((s, r) => s + r.inApprovalCount, 0),
      avg,
    };
  }, [data]);

  const rows = useMemo(() => {
    const filtered = data.filter((r) =>
      focus === 'risk' ? r.overdueCount > 0 || r.blockedCount > 0 : focus === 'overloaded' ? r.loadLevel === 'Overloaded' : focus === 'free' ? r.loadLevel === 'Low' : true
    );
    return [...filtered].sort((a, b) => riskScore(b) - riskScore(a) || b.loadPercent - a.loadPercent);
  }, [data, focus]);

  const stats: StatItem[] = [
    { key: 'people', label: 'nhân sự', value: totals.people, icon: <Users className="w-3.5 h-3.5 text-slate-400" /> },
    { key: 'avg', label: 'tải trung bình', value: `${totals.avg}%`, icon: <Gauge className="w-3.5 h-3.5 text-slate-400" /> },
    { key: 'overdue', label: 'việc quá hạn', value: totals.overdue, tone: 'danger', muted: totals.overdue === 0, icon: <AlertTriangle className="w-3.5 h-3.5" />, onClick: () => setFocus('risk') },
    { key: 'blocked', label: 'đang vướng', value: totals.blocked, tone: 'warning', muted: totals.blocked === 0, icon: <OctagonAlert className="w-3.5 h-3.5" />, onClick: () => setFocus('risk') },
    { key: 'approval', label: 'chờ duyệt', value: totals.approval, tone: 'violet', muted: totals.approval === 0, icon: <Inbox className="w-3.5 h-3.5" /> },
  ];

  const focusChips: { value: Focus; label: string; count: number; tone?: string }[] = [
    { value: 'all', label: 'Tất cả', count: totals.people },
    { value: 'risk', label: 'Cần can thiệp', count: totals.risk, tone: 'text-red-600' },
    { value: 'overloaded', label: 'Quá tải', count: totals.overloaded, tone: 'text-red-600' },
    { value: 'free', label: 'Còn dư sức', count: totals.free, tone: 'text-emerald-600' },
  ];

  const columns: Column<WorkloadRow>[] = [
    {
      key: 'name',
      header: 'Nhân sự',
      minWidth: '240px',
      stickyLeft: true,
      render: (r) => (
        <div className="flex items-center gap-2.5 min-w-0 py-0.5">
          <Avatar name={r.fullName} size="md" />
          <div className="min-w-0">
            <div className="text-[13px] font-medium truncate text-slate-800 dark:text-slate-100">{r.fullName}</div>
            {(r.jobTitle || r.orgUnitName || r.employeeCode) && (
              <div className="text-[11px] text-slate-500 truncate">{[r.jobTitle, r.orgUnitName].filter(Boolean).join(' · ') || r.employeeCode}</div>
            )}
          </div>
        </div>
      ),
    },
    { key: 'load', header: 'Tải tuần', width: '250px', render: (r) => <LoadBar percent={r.loadPercent} level={r.loadLevel} /> },
    {
      key: 'hours',
      header: 'Giờ KH · thực tế',
      width: '140px',
      align: 'right',
      render: (r) => (
        // Rule 25 §6: năng lực tuần gần như giống nhau ở mọi dòng → để ở tooltip, không lặp thành chữ trong từng ô
        <span className="tabular-nums text-[13px] whitespace-nowrap" title={`Kế hoạch ${r.plannedHours}h · thực tế ${r.loggedHours}h / năng lực ${r.capacityHours}h`}>
          {r.plannedHours}h <span className="text-slate-400">·</span> {r.loggedHours}h
        </span>
      ),
    },
    { key: 'overdue', header: 'Quá hạn', width: '84px', align: 'center', render: (r) => <Num v={r.overdueCount} tone="danger" /> },
    { key: 'blocked', header: 'Vướng', width: '84px', align: 'center', render: (r) => <Num v={r.blockedCount} tone="warning" /> },
    { key: 'approval', header: 'Chờ duyệt', width: '90px', align: 'center', render: (r) => <Num v={r.inApprovalCount} tone="violet" /> },
    { key: 'open', header: 'Đang mở', width: '84px', align: 'center', render: (r) => <Num v={r.openCount} /> },
    {
      key: 'done',
      header: 'Xong tuần',
      width: '100px',
      align: 'center',
      render: (r) => (
        <span className="text-[12px] tabular-nums">
          <Num v={r.doneInPeriodCount} tone="success" />
          <span className="text-slate-400">/{r.plannedInPeriodCount}</span>
        </span>
      ),
    },
  ];

  return (
    <PageContainer
      compact
      title="Workload"
      subtitle="Tải công việc theo người — giờ kế hoạch so với năng lực (8h × ngày làm việc T2–T6)"
      breadcrumbs={[{ label: 'Công việc' }, { label: 'Workload' }]}
      // QUY TẮC 2 HÀNG: số liệu tổng nằm cùng dòng tiêu đề (cuộn ngang khi hẹp) thay vì 1 hàng riêng.
      headerMeta={<StatStrip items={stats} />}
      actions={
        <div className="flex items-center h-[30px] short:h-[26px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
          <button type="button" className="px-1.5 h-full text-slate-500 hover:text-slate-900 dark:hover:text-white" aria-label="Tuần trước" onClick={() => setWeekStart(addDays(weekStart, -7))}>
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button type="button" className="px-1 text-xs font-medium whitespace-nowrap" onClick={() => setWeekStart(mondayOf(todayIso()))} title="Về tuần này">
            {isThisWeek ? 'Tuần này' : `${formatDateOnly(weekStart).slice(0, 5)} – ${formatDateOnly(weekEnd).slice(0, 5)}`}
          </button>
          <button type="button" className="px-1.5 h-full text-slate-500 hover:text-slate-900 dark:hover:text-white" aria-label="Tuần sau" onClick={() => setWeekStart(addDays(weekStart, 7))}>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      }
    >
      <div className="flex items-center gap-2 min-w-0">
        <div className="relative flex-1 sm:flex-none sm:w-64 min-w-0 sm:shrink-0">
          <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm nhân sự…"
            aria-label="Tìm nhân sự"
            className="w-full h-[30px] short:h-6 pl-8 pr-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] focus:border-sky-400 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900/40 outline-none transition"
          />
        </div>
        <div className="flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <SegmentedControl<Focus>
            ariaLabel="Lọc nhân sự"
            value={focus}
            onChange={setFocus}
            options={focusChips.map((c) => ({ value: c.value, label: c.label, count: c.count, countTone: c.value === 'all' ? undefined : c.tone }))}
          />
        </div>
      </div>

      {isError ? (
        <div className="rounded-xl border border-red-200 dark:border-red-900 p-6 text-center space-y-2">
          <p className="text-sm text-red-600">{(error as any)?.status === 403 ? 'Bạn không có quyền xem workload.' : (error as any)?.message || 'Không tải được workload.'}</p>
          <Button size="sm" variant="outline" onClick={() => refetch()}>Thử lại</Button>
        </div>
      ) : !isWide ? (
        isLoading ? (
          <div className="h-40 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
        ) : rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">Không có nhân sự phù hợp.</p>
        ) : (
          <ul className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((r) => (
              <li key={r.userId}>
                <button
                  type="button"
                  onClick={() => navigate(`/tasks/reports?periodType=Week&userId=${r.userId}&anchorDate=${weekStart}`)}
                  className="w-full text-left px-3.5 py-3 space-y-2 active:bg-slate-50 dark:active:bg-slate-800/60"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={r.fullName} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-medium truncate">{r.fullName}</div>
                      {(r.jobTitle || r.orgUnitName) && <div className="text-xs text-slate-500 truncate">{[r.jobTitle, r.orgUnitName].filter(Boolean).join(' · ')}</div>}
                    </div>
                    <span className="text-xs text-slate-500 tabular-nums shrink-0">{r.plannedHours}h / {r.capacityHours}h</span>
                  </div>
                  <LoadBar percent={r.loadPercent} level={r.loadLevel} />
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>Quá hạn <Num v={r.overdueCount} tone="danger" /></span>
                    <span>Vướng <Num v={r.blockedCount} tone="warning" /></span>
                    <span>Chờ duyệt <Num v={r.inApprovalCount} tone="violet" /></span>
                    <span>Đang mở <Num v={r.openCount} /></span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : (
        <DataGrid<WorkloadRow>
          density="compact"
          columns={columns}
          data={rows}
          rowKey={(r) => r.userId}
          isLoading={isLoading}
          onRowClick={(r) => navigate(`/tasks/reports?periodType=Week&userId=${r.userId}&anchorDate=${weekStart}`)}
          emptyTitle={focus === 'all' ? 'Không có nhân sự trong phạm vi' : 'Không có ai trong nhóm này'}
          emptyDescription="Workload hiển thị bản thân, cấp dưới (theo quản lý trực tiếp) hoặc toàn bộ nếu có quyền quản trị công việc."
        />
      )}
    </PageContainer>
  );
};
