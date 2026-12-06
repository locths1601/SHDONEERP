import React, { useMemo } from 'react';
import { BarChart3, ChevronRight } from 'lucide-react';
import { StatCard } from '@/components/common/StatCard';
import { LineChart } from '@/components/common/LineChart';
import { EmptyState } from '@/components/common/EmptyState';
import { Skeleton } from '@/components/common/Skeleton';
import { Button } from '@/components/common/Button';
import { cn } from '@/lib/utils';
import type { PeriodReport, PeriodTrendPoint, PeriodUserSummary } from '../../types';
import { TREND_REASON_LABELS } from '../../types';
import { Delta } from '../TaskBadges';
import { Avatar } from '../TaskUi';
import { OrgUnitBars, Sparkline } from './ReportCharts';
import {
  attentionList, byOrgUnit, improvingList, pct, totalsOf, trendLabel, trendTooltipLabel,
  type OrgUnitSummary, type PeriodType,
} from './reportModel';

const Panel: React.FC<{ title: string; hint?: string; action?: React.ReactNode; className?: string; children: React.ReactNode }> = ({
  title, hint, action, className, children,
}) => (
  <section className={cn('glass-panel rounded-xl p-3 min-w-0', className)}>
    <header className="flex items-center justify-between gap-2 mb-2 min-w-0">
      <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate" title={hint}>{title}</h3>
      {action}
    </header>
    {children}
  </section>
);

/** Dòng người trong khối "Cần chú ý" / "Tiến bộ": tên + mã, một dòng phụ là lý do hoặc số liệu. */
const PersonLine: React.FC<{ u: PeriodUserSummary; detail: React.ReactNode; onOpen: (u: PeriodUserSummary) => void }> = ({ u, detail, onOpen }) => (
  <li>
    <button
      type="button"
      onClick={() => onOpen(u)}
      className="w-full flex items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
    >
      <Avatar name={u.fullName} size="md" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-1.5 min-w-0">
          <span className="truncate text-[13px] font-medium text-slate-800 dark:text-slate-100">{u.fullName}</span>
          {u.employeeCode && <span className="shrink-0 font-mono text-2xs text-slate-500">{u.employeeCode}</span>}
        </span>
        <span className="block truncate text-xs text-slate-500">{detail}</span>
      </span>
      <ChevronRight className="w-4 h-4 shrink-0 text-slate-300" aria-hidden />
    </button>
  </li>
);

const LIST_LIMIT = 6;

