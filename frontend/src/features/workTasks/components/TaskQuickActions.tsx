import React, { useState } from 'react';
import { AlertOctagon, Check, NotebookPen, Play, Unlock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useHasPermission } from '@/hooks/usePermission';
import { useTaskAction } from '../hooks';
import { TASK_PERMISSIONS, type TaskStatus } from '../types';
import { TaskActionDialog, WorkLogModal, type PendingTaskAction } from './TaskActionDialogs';

interface TaskQuickActionsProps {
  task: { id: string; title: string; status: TaskStatus; rowVersion: string; progressPercent: number };
  /** Chỉ người thực hiện mới có thao tác nhanh (backend vẫn kiểm tra lại). */
  isAssignee: boolean;
  size?: 'sm' | 'xs';
  showLog?: boolean;
  /** Chỉ biểu tượng (dùng trong bảng dày). */
  iconOnly?: boolean;
  className?: string;
}

const btn = (size: 'sm' | 'xs') =>
  cn(
    'inline-flex items-center justify-center gap-1 rounded-md border font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-50',
    size === 'xs' ? 'h-7 px-2 text-[11px]' : 'h-8 px-2.5 text-xs'
  );

/** Thao tác nhanh theo trạng thái: Bắt đầu → Xong; Báo khó khăn / Gỡ khó khăn; Cập nhật tiến độ. */
export const TaskQuickActions: React.FC<TaskQuickActionsProps> = ({ task, isAssignee, size = 'xs', showLog = true, iconOnly = false, className }) => {
  const canEdit = useHasPermission(TASK_PERMISSIONS.edit);
  const action = useTaskAction();
  const [pending, setPending] = useState<PendingTaskAction>(null);
  const [logOpen, setLogOpen] = useState(false);
  const s = task.status;
  if (!canEdit || !isAssignee || s === 'Done' || s === 'Cancelled' || s === 'InReview' || s === 'PendingApproval') return null;

  const stop = (e: React.MouseEvent) => e.stopPropagation();

  return (
    <div className={cn('flex items-center gap-1', className)} onClick={stop} onKeyDown={(e) => e.stopPropagation()}>
      {s === 'Todo' && (
        <button
          type="button"
          className={cn(btn(size), 'border-sky-200 text-sky-700 hover:bg-sky-50 dark:border-sky-900 dark:text-sky-300 dark:hover:bg-sky-950/40')}
          disabled={action.isPending}
          onClick={() => action.mutate({ id: task.id, action: 'start', rowVersion: task.rowVersion })}
          title="Bắt đầu làm"
        >
          <Play className="w-3.5 h-3.5" /> {!iconOnly && 'Bắt đầu'}
        </button>
      )}
      {s === 'Blocked' ? (
        <button
          type="button"
          className={cn(btn(size), 'border-orange-200 text-orange-700 hover:bg-orange-50 dark:border-orange-900 dark:text-orange-300')}
          onClick={() => setPending({ kind: 'action', action: 'unblock' })}
          title="Đã xử lý xong khó khăn"
        >
          <Unlock className="w-3.5 h-3.5" /> {!iconOnly && 'Gỡ vướng'}
        </button>
      ) : (
        <button
          type="button"
          className={cn(btn(size), 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800')}
          onClick={() => setPending({ kind: 'action', action: 'block' })}
          title="Báo gặp khó khăn"
          aria-label="Báo gặp khó khăn"
        >
          <AlertOctagon className="w-3.5 h-3.5" />
        </button>
      )}
      {showLog && (
        <button
          type="button"
          className={cn(btn(size), 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800')}
          onClick={() => setLogOpen(true)}
          title="Cập nhật tiến độ"
          aria-label="Cập nhật tiến độ"
        >
          <NotebookPen className="w-3.5 h-3.5" />
        </button>
      )}
      <button
        type="button"
        className={cn(btn(size), 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300')}
        onClick={() => setPending({ kind: 'action', action: 'submit', initialNote: 'Đã hoàn thành.' })}
        title="Hoàn thành / nộp kết quả"
      >
        <Check className="w-3.5 h-3.5" /> {!iconOnly && 'Xong'}
      </button>

      <TaskActionDialog pending={pending} taskId={task.id} taskTitle={task.title} rowVersion={task.rowVersion} onClose={() => setPending(null)} />
      {logOpen && (
        <WorkLogModal isOpen onClose={() => setLogOpen(false)} taskId={task.id} taskTitle={task.title} currentProgress={task.progressPercent} />
      )}
    </div>
  );
};
