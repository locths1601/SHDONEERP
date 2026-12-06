import React from 'react';
import { AlertOctagon, ListTodo } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Skeleton } from '@/components/common/Skeleton';
import { formatDateOnly } from '@/lib/utils';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { usePeriodUserDetail } from '../../hooks';
import { TREND_REASON_LABELS, type PeriodUserSummary } from '../../types';
import { Delta, TaskStatusBadge, TrendBadge } from '../TaskBadges';
import { pct, round1, type PeriodType } from './reportModel';

const errorStatus = (e: unknown) => (e as { status?: number } | null)?.status;
const errorMessage = (e: unknown) => (e instanceof Error ? e.message : undefined);

const Tile: React.FC<{ label: string; prev: React.ReactNode; cur: React.ReactNode; delta?: React.ReactNode; title?: string }> = ({ label, prev, cur, delta, title }) => (
  <div className="glass-well rounded-lg px-2.5 py-2 min-w-0" title={title}>
    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">{label}</div>
    <div className="flex items-baseline gap-1.5 tabular-nums">
      <b className="text-lg text-slate-800 dark:text-slate-100">{cur}</b>
      {delta}
    </div>
    <div className="text-[11px] text-slate-400 tabular-nums">kỳ trước {prev}</div>
  </div>
);

/** Chi tiết một người trong hai kỳ: chỉ số so sánh, đã làm gì (nhật ký / việc), khó khăn. Tải khi mở. */
export const PersonReportDrawer: React.FC<{
  user: PeriodUserSummary | null;
  periodType: PeriodType;
  anchorDate: string;
  copy: { prev: string; cur: string };
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
  onOpenTaskList: (u: PeriodUserSummary) => void;
}> = ({ user, periodType, anchorDate, copy, onClose, onOpenTask, onOpenTaskList }) => {
  const { data, isLoading, isError, error, refetch } = usePeriodUserDetail(user?.userId ?? null, { periodType, anchorDate });
  const u = user;

  const column = (period: 'Previous' | 'Current', title: string) => {
    if (!data) return null;
    const acts = data.activities.filter((x) => x.period === period);
    const tasks = data.tasks.filter((x) => x.period === period);
    const logged = new Set(acts.map((x) => x.taskId));
    const unlogged = tasks.filter((x) => !logged.has(x.taskId));
    return (
      <section className="min-w-0 space-y-1.5">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h4>
        {acts.length === 0 && unlogged.length === 0 && <p className="text-xs text-slate-400">Không có hoạt động.</p>}
        {acts.map((x, i) => (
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
      </section>
    );
  };

  return (
    <SideDrawer
      isOpen={Boolean(u)}
      onClose={onClose}
      title={u ? <EmployeeNameTag name={u.fullName} code={u.employeeCode} userId={u.userId} /> : ''}
      subtitle={u?.orgUnitName || undefined}
      headerActions={u ? <TrendBadge trend={u.trend} reason={u.trendReason} /> : undefined}
      footer={
        u ? (
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Đóng</Button>
            <Button onClick={() => onOpenTaskList(u)}>
              <ListTodo className="w-4 h-4 mr-1.5" />
              Việc đang mở của người này
            </Button>
          </div>
        ) : undefined
      }
    >
      {u && (
        <div className="space-y-4">
          {u.trend !== 'Stable' && u.trend !== 'NoData' && (
            <p className={u.trend === 'NeedsAttention' ? 'text-sm text-red-600 dark:text-red-400' : 'text-sm text-emerald-700 dark:text-emerald-400'}>
              {TREND_REASON_LABELS[u.trendReason] ?? u.trendReason}
            </p>
          )}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <Tile label="Hoàn thành" prev={u.prevDone} cur={u.curDone} delta={<Delta prev={u.prevDone} cur={u.curDone} />}
              title={`${u.curPlanDone}/${u.curPlanned} việc kế hoạch đã xong (${pct(u.curCompletionRate)})`} />
            <Tile label="Đúng hạn" prev={pct(u.prevOnTimeRate)} cur={pct(u.curOnTimeRate)}
              delta={u.prevOnTimeRate != null && u.curOnTimeRate != null ? <Delta prev={u.prevOnTimeRate} cur={u.curOnTimeRate} /> : undefined}
              title={`Trên ${u.curDueDone} việc xong có hạn`} />
            <Tile label="Quá hạn tồn" prev={u.prevOverdue} cur={u.curOverdue} delta={<Delta prev={u.prevOverdue} cur={u.curOverdue} higherIsBetter={false} />}
              title={`Mới quá hạn trong kỳ: ${u.curNewOverdue}`} />
            <Tile label="Giờ ghi nhận" prev={`${round1(Number(u.prevHours))}h`} cur={`${round1(Number(u.curHours))}h`}
              delta={<Delta prev={round1(Number(u.prevHours))} cur={round1(Number(u.curHours))} />} />
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" aria-busy="true">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : isError || !data ? (
            <div className="flex items-center gap-2 text-sm text-red-600">
              {errorStatus(error) === 403 ? 'Bạn không có quyền xem chi tiết người này.' : errorMessage(error) || 'Không tải được chi tiết.'}
              <Button size="xs" variant="outline" onClick={() => refetch()}>Thử lại</Button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {column('Previous', copy.prev)}
                {column('Current', copy.cur)}
              </div>
              {data.difficulties.length > 0 && (
                <section className="space-y-1">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-red-600">
                    <AlertOctagon className="w-3.5 h-3.5" /> Khó khăn
                  </h4>
                  {data.difficulties.map((d, i) => (
                    <p key={`${d.taskId}-${i}`} className="text-sm">
                      <span className="text-xs text-slate-400">{formatDateOnly(d.date).slice(0, 5)} · {d.kind === 'Blocked' ? 'Đang vướng' : 'Nhật ký'} · </span>
                      <button type="button" className="font-medium hover:underline" onClick={() => onOpenTask(d.taskId)}>{d.taskTitle}</button>: {d.content}
                    </p>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      )}
    </SideDrawer>
  );
};
