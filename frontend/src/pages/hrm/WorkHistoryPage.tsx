import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowRightLeft,
  BarChart3,
  Briefcase,
  Building2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileSignature,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Users,
} from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  ChoiceButtons,
  CustomSelect,
  EmptyState,
  OrgUnitTreeSelect,
  PageContainer,
  SearchInput,
  StatCard,
  StatusBadge,
  Tabs,
  type TabItem,
} from '@/components/common';
import { BaseDataGrid, type DataGridColumn, type DataGridSortState } from '@/components/common/datagrid/index';
import { QuickFilterPopover } from '@/components/common/datagrid/QuickFilterPopover';
import { ServerPagination } from '@/components/common/ServerPagination';
import { QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useLegalEntityLookup } from '@/features/hrm-shared/useLegalEntityLookup';
import { employeeProfilePath } from '@/features/hrm-profile/api';
import { RecordChangeDrawer } from '@/features/hrm-actions/components/RecordChangeDrawer';
import { PendingHrActionsPanel } from '@/features/hrm-actions/components/PendingHrActionsPanel';
import { BulkActionDrawer } from '@/features/hrm-actions/components/BulkActionDrawer';
import { BatchDetailDrawer } from '@/features/hrm-actions/components/BatchDetailDrawer';
import { WorkHistoryDetailDrawer } from '@/features/hrm-actions/components/WorkHistoryDetailDrawer';
import { HrmBulkActionToolbar } from '@/features/hrm-actions/components/HrmBulkActionToolbar';
import { TerminateEmploymentModal } from '@/features/hrm-profile/components/TerminateEmploymentModal';
import { useAuthStore } from '@/stores/authStore';
import {
  BATCH_MODE_LABELS,
  BATCH_STATUS_LABELS,
  formatDate,
  formatMoney,
  hrActionBulkService,
  invalidateEmployeeViews,
  SYSTEM_ACTION_LABELS,
  useHrActionBatches,
  useWorkHistoryPaged,
  useWorkHistorySummary,
  type BulkMode,
  type HrActionBatchListItem,
  type TimelineItem,
  type WorkHistoryItem,
  type WorkHistoryQuery,
} from '@/features/hrm-actions/api';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useUrlQueryState, useUrlState } from '@/hooks/useUrlState';

const KPI_COLLAPSED_STORAGE_KEY = 'shd.hrm.work_history.kpi_visible.v1';

const DEFAULT_WH_QUERY: WorkHistoryQuery = {
  assignmentScope: 'All',
  validity: 'All',
  sortBy: 'EffectiveFrom',
  sortOrder: 'DESC',
  page: 1,
  pageSize: 25,
};

/** Bộ lọc tab "Đợt biến động" — lưu trên URL (giữ khi vào chi tiết rồi quay lại / F5 / gửi link). */
type BatchQuery = { bq?: string; bstatus?: string; bmode?: string; bpage: number; bsize: number };
const DEFAULT_BATCH_QUERY: BatchQuery = { bpage: 1, bsize: 20 };
const BATCH_QUERY_KINDS = { bpage: 'number', bsize: 'number' } as const;
const BATCH_QUERY_KEYS: Array<keyof BatchQuery> = ['bq', 'bstatus', 'bmode', 'bpage', 'bsize'];

type TerminateTarget = { employeeId: string; employmentId?: string | null; fullName: string };

const VALIDITY_TABS: { id: string; label: string; scope?: WorkHistoryQuery['assignmentScope']; validity?: WorkHistoryQuery['validity'] }[] = [
  { id: 'all', label: 'Tất cả', scope: 'All', validity: 'All' },
  { id: 'active', label: 'Đang giữ', scope: 'All', validity: 'Active' },
  { id: 'concurrent', label: 'Kiêm nhiệm', scope: 'Concurrent', validity: 'Active' },
  { id: 'upcoming', label: 'Sắp áp dụng', scope: 'All', validity: 'Upcoming' },
  { id: 'ended', label: 'Đã kết thúc', scope: 'All', validity: 'Ended' },
];

const VALIDITY_BADGE: Record<WorkHistoryItem['validityStatus'], { label: string; tone: 'success' | 'info' | 'neutral' }> = {
  Active: { label: 'Đang hiệu lực', tone: 'success' },
  Upcoming: { label: 'Sắp áp dụng', tone: 'info' },
  Ended: { label: 'Đã kết thúc', tone: 'neutral' },
};

/**
 * Trang Quản trị Quá trình Công tác & Điều động tập trung (`/hrm/work-history` — Phương án 3):
 *   - Tab 1: Toàn bộ quá trình công tác (BaseDataGrid + chọn nhiều dòng thao tác hàng loạt + Excel)
 *   - Tab 2: Đợt biến động hàng loạt, Tái cơ cấu đơn vị & Quyết định tập thể
 *   - Tab 3: Quyết định nhân sự chờ phê duyệt
 */
