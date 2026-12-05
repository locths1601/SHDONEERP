import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Ban,
  CalendarClock,
  Clock3,
  CheckCircle2,
  ClipboardList,
  History,
  Lightbulb,
  Link2,
  NotebookPen,
  Pencil,
  Play,
  RotateCcw,
  Send,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Unlock,
  UserRound,
} from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Skeleton } from '@/components/common/Skeleton';
import { Tabs } from '@/components/common/Tabs';
import { cn, formatDateOnly, formatUtcDateTime } from '@/lib/utils';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useTask } from '../hooks';
import { daysUntil, HISTORY_ACTION_LABELS, nextStepHint, ROLE_LABELS, SESSION_LABELS, STATUS_LABELS, type TaskStatus } from '../types';
import { QuickLogComposer } from './QuickLogComposer';
import { RecurringMark, TaskPriorityBadge, TaskStatusBadge } from './TaskBadges';
import { TaskActionDialog, WorkLogModal, type PendingTaskAction } from './TaskActionDialogs';
import { Avatar, ProgressRing } from './TaskUi';

interface TaskDetailDrawerProps {
  taskId: string | null;
  onClose: () => void;
  onEdit: (id: string) => void;
}

const Row: React.FC<{ label: string; children: React.ReactNode; stacked?: boolean }> = ({ label, children, stacked }) => (
  <div className={cn('text-sm min-w-0', stacked ? 'py-2 space-y-0.5' : 'py-1.5 flex gap-3')}>
    <dt className={cn('shrink-0', stacked ? 'text-[11px] font-medium uppercase tracking-wide text-slate-400' : 'w-32 text-slate-500')}>{label}</dt>
    <dd className="flex-1 min-w-0 text-slate-800 dark:text-slate-200 break-words">{children}</dd>
  </div>
);

