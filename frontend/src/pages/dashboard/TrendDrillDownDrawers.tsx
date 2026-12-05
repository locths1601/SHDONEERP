import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { ArrowUpRight, Eye, Lock, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { DataGrid, type Column, SideDrawer, StatusBadge } from '@/components/common';
import { cn, formatDateOnly, parseUtcDate } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { studentDirectoryService } from '@/features/studentDirectory/services/studentDirectoryService';
import type { StudentDirectoryFilterQuery, StudentDirectoryListItem } from '@/features/studentDirectory/types/studentDirectory';
import { studentStatusBadge } from '@/features/studentDirectory/components/StudentMobileCardList';
import type { EnterpriseLifecycleEventItem } from '@/types/employee';

/* ================================================================== */
/* Dùng chung                                                          */
/* ================================================================== */

export interface DrillBucket {
  from: Date;
  to: Date;
  label: string;
  fullLabel: string;
}

const numberVi = (n: number | null | undefined) => (n ?? 0).toLocaleString('vi-VN');
const PAGE_SIZES = [10, 20, 50];

/**
 * Mở trang chi tiết nếu người dùng có quyền; không có quyền thì báo rõ quyền còn thiếu
 * (không điều hướng để tránh rơi vào trang "Không có quyền truy cập").
 */
export const usePermittedOpen = (onNavigated?: () => void) => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const can = (code: string) => !!user?.isAdmin || hasPermission(code);
  const open = (path: string, permission: string, featureName: string) => {
    if (!can(permission)) {
      toast.error(`Bạn chưa có quyền xem ${featureName}`, {
        description: `Cần quyền "${permission}". Vui lòng liên hệ quản trị hệ thống để được cấp quyền.`,
      });
      return;
    }
    onNavigated?.();
    navigate(path);
  };
  return { can, open };
};

