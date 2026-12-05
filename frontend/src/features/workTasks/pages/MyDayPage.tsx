import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  History,
  Inbox,
  ListTodo,
  Moon,
  OctagonAlert,
  Plus,
  Repeat,
  Sun,
  Sunrise,
  Users,
} from 'lucide-react';
import { PageContainer } from '@/components/common/PageContainer';
import { Button } from '@/components/common/Button';
import { DatePicker } from '@/components/common/DatePicker';
import { Skeleton } from '@/components/common/Skeleton';
import { Can } from '@/components/common/Can';
import { cn, formatDateOnly } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useHasPermission } from '@/hooks/usePermission';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useAttention, useMyDay } from '../hooks';
import { addDays, friendlyDate, inlineDate, TASK_PERMISSIONS, todayIso, type MyDayTask, type TaskSession } from '../types';
import { TaskDetailDrawer } from '../components/TaskDetailDrawer';
import { TaskFormDrawer } from '../components/TaskFormDrawer';
import { QuickAddTask } from '../components/QuickAddTask';
import { StandupSummaryModal } from '../components/StandupSummaryModal';
import { AttentionPanel } from '../components/AttentionPanel';
import { TaskRow } from '../components/TaskRow';
import { Section, StatStrip, type StatItem } from '../components/TaskUi';

const WEEKDAYS = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const weekdayOf = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return WEEKDAYS[new Date(y, m - 1, d).getDay()];
};
const greeting = () => {
  const h = new Date().getHours();
  return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
};
const currentSession = (): TaskSession => (new Date().getHours() < 12 ? 'Morning' : 'Afternoon');
const isClosed = (t: MyDayTask) => t.status === 'Done' || t.status === 'Cancelled';

const SESSIONS: { key: TaskSession; label: string; short: string; icon: React.ReactNode }[] = [
  { key: 'Morning', label: 'Buổi sáng', short: 'Sáng', icon: <Sunrise className="w-3.5 h-3.5 text-amber-500" /> },
  { key: 'Afternoon', label: 'Buổi chiều', short: 'Chiều', icon: <Sun className="w-3.5 h-3.5 text-orange-500" /> },
  { key: 'AllDay', label: 'Trong ngày', short: 'Trong ngày', icon: <Moon className="w-3.5 h-3.5 text-indigo-500" /> },
];

const GroupHeader: React.FC<{ icon: React.ReactNode; label: string; left: number; total: number; now?: boolean; danger?: boolean }> = ({ icon, label, left, total, now, danger }) => (
  <div
    className={cn(
      'flex items-center gap-2 px-3 h-8 text-[11px] font-semibold uppercase tracking-wide border-y first:border-t-0',
      danger
        ? 'bg-red-50/70 dark:bg-red-950/20 text-red-700 dark:text-red-300 border-red-100 dark:border-red-900/50'
        : 'bg-slate-50/80 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 border-slate-100 dark:border-slate-800'
    )}
  >
    {icon}
    <span>{label}</span>
    <span className="font-normal normal-case tracking-normal tabular-nums">{left === 0 ? `· xong ${total}/${total}` : `· còn ${left}/${total}`}</span>
    {now && <span className="ml-1 rounded-full bg-sky-600 text-white text-[9px] font-semibold px-1.5 py-px normal-case tracking-normal">Bây giờ</span>}
  </div>
);