export const TaskDetailDrawer: React.FC<TaskDetailDrawerProps> = ({ taskId, onClose, onEdit }) => {
  const { data: task, isLoading, isError, error, refetch } = useTask(taskId);
  const [tab, setTab] = useState('info');
  // Drawer 70% ở màn >= 1280px đủ rộng cho 2 cột: nội dung chính + thẻ thông tin cố định bên phải.
  const twoCol = useMediaQuery('(min-width: 1280px)');
  const activeTab = twoCol && tab === 'info' ? 'logs' : tab;
  const [pending, setPending] = useState<PendingTaskAction>(null);
  const [logOpen, setLogOpen] = useState(false);
  const caps = task?.capabilities;

  const actions = caps && task && (
    <div className="flex flex-wrap items-center justify-between gap-2 [&_button]:h-10 [&_button]:px-3 sm:[&_button]:h-6 sm:[&_button]:px-2">
     <div className="flex flex-wrap gap-1">
      {caps.canEdit && (
        <Button size="sm" variant="ghost" icon={Pencil} onClick={() => onEdit(task.id)}>
          Sửa
        </Button>
      )}
      {caps.canDelete && (
        <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setPending({ kind: 'action', action: 'delete' })}>
          Xoá
        </Button>
      )}
      {caps.canCancel && (
        <Button size="sm" variant="ghost" icon={Ban} onClick={() => setPending({ kind: 'action', action: 'cancel' })}>
          Huỷ việc
        </Button>
      )}
     </div>
     <div className="flex flex-wrap justify-end gap-2">
      {caps.canReopen && (
        <Button size="sm" variant="outline" icon={RotateCcw} onClick={() => setPending({ kind: 'action', action: 'reopen' })}>
          Mở lại
        </Button>
      )}
      {caps.canBlock && (
        <Button size="sm" variant="outline" icon={AlertOctagon} onClick={() => setPending({ kind: 'action', action: 'block' })}>
          Báo khó khăn
        </Button>
      )}
      {caps.canUnblock && (
        <Button size="sm" variant="outline" icon={Unlock} onClick={() => setPending({ kind: 'action', action: 'unblock' })}>
          Gỡ khó khăn
        </Button>
      )}
      {caps.canStart && (
        <Button size="sm" variant="outline" icon={Play} onClick={() => setPending({ kind: 'action', action: 'start' })}>
          Bắt đầu
        </Button>
      )}
      {caps.canSubmit && (
        <Button size="sm" icon={Send} onClick={() => setPending({ kind: 'action', action: 'submit', initialNote: 'Đã hoàn thành.' })}>
          {task.requiresReview || task.requiresApproval ? 'Nộp kết quả' : 'Hoàn thành'}
        </Button>
      )}
      {caps.canReview && (
        <>
          <Button size="sm" variant="danger" icon={ThumbsDown} onClick={() => setPending({ kind: 'review', accepted: false })}>
            Trả lại
          </Button>
          <Button size="sm" icon={ThumbsUp} onClick={() => setPending({ kind: 'review', accepted: true })}>
            Rà soát đạt
          </Button>
        </>
      )}
      {caps.canApprove && (
        <>
          <Button size="sm" variant="danger" icon={ThumbsDown} onClick={() => setPending({ kind: 'approve', accepted: false })}>
            Từ chối
          </Button>
          <Button size="sm" icon={CheckCircle2} onClick={() => setPending({ kind: 'approve', accepted: true })}>
            Phê duyệt
          </Button>
        </>
      )}
     </div>
    </div>
  );
  const overdueDays = task?.isOverdue && task.dueDate ? Math.max(0, -(daysUntil(task.dueDate) ?? 0)) : 0;
  const hint = task ? nextStepHint(task.status, task.requiresReview, task.requiresApproval) : null;
  const isAssigneeView = Boolean(caps?.canLogWork);

  return (
    <>
      <SideDrawer
        isOpen={Boolean(taskId)}
        onClose={onClose}
        icon={<ClipboardList className="w-5 h-5" />}
        title={task ? task.title : 'Chi tiết công việc'}
        subtitle={task ? `${task.code} · ${task.assigneeName ?? ''}` : undefined}
        footer={actions}
      >
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : isError || !task ? (
          <div className="text-center py-10 space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {(error as any)?.status === 404 || !task
                ? 'Không tìm thấy công việc hoặc bạn không có quyền xem.'
                : (error as any)?.message || 'Không tải được công việc.'}
            </p>
            {(error as any)?.traceId && <p className="text-xs text-slate-400">Mã tra cứu: {(error as any).traceId}</p>}
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              Thử lại
            </Button>
          </div>
        ) : (
          <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_300px] xl:gap-6 xl:items-start">
          <div className="space-y-4 min-w-0">
            {task.title.length > 48 && (
              <h3 className="sm:hidden text-[15px] font-semibold leading-snug text-slate-800 dark:text-slate-100">{task.title}</h3>
            )}

            {/* Thẻ tóm tắt: tiến độ + trạng thái + hạn — nắm tình hình trong 1 cái nhìn */}
            <div
              className={cn(
                'flex items-center gap-4 rounded-xl border px-4 py-3',
                task.isOverdue
                  ? 'border-red-200 bg-gradient-to-r from-red-50/80 to-white dark:border-red-900/70 dark:from-red-950/30 dark:to-slate-900'
                  : 'border-slate-200 bg-gradient-to-r from-sky-50/70 to-white dark:border-slate-700 dark:from-sky-950/20 dark:to-slate-900'
              )}
            >
              <ProgressRing value={task.progressPercent} size={52} stroke={5} />
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <TaskStatusBadge status={task.status} overdue={task.isOverdue} />
                  <TaskPriorityBadge priority={task.priority} />
                  <RecurringMark source={task.source} />
                  {task.returnCount > 0 && <span className="text-xs text-amber-600">Bị trả lại {task.returnCount}×</span>}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  {task.dueDate && (
                    <span className={cn('inline-flex items-center gap-1', task.isOverdue && 'text-red-600 dark:text-red-400 font-medium')}>
                      {task.isOverdue ? <AlertTriangle className="w-3.5 h-3.5" /> : <CalendarClock className="w-3.5 h-3.5" />}
                      Hạn {formatDateOnly(task.dueDate)}
                      {overdueDays > 0 ? ` · trễ ${overdueDays} ngày` : ''}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Clock3 className="w-3.5 h-3.5" />
                    {task.loggedHours}h / {task.estimatedHours ?? (task.session === 'AllDay' ? 8 : 4)}h
                  </span>
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Avatar name={task.assigneeName} size="xs" />
                    <span className="truncate">{task.assigneeName}</span>
                  </span>
                </div>
              </div>
            </div>

            {hint && (caps?.canLogWork || caps?.canSubmit || caps?.canUnblock || caps?.canReview || caps?.canApprove) && (
              <div className="flex gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                <Lightbulb className="w-4 h-4 shrink-0 text-amber-500" aria-hidden />
                <span>
                  {caps?.canReview
                    ? 'Bạn là người rà soát: xem kết quả và nhật ký, rồi chọn "Rà soát đạt" hoặc "Trả lại" kèm lý do.'
                    : caps?.canApprove
                      ? 'Bạn là người phê duyệt: xem kết quả, rồi chọn "Phê duyệt" hoặc "Từ chối" kèm lý do.'
                      : hint}
                </span>
              </div>
            )}
            {(task.status === 'InReview' || task.status === 'PendingApproval') && task.resultSummary && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-sm">
                <b>Kết quả đã nộp:</b> <span className="whitespace-pre-line">{task.resultSummary}</span>
              </div>
            )}
            {isAssigneeView && <QuickLogComposer key={task.id} taskId={task.id} currentProgress={task.progressPercent} />}

            {task.status === 'Blocked' && task.blockedReason && (
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-sm text-red-700 dark:text-red-300">
                <b>Khó khăn:</b> {task.blockedReason}
              </div>
            )}
            {task.lastReviewNote && ['InProgress', 'PendingApproval', 'Done'].includes(task.status) && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
                <b>Nhận xét rà soát / phê duyệt:</b> {task.lastReviewNote}
              </div>
            )}

            {twoCol && task.description && (
              <section className="space-y-1">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Mô tả</h4>
                <p className="text-sm whitespace-pre-line text-slate-700 dark:text-slate-200">{task.description}</p>
              </section>
            )}

            <Tabs
              size="sm"
              activeTab={activeTab}
              onChange={setTab}
              showDropdown={false}
              tabs={[
                ...(twoCol ? [] : [{ id: 'info', label: 'Thông tin' }]),
                { id: 'contacts', label: 'Đầu mối', count: task.relations.length },
                { id: 'logs', label: 'Nhật ký', count: task.workLogs.length },
                { id: 'history', label: 'Lịch sử', count: task.histories.length },
              ]}
            />

            {activeTab === 'info' && (
              <dl className="divide-y divide-slate-100 dark:divide-slate-800">
                {task.description && (
                  <Row label="Mô tả">
                    <span className="whitespace-pre-line">{task.description}</span>
                  </Row>
                )}
                <Row label="Người thực hiện">{task.assigneeName}</Row>
                {task.assignedByName && <Row label="Người giao">{task.assignedByName}</Row>}
                <Row label="Phòng ban">{task.orgUnitName ?? '—'}</Row>
                <Row label="Ngày làm">
                  {formatDateOnly(task.plannedDate)} · {SESSION_LABELS[task.session]}
                </Row>
                <Row label="Hạn hoàn thành">{formatDateOnly(task.dueDate)}</Row>
                <Row label="Giờ">
                  Ước tính {task.estimatedHours ?? (task.session === 'AllDay' ? 8 : 4)}h · Đã ghi {task.loggedHours}h
                </Row>
                <Row label="Rà soát">{task.requiresReview ? task.reviewerName : 'Không yêu cầu'}</Row>
                <Row label="Phê duyệt">{task.requiresApproval ? task.approverName : 'Không yêu cầu'}</Row>
                {task.recurrenceTitle && <Row label="Định kỳ">{task.recurrenceTitle}</Row>}
                {task.parentTaskCode && (
                  <Row label="Việc cha">
                    {task.parentTaskCode} — {task.parentTaskTitle}
                  </Row>
                )}
                {task.resultSummary && (
                  <Row label="Kết quả">
                    <span className="whitespace-pre-line">{task.resultSummary}</span>
                  </Row>
                )}
                {task.completedDate && <Row label="Hoàn thành">{formatDateOnly(task.completedDate)}</Row>}
                <Row label="Tạo bởi">
                  {task.createdByName} · {formatUtcDateTime(task.createdAtUtc)}
                </Row>
                {task.children.length > 0 && (
                  <Row label="Việc con">
                    <ul className="space-y-1">
                      {task.children.map((c) => (
                        <li key={c.id} className="flex items-center gap-2 min-w-0">
                          <span className="truncate">
                            {c.code} — {c.title}
                          </span>
                          <span className="shrink-0"><TaskStatusBadge status={c.status} /></span>
                        </li>
                      ))}
                    </ul>
                  </Row>
                )}
              </dl>
            )}

            {activeTab === 'contacts' &&
              (task.relations.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">Công việc chưa khai báo đầu mối.</p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {task.relations.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 py-2 min-w-0">
                      {r.role === 'PrimaryContact' ? (
                        <Star className="w-4 h-4 text-amber-500 shrink-0" />
                      ) : r.role === 'SecondaryContact' ? (
                        <UserRound className="w-4 h-4 text-sky-500 shrink-0" />
                      ) : (
                        <Link2 className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm truncate">
                          {r.displayName}
                          {r.referenceCode && <span className="ml-1.5 text-xs text-slate-400">{r.referenceCode}</span>}
                        </div>
                        <div className="text-xs text-slate-500">
                          {ROLE_LABELS[r.role]} · {r.entityTypeName ?? r.entityType}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              ))}

            {activeTab === 'logs' &&
              (task.workLogs.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <p className="text-sm text-slate-500">Chưa có nhật ký tiến độ.</p>
                  {caps?.canLogWork && (
                    <Button size="sm" variant="outline" icon={NotebookPen} onClick={() => setLogOpen(true)}>
                      Cập nhật tiến độ
                    </Button>
                  )}
                </div>
              ) : (
                <ol className="space-y-3">
                  {task.workLogs.map((l) => (
                    <li key={l.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span>
                          {formatDateOnly(l.logDate)} · {l.hours}h · {l.progressPercent}%
                        </span>
                        <span className="truncate">{l.createdByName}</span>
                      </div>
                      <p className="text-sm whitespace-pre-line">{l.content}</p>
                      {l.difficulty && (
                        <p className="text-sm text-red-600 dark:text-red-400 whitespace-pre-line">
                          <b>Khó khăn:</b> {l.difficulty}
                        </p>
                      )}
                      {l.nextPlan && (
                        <p className="text-sm text-sky-700 dark:text-sky-300 whitespace-pre-line">
                          <b>Tiếp theo:</b> {l.nextPlan}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              ))}

            {activeTab === 'history' && (
              <ol className="relative border-l border-slate-200 dark:border-slate-700 ml-2 space-y-3">
                {task.histories.map((h) => (
                  <li key={h.id} className="ml-4">
                    <span className="absolute -left-1.5 mt-1.5 w-3 h-3 rounded-full bg-slate-300 dark:bg-slate-600" />
                    <div className="flex items-center gap-2 text-sm">
                      <History className="w-3.5 h-3.5 text-slate-400" aria-hidden />
                      <b>{HISTORY_ACTION_LABELS[h.action] ?? h.action}</b>
                      {h.toStatus && h.fromStatus !== h.toStatus && (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500">→ {STATUS_LABELS[h.toStatus as TaskStatus] ? <TaskStatusBadge status={h.toStatus as TaskStatus} /> : h.toStatus}</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      {h.actorName ?? 'Hệ thống'} · {formatUtcDateTime(h.createdAtUtc)}
                    </div>
                    {h.note && <p className="text-sm mt-0.5 whitespace-pre-line text-slate-700 dark:text-slate-300">{h.note}</p>}
                  </li>
                ))}
              </ol>
            )}
          </div>

          {twoCol && (
            <aside className="sticky top-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 px-4 py-3">
              <h4 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 mb-1">Thông tin</h4>
              <dl className="divide-y divide-slate-200/70 dark:divide-slate-700/70">
                <Row stacked label="Người thực hiện">{task.assigneeName}</Row>
                {task.assignedByName && <Row stacked label="Người giao">{task.assignedByName}</Row>}
                <Row stacked label="Phòng ban">{task.orgUnitName ?? '—'}</Row>
                <Row stacked label="Ngày làm">
                  {formatDateOnly(task.plannedDate)} · {SESSION_LABELS[task.session]}
                </Row>
                <Row stacked label="Hạn hoàn thành">{formatDateOnly(task.dueDate)}</Row>
                <Row stacked label="Rà soát">{task.requiresReview ? task.reviewerName : 'Không yêu cầu'}</Row>
                <Row stacked label="Phê duyệt">{task.requiresApproval ? task.approverName : 'Không yêu cầu'}</Row>
                {task.recurrenceTitle && <Row stacked label="Định kỳ">{task.recurrenceTitle}</Row>}
                {task.parentTaskCode && (
                  <Row stacked label="Việc cha">
                    {task.parentTaskCode} — {task.parentTaskTitle}
                  </Row>
                )}
                {task.completedDate && <Row stacked label="Hoàn thành">{formatDateOnly(task.completedDate)}</Row>}
                <Row stacked label="Tạo bởi">
                  {task.createdByName} · {formatUtcDateTime(task.createdAtUtc)}
                </Row>
                {task.children.length > 0 && (
                  <Row stacked label="Việc con">
                    <ul className="space-y-1">
                      {task.children.map((c) => (
                        <li key={c.id} className="flex items-center gap-2 min-w-0">
                          <span className="truncate text-[13px]">
                            {c.code} — {c.title}
                          </span>
                          <span className="shrink-0">
                            <TaskStatusBadge status={c.status} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Row>
                )}
              </dl>
            </aside>
          )}
          </div>
        )}
      </SideDrawer>

      {task && (
        <>
          <TaskActionDialog pending={pending} taskId={task.id} taskTitle={task.title} rowVersion={task.rowVersion} onClose={() => setPending(null)} />
          <WorkLogModal isOpen={logOpen} onClose={() => setLogOpen(false)} taskId={task.id} taskTitle={task.title} currentProgress={task.progressPercent} />
        </>
      )}
    </>
  );
};
