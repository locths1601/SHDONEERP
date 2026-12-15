import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { ArrowUpRight, CheckCircle2, ChevronRight, ClipboardCheck, ListChecks, UserRound } from 'lucide-react';
import { Skeleton } from '@/components/common/Skeleton';
import { NAV_GROUPS, canSeeNavItem } from '@/components/layout/navigation';
import { useApprovalInboxTabs } from '@/features/approval-inbox';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useTodayTasks } from '@/features/my-work/TodayTasksPanel';
import { REQUEST_TYPE_LABELS, usePendingTaRequests } from '@/features/ta/requests';
import { inboxSummary } from '@/features/ta/requests/components/PendingTaRequestsPanel';
import type { TaRequestInboxItem } from '@/features/ta/requests/types';
import { useMyDay } from '@/features/workTasks/hooks';
import { cn, parseUtcDate } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { InlineError, Panel, PanelLink, numberVi } from './homeUi';

/** Đơn chờ quá N ngày kể từ lúc gửi → nhấn mạnh. */
const WAIT_WARN_DAYS = 2;
const LIST_LIMIT = 6;

const waitDays = (item: TaRequestInboxItem) => {
  const d = parseUtcDate(item.submittedAtUtc);
  return d ? Math.max(0, Math.floor((Date.now() - d.getTime()) / 86_400_000)) : 0;
};

interface ApprovalGroup {
  key: string;
  label: string;
  count: number;
  to: string;
}

/**
 * "Chờ tôi duyệt" trên trang chủ: tổng mọi loại việc đang chờ người đăng nhập quyết định (đơn chấm công, quyết định
 * nhân sự, đơn nghỉ việc, công việc cần duyệt / rà soát, các tab mở rộng của hộp duyệt) và danh sách người đang chờ lâu nhất.
 * Mỗi nguồn tự kiểm quyền ở API; nguồn lỗi thì bỏ qua, không làm hỏng khối.
 */
