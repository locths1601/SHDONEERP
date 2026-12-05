import React, { useState } from 'react';
import { AlertOctagon, Check, Clock3, MessageSquareWarning, NotebookPen, Play, Star, Unlock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useHasPermission } from '@/hooks/usePermission';
import { useTaskAction } from '../hooks';
import { daysUntil, dueText, friendlyDate, TASK_PERMISSIONS, type MyDayTask } from '../types';
import { PriorityFlag, StatusDot } from './TaskUi';
import { RecurringMark } from './TaskBadges';
import { TaskActionDialog, WorkLogModal, type PendingTaskAction } from './TaskActionDialogs';

const iconBtn =
  'inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-white transition-colors';

/** Ô tròn hoàn thành: bấm = nộp kết quả (ghi chú điền sẵn). */
const CompleteToggle: React.FC<{ t: MyDayTask; onComplete: () => void; disabled: boolean }> = ({ t, onComplete, disabled }) => {
  if (t.status === 'Done')
    return (
      <span className="w-[18px] h-[18px] rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0" aria-label="Đã hoàn thành">
        <Check className="w-3 h-3" strokeWidth={3} />
      </span>
    );
  if (t.status === 'InReview' || t.status === 'PendingApproval')
    return (
      <span className="w-[18px] h-[18px] rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-600 flex items-center justify-center shrink-0" title="Đang chờ rà soát / duyệt">
        <Clock3 className="w-3 h-3" />
      </span>
    );
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onComplete();
      }}
      title="Đánh dấu hoàn thành"
      aria-label="Đánh dấu hoàn thành"
      className={cn(
        'group/ck w-[18px] h-[18px] rounded-full border-2 flex items-center justify-center shrink-0 transition-colors',
        t.isOverdue ? 'border-red-400' : t.priority === 'Urgent' ? 'border-red-400' : t.priority === 'High' ? 'border-amber-400' : 'border-slate-300 dark:border-slate-600',
        'hover:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-40'
      )}
    >
      <Check className="w-2.5 h-2.5 text-emerald-600 opacity-0 group-hover/ck:opacity-100" strokeWidth={3} />
    </button>
  );
};

const DueChip: React.FC<{ t: MyDayTask; refDate?: string }> = ({ t, refDate }) => {
  if (!t.dueDate || t.status === 'Done' || t.status === 'Cancelled') return null;
  const d = daysUntil(t.dueDate, refDate);
  if (t.isOverdue) return <span className="text-[11px] font-medium text-red-600 whitespace-nowrap">Trễ {-(d ?? 0)} ngày</span>;
  if (d === 0) return <span className="text-[11px] font-medium text-amber-600 whitespace-nowrap">Hạn hôm nay</span>;
  return <span className="whitespace-nowrap">Hạn {dueText(t.dueDate)}</span>;
};

interface TaskRowProps {
  t: MyDayTask;
  onOpen: () => void;
  showPlanned?: boolean;
  /** Ngày đang xem (tính "trễ N ngày" theo ngày này). */
  refDate?: string;
}

