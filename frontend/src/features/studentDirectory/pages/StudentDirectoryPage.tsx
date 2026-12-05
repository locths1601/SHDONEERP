import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Plus,
  Table2,
  Copy,
  FileSpreadsheet,
  RefreshCw,
  Building2,
  Grid3x3,
  BarChart3,
  LayoutGrid,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { CONTROL_HEIGHT } from '@/lib/controlSize';
import {
  PageContainer,
  Button,
  Can,
} from '@/components/common';
import { useAuthStore } from '../../../stores/authStore';
import { legalEntityService } from '../../organization/services/legalEntityService';
import {
  OnboardingTour,
  StudentVerificationBanner,
} from '../../reference-data-onboarding';
import {
  STUDENT_DIRECTORY_PERMISSIONS,
  StudentDirectoryFilterQuery,
  UserWorkspaceView,
  SaveUserWorkspaceViewRequest,
  WorkspaceViewConfig,
} from '../types/studentDirectory';
import {
  STUDENT_DIRECTORY_QUERY_KEY,
  useStudentDirectoryPaged,
  useStudentDirectoryStats,
  useStudentOrgFilters,
  useWorkspaceViews,
  useCreateWorkspaceView,
  useUpdateWorkspaceView,
  useDeleteWorkspaceView,
  useBulkAssignSales,
  useBulkUpdateStatus,
  useBulkQualityCheck,
  useExportStudents,
} from '../hooks/useStudentDirectory';
import { studentDirectoryService } from '../services/studentDirectoryService';

// Enterprise Components
import { StudentKpiOverview } from '../components/StudentKpiOverview';
import {
  StudentOverviewDashboard,
  type OverviewDrillDownOptions,
} from '../components/StudentOverviewDashboard';
import {
  StudentSavedViewsBar,
  StudentSavedViewsRightControls,
  BuiltInViewType,
} from '../components/StudentSavedViewsBar';
import { SaveViewModal } from '../components/SaveViewModal';
import { StudentFilterBar } from '../components/StudentFilterBar';
import { ColumnDefinitionItem } from '../components/ColumnConfigPopover';
import { StudentEnterpriseDataGrid } from '../components/StudentEnterpriseDataGrid';
import { StudentCardProfileGrid } from '../components/StudentCardProfileGrid';
import { StudentBulkActionToolbar } from '../components/StudentBulkActionToolbar';
import {
  BulkAssignSalesModal,
  BulkQualityResultModal,
  BulkUpdateStatusModal,
} from '../components/StudentBulkModals';
import { BulkApplyChecklistModal } from '../../studentChecklist/components/BulkApplyChecklistModal';
import { BulkMilestoneModal } from '../../studentChecklist/components/BulkMilestoneModal';
import { useDossierFunnel } from '../../studentChecklist/components/DossierFunnelPanel';
import { StudentQuickViewDrawer } from '../components/StudentQuickViewDrawer';
import { StudentDuplicatesModal } from '../components/StudentDuplicatesModal';
import { StudentExportModal } from '../components/StudentExportModal';
import { StudentProfileDrawer } from '../components/StudentProfileDrawer';
import { StudentQuickEntryGrid } from '../components/StudentQuickEntryGrid';
import { StudentGridEditor } from '../components/StudentGridEditor';

type StudentDirectoryView = 'overview' | 'list' | 'cards' | 'quick-entry' | 'grid-edit';

/** Các khoá bộ lọc chi tiết danh sách (khi điều hướng kèm bộ lọc từ Dashboard/KPI sẽ mở thẳng bảng danh sách). */
const LIST_DRILLDOWN_FILTER_KEYS = [
  'searchTerm',
  'status',
  'gender',
  'ageMin',
  'ageMax',
  'salesOwnerEmployeeId',
  'hasSalesOwner',
  'dataQualityFilter',
  'processingStaffEmployeeId',
  'hasProcessingStaff',
  'trainingStatusItemId',
  'dossierMilestoneItemId',
  'intakeTermItemId',
  'targetSchoolItemId',
  'visaResult',
  'createdFrom',
  'createdTo',
] as const;

export function resolveInitialStudentDirectoryView(searchParams: URLSearchParams): StudentDirectoryView {
  const v = searchParams.get('view') as StudentDirectoryView | null;
  if (v === 'list' || v === 'cards' || v === 'quick-entry' || v === 'overview') return v;

  const hasDrilldownFilter = LIST_DRILLDOWN_FILTER_KEYS.some((key) => searchParams.has(key));
  const sortBy = searchParams.get('sortBy');
  const hasCustomSort = Boolean(sortBy && sortBy !== 'FullName');
  if (hasDrilldownFilter || hasCustomSort) return 'list';

  // Mặc định khi vào màn hình "Danh sách học viên" (/students): thẻ "Tổng quan".
  return 'overview';
}

/** Các khoá bộ lọc được đồng bộ lên query string. */
const URL_FILTER_KEYS = [
  'searchTerm',
  'status',
  'legalEntityId',
  'businessUnitId',
  'branchId',
  'gender',
  'ageMin',
  'ageMax',
  'salesOwnerEmployeeId',
  'hasSalesOwner',
  'dataQualityFilter',
  'processingStaffEmployeeId',
  'hasProcessingStaff',
  'trainingStatusItemId',
  'dossierMilestoneItemId',
  'intakeTermItemId',
  'targetSchoolItemId',
  'visaResult',
  'createdFrom',
  'createdTo',
  'pageNumber',
  'pageSize',
  'sortBy',
  'sortOrder',
] as const satisfies readonly (keyof StudentDirectoryFilterQuery)[];

const INITIAL_COLUMNS: ColumnDefinitionItem[] = [
  { key: 'code', label: 'Mã học viên', visible: true, canHide: false },
  { key: 'fullName', label: 'Học viên & Liên hệ', visible: true, canHide: false },
  { key: 'quality', label: 'Tiến độ hồ sơ', visible: true },
  // Giới tính đã hiển thị ngay trong ô "Học viên" => cột riêng ẩn mặc định.
  { key: 'gender', label: 'Giới tính', visible: false },
  { key: 'orgScope', label: 'Pháp nhân & Cơ sở', visible: true },
  { key: 'salesOwner', label: 'Sales phụ trách', visible: true },
  { key: 'processingStaff', label: 'Cán bộ xử lý', visible: true },
  { key: 'tracking', label: 'Trạng thái & Mốc hồ sơ', visible: true },
  { key: 'planning', label: 'Trường · Kỳ · Visa', visible: true },
  // Thông tin hồ sơ dạng cột riêng (mỗi trường một cột, như bảng Excel SHD).
  { key: 'dob', label: 'Ngày sinh', visible: true },
  { key: 'email', label: 'Email', visible: true },
  { key: 'educationLevel', label: 'Trình độ', visible: true },
  { key: 'degree', label: 'Bằng cấp', visible: false },
  { key: 'province', label: 'Tỉnh/TP thường trú', visible: true },
  { key: 'lastContact', label: 'Liên hệ gần nhất', visible: true },
  { key: 'enrollment', label: 'Ngày nhập học', visible: true },
  { key: 'intake', label: 'Kỳ nhập học', visible: false },
  { key: 'targetSchool', label: 'Trường du học', visible: false },
  { key: 'expectedDeparture', label: 'Tháng bay dự kiến', visible: true },
  { key: 'visa', label: 'Kết quả visa', visible: false },
  { key: 'departure', label: 'Ngày bay', visible: false },
  { key: 'passportExpiry', label: 'Hộ chiếu hết hạn', visible: false },
  { key: 'absentDays', label: 'Số buổi nghỉ C3', visible: false },
  { key: 'completeness', label: 'Điểm đầy đủ dữ liệu', visible: false },
  { key: 'createdAt', label: 'Ngày tạo', visible: false },
  { key: 'status', label: 'Trạng thái', visible: true },
  { key: 'updatedAt', label: 'Cập nhật gần nhất', visible: true },
];