/** Nút xem chi tiết trên từng dòng: biểu tượng mắt khi có quyền, ổ khoá khi không (vẫn bấm được để xem lý do). */
const ViewButton: React.FC<{ allowed: boolean; label: string; onClick: () => void }> = ({ allowed, label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title={allowed ? `Mở ${label}` : `Không có quyền mở ${label}`}
    aria-label={allowed ? `Mở ${label}` : `Không có quyền mở ${label}`}
    className={cn(
      'inline-flex h-[23px] w-[23px] items-center justify-center rounded-md transition-colors',
      allowed
        ? 'text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-sky-950/50 dark:hover:text-sky-300'
        : 'text-slate-300 hover:bg-slate-100 hover:text-slate-500 dark:text-slate-600 dark:hover:bg-slate-800'
    )}
  >
    {allowed ? <Eye className="h-4 w-4" /> : <Lock className="h-3.5 w-3.5" />}
  </button>
);

/** Liên kết "mở trong màn hình nghiệp vụ" ở đầu drawer, có kiểm tra quyền. */
export interface DrillScreenLink {
  label: string;
  path: string;
  permission: string;
  featureName: string;
}
const ScreenLinkButton: React.FC<{ link: DrillScreenLink; onOpen: (l: DrillScreenLink) => void; allowed: boolean }> = ({
  link,
  onOpen,
  allowed,
}) => (
  <button
    type="button"
    onClick={() => onOpen(link)}
    className={cn(
      'inline-flex h-[23px] items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors',
      allowed
        ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
        : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500'
    )}
    title={allowed ? link.label : `Cần quyền "${link.permission}"`}
    aria-label={link.label}
  >
    {allowed ? <ArrowUpRight className="h-3.5 w-3.5" /> : <Lock className="h-3 w-3" />}
    <span className="hidden sm:inline">{link.label}</span>
  </button>
);

interface TabBase {
  key: string;
  label: string;
  color: string;
  count?: number;
  /** Số liệu kỳ trước — có thì hiện chênh lệch ▲/▼. */
  prev?: number;
  /** Mô tả cách tính hiển thị dưới thanh chỉ số. */
  description?: string;
}

/** Thanh chọn chỉ số trong drawer: mỗi ô có số liệu và chênh lệch so với kỳ trước (nếu có). */
const MetricTabs: React.FC<{ tabs: TabBase[]; active: string; onChange: (k: string) => void; prevLabel?: string }> = ({
  tabs,
  active,
  onChange,
  prevLabel,
}) => (
  <div role="tablist" className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
    {tabs.map((t) => {
      const diff = t.count !== undefined && t.prev !== undefined ? t.count - t.prev : null;
      const isActive = t.key === active;
      return (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={isActive}
          title={t.description}
          onClick={() => onChange(t.key)}
          className={cn(
            'relative min-w-0 overflow-hidden rounded-lg border px-3 py-2 text-left transition-colors',
            isActive
              ? 'border-blue-300 bg-blue-50/60 ring-1 ring-blue-200 dark:border-sky-700 dark:bg-sky-950/30 dark:ring-sky-900'
              : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
          )}
        >
          <span className="absolute inset-y-0 left-0 w-1" style={{ background: t.color }} aria-hidden="true" />
          <span className="block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">{t.label}</span>
          <span className="mt-0.5 flex items-baseline gap-2">
            <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
              {t.count === undefined ? '…' : numberVi(t.count)}
            </span>
            {diff !== null && diff !== 0 && (
              <span
                className={cn(
                  'inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums',
                  diff > 0 ? 'text-emerald-600' : diff < 0 ? 'text-rose-600' : 'text-slate-400'
                )}
                title={prevLabel ? `So với ${prevLabel}` : undefined}
              >
                {diff > 0 ? <TrendingUp className="h-3 w-3" /> : diff < 0 ? <TrendingDown className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
                {diff > 0 ? '+' : ''}
                {numberVi(diff)}
              </span>
            )}
          </span>
        </button>
      );
    })}
  </div>
);

/* ================================================================== */
/* Drawer danh sách học viên (dùng cho thẻ KPI và điểm biểu đồ)        */
/* ================================================================== */

export type StudentExtraColumn = 'updated' | 'outcome';

export interface StudentDrillTab extends TabBase {
  /** Bộ lọc gửi lên API danh sách học viên. */
  filter: StudentDirectoryFilterQuery;
  /**
   * Lọc thêm phía client khi API chưa có bộ lọc tương ứng (vd. "đã bay" = ngày bay ≤ hôm nay).
   * Khi có, drawer tải tối đa CLIENT_FETCH_LIMIT dòng theo `filter` rồi lọc/phân trang tại chỗ.
   */
  clientPredicate?: (row: StudentDirectoryListItem) => boolean;
  extraColumn?: StudentExtraColumn;
  /** Mở màn hình danh sách với đúng bộ lọc này. */
  screenLink?: DrillScreenLink;
}

const CLIENT_FETCH_LIMIT = 500;
const VISA_LABEL: Record<string, string> = { Pending: 'Chờ visa', Granted: 'Có visa', Refused: 'Trượt visa', Supplement: 'Bổ sung' };

export interface StudentDrillDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  tabs: StudentDrillTab[];
  initialTab?: string;
  prevLabel?: string;
  /** Khoá phân biệt nguồn mở (kỳ / thẻ KPI) để không dùng nhầm cache. */
  scopeKey: string;
}

export const StudentDrillDrawer: React.FC<StudentDrillDrawerProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  tabs,
  initialTab,
  prevLabel,
  scopeKey,
}) => {
  const [active, setActive] = useState(initialTab ?? tabs[0]?.key);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const { can, open } = usePermittedOpen(onClose);
  const tab = tabs.find((t) => t.key === active) ?? tabs[0];

  useEffect(() => setPage(1), [active, scopeKey]);
  useEffect(() => {
    if (isOpen) setActive(initialTab ?? tabs[0]?.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTab, scopeKey]);

  const clientSide = !!tab?.clientPredicate;
  const query = useQuery({
    queryKey: ['home', 'drill-students', scopeKey, tab?.key, clientSide ? 'all' : page, clientSide ? CLIENT_FETCH_LIMIT : pageSize],
    queryFn: () =>
      studentDirectoryService.getPaged({
        sortBy: 'CreatedAtUtc',
        sortOrder: 'DESC',
        ...tab!.filter,
        pageNumber: clientSide ? 1 : page,
        pageSize: clientSide ? CLIENT_FETCH_LIMIT : pageSize,
      }),
    enabled: isOpen && !!tab,
    placeholderData: keepPreviousData,
  });

  const filtered = useMemo(
    () => (clientSide ? (query.data?.items ?? []).filter(tab!.clientPredicate!) : query.data?.items ?? []),
    [clientSide, query.data, tab]
  );
  const rows = clientSide ? filtered.slice((page - 1) * pageSize, page * pageSize) : filtered;
  const total = clientSide ? filtered.length : query.data?.totalItems ?? 0;
  const truncatedFetch = clientSide && (query.data?.totalItems ?? 0) > CLIENT_FETCH_LIMIT;

  const canView = can('student.directory.view');
  const extra = tab?.extraColumn;
  const columns: Column<StudentDirectoryListItem>[] = useMemo(() => {
    const cols: Column<StudentDirectoryListItem>[] = [
      {
        key: 'code',
        header: 'Mã HV',
        width: '150px',
        render: (r) => (
          <span className="whitespace-nowrap font-mono text-xs font-semibold text-sky-700 dark:text-sky-400">{r.code}</span>
        ),
      },
      {
        key: 'fullName',
        header: 'Học viên',
        minWidth: '220px',
        render: (r) => (
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-800 dark:text-slate-100">{r.fullName}</p>
            {(r.primaryPhone || r.primaryEmail) && (
              <p className="truncate text-[11px] text-slate-500">
                {[r.primaryPhone, r.primaryEmail].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        ),
      },
    ];
    if (extra === 'outcome') {
      cols.push(
        {
          key: 'visa',
          header: 'Visa',
          width: '110px',
          render: (r) => <span className="text-xs">{r.visaResult ? VISA_LABEL[r.visaResult] ?? r.visaResult : '—'}</span>,
        },
        {
          key: 'departure',
          header: 'Ngày bay',
          width: '110px',
          render: (r) => <span className="tabular-nums text-xs">{r.departureDate ? formatDateOnly(r.departureDate) : '—'}</span>,
        }
      );
    } else if (extra === 'updated') {
      cols.push({
        key: 'updated',
        header: 'Cập nhật',
        width: '170px',
        render: (r) => {
          const d = parseUtcDate(r.updatedAtUtc);
          return (
            <div className="min-w-0 text-xs">
              <p className="tabular-nums">{d ? format(d, 'dd/MM/yyyy HH:mm') : '—'}</p>
              {r.updatedByName && <p className="truncate text-[11px] text-slate-500">{r.updatedByName}</p>}
            </div>
          );
        },
      });
    } else {
      cols.push({
        key: 'createdAtUtc',
        header: 'Ngày tạo',
        width: '110px',
        render: (r) => {
          const d = parseUtcDate(r.createdAtUtc);
          return <span className="tabular-nums text-xs">{d ? format(d, 'dd/MM/yyyy') : '—'}</span>;
        },
      });
    }
    cols.push(
      {
        key: 'sales',
        header: 'Sales phụ trách',
        width: '160px',
        render: (r) =>
          r.salesOwnerFullName ? (
            <span className="block truncate text-xs">{r.salesOwnerFullName}</span>
          ) : (
            <span className="text-[11px] text-slate-400">Chưa giao</span>
          ),
      },
      {
        key: 'status',
        header: 'Trạng thái',
        width: '130px',
        render: (r) => {
          const b = studentStatusBadge(r.status);
          return <StatusBadge status={b.variant} label={b.label} size="sm" />;
        },
      },
      {
        key: 'view',
        header: '',
        width: '52px',
        align: 'center',
        stickyRight: true,
        render: (r) => (
          <ViewButton
            allowed={canView}
            label="hồ sơ học viên"
            onClick={() => open(`/students/${r.partyId}`, 'student.directory.view', 'hồ sơ học viên')}
          />
        ),
      }
    );
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, extra]);

  if (!tab) return null;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon={icon}
      headerActions={
        tab.screenLink ? (
          <ScreenLinkButton
            link={tab.screenLink}
            allowed={can(tab.screenLink.permission)}
            onOpen={(l) => open(l.path, l.permission, l.featureName)}
          />
        ) : undefined
      }
    >
      <div className="space-y-3">
        {tabs.length > 1 && <MetricTabs tabs={tabs} active={tab.key} onChange={setActive} prevLabel={prevLabel} />}
        {tab.description && <p className="sr-only">{tab.description}</p>}
        {truncatedFetch && (
          <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            Đang hiển thị trong {numberVi(CLIENT_FETCH_LIMIT)} hồ sơ gần nhất — dùng màn hình danh sách học viên để xem đầy đủ.
          </p>
        )}
        <DataGrid
          data={rows}
          columns={columns}
          rowKey={(r) => r.partyId}
          isLoading={query.isLoading}
          page={page}
          pageSize={pageSize}
          totalItems={total}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
          pageSizeOptions={PAGE_SIZES}
          density="compact"
          emptyTitle="Không có học viên nào"
          emptyDescription="Chỉ số này hiện chưa có hồ sơ học viên nào."
        />
      </div>
    </SideDrawer>
  );
};

/* ================================================================== */
/* Drawer danh sách biến động nhân sự                                  */
/* ================================================================== */

export type HrMetric = 'hired' | 'terminated' | 'transferred';
/** Mã sự kiện trên sổ cái nhân sự (Hrm_EmploymentEvents) gộp theo nhóm hiển thị — dùng chung cho thẻ, biểu đồ và drawer. */
export const HR_METRIC_CODES: Record<HrMetric, string[]> = {
  hired: ['HIRED', 'REHIRED'],
  terminated: ['EMPLOYMENT_TERMINATED', 'TERMINATED', 'TERMINATE'],
  transferred: ['TRANSFER', 'TRANSFERRED', 'ASSIGNMENT_TRANSFERRED'],
};
export const HR_METRIC_META: Record<HrMetric, { label: string; color: string }> = {
  hired: { label: 'Tuyển mới', color: '#10b981' },
  terminated: { label: 'Thôi việc', color: '#f43f5e' },
  transferred: { label: 'Điều chuyển', color: '#f59e0b' },
};
const TONE_GREEN = 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300';
const TONE_BLUE = 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-sky-300';
const TONE_INDIGO = 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300';
const TONE_TEAL = 'bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300';
const TONE_ROSE = 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300';
const TONE_SLATE = 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
const HR_EVENT_LABEL: Record<string, { label: string; cls: string }> = {
  HIRED: { label: 'Tuyển mới', cls: TONE_GREEN },
  REHIRED: { label: 'Tái tuyển dụng', cls: TONE_GREEN },
  CONFIRM_PROBATION: { label: 'Hết thử việc', cls: TONE_GREEN },
  TRANSFER: { label: 'Điều chuyển', cls: TONE_BLUE },
  TRANSFERRED: { label: 'Điều chuyển', cls: TONE_BLUE },
  ASSIGNMENT_TRANSFERRED: { label: 'Điều chuyển', cls: TONE_BLUE },
  CHANGE_MANAGER: { label: 'Đổi quản lý', cls: TONE_BLUE },
  CONTRACT_SIGNED: { label: 'Ký hợp đồng', cls: TONE_INDIGO },
  CONTRACT_AMENDED: { label: 'Ký phụ lục', cls: TONE_INDIGO },
  COMPENSATION_CHANGED: { label: 'Điều chỉnh lương', cls: TONE_TEAL },
  COMPENSATION_ADJUSTED: { label: 'Điều chỉnh lương', cls: TONE_TEAL },
  EMPLOYMENT_TERMINATED: { label: 'Thôi việc', cls: TONE_ROSE },
  TERMINATED: { label: 'Thôi việc', cls: TONE_ROSE },
  ACTION_REVERTED: { label: 'Huỷ quyết định', cls: TONE_SLATE },
  ACTION_CORRECTED: { label: 'Đính chính', cls: TONE_SLATE },
};

export const inRange = (e: EnterpriseLifecycleEventItem, from: Date, to: Date) => {
  const t = new Date(e.effectiveDate).getTime();
  return t >= from.getTime() && t <= to.getTime();
};

export interface HrDrillTab extends TabBase {
  match: (e: EnterpriseLifecycleEventItem) => boolean;
}

export interface HrDrillDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  events: EnterpriseLifecycleEventItem[];
  tabs: HrDrillTab[];
  initialTab?: string;
  prevLabel?: string;
  scopeKey: string;
}

export const HrDrillDrawer: React.FC<HrDrillDrawerProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  events,
  tabs,
  initialTab,
  prevLabel,
  scopeKey,
}) => {
  const [active, setActive] = useState(initialTab ?? tabs[0]?.key);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const { can, open } = usePermittedOpen(onClose);
  const tab = tabs.find((t) => t.key === active) ?? tabs[0];

  useEffect(() => setPage(1), [active, scopeKey]);
  useEffect(() => {
    if (isOpen) setActive(initialTab ?? tabs[0]?.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTab, scopeKey]);

  const rows = useMemo(
    () =>
      tab
        ? events.filter(tab.match).sort((a, b) => new Date(b.effectiveDate).getTime() - new Date(a.effectiveDate).getTime())
        : [],
    [events, tab]
  );

  const canView = can('hrm.employee.view');
  const columns: Column<EnterpriseLifecycleEventItem>[] = useMemo(
    () => [
      {
        key: 'employee',
        header: 'Nhân viên',
        minWidth: '200px',
        render: (r) => (
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-800 dark:text-slate-100">{r.employeeFullName}</p>
            <p className="truncate font-mono text-[11px] text-slate-500">{r.employeeCode}</p>
          </div>
        ),
      },
      {
        key: 'event',
        header: 'Biến động',
        width: '130px',
        render: (r) => {
          const m = HR_EVENT_LABEL[r.eventCode] ?? { label: r.eventCode, cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' };
          return <span className={cn('whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold', m.cls)}>{m.label}</span>;
        },
      },
      {
        key: 'effectiveDate',
        header: 'Ngày hiệu lực',
        width: '120px',
        render: (r) => <span className="tabular-nums text-xs">{formatDateOnly(r.effectiveDate)}</span>,
      },
      {
        key: 'legalEntityName',
        header: 'Pháp nhân',
        width: '200px',
        render: (r) => <span className="block truncate text-xs">{r.legalEntityName || '—'}</span>,
      },
      {
        key: 'decision',
        header: 'Số quyết định',
        width: '130px',
        render: (r) => <span className="text-xs">{r.decisionNumber || <span className="text-slate-400">—</span>}</span>,
      },
      {
        key: 'view',
        header: '',
        width: '52px',
        align: 'center',
        stickyRight: true,
        render: (r) => (
          <ViewButton
            allowed={canView}
            label="hồ sơ nhân viên"
            onClick={() => open(`/hrm/employees/${r.employeeId}`, 'hrm.employee.view', 'hồ sơ nhân viên')}
          />
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canView]
  );

  if (!tab) return null;
  const ledger: DrillScreenLink = {
    label: 'Sổ cái',
    path: '/hrm/events',
    permission: 'hrm.employment.view',
    featureName: 'sổ cái biến động nhân sự',
  };

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon={icon}
      headerActions={
        <ScreenLinkButton link={ledger} allowed={can(ledger.permission)} onOpen={(l) => open(l.path, l.permission, l.featureName)} />
      }
    >
      <div className="space-y-3">
        {tabs.length > 1 && <MetricTabs tabs={tabs} active={tab.key} onChange={setActive} prevLabel={prevLabel} />}
        {tab.description && <p className="sr-only">{tab.description}</p>}
        <DataGrid
          data={rows.slice((page - 1) * pageSize, page * pageSize)}
          columns={columns}
          rowKey={(r) => r.id}
          page={page}
          pageSize={pageSize}
          totalItems={rows.length}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
          pageSizeOptions={PAGE_SIZES}
          density="compact"
          emptyTitle={`Không có biến động "${tab.label}"`}
          emptyDescription="Chọn chỉ số khác ở trên hoặc một kỳ khác."
        />
      </div>
    </SideDrawer>
  );
};

/* ================================================================== */
/* Drawer theo điểm trên biểu đồ                                       */
/* ================================================================== */

const rangeText = (b: DrillBucket, prev?: DrillBucket, extra = '') =>
  `${format(b.from, 'dd/MM/yyyy')} – ${format(b.to, 'dd/MM/yyyy')}${extra}${prev ? ` · so với ${prev.fullLabel.toLowerCase()}` : ''}`;

export interface StudentTrendDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  buckets: DrillBucket[];
  index: number;
  created: number[];
  cumulative: number[];
}

export const StudentTrendDrawer: React.FC<StudentTrendDrawerProps> = ({ isOpen, onClose, buckets, index, created, cumulative }) => {
  const b = buckets[index];
  const prev = index > 0 ? buckets[index - 1] : undefined;
  if (!b) return null;
  const from = format(b.from, 'yyyy-MM-dd');
  const to = format(b.to, 'yyyy-MM-dd');
  const listLink = (path: string): DrillScreenLink => ({
    label: 'Mở trong danh sách',
    path,
    permission: 'student.directory.view',
    featureName: 'danh sách học viên',
  });
  return (
    <StudentDrillDrawer
      isOpen={isOpen}
      onClose={onClose}
      scopeKey={`trend-${b.label}`}
      title={`Biến động học viên · ${b.fullLabel}`}
      subtitle={rangeText(b, prev)}
      icon={<TrendingUp className="h-4 w-4" />}
      prevLabel={prev?.fullLabel}
      tabs={[
        {
          key: 'new',
          label: 'Học viên mới trong kỳ',
          color: '#6366f1',
          count: created[index],
          prev: prev ? created[index - 1] : undefined,
          description: 'Học viên có ngày tạo hồ sơ trong kỳ, mới nhất trước.',
          filter: { createdFrom: from, createdTo: to },
          screenLink: listLink(`/students?createdFrom=${from}&createdTo=${to}`),
        },
        {
          key: 'total',
          label: 'Tổng học viên cuối kỳ',
          color: '#14b8a6',
          count: cumulative[index],
          prev: prev ? cumulative[index - 1] : undefined,
          description: 'Toàn bộ học viên đã tạo tính đến hết kỳ (trong phạm vi dữ liệu bạn được cấp quyền).',
          filter: { createdTo: to },
          screenLink: listLink(`/students?createdTo=${to}`),
        },
      ]}
    />
  );
};

export interface HrTrendDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  buckets: DrillBucket[];
  index: number;
  events: EnterpriseLifecycleEventItem[];
  initialMetric?: HrMetric;
}

export const HrTrendDrawer: React.FC<HrTrendDrawerProps> = ({ isOpen, onClose, buckets, index, events, initialMetric }) => {
  const b = buckets[index];
  const prev = index > 0 ? buckets[index - 1] : undefined;
  if (!b) return null;
  const countFor = (m: HrMetric, bk?: DrillBucket) =>
    bk ? events.filter((e) => HR_METRIC_CODES[m].includes(e.eventCode) && inRange(e, bk.from, bk.to)).length : undefined;
  const tabs: HrDrillTab[] = (Object.keys(HR_METRIC_META) as HrMetric[]).map((m) => ({
    key: m,
    label: HR_METRIC_META[m].label,
    color: HR_METRIC_META[m].color,
    count: countFor(m, b),
    prev: countFor(m, prev),
    match: (e) => HR_METRIC_CODES[m].includes(e.eventCode) && inRange(e, b.from, b.to),
  }));
  return (
    <HrDrillDrawer
      isOpen={isOpen}
      onClose={onClose}
      scopeKey={`trend-${b.label}`}
      title={`Biến động nhân sự · ${b.fullLabel}`}
      subtitle={rangeText(b, prev, ' · theo ngày hiệu lực')}
      icon={<TrendingUp className="h-4 w-4" />}
      prevLabel={prev?.fullLabel}
      events={events}
      tabs={tabs}
      initialTab={initialMetric}
    />
  );
};