/** Một dòng công việc gọn (~40px): tick hoàn thành · cờ · tiêu đề · đầu mối · hạn · thao tác khi rê chuột. */
export const TaskRow: React.FC<TaskRowProps> = ({ t, onOpen, showPlanned, refDate }) => {
  const canEdit = useHasPermission(TASK_PERMISSIONS.edit);
  const action = useTaskAction();
  const [pending, setPending] = useState<PendingTaskAction>(null);
  const [logOpen, setLogOpen] = useState(false);
  const closed = t.status === 'Done' || t.status === 'Cancelled';
  const actionable = canEdit && !closed && t.status !== 'InReview' && t.status !== 'PendingApproval';
  const note = t.status === 'Blocked' ? t.blockedReason : t.returnCount > 0 && t.status === 'InProgress' ? t.lastReviewNote : null;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onOpen()}
      className={cn(
        'group relative flex items-start gap-2.5 px-3 py-2 sm:py-1.5 min-w-0 cursor-pointer transition-colors',
        'hover:bg-slate-50 dark:hover:bg-slate-800/50 focus-visible:outline-none focus-visible:bg-sky-50 dark:focus-visible:bg-sky-950/30'
      )}
    >
      <div className="pt-px -m-1.5 p-1.5 shrink-0">
        <CompleteToggle t={t} disabled={!actionable} onComplete={() => setPending({ kind: 'action', action: 'submit', initialNote: 'Đã hoàn thành.' })} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <PriorityFlag priority={t.priority} />
          <span className={cn('text-[14px] sm:text-[13px] leading-5 line-clamp-2 sm:line-clamp-none sm:truncate', closed ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-100 font-medium')} title={t.title}>
            {t.title}
          </span>
          <RecurringMark source={t.source} />
        </div>
        {(() => {
          const showStatus = t.status !== 'Todo' && !closed;
          const showProgress = t.status !== 'Todo' && t.status !== 'Done' && t.progressPercent > 0;
          // ≥ 1280px: hạn & đầu mối nằm ở cột phải — dòng phụ chỉ còn khi có trạng thái/tiến độ/ngày gốc/giờ.
          const wideHasMeta = showStatus || showProgress || showPlanned || t.loggedHoursToday > 0;
          return (
            <div className={cn('flex items-center gap-x-2.5 gap-y-0.5 flex-wrap text-xs sm:text-[11px] text-slate-500 mt-0.5 min-w-0', !wideHasMeta && 'xl:hidden')}>
              {showStatus && <StatusDot status={t.status} className="text-xs sm:text-[11px]" />}
              {showProgress && <span className="tabular-nums">{t.progressPercent}%</span>}
              <span className="xl:hidden">
                <DueChip t={t} refDate={refDate} />
              </span>
              {showPlanned && <span>Từ {friendlyDate(t.plannedDate)}</span>}
              {t.primaryContactName && (
                <span className="inline-flex items-center gap-1 min-w-0 max-w-[220px] xl:hidden">
                  <Star className="w-3 h-3 text-amber-500 shrink-0" />
                  <span className="truncate">{t.primaryContactName}</span>
                </span>
              )}
              {t.loggedHoursToday > 0 && <span>{t.loggedHoursToday}h hôm nay</span>}
            </div>
          );
        })()}
        {note && (
          <div className={cn('flex gap-1 text-xs sm:text-[11px] mt-1', t.status === 'Blocked' ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-300')}>
            {t.status === 'Blocked' ? <AlertOctagon className="w-3 h-3 mt-px shrink-0" /> : <MessageSquareWarning className="w-3 h-3 mt-px shrink-0" />}
            <span className="line-clamp-1">{note}</span>
          </div>
        )}
      </div>

      {/* ≥ 1280px: cột căn phải để dò nhanh đầu mối & hạn theo chiều dọc */}
      <div className="hidden xl:flex items-center gap-4 shrink-0 text-[12px] text-slate-500 self-center">
        <span className="w-[clamp(120px,14vw,220px)] inline-flex items-center gap-1 min-w-0">
          {t.primaryContactName && (
            <>
              <Star className="w-3 h-3 text-amber-500 shrink-0" />
              <span className="truncate" title={t.primaryContactName}>{t.primaryContactName}</span>
            </>
          )}
        </span>
        <span className="w-[92px] text-right">
          <DueChip t={t} refDate={refDate} />
        </span>
      </div>

      {actionable && (
        <div
          className="hidden sm:flex w-[88px] justify-end items-center gap-0.5 shrink-0 self-center opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-opacity"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {t.status === 'Todo' && (
            <button type="button" className={iconBtn} title="Bắt đầu" aria-label="Bắt đầu" disabled={action.isPending} onClick={() => action.mutate({ id: t.id, action: 'start', rowVersion: t.rowVersion })}>
              <Play className="w-3.5 h-3.5" />
            </button>
          )}
          {t.status === 'Blocked' ? (
            <button type="button" className={iconBtn} title="Gỡ vướng" aria-label="Gỡ vướng" onClick={() => setPending({ kind: 'action', action: 'unblock' })}>
              <Unlock className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button type="button" className={iconBtn} title="Báo khó khăn" aria-label="Báo khó khăn" onClick={() => setPending({ kind: 'action', action: 'block' })}>
              <AlertOctagon className="w-3.5 h-3.5" />
            </button>
          )}
          <button type="button" className={iconBtn} title="Cập nhật tiến độ" aria-label="Cập nhật tiến độ" onClick={() => setLogOpen(true)}>
            <NotebookPen className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* Giữ chỗ cùng bề rộng cụm nút để cột Hạn / Đầu mối thẳng hàng giữa các dòng */}
      {!actionable && <div className="hidden sm:block w-[88px] shrink-0" aria-hidden />}

      <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} className="contents">
        <TaskActionDialog pending={pending} taskId={t.id} taskTitle={t.title} rowVersion={t.rowVersion} onClose={() => setPending(null)} />
        {logOpen && <WorkLogModal isOpen onClose={() => setLogOpen(false)} taskId={t.id} taskTitle={t.title} currentProgress={t.progressPercent} />}
      </div>
    </div>
  );
};
