import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useHasPermission } from '@/hooks/usePermission';
import { daysUntil, dueText, TASK_PERMISSIONS, type TaskListItem } from '../types';
import { Avatar, PriorityFlag, StatusDot } from './TaskUi';
import { RecurringMark } from './TaskBadges';
import { TaskActionDialog, type PendingTaskAction } from './TaskActionDialogs';

const DueText: React.FC<{ t: TaskListItem }> = ({ t }) => {
  if (!t.dueDate || t.status === 'Done' || t.status === 'Cancelled') return null;
  const d = daysUntil(t.dueDate);
  if (t.isOverdue) return <span className="font-medium text-red-600">Trễ {-(d ?? 0)} ngày</span>;
  if (d === 0) return <span className="font-medium text-amber-600">Hạn hôm nay</span>;
  return <span>Hạn {dueText(t.dueDate)}</span>;
};

const Card: React.FC<{ t: TaskListItem; me?: string; onOpen: () => void }> = ({ t, me, onOpen }) => {
  const canEdit = useHasPermission(TASK_PERMISSIONS.edit);
  const [pending, setPending] = useState<PendingTaskAction>(null);
  const mine = t.assigneeUserId === me;
  const closed = t.status === 'Done' || t.status === 'Cancelled';
  const canComplete = canEdit && mine && !closed && t.status !== 'InReview' && t.status !== 'PendingApproval';

  return (
    <li className="relative">
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onOpen()}
        className="flex gap-3 px-3.5 py-3 active:bg-slate-50 dark:active:bg-slate-800/60 min-w-0"
      >
        {canComplete ? (
          // Vùng chạm 40px quanh ô tròn hoàn thành
          <button
            type="button"
            aria-label="Đánh dấu hoàn thành"
            onClick={(e) => {
              e.stopPropagation();
              setPending({ kind: 'action', action: 'submit', initialNote: 'Đã hoàn thành.' });
            }}
            className="-m-2.5 p-2.5 shrink-0 self-start"
          >
            <span className={cn('block w-5 h-5 rounded-full border-2', t.isOverdue || t.priority === 'Urgent' ? 'border-red-400' : t.priority === 'High' ? 'border-amber-400' : 'border-slate-300 dark:border-slate-600')} />
          </button>
        ) : (
          <span className="w-5 shrink-0 pt-0.5">
            <PriorityFlag priority={t.priority} className="w-4 h-4" />
          </span>
        )}
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-start gap-1.5">
            {canComplete && <PriorityFlag priority={t.priority} className="mt-1" />}
            <p className={cn('text-[14px] leading-snug font-medium line-clamp-2 flex-1', closed ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-100')}>{t.title}</p>
            <RecurringMark source={t.source} />
          </div>
          <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-slate-500">
            <StatusDot status={t.status} className="text-xs" />
            <DueText t={t} />
            {t.status !== 'Todo' && t.status !== 'Done' && t.progressPercent > 0 && <span className="tabular-nums">{t.progressPercent}%</span>}
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
            <Avatar name={t.assigneeName} size="xs" />
            <span className="truncate shrink-0 max-w-[45%]">{mine ? 'Tôi' : t.assigneeName}</span>
            {t.primaryContactName && (
              <>
                <span className="text-slate-300">·</span>
                <Star className="w-3 h-3 text-amber-500 shrink-0" />
                <span className="truncate">{t.primaryContactName}</span>
              </>
            )}
          </div>
        </div>
      </div>
      <div onClick={(e) => e.stopPropagation()} className="contents">
        <TaskActionDialog pending={pending} taskId={t.id} taskTitle={t.title} rowVersion={t.rowVersion} onClose={() => setPending(null)} />
      </div>
    </li>
  );
};

interface Props {
  tasks: TaskListItem[];
  isLoading?: boolean;
  me?: string;
  onOpen: (id: string) => void;
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (p: number) => void;
  empty?: React.ReactNode;
}

/** Danh sách dạng thẻ cho màn hình < 1024px — thay bảng nhiều cột (bị cắt trên tablet/điện thoại). */
export const TaskListCards: React.FC<Props> = ({ tasks, isLoading, me, onOpen, page, totalPages, totalItems, onPageChange, empty }) => {
  if (isLoading)
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="p-3.5 space-y-2">
            <div className="h-4 w-3/4 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
            <div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
          </div>
        ))}
      </div>
    );
  if (tasks.length === 0) return <>{empty}</>;

  return (
    <div className="space-y-2">
      <ul className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        {tasks.map((t) => (
          <Card key={t.id} t={t} me={me} onOpen={() => onOpen(t.id)} />
        ))}
      </ul>
      {totalPages > 1 && (
        <nav className="flex items-center justify-between text-xs text-slate-500 px-1" aria-label="Phân trang">
          <span>
            {totalItems} việc · trang {page}/{totalPages}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="inline-flex items-center gap-1 h-[30px] px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" /> Trước
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="inline-flex items-center gap-1 h-[30px] px-3 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40"
            >
              Sau <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </nav>
      )}
    </div>
  );
};
