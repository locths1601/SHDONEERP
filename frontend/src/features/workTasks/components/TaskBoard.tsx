import React, { useState } from 'react';
import { AlertTriangle, ArrowRightLeft, CalendarClock, GripVertical, Inbox, Star } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useTaskAction } from '../hooks';
import { daysUntil, friendlyDate, type TaskListItem, type TaskStatus } from '../types';
import { ProgressBar, RecurringMark, TaskPriorityBadge } from './TaskBadges';
import { TaskActionDialog, type PendingTaskAction } from './TaskActionDialogs';
import { TaskQuickActions } from './TaskQuickActions';
import { Avatar } from './TaskUi';

type ColumnKey = 'Todo' | 'InProgress' | 'Blocked' | 'Waiting' | 'Done';

const COLUMNS: { key: ColumnKey; label: string; statuses: TaskStatus[]; accent: string; bar: string; count: string; hint: string; empty: string }[] = [
  { key: 'Todo', label: 'Chưa bắt đầu', statuses: ['Todo'], accent: 'bg-slate-400', bar: 'before:bg-slate-300 dark:before:bg-slate-600', count: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200', hint: '', empty: 'Không có việc chờ bắt đầu' },
  { key: 'InProgress', label: 'Đang làm', statuses: ['InProgress'], accent: 'bg-sky-500', bar: 'before:bg-sky-500', count: 'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-200', hint: 'Thả vào để bắt đầu', empty: 'Kéo thẻ vào đây để bắt đầu' },
  { key: 'Blocked', label: 'Gặp khó khăn', statuses: ['Blocked'], accent: 'bg-red-500', bar: 'before:bg-red-500', count: 'bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-200', hint: 'Thả vào để báo khó khăn', empty: 'Không có việc vướng 👍' },
  { key: 'Waiting', label: 'Chờ rà soát / duyệt', statuses: ['InReview', 'PendingApproval'], accent: 'bg-amber-500', bar: 'before:bg-amber-500', count: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200', hint: 'Thả vào để nộp kết quả', empty: 'Chưa có việc chờ duyệt' },
  { key: 'Done', label: 'Hoàn thành', statuses: ['Done'], accent: 'bg-emerald-500', bar: 'before:bg-emerald-500', count: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-200', hint: 'Thả vào để nộp kết quả', empty: 'Kéo thẻ vào đây khi xong' },
];

const PRIORITY_EDGE: Record<string, string> = {
  Urgent: 'before:bg-red-500',
  High: 'before:bg-amber-400',
  Normal: 'before:bg-transparent',
  Low: 'before:bg-transparent',
};

/** Bước chuyển hợp lệ khi kéo-thả → hành động nghiệp vụ tương ứng. */
const transition = (from: TaskStatus, to: ColumnKey): PendingTaskAction | 'start' | null => {
  if (to === 'InProgress' && from === 'Todo') return 'start';
  if (to === 'InProgress' && from === 'Blocked') return { kind: 'action', action: 'unblock' };
  if (to === 'Blocked' && (from === 'Todo' || from === 'InProgress')) return { kind: 'action', action: 'block' };
  if ((to === 'Waiting' || to === 'Done') && (from === 'Todo' || from === 'InProgress' || from === 'Blocked'))
    return { kind: 'action', action: 'submit', initialNote: 'Đã hoàn thành.' };
  return null;
};

const DueLabel: React.FC<{ t: TaskListItem }> = ({ t }) => {
  if (!t.dueDate) return null;
  const d = daysUntil(t.dueDate);
  const closed = t.status === 'Done' || t.status === 'Cancelled';
  const tone = closed
    ? 'text-slate-400'
    : t.isOverdue
      ? 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 font-semibold px-1.5 rounded-md'
      : d === 0
        ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 font-semibold px-1.5 rounded-md'
        : 'text-slate-500';
  return (
    <span className={cn('inline-flex items-center gap-1 h-5 text-[11px] whitespace-nowrap', tone)} title={`Hạn ${t.dueDate.slice(0, 10)}`}>
      {t.isOverdue ? <AlertTriangle className="w-3 h-3" /> : <CalendarClock className="w-3 h-3" />}
      {t.isOverdue && d != null ? `Trễ ${-d} ngày` : friendlyDate(t.dueDate)}
    </span>
  );
};

interface TaskBoardProps {
  tasks: TaskListItem[];
  isLoading?: boolean;
  onOpen: (id: string) => void;
}

/** Bảng Kanban theo trạng thái — kéo thẻ của mình sang cột khác để chuyển trạng thái. */
export const TaskBoard: React.FC<TaskBoardProps> = ({ tasks, isLoading, onOpen }) => {
  const me = useAuthStore((s) => s.user?.id);
  const action = useTaskAction();
  const [dragging, setDragging] = useState<TaskListItem | null>(null);
  const [over, setOver] = useState<ColumnKey | null>(null);
  const [pending, setPending] = useState<{ task: TaskListItem; action: PendingTaskAction } | null>(null);

  const moveTo = (t: TaskListItem, col: ColumnKey) => {
    const tr = transition(t.status, col);
    if (!tr) return;
    if (tr === 'start') action.mutate({ id: t.id, action: 'start', rowVersion: t.rowVersion });
    else setPending({ task: t, action: tr });
  };

  const drop = (col: ColumnKey) => {
    const t = dragging;
    setDragging(null);
    setOver(null);
    if (!t) return;
    moveTo(t, col);
  };

  return (
    <>
      <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1 snap-x snap-mandatory lg:snap-none min-h-[360px] short:min-h-[240px] h-[calc(100dvh-210px)] short:h-[calc(100dvh-72px)] max-sm:h-[calc(100dvh-200px)]">
        {COLUMNS.map((col) => {
          const items = tasks.filter((t) => col.statuses.includes(t.status));
          const canDrop = dragging ? transition(dragging.status, col.key) !== null : false;
          const isOver = over === col.key;
          return (
            <section
              key={col.key}
              aria-label={col.label}
              onDragOver={(e) => {
                if (!canDrop) return;
                e.preventDefault();
                setOver(col.key);
              }}
              onDragLeave={() => over === col.key && setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                drop(col.key);
              }}
              className={cn(
                'relative flex flex-col flex-1 basis-0 min-w-[84vw] sm:min-w-[240px] lg:min-w-[232px] snap-start rounded-xl border overflow-hidden transition-all duration-150',
                'before:absolute before:inset-x-0 before:top-0 before:h-[3px]',
                col.bar,
                isOver
                  ? 'bg-sky-50 dark:bg-sky-950/30 border-sky-400 ring-2 ring-sky-200 dark:ring-sky-900'
                  : canDrop
                    ? 'bg-slate-50 dark:bg-slate-900/60 border-dashed border-sky-300 dark:border-sky-700'
                    : 'bg-slate-100/60 dark:bg-slate-900/50 border-slate-200/70 dark:border-slate-800'
              )}
            >
              <header className="flex items-center gap-2 px-3 pt-3 pb-2 shrink-0">
                <span className={cn('w-2 h-2 rounded-full', col.accent)} aria-hidden />
                <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 flex-1 truncate">{col.label}</h3>
                <span className={cn('min-w-[22px] h-5 px-1.5 inline-flex items-center justify-center rounded-full text-[11px] font-semibold tabular-nums', col.count)}>{items.length}</span>
              </header>
              <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 space-y-2">
                {canDrop && col.hint && (
                  <div className={cn('rounded-lg border-2 border-dashed px-3 py-3 text-center text-[11px] font-medium transition-colors', isOver ? 'border-sky-500 text-sky-700 bg-white/70 dark:bg-sky-950/40' : 'border-sky-300 text-sky-600 dark:border-sky-800')}>
                    {col.hint}
                  </div>
                )}
                {isLoading &&
                  Array.from({ length: col.key === 'Todo' || col.key === 'InProgress' ? 2 : 1 }).map((_, i) => (
                    <div key={i} className="h-[92px] rounded-lg bg-white/70 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 animate-pulse" />
                  ))}
                {!isLoading && items.length === 0 && !canDrop && (
                  <div className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300/80 dark:border-slate-700 py-6 px-3 text-center">
                    <Inbox className="w-5 h-5 text-slate-300 dark:text-slate-600" aria-hidden />
                    <p className="text-[11px] text-slate-400">{col.empty}</p>
                  </div>
                )}
                {items.map((t) => {
                  const mine = t.assigneeUserId === me;
                  const draggable = mine && !['Done', 'Cancelled', 'InReview', 'PendingApproval'].includes(t.status);
                  const showProgress = t.status !== 'Done' && t.status !== 'Todo';
                  return (
                    <article
                      key={t.id}
                      draggable={draggable}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', t.id);
                        setDragging(t);
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                      onClick={() => onOpen(t.id)}
                      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onOpen(t.id)}
                      tabIndex={0}
                      className={cn(
                        'group relative rounded-lg border bg-white dark:bg-slate-900 pl-3 pr-2.5 py-2.5 space-y-2 cursor-pointer overflow-hidden',
                        'shadow-[0_1px_2px_rgba(15,23,42,0.05)] hover:shadow-md hover:-translate-y-px hover:border-sky-300 dark:hover:border-sky-700 transition-all duration-150',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400',
                        'before:absolute before:left-0 before:top-0 before:bottom-0 before:w-[3px]',
                        PRIORITY_EDGE[t.priority],
                        t.isOverdue ? 'border-red-200 dark:border-red-900/70' : 'border-slate-200 dark:border-slate-700/80',
                        draggable && 'active:cursor-grabbing',
                        dragging?.id === t.id && 'opacity-40 rotate-1'
                      )}
                    >
                      <div className="flex items-start gap-1.5 min-w-0">
                        <span
                          className={cn(
                            'text-[13px] font-medium leading-snug line-clamp-2 flex-1 min-w-0 text-slate-800 dark:text-slate-100',
                            t.status === 'Done' && 'line-through text-slate-400 dark:text-slate-500'
                          )}
                          title={t.title}
                        >
                          {t.title}
                        </span>
                        <RecurringMark source={t.source} />
                        {draggable && <GripVertical className="hidden lg:block w-3.5 h-3.5 mt-0.5 text-slate-300 opacity-0 group-hover:opacity-100 shrink-0 cursor-grab transition-opacity" aria-hidden />}
                      </div>

                      {(t.primaryContactName || t.priority === 'Urgent' || t.priority === 'High') && (
                        <div className="flex items-center gap-2 min-w-0 text-[11px] text-slate-500">
                          {(t.priority === 'Urgent' || t.priority === 'High') && <TaskPriorityBadge priority={t.priority} />}
                          {t.primaryContactName && (
                            <span className="inline-flex items-center gap-1 min-w-0">
                              <Star className="w-3 h-3 text-amber-500 fill-amber-400/30 shrink-0" />
                              <span className="truncate">{t.primaryContactName}</span>
                            </span>
                          )}
                        </div>
                      )}

                      {(t.returnCount > 0 || t.status === 'InReview' || t.status === 'PendingApproval') && (
                        <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-amber-700 dark:text-amber-300">
                          {t.returnCount > 0 && <span>Trả lại {t.returnCount}×</span>}
                          {t.status === 'InReview' && <span className="truncate">Chờ rà soát · {t.reviewerName}</span>}
                          {t.status === 'PendingApproval' && <span className="truncate">Chờ duyệt · {t.approverName}</span>}
                        </div>
                      )}

                      {showProgress && <ProgressBar value={t.progressPercent} className="min-w-0" />}

                      <div className="flex items-center gap-1.5 min-w-0 min-h-[28px]">
                        <DueLabel t={t} />
                        <span className="flex-1" aria-hidden />
                        {draggable && (
                          /* Màn cảm ứng (< lg) không kéo-thả được → menu chuyển cột thay thế. */
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                onClick={(e) => e.stopPropagation()}
                                onKeyDown={(e) => e.stopPropagation()}
                                className="lg:hidden inline-flex items-center justify-center gap-1 h-[23px] px-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300"
                                aria-label="Chuyển sang cột khác"
                                title="Chuyển sang cột khác"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Chuyển</span>
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52" onClick={(e) => e.stopPropagation()}>
                              {COLUMNS.filter((c) => transition(t.status, c.key) !== null).map((c) => (
                                <DropdownMenuItem key={c.key} onSelect={() => moveTo(t, c.key)} className="flex items-center gap-2 cursor-pointer">
                                  <span className={cn('w-2 h-2 rounded-full', c.accent)} aria-hidden />
                                  {c.label}
                                </DropdownMenuItem>
                              ))}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                        <TaskQuickActions
                          task={t}
                          isAssignee={mine}
                          showLog={false}
                          iconOnly
                          /* ≥ lg: thanh thao tác nổi ở góc phải trên khi rê chuột / focus — thẻ hẹp vẫn gọn. */
                          className="lg:absolute lg:top-1.5 lg:right-1.5 lg:z-10 lg:rounded-lg lg:bg-white/95 lg:dark:bg-slate-900/95 lg:shadow-md lg:ring-1 lg:ring-slate-200 lg:dark:ring-slate-700 lg:p-0.5 lg:invisible lg:opacity-0 lg:group-hover:visible lg:group-hover:opacity-100 lg:group-focus-within:visible lg:group-focus-within:opacity-100 transition-opacity"
                        />
                        <Avatar name={t.assigneeName} size="sm" />
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      {pending && (
        <TaskActionDialog
          pending={pending.action}
          taskId={pending.task.id}
          taskTitle={pending.task.title}
          rowVersion={pending.task.rowVersion}
          onClose={() => setPending(null)}
        />
      )}
    </>
  );
};