/** Ngày chưa có việc nào: lời mời lên kế hoạch thay cho 3 nhóm buổi rỗng. */
const EmptyDay: React.FC<{ date: string; isToday: boolean; defaultSession: TaskSession; canCreate: boolean }> = ({ date, isToday, defaultSession, canCreate }) => {
  const [session, setSession] = useState<TaskSession>(defaultSession);
  return (
    <div className="px-5 py-8 sm:py-10 flex flex-col items-center text-center">
      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-100 to-indigo-100 dark:from-sky-900/40 dark:to-indigo-900/40 flex items-center justify-center mb-3">
        <CalendarCheck2 className="w-6 h-6 text-sky-600 dark:text-sky-300" />
      </div>
      <h3 className="text-[15px] font-semibold text-slate-800 dark:text-slate-100">
        {isToday ? 'Hôm nay chưa có việc nào' : `Chưa có việc cho ${inlineDate(date)}`}
      </h3>
      <p className="text-[13px] text-slate-500 mt-1 max-w-md">
        Ghi lại những việc cần làm để theo dõi tiến độ, nhận nhắc hạn và tự tổng hợp báo cáo cuối ngày.
      </p>

      {canCreate && (
        <div className="w-full max-w-xl mt-5 space-y-2">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5" role="group" aria-label="Chọn buổi">
            {SESSIONS.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setSession(s.key)}
                aria-pressed={session === s.key}
                className={cn(
                  'inline-flex items-center gap-1.5 h-[26px] px-3 rounded-md text-xs font-medium transition-colors',
                  session === s.key ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                {s.icon}
                {s.short}
              </button>
            ))}
          </div>
          <QuickAddTask
            key={session}
            defaultDate={date}
            defaultSession={session}
            placeholder="Gõ việc cần làm rồi nhấn Enter…"
            className="[&>div]:h-11 [&>div]:border-solid [&>div]:shadow-sm text-left"
          />
          <p className="text-[11px] text-slate-400">
            Mẹo: thêm <kbd className="px-1 rounded bg-slate-100 dark:bg-slate-800">!</kbd> cho ưu tiên cao,{' '}
            <kbd className="px-1 rounded bg-slate-100 dark:bg-slate-800">@mai</kbd> để chuyển sang ngày mai.
          </p>
        </div>
      )}

      <div className="flex flex-wrap justify-center gap-2 mt-5">
        <Link to="/tasks/recurrences" className="inline-flex items-center gap-1.5 h-[26px] px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:border-slate-400">
          <Repeat className="w-3.5 h-3.5 text-violet-500" /> Việc lặp lại hằng ngày / tuần
        </Link>
        <Link to="/tasks?view=mine" className="inline-flex items-center gap-1.5 h-[26px] px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:border-slate-400">
          <ListTodo className="w-3.5 h-3.5 text-sky-500" /> Tất cả việc của tôi
        </Link>
      </div>
    </div>
  );
};

