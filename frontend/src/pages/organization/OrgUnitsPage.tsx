import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Download,
  FolderTree,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  Can,
  ChoiceButtons,
  ConfirmDialog,
  CustomSelect,
  EmptyState,
  FilterChip,
  InlineFilterChips,
  ListToolbar,
  PageContainer,
  QuickFilterPopover,
  SearchInput,
  Switch,
  type ChoiceOption,
  type FilterChipItem,
} from '@/components/common';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { useUrlState } from '@/hooks/useUrlState';
import { orgUnitService } from '@/services/orgUnitService';
import { useAuthStore } from '@/stores/authStore';
import type {
  CreateOrgUnitRequest,
  MoveOrgUnitRequest,
  OrgUnitDetailItem,
  OrgUnitTreeItem,
  UpdateOrgUnitRequest,
} from '@/types/organization';
import { OrgChartExecutiveKpis } from './components/OrgChartExecutiveKpis';
import { OrgChartVisualCanvas } from './components/OrgChartVisualCanvas';
import { OrgUnitDetailDrawer } from './components/OrgUnitDetailDrawer';
import {
  CreateOrgUnitModal,
  EditOrgUnitModal,
  MoveOrgUnitModal,
} from './components/OrgUnitModals';
import { OrgUnitTableView } from './components/OrgUnitTableView';
import {
  buildOrgUnitsCsv,
  collectCollapsedIdsForDepth,
  computeMatchedAndAncestorSets,
  computeOrgChartMetrics,
  enrichOrgTree,
  findNodeInTree,
  flattenEnrichedTree,
  getAncestorTrail,
  triggerTextFileDownload,
  type BodHighlightFilter,
  type EnrichedOrgUnitNode,
} from './components/orgChartUtils';

const KPI_STORAGE_KEY = 'shd_org_chart_kpi_open';

const VIEW_MODE_OPTIONS: ChoiceOption<'chart' | 'table'>[] = [
  { value: 'chart', label: 'Sơ đồ' },
  { value: 'table', label: 'Bảng' },
];

const BOD_FILTER_LABELS: Record<Exclude<BodHighlightFilter, 'all'>, string> = {
  missing_leader: 'Thiếu Trưởng đơn vị',
  empty_unit: 'Chưa có nhân sự',
  Division: 'Khối chức năng',
  Department: 'Phòng ban',
  Section: 'Bộ phận',
  Team: 'Đội / Nhóm',
  Unit: 'Đơn vị cơ sở',
};

function getApiErrorMessage(err: unknown, fallback: string): string {
  const e = err as {
    response?: { data?: { error?: { message?: string }; message?: string } };
    message?: string;
  };
  return (
    e?.response?.data?.error?.message ||
    e?.response?.data?.message ||
    e?.message ||
    fallback
  );
}