/** Cột phụ ẩn mặc định trên màn hình < 1600px để các cột tiến độ hồ sơ không bị đẩy khuất (vẫn bật lại được ở "Hiển thị"). */
const NARROW_HIDDEN_COLUMNS = ['gender', 'orgScope', 'updatedAt', 'province', 'expectedDeparture'];
const getDefaultColumns = (): ColumnDefinitionItem[] =>
  typeof window !== 'undefined' && window.innerWidth < 1600
    ? INITIAL_COLUMNS.map((c) => (NARROW_HIDDEN_COLUMNS.includes(c.key) ? { ...c, visible: false } : c))
    : INITIAL_COLUMNS;

export const StudentDirectoryPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { partyId: routePartyId } = useParams<{ partyId?: string }>();
  const hasPermission = useAuthStore((state) => state.hasPermission);

  const canManage = hasPermission(STUDENT_DIRECTORY_PERMISSIONS.manage);
  const canExport = hasPermission(STUDENT_DIRECTORY_PERMISSIONS.export) || canManage;

  // Khối Tổng quan (KPI + phễu 13 mốc): mặc định thu gọn trên màn hình thấp để bảng có chỗ hiển thị.
  const [overviewOpen, setOverviewOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('student-directory.overview-open');
      if (saved !== null) return saved === '1';
    } catch {
      /* bỏ qua */
    }
    // Quy tắc 2 hàng: khối Tổng quan (KPI + phễu) thu gọn mặc định, người dùng tự mở.
    return false;
  });
  const toggleOverview = () =>
    setOverviewOpen((open) => {
      try {
        localStorage.setItem('student-directory.overview-open', open ? '0' : '1');
      } catch {
        /* bỏ qua */
      }
      return !open;
    });

  // View mode: mặc định vào thẻ "Tổng quan"; hỗ trợ ?view=overview | list | cards | quick-entry
  const [view, setView] = useState<StudentDirectoryView>(() =>
    resolveInitialStudentDirectoryView(searchParams)
  );
  /** Các hồ sơ đang mở trong chế độ "Sửa trên lưới". */
  const [gridEditPartyIds, setGridEditPartyIds] = useState<string[]>([]);

  // Filter State
  const [filters, setFilters] = useState<StudentDirectoryFilterQuery>(() => ({
    pageNumber: Number(searchParams.get('pageNumber') ?? 1),
    pageSize: Number(searchParams.get('pageSize') ?? 20),
    searchTerm: searchParams.get('searchTerm') ?? undefined,
    status: searchParams.get('status') ?? undefined,
    legalEntityId: searchParams.get('legalEntityId') ?? undefined,
    businessUnitId: searchParams.get('businessUnitId') ?? undefined,
    branchId: searchParams.get('branchId') ?? undefined,
    gender: searchParams.get('gender') ?? undefined,
    ageMin: searchParams.get('ageMin') ? Number(searchParams.get('ageMin')) : undefined,
    ageMax: searchParams.get('ageMax') ? Number(searchParams.get('ageMax')) : undefined,
    salesOwnerEmployeeId: searchParams.get('salesOwnerEmployeeId') ?? undefined,
    hasSalesOwner: searchParams.get('hasSalesOwner') !== null
      ? searchParams.get('hasSalesOwner') === 'true'
      : undefined,
    createdFrom: searchParams.get('createdFrom') ?? undefined,
    createdTo: searchParams.get('createdTo') ?? undefined,
    dataQualityFilter: searchParams.get('dataQualityFilter') ?? undefined,
    processingStaffEmployeeId: searchParams.get('processingStaffEmployeeId') ?? undefined,
    hasProcessingStaff: searchParams.get('hasProcessingStaff') !== null
      ? searchParams.get('hasProcessingStaff') === 'true'
      : undefined,
    trainingStatusItemId: searchParams.get('trainingStatusItemId') ?? undefined,
    dossierMilestoneItemId: searchParams.get('dossierMilestoneItemId') ?? undefined,
    intakeTermItemId: searchParams.get('intakeTermItemId') ?? undefined,
    targetSchoolItemId: searchParams.get('targetSchoolItemId') ?? undefined,
    visaResult: searchParams.get('visaResult') ?? undefined,
    sortBy: searchParams.get('sortBy') ?? 'FullName',
    sortOrder: (searchParams.get('sortOrder') as 'ASC' | 'DESC') ?? 'ASC',
  }));

  // Table Configuration State
  const [columns, setColumns] = useState<ColumnDefinitionItem[]>(getDefaultColumns);
  const [density, setDensity] = useState<'compact' | 'comfortable'>('comfortable');
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});

  // Selection State
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [isAllFilteredSelected, setIsAllFilteredSelected] = useState(false);

  // Saved Views State
  const [currentViewType, setCurrentViewType] = useState<BuiltInViewType>('all');
  const [activeCustomViewId, setActiveCustomViewId] = useState<string | null>(null);
  const [editingCustomView, setEditingCustomView] = useState<UserWorkspaceView | null>(null);

  // Modals & Drawers State
  const [isSaveViewModalOpen, setIsSaveViewModalOpen] = useState(false);
  const [isQuickViewOpen, setIsQuickViewOpen] = useState(false);
  const [quickViewPartyId, setQuickViewPartyId] = useState<string | null>(null);
  const [isProfileDrawerOpen, setIsProfileDrawerOpen] = useState(false);
  const [editingProfilePartyId, setEditingProfilePartyId] = useState<string | null>(null);
  const [isDuplicatesModalOpen, setIsDuplicatesModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isAssignSalesModalOpen, setIsAssignSalesModalOpen] = useState(false);
  const [isUpdateStatusModalOpen, setIsUpdateStatusModalOpen] = useState(false);
  const [isQualityResultModalOpen, setIsQualityResultModalOpen] = useState(false);
  const [isApplyChecklistOpen, setIsApplyChecklistOpen] = useState(false);
  const [isBulkMilestoneOpen, setIsBulkMilestoneOpen] = useState(false);

  // ------------------------------------------------------------------
  // Queries
  // ------------------------------------------------------------------

  const {
    data: pagedData,
    isLoading: isPagedLoading,
    isError: isPagedError,
    isPlaceholderData: isPagedStale,
    refetch: refetchPaged,
  } = useStudentDirectoryPaged(filters);

  /** Mở "Sửa trên lưới": các hồ sơ đang chọn, hoặc cả trang hiện tại nếu chưa chọn. */
  const openGridEdit = () => {
    const ids =
      selectedKeys.size > 0 && !isAllFilteredSelected
        ? Array.from(selectedKeys)
        : (pagedData?.items ?? []).map((i) => i.partyId);
    if (ids.length === 0) {
      toast.info('Chưa có hồ sơ nào trên trang để sửa.');
      return;
    }
    setGridEditPartyIds(ids);
    setView('grid-edit');
  };

  const { data: stats, isLoading: isStatsLoading, isError: isStatsError, refetch: refetchStats } =
    useStudentDirectoryStats(filters);

  const { data: orgFilters } = useStudentOrgFilters();

  const { data: userViews = [] } = useWorkspaceViews();

  const { data: salesStaff = [] } = useQuery({
    queryKey: ['student-directory', 'staff-lookup-sales'],
    queryFn: () => studentDirectoryService.lookupStaff({ isSalesman: true }),
    staleTime: 1000 * 60 * 5,
  });

  // Cán bộ xử lý hồ sơ: toàn bộ nhân sự đang làm việc (không giới hạn Sales)
  const { data: processingStaff = [] } = useQuery({
    queryKey: ['student-directory', 'staff-lookup-all'],
    queryFn: () => studentDirectoryService.lookupStaff({}),
    staleTime: 1000 * 60 * 5,
  });

  // Legal Entity lookup for quick entry
  const legalEntityQuery = useQuery({
    queryKey: ['student-directory', 'legal-entity-lookup'],
    queryFn: () => legalEntityService.getLookup(),
    staleTime: 1000 * 60 * 5,
  });

  const legalEntityOptions = useMemo(
    () =>
      (legalEntityQuery.data ?? []).map((item) => ({
        value: item.id,
        label: item.name,
        sublabel: item.code,
      })),
    [legalEntityQuery.data]
  );

  const [quickEntryLegalEntityId, setQuickEntryLegalEntityId] = useState<string>(
    filters.legalEntityId || ''
  );

  useEffect(() => {
    if (filters.legalEntityId) {
      setQuickEntryLegalEntityId(filters.legalEntityId);
    } else if (!quickEntryLegalEntityId && legalEntityOptions.length > 0) {
      setQuickEntryLegalEntityId(String(legalEntityOptions[0].value));
    }
  }, [filters.legalEntityId, quickEntryLegalEntityId, legalEntityOptions]);

  // ------------------------------------------------------------------
  // Mutations
  // ------------------------------------------------------------------

  const createViewMutation = useCreateWorkspaceView();
  const updateViewMutation = useUpdateWorkspaceView();
  const deleteViewMutation = useDeleteWorkspaceView();
  const bulkAssignSalesMutation = useBulkAssignSales();
  const bulkUpdateStatusMutation = useBulkUpdateStatus();
  const bulkQualityCheckMutation = useBulkQualityCheck();
  const exportStudentsMutation = useExportStudents();

  // ------------------------------------------------------------------
  // Sync URL State
  // ------------------------------------------------------------------

  const syncUrl = useCallback(
    (
      next: Partial<StudentDirectoryFilterQuery> & { view?: StudentDirectoryView },
      options?: { replaceFilters?: boolean }
    ) => {
      const params = new URLSearchParams(searchParams);

      const apply = (key: string, value: string | number | boolean | undefined) => {
        if (value === undefined || value === '' || (key === 'pageNumber' && value === 1)) {
          params.delete(key);
        } else {
          params.set(key, String(value));
        }
      };

      if (next.view !== undefined) apply('view', next.view);

      // replaceFilters = true: `next` là toàn bộ trạng thái bộ lọc -> khoá nào không có giá trị
      // phải bị xoá khỏi URL (nếu không, bộ lọc cũ sẽ quay lại khi tải lại trang).
      URL_FILTER_KEYS.forEach((key) => {
        const value = next[key] as string | number | boolean | undefined;
        if (options?.replaceFilters || value !== undefined) apply(key, value);
      });

      setSearchParams(params, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  // Bug fix: trước đây syncUrl (setSearchParams) chạy BÊN TRONG updater của setFilters → React gọi updater
  // trong lúc render StudentDirectoryPage → cảnh báo "Cannot update BrowserRouter while rendering".
  // Giữ updater thuần: tính merged từ ref (luôn là bộ lọc mới nhất, kể cả khi gọi liên tiếp) rồi sync URL bên ngoài.
  const latestFiltersRef = useRef(filters);
  latestFiltersRef.current = filters;
  const handleFilterChange = (newFilters: Partial<StudentDirectoryFilterQuery>) => {
    const merged = { ...latestFiltersRef.current, ...newFilters };
    latestFiltersRef.current = merged;
    setFilters(merged);
    syncUrl(merged, { replaceFilters: true });
    // Selection resets on filter change
    setSelectedKeys(new Set());
    setIsAllFilteredSelected(false);
  };

  const handleResetFilters = () => {
    const defaultFilters: StudentDirectoryFilterQuery = {
      pageNumber: 1,
      pageSize: filters.pageSize || 20,
      sortBy: 'FullName',
      sortOrder: 'ASC',
    };
    setFilters(defaultFilters);
    setCurrentViewType('all');
    setActiveCustomViewId(null);
    setSelectedKeys(new Set());
    setIsAllFilteredSelected(false);
    syncUrl(defaultFilters, { replaceFilters: true });
  };

  const hasActiveDirectoryFilters = Boolean(
    filters.searchTerm ||
    filters.status ||
    filters.legalEntityId ||
    filters.businessUnitId ||
    filters.branchId ||
    filters.gender ||
    filters.ageMin !== undefined ||
    filters.ageMax !== undefined ||
    filters.salesOwnerEmployeeId ||
    filters.hasSalesOwner !== undefined ||
    filters.createdFrom ||
    filters.createdTo ||
    filters.updatedFrom ||
    filters.updatedTo ||
    filters.dataQualityFilter ||
    filters.processingStaffEmployeeId ||
    filters.hasProcessingStaff !== undefined ||
    filters.trainingStatusItemId ||
    filters.dossierMilestoneItemId ||
    filters.intakeTermItemId ||
    filters.targetSchoolItemId ||
    filters.visaResult ||
    currentViewType !== 'all' ||
    activeCustomViewId
  );

  /** Điều hướng từ màn hình Tổng quan Dashboard vào Bảng danh sách kèm bộ lọc (nếu có). */
  const handleNavigateFromOverview = (options?: OverviewDrillDownOptions) => {
    const nextFilters: StudentDirectoryFilterQuery = {
      pageNumber: 1,
      pageSize: filters.pageSize || 20,
      sortBy: filters.sortBy || 'FullName',
      sortOrder: filters.sortOrder || 'ASC',
      legalEntityId: filters.legalEntityId,
      businessUnitId: filters.businessUnitId,
      branchId: filters.branchId,
      ...(options?.filters ?? {}),
    };
    setFilters(nextFilters);
    setCurrentViewType(options?.builtInView ?? (options?.filters ? 'custom' : 'all'));
    setActiveCustomViewId(null);
    setSelectedKeys(new Set());
    setIsAllFilteredSelected(false);
    setView('list');
    syncUrl({ ...nextFilters, view: 'list' }, { replaceFilters: true });
  };

  // Deep-link `/students/:partyId`
  useEffect(() => {
    if (routePartyId) {
      setQuickViewPartyId(routePartyId);
      setIsQuickViewOpen(true);
    }
  }, [routePartyId]);

  // ------------------------------------------------------------------
  // Selection Handlers
  // ------------------------------------------------------------------

  const handleToggleSelect = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      setIsAllFilteredSelected(false);
      return next;
    });
  };

  const handleToggleSelectAllPage = () => {
    const pageItems = pagedData?.items || [];
    const allSelected = pageItems.length > 0 && pageItems.every((item) => selectedKeys.has(item.partyId));

    if (allSelected) {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        pageItems.forEach((item) => next.delete(item.partyId));
        return next;
      });
      setIsAllFilteredSelected(false);
    } else {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        pageItems.forEach((item) => next.add(item.partyId));
        return next;
      });
    }
  };

  const handleSelectAllFiltered = () => {
    setIsAllFilteredSelected(true);
  };

  const handleClearSelection = () => {
    setSelectedKeys(new Set());
    setIsAllFilteredSelected(false);
  };

  // ------------------------------------------------------------------
  // Saved Views Handlers
  // ------------------------------------------------------------------

  const handleSelectBuiltInView = (type: BuiltInViewType) => {
    setCurrentViewType(type);
    setActiveCustomViewId(null);

    const baseFilters: Partial<StudentDirectoryFilterQuery> = {
      pageNumber: 1,
      dataQualityFilter: undefined,
      hasSalesOwner: undefined,
      hasProcessingStaff: undefined,
      createdFrom: undefined,
      createdTo: undefined,
    };

    if (type === 'all') {
      handleFilterChange(baseFilters);
    } else if (type === 'incomplete') {
      handleFilterChange({ ...baseFilters, dataQualityFilter: 'Incomplete' });
    } else if (type === 'duplicates') {
      handleFilterChange({ ...baseFilters, dataQualityFilter: 'SuspectedDuplicate' });
    } else if (type === 'unassigned_sales') {
      handleFilterChange({ ...baseFilters, hasSalesOwner: false });
    } else if (type === 'anomalies') {
      handleFilterChange({ ...baseFilters, dataQualityFilter: 'InvalidData' });
    } else if (type === 'dossier_overdue') {
      handleFilterChange({ ...baseFilters, dataQualityFilter: 'DossierOverdue' });
    } else if (type === 'due_soon') {
      handleFilterChange({ ...baseFilters, dataQualityFilter: 'DossierDueSoon' });
    } else if (type === 'expiring_soon') {
      handleFilterChange({ ...baseFilters, dataQualityFilter: 'DossierExpiringSoon' });
    } else if (type === 'docs_expired') {
      handleFilterChange({ ...baseFilters, dataQualityFilter: 'DossierDocsExpired' });
    } else if (type === 'no_processing_staff') {
      handleFilterChange({ ...baseFilters, hasProcessingStaff: false });
    } else if (type === 'no_checklist') {
      handleFilterChange({ ...baseFilters, dataQualityFilter: 'DossierNoChecklist' });
    } else if (type === 'new_30_days') {
      const date30DaysAgo = new Date();
      date30DaysAgo.setDate(date30DaysAgo.getDate() - 30);
      handleFilterChange({
        ...baseFilters,
        createdFrom: date30DaysAgo.toISOString().slice(0, 10),
      });
    }
  };

  const handleSelectCustomView = (view: UserWorkspaceView) => {
    setCurrentViewType('custom');
    setActiveCustomViewId(view.id);

    try {
      const config = JSON.parse(view.configJson || '{}') as WorkspaceViewConfig;
      handleFilterChange({
        ...(config.filters ?? {}),
        ...(config.sortBy ? { sortBy: config.sortBy, sortOrder: config.sortOrder } : {}),
        ...(config.pageSize ? { pageSize: config.pageSize } : {}),
        pageNumber: 1,
      });

      const parsedCols = config.visibleColumns;
      if (parsedCols) {
        setColumns((prev) =>
          prev.map((c) => ({
            ...c,
            visible: parsedCols[c.key] !== undefined ? parsedCols[c.key] : c.visible,
          }))
        );
      }
      if (config.density) {
        setDensity(config.density);
      }
    } catch {
      // ignore JSON parse error
    }
  };

  const handleSaveCustomView = async (payload: SaveUserWorkspaceViewRequest) => {
    if (editingCustomView) {
      await updateViewMutation.mutateAsync({ id: editingCustomView.id, payload });
      setEditingCustomView(null);
    } else {
      const created = await createViewMutation.mutateAsync(payload);
      setActiveCustomViewId(created.id);
      setCurrentViewType('custom');
    }
  };

  // ------------------------------------------------------------------
  // Column Configuration Handlers
  // ------------------------------------------------------------------

  const handleToggleColumn = (key: string) => {
    setColumns((prev) =>
      prev.map((c) => (c.key === key && c.canHide !== false ? { ...c, visible: !c.visible } : c))
    );
  };

  const handleResetColumnDefaults = () => {
    setColumns(getDefaultColumns());
    setDensity('comfortable');
    handleFilterChange({ pageSize: 20 });
  };

  const visibleColumnsMap = useMemo(() => {
    const map: Record<string, boolean> = {};
    columns.forEach((c) => {
      map[c.key] = c.visible;
    });
    return map;
  }, [columns]);

  // Compute current organizational scope label for the Smart Page Header badge
  const activeScopeLabel = useMemo(() => {
    const le = orgFilters?.legalEntities.find((l) => l.id === filters.legalEntityId);
    if (!le) return 'Toàn phạm vi được cấp quyền';
    const bu = orgFilters?.businessUnits.find((b) => b.id === filters.businessUnitId);
    const branch = orgFilters?.branches.find((b) => b.id === filters.branchId);
    const parts = [le.name];
    if (bu) parts.push(bu.name);
    if (branch) parts.push(branch.name);
    return parts.join(' › ');
  }, [orgFilters, filters.legalEntityId, filters.businessUnitId, filters.branchId]);

  // Cấu hình view hiện tại (bộ lọc, cột, sắp xếp, mật độ) để lưu thành Saved View.
  const currentViewConfigJson = useMemo(() => {
    const { pageNumber: _pageNumber, sortBy, sortOrder, pageSize, ...restFilters } = filters;
    const config: WorkspaceViewConfig = {
      filters: restFilters,
      visibleColumns: visibleColumnsMap,
      density,
      sortBy,
      sortOrder,
      pageSize,
    };
    return JSON.stringify(config);
  }, [filters, visibleColumnsMap, density]);

  // Auto-apply default user view on initial load when URL has no explicit query filters
  const [defaultViewApplied, setDefaultViewApplied] = useState(false);
  useEffect(() => {
    if (defaultViewApplied || userViews.length === 0) return;
    const hasExplicitParams =
      searchParams.has('searchTerm') ||
      searchParams.has('status') ||
      searchParams.has('legalEntityId') ||
      searchParams.has('gender') ||
      searchParams.has('dataQualityFilter') ||
      searchParams.has('salesOwnerEmployeeId');

    if (!hasExplicitParams) {
      const def = userViews.find((v) => v.isDefault);
      if (def) {
        handleSelectCustomView(def);
      }
    }
    setDefaultViewApplied(true);
  }, [userViews, defaultViewApplied]);

  // Số cảnh báo hồ sơ cho các tab chế độ xem (dùng chung cache với panel phễu).
  const dossierFunnel = useDossierFunnel(filters.legalEntityId, filters.businessUnitId, filters.branchId);


  // Bộ lọc tiến độ hồ sơ chỉ tính cho học viên đã áp checklist => khi rỗng cần nói rõ lý do, tránh hiểu nhầm là lỗi.
  const dossierEmptyState = useMemo(() => {
    const f = filters.dataQualityFilter;
    const messages: Record<string, string> = {
      DossierDueSoon: 'Chưa có học viên nào có hạn nộp hồ sơ trong 7 ngày tới.',
      DossierOverdue: 'Chưa có học viên nào có hồ sơ quá hạn.',
      DossierExpiringSoon: 'Chưa có giấy tờ hoặc hộ chiếu nào sắp hết hạn.',
      DossierDocsExpired: 'Không có giấy tờ nào hết hiệu lực ở học viên chưa có visa / chưa xuất cảnh.',
      DossierNeedsSupplement: 'Chưa có học viên nào có hồ sơ cần bổ sung.',
      DossierInProgress: 'Chưa có học viên nào đang xử lý hồ sơ.',
      DossierCompleted: 'Chưa có học viên nào hoàn tất hồ sơ.',
    };
    if (!f || !messages[f]) {
      // Rule 25 (QA 19/11/2026 — UX-04): phạm vi chưa có học viên nào => Empty state có CTA tạo mới,
      // không hiển thị "Không tìm thấy… / Xóa bộ lọc" như trường hợp đang lọc.
      if (stats && stats.totalStudents === 0) {
        return {
          title: 'Chưa có học viên nào',
          description: 'Bắt đầu bằng việc thêm hồ sơ học viên đầu tiên, hoặc nhập nhanh / nhập từ Excel.',
          action: canManage ? (
            <Button variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => { setEditingProfilePartyId(null); setIsProfileDrawerOpen(true); }}>
              Thêm học viên
            </Button>
          ) : undefined,
        };
      }
      return undefined;
    }
    const noChecklist = dossierFunnel.data?.summary?.noChecklistCount ?? 0;
    return {
      title: 'Không có học viên phù hợp',
      description:
        `${messages[f]} Hạn và tiến độ hồ sơ chỉ được tính cho học viên đã áp checklist` +
        (noChecklist > 0 ? ` — hiện còn ${noChecklist.toLocaleString('vi-VN')} học viên chưa áp checklist.` : '.'),
      action:
        noChecklist > 0 ? (
          <Button variant="secondary" size="sm" onClick={() => handleSelectBuiltInView('no_checklist')}>
            Xem học viên chưa áp checklist
          </Button>
        ) : undefined,
    };
  }, [filters.dataQualityFilter, dossierFunnel.data?.summary?.noChecklistCount, stats, canManage]);
  // Các chế độ hiển thị trên header (segmented control cỡ sm). Nhãn chữ: luôn hiện trên mobile (chỉ 2 chế độ),
  // ẩn ở sm → lg (chỉ icon + title + aria-label), hiện lại từ xl (Rule 25 §5 — nút phụ ẩn nhãn theo breakpoint).
  const viewModeOptions: Array<{
    id: StudentDirectoryView;
    icon: LucideIcon;
    label: React.ReactNode;
    ariaLabel: string;
    title: string;
    isActive: boolean;
    mobileHidden?: boolean;
    mobileActive?: boolean;
    onSelect: () => void;
  }> = [
    {
      id: 'overview',
      icon: BarChart3,
      label: <span className="sm:hidden xl:inline">Tổng quan</span>,
      ariaLabel: 'Tổng quan',
      title: 'Tổng quan KPI & phễu hồ sơ học viên',
      isActive: view === 'overview',
      onSelect: () => {
        setView('overview');
        syncUrl({ view: 'overview' });
      },
    },
    {
      id: 'list',
      icon: Table2,
      label: (
        <>
          <span className="sm:hidden">Danh sách</span>
          <span className="hidden xl:inline 2xl:hidden">Bảng</span>
          <span className="hidden 2xl:inline">Danh sách bảng</span>
        </>
      ),
      ariaLabel: 'Danh sách bảng',
      title: 'Xem danh sách học viên dạng bảng',
      isActive: view === 'list',
      // Trên mobile không có nút Thẻ: đang xem Thẻ thì nút Danh sách hiển thị như đang chọn.
      mobileActive: view === 'cards',
      onSelect: () => {
        setView('list');
        syncUrl({ view: 'list' });
      },
    },
    {
      id: 'cards',
      icon: LayoutGrid,
      label: (
        <>
          <span className="hidden xl:inline 2xl:hidden">Thẻ</span>
          <span className="hidden 2xl:inline">Thẻ hồ sơ</span>
        </>
      ),
      ariaLabel: 'Thẻ hồ sơ',
      title: 'Xem danh sách học viên dạng Thẻ Card Profile',
      isActive: view === 'cards',
      mobileHidden: true,
      onSelect: () => {
        setView('cards');
        syncUrl({ view: 'cards' });
      },
    },
    ...(canManage
      ? [
          {
            id: 'quick-entry' as const,
            icon: FileSpreadsheet,
            label: (
              <>
                <span className="hidden xl:inline 2xl:hidden">Nhập nhanh</span>
                <span className="hidden 2xl:inline">Nhập nhanh Excel</span>
              </>
            ),
            ariaLabel: 'Nhập nhanh Excel',
            title: 'Nhập nhanh nhiều học viên như Excel',
            isActive: view === 'quick-entry',
            mobileHidden: true,
            onSelect: () => {
              setView('quick-entry');
              syncUrl({ view: 'quick-entry' });
            },
          },
          {
            id: 'grid-edit' as const,
            icon: Grid3x3,
            label: (
              <span className="hidden xl:inline">
                Sửa trên lưới
                {view !== 'grid-edit' && selectedKeys.size > 0 && !isAllFilteredSelected ? ` (${selectedKeys.size})` : ''}
              </span>
            ),
            ariaLabel:
              view !== 'grid-edit' && selectedKeys.size > 0 && !isAllFilteredSelected
                ? `Sửa trên lưới (${selectedKeys.size} hồ sơ đang chọn)`
                : 'Sửa trên lưới',
            title: 'Sửa nhiều hồ sơ như Excel: các hồ sơ đang chọn, hoặc cả trang hiện tại nếu chưa chọn',
            isActive: view === 'grid-edit',
            mobileHidden: true,
            onSelect: openGridEdit,
          },
        ]
      : []),
  ];

  return (
    <PageContainer
      compact
      title="Quản lý học viên"
      breadcrumbs={[
        { label: 'Trang chủ', href: '/' },
        { label: 'Học viên' },
        { label: 'Quản lý học viên' },
      ]}
      headerMeta={
        <span
          className="hidden 2xl:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
          title="Phạm vi pháp nhân / đơn vị / cơ sở đang xem"
        >
          <Building2 className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
          <span className="truncate max-w-[200px] xl:max-w-[260px]">{activeScopeLabel}</span>
        </span>
      }
      subtitle="Hồ sơ, tiến độ xử lý và phân công học viên."
      actions={
        // Rule 25 §4/§5: cụm actions của header compact 1 hàng từ lg (lg:flex-nowrap); nút phụ ẩn nhãn theo breakpoint
        // (giữ icon + title + aria-label) thay vì xuống dòng.
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 sm:gap-2 min-w-0 max-w-full">
          {/* Segmented control chế độ hiển thị — cỡ sm (32px, lib/controlSize.ts). Tổng quan | Danh sách luôn hiện,
              Thẻ / Nhập nhanh / Sửa trên lưới ẩn dưới 640px. Phím ← → để chuyển chế độ. */}
          <div
            role="radiogroup"
            aria-label="Chế độ hiển thị danh bạ học viên"
            className={cn(
              'inline-flex items-stretch gap-0.5 p-0.5 rounded-md bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 shrink-0',
              CONTROL_HEIGHT.sm
            )}
            onKeyDown={(e) => {
              if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
              const radios = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')).filter(
                (el) => el.offsetParent !== null
              );
              const idx = radios.findIndex((el) => el === document.activeElement);
              if (idx < 0 || radios.length === 0) return;
              e.preventDefault();
              const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
              const next = radios[(idx + delta + radios.length) % radios.length];
              next.focus();
              next.click();
            }}
          >
            {viewModeOptions.map((opt) => {
              const checked = opt.isActive;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  aria-label={opt.ariaLabel}
                  tabIndex={checked ? 0 : -1}
                  data-tab-id={opt.id}
                  title={opt.title}
                  onClick={opt.onSelect}
                  className={cn(
                    'items-center gap-1 px-2 rounded text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40',
                    opt.mobileHidden ? 'hidden sm:inline-flex' : 'inline-flex',
                    checked
                      ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-2xs'
                      : opt.mobileActive
                        ? 'max-sm:bg-white max-sm:dark:bg-slate-900 max-sm:text-sky-600 max-sm:dark:text-sky-400 max-sm:shadow-2xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  )}
                >
                  <opt.icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Refresh Data */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              refetchPaged();
              refetchStats();
            }}
            title="Làm mới dữ liệu và chỉ số KPI"
            aria-label="Làm mới dữ liệu"
            className="w-8 px-0 shrink-0 text-slate-600 dark:text-slate-300"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isPagedLoading || isStatsLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </Button>

          {/* Quick Action: Duplicates Center — nút phụ: chỉ icon dưới xl, giữ title + aria-label */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsDuplicatesModalOpen(true)}
            title="Trung tâm Quản trị Trùng lặp Hồ sơ"
            aria-label={
              stats?.dataQuality?.suspectedDuplicateCount
                ? `Trùng lặp hồ sơ (${stats.dataQuality.suspectedDuplicateCount} nghi trùng)`
                : 'Trùng lặp hồ sơ'
            }
            className="gap-1.5 px-2 xl:px-2.5 shrink-0"
          >
            <Copy className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span className="hidden xl:inline">Trùng lặp</span>
            {stats?.dataQuality?.suspectedDuplicateCount ? (
              <span
                aria-hidden="true"
                className="min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums"
              >
                {stats.dataQuality.suspectedDuplicateCount}
              </span>
            ) : null}
          </Button>

          {/* Primary CTA: Add Student */}
          {canManage && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingProfilePartyId(null);
                setIsProfileDrawerOpen(true);
              }}
              title="Thêm học viên"
              aria-label="Thêm học viên"
              className="shrink-0 max-sm:w-8 max-sm:px-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Thêm học viên</span>
            </Button>
          )}
        </div>
      }
    >
      <OnboardingTour />

      <StudentVerificationBanner
        currentView={view === 'quick-entry' ? 'quick-entry' : 'list'}
        onSwitchView={(next) => {
          setView(next);
          syncUrl({ view: next });
        }}
        onOpenSampleDrawer={() => {
          setEditingProfilePartyId(null);
          setIsProfileDrawerOpen(true);
        }}
      />

      {view === 'overview' ? (
        <StudentOverviewDashboard
          stats={stats}
          dossierSummary={dossierFunnel.data?.summary}
          milestones={dossierFunnel.data?.milestones ?? []}
          trainingStatuses={dossierFunnel.data?.trainingStatuses ?? []}
          orgFilters={orgFilters}
          selectedLegalEntityId={filters.legalEntityId}
          onSelectLegalEntity={(leId) =>
            handleFilterChange({
              legalEntityId: leId,
              businessUnitId: undefined,
              branchId: undefined,
              pageNumber: 1,
            })
          }
          isLoading={isStatsLoading}
          isFunnelLoading={dossierFunnel.isLoading}
          isError={isStatsError}
          onRetry={() => {
            refetchStats();
            dossierFunnel.refetch();
          }}
          canManage={canManage}
          onOpenList={handleNavigateFromOverview}
          onOpenQuickEntry={
            canManage
              ? () => {
                  setView('quick-entry');
                  syncUrl({ view: 'quick-entry' });
                }
              : undefined
          }
          onOpenDuplicates={() => setIsDuplicatesModalOpen(true)}
        />
      ) : view === 'list' || view === 'cards' ? (() => {
        const displayMode: 'table' | 'cards' = view === 'cards' ? 'cards' : 'table';
        const handleDisplayModeChange = (mode: 'table' | 'cards') => {
          const nextView: StudentDirectoryView = mode === 'cards' ? 'cards' : 'list';
          setView(nextView);
          syncUrl({ view: nextView });
        };
        const filterLeadingNode = (
          <StudentFilterBar
            hideColumnConfig
            filters={filters}
            orgFilters={orgFilters}
            salesStaff={salesStaff}
            processingStaff={processingStaff}
            columns={columns}
            density={density}
            pageSize={filters.pageSize || 20}
            onFilterChange={handleFilterChange}
            onResetFilters={handleResetFilters}
            onToggleColumn={handleToggleColumn}
            onChangeDensity={setDensity}
            onChangePageSize={(sz) => handleFilterChange({ pageSize: sz, pageNumber: 1 })}
            onResetColumnDefaults={handleResetColumnDefaults}
            matchCount={pagedData?.totalItems}
          />
        );
        const sharedSavedViewsProps = {
          leading: filterLeadingNode,
          currentViewType,
          activeCustomViewId,
          userViews,
          dataQuality: stats?.dataQuality,
          newLast30DaysCount: stats?.newLast30DaysCount,
          totalCount: stats?.totalStudents,
          dossierSummary: dossierFunnel.data?.summary,
          overviewOpen,
          onToggleOverview: toggleOverview,
          hasActiveFilters: hasActiveDirectoryFilters,
          onResetFilters: handleResetFilters,
          displayMode,
          onChangeDisplayMode: handleDisplayModeChange,
          onSelectBuiltInView: handleSelectBuiltInView,
          onSelectCustomView: handleSelectCustomView,
          onOpenSaveViewModal: () => {
            setEditingCustomView(null);
            setIsSaveViewModalOpen(true);
          },
          onEditCustomView: (v: UserWorkspaceView) => {
            setEditingCustomView(v);
            setIsSaveViewModalOpen(true);
          },
          onDeleteCustomView: (id: string) => deleteViewMutation.mutate(id),
          onSetDefaultCustomView: (v: UserWorkspaceView) =>
            updateViewMutation.mutate({
              id: v.id,
              payload: {
                workspaceKey: v.workspaceKey,
                name: v.name,
                description: v.description,
                icon: v.icon,
                isDefault: true,
                isPinned: v.isPinned,
                configJson: v.configJson,
                displayOrder: v.displayOrder,
                rowVersion: v.rowVersion,
              },
            }),
        };
        // Desktop: Bảng/Thẻ đã có ở bộ chuyển chế độ trên header → toolbar không lặp lại (chỉ mobile giữ).
        const toolbarExtraLeftNode = <StudentSavedViewsBar embedded hideRightControls {...sharedSavedViewsProps} />;
        const toolbarExtraRightNode = (
          <StudentSavedViewsRightControls
            overviewOpen={overviewOpen}
            onToggleOverview={toggleOverview}
            hasActiveFilters={hasActiveDirectoryFilters}
            onResetFilters={handleResetFilters}
          />
        );
        const mobileToolbarNode = <StudentSavedViewsBar {...sharedSavedViewsProps} />;

        return (
        <div className={`space-y-2 short:space-y-1.5 w-full ${selectedKeys.size > 0 || isAllFilteredSelected ? 'pb-16' : ''}`}>
          {/* 1. Dải Tổng quan điều hành siêu gọn (KPI + Phễu 13 mốc chuyển tab trên cùng 1 hàng <= 48px) */}
          {overviewOpen && (
            <StudentKpiOverview
              stats={stats}
              dossierSummary={dossierFunnel.data?.summary}
              milestones={dossierFunnel.data?.milestones ?? []}
              activeVisaFilter={filters.visaResult}
              activeDataQualityFilter={filters.dataQualityFilter}
              activeMilestoneId={filters.dossierMilestoneItemId}
              onSelectVisa={(v) => handleFilterChange({ visaResult: v, pageNumber: 1 })}
              onSelectDataQuality={(f) => handleFilterChange({ dataQualityFilter: f, pageNumber: 1 })}
              onSelectMilestone={(itemId) => {
                setCurrentViewType('custom');
                setActiveCustomViewId(null);
                handleFilterChange({
                  dataQualityFilter: undefined,
                  hasProcessingStaff: undefined,
                  visaResult: undefined,
                  dossierMilestoneItemId: itemId,
                  pageNumber: 1,
                });
              }}
              isLoading={isStatsLoading}
              isFunnelLoading={dossierFunnel.isLoading}
              isError={isStatsError}
              onRetry={() => {
                refetchStats();
                refetchPaged();
              }}
              onClose={toggleOverview}
              activeGenderFilter={filters.gender}
              activeSalesOwnerFilter={filters.salesOwnerEmployeeId}
              onSelectGender={(g) => handleFilterChange({ gender: g, pageNumber: 1 })}
              onSelectSalesOwner={(empId) =>
                handleFilterChange({ salesOwnerEmployeeId: empId, pageNumber: 1 })
              }
              onResetKpiFilters={() =>
                handleFilterChange({
                  gender: undefined,
                  salesOwnerEmployeeId: undefined,
                  hasSalesOwner: undefined,
                  dataQualityFilter: undefined,
                  visaResult: undefined,
                  dossierMilestoneItemId: undefined,
                  pageNumber: 1,
                })
              }
            />
          )}

          {/* 2 & 3. Lưới dữ liệu Bảng hoặc Thẻ Card Profile dùng chung Toolbar */}
          <div
            className={isPagedStale ? 'pointer-events-none opacity-60 transition-opacity' : 'transition-opacity'}
            aria-busy={isPagedStale || undefined}
          >
            {view === 'cards' ? (
              <StudentCardProfileGrid
                data={pagedData?.items || []}
                totalItems={pagedData?.totalItems || 0}
                currentPage={filters.pageNumber || 1}
                pageSize={filters.pageSize || 20}
                isLoading={isPagedLoading}
                isError={isPagedError}
                onRetry={() => refetchPaged()}
                selectedKeys={selectedKeys}
                sortBy={filters.sortBy}
                sortOrder={filters.sortOrder}
                canManage={canManage}
                onPageChange={(p) => handleFilterChange({ pageNumber: p })}
                onPageSizeChange={(sz) => handleFilterChange({ pageSize: sz, pageNumber: 1 })}
                onSortChange={(by, ord) => handleFilterChange({ sortBy: by, sortOrder: ord, pageNumber: 1 })}
                onToggleSelect={handleToggleSelect}
                onToggleSelectAllPage={handleToggleSelectAllPage}
                onOpenQuickView={(partyId) => {
                  setQuickViewPartyId(partyId);
                  setIsQuickViewOpen(true);
                }}
                onEdit={(student) => {
                  setEditingProfilePartyId(student.partyId);
                  setIsProfileDrawerOpen(true);
                }}
                onClearFilters={handleResetFilters}
                emptyState={dossierEmptyState}
                toolbarExtraLeft={toolbarExtraLeftNode}
                toolbarExtraRight={toolbarExtraRightNode}
                mobileToolbar={mobileToolbarNode}
              />
            ) : (
              <StudentEnterpriseDataGrid
                data={pagedData?.items || []}
                totalItems={pagedData?.totalItems || 0}
                currentPage={filters.pageNumber || 1}
                pageSize={filters.pageSize || 20}
                isLoading={isPagedLoading}
                isError={isPagedError}
                onRetry={() => refetchPaged()}
                selectedKeys={selectedKeys}
                visibleColumnsMap={visibleColumnsMap}
                density={density}
                columnWidths={columnWidths}
                sortBy={filters.sortBy}
                sortOrder={filters.sortOrder}
                canManage={canManage}
                onPageChange={(p) => handleFilterChange({ pageNumber: p })}
                onPageSizeChange={(sz) => handleFilterChange({ pageSize: sz, pageNumber: 1 })}
                onSortChange={(by, ord) => handleFilterChange({ sortBy: by, sortOrder: ord, pageNumber: 1 })}
                onColumnResize={(k, w) => setColumnWidths((prev) => ({ ...prev, [k]: w }))}
                onToggleSelect={handleToggleSelect}
                onToggleSelectAllPage={handleToggleSelectAllPage}
                onOpenQuickView={(partyId) => {
                  setQuickViewPartyId(partyId);
                  setIsQuickViewOpen(true);
                }}
                onEdit={(student) => {
                  setEditingProfilePartyId(student.partyId);
                  setIsProfileDrawerOpen(true);
                }}
                onClearFilters={handleResetFilters}
                emptyState={dossierEmptyState}
                toolbarExtraLeft={toolbarExtraLeftNode}
                toolbarExtraRight={toolbarExtraRightNode}
                mobileToolbar={mobileToolbarNode}
              />
            )}
          </div>

          {/* 5. Bulk Action Floating Toolbar */}
          <StudentBulkActionToolbar
            selectedCount={isAllFilteredSelected ? (pagedData?.totalItems || 0) : selectedKeys.size}
            totalFilteredCount={pagedData?.totalItems || 0}
            isAllFilteredSelected={isAllFilteredSelected}
            canManage={canManage}
            canExport={canExport}
            onSelectAllFiltered={handleSelectAllFiltered}
            onClearSelection={handleClearSelection}
            onOpenAssignSales={() => setIsAssignSalesModalOpen(true)}
            onOpenUpdateStatus={() => setIsUpdateStatusModalOpen(true)}
            onRunQualityCheck={async () => {
              const ids = Array.from(selectedKeys);
              if (ids.length === 0) return;
              await bulkQualityCheckMutation.mutateAsync({ partyIds: ids });
              setIsQualityResultModalOpen(true);
            }}
            onOpenExport={() => setIsExportModalOpen(true)}
            onOpenApplyChecklist={() => setIsApplyChecklistOpen(true)}
            onOpenChangeMilestone={() => setIsBulkMilestoneOpen(true)}
            onOpenGridEdit={openGridEdit}
          />
        </div>
        );
      })() : view === 'grid-edit' ? (
        <StudentGridEditor
          partyIds={gridEditPartyIds}
          onExit={() => {
            setView('list');
            syncUrl({ view: 'list' });
          }}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
          }}
        />
      ) : (
        <StudentQuickEntryGrid
          legalEntityId={quickEntryLegalEntityId}
          legalEntityOptions={legalEntityOptions}
          isLoadingLegalEntities={legalEntityQuery.isLoading}
          onLegalEntityChange={(val) => {
            if (val) setQuickEntryLegalEntityId(val);
          }}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
          }}
        />
      )}

      {/* -------------------------------------------------------------- */}
      {/* Modals & Drawers */}
      {/* -------------------------------------------------------------- */}

      {/* Save View Modal */}
      <SaveViewModal
        isOpen={isSaveViewModalOpen}
        onClose={() => {
          setIsSaveViewModalOpen(false);
          setEditingCustomView(null);
        }}
        initialView={editingCustomView}
        currentConfigJson={currentViewConfigJson}
        onSave={handleSaveCustomView}
      />

      {/* Quick View 360 Drawer */}
      <StudentQuickViewDrawer
        partyId={quickViewPartyId}
        isOpen={isQuickViewOpen}
        canManage={canManage}
        onClose={() => {
          setIsQuickViewOpen(false);
          setQuickViewPartyId(null);
          if (routePartyId) {
            navigate(`/students?${searchParams.toString()}`, { replace: true });
          }
        }}
        onEdit={(partyId) => {
          setIsQuickViewOpen(false);
          setEditingProfilePartyId(partyId);
          setIsProfileDrawerOpen(true);
        }}
      />

      {/* Student Profile Drawer (Full Edit / Create Form) */}
      <Can permission={STUDENT_DIRECTORY_PERMISSIONS.manage}>
        <StudentProfileDrawer
          isOpen={isProfileDrawerOpen}
          partyId={editingProfilePartyId}
          defaultLegalEntityId={
            filters.legalEntityId ||
            quickEntryLegalEntityId ||
            (legalEntityOptions[0]?.value ? String(legalEntityOptions[0].value) : undefined)
          }
          onClose={() => {
            setIsProfileDrawerOpen(false);
            setEditingProfilePartyId(null);
          }}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
          }}
        />
      </Can>

      {/* Bulk Assign Sales Modal */}
      <BulkAssignSalesModal
        isOpen={isAssignSalesModalOpen}
        targetCount={isAllFilteredSelected ? (pagedData?.totalItems || 0) : selectedKeys.size}
        salesStaff={salesStaff}
        processingStaff={processingStaff}
        isLoading={bulkAssignSalesMutation.isPending}
        result={bulkAssignSalesMutation.data}
        onClose={() => {
          setIsAssignSalesModalOpen(false);
          bulkAssignSalesMutation.reset();
        }}
        onSubmit={async (empId, role) => {
          const targets = Array.from(selectedKeys).map((id) => ({
            partyId: id,
            rowVersion: pagedData?.items.find((item) => item.partyId === id)?.rowVersion,
          }));
          await bulkAssignSalesMutation.mutateAsync({
            items: isAllFilteredSelected ? [] : targets,
            applyFiltered: isAllFilteredSelected,
            filter: isAllFilteredSelected ? filters : undefined,
            salesOwnerEmployeeId: role === 'sales' ? empId : null,
            updateSalesOwner: role === 'sales',
            processingStaffEmployeeId: role === 'processing' ? empId : null,
            updateProcessingStaff: role === 'processing',
          });
        }}
      />

      {/* Bulk Update Status Modal */}
      <BulkUpdateStatusModal
        isOpen={isUpdateStatusModalOpen}
        targetCount={isAllFilteredSelected ? (pagedData?.totalItems || 0) : selectedKeys.size}
        isLoading={bulkUpdateStatusMutation.isPending}
        result={bulkUpdateStatusMutation.data}
        onClose={() => {
          setIsUpdateStatusModalOpen(false);
          bulkUpdateStatusMutation.reset();
        }}
        onSubmit={async (newStat, reason) => {
          const targets = Array.from(selectedKeys).map((id) => ({
            partyId: id,
            rowVersion: pagedData?.items.find((item) => item.partyId === id)?.rowVersion,
          }));
          await bulkUpdateStatusMutation.mutateAsync({
            items: isAllFilteredSelected ? [] : targets,
            applyFiltered: isAllFilteredSelected,
            filter: isAllFilteredSelected ? filters : undefined,
            status: newStat,
            reason: reason ?? null,
          });
        }}
      />

      {/* Áp checklist hồ sơ hàng loạt (thủ công) */}
      <BulkApplyChecklistModal
        isOpen={isApplyChecklistOpen}
        partyIds={Array.from(selectedKeys)}
        onClose={() => setIsApplyChecklistOpen(false)}
      />

      {/* Chuyển mốc tiến độ hồ sơ hàng loạt */}
      <BulkMilestoneModal
        isOpen={isBulkMilestoneOpen}
        partyIds={Array.from(selectedKeys)}
        onClose={() => setIsBulkMilestoneOpen(false)}
      />

      {/* Bulk Quality Check Result Modal */}
      <BulkQualityResultModal
        isOpen={isQualityResultModalOpen}
        result={bulkQualityCheckMutation.data}
        onClose={() => {
          setIsQualityResultModalOpen(false);
          bulkQualityCheckMutation.reset();
        }}
      />

      {/* Duplicates Modal */}
      <StudentDuplicatesModal
        isOpen={isDuplicatesModalOpen}
        legalEntityId={filters.legalEntityId}
        onClose={() => setIsDuplicatesModalOpen(false)}
        onViewStudent={(partyId) => {
          setIsDuplicatesModalOpen(false);
          setQuickViewPartyId(partyId);
          setIsQuickViewOpen(true);
        }}
      />

      {/* Export Center Modal */}
      <StudentExportModal
        isOpen={isExportModalOpen}
        selectedCount={selectedKeys.size}
        totalFilteredCount={pagedData?.totalItems || 0}
        selectedPartyIds={Array.from(selectedKeys)}
        filters={filters}
        isLoading={exportStudentsMutation.isPending}
        onClose={() => setIsExportModalOpen(false)}
        onExport={async (payload) => {
          await exportStudentsMutation.mutateAsync(payload);
        }}
      />

    </PageContainer>
  );
};

export default StudentDirectoryPage;