export const PendingApprovalsPanel: React.FC<{ className?: string }> = ({ className }) => {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const isAdmin = useAuthStore((s) => s.user?.isAdmin);
  const canTasks = isAdmin || hasPermission('task.item.view');

  const taQ = usePendingTaRequests();
  const todayQ = useTodayTasks();
  const today = format(new Date(), 'yyyy-MM-dd');
  const myDayQ = useMyDay(today, canTasks);
  const extTabs = useApprovalInboxTabs();

  const taItems = useMemo(
    () => [...(taQ.data ?? [])].sort((a, b) => (a.submittedAtUtc ?? '').localeCompare(b.submittedAtUtc ?? '')),
    [taQ.data]
  );

  const groups: ApprovalGroup[] = [];
  const todayCount = (code: string) => todayQ.data?.items.find((i) => i.code === code)?.count ?? 0;
  if (taItems.length > 0) groups.push({ key: 'ta', label: 'Đơn chấm công', count: taItems.length, to: '/approvals?tab=ta' });
  groups.push({ key: 'hr-actions', label: 'Quyết định nhân sự', count: todayCount('HR_ACTION_APPROVAL'), to: '/approvals?tab=hr-actions' });
  groups.push({ key: 'offboarding', label: 'Đơn nghỉ việc', count: todayCount('OFFBOARDING_APPROVAL'), to: '/approvals' });
  for (const t of extTabs) if (t.id !== 'ta') groups.push({ key: t.id, label: t.label, count: t.count, to: `/approvals?tab=${t.id}` });
  if (canTasks && myDayQ.data) {
    const s = myDayQ.data.summary;
    groups.push({ key: 'task-approve', label: 'Công việc chờ duyệt', count: s.pendingMyApprovalCount, to: '/tasks/my-day' });
    groups.push({ key: 'task-review', label: 'Công việc chờ rà soát', count: s.pendingMyReviewCount, to: '/tasks/my-day' });
  }
  const active = groups.filter((g) => g.count > 0);
  const total = active.reduce((s, g) => s + g.count, 0);
  const loading = taQ.isLoading || todayQ.isLoading;

  return (
    <Panel
      title="Chờ tôi duyệt"
      icon={<ClipboardCheck className="h-3.5 w-3.5" />}
      className={className}
      action={
        <span className="flex items-center gap-1.5">
          {total > 0 && (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white" aria-label={`${total} việc đang chờ`}>
              {numberVi(total)}
            </span>
          )}
          <PanelLink to="/approvals">Mở hộp duyệt</PanelLink>
        </span>
      }
      bodyClassName="p-3 sm:p-4"
    >
      {loading ? (
        <div className="space-y-2.5">
          <div className="flex gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-7 w-32 rounded-md" />)}</div>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
        </div>
      ) : taQ.isError && todayQ.isError ? (
        <InlineError message="Không tải được việc chờ duyệt." onRetry={() => { taQ.refetch(); todayQ.refetch(); }} />
      ) : total === 0 ? (
        <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground justify-center">
          <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Không có ai đang chờ bạn duyệt.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex min-w-0 gap-1.5 overflow-x-auto scrollbar-none">
            {active.map((g) => (
              <Link
                key={g.key}
                to={g.to}
                className="glass-tile inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {g.label}
                <span className="rounded-full bg-primary-soft px-1.5 text-[11px] font-bold tabular-nums text-primary">{numberVi(g.count)}</span>
              </Link>
            ))}
          </div>

          {taItems.length > 0 && (
            <ul className="-mx-1">
              {taItems.slice(0, LIST_LIMIT).map((item) => {
                const days = waitDays(item);
                return (
                  <li key={`${item.requestType}-${item.requestId}`}>
                    <div className="glass-row -mb-px flex min-h-12 items-center gap-3 border-b px-1 py-1.5">
                      <div className="min-w-0 flex-1">
                        <EmployeeNameTag
                          name={item.employeeName ?? item.employeeCode}
                          code={item.employeeCode}
                          employeeId={item.employeeId}
                          nameClassName="text-[13px] font-medium"
                        />
                        <p className="truncate text-xs text-muted-foreground" title={item.reason ?? undefined}>
                          <span className="font-medium text-foreground/80">{REQUEST_TYPE_LABELS[item.requestType]}</span>
                          {' · '}
                          {inboxSummary(item)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
                          days >= WAIT_WARN_DAYS
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                            : 'bg-foreground/[0.06] text-muted-foreground'
                        )}
                        title={item.submittedAtUtc ? `Gửi lúc ${format(parseUtcDate(item.submittedAtUtc)!, 'dd/MM/yyyy HH:mm')}` : undefined}
                      >
                        {days === 0 ? 'Hôm nay' : `Chờ ${days} ngày`}
                      </span>
                      <Link
                        to="/approvals?tab=ta"
                        aria-label={`Xử lý ${REQUEST_TYPE_LABELS[item.requestType].toLowerCase()} của ${item.employeeName ?? item.employeeCode}`}
                        className="inline-flex h-[23px] shrink-0 items-center gap-0.5 rounded-md px-2 text-xs font-medium text-primary hover:bg-primary-soft outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        Xử lý <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {taItems.length > LIST_LIMIT && (
            <Link to="/approvals?tab=ta" className="inline-flex h-[23px] items-center text-xs font-medium text-foreground/80 hover:text-primary hover:underline">
              Xem thêm {numberVi(taItems.length - LIST_LIMIT)} đơn
            </Link>
          )}
        </div>
      )}
    </Panel>
  );
};

/* ================================================================== Việc của tôi */

/** Màn trong "Của tôi" còn trỏ trang "Sắp ra mắt" — không đưa ra lối tắt. */
const COMING_SOON = new Set(['/me/compensation', '/me/career']);

/**
 * "Việc của tôi": tóm tắt công việc hôm nay (khi có quyền Công việc) và lối tắt tới các màn tự phục vụ trong nhóm menu
 * "Của tôi" (đơn từ, công, ngày phép, tài sản…) — đúng quyền như menu trái.
 */
export const MyWorkPanel: React.FC<{ className?: string }> = ({ className }) => {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const isAdmin = useAuthStore((s) => s.user?.isAdmin);
  const canTasks = isAdmin || hasPermission('task.item.view');
  const today = format(new Date(), 'yyyy-MM-dd');
  const myDayQ = useMyDay(today, canTasks);

  const links = useMemo(() => {
    const me = NAV_GROUPS.find((g) => g.key === 'me');
    return (me?.items ?? []).filter(
      (i) => i.href !== '/approvals' && !COMING_SOON.has(i.href) && canSeeNavItem(i, isAdmin, hasPermission)
    );
  }, [hasPermission, isAdmin]);

  const s = myDayQ.data?.summary;

  return (
    <Panel title="Việc của tôi" icon={<UserRound className="h-3.5 w-3.5" />} className={className} bodyClassName="p-3 sm:p-4">
      <div className="space-y-3">
        {canTasks && (
          <Link
            to="/tasks/my-day"
            className="glass-tile grid grid-cols-3 gap-1 rounded-lg px-2 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Mở Ngày làm việc của tôi"
          >
            {myDayQ.isLoading || !s ? (
              [0, 1, 2].map((i) => <Skeleton key={i} className="h-9 w-full" />)
            ) : (
              [
                { label: 'Hôm nay', value: `${numberVi(s.todayDoneCount)}/${numberVi(s.todayCount)}`, warn: false, title: 'Đã xong / tổng việc hạn hôm nay' },
                { label: 'Quá hạn', value: numberVi(s.overdueCount), warn: s.overdueCount > 0 },
                { label: 'Đang vướng', value: numberVi(s.blockedCount), warn: s.blockedCount > 0 },
              ].map((x) => (
                <span key={x.label} className="min-w-0 px-1 text-center" title={x.title}>
                  <span className={cn('block text-base font-semibold tabular-nums', x.warn ? 'text-rose-600 dark:text-rose-400' : 'text-foreground')}>
                    {x.value}
                  </span>
                  <span className="block truncate text-[11px] text-muted-foreground">{x.label}</span>
                </span>
              ))
            )}
          </Link>
        )}
        {canTasks && (
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground/80">
              <ListChecks className="h-3.5 w-3.5" /> Truy cập nhanh
            </span>
          </div>
        )}
        <nav aria-label="Truy cập nhanh — Của tôi" className="grid grid-cols-2 gap-1.5">
          {links.map((l) => (
            <Link
              key={l.href}
              to={l.href}
              title={l.label}
              className="group flex min-h-9 min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-foreground outline-none hover:bg-primary-soft hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary [&>svg]:h-3.5 [&>svg]:w-3.5">{l.icon}</span>
              <span className="min-w-0 flex-1 truncate">{l.label}</span>
              <ArrowUpRight className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
            </Link>
          ))}
        </nav>
      </div>
    </Panel>
  );
};