/** Tab Tổng quan: KPI cả nhóm (có xu hướng N kỳ), biểu đồ xu hướng, theo đơn vị, người cần chú ý / tiến bộ. */
export const ReportOverview: React.FC<{
  report: PeriodReport;
  trend: PeriodTrendPoint[] | undefined;
  trendLoading: boolean;
  periodType: PeriodType;
  includesToday: boolean;
  onOpenPerson: (u: PeriodUserSummary) => void;
  onFilterOrgUnit: (row: OrgUnitSummary) => void;
  onShowPeople: (focus: 'attention' | 'improving' | 'active') => void;
  onOpenTasks: (status: 'Overdue' | 'Blocked') => void;
  onSelectPeriod: (fromDate: string) => void;
}> = ({ report, trend, trendLoading, periodType, includesToday, onOpenPerson, onFilterOrgUnit, onShowPeople, onOpenTasks, onSelectPeriod }) => {
  const users = report.users;
  const t = useMemo(() => totalsOf(users), [users]);
  const orgUnits = useMemo(() => byOrgUnit(users), [users]);
  const attention = useMemo(() => attentionList(users), [users]);
  const improving = useMemo(() => improvingList(users), [users]);
  const series = trend ?? [];
  const spark = (f: (p: PeriodTrendPoint) => number | null | undefined) => series.map(f);

  if (users.length === 0) {
    return <EmptyState icon={<BarChart3 className="w-5 h-5" />} title="Chưa có dữ liệu" description="Không có nhân sự hoặc công việc nào trong phạm vi bạn được xem." />;
  }

  const footer = (prev: number | null, cur: number | null, higherIsBetter: boolean, values: (number | null | undefined)[], tone: 'success' | 'danger' | 'info', extra?: React.ReactNode) => (
    <div className="flex items-center justify-between gap-2 min-w-0 h-[18px]">
      <span className="flex items-center gap-1.5 min-w-0">
        {prev != null && cur != null && <Delta prev={prev} cur={cur} higherIsBetter={higherIsBetter} />}
        {extra}
      </span>
      <Sparkline values={values} tone={tone} />
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
        <StatCard
          label="Hoàn thành"
          value={t.curDone}
          color="green"
          isZeroMuted={t.curDone === 0}
          title={`Việc hoàn thành trong kỳ (kỳ trước: ${t.prevDone}) — bấm để xem theo nhân sự`}
          onClick={() => onShowPeople('active')}
          footer={footer(t.prevDone, t.curDone, true, spark((p) => p.done), 'success')}
        />
        <StatCard
          label="Hoàn thành kế hoạch"
          value={pct(t.curCompletionRate)}
          color="blue"
          isZeroMuted={t.curCompletionRate == null}
          title={`${t.curPlanDone}/${t.curPlanned} việc kế hoạch của kỳ đã xong (kỳ trước: ${pct(t.prevCompletionRate)})`}
          footer={footer(t.prevCompletionRate, t.curCompletionRate, true, spark((p) => p.completionRate), 'info')}
        />
        <StatCard
          label="Đúng hạn"
          value={pct(t.curOnTimeRate)}
          color="blue"
          isZeroMuted={t.curOnTimeRate == null}
          title={`Trên ${t.curDueDone} việc xong có hạn (kỳ trước: ${pct(t.prevOnTimeRate)})`}
          footer={footer(t.prevOnTimeRate, t.curOnTimeRate, true, spark((p) => p.onTimeRate), 'info')}
        />
        <StatCard
          label="Quá hạn tồn"
          value={t.curOverdue}
          color={t.curOverdue > 0 ? 'red' : 'gray'}
          title={`Việc quá hạn tại cuối kỳ (kỳ trước: ${t.prevOverdue}); mới quá hạn trong kỳ: ${t.curNewOverdue}${includesToday ? ' — bấm để mở danh sách' : ''}`}
          onClick={includesToday && t.curOverdue > 0 ? () => onOpenTasks('Overdue') : undefined}
          footer={footer(t.prevOverdue, t.curOverdue, false, spark((p) => p.overdue), 'danger',
            t.curNewOverdue > 0 ? <span className="text-[11px] font-medium text-red-600 dark:text-red-400 whitespace-nowrap">+{t.curNewOverdue} mới</span> : undefined)}
        />
        <StatCard
          label="Đang vướng"
          value={t.blockedNow ?? '—'}
          color={t.blockedNow ? 'orange' : 'gray'}
          title={includesToday ? 'Việc đang ở trạng thái Vướng — bấm để mở danh sách' : 'Chỉ có khi kỳ đang xem chứa hôm nay'}
          onClick={t.blockedNow ? () => onOpenTasks('Blocked') : undefined}
          footer={t.curDifficulties > 0 ? (
            <span className="text-[11px] text-slate-500 whitespace-nowrap">{t.curDifficulties} nhật ký báo khó khăn</span>
          ) : undefined}
        />
        <StatCard
          label="Giờ ghi nhận"
          value={`${t.curHours}h`}
          color="purple"
          isZeroMuted={t.curHours === 0}
          title={`Tổng giờ trong nhật ký (kỳ trước: ${t.prevHours}h)`}
          footer={footer(t.prevHours, t.curHours, true, spark((p) => Number(p.hours)), 'info')}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <Panel
          title={`Xu hướng ${series.length || ''} kỳ gần nhất`}
          hint="Tổng cả nhóm theo từng kỳ. Bấm một điểm để xem báo cáo của kỳ đó."
          className="lg:col-span-2"
        >
          {trendLoading && series.length === 0 ? (
            <Skeleton className="h-[220px] w-full" />
          ) : (
            <LineChart
              height={220}
              labels={series.map((p) => trendLabel(p, periodType))}
              tooltipLabels={series.map(trendTooltipLabel)}
              series={[
                { key: 'done', label: 'Hoàn thành', color: '#10b981', values: series.map((p) => p.done), area: true },
                { key: 'planned', label: 'Việc kế hoạch', color: '#0ea5e9', values: series.map((p) => p.planned), dashed: true },
                { key: 'overdue', label: 'Quá hạn tồn', color: '#ef4444', values: series.map((p) => p.overdue) },
              ]}
              yDomain={{ left: 'zero' }}
              onPointClick={(i) => series[i] && onSelectPeriod(series[i].fromDate)}
            />
          )}
        </Panel>

        <Panel title="Theo đơn vị" hint="Tỷ lệ hoàn thành kế hoạch kỳ này; đơn vị nhiều quá hạn lên đầu. Bấm để lọc theo đơn vị.">
          {orgUnits.length === 0 ? <p className="text-xs text-slate-400">Không có dữ liệu.</p> : <OrgUnitBars rows={orgUnits} onSelect={onFilterOrgUnit} />}
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Panel
          title={`Cần chú ý (${attention.length})`}
          hint="Quá hạn tồn tăng, còn quá hạn mà kỳ này chưa có tiến triển, hoặc tỷ lệ đúng hạn giảm mạnh"
          action={attention.length > LIST_LIMIT ? <Button size="xs" variant="ghost" onClick={() => onShowPeople('attention')}>Xem tất cả</Button> : undefined}
        >
          {attention.length === 0 ? (
            <p className="text-xs text-slate-400 px-1.5">Không ai cần chú ý trong kỳ này.</p>
          ) : (
            <ul className="space-y-0.5">
              {attention.slice(0, LIST_LIMIT).map((u) => (
                <PersonLine
                  key={u.userId}
                  u={u}
                  onOpen={onOpenPerson}
                  detail={
                    <>
                      <span className="text-red-600 dark:text-red-400">{TREND_REASON_LABELS[u.trendReason] ?? u.trendReason}</span>
                      {u.curOverdue > 0 && <> · {u.curOverdue} quá hạn</>}
                    </>
                  }
                />
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title={`Tiến bộ (${improving.length})`}
          hint="Hoàn thành nhiều việc hơn kỳ trước, tỷ lệ đúng hạn không giảm"
          action={improving.length > LIST_LIMIT ? <Button size="xs" variant="ghost" onClick={() => onShowPeople('improving')}>Xem tất cả</Button> : undefined}
        >
          {improving.length === 0 ? (
            <p className="text-xs text-slate-400 px-1.5">Chưa có ai tiến bộ rõ trong kỳ này.</p>
          ) : (
            <ul className="space-y-0.5">
              {improving.slice(0, LIST_LIMIT).map((u) => (
                <PersonLine
                  key={u.userId}
                  u={u}
                  onOpen={onOpenPerson}
                  detail={<>Hoàn thành {u.prevDone} → <b className="text-emerald-600 dark:text-emerald-400">{u.curDone}</b> · đúng hạn {pct(u.curOnTimeRate)}</>}
                />
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
};
