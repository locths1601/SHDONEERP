import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ChevronRight, ClipboardCheck, DoorOpen, FileSignature, ListTodo, MailWarning, MessageSquareQuote, TimerOff } from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { cn } from '@/lib/utils';

export type TodayTaskCode =
  | 'OFFBOARDING_APPROVAL' | 'HR_ACTION_APPROVAL' | 'MY_EXIT_INTERVIEW' | 'OFFBOARDING_LEAVING_SOON' | 'EXIT_INTERVIEW_OVERDUE' | 'EMAIL_FAILED';

export interface TodayTask { code: TodayTaskCode; count: number; urgentCount: number }
export interface TodayTasks { today: string; items: TodayTask[] }

/** Phải khớp TodayTasksService.LeavingSoonDays. */
export const LEAVING_SOON_DAYS = 7;

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

interface TaskView {
  icon: React.ReactNode;
  text: (n: number) => string;
  urgent?: (n: number) => string;
  href: (today: string) => string;
}

/** Thứ tự hiển thị = thứ tự khai báo: việc của chính tôi trước, việc theo vai trò sau. */
export const TODAY_TASKS: Record<TodayTaskCode, TaskView> = {
  OFFBOARDING_APPROVAL: {
    icon: <ClipboardCheck className="h-4 w-4" />, text: (n) => `${n} đơn nghỉ việc chờ bạn duyệt`, urgent: (n) => `${n} quá hạn xử lý`,
    href: () => '/approvals',
  },
  HR_ACTION_APPROVAL: {
    icon: <FileSignature className="h-4 w-4" />, text: (n) => `${n} quyết định nhân sự chờ bạn duyệt`, urgent: (n) => `${n} đã tới ngày hiệu lực`,
    href: () => '/approvals?tab=hr-actions',
  },
  MY_EXIT_INTERVIEW: {
    icon: <MessageSquareQuote className="h-4 w-4" />, text: (n) => `${n} phiếu phỏng vấn nghỉ việc chờ bạn điền`, urgent: (n) => `${n} sắp hết hạn`,
    href: () => '/me/exit-interviews',
  },
  OFFBOARDING_LEAVING_SOON: {
    icon: <DoorOpen className="h-4 w-4" />, text: (n) => `${n} người sắp nghỉ trong ${LEAVING_SOON_DAYS} ngày`, urgent: (n) => `${n} nghỉ hôm nay`,
    href: (today) => `/hrm/offboarding?status=Recorded&lastDayFrom=${today}&lastDayTo=${addDays(today, LEAVING_SOON_DAYS)}`,
  },
  EXIT_INTERVIEW_OVERDUE: {
    icon: <TimerOff className="h-4 w-4" />, text: (n) => `${n} phiếu phỏng vấn quá hạn chưa điền`,
    href: () => '/hrm/exit-interviews?overdue=1',
  },
  EMAIL_FAILED: {
    icon: <MailWarning className="h-4 w-4" />, text: (n) => `${n} email hệ thống gửi lỗi`,
    href: () => '/admin/email-queue?status=Failed',
  },
};

const ORDER = Object.keys(TODAY_TASKS) as TodayTaskCode[];

/** Việc cần hiện: có số > 0, đúng thứ tự khai báo; bỏ mã lạ (API mới hơn giao diện). */
export const visibleTasks = (items: TodayTask[]) =>
  ORDER.map((code) => items.find((i) => i.code === code)).filter((i): i is TodayTask => Boolean(i && i.count > 0));

export const useTodayTasks = () =>
  useQuery({
    queryKey: ['today-tasks'],
    queryFn: () => apiClient.get<TodayTasks>('/me/today-tasks'),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });

/**
 * "Việc cần làm hôm nay" (thiết kế E5 mục 4.3) — số việc đang chờ chính người đăng nhập, bấm để mở đúng danh sách đã lọc.
 * Mỗi loại việc chỉ có khi người dùng có quyền (API quyết định). Lỗi tải thì ẩn khối, không làm hỏng trang Tổng quan.
 */
export const TodayTasksPanel: React.FC<{ className?: string }> = ({ className }) => {
  const { data, isLoading, isError } = useTodayTasks();
  if (isError || (!isLoading && !data)) return null;
  const tasks = data ? visibleTasks(data.items) : [];

  return (
    <section className={cn('rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900', className)}
      aria-labelledby="today-tasks-title">
      <header className="flex h-11 items-center gap-2 border-b border-slate-100 px-3 dark:border-slate-800 sm:px-4">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"><ListTodo className="h-3.5 w-3.5" /></span>
        <h2 id="today-tasks-title" className="text-sm font-semibold text-slate-800 dark:text-slate-100">Việc cần làm hôm nay</h2>
      </header>
      {isLoading ? (
        <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />)}
        </div>
      ) : tasks.length === 0 ? (
        <p className="flex items-center gap-1.5 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Không có việc nào đang chờ bạn.
        </p>
      ) : (
        <ul className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
          {tasks.map((t) => {
            const v = TODAY_TASKS[t.code];
            const urgent = t.urgentCount > 0 && v.urgent ? v.urgent(t.urgentCount) : null;
            const allUrgent = t.urgentCount > 0 && !v.urgent;
            return (
              <li key={t.code}>
                <Link to={v.href(data!.today.slice(0, 10))}
                  className={cn('flex min-h-12 items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors hover:border-blue-300 hover:bg-blue-50/40 dark:hover:bg-slate-800/60',
                    allUrgent || urgent ? 'border-rose-200 dark:border-rose-900' : 'border-slate-200 dark:border-slate-700')}>
                  <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-md',
                    allUrgent || urgent ? 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-300' : 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300')}>{v.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-slate-800 dark:text-slate-100">{v.text(t.count)}</span>
                    {urgent && <span className="block text-xs font-medium text-rose-600 dark:text-rose-400">{urgent}</span>}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
