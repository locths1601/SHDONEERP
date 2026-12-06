import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertOctagon, BarChart3, ChevronLeft, ChevronRight } from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { Button } from '@/components/common/Button';
import { Skeleton } from '@/components/common/Skeleton';
import { EmptyState } from '@/components/common/EmptyState';
import { cn, formatDateOnly } from '@/lib/utils';
import { usePeriodReport, usePeriodUserDetail } from '../hooks';
import { addDays, todayIso, type PeriodUserSummary } from '../types';
import { Delta, TaskStatusBadge, TrendBadge } from '../components/TaskBadges';
import { Avatar, SegmentedControl } from '../components/TaskUi';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { TaskDetailDrawer } from '../components/TaskDetailDrawer';
import { TaskFormDrawer } from '../components/TaskFormDrawer';

type PeriodType = 'Day' | 'Week' | 'Month';
const PERIOD_COPY: Record<PeriodType, { label: string; prev: string; cur: string }> = {
  Day: { label: 'Ngày', prev: 'Hôm trước', cur: 'Hôm nay' },
  Week: { label: 'Tuần', prev: 'Tuần trước', cur: 'Tuần này' },
  Month: { label: 'Tháng', prev: 'Tháng trước', cur: 'Tháng này' },
};

const shiftAnchor = (iso: string, type: PeriodType, dir: 1 | -1) => {
  if (type === 'Day') return addDays(iso, dir);
  if (type === 'Week') return addDays(iso, 7 * dir);
  const [y, m] = iso.split('-').map(Number);
  const d = new Date(y, m - 1 + dir, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

const rangeLabel = (from: string, to: string) => (from.slice(0, 10) === to.slice(0, 10) ? formatDateOnly(from) : `${formatDateOnly(from)} – ${formatDateOnly(to)}`);

const errorStatus = (e: unknown) => (e as { status?: number } | null)?.status;
const errorMessage = (e: unknown) => (e instanceof Error ? e.message : undefined);
const pct = (v?: number | null) => (v == null ? '—' : `${v}%`);

const Metric: React.FC<{ prev: number; cur: number; higherIsBetter?: boolean; suffix?: string; title?: string }> = ({ prev, cur, higherIsBetter, suffix = '', title }) => (
  <div className="text-right tabular-nums leading-tight" title={title}>
    <div>
      <span className="text-slate-400 text-xs">{prev}{suffix} → </span>
      <b>{cur}{suffix}</b>
    </div>
    <Delta prev={prev} cur={cur} higherIsBetter={higherIsBetter} />
  </div>
);

/** Người × (kỳ trước, kỳ này): làm gì, tiến bộ hay gặp khó khăn. Chi tiết chỉ tải khi mở dòng. */
const PersonPanel: React.FC<{
  u: PeriodUserSummary;
  periodType: PeriodType;
  anchorDate: string;
  copy: { prev: string; cur: string };
  onOpenTask: (id: string) => void;
}> = ({ u, periodType, anchorDate, copy, onOpenTask }) => {
  const { data, isLoading, isError, error, refetch } = usePeriodUserDetail(u.userId, { periodType, anchorDate });
  if (isLoading) {
    return (
      <div className="glass-well glass-divider border-t px-3 py-3 grid grid-cols-1 lg:grid-cols-2 gap-4" aria-busy="true">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="glass-well glass-divider border-t px-3 py-3 flex items-center gap-2 text-sm text-red-600">
        {errorStatus(error) === 403 ? 'Bạn không có quyền xem chi tiết người này.' : errorMessage(error) || 'Không tải được chi tiết.'}
        <Button size="xs" variant="outline" onClick={() => refetch()}>Thử lại</Button>
      </div>
    );
  }
  const acts = data.activities;
  const tasks = data.tasks;
  const diffs = data.difficulties;

  const column = (period: 'Previous' | 'Current', title: string) => {
    const a = acts.filter((x) => x.period === period);
    const t = tasks.filter((x) => x.period === period);
    const loggedTaskIds = new Set(a.map((x) => x.taskId));
    const unlogged = t.filter((x) => !loggedTaskIds.has(x.taskId));
    return (
      <div className="min-w-0 space-y-1.5">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h4>
        {a.length === 0 && unlogged.length === 0 && <p className="text-xs text-slate-400">Không có hoạt động.</p>}
        {a.map((x, i) => (
          <div key={`${x.taskId}-${x.logDate}-${i}`} className="text-sm min-w-0">
            <button type="button" className="font-medium hover:underline text-left truncate max-w-full block" onClick={() => onOpenTask(x.taskId)}>
              {x.taskTitle}
            </button>
            <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line">
              <span className="text-xs text-slate-400">{formatDateOnly(x.logDate).slice(0, 5)} · {x.hours}h · </span>
              {x.content}
            </p>
            {x.nextPlan && <p className="text-xs text-sky-700 dark:text-sky-300">→ {x.nextPlan}</p>}
          </div>
        ))}
        {unlogged.map((x) => (
          <div key={x.taskId} className="text-sm flex items-center gap-2 min-w-0">
            <button type="button" className="truncate hover:underline text-left" onClick={() => onOpenTask(x.taskId)}>
              {x.taskTitle}
            </button>
            <span className="shrink-0">
              <TaskStatusBadge status={x.taskStatus} overdue={x.isOverdue} />
            </span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="glass-well glass-divider border-t px-3 py-3 space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {column('Previous', copy.prev)}
        {column('Current', copy.cur)}
      </div>
      {diffs.length > 0 && (
        <div className="space-y-1">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-red-600">
            <AlertOctagon className="w-3.5 h-3.5" /> Khó khăn
          </h4>
          {diffs.map((d, i) => (
            <p key={`${d.taskId}-${i}`} className="text-sm">
              <span className="text-xs text-slate-400">{formatDateOnly(d.date).slice(0, 5)} · {d.kind === 'Blocked' ? 'Đang vướng' : 'Nhật ký'} · </span>
              <button type="button" className="font-medium hover:underline" onClick={() => onOpenTask(d.taskId)}>{d.taskTitle}</button>: {d.content}
            </p>
          ))}
        </div>
      )}
    </div>
  );
};

/** Báo cáo công việc theo ngày / tuần / tháng — so sánh kỳ trước và kỳ này để thấy tiến bộ hay khó khăn. */
export const TaskReportPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const periodType = (params.get('periodType') as PeriodType) || 'Week';
  const anchorDate = params.get('anchorDate') || todayIso();
  const userId = params.get('userId') || undefined;
  const [expanded, setExpanded] = useState<string | null>(userId ?? null);
  const isWide = useMediaQuery('(min-width: 1024px)');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const copy = PERIOD_COPY[periodType];

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const { data, isLoading, isError, error, refetch, isFetching } = usePeriodReport({ periodType, anchorDate, userId });
  // Người "Cần chú ý" lên đầu, người chưa có dữ liệu xuống cuối.
  const sortedUsers = useMemo(
    () =>
      [...(data?.users ?? [])].sort(
        (a, b) => Number(b.trend === 'NeedsAttention') - Number(a.trend === 'NeedsAttention') || Number(a.trend === 'NoData') - Number(b.trend === 'NoData')
      ),
    [data]
  );
  const totals = useMemo(() => {
    const u = data?.users ?? [];
    const sum = (f: (x: PeriodUserSummary) => number) => u.reduce((s, x) => s + f(x), 0);
    return {
      curNewOverdue: sum((x) => x.curNewOverdue),
      prevDone: sum((x) => x.prevDone), curDone: sum((x) => x.curDone),
      prevOverdue: sum((x) => x.prevOverdue), curOverdue: sum((x) => x.curOverdue),
      prevHours: sum((x) => Number(x.prevHours)), curHours: sum((x) => Number(x.curHours)),
      attention: u.filter((x) => x.trend === 'NeedsAttention').length,
      improving: u.filter((x) => x.trend === 'Improving').length,
    };
  }, [data]);

  return (
    <PageContainer
      compact
      title="Báo cáo công việc"
      subtitle="Hôm trước/hôm nay, tuần trước/tuần này, tháng trước/tháng này — mỗi người làm gì, tiến bộ hay gặp khó khăn"
      breadcrumbs={[{ label: 'Công việc' }, { label: 'Báo cáo' }]}
      actions={
        <div className="flex items-center gap-2 min-w-0 max-lg:w-full">
          <SegmentedControl<PeriodType>
            ariaLabel="Loại kỳ"
            value={periodType}
            onChange={(p) => set({ periodType: p })}
            options={(Object.keys(PERIOD_COPY) as PeriodType[]).map((p) => ({ value: p, label: PERIOD_COPY[p].label }))}
          />
          <div className="flex min-w-0 max-sm:flex-1 sm:shrink-0 items-center h-[30px] short:h-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <button type="button" className="shrink-0 px-1.5 h-full" aria-label="Kỳ trước" onClick={() => set({ anchorDate: shiftAnchor(anchorDate, periodType, -1) })}>
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button type="button" className="flex-1 min-w-0 truncate px-1 text-xs font-medium whitespace-nowrap" title="Về kỳ hiện tại" onClick={() => set({ anchorDate: null })}>
              {data ? rangeLabel(data.period.currentFrom, data.period.currentTo) : '…'}
            </button>
            <button type="button" className="shrink-0 px-1.5 h-full" aria-label="Kỳ sau" onClick={() => set({ anchorDate: shiftAnchor(anchorDate, periodType, 1) })}>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {userId && (
            <Button size="sm" variant="ghost" className="shrink-0 whitespace-nowrap" onClick={() => set({ userId: null })} title="Xem tất cả nhân sự">
              Xem tất cả<span className="hidden 2xl:inline">&nbsp;nhân sự</span>
            </Button>
          )}
        </div>
      }
    >
      {isError ? (
        <div className="rounded-lg border border-red-200 dark:border-red-900 p-6 text-center space-y-2">
          <p className="text-sm text-red-600">{errorStatus(error) === 403 ? 'Bạn không có quyền xem báo cáo.' : errorMessage(error) || 'Không tải được báo cáo.'}</p>
          <Button size="sm" variant="outline" onClick={() => refetch()}>Thử lại</Button>
        </div>
      ) : isLoading || !data ? (
        <div className="space-y-2">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <>
          {/* Hàng 2 (duy nhất phía trên bảng): chỉ số tổng so với kỳ trước — 1 dòng, tràn thì cuộn ngang. */}
          <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 mb-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              { label: 'hoàn thành', prev: totals.prevDone, cur: totals.curDone, good: true, tone: 'text-emerald-600 dark:text-emerald-400', box: 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30' },
              { label: 'quá hạn', title: `Việc quá hạn tồn cuối kỳ · mới quá hạn trong kỳ: ${totals.curNewOverdue}`, prev: totals.prevOverdue, cur: totals.curOverdue, good: false, tone: 'text-red-600 dark:text-red-400', box: 'border-red-200 bg-red-50/60 dark:border-red-900 dark:bg-red-950/30' },
              { label: 'giờ ghi nhận', prev: Math.round(totals.prevHours * 10) / 10, cur: Math.round(totals.curHours * 10) / 10, good: true, tone: 'text-sky-700 dark:text-sky-300', box: 'border-sky-200 bg-sky-50/60 dark:border-sky-900 dark:bg-sky-950/30' },
            ].map((m) => (
              <div
                key={m.label}
                title={'title' in m ? m.title : undefined}
                className={cn(
                  'inline-flex items-center gap-1 h-[30px] short:h-[26px] px-2 rounded-md border shrink-0',
                  m.cur > 0 ? m.box : 'glass-tile'
                )}
              >
                <span className={cn('text-[13px] font-semibold tabular-nums', m.cur > 0 ? m.tone : 'text-slate-400')}>{m.cur}</span>
                <span className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">{m.label}</span>
                <Delta prev={m.prev} cur={m.cur} higherIsBetter={m.good} />
              </div>
            ))}
            <div className="glass-tile inline-flex items-center gap-1.5 h-[30px] short:h-6 px-2 rounded-md shrink-0 text-xs">
              <span><b className="text-emerald-600 tabular-nums">{totals.improving}</b> tiến bộ</span>
              <span className="text-slate-300">·</span>
              <span><b className={cn('tabular-nums', totals.attention ? 'text-red-600' : 'text-slate-400')}>{totals.attention}</b> cần chú ý</span>
            </div>
            <span className="text-[11px] text-slate-500 whitespace-nowrap pl-1">
              {data.period.isInProgress
                ? <>tính đến {formatDateOnly(data.period.currentEffectiveTo).slice(0, 5)}, so với cùng kỳ {copy.prev.toLowerCase()} ({rangeLabel(data.period.previousFrom, data.period.previousEffectiveTo)})</>
                : <>so với {copy.prev.toLowerCase()} ({rangeLabel(data.period.previousFrom, data.period.previousTo)})</>}
              {isFetching && ' · đang cập nhật…'}
            </span>
          </div>

          {data.users.length === 0 ? (
            <EmptyState icon={<BarChart3 className="w-5 h-5" />} title="Chưa có dữ liệu" description="Không có nhân sự hoặc công việc nào trong phạm vi bạn được xem." />
          ) : !isWide ? (
            // < 1024px: mỗi người một thẻ, 4 chỉ số so sánh kỳ — thay bảng 8 cột bị cắt.
            <ul className="glass-panel glass-divide rounded-xl overflow-hidden">
              {sortedUsers.map((u) => (
                <li key={u.userId}>
                  <button
                    type="button"
                    onClick={() => setExpanded(expanded === u.userId ? null : u.userId)}
                    aria-expanded={expanded === u.userId}
                    className="w-full text-left px-3.5 py-3 space-y-2.5 active:bg-slate-50 dark:active:bg-slate-800/60"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={u.fullName} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[14px] font-medium truncate">{u.fullName}</div>
                        {u.orgUnitName && <div className="text-xs text-slate-500 truncate">{u.orgUnitName}</div>}
                      </div>
                      <TrendBadge trend={u.trend} reason={u.trendReason} />
                      <ChevronRight className={cn('w-4 h-4 text-slate-400 transition-transform shrink-0', expanded === u.userId && 'rotate-90')} />
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      {[
                        { l: 'Xong', p: u.prevDone, c: u.curDone, good: true },
                        { l: 'Quá hạn', p: u.prevOverdue, c: u.curOverdue, good: false },
                        { l: 'Giờ', p: Number(u.prevHours), c: Number(u.curHours), good: true },
                        { l: 'Khó khăn', p: u.prevDifficulties, c: u.curDifficulties, good: false },
                      ].map((m) => (
                        <div key={m.l} className="glass-well rounded-lg py-1.5">
                          <div className="text-[15px] font-semibold tabular-nums leading-tight">{m.c}</div>
                          <div className="text-[11px] text-slate-500">{m.l}</div>
                          <Delta prev={m.p} cur={m.c} higherIsBetter={m.good} />
                        </div>
                      ))}
                    </div>
                  </button>
                  {expanded === u.userId && <PersonPanel u={u} periodType={periodType} anchorDate={anchorDate} copy={copy} onOpenTask={setDetailId} />}
                </li>
              ))}
            </ul>
          ) : (
            <div className="glass-panel rounded-xl overflow-x-auto">
              <table className="w-full text-[13px] min-w-[900px]">
                <thead className="glass-well text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="text-left px-3 py-1.5 font-medium">Nhân sự</th>
                    <th className="text-right px-3 py-1.5 font-medium">Việc kế hoạch</th>
                    <th className="text-right px-3 py-1.5 font-medium">Hoàn thành</th>
                    <th className="text-right px-3 py-1.5 font-medium">Đúng hạn</th>
                    <th className="text-right px-3 py-1.5 font-medium">Quá hạn</th>
                    <th className="text-right px-3 py-1.5 font-medium">Giờ</th>
                    <th className="text-right px-3 py-1.5 font-medium">Khó khăn</th>
                    <th className="text-left px-3 py-1.5 font-medium">Xu hướng</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedUsers.map((u) => (
                    <React.Fragment key={u.userId}>
                      <tr
                        className={cn('glass-row border-t cursor-pointer', expanded === u.userId && 'bg-sky-50/60 dark:bg-sky-950/20')}
                        onClick={() => setExpanded(expanded === u.userId ? null : u.userId)}
                        aria-expanded={expanded === u.userId}
                      >
                        <td className="px-3 py-1.5 min-w-[220px]">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ChevronRight className={cn('w-3.5 h-3.5 text-slate-400 transition-transform shrink-0', expanded === u.userId && 'rotate-90')} aria-hidden />
                            <Avatar name={u.fullName} size="md" />
                            <div className="min-w-0">
                              <div className="font-medium truncate text-slate-800 dark:text-slate-100">{u.fullName}</div>
                              {u.orgUnitName && <div className="text-[11px] text-slate-500 truncate">{u.orgUnitName}</div>}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-1.5">
                          <Metric prev={u.prevPlanned} cur={u.curPlanned} title={`Hoàn thành kế hoạch: ${pct(u.prevCompletionRate)} → ${pct(u.curCompletionRate)} (${u.curPlanDone}/${u.curPlanned} việc)`} />
                        </td>
                        <td className="px-3 py-1.5"><Metric prev={u.prevDone} cur={u.curDone} /></td>
                        <td className="px-3 py-1.5 text-right tabular-nums" title={`Trên việc xong có hạn: ${u.prevDueDone} → ${u.curDueDone} việc`}>
                          <span className="text-xs text-slate-400">{pct(u.prevOnTimeRate)} → </span>
                          <b>{pct(u.curOnTimeRate)}</b>
                        </td>
                        <td className="px-3 py-1.5">
                          <Metric prev={u.prevOverdue} cur={u.curOverdue} higherIsBetter={false} title={`Tồn cuối kỳ · mới quá hạn trong kỳ: ${u.prevNewOverdue} → ${u.curNewOverdue}`} />
                        </td>
                        <td className="px-3 py-1.5"><Metric prev={Number(u.prevHours)} cur={Number(u.curHours)} suffix="h" /></td>
                        <td className="px-3 py-1.5 text-right tabular-nums leading-tight" title="Nhật ký có khó khăn trong kỳ">
                          {u.curDifficulties > 0 ? <span className="text-red-600 font-medium">{u.curDifficulties}</span> : <span className="text-slate-400">0</span>}
                          {!!u.blockedNow && <div className="text-[11px] text-red-600 whitespace-nowrap">{u.blockedNow} đang vướng</div>}
                        </td>
                        <td className="px-3 py-1.5"><TrendBadge trend={u.trend} reason={u.trendReason} /></td>
                      </tr>
                      {expanded === u.userId && (
                        <tr>
                          <td colSpan={8} className="p-0">
                            <PersonPanel u={u} periodType={periodType} anchorDate={anchorDate} copy={copy} onOpenTask={setDetailId} />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <TaskDetailDrawer taskId={detailId} onClose={() => setDetailId(null)} onEdit={(id) => setEditId(id)} />
      <TaskFormDrawer isOpen={Boolean(editId)} taskId={editId} onClose={() => setEditId(null)} />
    </PageContainer>
  );
};