export const OrgUnitsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const canManage = useAuthStore((s) => s.hasPermission('org.unit.manage'));

  // URL-synced workspace states
  const [selectedLegalEntityId, setSelectedLegalEntityId] = useUrlState('le', '');
  const [rawViewMode, setViewMode] = useUrlState('view', 'chart');
  const viewMode: 'chart' | 'table' = rawViewMode === 'table' ? 'table' : 'chart';
  const [focusedUnitId, setFocusedUnitId] = useUrlState('focus', '');
  const [inspectUnitId, setInspectUnitId] = useUrlState('unit', '');
  const [rawIncludeInactive, setRawIncludeInactive] = useUrlState('inactive', '');
  const includeInactive = rawIncludeInactive === '1';

  // Local filter / collapse / KPI state
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [bodFilter, setBodFilter] = useState<BodHighlightFilter>('all');
  const [collapsedNodeIds, setCollapsedNodeIds] = useState<Set<string>>(new Set());
  const [isKpiOpen, setIsKpiOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(KPI_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(KPI_STORAGE_KEY, isKpiOpen ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [isKpiOpen]);

  // Modal states
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [parentUnitForCreate, setParentUnitForCreate] = useState<OrgUnitTreeItem | null>(null);
  const [editUnit, setEditUnit] = useState<OrgUnitDetailItem | null>(null);
  const [moveUnit, setMoveUnit] = useState<OrgUnitDetailItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EnrichedOrgUnitNode | null>(null);

  // Legal Entities lookup
  const {
    data: legalEntities = [],
    isLoading: isLoadingLegalEntities,
    isError: isLegalEntitiesError,
    error: legalEntitiesError,
    refetch: refetchLegalEntities,
  } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
  });

  const activeLegalEntityId = selectedLegalEntityId || legalEntities[0]?.id || '';
  const activeLegalEntityName = useMemo(
    () => legalEntities.find((le) => le.id === activeLegalEntityId)?.name,
    [legalEntities, activeLegalEntityId]
  );

  // Org tree query
  const {
    data: orgTree = [],
    isLoading: isLoadingTree,
    isFetching: isFetchingTree,
    isError: isTreeError,
    error: treeError,
    refetch: refetchTree,
  } = useQuery<OrgUnitTreeItem[]>({
    queryKey: ['org-units-tree', activeLegalEntityId, includeInactive],
    queryFn: async () => {
      if (!activeLegalEntityId) return [];
      return (await orgUnitService.getTree(activeLegalEntityId, includeInactive)) || [];
    },
    enabled: Boolean(activeLegalEntityId),
  });

  // Enriched tree with roll-up headcounts & BOD alerts
  const enrichedTree = useMemo(() => enrichOrgTree(orgTree), [orgTree]);

  // Focus subtree (BOD drill-down into a specific Division/Department branch)
  const focusedNode = useMemo(
    () => findNodeInTree(enrichedTree, focusedUnitId || null),
    [enrichedTree, focusedUnitId]
  );

  const visibleTree = useMemo(
    () => (focusedNode ? [focusedNode] : enrichedTree),
    [focusedNode, enrichedTree]
  );

  const focusTrail = useMemo(
    () => (focusedNode ? getAncestorTrail(enrichedTree, focusedNode.id) : []),
    [enrichedTree, focusedNode]
  );

  // Executive KPIs (calculated on visible scope so focusing a branch recalculates branch KPIs!)
  const metrics = useMemo(() => computeOrgChartMetrics(visibleTree), [visibleTree]);

  // Search & BOD highlight/filter matches
  const { matchedIds, matchedOrderedIds, ancestorIds, hasActiveFilter } = useMemo(
    () => computeMatchedAndAncestorSets(visibleTree, searchFilter, bodFilter),
    [visibleTree, searchFilter, bodFilter]
  );

  // Flat list for Table View (filtered when search/BOD filter is active)
  const flattenedVisibleUnits = useMemo(() => flattenEnrichedTree(visibleTree), [visibleTree]);
  const tableUnits = useMemo(() => {
    if (!hasActiveFilter) return flattenedVisibleUnits;
    return flattenedVisibleUnits.filter((u) => matchedIds.has(u.id));
  }, [flattenedVisibleUnits, hasActiveFilter, matchedIds]);

  const inspectEnrichedNode = useMemo(
    () => findNodeInTree(enrichedTree, inspectUnitId || null),
    [enrichedTree, inspectUnitId]
  );

  const inspectAncestorTrail = useMemo(
    () => getAncestorTrail(enrichedTree, inspectUnitId || null),
    [enrichedTree, inspectUnitId]
  );

  // Mutations
  const createMutation = useMutation({
    mutationFn: (data: CreateOrgUnitRequest) => orgUnitService.create(data),
    onSuccess: () => {
      toast.success('Tạo mới đơn vị tổ chức thành công');
      setCreateModalOpen(false);
      setParentUnitForCreate(null);
      queryClient.invalidateQueries({ queryKey: ['org-units-tree'] });
      queryClient.invalidateQueries({ queryKey: ['org-units-lookup'] });
    },
    onError: (err: any) => {
      toast.error(getApiErrorMessage(err, 'Không thể tạo đơn vị tổ chức'));
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateOrgUnitRequest }) =>
      orgUnitService.update(id, data),
    onSuccess: (_res, variables) => {
      toast.success('Cập nhật đơn vị tổ chức thành công');
      setEditUnit(null);
      queryClient.invalidateQueries({ queryKey: ['org-units-tree'] });
      queryClient.invalidateQueries({ queryKey: ['org-units-lookup'] });
      queryClient.invalidateQueries({ queryKey: ['org-unit-detail', variables.id] });
    },
    onError: (err: any) => {
      toast.error(getApiErrorMessage(err, 'Không thể cập nhật đơn vị tổ chức'));
    },
  });

  const moveMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: MoveOrgUnitRequest }) =>
      orgUnitService.move(id, data),
    onSuccess: (_res, variables) => {
      toast.success('Điều chuyển đơn vị tổ chức thành công');
      setMoveUnit(null);
      queryClient.invalidateQueries({ queryKey: ['org-units-tree'] });
      queryClient.invalidateQueries({ queryKey: ['org-units-lookup'] });
      queryClient.invalidateQueries({ queryKey: ['org-unit-detail', variables.id] });
    },
    onError: (err: any) => {
      toast.error(getApiErrorMessage(err, 'Không thể điều chuyển đơn vị'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => orgUnitService.delete(id),
    onSuccess: (_res, deletedId) => {
      toast.success('Xóa đơn vị tổ chức thành công');
      if (inspectUnitId === deletedId) setInspectUnitId('');
      if (focusedUnitId === deletedId) setFocusedUnitId('');
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['org-units-tree'] });
      queryClient.invalidateQueries({ queryKey: ['org-units-lookup'] });
    },
    onError: (err: any) => {
      toast.error(getApiErrorMessage(err, 'Không thể xóa đơn vị tổ chức'));
    },
  });

  // Handlers
  const toggleNodeCollapse = (id: string) => {
    setCollapsedNodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSetDepthPreset = (depth: number | 'all' | 'none') => {
    setCollapsedNodeIds(collectCollapsedIdsForDepth(visibleTree, depth));
  };

  const handleReparentByDragDrop = async (
    draggedUnit: EnrichedOrgUnitNode,
    newParentUnit: EnrichedOrgUnitNode | null,
    reason: string
  ) => {
    try {
      const detail = await orgUnitService.getById(draggedUnit.id);
      if (!detail || !detail.rowVersionBase64) {
        toast.error('Không thể lấy thông tin phiên bản để điều chuyển');
        return;
      }
      moveMutation.mutate({
        id: draggedUnit.id,
        data: {
          newParentOrgUnitId: newParentUnit ? newParentUnit.id : null,
          changeReason: reason,
          rowVersionBase64: detail.rowVersionBase64,
        },
      });
    } catch (e: any) {
      toast.error(getApiErrorMessage(e, 'Lỗi khi điều chuyển đơn vị'));
    }
  };

  const handleOpenEditFromNode = async (unit: OrgUnitTreeItem) => {
    try {
      const res = await orgUnitService.getById(unit.id);
      if (res) {
        updateMutation.reset();
        setEditUnit(res);
      }
    } catch (e: any) {
      toast.error(getApiErrorMessage(e, 'Không thể lấy chi tiết đơn vị'));
    }
  };

  const handleOpenMoveFromNode = async (unit: OrgUnitTreeItem) => {
    try {
      const res = await orgUnitService.getById(unit.id);
      if (res) {
        moveMutation.reset();
        setMoveUnit(res);
      }
    } catch (e: any) {
      toast.error(getApiErrorMessage(e, 'Không thể lấy thông tin điều chuyển'));
    }
  };

  const handleRequestDelete = (unit: EnrichedOrgUnitNode) => {
    if (unit.childCount > 0 || unit.children.length > 0) {
      toast.warning('Đơn vị đang có đơn vị con trực thuộc. Không thể xóa.');
      return;
    }
    if (unit.activeEmployeeCount > 0) {
      toast.warning('Đơn vị đang có nhân sự công tác. Vui lòng chuyển công tác trước khi xóa.');
      return;
    }
    setDeleteTarget(unit);
  };

  const handleFocusBranch = (unitId: string | null) => {
    if (!unitId) {
      setFocusedUnitId('');
      return;
    }
    setFocusedUnitId(focusedUnitId === unitId ? '' : unitId);
    if (viewMode === 'table') setViewMode('chart');
  };

  const clearAllFilters = () => {
    setSearchFilter('');
    setBodFilter('all');
    if (includeInactive) setRawIncludeInactive('');
    if (focusedUnitId) setFocusedUnitId('');
  };

  // Inline Filter Chips (2-Row Rule compliant)
  const filterChips = useMemo<FilterChipItem[]>(() => {
    const chips: FilterChipItem[] = [];
    if (focusedNode) {
      chips.push({
        key: 'focus',
        label: `Nhánh: ${focusedNode.shortName || focusedNode.name}`,
        onRemove: () => setFocusedUnitId(''),
      });
    }
    if (bodFilter !== 'all') {
      chips.push({
        key: 'bod',
        label: BOD_FILTER_LABELS[bodFilter],
        onRemove: () => setBodFilter('all'),
      });
    }
    if (includeInactive) {
      chips.push({
        key: 'inactive',
        label: 'Gồm ngừng hoạt động',
        onRemove: () => setRawIncludeInactive(''),
      });
    }
    return chips;
  }, [bodFilter, focusedNode, includeInactive, setFocusedUnitId, setRawIncludeInactive]);

  const isLoading = isLoadingLegalEntities || isLoadingTree;
  const isError = isLegalEntitiesError || isTreeError;
  const activeError = legalEntitiesError || treeError;

  const legalEntityOptions = useMemo(
    () =>
      legalEntities.map((le) => ({
        value: le.id,
        label: le.name,
        sublabel: le.code,
      })),
    [legalEntities]
  );

  // Shared toolbar controls used identically across Chart & Table modes
  const sharedSearchControl = (
    <SearchInput
      size="sm"
      value={searchFilter}
      onChange={setSearchFilter}
      placeholder="Tìm đơn vị, mã, trưởng ĐV..."
      className="w-44 sm:w-56"
    />
  );

  const sharedLegalEntitySelect = (
    <div className="w-48 sm:w-64 shrink-0">
      <CustomSelect
        size="sm"
        icon={<Building2 className="w-3.5 h-3.5" />}
        ariaLabel="Chọn pháp nhân"
        options={legalEntityOptions}
        value={activeLegalEntityId}
        onChange={(val) => {
          setSelectedLegalEntityId(val);
          setFocusedUnitId('');
          setInspectUnitId('');
        }}
        placeholder="Chọn pháp nhân..."
      />
    </div>
  );

  const activePopoverCount =
    (bodFilter !== 'all' ? 1 : 0) + (includeInactive ? 1 : 0);

  const sharedQuickFilter = (
    <QuickFilterPopover
      query={{
        bod: bodFilter === 'all' ? '' : bodFilter,
        inactive: includeInactive ? '1' : '',
      }}
      storageKey="shd_filters_org_units_v1"
      matchCount={hasActiveFilter ? matchedIds.size : undefined}
      onChange={(patch) => {
        if ('bod' in patch) {
          setBodFilter((patch.bod as BodHighlightFilter) || 'all');
        }
        if ('inactive' in patch) {
          setRawIncludeInactive(patch.inactive === '1' ? '1' : '');
        }
      }}
      fields={[
        {
          id: 'bod',
          label: 'Góc nhìn BOD & Loại hình',
          icon: Layers,
          options: [
            { value: 'missing_leader', label: 'Thiếu Trưởng đơn vị' },
            { value: 'empty_unit', label: 'Chưa có nhân sự (0 NS)' },
            { value: 'Division', label: 'Chỉ Khối chức năng' },
            { value: 'Department', label: 'Chỉ Phòng ban' },
            { value: 'Section', label: 'Chỉ Bộ phận' },
            { value: 'Team', label: 'Chỉ Đội / Nhóm' },
          ],
        },
        {
          id: 'inactive',
          label: 'Hiển thị đơn vị ngừng hoạt động',
          renderEditor: () => (
            <div className="p-2.5 flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Bao gồm đơn vị ngừng hoạt động
              </span>
              <Switch
                checked={includeInactive}
                onCheckedChange={(checked) => setRawIncludeInactive(checked ? '1' : '')}
              />
            </div>
          ),
        },
      ]}
    />
  );

  const tableToolbarLeft = (
    <div className="flex items-center gap-1.5 min-w-0">
      {sharedSearchControl}
      {sharedLegalEntitySelect}
      {sharedQuickFilter}
      {filterChips.length > 0 && (
        <InlineFilterChips onClearAll={clearAllFilters}>
          {filterChips.map((chip) => (
            <FilterChip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
          ))}
        </InlineFilterChips>
      )}
    </div>
  );

  const tableToolbarRight = (
    <div className="flex items-center gap-1 shrink-0">
      {(searchFilter || activePopoverCount > 0 || focusedNode) && (
        <Button
          variant="ghost"
          size="sm"
          onClick={clearAllFilters}
          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
          title="Xóa toàn bộ bộ lọc"
          aria-label="Xóa bộ lọc"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          const csv = buildOrgUnitsCsv(visibleTree);
          const slug = new Date().toISOString().slice(0, 10);
          triggerTextFileDownload(csv, `co-cau-to-chuc-${slug}.csv`, 'text/csv;charset=utf-8');
          toast.success('Đã xuất danh sách cơ cấu (.csv)');
        }}
        disabled={visibleTree.length === 0}
        title="Xuất danh sách đơn vị ra CSV"
        aria-label="Xuất CSV"
      >
        <Download className="w-3.5 h-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => refetchTree()}
        disabled={isFetchingTree}
        title="Làm mới cây tổ chức"
        aria-label="Làm mới"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${isFetchingTree ? 'animate-spin' : ''}`} />
      </Button>
    </div>
  );

  return (
    <PageContainer
      compact
      title="Sơ đồ Tổ chức"
      subtitle="Quản trị cơ cấu phân cấp động theo Pháp nhân, nhân sự biên chế, định biên chức danh và lịch sử tái cơ cấu"
      breadcrumbs={[
        { label: 'Trang chủ', href: '/' },
        { label: 'Cơ cấu tổ chức' },
        { label: 'Sơ đồ Tổ chức' },
      ]}
      headerMeta={
        !isLoading && !isError && metrics.totalUnits > 0 ? (
          <div className="flex items-center gap-1.5 text-xs tabular-nums min-w-0">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold shrink-0">
              <Building2 className="w-3 h-3 text-slate-500" />
              {metrics.activeUnits} ĐV
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-sky-300 font-semibold shrink-0">
              <Users className="w-3 h-3" />
              {metrics.totalHeadcount.toLocaleString('vi-VN')} NS
            </span>
            {metrics.missingLeaderCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setBodFilter((prev) =>
                    prev === 'missing_leader' ? 'all' : 'missing_leader'
                  )
                }
                title="Nhấn để lọc các đơn vị đang thiếu Trưởng đơn vị"
                className={`hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold border transition-colors shrink-0 cursor-pointer ${
                  bodFilter === 'missing_leader'
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                }`}
              >
                <AlertTriangle className="w-3 h-3" />
                {metrics.missingLeaderCount} thiếu trưởng
              </button>
            )}
          </div>
        ) : undefined
      }
      actions={
        <div className="flex items-center gap-2 lg:flex-nowrap">
          <ChoiceButtons
            size="sm"
            options={VIEW_MODE_OPTIONS}
            value={viewMode}
            onChange={(next) => setViewMode(next)}
            ariaLabel="Chế độ xem sơ đồ tổ chức"
          />

          <Button
            variant={isKpiOpen ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setIsKpiOpen((prev) => !prev)}
            title={isKpiOpen ? 'Thu gọn bảng Tổng quan BOD' : 'Mở bảng Tổng quan điều hành BOD'}
            aria-expanded={isKpiOpen}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Tổng quan BOD</span>
          </Button>

          <Can permission="org.unit.manage">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                createMutation.reset();
                setParentUnitForCreate(null);
                setCreateModalOpen(true);
              }}
              title="Thêm đơn vị tổ chức mới"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Thêm đơn vị</span>
            </Button>
          </Can>
        </div>
      }
    >
      <div className="space-y-2.5 short:space-y-1.5">
        {/* Optional Collapsible BOD Executive KPI Panel (Collapsed by default per Rule 25 #4) */}
        {isKpiOpen && !isLoading && !isError && (
          <OrgChartExecutiveKpis
            metrics={metrics}
            activeFilter={bodFilter}
            onFilterChange={setBodFilter}
            focusedRootId={focusedNode?.id || null}
            onFocusBranch={(rootId) => handleFocusBranch(rootId)}
          />
        )}

        {/* Row 2 Toolbar in Chart Mode (Table mode integrates Row 2 directly into DataGridToolbar) */}
        {viewMode === 'chart' && (
          <ListToolbar
            searchQuery={searchFilter}
            onSearchChange={setSearchFilter}
            searchPlaceholder="Tìm đơn vị, mã, trưởng ĐV, BU..."
            searchWidthClass="w-52 sm:w-64"
            primaryFilter={sharedLegalEntitySelect}
            filters={sharedQuickFilter}
            filterChips={filterChips}
            onResetFilters={
              searchFilter || filterChips.length > 0 ? clearAllFilters : undefined
            }
            onRefresh={() => refetchTree()}
            isRefreshing={isFetchingTree}
          />
        )}

        {/* Main Workspace Content */}
        {viewMode === 'table' ? (
          <OrgUnitTableView
            units={tableUnits}
            totalScopeHeadcount={metrics.totalHeadcount}
            isLoading={isLoading}
            isError={isError}
            error={activeError}
            onRetry={() => {
              if (isLegalEntitiesError) refetchLegalEntities();
              else refetchTree();
            }}
            canManage={canManage}
            selectedUnitId={inspectUnitId || null}
            hasActiveFilter={hasActiveFilter}
            onClearFilters={clearAllFilters}
            onInspect={(unit) => setInspectUnitId(unit.id)}
            onFocusBranch={(unit) => handleFocusBranch(unit.id)}
            onAddChild={(parent) => {
              createMutation.reset();
              setParentUnitForCreate(parent);
              setCreateModalOpen(true);
            }}
            onEdit={handleOpenEditFromNode}
            onMove={handleOpenMoveFromNode}
            onViewHistory={(id) => setInspectUnitId(id)}
            onDelete={handleRequestDelete}
            toolbarExtraLeft={tableToolbarLeft}
            toolbarExtraRight={tableToolbarRight}
          />
        ) : isLoading ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <BlockSkeleton blocks={4} />
          </div>
        ) : isError ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <QueryErrorState
              error={activeError}
              onRetry={() => {
                if (isLegalEntitiesError) refetchLegalEntities();
                else refetchTree();
              }}
            />
          </div>
        ) : visibleTree.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
            <EmptyState
              icon={<FolderTree className="w-10 h-10" />}
              title="Chưa có cơ cấu đơn vị tổ chức"
              description="Pháp nhân này chưa có đơn vị tổ chức nào. Bạn có thể khởi tạo Khối chức năng (Division) hoặc Phòng ban trực thuộc ban đầu."
              action={
                canManage ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      createMutation.reset();
                      setParentUnitForCreate(null);
                      setCreateModalOpen(true);
                    }}
                  >
                    <Plus className="w-4 h-4" />
                    <span>Thêm đơn vị gốc đầu tiên</span>
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <OrgChartVisualCanvas
            treeData={visibleTree}
            totalScopeHeadcount={metrics.totalHeadcount}
            legalEntityName={activeLegalEntityName}
            collapsedNodeIds={collapsedNodeIds}
            canManage={canManage}
            selectedUnitId={inspectUnitId || null}
            matchedIds={matchedIds}
            matchedOrderedIds={matchedOrderedIds}
            ancestorIds={ancestorIds}
            hasActiveFilter={hasActiveFilter}
            focusTrail={focusTrail}
            onSelectFocusUnit={(id) => handleFocusBranch(id)}
            onClearActiveFilter={() => {
              setSearchFilter('');
              setBodFilter('all');
            }}
            onInspect={(node) => setInspectUnitId(node.id)}
            onToggleCollapse={toggleNodeCollapse}
            onSetDepthPreset={handleSetDepthPreset}
            onAddChild={(parent) => {
              createMutation.reset();
              setParentUnitForCreate(parent);
              setCreateModalOpen(true);
            }}
            onEdit={handleOpenEditFromNode}
            onMove={handleOpenMoveFromNode}
            onDelete={handleRequestDelete}
            onViewHistory={(id) => setInspectUnitId(id)}
            onReparentByDragDrop={handleReparentByDragDrop}
            isKpiExpanded={isKpiOpen}
          />
        )}
      </div>

      {/* ================= MODAL: CREATE ORG UNIT ================= */}
      {createModalOpen && (
        <CreateOrgUnitModal
          legalEntityId={activeLegalEntityId}
          parentUnit={parentUnitForCreate}
          onClose={() => {
            setCreateModalOpen(false);
            setParentUnitForCreate(null);
          }}
          onSubmit={(data) => createMutation.mutate(data)}
          isSubmitting={createMutation.isPending}
          error={createMutation.error}
        />
      )}

      {/* ================= MODAL: EDIT ORG UNIT ================= */}
      {editUnit && (
        <EditOrgUnitModal
          unit={editUnit}
          onReloadUnit={(fresh) => {
            updateMutation.reset();
            setEditUnit(fresh);
          }}
          onClose={() => setEditUnit(null)}
          onSubmit={(data) => updateMutation.mutate({ id: editUnit.id, data })}
          isSubmitting={updateMutation.isPending}
          error={updateMutation.error}
        />
      )}

      {/* ================= MODAL: MOVE ORG UNIT ================= */}
      {moveUnit && (
        <MoveOrgUnitModal
          unit={moveUnit}
          orgTree={orgTree}
          onReloadUnit={(fresh) => {
            moveMutation.reset();
            setMoveUnit(fresh);
          }}
          onClose={() => setMoveUnit(null)}
          onSubmit={(data) => moveMutation.mutate({ id: moveUnit.id, data })}
          isSubmitting={moveMutation.isPending}
          error={moveMutation.error}
        />
      )}

      {/* ================= DRAWER: EXECUTIVE UNIT DOSSIER ================= */}
      <OrgUnitDetailDrawer
        unitId={inspectUnitId || null}
        enrichedNode={inspectEnrichedNode}
        ancestorTrail={inspectAncestorTrail}
        onClose={() => setInspectUnitId('')}
        onSelectUnit={(id) => setInspectUnitId(id)}
        onFocusBranch={(id) => handleFocusBranch(id)}
        onAddChild={(parent) => {
          createMutation.reset();
          setParentUnitForCreate(parent);
          setCreateModalOpen(true);
        }}
        onEdit={(detail) => {
          updateMutation.reset();
          setEditUnit(detail);
        }}
        onMove={(detail) => {
          moveMutation.reset();
          setMoveUnit(detail);
        }}
        onDelete={(unit) => {
          const target =
            findNodeInTree(enrichedTree, unit.id) ||
            ({
              ...unit,
              directEmployeeCount: unit.activeEmployeeCount,
              subtreeEmployeeCount: unit.activeEmployeeCount,
              subtreeUnitCount: unit.childCount,
              directChildCount: unit.childCount,
              maxSubtreeDepth: 0,
              parentName: null,
              isMissingLeader: !unit.leaderName,
              isEmptySubtree: unit.activeEmployeeCount === 0,
              isLeaf: unit.childCount === 0,
              allChildrenAreLeaves: false,
              children: [],
            } as EnrichedOrgUnitNode);
          handleRequestDelete(target);
        }}
      />

      {/* ================= CONFIRM DIALOG: DELETE ================= */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id);
          }
        }}
        title="Xác nhận xóa Đơn vị tổ chức"
        message={`Bạn có chắc chắn muốn xóa đơn vị "${deleteTarget?.name}" (${deleteTarget?.code})? Hành động này sẽ được ghi nhận vào Audit Trail và không thể hoàn tác.`}
        confirmLabel="Xóa đơn vị"
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
    </PageContainer>
  );
};
