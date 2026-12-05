import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, BellOff, CheckCheck, ClipboardCheck, ListTodo, RefreshCw, Settings2 } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { bellBadge, notificationErrorMessage, safeDeepLink } from '../helpers';
import { useLatestNotifications, useMarkAllNotificationsRead, useMarkNotificationRead, useNotificationCounts } from '../hooks';
import type { NotificationItemDto } from '../types';
import { NotificationRow } from './NotificationUi';

/** Ba nguồn "Việc cần làm" cũ của chuông (đơn chờ duyệt, công việc chờ rà soát, công việc quá hạn) — Header tính và truyền vào. */
export interface BellAttention {
  approvalCount: number;
  taskReviewCount: number;
  overdueTaskCount: number;
  canViewTasks: boolean;
}

const AttentionLink: React.FC<{ icon: React.ReactNode; label: string; count: number; pill: string; onClick: () => void }> = ({ icon, label, count, pill, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full flex items-center justify-between gap-2 px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors text-left cursor-pointer"
  >
    <span className="flex items-center gap-2 min-w-0">
      {icon}
      <span className="truncate font-medium text-slate-800 dark:text-slate-100">{label}</span>
    </span>
    <span className={cn('px-2 py-0.5 rounded-full font-bold tabular-nums', pill)}>{count}</span>
  </button>
);

/**
 * SCR-NTF-01 — chuông thông báo trên header (FEAT-16): số chưa đọc (hỏi lại 30 giây / khi quay lại cửa sổ / khi đổi trang)
 * + nhóm "Việc cần làm" giữ nguyên 3 nguồn cũ; 20 thông báo mới nhất, "Đọc tất cả", "Xem tất cả" → /notifications.
 */
export const NotificationBell: React.FC<{ attention: BellAttention }> = ({ attention }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  const counts = useNotificationCounts();
  const latest = useLatestNotifications(open);
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();

  // Đổi trang → hỏi lại số chưa đọc (thông báo có thể vừa được xử lý ở trang đích).
  const refetchCounts = counts.refetch;
  const countsBlocked = counts.isError;
  useEffect(() => {
    if (!countsBlocked) void refetchCounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  const unread = counts.data?.unread ?? 0;
  const unreadCritical = counts.data?.unreadCritical ?? 0;
  const { approvalCount, taskReviewCount, overdueTaskCount, canViewTasks } = attention;
  const totalAttention = approvalCount + overdueTaskCount + taskReviewCount;
  const badge = bellBadge(unread, totalAttention);
  const alarm = unreadCritical > 0;

  const go = (href: string) => {
    setOpen(false);
    navigate(href);
  };

  const openItem = (n: NotificationItemDto) => {
    if (!n.isRead) markRead.mutate(n.id);
    const link = safeDeepLink(n.deepLink);
    if (link) go(link);
  };

  const ariaLabel = [
    'Thông báo',
    unread > 0 ? `${unread} chưa đọc` : null,
    alarm ? `${unreadCritical} khẩn` : null,
    totalAttention > 0 ? `${totalAttention} việc cần làm` : null,
  ]
    .filter(Boolean)
    .join(', ');

  const items = latest.data?.items ?? [];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-tour="notification-bell"
          aria-label={ariaLabel}
          title={alarm ? `Có ${unreadCritical} thông báo khẩn chưa đọc` : 'Thông báo & việc cần làm'}
          className="h-[26px] w-[26px] inline-flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-md hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors relative cursor-pointer"
        >
          <Bell className={cn('w-4 h-4', alarm && 'text-rose-600 dark:text-rose-400')} />
          {badge.total > 0 && (
            <span
              className={cn(
                'min-w-[16px] h-4 px-1 rounded-full text-white text-[10px] font-bold tabular-nums inline-flex items-center justify-center absolute -top-0.5 -right-0.5 ring-2 ring-white dark:ring-slate-900',
                alarm || totalAttention > 0 ? 'bg-rose-600' : 'bg-blue-600 dark:bg-sky-500'
              )}
            >
              {badge.label}
            </span>
          )}
          {alarm && (
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-rose-500/60 animate-ping pointer-events-none" aria-hidden />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[22rem] max-w-[calc(100vw-16px)] p-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl z-50 overflow-hidden flex flex-col max-h-[min(640px,calc(100dvh-72px))]"
      >
        <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 shrink-0">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">Thông báo</span>
          {unread > 0 && (
            <span
              className={cn(
                'text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-full',
                alarm ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-sky-300'
              )}
            >
              {unread} chưa đọc
            </span>
          )}
          <div className="ml-auto flex items-center gap-1">
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markAll.mutate(null)}
                disabled={markAll.isPending}
                className="h-[23px] px-2 inline-flex items-center gap-1 rounded-md text-xs font-semibold text-blue-600 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-50 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Đọc tất cả
              </button>
            )}
            <button
              type="button"
              onClick={() => go('/notifications/preferences')}
              title="Tùy chọn nhận thông báo"
              aria-label="Tùy chọn nhận thông báo"
              className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto min-h-0 flex-1 overscroll-contain">
          {totalAttention > 0 && (
            <section aria-label="Việc cần làm" className="border-b border-slate-100 dark:border-slate-800 text-xs">
              <div className="px-3.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Việc cần làm</div>
              {approvalCount > 0 && (
                <AttentionLink
                  icon={<ClipboardCheck className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />}
                  label="Đơn & quyết định chờ duyệt"
                  count={approvalCount}
                  pill="bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300"
                  onClick={() => go('/approvals')}
                />
              )}
              {taskReviewCount > 0 && (
                <AttentionLink
                  icon={<ListTodo className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />}
                  label="Công việc chờ rà soát / duyệt"
                  count={taskReviewCount}
                  pill="bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-sky-300"
                  onClick={() => go('/tasks?view=review')}
                />
              )}
              {overdueTaskCount > 0 && (
                <AttentionLink
                  icon={<ListTodo className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />}
                  label="Công việc của tôi quá hạn"
                  count={overdueTaskCount}
                  pill="bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                  onClick={() => go('/tasks/my-day')}
                />
              )}
            </section>
          )}

          {latest.isLoading ? (
            <div className="p-3.5 space-y-3" aria-busy="true" aria-label="Đang tải thông báo">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex gap-2.5 animate-pulse">
                  <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-slate-800" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-3/4 rounded bg-slate-100 dark:bg-slate-800" />
                    <div className="h-2.5 w-full rounded bg-slate-100 dark:bg-slate-800" />
                  </div>
                </div>
              ))}
            </div>
          ) : latest.isError ? (
            <div className="px-4 py-5 text-center">
              <BellOff className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Không tải được thông báo</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{notificationErrorMessage(latest.error, 'Vui lòng thử lại.')}</p>
              <button
                type="button"
                onClick={() => void latest.refetch()}
                className="mt-2 h-[23px] px-2.5 inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" /> Thử lại
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="px-4 py-6 text-center">
              <Bell className="w-6 h-6 text-slate-300 dark:text-slate-600 mx-auto mb-1.5" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{totalAttention > 0 ? 'Chưa có thông báo nào' : 'Mọi việc đang gọn gàng'}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {totalAttention > 0 ? 'Thông báo mới (giao lead, SLA, nhắc hẹn…) sẽ hiện ở đây.' : 'Không có thông báo mới hay việc chờ xử lý.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800" role="list" aria-label="Thông báo mới nhất">
              {items.map((n) => (
                <div role="listitem" key={n.id}>
                  <NotificationRow item={n} compact onOpen={openItem} onMarkRead={(x) => markRead.mutate(x.id)} busy={markRead.isPending} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-3.5 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex items-center gap-3 text-[11px] shrink-0">
          <Link to="/notifications" onClick={() => setOpen(false)} className="font-semibold text-blue-600 dark:text-sky-400 hover:underline">
            Xem tất cả
          </Link>
          <Link to="/approvals" onClick={() => setOpen(false)} className="ml-auto font-semibold text-slate-600 dark:text-slate-300 hover:underline">
            Hộp chờ duyệt
          </Link>
          {canViewTasks && (
            <Link to="/tasks/my-day" onClick={() => setOpen(false)} className="font-semibold text-slate-600 dark:text-slate-300 hover:underline">
              Hôm nay của tôi
            </Link>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};
