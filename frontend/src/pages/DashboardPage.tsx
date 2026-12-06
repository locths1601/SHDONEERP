import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  endOfMonth,
  endOfYear,
  format,
  formatDistanceToNow,
  startOfMonth,
  startOfYear,
  subDays,
  subMonths,
  subYears,
} from 'date-fns';
import { vi } from 'date-fns/locale';
import {
  AlarmClock,
  AlertOctagon,
  BellRing,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  FileWarning,
  FileX,
  GitPullRequestArrow,
  GraduationCap,
  Handshake,
  Hourglass,
  BadgeAlert,
  BarChart3,
  ChevronRight,
  Plane,
  Trophy,
  TrendingUp,
  RefreshCw,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import { useAuthStore } from '../stores/authStore';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { HR_METRIC_CODES, HrTrendDrawer, StudentTrendDrawer } from './dashboard/TrendDrillDownDrawers';
import { KpiDrillDrawers } from './dashboard/KpiDrillDrawers';
import { Skeleton } from '../components/common/Skeleton';
import { LineChart, PeriodToggle, type ChartPeriod } from '../components/common/LineChart';
import { cn, parseUtcDate } from '../lib/utils';
import { studentDirectoryService } from '../features/studentDirectory/services/studentDirectoryService';
import type { StudentDirectoryListItem } from '../features/studentDirectory/types/studentDirectory';
import { studentChecklistService } from '../features/studentChecklist/service';
import { studentWorkspaceService } from '../features/studentWorkspace/services/studentWorkspaceService';
import { daysUntil } from '../features/studentWorkspace/utils/dossierInsights';
import { employeeService } from '../services/employeeService';
import { workflowService } from '../services/workflowService';
import { StatusBadge } from '@/components/common/StatusBadge';
import { TodayTasksPanel } from '@/features/my-work/TodayTasksPanel';
import { ModuleShortcuts } from './dashboard/ModuleShortcuts';
import { greetingFor } from '@/lib/daypart';
import { EmptyNote, InlineError, ListSkeleton, Panel, PanelLink } from './dashboard/homeUi';
import { MyWorkPanel, PendingApprovalsPanel } from './dashboard/MyWorkPanels';
import { CrmPanel, WorkforcePanel } from './dashboard/OperationsPanels';
import { useHomeOverview } from '@/features/my-work/homeOverviewService';

/* ================================================================== */
/* Ngưỡng nghiệp vụ                                                    */
/* ================================================================== */

/** Cửa sổ "biến động gần đây". */
const RECENT_DAYS = 7;
/** Cửa sổ thống kê biến động nhân sự. */
const HR_WINDOW_DAYS = 30;
/** Hợp đồng lao động sắp hết hạn trong N ngày. */
const CONTRACT_EXPIRING_DAYS = 30;
/** Hồ sơ tuyển sinh chưa chốt quá N ngày kể từ khi tạo => tồn đọng. */
const APPLICATION_STUCK_DAYS = 30;
/** Thủ tục (workflow) chờ duyệt quá N ngày => nghẽn. */
const WORKFLOW_STUCK_DAYS = 3;

const OPEN_APPLICATION_STATUSES = ['Draft', 'Submitted', 'UnderReview'];
const APPLICATION_STATUS_LABEL: Record<string, string> = {
  Draft: 'Bản nháp',
  Submitted: 'Đã nộp',
  UnderReview: 'Đang thẩm định',
};

/* ================================================================== */
/* Helpers                                                             */
/* ================================================================== */

const numberVi = (n: number | null | undefined) => (n ?? 0).toLocaleString('vi-VN');

const relative = (d: Date | null) => (d ? formatDistanceToNow(d, { addSuffix: true, locale: vi }) : '—');

const ageInDays = (value?: string | null) => {
  const d = parseUtcDate(value);
  return d ? Math.floor((Date.now() - d.getTime()) / 86_400_000) : 0;
};

const initials = (name?: string | null) =>
  (name || '?')
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

/** Các kỳ thống kê: 12 tháng gần nhất hoặc 5 năm gần nhất (kỳ cuối = kỳ hiện tại). */
interface PeriodBucket {
  from: Date;
  to: Date;
  label: string;
  fullLabel: string;
}
const buildBuckets = (period: ChartPeriod, now: Date): PeriodBucket[] =>
  period === 'month'
    ? Array.from({ length: 12 }, (_, i) => {
        const from = startOfMonth(subMonths(now, 11 - i));
        // Nhãn kiểu "T11"; tháng 1 (hoặc điểm đầu) kèm năm để thấy ranh giới năm.
        const m = from.getMonth() + 1;
        const label = m === 1 || i === 0 ? `T${m}/${format(from, 'yy')}` : `T${m}`;
        return { from, to: endOfMonth(from), label, fullLabel: `Tháng ${format(from, 'MM/yyyy')}` };
      })
    : Array.from({ length: 5 }, (_, i) => {
        const from = startOfYear(subYears(now, 4 - i));
        return { from, to: endOfYear(from), label: format(from, 'yyyy'), fullLabel: `Năm ${format(from, 'yyyy')}` };
      });

/** Đếm nhanh theo bộ lọc danh sách học viên (chỉ lấy totalItems). */
const countStudents = (dataQualityFilter: string) =>
  studentDirectoryService
    .getPaged({ pageNumber: 1, pageSize: 1, dataQualityFilter })
    .then((r) => r.totalItems ?? 0);

/* ================================================================== */
/* Khối giao diện dùng chung                                           */
/* ================================================================== */

/* ---------- Việc cần xử lý ---------- */

type Severity = 'critical' | 'warning' | 'info';

interface AlertDef {
  key: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
  severity: Severity;
  count: number | undefined;
  loading: boolean;
  error: boolean;
  to?: string;
  /** Hiển thị "N+" khi số liệu bị cắt bởi giới hạn trang. */
  capped?: boolean;
}

const SEVERITY_STYLE: Record<Severity, { icon: string; count: string; label: string }> = {
  critical: {
    icon: 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-300',
    count: 'bg-rose-600 text-white',
    label: 'Khẩn',
  },
  warning: {
    icon: 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-300',
    count: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200',
    label: 'Cần làm',
  },
  info: {
    icon: 'bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-300',
    count: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200',
    label: 'Theo dõi',
  },
};

/** Một dòng việc cần xử lý: biểu tượng tô theo mức độ · tên + gợi ý · số lượng. */
const AlertRow: React.FC<{ alert: AlertDef }> = ({ alert }) => {
  const s = SEVERITY_STYLE[alert.severity];
  const body = (
    <>
      <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', s.icon)}>{alert.icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-foreground" title={`${alert.label} — ${alert.hint}`}>
          {alert.label}
          <span className="sr-only"> — {alert.hint}</span>
        </span>
      </span>
      {alert.loading ? (
        <Skeleton className="h-5 w-8 rounded-full" />
      ) : alert.error ? (
        <span className="text-[11px] text-rose-600 dark:text-rose-400">Lỗi tải</span>
      ) : (
        <span className={cn('min-w-[28px] rounded-full px-2 py-0.5 text-center text-xs font-bold tabular-nums', s.count)}>
          {numberVi(alert.count)}
          {alert.capped ? '+' : ''}
        </span>
      )}
      {alert.to && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60 group-hover:text-foreground" />}
    </>
  );
  const cls = 'glass-row group relative -mb-px flex items-center gap-3 border-b px-2 py-2';
  return alert.to ? (
    <Link to={alert.to} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
};

/* ---------- Ô chỉ số (KPI) ---------- */

type Tone = 'blue' | 'emerald' | 'violet' | 'amber' | 'rose';
const TONE: Record<Tone, string> = {
  // Sắc của thế giới SHD Kính Mờ: đỏ logo, đỏ cam, chàm, than.
  blue: 'bg-primary-soft text-primary',
  emerald: 'bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300',
  violet: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  amber: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  rose: 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-300',
};

/** Một ô chỉ số trong dải số liệu của tấm kính chào (không viền riêng; vạch chia do lưới cha vẽ). */
const KpiCard: React.FC<{
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  /** Diễn giải tĩnh của chỉ số: chỉ hiện ở tooltip nhãn (Rule 25 mục 6), không thành dòng chữ. */
  description?: string;
  icon: React.ReactNode;
  tone: Tone;
  loading?: boolean;
  /** Bấm thẻ để mở drawer chi tiết dữ liệu tạo nên chỉ số. */
  onClick?: () => void;
  /** Thanh tỉ lệ 0–100 dưới số liệu. */
  ratio?: number;
}> = ({ label, value, hint, description, icon, tone, loading, onClick, ratio }) => {
  const body = (
    <>
      {/* Hàng 1: biểu tượng + nhãn (+ mũi tên xem chi tiết) */}
      <div className="flex min-h-6 items-center gap-2">
        <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-md [&>svg]:h-3.5 [&>svg]:w-3.5', TONE[tone])}>
          {icon}
        </span>
        <p className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground max-sm:line-clamp-2 max-sm:whitespace-normal" title={description ? `${label} — ${description}` : label}>
          {label}
          {description && <span className="sr-only"> — {description}</span>}
        </p>
        {onClick && (
          <ChevronRight
            className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-colors group-hover:text-primary"
            aria-hidden="true"
          />
        )}
      </div>
      {/* Hàng 2: số liệu (+ thanh tỉ lệ bên cạnh) */}
      <div className="mt-0.5 flex h-7 items-center gap-3 short:h-6">
        {loading ? (
          <Skeleton className="h-6 w-20" />
        ) : (
          <p className="text-xl font-semibold leading-7 tracking-tight tabular-nums text-foreground short:text-lg short:leading-6">{value}</p>
        )}
        {ratio !== undefined && !loading && (
          <div className="h-1 min-w-0 max-w-28 flex-1 overflow-hidden rounded-full bg-foreground/10" title={`${Math.round(ratio)}%`}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, ratio))}%` }} />
          </div>
        )}
      </div>
      {/* Hàng 3: diễn giải, một dòng */}
      {hint && (
        <p
          className="mt-0.5 truncate text-[11px] leading-4 text-muted-foreground max-sm:line-clamp-2 max-sm:whitespace-normal"
          title={typeof hint === 'string' ? hint : undefined}
        >
          {hint}
        </p>
      )}
    </>
  );
  const cls = 'glass-cell group relative block w-full min-w-0 px-3.5 py-2 text-left sm:px-5 short:py-1.5';
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}${description ? ` (${description})` : ''} — xem chi tiết`}
      className={cn(
        cls,
        'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
      )}
    >
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
};

/* ---------- Thao tác nhanh ---------- */

const QuickAction: React.FC<{ to: string; icon: React.ReactNode; label: string; primary?: boolean }> = ({
  to,
  icon,
  label,
  primary,
}) => (
  <Link
    to={to}
    className={cn(
      'inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[11px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
      primary
        ? 'bg-btn-primary text-btn-primary-foreground shadow-[0_6px_16px_-8px_rgb(232_98_69/0.8)] hover:bg-btn-primary-hover'
        : 'glass-tile text-foreground'
    )}
  >
    {icon}
    {label}
  </Link>
);

/* ---------- Biểu đồ thanh ngang (phễu mốc hồ sơ) ---------- */

const BarList: React.FC<{
  items: Array<{ key: string; label: string; value: number; to?: string }>;
  total: number;
}> = ({ items, total }) => {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-1">
      {items.map((it) => {
        const pct = total > 0 ? Math.round((it.value / total) * 100) : 0;
        const inner = (
          <>
            <span className="relative min-w-0 flex-1">
              <span
                className="absolute inset-y-0 left-0 rounded bg-primary/10 transition-all dark:bg-primary/20"
                style={{ width: `${Math.max(it.value > 0 ? 2 : 0, (it.value / max) * 100)}%` }}
                aria-hidden="true"
              />
              <span className="relative block truncate px-2 py-1 text-xs text-foreground/90" title={`${it.label} · ${pct}%`}>
                {it.label}
              </span>
            </span>
            <span
              className={cn('w-10 shrink-0 text-right text-xs font-semibold tabular-nums', it.value === 0 ? 'text-muted-foreground/60' : 'text-foreground')}
              title={`${pct}%`}
            >
              {numberVi(it.value)}
            </span>
          </>
        );
        return (
          <li key={it.key}>
            {it.to ? (
              <Link to={it.to} className="flex items-center gap-2 rounded-md hover:bg-foreground/[0.04]">
                {inner}
              </Link>
            ) : (
              <div className="flex items-center gap-2">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

/** Thanh xếp chồng chất lượng dữ liệu: Đầy đủ · Cần bổ sung · Thiếu nhiều. */
const QualityBar: React.FC<{ complete: number; attention: number; incomplete: number }> = ({
  complete,
  attention,
  incomplete,
}) => {
  const total = complete + attention + incomplete;
  const seg = [
    { key: 'c', label: 'Đầy đủ', value: complete, cls: 'bg-emerald-500', to: '/students?dataQualityFilter=Complete' },
    { key: 'a', label: 'Cần bổ sung', value: attention, cls: 'bg-amber-400', to: '/students?dataQualityFilter=NeedsAttention' },
    { key: 'i', label: 'Thiếu nhiều', value: incomplete, cls: 'bg-rose-500', to: '/students?dataQualityFilter=CriticalIncomplete' },
  ];
  return (
    <div>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-foreground/10">
        {total > 0 &&
          seg.map((s) => (
            <div key={s.key} className={s.cls} style={{ width: `${(s.value / total) * 100}%` }} title={`${s.label}: ${numberVi(s.value)}`} />
          ))}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {seg.map((s) => (
          <div key={s.key} className="min-w-0">
            <p className="flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
              <span className={cn('h-2 w-2 shrink-0 rounded-sm', s.cls)} />
              {s.label}
            </p>
            <p
              className="text-sm font-semibold tabular-nums text-foreground"
              title={total > 0 ? `${s.label}: ${Math.round((s.value / total) * 100)}%` : undefined}
            >
              {numberVi(s.value)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ================================================================== */
/* Trang                                                               */
/* ================================================================== */

const KPI_COLS = ['', 'lg:grid-cols-1', 'lg:grid-cols-2', 'lg:grid-cols-3', 'lg:grid-cols-4', 'lg:grid-cols-5', 'lg:grid-cols-6'];


export const DashboardPage: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const isAdmin = !!user?.isAdmin;
  const can = (code: string) => isAdmin || hasPermission(code);

  const canStudents = can('student.directory.view');
  const canStudentCreate = can('student.directory.manage');
  const canDossierDetail = can('party.profile.view');
  const canApplications = can('admission.application.view');
  const canHrEvents = can('hrm.employment.view');
  const canContracts = can('hrm.contract.view');
  // API thủ tục chưa áp phạm vi dữ liệu theo người dùng => chỉ hiển thị cho quản trị.
  const canWorkflows = isAdmin;

  const now = useMemo(() => new Date(), []);
  const isPhone = !useMediaQuery('(min-width: 640px)');
  const recentFrom = format(subDays(now, RECENT_DAYS), 'yyyy-MM-dd');
  const displayName = user?.fullName?.trim() || user?.username || 'bạn';

  /* ---------------- Học viên ---------------- */
  const statsQ = useQuery({
    queryKey: ['home', 'student-stats'],
    queryFn: () => studentDirectoryService.getStats({}),
    enabled: canStudents,
  });
  const funnelQ = useQuery({
    queryKey: ['home', 'dossier-funnel'],
    queryFn: () => studentChecklistService.getFunnel({}),
    enabled: canStudents,
  });
  const [studentPeriod, setStudentPeriod] = useState<ChartPeriod>('month');
  const [hrPeriod, setHrPeriod] = useState<ChartPeriod>('month');
  const [showAllMilestones, setShowAllMilestones] = useState(false);
  /** Kỳ đang mở chi tiết (bấm điểm trên biểu đồ). */
  const [studentDrill, setStudentDrill] = useState<number | null>(null);
  const [hrDrill, setHrDrill] = useState<number | null>(null);
  /** Thẻ KPI đang mở chi tiết. */
  const [kpiDrill, setKpiDrill] = useState<'students' | 'new' | 'outcome' | 'hr' | null>(null);
  const studentBuckets = useMemo(() => buildBuckets(studentPeriod, now), [studentPeriod, now]);
  const hrBuckets = useMemo(() => buildBuckets(hrPeriod, now), [hrPeriod, now]);

  // Học viên mới theo kỳ (đếm theo ngày tạo) + tổng cuối kỳ = tổng hiện tại − số tạo sau kỳ đó.
  const studentTrendQ = useQuery({
    queryKey: ['home', 'student-trend', studentPeriod, format(now, 'yyyy-MM-dd')],
    queryFn: async () => {
      const [total, ...created] = await Promise.all([
        studentDirectoryService.getPaged({ pageNumber: 1, pageSize: 1 }).then((r) => r.totalItems ?? 0),
        ...studentBuckets.map((b) =>
          studentDirectoryService
            .getPaged({
              pageNumber: 1,
              pageSize: 1,
              createdFrom: format(b.from, 'yyyy-MM-dd'),
              createdTo: format(b.to, 'yyyy-MM-dd'),
            })
            .then((r) => r.totalItems ?? 0)
        ),
      ]);
      const cumulative = created.map((_, i) => total - created.slice(i + 1).reduce((a, v) => a + v, 0));
      return { created, cumulative };
    },
    enabled: canStudents,
    staleTime: 5 * 60_000,
  });

  const recentStudentsQ = useQuery({
    queryKey: ['home', 'student-recent', recentFrom],
    queryFn: () =>
      studentDirectoryService.getPaged({
        pageNumber: 1,
        pageSize: 6,
        updatedFrom: recentFrom,
        sortBy: 'UpdatedAtUtc',
        sortOrder: 'DESC',
      }),
    enabled: canStudents,
  });
  const overdueDossiersQ = useQuery({
    queryKey: ['home', 'dossier-overdue'],
    queryFn: () =>
      studentDirectoryService.getPaged({
        pageNumber: 1,
        pageSize: 5,
        dataQualityFilter: 'DossierOverdue',
        sortBy: 'DossierNextDueDate',
        sortOrder: 'ASC',
      }),
    enabled: canStudents,
  });
  const dueSoonQ = useQuery({
    queryKey: ['home', 'dossier-due-soon'],
    queryFn: () => countStudents('DossierDueSoon'),
    enabled: canStudents,
  });
  const supplementQ = useQuery({
    queryKey: ['home', 'dossier-supplement'],
    queryFn: () => countStudents('DossierNeedsSupplement'),
    enabled: canStudents,
  });
  const expiringDocsQ = useQuery({
    queryKey: ['home', 'dossier-expiring'],
    queryFn: () => countStudents('DossierExpiringSoon'),
    enabled: canStudents,
  });
  const expiredDocsQ = useQuery({
    queryKey: ['home', 'dossier-docs-expired'],
    queryFn: () => countStudents('DossierDocsExpired'),
    enabled: canStudents,
  });

  /* ---------------- Tuyển sinh ---------------- */
  const applicationsQ = useQuery({
    queryKey: ['home', 'applications-oldest'],
    queryFn: () =>
      studentWorkspaceService.getApplicationsPaged({
        pageNumber: 1,
        pageSize: 100,
        sortBy: 'CreatedAtUtc',
        sortOrder: 'ASC',
      }),
    enabled: canApplications,
  });

  /* ---------------- Nhân sự ---------------- */
  const hrEventsQ = useQuery({
    queryKey: ['home', 'hr-events'],
    queryFn: () => employeeService.getLifecycleEvents(),
    enabled: canHrEvents,
  });
  const contractsQ = useQuery({
    queryKey: ['home', 'hr-contracts'],
    queryFn: () => employeeService.getContracts(),
    enabled: canContracts,
  });

  /* ---------------- Nhân sự & CRM (SP gộp theo phạm vi) ---------------- */
  const overviewQ = useHomeOverview();
  const headcount = overviewQ.data?.hr ?? null;
  const crm = overviewQ.data?.crm ?? null;

  /* ---------------- Thủ tục nội bộ ---------------- */
  const workflowsQ = useQuery({
    queryKey: ['home', 'workflows-pending'],
    queryFn: () => workflowService.getInstances({ page: 1, pageSize: 100, status: 'Pending' }),
    enabled: canWorkflows,
  });

  /* ---------------- Tính toán ---------------- */
  const stuckApplications = useMemo(
    () =>
      (applicationsQ.data?.items ?? [])
        .filter((a) => OPEN_APPLICATION_STATUSES.includes(a.status) && ageInDays(a.createdAtUtc) >= APPLICATION_STUCK_DAYS)
        .map((a) => ({ ...a, age: ageInDays(a.createdAtUtc) })),
    [applicationsQ.data]
  );

  const stuckWorkflows = useMemo(
    () =>
      (workflowsQ.data?.items ?? [])
        .map((w) => ({ ...w, age: ageInDays(w.startedAtUtc) }))
        .filter((w) => w.age >= WORKFLOW_STUCK_DAYS)
        .sort((a, b) => b.age - a.age),
    [workflowsQ.data]
  );

  const contractAlerts = useMemo(() => {
    const active = (contractsQ.data ?? []).filter((c) => !['Terminated', 'Expired'].includes(c.status) && c.effectiveTo);
    const withDays = active.map((c) => ({ ...c, daysLeft: daysUntil(c.effectiveTo ?? undefined) ?? 9999 }));
    return {
      expiring: withDays.filter((c) => c.daysLeft >= 0 && c.daysLeft <= CONTRACT_EXPIRING_DAYS),
      overdue: withDays.filter((c) => c.daysLeft < 0),
    };
  }, [contractsQ.data]);

  const hr = useMemo(() => {
    const all = [...(hrEventsQ.data ?? [])].sort(
      (a, b) => (parseUtcDate(b.createdAtUtc)?.getTime() ?? 0) - (parseUtcDate(a.createdAtUtc)?.getTime() ?? 0)
    );
    const windowStart = subDays(now, HR_WINDOW_DAYS).getTime();
    const inWindow = all.filter((e) => new Date(e.effectiveDate).getTime() >= windowStart);
    const countOf = (...codes: string[]) => inWindow.filter((e) => codes.includes(e.eventCode)).length;
    return {
      total: inWindow.length,
      hired: countOf(...HR_METRIC_CODES.hired),
      terminated: countOf(...HR_METRIC_CODES.terminated),
      transferred: countOf(...HR_METRIC_CODES.transferred),
    };
  }, [hrEventsQ.data, now]);

  const hrTrend = useMemo(() => {
    const events = hrEventsQ.data ?? [];
    const countIn = (b: PeriodBucket, codes: string[]) =>
      events.filter((e) => {
        if (!codes.includes(e.eventCode)) return false;
        const t = new Date(e.effectiveDate).getTime();
        return t >= b.from.getTime() && t <= b.to.getTime();
      }).length;
    return {
      hired: hrBuckets.map((b) => countIn(b, HR_METRIC_CODES.hired)),
      terminated: hrBuckets.map((b) => countIn(b, HR_METRIC_CODES.terminated)),
      transferred: hrBuckets.map((b) => countIn(b, HR_METRIC_CODES.transferred)),
    };
  }, [hrEventsQ.data, hrBuckets]);

  const stats = statsQ.data;
  const dq = stats?.dataQuality;
  const funnel = funnelQ.data;

  /* ---------------- Danh sách cảnh báo ---------------- */
  const alerts: AlertDef[] = [];
  const ic = 'w-4 h-4';
  if (canStudents) {
    alerts.push(
      {
        key: 'overdue',
        label: 'Hồ sơ học viên quá hạn',
        hint: 'Có mục giấy tờ đã quá hạn nộp',
        icon: <AlertOctagon className={ic} />,
        severity: 'critical',
        count: overdueDossiersQ.data?.totalItems,
        loading: overdueDossiersQ.isLoading,
        error: overdueDossiersQ.isError,
        to: '/students?dataQualityFilter=DossierOverdue&sortBy=DossierNextDueDate&sortOrder=ASC',
      },
      {
        key: 'due-soon',
        label: 'Đến hạn nộp trong 7 ngày',
        hint: 'Cần nhắc học viên chuẩn bị',
        icon: <CalendarClock className={ic} />,
        severity: 'warning',
        count: dueSoonQ.data,
        loading: dueSoonQ.isLoading,
        error: dueSoonQ.isError,
        to: '/students?dataQualityFilter=DossierDueSoon&sortBy=DossierNextDueDate&sortOrder=ASC',
      },
      {
        key: 'supplement',
        label: 'Hồ sơ cần bổ sung',
        hint: 'Giấy tờ bị trả lại / thiếu',
        icon: <FileWarning className={ic} />,
        severity: 'warning',
        count: supplementQ.data,
        loading: supplementQ.isLoading,
        error: supplementQ.isError,
        to: '/students?dataQualityFilter=DossierNeedsSupplement',
      },
      {
        key: 'expiring-docs',
        label: 'Giấy tờ sắp hết hạn',
        hint: 'Hộ chiếu < 6 tháng, giấy tờ sắp hết hiệu lực',
        icon: <BadgeAlert className={ic} />,
        severity: 'warning',
        count: expiringDocsQ.data,
        loading: expiringDocsQ.isLoading,
        error: expiringDocsQ.isError,
        to: '/students?dataQualityFilter=DossierExpiringSoon',
      },
      {
        key: 'expired-docs',
        label: 'Giấy tờ đã hết hiệu lực',
        hint: 'Đã duyệt nhưng hết hạn dùng — cần xin cấp lại trước khi nộp visa',
        icon: <FileX className={ic} />,
        severity: 'critical',
        count: expiredDocsQ.data,
        loading: expiredDocsQ.isLoading,
        error: expiredDocsQ.isError,
        to: '/students?dataQualityFilter=DossierDocsExpired',
      },
      {
        key: 'unassigned',
        label: 'Chưa phân công tư vấn',
        hint: 'Học viên chưa có người phụ trách',
        icon: <UserX className={ic} />,
        severity: 'info',
        count: dq?.unassignedSalesCount,
        loading: statsQ.isLoading,
        error: statsQ.isError,
        to: '/students?dataQualityFilter=UnassignedSales',
      },
      {
        key: 'duplicate',
        label: 'Nghi trùng lặp dữ liệu',
        hint: 'Cần rà soát, gộp hồ sơ',
        icon: <Users className={ic} />,
        severity: 'info',
        count: dq?.suspectedDuplicateCount,
        loading: statsQ.isLoading,
        error: statsQ.isError,
        to: '/students?dataQualityFilter=SuspectedDuplicate',
      }
    );
  }
  if (canContracts) {
    alerts.push(
      {
        key: 'contract-overdue',
        label: 'HĐLĐ đã hết hạn chưa xử lý',
        hint: 'Cần gia hạn hoặc chấm dứt',
        icon: <AlertOctagon className={ic} />,
        severity: 'critical',
        count: contractAlerts.overdue.length,
        loading: contractsQ.isLoading,
        error: contractsQ.isError,
        to: '/hrm/contracts',
      },
      {
        key: 'contract-expiring',
        label: `HĐLĐ hết hạn trong ${CONTRACT_EXPIRING_DAYS} ngày`,
        hint: 'Chuẩn bị tái ký / phụ lục',
        icon: <Briefcase className={ic} />,
        severity: 'warning',
        count: contractAlerts.expiring.length,
        loading: contractsQ.isLoading,
        error: contractsQ.isError,
        to: '/hrm/contracts',
      }
    );
  }
  if (canApplications) {
    alerts.push({
      key: 'applications',
      label: 'Hồ sơ tuyển sinh tồn đọng',
      hint: `Chưa chốt sau ${APPLICATION_STUCK_DAYS} ngày`,
      icon: <Hourglass className={ic} />,
      severity: 'warning',
      count: stuckApplications.length,
      capped: (applicationsQ.data?.totalItems ?? 0) > 100 && stuckApplications.length === 100,
      loading: applicationsQ.isLoading,
      error: applicationsQ.isError,
    });
  }
  if (canWorkflows) {
    alerts.push({
      key: 'workflows',
      label: 'Thủ tục chờ duyệt quá hạn',
      hint: `Chờ xử lý trên ${WORKFLOW_STUCK_DAYS} ngày`,
      icon: <GitPullRequestArrow className={ic} />,
      severity: 'warning',
      count: stuckWorkflows.length,
      capped: (workflowsQ.data?.totalItems ?? 0) > 100,
      loading: workflowsQ.isLoading,
      error: workflowsQ.isError,
    });
  }

  // Việc đang phát sinh (hoặc đang tải / lỗi) lên trên theo mức độ; mục "đang ổn" gom thành một dòng.
  const sevRank: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
  const isOk = (a: AlertDef) => !a.loading && !a.error && (a.count ?? 0) === 0;
  const activeAlerts = alerts.filter((a) => !isOk(a)).sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);
  const okAlerts = alerts.filter(isOk);
  const openAlertCount = alerts.filter((a) => !a.loading && (a.count ?? 0) > 0).length;
  const criticalTotal = alerts
    .filter((a) => a.severity === 'critical' && !a.loading)
    .reduce((sum, a) => sum + (a.count ?? 0), 0);

  const refreshAll = () => queryClient.invalidateQueries({ queryKey: ['home'] });
  const isFetching = [overviewQ, statsQ, funnelQ, studentTrendQ, recentStudentsQ, overdueDossiersQ, hrEventsQ, contractsQ, applicationsQ, workflowsQ].some(
    (q) => q.isFetching
  );

  const nothingVisible = !canStudents && !canHrEvents && !canContracts && !canApplications && !canWorkflows && !headcount && !crm;

  const milestoneItems = (funnel?.milestones ?? [])
    .slice()
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((m) => ({
      key: m.itemId ?? m.code,
      label: m.itemId ? `${m.displayOrder}. ${m.name}` : m.name,
      value: m.studentCount,
      to: m.itemId ? `/students?dossierMilestoneItemId=${m.itemId}` : undefined,
    }));
  const milestoneTotal = milestoneItems.reduce((s, m) => s + m.value, 0);
  const topSales = (stats?.topSalesmen ?? []).slice(0, 5);
  const activeRatio = stats && stats.totalStudents > 0 ? (stats.activeCount / stats.totalStudents) * 100 : undefined;

  const kpiCount = (headcount ? 1 : 0) + (canStudents ? 3 : 0) + (crm ? 1 : 0) + (canHrEvents ? 1 : 0);

  return (
    <div className="w-full space-y-4 short:space-y-2.5">
      {/* ---------- Tấm kính chào: lời chào, việc cần chú ý, thao tác nhanh và dải chỉ số ---------- */}
      <section aria-labelledby="home-greeting" className="glass-panel glass-panel-focal glass-frost-in overflow-hidden rounded-2xl">
        <div className="flex flex-col gap-2.5 px-4 pb-2.5 pt-3 sm:px-5 short:pb-2 short:pt-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h1
              id="home-greeting"
              className="text-balance text-lg font-bold tracking-tight text-foreground sm:truncate sm:text-xl short:text-base"
            >
              {greetingFor(now)}, {displayName}
            </h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-block first-letter:uppercase">{format(now, "EEEE, dd/MM/yyyy", { locale: vi })}</span>
              <span aria-hidden="true" className="text-muted-foreground/50">·</span>
              {nothingVisible ? (
                'Tài khoản chưa được cấp quyền xem số liệu nghiệp vụ.'
              ) : openAlertCount > 0 ? (
                <>
                  <span>
                    Có <b className="text-foreground">{openAlertCount}</b> nhóm việc cần chú ý hôm nay
                  </span>
                  {criticalTotal > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-px text-[11px] font-semibold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                      <AlertOctagon className="h-3 w-3" /> {numberVi(criticalTotal)} việc khẩn
                    </span>
                  )}
                </>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Chưa ghi nhận cảnh báo nào cần xử lý.
                </span>
              )}
            </p>
          </div>
          {!nothingVisible && (
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
              {canStudents && canStudentCreate && (
                <QuickAction to="/students?view=quick-entry" icon={<UserPlus className="h-3.5 w-3.5" />} label="Nhập nhanh học viên" primary />
              )}
              {canStudents && <QuickAction to="/students" icon={<GraduationCap className="h-3.5 w-3.5" />} label="Hồ sơ học viên" />}
              {canHrEvents && <QuickAction to="/hrm/employees" icon={<Briefcase className="h-3.5 w-3.5" />} label="Nhân sự" />}
              <button
                type="button"
                onClick={refreshAll}
                disabled={isFetching}
                title="Làm mới số liệu"
                aria-label="Làm mới số liệu"
                className="glass-tile inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
              </button>
            </div>
          )}
        </div>

        {kpiCount > 0 && (
          <div
            className={cn(
              'grid grid-cols-2 border-t border-[color:var(--glass-divider,hsl(var(--border)))]',
              '[&>*]:border-[color:var(--glass-divider,hsl(var(--border)))] [&>*:nth-child(even)]:border-l [&>*:nth-child(n+3)]:border-t',
              'lg:[&>*:nth-child(n)]:border-l lg:[&>*:nth-child(n)]:border-t-0 lg:[&>*:first-child]:border-l-0',
              KPI_COLS[kpiCount]
            )}
          >
            {headcount && (
              <KpiCard
                label="Tổng nhân sự"
                value={numberVi(headcount.summary.total)}
                hint={`${numberVi(headcount.summary.maleCount)} nam · ${numberVi(headcount.summary.femaleCount)} nữ${headcount.summary.unknownGenderCount > 0 ? ` · ${numberVi(headcount.summary.unknownGenderCount)} chưa khai` : ''}`}
                description="Nhân sự đang làm việc, không gồm đã nghỉ"
                icon={<Briefcase className="h-4 w-4" />}
                tone="blue"
                loading={overviewQ.isLoading}
              />
            )}
            {canStudents && (
              <>
                <KpiCard
                  label="Tổng học viên"
                  value={numberVi(stats?.totalStudents)}
                  hint={
                    stats
                      ? `${numberVi(stats.activeCount)} đang hoạt động${stats.inactiveCount > 0 ? ` · ${numberVi(stats.inactiveCount)} ngừng` : ''}`
                      : undefined
                  }
                  ratio={activeRatio}
                  icon={<GraduationCap className="h-4 w-4" />}
                  tone="blue"
                  loading={statsQ.isLoading}
                  onClick={() => setKpiDrill('students')}
                />
                <KpiCard
                  label="Học viên mới 30 ngày"
                  value={numberVi(stats?.newLast30DaysCount)}
                  hint={
                    recentStudentsQ.data && recentStudentsQ.data.totalItems > 0
                      ? `${numberVi(recentStudentsQ.data.totalItems)} hồ sơ cập nhật trong ${RECENT_DAYS} ngày`
                      : undefined
                  }
                  icon={<UserPlus className="h-4 w-4" />}
                  tone="emerald"
                  loading={statsQ.isLoading}
                  onClick={() => setKpiDrill('new')}
                />
                <KpiCard
                  label="Có visa · Đã bay"
                  value={
                    <span>
                      {numberVi(funnel?.summary.visaGrantedCount)}
                      <span className="mx-1.5 text-muted-foreground/50">·</span>
                      {numberVi(funnel?.summary.departedCount)}
                    </span>
                  }
                  description="Kết quả đầu ra hồ sơ du học"
                  icon={<Plane className="h-4 w-4" />}
                  tone="violet"
                  loading={funnelQ.isLoading}
                  onClick={() => setKpiDrill('outcome')}
                />
              </>
            )}
            {crm && (
              <KpiCard
                label="Lead đang mở"
                value={numberVi(crm.summary.openLeadCount)}
                hint={crm.summary.myOpenLeadCount > 0 ? `${numberVi(crm.summary.myOpenLeadCount)} lead giao cho tôi` : undefined}
                description="Lead chưa chuyển đổi / chưa đóng"
                icon={<Handshake className="h-4 w-4" />}
                tone="rose"
                loading={overviewQ.isLoading}
              />
            )}
            {canHrEvents && (
              <KpiCard
                label={`Biến động nhân sự ${HR_WINDOW_DAYS} ngày`}
                value={numberVi(hr.total)}
                hint={
                  hr.hired > 0 || hr.terminated > 0 || hr.transferred > 0 ? (
                    <span>
                      {[
                        hr.hired > 0 && (
                          <span key="h" className="text-emerald-600 dark:text-emerald-400">+{numberVi(hr.hired)} tuyển</span>
                        ),
                        hr.terminated > 0 && (
                          <span key="t" className="text-rose-600 dark:text-rose-400">−{numberVi(hr.terminated)} nghỉ</span>
                        ),
                        hr.transferred > 0 && <span key="x">{numberVi(hr.transferred)} điều chuyển</span>,
                      ]
                        .filter(Boolean)
                        .map((part, i) => (
                          <React.Fragment key={i}>
                            {i > 0 && ' · '}
                            {part}
                          </React.Fragment>
                        ))}
                    </span>
                  ) : undefined
                }
                icon={<Users className="h-4 w-4" />}
                tone="amber"
                loading={hrEventsQ.isLoading}
                onClick={() => setKpiDrill('hr')}
              />
            )}
          </div>
        )}
      </section>

      {/* ---------- Lối tắt phân hệ (theo quyền) ---------- */}
      <ModuleShortcuts />

      {/* ---------- Công việc của tôi: ai đang chờ tôi duyệt · việc hôm nay · lối tắt cá nhân ---------- */}
      <div className="grid grid-cols-1 items-start gap-4 short:gap-2.5 xl:grid-cols-3">
        <div className="grid min-w-0 content-start gap-4 short:gap-2.5 xl:col-span-2">
          <PendingApprovalsPanel />
          <TodayTasksPanel excludeCodes={['OFFBOARDING_APPROVAL', 'HR_ACTION_APPROVAL']} hideWhenEmpty />
        </div>
        <MyWorkPanel />
      </div>

      {/* ---------- Tình hình hoạt động ---------- */}
      {(headcount || crm || overviewQ.isLoading) && (
        <h2 className="px-1 pt-1 text-sm font-semibold text-foreground short:pt-0">Tình hình hoạt động</h2>
      )}
      {(headcount || crm) && (
        <div className={cn('grid grid-cols-1 gap-4 short:gap-2.5', headcount && crm && '2xl:grid-cols-2')}>
          {headcount && (
            <WorkforcePanel data={headcount} loading={false} error={false} onRetry={() => overviewQ.refetch()} />
          )}
          {crm && (
            <CrmPanel data={crm} loading={false} error={false} onRetry={() => overviewQ.refetch()} chartHeight={isPhone ? 180 : 210} />
          )}
        </div>
      )}
      {overviewQ.isError && (
        <InlineError message="Không tải được số liệu nhân sự và CRM." onRetry={() => overviewQ.refetch()} />
      )}
      {overviewQ.isLoading && (
        <WorkforcePanel loading error={false} onRetry={() => overviewQ.refetch()} />
      )}

      {nothingVisible && (
        <Panel title="Chưa có số liệu" icon={<BellRing className="w-3.5 h-3.5" />}>
          <EmptyNote
            icon={<BellRing className="w-7 h-7" />}
            text="Trang tổng quan hiển thị thống kê và cảnh báo theo quyền được cấp. Vui lòng liên hệ quản trị hệ thống để được cấp quyền phân hệ."
          />
        </Panel>
      )}

      {/* ---------- Việc cần xử lý & hồ sơ nghẽn | hồ sơ gần đây & tư vấn ---------- */}
      {!nothingVisible && (
        <div className="grid grid-cols-1 gap-4 short:gap-2.5 xl:grid-cols-3">
          <div className="min-w-0 space-y-4 short:space-y-2.5 xl:col-span-2">
            {alerts.length > 0 && (
              <Panel
                title="Việc cần xử lý"
                subtitle="Sắp theo mức độ ưu tiên"
                icon={<BellRing className="w-3.5 h-3.5" />}
                bodyClassName="p-3 sm:p-4"
                action={
                  activeAlerts.length > 0 ? (
                    <span className="glass-tile rounded-full px-2 py-0.5 text-[11px] font-semibold text-foreground/80">
                      {activeAlerts.length} nhóm
                    </span>
                  ) : undefined
                }
              >
                {activeAlerts.length > 0 ? (
                  <div className="-mx-2 grid grid-cols-1 gap-x-4 overflow-hidden md:grid-cols-2 [&>*:last-child]:border-b-0">
                    {activeAlerts.map((a) => (
                      <AlertRow key={a.key} alert={a} />
                    ))}
                  </div>
                ) : (
                  <EmptyNote text="Không có việc nào cần xử lý — mọi chỉ số đang ổn." />
                )}
                {okAlerts.length > 0 && (
                  <div className="glass-divider mt-3 flex flex-wrap items-center gap-1.5 border-t pt-3">
                    <span className="mr-1 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Đang ổn:
                    </span>
                    {okAlerts.map((a) => (
                      <span
                        key={a.key}
                        className="glass-tile rounded-full px-2 py-0.5 text-[11px] text-foreground/80"
                      >
                        {a.label}
                      </span>
                    ))}
                  </div>
                )}
              </Panel>
            )}

            {(canStudents || canApplications || canWorkflows) && (
              <Panel
                title="Thủ tục & hồ sơ nghẽn"
                subtitle="Tồn đọng lâu nhất cần gỡ trước"
                icon={<AlarmClock className="w-3.5 h-3.5" />}
              >
                <BottleneckBoard
                  canStudents={canStudents}
                  canDossierDetail={canDossierDetail}
                  overdue={overdueDossiersQ}
                  canApplications={canApplications}
                  applications={stuckApplications}
                  applicationsQ={applicationsQ}
                  canWorkflows={canWorkflows}
                  workflows={stuckWorkflows}
                  workflowsQ={workflowsQ}
                />
              </Panel>
            )}
          </div>

          <div className="grid min-w-0 grid-cols-1 content-start gap-4 short:gap-2.5 md:grid-cols-2 xl:grid-cols-1">
            {canStudents && (
              <Panel
                title="Hồ sơ cập nhật gần đây"
                subtitle={`${RECENT_DAYS} ngày`}
                icon={<GraduationCap className="w-3.5 h-3.5" />}
                action={<PanelLink to="/students?sortBy=UpdatedAtUtc&sortOrder=DESC">Tất cả</PanelLink>}
                bodyClassName="px-4 py-2"
              >
                {recentStudentsQ.isLoading ? (
                  <ListSkeleton />
                ) : recentStudentsQ.isError ? (
                  <InlineError message="Không tải được biến động học viên." onRetry={() => recentStudentsQ.refetch()} />
                ) : !recentStudentsQ.data?.items?.length ? (
                  <EmptyNote icon={<GraduationCap className="w-7 h-7" />} text={`Không có hồ sơ nào thay đổi trong ${RECENT_DAYS} ngày.`} />
                ) : (
                  <StudentChangeList items={recentStudentsQ.data.items} />
                )}
              </Panel>
            )}

            {canStudents && topSales.length > 0 && (
              <Panel title="Tư vấn phụ trách nhiều nhất" icon={<Trophy className="w-3.5 h-3.5" />} bodyClassName="px-4 py-3">
                <ul className="space-y-2.5">
                  {topSales.map((s) => (
                    <li key={s.employeeId}>
                      <Link
                        to={`/students?salesOwnerEmployeeId=${s.employeeId}`}
                        className="group flex items-center gap-2.5"
                      >
                        <span
                          className={cn(
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                            s.rank === 1
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-200'
                              : 'bg-foreground/5 text-muted-foreground'
                          )}
                        >
                          {s.rank}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="truncate text-xs font-medium text-foreground group-hover:text-primary">
                              {s.fullName}
                            </span>
                            <span
                              className="shrink-0 text-xs font-semibold tabular-nums text-foreground/90"
                              title={`${Math.round(s.sharePercentage)}%`}
                            >
                              {numberVi(s.studentCount)}
                            </span>
                          </span>
                          <span className="mt-1 block h-1 overflow-hidden rounded-full bg-foreground/10">
                            <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, s.sharePercentage)}%` }} />
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

          </div>
        </div>
      )}

      {/* ---------- Biểu đồ biến động ---------- */}
      {(canStudents || canHrEvents) && (
        <div className={cn('grid grid-cols-1 gap-4 short:gap-2.5', canStudents && canHrEvents && 'lg:grid-cols-2')}>
          {canStudents && (
            <Panel
              title="Biến động học viên"
              icon={<TrendingUp className="w-3.5 h-3.5" />}
              action={<PeriodToggle value={studentPeriod} onChange={setStudentPeriod} />}
              bodyClassName="px-3 pt-3 pb-2 sm:px-4"
            >
              {studentTrendQ.isError ? (
                <InlineError message="Không tải được biến động học viên." onRetry={() => studentTrendQ.refetch()} />
              ) : (
                <LineChart
                  height={isPhone ? 190 : 230}
                  labels={studentBuckets.map((b) => b.label)}
                  tooltipLabels={studentBuckets.map((b) => b.fullLabel)}
                  loading={studentTrendQ.isLoading}
                  series={[
                    {
                      key: 'total',
                      label: 'Tổng học viên cuối kỳ',
                      color: '#14b8a6',
                      values: studentTrendQ.data?.cumulative ?? [],
                      area: true,
                      showValues: true,
                    },
                    {
                      key: 'new',
                      label: 'Học viên mới trong kỳ',
                      color: '#6366f1',
                      values: studentTrendQ.data?.created ?? [],
                      axis: 'right',
                      dashed: true,
                    },
                  ]}
                  yDomain={{ left: 'auto', right: 'zero' }}
                  onPointClick={setStudentDrill}
                />
              )}
            </Panel>
          )}
          {canHrEvents && (
            <Panel
              title="Biến động nhân sự"
              icon={<Users className="w-3.5 h-3.5" />}
              action={<PeriodToggle value={hrPeriod} onChange={setHrPeriod} />}
              bodyClassName="px-3 pt-3 pb-1 sm:px-4"
            >
              {hrEventsQ.isError ? (
                <InlineError message="Không tải được biến động nhân sự." onRetry={() => hrEventsQ.refetch()} />
              ) : (
                <LineChart
                  height={isPhone ? 190 : 230}
                  labels={hrBuckets.map((b) => b.label)}
                  tooltipLabels={hrBuckets.map((b) => b.fullLabel)}
                  loading={hrEventsQ.isLoading}
                  series={[
                    { key: 'hired', label: 'Tuyển mới', color: '#10b981', values: hrTrend.hired, area: true, showValues: true },
                    { key: 'terminated', label: 'Thôi việc', color: '#f43f5e', values: hrTrend.terminated },
                    { key: 'transferred', label: 'Điều chuyển', color: '#f59e0b', values: hrTrend.transferred, dashed: true },
                  ]}
                  onPointClick={setHrDrill}
                />
              )}
              <div className="flex justify-end">
                <PanelLink to="/hrm/events">Sổ cái biến động</PanelLink>
              </div>
            </Panel>
          )}
        </div>
      )}

      {/* ---------- Tiến độ hồ sơ học viên ---------- */}
      {canStudents && (
        <Panel
          title="Tiến độ hồ sơ học viên"
          subtitle="Phân bổ theo mốc"
          icon={<BarChart3 className="w-3.5 h-3.5" />}
          action={<PanelLink to="/students">Danh sách</PanelLink>}
        >
          {funnelQ.isLoading || statsQ.isLoading ? (
            <ListSkeleton rows={4} />
          ) : funnelQ.isError ? (
            <InlineError message="Không tải được tiến độ hồ sơ." onRetry={() => funnelQ.refetch()} />
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
              <div className="min-w-0 lg:col-span-3">
                <h3 className="mb-2 text-xs font-semibold text-foreground/80">Mốc hồ sơ</h3>
                {milestoneItems.length > 0 ? (
                  <>
                    <BarList
                      items={showAllMilestones ? milestoneItems : milestoneItems.filter((m) => m.value > 0)}
                      total={milestoneTotal}
                    />
                    {milestoneItems.some((m) => m.value === 0) && (
                      <button
                        type="button"
                        onClick={() => setShowAllMilestones((v) => !v)}
                        className="mt-1 inline-flex h-[23px] items-center text-xs font-medium text-foreground/80 underline-offset-2 hover:text-primary hover:underline"
                      >
                        {showAllMilestones
                          ? 'Ẩn các mốc chưa có học viên'
                          : `Hiện cả ${milestoneItems.filter((m) => m.value === 0).length} mốc chưa có học viên`}
                      </button>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">Chưa cấu hình mốc hồ sơ.</p>
                )}
              </div>
              <div className="min-w-0 space-y-4 glass-divider lg:col-span-2 lg:border-l lg:pl-5">
                {dq && (
                  <div>
                    <h3 className="mb-2 text-xs font-semibold text-foreground/80">Chất lượng dữ liệu</h3>
                    <QualityBar
                      complete={dq.completeCount}
                      attention={dq.needsAttentionCount}
                      incomplete={dq.incompleteCount}
                    />
                  </div>
                )}
                {funnel && (
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: 'Chưa áp checklist', value: funnel.summary.noChecklistCount, to: '/students?dataQualityFilter=DossierNoChecklist' },
                      { label: 'Chưa có cán bộ xử lý', value: funnel.summary.noProcessingStaffCount, to: '/students?hasProcessingStaff=false' },
                    ].map((x) => (
                      <Link
                        key={x.label}
                        to={x.to}
                        className="glass-tile rounded-lg px-2.5 py-2"
                      >
                        <p className="truncate text-[11px] text-muted-foreground">{x.label}</p>
                        <p className="text-base font-semibold tabular-nums text-foreground">{numberVi(x.value)}</p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </Panel>
      )}


      {canStudents && studentDrill !== null && (
        <StudentTrendDrawer
          isOpen
          onClose={() => setStudentDrill(null)}
          buckets={studentBuckets}
          index={studentDrill}
          created={studentTrendQ.data?.created ?? []}
          cumulative={studentTrendQ.data?.cumulative ?? []}
        />
      )}
      <KpiDrillDrawers
        open={kpiDrill}
        onClose={() => setKpiDrill(null)}
        now={now}
        stats={stats}
        funnelSummary={funnel?.summary}
        recentUpdatedCount={recentStudentsQ.data?.totalItems}
        recentDays={RECENT_DAYS}
        hrEvents={hrEventsQ.data ?? []}
        hrWindowDays={HR_WINDOW_DAYS}
      />
      {canHrEvents && hrDrill !== null && (
        <HrTrendDrawer
          isOpen
          onClose={() => setHrDrill(null)}
          buckets={hrBuckets}
          index={hrDrill}
          events={hrEventsQ.data ?? []}
        />
      )}
    </div>
  );
};

/* ================================================================== */
/* Danh sách                                                           */
/* ================================================================== */

const StudentChangeList: React.FC<{ items: StudentDirectoryListItem[] }> = ({ items }) => (
  <ul className="divide-y divide-[color:var(--glass-divider,hsl(var(--border)))]">
    {items.map((s) => {
      const created = parseUtcDate(s.createdAtUtc);
      const updated = parseUtcDate(s.updatedAtUtc) ?? created;
      const isNew = !!created && !!updated && Math.abs(updated.getTime() - created.getTime()) < 60_000;
      const stage = s.dossierMilestoneName || s.trainingStatusName;
      return (
        <li key={s.partyId}>
          <Link
            to={`/students/${s.partyId}`}
            className="flex items-center gap-3 py-2 -mx-2 px-2 rounded-md hover:bg-foreground/[0.04]"
          >
            <div className="w-8 h-8 rounded-full bg-primary-soft text-[11px] font-semibold text-primary flex items-center justify-center shrink-0">
              {initials(s.fullName)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-foreground truncate" title={`${s.fullName} · ${s.code}`}>
                {s.fullName} <span className="hidden text-muted-foreground font-normal 2xl:inline">· {s.code}</span>
              </p>
              <p
                className="text-[11px] text-muted-foreground truncate"
                title={[updated ? format(updated, 'dd/MM/yyyy HH:mm') : null, s.updatedByName, stage].filter(Boolean).join(' · ')}
              >
                {relative(updated)}
                {s.updatedByName ? ` · ${s.updatedByName}` : ''}
                {stage ? ` · ${stage}` : ''}
              </p>
            </div>
            {isNew && (
              <span className="px-2 py-0.5 rounded text-[10.5px] font-semibold whitespace-nowrap shrink-0 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                Mới tạo
              </span>
            )}
          </Link>
        </li>
      );
    })}
  </ul>
);

/* ---------- Bảng việc nghẽn ---------- */

type QState = { isLoading: boolean; isError: boolean; refetch: () => unknown };

const AgeBadge: React.FC<{ days: number; late?: boolean }> = ({ days, late }) => (
  <span
    className={cn(
      'px-1.5 py-0.5 rounded text-[10.5px] font-semibold tabular-nums whitespace-nowrap shrink-0',
      late || days >= 14
        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
    )}
  >
    {late ? `Trễ ${days} ngày` : `${days} ngày`}
  </span>
);

const BottleneckGroup: React.FC<{
  title: string;
  total?: number;
  link?: { to: string; label: string };
  q: QState;
  empty: string;
  children: React.ReactNode;
  hasItems: boolean;
}> = ({ title, total, link, q, empty, children, hasItems }) => (
  <div>
    <div className="flex items-center justify-between gap-2 mb-1.5">
      <p className="text-xs font-semibold text-foreground/80">
        {title}
        {total !== undefined && total > 0 && (
          <span className="ml-1.5 rounded-full bg-foreground/5 px-1.5 py-px text-[10px] text-foreground/75 ">
            {numberVi(total)}
          </span>
        )}
      </p>
      {link && hasItems && <PanelLink to={link.to}>{link.label}</PanelLink>}
    </div>
    {q.isLoading ? (
      <ListSkeleton rows={2} />
    ) : q.isError ? (
      <InlineError message="Không tải được dữ liệu." onRetry={() => q.refetch()} />
    ) : hasItems ? (
      <ul className="space-y-1">{children}</ul>
    ) : (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground py-1">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> {empty}
      </p>
    )}
  </div>
);

const rowCls = 'flex items-center gap-2.5 rounded-md px-2 py-1.5 -mx-2';

const BottleneckBoard: React.FC<{
  canStudents: boolean;
  canDossierDetail: boolean;
  overdue: QState & { data?: { items: StudentDirectoryListItem[]; totalItems: number } };
  canApplications: boolean;
  applications: Array<{ id: string; applicationCode: string; studentName: string; studentPartyId: string; status: string; programName: string; totalChecklistItems: number; verifiedChecklistItems: number; age: number }>;
  applicationsQ: QState;
  canWorkflows: boolean;
  workflows: Array<{ id: string; workflowName: string; currentStateName?: string | null; currentState: string; requesterName?: string | null; assignedGroupName?: string | null; assignedUserName?: string | null; age: number }>;
  workflowsQ: QState;
}> = (p) => {
  const overdueItems = p.overdue.data?.items ?? [];
  return (
    <div className="space-y-4">
      {p.canStudents && (
        <BottleneckGroup
          title="Hồ sơ học viên quá hạn"
          total={p.overdue.data?.totalItems}
          link={{ to: '/students?dataQualityFilter=DossierOverdue&sortBy=DossierNextDueDate&sortOrder=ASC', label: 'Xem hết' }}
          q={p.overdue}
          hasItems={overdueItems.length > 0}
          empty="Không có hồ sơ quá hạn."
        >
          {overdueItems.map((s) => {
            const late = Math.abs(Math.min(0, daysUntil(s.dossierNextDueDate ?? undefined) ?? 0));
            return (
              <li key={s.partyId}>
                <Link to={`/students/${s.partyId}`} className={cn(rowCls, 'hover:bg-foreground/[0.04]')}>
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-foreground truncate">{s.fullName}</p>
                    <p
                      className="text-[11px] text-muted-foreground truncate"
                      title={s.dossierOverdueItemsCsv ?? undefined}
                    >
                      {numberVi(s.dossierOverdueItems)} mục quá hạn
                      {s.dossierCurrentStage ? ` · ${s.dossierCurrentStage}` : ''}
                      {s.processingStaffFullName ? ` · ${s.processingStaffFullName}` : ''}
                    </p>
                  </div>
                  {late > 0 && <AgeBadge days={late} late />}
                </Link>
              </li>
            );
          })}
        </BottleneckGroup>
      )}

      {p.canApplications && (
        <BottleneckGroup
          title={`Hồ sơ tuyển sinh tồn đọng > ${APPLICATION_STUCK_DAYS} ngày`}
          total={p.applications.length}
          q={p.applicationsQ}
          hasItems={p.applications.length > 0}
          empty="Không có hồ sơ tuyển sinh tồn đọng."
        >
          {p.applications.slice(0, 5).map((a) => {
            const content = (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground truncate">
                    {a.studentName} <span className="text-muted-foreground font-normal">· {a.applicationCode}</span>
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    <StatusBadge status={a.status} label={APPLICATION_STATUS_LABEL[a.status] ?? a.status} size="sm" className="mr-1 align-middle" />
                    Giấy tờ {a.verifiedChecklistItems}/{a.totalChecklistItems}
                    {a.programName ? ` · ${a.programName}` : ''}
                  </p>
                </div>
                <AgeBadge days={a.age} />
              </>
            );
            return (
              <li key={a.id}>
                {p.canDossierDetail ? (
                  <Link to={`/student-dossier/${a.studentPartyId}`} className={cn(rowCls, 'hover:bg-foreground/[0.04]')}>
                    {content}
                  </Link>
                ) : (
                  <div className={rowCls}>{content}</div>
                )}
              </li>
            );
          })}
        </BottleneckGroup>
      )}

      {p.canWorkflows && (
        <BottleneckGroup
          title={`Thủ tục chờ duyệt > ${WORKFLOW_STUCK_DAYS} ngày`}
          total={p.workflows.length}
          q={p.workflowsQ}
          hasItems={p.workflows.length > 0}
          empty="Không có thủ tục nào bị treo."
        >
          {p.workflows.slice(0, 5).map((w) => (
            <li key={w.id} className={rowCls}>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-foreground truncate">{w.workflowName}</p>
                <p className="text-[11px] text-muted-foreground truncate">
                  Bước: {w.currentStateName || w.currentState}
                  {w.assignedUserName || w.assignedGroupName ? ` · Chờ ${w.assignedUserName || w.assignedGroupName}` : ''}
                  {w.requesterName ? ` · Đề nghị: ${w.requesterName}` : ''}
                </p>
              </div>
              <AgeBadge days={w.age} />
            </li>
          ))}
        </BottleneckGroup>
      )}
    </div>
  );
};