export const WorkHistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isMobile = useMediaQuery('(max-width: 639px)');

  const [activeTab, setActiveTab] = useUrlState('tab', 'assignments');
  const [quickChip, setQuickChip] = useUrlState('chip', 'active');
  const [whQuery, setWhQuery] = useUrlQueryState<WorkHistoryQuery>(
    DEFAULT_WH_QUERY,
    { page: 'number', pageSize: 'number' },
    ['searchTerm', 'legalEntityId', 'orgUnitId', 'systemAction', 'assignmentScope', 'validity', 'batchId', 'sortBy', 'sortOrder', 'page', 'pageSize']
  );

  // KPI strip collapsed by default (Rule 25 §4)
  const [showKpi, setShowKpi] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(KPI_COLLAPSED_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggleKpi = () => {
    setShowKpi((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(KPI_COLLAPSED_STORAGE_KEY, next ? '1' : '0');
      } catch { /* ignore */ }
      return next;
    });
  };

  // Search debounce for Tab 1
  const [searchText, setSearchText] = useState(whQuery.searchTerm ?? '');
  React.useEffect(() => {
    setSearchText(whQuery.searchTerm ?? '');
  }, [whQuery.searchTerm]);
  React.useEffect(() => {
    const t = window.setTimeout(() => {
      const trimmed = searchText.trim() || undefined;
      setWhQuery((f) => (f.searchTerm === trimmed ? f : { ...f, searchTerm: trimmed, page: 1 }));
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchText]); // eslint-disable-line react-hooks/exhaustive-deps

  // Batch tab state (URL)
  const [batchQuery, setBatchQuery] = useUrlQueryState<BatchQuery>(DEFAULT_BATCH_QUERY, BATCH_QUERY_KINDS, BATCH_QUERY_KEYS);
  const batchStatus = batchQuery.bstatus ?? '';
  const batchModeFilter = batchQuery.bmode ?? '';
  const batchPage = batchQuery.bpage;
  const batchPageSize = batchQuery.bsize;
  const [batchSearch, setBatchSearch] = useState(batchQuery.bq ?? '');
  React.useEffect(() => {
    setBatchSearch(batchQuery.bq ?? '');
  }, [batchQuery.bq]);
  React.useEffect(() => {
    const t = window.setTimeout(() => {
      const trimmed = batchSearch.trim() || undefined;
      setBatchQuery((f) => (f.bq === trimmed ? f : { ...f, bq: trimmed, bpage: 1 }));
    }, 300);
    return () => window.clearTimeout(t);
  }, [batchSearch]); // eslint-disable-line react-hooks/exhaustive-deps

  // Selection for Bulk Actions on Tab 1
  const [selectedAssignmentIds, setSelectedAssignmentIds] = useState<string[]>([]);

  // Drawers
  const [detailItem, setDetailItem] = useState<WorkHistoryItem | null>(null);
  const [recordState, setRecordState] = useState<{ employeeId: string; correction?: TimelineItem | null; target?: TerminateTarget } | null>(null);
  const [terminateFor, setTerminateFor] = useState<TerminateTarget | null>(null);
  // Thẻ "Nghỉ việc" trong ngăn Ghi nhận thay đổi chỉ hiện khi có quyền tạo hồ sơ nghỉ việc (POST /offboarding)
  const canTerminate = useAuthStore((s) => s.hasPermission)('hrm.offboarding.manage');
  const targetOf = (row: WorkHistoryItem): TerminateTarget => ({ employeeId: row.employeeId, employmentId: row.employmentId, fullName: row.employeeName });
  const [bulkDrawer, setBulkDrawer] = useState<{ open: boolean; mode: BulkMode; systemAction?: string }>({
    open: false,
    mode: 'BulkSelection',
  });
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);

  const { data: legalEntities = [] } = useLegalEntityLookup();
  const activeChipDef = VALIDITY_TABS.find((c) => c.id === quickChip) ?? VALIDITY_TABS[0];

  const effectiveWhQuery = useMemo<WorkHistoryQuery>(
    () => ({
      ...whQuery,
      assignmentScope: activeChipDef.scope ?? whQuery.assignmentScope,
      validity: activeChipDef.validity ?? whQuery.validity,
    }),
    [whQuery, activeChipDef]
  );

  const {
    data: summary,
    isError: summaryIsError,
    error: summaryError,
    refetch: refetchSummary,
  } = useWorkHistorySummary(whQuery.legalEntityId, whQuery.orgUnitId, true);
  const { data: whPaged, isLoading: whLoading, isError: whIsError, error: whError, refetch: refetchWh, isFetching: whFetching } =
    useWorkHistoryPaged(effectiveWhQuery, activeTab === 'assignments');
  const { data: batchesPaged, isLoading: batchesLoading, isError: batchesIsError, error: batchesError, refetch: refetchBatches, isFetching: batchesFetching } =
    useHrActionBatches(
      {
        searchTerm: batchQuery.bq,
        legalEntityId: whQuery.legalEntityId,
        status: batchStatus || undefined,
        mode: batchModeFilter || undefined,
        page: batchPage,
        pageSize: batchPageSize,
      },
      activeTab === 'batches'
    );

  const whItems = whPaged?.items ?? [];
  const whTotal = whPaged?.totalItems ?? 0;
  const batchItems = batchesPaged?.items ?? [];
  const batchTotal = batchesPaged?.totalItems ?? 0;

  // Deduplicate selected employees from checked assignment rows
  const selectedEmployeesSeed = useMemo(() => {
    const map = new Map<string, { id: string; employeeCode: string; fullName: string; department?: string | null; jobTitle?: string | null }>();
    const idSet = new Set(selectedAssignmentIds);
    whItems.forEach((row) => {
      if (idSet.has(row.id) && !map.has(row.employeeId)) {
        map.set(row.employeeId, {
          id: row.employeeId,
          employeeCode: row.employeeCode,
          fullName: row.employeeName,
          department: row.orgUnitName,
          jobTitle: row.positionTitle,
        });
      }
    });
    return Array.from(map.values());
  }, [selectedAssignmentIds, whItems]);

  const hasWhFilters = Boolean(
    whQuery.searchTerm || whQuery.legalEntityId || whQuery.orgUnitId || whQuery.systemAction || whQuery.batchId || quickChip !== 'active'
  );
  const hasExtraWhFilter = Boolean(whQuery.legalEntityId || whQuery.systemAction || whQuery.orgUnitId);

  const resetWhFilters = () => {
    setSearchText('');
    setQuickChip('active');
    setWhQuery(DEFAULT_WH_QUERY);
  };

  // Columns for Tab 1 (Work History BaseDataGrid)
  const assignmentColumns = useMemo<DataGridColumn<WorkHistoryItem>[]>(
    () => [
      {
        id: 'employeeName',
        header: 'Nhân sự',
        accessorFn: (r) => `${r.employeeName} (${r.employeeCode})`,
        width: 240,
        minWidth: 190,
        pinned: isMobile ? false : 'left',
        hideable: false,
        filterType: 'text',
        cell: ({ row }) => (
          <EmployeeNameTag
            employeeId={row.employeeId}
            name={row.employeeName}
            code={row.employeeCode}
            to={`${employeeProfilePath(row.employeeId)}?tab=work`}
            className="whitespace-nowrap"
          />
        ),
      },
      {
        id: 'isPrimary',
        header: 'Loại phân công',
        accessorFn: (r) => (r.isPrimary ? 'Chính' : 'Kiêm nhiệm'),
        width: 120,
        filterType: 'enum',
        groupable: true,
        cell: ({ row }) => (
          <StatusBadge
            status={row.isPrimary ? 'Primary' : 'Concurrent'}
            label={row.isPrimary ? 'Vị trí chính' : 'Kiêm nhiệm'}
            tone={row.isPrimary ? 'info' : 'purple'}
            size="sm"
          />
        ),
      },
      {
        id: 'orgUnitName',
        header: 'Đơn vị / Phòng ban',
        accessorFn: (r) => r.orgUnitName || '—',
        width: 200,
        filterType: 'text',
        groupable: true,
        cell: ({ row }) => (
          <div className="max-w-[190px] truncate font-medium text-slate-800 dark:text-slate-100" title={row.orgUnitName ?? undefined}>
            {row.orgUnitName || '—'}
          </div>
        ),
      },
      {
        id: 'positionTitle',
        header: 'Chức vụ',
        accessorFn: (r) => r.positionTitle,
        width: 180,
        filterType: 'text',
        groupable: true,
      },
      {
        id: 'gradeName',
        header: 'Ngạch / Bậc',
        accessorFn: (r) => r.gradeName || '—',
        width: 120,
        filterType: 'text',
      },
      {
        id: 'reportingManagerName',
        header: 'Quản lý trực tiếp',
        accessorFn: (r) => r.reportingManagerName || '—',
        width: 190,
        filterType: 'text',
        cell: ({ row }) =>
          row.reportingManagerEmployeeId && row.reportingManagerName ? (
            <EmployeeNameTag
              employeeId={row.reportingManagerEmployeeId}
              name={row.reportingManagerName}
              code={row.reportingManagerCode ?? ''}
              to={`${employeeProfilePath(row.reportingManagerEmployeeId)}?tab=work`}
            />
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
      {
        id: 'effectiveFrom',
        header: 'Hiệu lực từ',
        accessorKey: 'effectiveFrom',
        width: 120,
        filterType: 'date',
        cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{formatDate(row.effectiveFrom)}</span>,
      },
      {
        id: 'effectiveTo',
        header: 'Đến ngày',
        accessorFn: (r) => (r.effectiveTo ? formatDate(r.effectiveTo) : 'Hiện tại'),
        width: 120,
        filterType: 'date',
        cell: ({ row }) =>
          row.effectiveTo ? (
            <span className="whitespace-nowrap tabular-nums">{formatDate(row.effectiveTo)}</span>
          ) : (
            <span className="whitespace-nowrap text-slate-400">Hiện tại</span>
          ),
      },
      {
        id: 'decisionNumber',
        header: 'Quyết định & Đợt',
        accessorFn: (r) => r.decisionNumber || r.batchCode || '—',
        width: 170,
        filterType: 'text',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="flex items-center gap-1 font-mono text-xs text-blue-700 dark:text-sky-400">
              <span>{row.decisionNumber || '—'}</span>
              {row.isCollectiveNumber && (
                <span className="rounded bg-blue-50 px-1 py-0.5 font-sans text-[10px] font-medium text-blue-700 dark:bg-sky-950/60 dark:text-sky-300">
                  Tập thể
                </span>
              )}
            </div>
            {row.batchId && row.batchCode && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedBatchId(row.batchId!);
                }}
                className="text-[11px] font-medium text-violet-700 hover:underline dark:text-violet-400 cursor-pointer"
              >
                Đợt {row.batchCode}
              </button>
            )}
          </div>
        ),
      },
      {
        id: 'hrActionSummary',
        header: 'Nội dung biến động',
        accessorFn: (r) => r.hrActionSummary || r.changeReason || '—',
        width: 240,
        cell: ({ row }) => (
          <div className="max-w-[230px] truncate text-slate-600 dark:text-slate-300" title={row.hrActionSummary || row.changeReason || undefined}>
            {row.hrActionSummary || row.changeReason || '—'}
          </div>
        ),
      },
      {
        id: 'legalEntityName',
        header: 'Pháp nhân',
        accessorKey: 'legalEntityName',
        width: 170,
        hidden: true,
        groupable: true,
      },
      {
        id: 'validityStatus',
        header: 'Trạng thái',
        accessorKey: 'validityStatus',
        width: 145,
        filterType: 'enum',
        groupable: true,
        cell: ({ row }) => {
          const st = VALIDITY_BADGE[row.validityStatus];
          return (
            <div className="flex items-center gap-1">
              <StatusBadge status={row.validityStatus} label={st.label} tone={st.tone} size="sm" />
              {row.hasPendingAction && (
                <span
                  title="Đang có quyết định chờ phê duyệt"
                  className="inline-block h-2 w-2 rounded-full bg-amber-500"
                />
              )}
            </div>
          );
        },
      },
      {
        id: '__actions',
        header: 'Thao tác',
        accessorFn: (r) => r.id,
        width: 214,
        minWidth: 205,
        pinned: isMobile ? false : 'right',
        sortable: false,
        filterable: false,
        hideable: false,
        cell: ({ row }) => (
          <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              size="xs"
              variant="outline"
              className="px-2"
              onClick={() => setDetailItem(row)}
              title="Xem chi tiết quá trình công tác"
              aria-label="Xem chi tiết"
            >
              <Eye className="mr-1 h-3.5 w-3.5" /> Chi tiết
            </Button>
            <Can permission="hrm.action.create">
              <Button
                size="xs"
                variant="ghost"
                className="px-2"
                onClick={() => setRecordState({ employeeId: row.employeeId, target: targetOf(row) })}
                title="Ghi nhận thay đổi mới cho nhân sự này"
              >
                Thay đổi
              </Button>
            </Can>
            <Button
              size="xs"
              variant="ghost"
              className="px-1.5"
              onClick={() => navigate(`${employeeProfilePath(row.employeeId)}?tab=work`)}
              title="Mở hồ sơ 360°"
              aria-label="Mở hồ sơ 360°"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    [isMobile, navigate]
  );

  // Columns for Tab 2 (Batch List)
  const batchColumns = useMemo<DataGridColumn<HrActionBatchListItem>[]>(
    () => [
      {
        id: 'batchCode',
        header: 'Mã đợt',
        accessorKey: 'batchCode',
        width: 150,
        pinned: isMobile ? false : 'left',
        hideable: false,
        cell: ({ row }) => (
          <span className="font-mono font-bold text-blue-700 dark:text-sky-400">{row.batchCode}</span>
        ),
      },
      {
        id: 'title',
        header: 'Tên đợt / Nội dung',
        accessorKey: 'title',
        width: 260,
        cell: ({ row }) => (
          <div className="max-w-[250px] truncate font-medium text-slate-900 dark:text-slate-100" title={row.title}>
            {row.title}
          </div>
        ),
      },
      {
        id: 'mode',
        header: 'Hình thức',
        accessorFn: (r) => BATCH_MODE_LABELS[r.mode] || r.mode,
        width: 155,
        groupable: true,
        cell: ({ row }) => (
          <Badge variant="neutral" size="sm">
            {BATCH_MODE_LABELS[row.mode] || row.mode}
          </Badge>
        ),
      },
      {
        id: 'collectiveDecisionNumber',
        header: 'Số QĐ tập thể',
        accessorFn: (r) => r.collectiveDecisionNumber || (r.numberingMode === 'Collective' ? 'Chờ cấp số' : 'Đánh số riêng'),
        width: 165,
        cell: ({ row }) =>
          row.collectiveDecisionNumber ? (
            <span className="font-mono font-semibold text-blue-700 dark:text-sky-400">{row.collectiveDecisionNumber}</span>
          ) : (
            <span className="text-slate-400">
              {row.numberingMode === 'Collective' ? 'Chờ cấp số' : 'Đánh số riêng từng QĐ'}
            </span>
          ),
      },
      {
        id: 'effectiveDate',
        header: 'Ngày hiệu lực',
        accessorKey: 'effectiveDate',
        width: 120,
        cell: ({ row }) => <span className="tabular-nums">{formatDate(row.effectiveDate)}</span>,
      },
      {
        id: 'progress',
        header: 'Tiến độ nhân sự',
        accessorFn: (r) => `${r.appliedCount}/${r.createdActionCount}`,
        width: 160,
        cell: ({ row }) => (
          <div className="text-xs tabular-nums">
            <strong className="text-emerald-700 dark:text-emerald-400">{row.appliedCount}</strong>
            <span className="text-slate-500">/{row.createdActionCount} áp dụng</span>
            {row.pendingCount > 0 && (
              <span className="ml-1.5 text-amber-600 dark:text-amber-400">· {row.pendingCount} chờ</span>
            )}
          </div>
        ),
      },
      {
        id: 'estimatedPayrollDelta',
        header: 'Tác động quỹ lương',
        accessorFn: (r) => r.estimatedPayrollDelta ?? 0,
        align: 'right',
        width: 165,
        cell: ({ row }) =>
          row.estimatedPayrollDelta != null ? (
            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-100">
              {row.estimatedPayrollDelta >= 0 ? '+' : ''}
              {formatMoney(row.estimatedPayrollDelta)} ₫
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
      {
        id: 'legalEntityName',
        header: 'Pháp nhân',
        accessorKey: 'legalEntityName',
        width: 170,
        groupable: true,
      },
      {
        id: 'status',
        header: 'Trạng thái',
        accessorKey: 'status',
        width: 145,
        groupable: true,
        cell: ({ row }) => {
          const st = BATCH_STATUS_LABELS[row.status];
          return <StatusBadge status={row.status} label={st.label} tone={st.tone} size="sm" />;
        },
      },
      {
        id: '__actions',
        header: 'Thao tác',
        accessorFn: (b) => b.id,
        width: 110,
        minWidth: 100,
        pinned: isMobile ? false : 'right',
        sortable: false,
        filterable: false,
        hideable: false,
        cell: ({ row }) => (
          <div className="inline-flex items-center" onClick={(e) => e.stopPropagation()}>
            <Button
              size="xs"
              variant="outline"
              onClick={() => setSelectedBatchId(row.id)}
              title="Xem chi tiết đợt biến động"
              aria-label="Xem chi tiết"
            >
              <Eye className="mr-1 h-3.5 w-3.5" /> Chi tiết
            </Button>
          </div>
        ),
      },
    ],
    [isMobile]
  );

  const tabs: TabItem[] = [
    {
      id: 'assignments',
      label: 'Phân công',
      count: whTotal > 0 ? whTotal : undefined,
    },
    {
      id: 'batches',
      label: 'Đợt & QĐ tập thể',
      count: summary?.openBatches ? summary.openBatches : undefined,
    },
    {
      id: 'pending',
      label: 'Chờ phê duyệt',
      count: summary?.pendingActions ? summary.pendingActions : undefined,
    },
  ];

  const handleSortChange = (next: DataGridSortState) => {
    setWhQuery((f) => ({
      ...f,
      sortBy: next.field || 'EffectiveFrom',
      sortOrder: next.direction === 'asc' ? 'ASC' : 'DESC',
      page: 1,
    }));
  };

  const whShowGrid = !whLoading && !whIsError && whItems.length > 0;
  const batchShowGrid = !batchesLoading && !batchesIsError && batchItems.length > 0;

  const whToolbarLeft = (
    <>
    <ChoiceButtons
      size="sm"
      ariaLabel="Trạng thái hiệu lực"
      className="shrink-0"
      value={activeChipDef.id}
      onChange={(id) => {
        setQuickChip(id);
        setWhQuery((f) => ({ ...f, page: 1 }));
      }}
      options={VALIDITY_TABS.map((t) => ({ value: t.id, label: t.label }))}
    />

    <span role="separator" aria-orientation="vertical" className="hidden sm:block h-4 w-0 shrink-0 border-l border-slate-200 dark:border-slate-700" />

    <div className="w-40 shrink-0 max-sm:order-first md:w-44 xl:w-48 2xl:w-56">
      <SearchInput
        placeholder="Mã NV, tên, đơn vị, số QĐ..."
        value={searchText}
        onChange={(val) => setSearchText(val)}
        onClear={() => setSearchText('')}
        className="bg-slate-50/70 dark:bg-slate-800/50"
      />
    </div>

    <div className="hidden xl:block w-40 shrink-0">
      <OrgUnitTreeSelect
        size="sm"
        placeholder="Tất cả đơn vị"
        value={whQuery.orgUnitId ?? ''}
        legalEntityId={whQuery.legalEntityId || undefined}
        onChange={(id) =>
          setWhQuery((f) => ({
            ...f,
            orgUnitId: id || undefined,
            page: 1,
          }))
        }
        clearable
      />
    </div>
    </>
  );

  const whToolbarRight = (
    <div className="flex shrink-0 items-center gap-1">
      {hasWhFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={resetWhFilters}
          title="Xóa toàn bộ bộ lọc"
          aria-label="Xóa toàn bộ bộ lọc"
          className="shrink-0 gap-1 px-2 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Xóa lọc</span>
        </Button>
      )}
      <QuickFilterPopover
        query={{
          legalEntityId: whQuery.legalEntityId || '',
          orgUnitId: whQuery.orgUnitId || '',
          systemAction: whQuery.systemAction || '',
        }}
        storageKey="shd_filters_work_history_v1"
        matchCount={whTotal}
        className={
          !hasExtraWhFilter
            ? 'border-transparent bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            : undefined
        }
        onChange={(patch) =>
          setWhQuery((f) => ({
            ...f,
            ...('legalEntityId' in patch
              ? {
                  legalEntityId: patch.legalEntityId || undefined,
                  orgUnitId: patch.legalEntityId !== f.legalEntityId ? undefined : f.orgUnitId,
                }
              : {}),
            ...('orgUnitId' in patch ? { orgUnitId: patch.orgUnitId || undefined } : {}),
            ...('systemAction' in patch ? { systemAction: patch.systemAction || undefined } : {}),
            page: 1,
          }))
        }
        fields={[
          {
            id: 'legalEntityId',
            label: 'Pháp nhân',
            icon: Building2,
            options: legalEntities.map((le) => ({ value: le.id, label: le.name })),
          },
          {
            id: 'orgUnitId',
            label: 'Đơn vị / Phòng ban',
            icon: Layers,
            renderEditor: ({ state, onChange }) => (
              <div className="p-2">
                <OrgUnitTreeSelect
                  size="sm"
                  placeholder="Tất cả đơn vị"
                  value={String(state.orgUnitId || '')}
                  legalEntityId={whQuery.legalEntityId || undefined}
                  onChange={(id) => onChange({ orgUnitId: id || '' })}
                  clearable
                />
              </div>
            ),
          },
          {
            id: 'systemAction',
            label: 'Loại biến động',
            icon: ArrowRightLeft,
            options: Object.entries(SYSTEM_ACTION_LABELS).map(([k, v]) => ({ value: k, label: v })),
          },
        ]}
      />
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 shrink-0 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
        onClick={() => refetchWh()}
        disabled={whFetching}
        title="Làm mới dữ liệu"
        aria-label="Làm mới dữ liệu"
      >
        <RefreshCw className={`h-4 w-4 ${whFetching ? 'animate-spin' : ''}`} />
      </Button>
    </div>
  );

  const batchToolbarLeft = (
    <>
    <div className="w-44 shrink-0 sm:w-56">
      <SearchInput
        placeholder="Mã đợt, tiêu đề, số QĐ tập thể..."
        value={batchSearch}
        onChange={(val) => setBatchSearch(val)}
        onClear={() => setBatchSearch('')}
      />
    </div>
    <div className="w-40 shrink-0">
      <CustomSelect
        size="sm"
        value={batchModeFilter}
        ariaLabel="Hình thức đợt biến động"
        onChange={(v) => setBatchQuery((f) => ({ ...f, bmode: String(v || '') || undefined, bpage: 1 }))}
        options={[
          { value: '', label: 'Mọi hình thức' },
          { value: 'BulkSelection', label: 'Chọn danh sách' },
          { value: 'OrgRestructuring', label: 'Tái cơ cấu đơn vị' },
          { value: 'ExcelMatrix', label: 'Excel ma trận' },
        ]}
      />
    </div>
    <div className="w-40 shrink-0">
      <CustomSelect
        size="sm"
        value={batchStatus}
        ariaLabel="Trạng thái đợt biến động"
        onChange={(v) => setBatchQuery((f) => ({ ...f, bstatus: String(v || '') || undefined, bpage: 1 }))}
        options={[
          { value: '', label: 'Mọi trạng thái' },
          { value: 'Submitted', label: 'Chờ duyệt' },
          { value: 'Applied', label: 'Đã áp dụng' },
          { value: 'PartiallyApplied', label: 'Áp dụng một phần' },
          { value: 'Rejected', label: 'Bị trả lại' },
          { value: 'Cancelled', label: 'Đã rút lại' },
        ]}
      />
    </div>
    </>
  );

  const batchToolbarRight = (
    <Button
      variant="ghost"
      size="icon"
      className="h-8 w-8 shrink-0 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
      onClick={() => refetchBatches()}
      disabled={batchesFetching}
      title="Làm mới dữ liệu"
      aria-label="Làm mới dữ liệu"
    >
      <RefreshCw className={`h-4 w-4 ${batchesFetching ? 'animate-spin' : ''}`} />
    </Button>
  );

  return (
    <PageContainer
      compact
      title="Quá trình công tác"
      subtitle="Quản trị quá trình công tác, điều động, bổ nhiệm hàng loạt, tái cơ cấu đơn vị và quyết định tập thể."
      breadcrumbs={[
        { label: 'Trang chủ', href: '/' },
        { label: 'Nhân sự (HRM)', href: '/hrm' },
        { label: 'Quá trình công tác' },
      ]}
      headerMeta={
        <span className="whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">
          {activeTab === 'batches'
            ? `${batchTotal.toLocaleString('vi-VN')} đợt`
            : activeTab === 'pending'
              ? `${(summary?.pendingActions ?? 0).toLocaleString('vi-VN')} chờ duyệt`
              : `${whTotal.toLocaleString('vi-VN')} phân công`}
        </span>
      }
      actions={
        <div className="flex w-full min-w-0 flex-nowrap items-center gap-1.5 lg:w-auto">
          {/* Chuyển màn nằm ở cụm actions của header (Quy tắc 2 hàng); 1024–1280px tự cuộn ngang trong thanh tab */}
          <div className="min-w-0 flex-1 lg:max-w-[calc(100vw-740px)] lg:flex-none">
            <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} showDropdown={false} size="sm" className="!border-b-0" />
          </div>
          <Button
            variant={showKpi ? 'secondary' : 'outline'}
            size="sm"
            className="shrink-0"
            onClick={toggleKpi}
            title="Hiện / Ẩn chỉ số tổng quan"
            aria-label="Hiện / Ẩn chỉ số tổng quan"
          >
            <BarChart3 className="h-3.5 w-3.5 2xl:mr-1.5" />
            <span className="hidden 2xl:inline">Chỉ số</span>
          </Button>
          <Can permission="hrm.action.export">
            <Button
              variant="outline"
              size="sm"
              className="shrink-0"
              title="Xuất Excel quá trình công tác"
              aria-label="Xuất Excel quá trình công tác"
              onClick={() =>
                hrActionBulkService
                  .exportWorkHistoryExcel(effectiveWhQuery)
                  .catch((err) => toast.error(err?.message || 'Không xuất được tệp Excel.'))
              }
            >
              <Download className="h-3.5 w-3.5 2xl:mr-1.5" />
              <span className="hidden 2xl:inline">Xuất Excel</span>
            </Button>
          </Can>
          <Can permission="hrm.action.create">
            <>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                title="Tái cơ cấu / Sáp nhập đơn vị"
                aria-label="Tái cơ cấu / Sáp nhập đơn vị"
                onClick={() => setBulkDrawer({ open: true, mode: 'OrgRestructuring', systemAction: 'TRANSFER' })}
              >
                <Building2 className="h-3.5 w-3.5 2xl:mr-1.5" />
                <span className="hidden 2xl:inline">Tái cơ cấu đơn vị</span>
              </Button>
              <Button
                size="sm"
                className="shrink-0"
                title="Tạo biến động hàng loạt"
                onClick={() => setBulkDrawer({ open: true, mode: 'BulkSelection' })}
              >
                <Plus className="h-3.5 w-3.5 sm:mr-1" />
                <span className="hidden xl:inline">Tạo biến động hàng loạt</span>
                <span className="hidden sm:inline xl:hidden">Hàng loạt</span>
              </Button>
            </>
          </Can>
        </div>
      }
    >
      <div className="space-y-3">
        {/* KPI Strip — collapsed by default (Rule 25 §4) */}
        {showKpi && summaryIsError && (
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <QueryErrorState compact error={summaryError} onRetry={() => refetchSummary()} title="Không tải được chỉ số tổng quan" />
          </div>
        )}
        {showKpi && summary && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="Vị trí chính đang giữ"
              value={summary.activePrimaryAssignments.toLocaleString('vi-VN')}
              icon={<Users className="h-4 w-4" />}
              color="blue"
              onClick={() => {
                setActiveTab('assignments');
                setQuickChip('active');
              }}
            />
            <StatCard
              label="Đang kiêm nhiệm"
              value={summary.activeConcurrentAssignments.toLocaleString('vi-VN')}
              icon={<Briefcase className="h-4 w-4" />}
              color="purple"
              isZeroMuted={summary.activeConcurrentAssignments === 0}
              onClick={() => {
                setActiveTab('assignments');
                setQuickChip('concurrent');
              }}
            />
            <StatCard
              label="Biến động áp dụng trong tháng"
              value={summary.appliedActionsThisMonth.toLocaleString('vi-VN')}
              icon={<ArrowRightLeft className="h-4 w-4" />}
              color="green"
            />
            <StatCard
              label="Quyết định chờ duyệt"
              value={summary.pendingActions.toLocaleString('vi-VN')}
              icon={<Clock className="h-4 w-4" />}
              color={summary.pendingActions > 0 ? 'orange' : 'gray'}
              isZeroMuted={summary.pendingActions === 0}
              onClick={() => setActiveTab('pending')}
            />
          </div>
        )}

        {/* Workspace chính */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          {activeTab === 'assignments' && (
            <>
              {/* Hàng 2: một thanh công cụ duy nhất (Quy tắc 2 hàng). Khi có lưới, bộ lọc trang nằm trong toolbar của lưới
                  (toolbarExtraLeft/Right) để không sinh hàng thứ 3; khi đang tải / lỗi / trống thì hiện thanh riêng. */}
              {!whShowGrid && (
                <div
                  role="toolbar"
                  aria-label="Bộ lọc quá trình công tác"
                  className="flex min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 py-2 short:py-1.5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none py-0.5">{whToolbarLeft}</div>
                  <div className="flex shrink-0 items-center border-l border-slate-100 pl-2 dark:border-slate-800">{whToolbarRight}</div>
                </div>
              )}

              {whLoading ? (
                <TableSkeleton rows={10} cols={7} />
              ) : whIsError ? (
                <QueryErrorState error={whError} onRetry={() => refetchWh()} title="Không tải được quá trình công tác" />
              ) : whItems.length === 0 ? (
                <EmptyState
                  icon={<Briefcase className="h-6 w-6" />}
                  title={hasWhFilters ? 'Không tìm thấy quá trình công tác phù hợp' : 'Chưa có dữ liệu quá trình công tác'}
                  description={
                    hasWhFilters
                      ? 'Thử bỏ bớt bộ lọc hoặc chuyển trạng thái hiệu lực sang Tất cả.'
                      : 'Quá trình công tác được ghi nhận tự động khi tiếp nhận hoặc tạo biến động nhân sự.'
                  }
                  action={
                    hasWhFilters ? (
                      <Button variant="outline" size="sm" onClick={resetWhFilters}>
                        Xóa toàn bộ bộ lọc
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <>
                  <div
                    className={`flex flex-col ${
                      selectedEmployeesSeed.length > 0
                        ? 'min-h-[200px] max-h-[calc(100dvh-305px)] sm:max-h-[calc(100dvh-275px)] lg:max-h-[calc(100dvh-260px)] short:min-h-[185px] short:max-h-[calc(100dvh-238px)] short:lg:max-h-[calc(100dvh-206px)]'
                        : 'min-h-[210px] max-h-[calc(100dvh-260px)] sm:max-h-[calc(100dvh-230px)] lg:max-h-[calc(100dvh-215px)] short:min-h-[195px] short:max-h-[calc(100dvh-195px)] short:lg:max-h-[calc(100dvh-162px)]'
                    }`}
                  >
                    <BaseDataGrid<WorkHistoryItem>
                      toolbarExtraLeft={whToolbarLeft}
                      toolbarExtraRight={whToolbarRight}
                      data={whItems}
                      columns={assignmentColumns}
                      keyExtractor={(r) => r.id}
                      gridStorageKey="hrm_work_history_assignments"
                      selectable
                      selectedIds={selectedAssignmentIds}
                      onSelectionChange={setSelectedAssignmentIds}
                      showStt
                      showColumnLetters
                      enableExcelMode
                      enableColumnResizing
                      enableColumnReordering
                      enableConditionalFormatting
                      enableToolbar
                      hideToolbarSearch
                      enableFooter
                      enablePagination={false}
                      sortState={{
                        field: whQuery.sortBy || 'EffectiveFrom',
                        direction: whQuery.sortOrder === 'ASC' ? 'asc' : 'desc',
                      }}
                      onSortChange={handleSortChange}
                      groupOptions={[
                        { key: 'orgUnitName', label: 'Đơn vị / Phòng ban' },
                        { key: 'legalEntityName', label: 'Pháp nhân' },
                        { key: 'isPrimary', label: 'Loại phân công' },
                        { key: 'validityStatus', label: 'Trạng thái' },
                      ]}
                      onRowClick={(r) => setDetailItem(r)}
                      onRowDoubleClick={(r) => setDetailItem(r)}
                    />
                  </div>
                  <HrmBulkActionToolbar
                    selectedCount={selectedEmployeesSeed.length}
                    onClear={() => setSelectedAssignmentIds([])}
                    onQuickAction={(sa) =>
                      setBulkDrawer({
                        open: true,
                        mode: 'BulkSelection',
                        systemAction: sa,
                      })
                    }
                    onDownloadExcelTemplate={() =>
                      hrActionBulkService
                        .downloadExcelTemplate({
                          employeeIds: selectedEmployeesSeed.map((e) => e.id),
                          legalEntityId: whQuery.legalEntityId,
                        })
                        .catch((err) => toast.error(err?.message || 'Không tải được file mẫu Excel.'))
                    }
                  />
                  <ServerPagination
                    page={whPaged?.page ?? 1}
                    pageSize={whPaged?.pageSize ?? 25}
                    totalItems={whTotal}
                    isFetching={whFetching}
                    itemLabel="phân công"
                    onPageChange={(page) => setWhQuery((f) => ({ ...f, page }))}
                    onPageSizeChange={(pageSize) => setWhQuery((f) => ({ ...f, pageSize, page: 1 }))}
                  />
                </>
              )}
            </>
          )}

          {activeTab === 'batches' && (
            <>
              {!batchShowGrid && (
                <div
                  role="toolbar"
                  aria-label="Bộ lọc đợt biến động"
                  className="flex min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 py-2 short:py-1.5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none py-0.5">{batchToolbarLeft}</div>
                  {batchToolbarRight}
                </div>
              )}

              {batchesLoading ? (
                <TableSkeleton rows={8} cols={7} />
              ) : batchesIsError ? (
                <QueryErrorState error={batchesError} onRetry={() => refetchBatches()} title="Không tải được danh sách đợt biến động" />
              ) : batchItems.length === 0 ? (
                <EmptyState
                  icon={<FileSignature className="h-6 w-6" />}
                  title="Chưa có đợt biến động hàng loạt nào"
                  description="Tạo đợt điều chuyển, thăng chức hàng loạt, tái cơ cấu hoặc nhập từ Excel ma trận để theo dõi tại đây."
                  action={
                    <Can permission="hrm.action.create">
                      <Button size="sm" onClick={() => setBulkDrawer({ open: true, mode: 'BulkSelection' })}>
                        <Plus className="mr-1.5 h-4 w-4" /> Tạo đợt biến động đầu tiên
                      </Button>
                    </Can>
                  }
                />
              ) : (
                <>
                  <div className="flex flex-col min-h-[210px] max-h-[calc(100dvh-260px)] sm:max-h-[calc(100dvh-230px)] lg:max-h-[calc(100dvh-215px)] short:min-h-[195px] short:max-h-[calc(100dvh-195px)] short:lg:max-h-[calc(100dvh-162px)]">
                    <BaseDataGrid<HrActionBatchListItem>
                      toolbarExtraLeft={batchToolbarLeft}
                      toolbarExtraRight={batchToolbarRight}
                      data={batchItems}
                      columns={batchColumns}
                      keyExtractor={(b) => b.id}
                      gridStorageKey="hrm_work_history_batches"
                      showStt
                      showColumnLetters
                      enableExcelMode
                      enableColumnResizing
                      enableColumnReordering
                      enableConditionalFormatting
                      enableToolbar
                      hideToolbarSearch
                      enableFooter
                      enablePagination={false}
                      onRowClick={(b) => setSelectedBatchId(b.id)}
                      onRowDoubleClick={(b) => setSelectedBatchId(b.id)}
                    />
                  </div>
                  <ServerPagination
                    page={batchesPaged?.page ?? 1}
                    pageSize={batchesPaged?.pageSize ?? 20}
                    totalItems={batchTotal}
                    isFetching={batchesFetching}
                    itemLabel="đợt biến động"
                    onPageChange={(bpage) => setBatchQuery((f) => ({ ...f, bpage }))}
                    onPageSizeChange={(bsize) => setBatchQuery((f) => ({ ...f, bsize, bpage: 1 }))}
                  />
                </>
              )}
            </>
          )}

          {activeTab === 'pending' && (
            <div className="p-4">
              <PendingHrActionsPanel />
            </div>
          )}
        </div>
      </div>

      {/* Ngăn kéo xem chi tiết dòng Quá trình công tác */}
      <WorkHistoryDetailDrawer
        item={detailItem}
        onClose={() => setDetailItem(null)}
        onRecordNew={(employeeId) =>
          setRecordState({ employeeId, target: detailItem?.employeeId === employeeId ? targetOf(detailItem) : undefined })
        }
        onCorrectAction={(employeeId, timelineItem) =>
          setRecordState({ employeeId, correction: timelineItem, target: detailItem?.employeeId === employeeId ? targetOf(detailItem) : undefined })
        }
        onOpenBatch={(batchId) => {
          setActiveTab('batches');
          setSelectedBatchId(batchId);
        }}
      />

      {/* Drawer tạo / đính chính biến động đơn lẻ */}
      {recordState && (
        <RecordChangeDrawer
          isOpen
          employeeId={recordState.employeeId}
          correction={recordState.correction}
          onClose={() => {
            setRecordState(null);
            invalidateEmployeeViews(queryClient);
          }}
          onTerminate={canTerminate && recordState.target ? () => setTerminateFor(recordState.target ?? null) : undefined}
        />
      )}

      {/* Nghỉ việc trực tiếp từ thẻ "Nghỉ việc" của ngăn Ghi nhận thay đổi (FLOW-04) */}
      {terminateFor && (
        <TerminateEmploymentModal
          isOpen
          employeeId={terminateFor.employeeId}
          employmentId={terminateFor.employmentId}
          fullName={terminateFor.fullName}
          onClose={() => {
            setTerminateFor(null);
            invalidateEmployeeViews(queryClient);
          }}
        />
      )}

      {/* Drawer Wizard tạo biến động hàng loạt / Tái cơ cấu / Excel */}
      <BulkActionDrawer
        isOpen={bulkDrawer.open}
        onClose={() => setBulkDrawer((prev) => ({ ...prev, open: false }))}
        initialMode={bulkDrawer.mode}
        initialSystemAction={bulkDrawer.systemAction}
        initialEmployees={selectedEmployeesSeed}
        onCreated={(res) => {
          setSelectedAssignmentIds([]);
          setActiveTab('batches');
          setSelectedBatchId(res.batchId);
        }}
      />

      {/* Drawer chi tiết Đợt & In QĐ tập thể */}
      <BatchDetailDrawer batchId={selectedBatchId} onClose={() => setSelectedBatchId(null)} />
    </PageContainer>
  );
};