/** "Hôm nay của tôi": kế hoạch ngày gọn theo buổi + nhắc việc cần chú ý + nhật ký hôm trước. */
export const MyDayPage: React.FC = () => {
  const [date, setDate] = useState(todayIso());
  const user = useAuthStore((s) => s.user);
  const canCreate = useHasPermission(TASK_PERMISSIONS.create);
  const isPhone = useMediaQuery('(max-width: 639px)');
  const { data, isLoading, isError, error, refetch } = useMyDay(date);
  const { data: attention } = useAttention();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [standupOpen, setStandupOpen] = useState(false);

  const todayTasks = useMemo(
    () => (data?.tasks ?? []).filter((t) => t.bucket === 'Today').sort((a, b) => Number(isClosed(a)) - Number(isClosed(b))),
    [data]
  );
  const carry = useMemo(() => (data?.tasks ?? []).filter((t) => t.bucket !== 'Today'), [data]);
  const s = data?.summary;
  const isToday = date === todayIso();
  const nowSession = isToday ? currentSession() : null;
  const dayPercent = s && s.todayCount > 0 ? Math.round((s.todayDoneCount / s.todayCount) * 100) : 0;
  const isEmptyDay = !isLoading && todayTasks.length === 0 && carry.length === 0;
  const count = (k: string) => attention?.counts.find((c) => c.kind === k)?.count ?? 0;
  const waiting = count('ReviewWaiting') + count('ApprovalWaiting');
  const teamIssues = count('TeamOverdue') + count('TeamBlocked');

  // Chỉ hiện chỉ số khi có việc cần hành động — số 0 chỉ gây nhiễu.
  const alerts: StatItem[] = s
    ? (
        [
          { key: 'overdue', label: 'quá hạn', value: s.overdueCount, tone: 'danger', icon: <AlertTriangle className="w-3.5 h-3.5" />, to: '/tasks?view=mine&status=Overdue' },
          { key: 'blocked', label: 'đang vướng', value: s.blockedCount, tone: 'warning', icon: <OctagonAlert className="w-3.5 h-3.5" />, to: '/tasks?view=mine&status=Blocked' },
          { key: 'waiting', label: 'chờ tôi duyệt', value: waiting, tone: 'violet', icon: <Inbox className="w-3.5 h-3.5" />, to: count('ReviewWaiting') ? '/tasks?view=review' : '/tasks?view=approve' },
          { key: 'team', label: 'vấn đề của nhóm', value: teamIssues, tone: 'warning', icon: <Users className="w-3.5 h-3.5" />, to: '/tasks?view=team&status=Open' },
        ] as StatItem[]
      ).filter((a) => Number(a.value) > 0)
    : [];

  const firstName = user?.fullName?.trim() || 'bạn';

  return (
    <PageContainer
      compact
      // Điện thoại: bỏ họ tên khỏi lời chào để còn chỗ cho cảnh báo cùng dòng.
      title={isToday ? (isPhone ? greeting() : `${greeting()}, ${firstName}`) : `Công việc ${inlineDate(date)}`}
      subtitle={`${weekdayOf(date)}, ${formatDateOnly(date)}`}
      breadcrumbs={[{ label: 'Công việc' }, { label: 'Hôm nay' }]}
      headerMeta={
        /* QUY TẮC 2 HÀNG: ngày + cảnh báo nằm cùng dòng tiêu đề thay vì chiếm 1 hàng riêng. */
        <div className="flex items-center gap-1.5 min-w-0">
          {/* Rule 25 §6: ngày khác hôm nay đã có ở tiêu đề + nút chọn ngày → chỉ hiện nhãn ngày khi đang xem hôm nay */}
          {isToday && (
            <span className="hidden sm:inline-flex items-center h-6 px-2 rounded-md bg-sky-50 dark:bg-sky-950/40 text-[11px] font-medium text-sky-700 dark:text-sky-300 whitespace-nowrap shrink-0">
              {weekdayOf(date)} · {formatDateOnly(date).slice(0, 5)}
            </span>
          )}
          {alerts.length > 0 && <StatStrip items={alerts} className="[&>*]:h-7 max-sm:[&>*>span:last-child]:hidden" />}
        </div>
      }
      actions={
        <div className="flex items-center gap-1.5 max-lg:w-full">
          <div className="flex items-center h-[30px] short:h-[26px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <button type="button" className="px-1.5 h-full text-slate-500 hover:text-slate-900 dark:hover:text-white" aria-label="Ngày trước" onClick={() => setDate(addDays(date, -1))}>
              <ChevronLeft className="w-4 h-4" />
            </button>
            {/* Bấm nhãn ngày → mở lịch chọn nhanh một ngày bất kỳ (có sẵn nút "Hôm nay" trong lịch). */}
            <DatePicker
              value={date}
              onChange={(v) => v && setDate(v.slice(0, 10))}
              align="center"
              containerClassName="!w-auto"
              className={cn(
                'inline-flex items-center gap-1 h-[23px] short:h-5 px-1.5 rounded-md text-[13px] font-medium whitespace-nowrap transition-colors',
                'hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400',
                isToday ? 'text-slate-800 dark:text-slate-100' : 'text-sky-700 dark:text-sky-300'
              )}
              triggerContent={
                <>
                  <CalendarDays className="w-3.5 h-3.5 text-sky-500" />
                  {isToday ? 'Hôm nay' : `${weekdayOf(date)}, ${formatDateOnly(date).slice(0, 5)}`}
                  <ChevronDown className="w-3 h-3 text-slate-400" />
                </>
              }
            />
            {!isToday && (
              <button
                type="button"
                className="hidden sm:inline-flex items-center h-6 px-1.5 mr-0.5 rounded-md text-[11px] font-medium text-slate-500 hover:text-sky-700 hover:bg-sky-50 dark:hover:bg-sky-950/40 dark:hover:text-sky-300 whitespace-nowrap"
                onClick={() => setDate(todayIso())}
                title="Về hôm nay"
              >
                Về hôm nay
              </button>
            )}
            <button type="button" className="px-1.5 h-full text-slate-500 hover:text-slate-900 dark:hover:text-white" aria-label="Ngày sau" onClick={() => setDate(addDays(date, 1))}>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <Button variant="outline" size="sm" icon={ClipboardCopy} onClick={() => setStandupOpen(true)} disabled={!data || isEmptyDay} title="Soạn báo cáo ngày để gửi Zalo / Teams">
            <span className="hidden sm:inline">Báo cáo ngày</span>
          </Button>
          <Can permission={TASK_PERMISSIONS.create}>
            <Button size="sm" icon={Plus} className="max-lg:ml-auto" onClick={() => { setEditId(null); setFormOpen(true); }}>
              <span className="hidden sm:inline">Thêm việc</span>
            </Button>
          </Can>
        </div>
      }
    >
      {isError ? (
        <div className="rounded-xl border border-red-200 dark:border-red-900 p-6 text-center space-y-2">
          <p className="text-sm text-red-600">{(error as any)?.message || 'Không tải được công việc trong ngày.'}</p>
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            Thử lại
          </Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_440px] gap-3 items-start">
            {/* Kế hoạch ngày */}
            <Section
              icon={<CalendarCheck2 className="w-4 h-4 text-sky-500" />}
              title={isToday ? 'Kế hoạch hôm nay' : `Kế hoạch ${inlineDate(date)}`}
              count={isEmptyDay ? undefined : todayTasks.length + carry.length}
              actions={
                s && s.todayCount > 0 ? (
                  <div className="flex items-center gap-2 text-[11px] text-slate-500" title="Tiến độ việc trong ngày">
                    <span className="tabular-nums">
                      <b className="text-slate-800 dark:text-slate-100">{s.todayDoneCount}</b>/{s.todayCount} xong
                    </span>
                    <span className="w-16 sm:w-24 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <span className={cn('block h-full rounded-full transition-all', dayPercent === 100 ? 'bg-emerald-500' : 'bg-sky-500')} style={{ width: `${dayPercent}%` }} />
                    </span>
                    {s.loggedHoursToday > 0 && <span className="hidden sm:inline tabular-nums">· {s.loggedHoursToday}h</span>}
                  </div>
                ) : undefined
              }
              bodyClassName="overflow-hidden rounded-b-xl"
            >
              {isLoading ? (
                <div className="p-3 space-y-2">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-9" />
                  ))}
                </div>
              ) : isEmptyDay ? (
                <EmptyDay date={date} isToday={isToday} defaultSession={nowSession ?? 'AllDay'} canCreate={canCreate} />
              ) : (
                <>
                  {carry.length > 0 && (
                    <>
                      <GroupHeader danger icon={<AlertTriangle className="w-3.5 h-3.5" />} label="Tồn từ trước / quá hạn" left={carry.length} total={carry.length} />
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {carry.map((t) => (
                          <TaskRow key={t.id} t={t} refDate={date} showPlanned onOpen={() => setDetailId(t.id)} />
                        ))}
                      </div>
                    </>
                  )}
                  {SESSIONS.map((sess) => {
                    const items = todayTasks.filter((t) => t.session === sess.key);
                    const left = items.filter((t) => !isClosed(t)).length;
                    if (items.length === 0) {
                      // Buổi trống: 1 dòng gọn để thêm việc, không cần thanh tiêu đề riêng.
                      return canCreate ? (
                        <div key={sess.key} className="flex items-center gap-2 px-3 py-1 border-t border-slate-100 dark:border-slate-800">
                          <span className="shrink-0 w-[18px] flex justify-center">{sess.icon}</span>
                          <QuickAddTask
                            compact
                            defaultDate={date}
                            defaultSession={sess.key}
                            placeholder={`${sess.label}${nowSession === sess.key ? ' (bây giờ)' : ''} — thêm việc…`}
                            className="flex-1 [&>div]:border-transparent [&>div]:bg-transparent hover:[&>div]:bg-slate-50 dark:hover:[&>div]:bg-slate-800/40 [&>div>svg:first-child]:hidden"
                          />
                        </div>
                      ) : null;
                    }
                    return (
                      <div key={sess.key}>
                        <GroupHeader icon={sess.icon} label={sess.label} left={left} total={items.length} now={nowSession === sess.key} />
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {items.map((t) => (
                            <TaskRow key={t.id} t={t} refDate={date} onOpen={() => setDetailId(t.id)} />
                          ))}
                        </div>
                        {canCreate && (
                          <div className="px-3 py-1">
                            <QuickAddTask compact defaultDate={date} defaultSession={sess.key} placeholder={`Thêm việc ${sess.label.toLowerCase()}…`} className="[&>div]:border-transparent [&>div]:bg-transparent hover:[&>div]:bg-slate-50 dark:hover:[&>div]:bg-slate-800/40" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </Section>

            {/* Cột phải: nhắc việc + hôm trước */}
            <div className="space-y-3 min-w-0 lg:sticky lg:top-3">
              <AttentionPanel onOpen={setDetailId} maxHeight="max-h-[360px] short:max-h-[260px]" />

              <Section
                icon={<History className="w-4 h-4 text-slate-400" />}
                title={`Hôm trước đã làm${s?.previousLogDate ? ` · ${friendlyDate(s.previousLogDate)}` : ''}`}
                count={data?.previousLogs.length || undefined}
                actions={
                  (data?.previousLogs.length ?? 0) > 0 ? (
                    <button type="button" onClick={() => setStandupOpen(true)} className="text-[11px] font-medium text-sky-600 hover:underline">
                      Soạn báo cáo
                    </button>
                  ) : undefined
                }
              >
                {(data?.previousLogs ?? []).length === 0 ? (
                  <div className="flex items-start gap-2 px-3.5 py-3 text-xs text-slate-500">
                    <CheckCircle2 className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                    <span>Chưa có nhật ký. Ghi "đã làm gì" trên từng việc để báo cáo ngày tự tổng hợp.</span>
                  </div>
                ) : (
                  <ol className="px-3.5 py-2.5 space-y-2.5 max-h-[280px] overflow-y-auto">
                    {data!.previousLogs.map((l) => (
                      <li key={l.id} className="relative pl-4 min-w-0">
                        <span className="absolute left-0 top-1.5 w-1.5 h-1.5 rounded-full bg-sky-400" aria-hidden />
                        <button type="button" className="text-[13px] font-medium text-left hover:underline truncate block max-w-full text-slate-800 dark:text-slate-100" onClick={() => setDetailId(l.taskId)}>
                          {l.taskTitle}
                        </button>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{l.content}</p>
                        <div className="flex flex-wrap gap-x-2 text-[11px] text-slate-400">
                          <span>
                            {l.hours}h · {l.progressPercent}%
                          </span>
                          {l.nextPlan && <span className="text-sky-600 dark:text-sky-300 truncate">→ {l.nextPlan}</span>}
                        </div>
                        {l.difficulty && <p className="text-[11px] text-red-600 dark:text-red-400 line-clamp-1">Vướng: {l.difficulty}</p>}
                      </li>
                    ))}
                  </ol>
                )}
              </Section>
            </div>
          </div>
        </>
      )}

      <TaskDetailDrawer
        taskId={detailId}
        onClose={() => setDetailId(null)}
        onEdit={(id) => {
          setEditId(id);
          setFormOpen(true);
        }}
      />
      <TaskFormDrawer isOpen={formOpen} taskId={editId} defaults={{ plannedDate: date, session: nowSession ?? 'AllDay' }} onClose={() => setFormOpen(false)} />
      <StandupSummaryModal isOpen={standupOpen} onClose={() => setStandupOpen(false)} data={data} />
    </PageContainer>
  );
};
