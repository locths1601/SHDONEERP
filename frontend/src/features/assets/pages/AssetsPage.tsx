import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, ChevronDown, ChevronUp, PackageCheck, Plus, QrCode, RefreshCw } from 'lucide-react';
import { BaseDataGrid, type DataGridColumn, type DataGridGroupOption } from '@/components/common/datagrid/index';
import {
  Button,
  CollapsibleCard,
  CustomSelect,
  EmptyState,
  PageContainer,
  ServerPagination,
  StatCard,
  StatusBadge,
} from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import { FilterChip } from '@/components/common/InlineFilterChips';
import { QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useLegalEntityLookup } from '@/features/hrm-shared/useLegalEntityLookup';
import { useHasPermission } from '@/hooks/usePermission';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { hrmDate, hrmMoney } from '@/lib/hrmFormat';
import { ASSET_PERMISSIONS, useAssetCategories, useAssetDashboard, useAssetList } from '../api';
import { AssetDetailDrawer } from '../components/AssetDetailDrawer';
import { AssetFormModal } from '../components/AssetFormModal';
import { AssetOperationModal, type AssetOperationMode } from '../components/AssetOperationModal';
import { QrLabelModal } from '../components/QrLabelModal';
import {
  ASSET_CONDITION_LABELS,
  ASSET_STATUS_LABELS,
  TRACKING_MODE_LABELS,
  type AssetAllocationItem,
  type AssetListItem,
  type AssetListQuery,
} from '../types';

const KPI_KEY = 'shd.assets.kpiOpen.v1';
const readKpiPref = () => {
  try {
    return localStorage.getItem(KPI_KEY) === '1';
  } catch {
    return false;
  }
};

const LIST_DEFAULTS: AssetListQuery = { pageNumber: 1, pageSize: 25, sortBy: 'CreatedAtUtc', sortOrder: 'DESC' };
const LIST_KINDS = { pageNumber: 'number', pageSize: 'number', overdueOnly: 'boolean' } as const;
const LIST_KEYS: Array<keyof AssetListQuery & string> = [
  'searchTerm',
  'legalEntityId',
  'categoryId',
  'status',
  'trackingMode',
  'overdueOnly',
  'sortBy',
  'sortOrder',
  'pageNumber',
  'pageSize',
];

export const AssetsPage: React.FC = () => {
  const [query, setQuery] = useUrlQueryState<AssetListQuery>(LIST_DEFAULTS, LIST_KINDS, LIST_KEYS);
  const [searchText, setSearchText] = useState(query.searchTerm ?? '');
  const [kpiOpen, setKpiOpen] = useState<boolean>(readKpiPref);

  const [formOpen, setFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetListItem | null>(null);
  const [detailAssetId, setDetailAssetId] = useState<string | null>(null);
  const [opState, setOpState] = useState<{ mode: AssetOperationMode; asset: AssetListItem; allocation?: AssetAllocationItem } | null>(null);
  const [qrAsset, setQrAsset] = useState<AssetListItem | null>(null);

  const canViewFinancial = useHasPermission(ASSET_PERMISSIONS.financialView);
  const { data: legalEntities = [] } = useLegalEntityLookup();
  const { data: categories = [] } = useAssetCategories(false);
  const { data: listData, isLoading, isFetching, isError, error, refetch } = useAssetList(query);
  const { data: summary } = useAssetDashboard(query.legalEntityId, kpiOpen);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if ((query.searchTerm ?? '') !== searchText.trim()) {
        setQuery({ ...query, searchTerm: searchText.trim() || undefined, pageNumber: 1 });
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchText, query, setQuery]);

  const toggleKpi = () => {
    const next = !kpiOpen;
    setKpiOpen(next);
    try {
      localStorage.setItem(KPI_KEY, next ? '1' : '0');
    } catch {
      // ignore storage quota
    }
  };

  const rows = listData?.items ?? [];
  const totalItems = listData?.totalItems ?? 0;

  const columns = useMemo<DataGridColumn<AssetListItem>[]>(() => {
    const cols: DataGridColumn<AssetListItem>[] = [
      {
        id: 'assetCode',
        header: 'Mã tài sản',
        accessorKey: 'assetCode',
        width: 155,
        pinned: 'left',
        filterType: 'text',
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-blue-700 dark:text-sky-400">{row.assetCode}</span>
        ),
      },
      {
        id: 'name',
        header: 'Tên tài sản & Model',
        accessorKey: 'name',
        minWidth: 230,
        filterType: 'text',
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="truncate font-medium text-foreground" title={row.name}>
              {row.name}
            </div>
            {(row.modelName || row.serialNumber) && (
              <div className="truncate text-[11px] text-muted-foreground">
                {[row.modelName, row.serialNumber ? `SN: ${row.serialNumber}` : null].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
        ),
      },
      {
        id: 'categoryName',
        header: 'Nhóm tài sản',
        accessorKey: 'categoryName',
        width: 165,
        groupable: true,
        filterType: 'text',
      },
      {
        id: 'status',
        header: 'Trạng thái',
        accessorKey: 'status',
        width: 140,
        groupable: true,
        filterType: 'enum',
        filterOptions: Object.entries(ASSET_STATUS_LABELS).map(([value, label]) => ({ value, label })),
        cell: ({ row }) => (
          <StatusBadge status={row.status} label={ASSET_STATUS_LABELS[row.status] ?? row.status} size="sm" />
        ),
      },
      {
        id: 'custodian',
        header: 'Người / Đơn vị giữ',
        accessorFn: (r) =>
          r.currentCustodianEmployeeName
            ? `${r.currentCustodianEmployeeName} (${r.currentCustodianEmployeeCode})`
            : r.currentOrgUnitName || r.currentLocationText || 'Trong kho',
        minWidth: 200,
        filterType: 'text',
        cell: ({ row }) => {
          if (row.currentCustodianEmployeeId && row.currentCustodianEmployeeName) {
            return (
              <EmployeeNameTag
                employeeId={row.currentCustodianEmployeeId}
                name={row.currentCustodianEmployeeName}
                code={row.currentCustodianEmployeeCode ?? ''}
              />
            );
          }
          if (row.currentOrgUnitName) {
            return <span className="truncate text-xs font-medium">{row.currentOrgUnitName}</span>;
          }
          if (row.trackingMode === 'QuantityPooled' && row.allocatedQty > 0) {
            return <span className="text-xs text-muted-foreground">Nhiều đối tượng ({row.allocatedQty}/{row.totalQty})</span>;
          }
          return <span className="truncate text-xs text-muted-foreground">{row.currentLocationText || 'Kho chi nhánh'}</span>;
        },
      },
      {
        id: 'qtySummary',
        header: 'Còn / Tổng',
        accessorFn: (r) => r.availableQty,
        width: 100,
        align: 'right',
        filterType: 'number',
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">
            <span className="font-semibold text-foreground">{row.availableQty}</span>
            <span className="text-muted-foreground">/{row.totalQty}</span>
          </span>
        ),
      },
      {
        id: 'condition',
        header: 'Tình trạng',
        accessorKey: 'condition',
        width: 120,
        filterType: 'enum',
        filterOptions: Object.entries(ASSET_CONDITION_LABELS).map(([value, label]) => ({ value, label })),
        cell: ({ row }) => (
          <span className="text-xs">{ASSET_CONDITION_LABELS[row.condition] ?? row.condition}</span>
        ),
      },
      {
        id: 'ownerLegalEntityName',
        header: 'Pháp nhân',
        accessorKey: 'ownerLegalEntityName',
        width: 150,
        groupable: true,
        hidden: true,
      },
      {
        id: 'managingBranchName',
        header: 'Chi nhánh kho',
        accessorKey: 'managingBranchName',
        width: 140,
        groupable: true,
      },
      {
        id: 'trackingMode',
        header: 'Theo dõi',
        accessorKey: 'trackingMode',
        width: 135,
        hidden: true,
        cell: ({ row }) => <span className="text-xs">{TRACKING_MODE_LABELS[row.trackingMode] ?? row.trackingMode}</span>,
      },
      {
        id: 'dueReturnDate',
        header: 'Hạn trả',
        accessorKey: 'dueReturnDate',
        width: 110,
        filterType: 'date',
        cell: ({ row }) => {
          if (!row.dueReturnDate) return <span className="text-muted-foreground">—</span>;
          const overdue = row.status === 'OnLoan' && row.dueReturnDate.slice(0, 10) < new Date().toISOString().slice(0, 10);
          return (
            <span className={`text-xs tabular-nums ${overdue ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}`}>
              {hrmDate(row.dueReturnDate)}
            </span>
          );
        },
      },
    ];

    if (canViewFinancial) {
      cols.push(
        {
          id: 'originalCost',
          header: 'Nguyên giá',
          accessorKey: 'originalCost',
          width: 135,
          align: 'right',
          filterType: 'currency',
          hidden: true,
          cell: ({ row }) => (
            <span className="text-xs tabular-nums">{hrmMoney(row.originalCost)}</span>
          ),
        },
        {
          id: 'netBookValue',
          header: 'Giá trị còn lại',
          accessorKey: 'netBookValue',
          width: 135,
          align: 'right',
          filterType: 'currency',
          hidden: true,
          cell: ({ row }) => (
            <span className="text-xs tabular-nums">{hrmMoney(row.netBookValue)}</span>
          ),
        }
      );
    }

    return cols;
  }, [canViewFinancial]);

  const groupOptions = useMemo<DataGridGroupOption[]>(
    () => [
      { key: 'status', label: 'Trạng thái', getGroupKey: (r: AssetListItem) => r.status, getGroupLabel: (r: AssetListItem) => ASSET_STATUS_LABELS[r.status] ?? r.status },
      { key: 'categoryName', label: 'Nhóm tài sản', getGroupKey: (r: AssetListItem) => r.categoryName, getGroupLabel: (r: AssetListItem) => r.categoryName },
      { key: 'managingBranchName', label: 'Chi nhánh kho', getGroupKey: (r: AssetListItem) => r.managingBranchName || 'Chưa gán chi nhánh', getGroupLabel: (r: AssetListItem) => r.managingBranchName || 'Chưa gán chi nhánh' },
    ],
    []
  );

  const is403 = (error as { status?: number; statusCode?: number } | null)?.status === 403 ||
    (error as { status?: number; statusCode?: number } | null)?.statusCode === 403;

  const activeChips = (
    <>
      {query.legalEntityId && (
        <FilterChip
          label={`Pháp nhân: ${legalEntities.find((l) => l.id === query.legalEntityId)?.name ?? 'Đã chọn'}`}
          onRemove={() => setQuery({ ...query, legalEntityId: undefined, pageNumber: 1 })}
        />
      )}
      {query.categoryId && (
        <FilterChip
          label={`Nhóm: ${categories.find((c) => c.id === query.categoryId)?.name ?? 'Đã chọn'}`}
          onRemove={() => setQuery({ ...query, categoryId: undefined, pageNumber: 1 })}
        />
      )}
      {query.status && (
        <FilterChip
          label={`Trạng thái: ${ASSET_STATUS_LABELS[query.status] ?? query.status}`}
          onRemove={() => setQuery({ ...query, status: undefined, pageNumber: 1 })}
        />
      )}
      {query.overdueOnly && (
        <FilterChip
          label="Quá hạn mượn"
          onRemove={() => setQuery({ ...query, overdueOnly: false, pageNumber: 1 })}
        />
      )}
    </>
  );

  const clearFilters = () => {
    setSearchText('');
    setQuery({ ...LIST_DEFAULTS, pageSize: query.pageSize });
  };

  if (is403) {
    return (
      <PageContainer compact title="Quản lý tài sản" breadcrumbs={[{ label: 'Tài sản' }]}>
        <QueryErrorState
          error={error}
          title="Bạn chưa được cấp quyền xem danh sách tài sản (asset.item.view)"
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer
      compact
      title="Danh sách tài sản"
      subtitle="Quản lý vòng đời tài sản, công cụ dụng cụ, cấp phát và thu hồi theo pháp nhân."
      breadcrumbs={[{ label: 'Tài sản' }]}
      headerMeta={<span className="text-xs text-muted-foreground tabular-nums">({totalItems} mục)</span>}
      actions={
        <div className="flex items-center gap-2 lg:flex-nowrap">
          <Button type="button" size="sm" variant="outline" onClick={toggleKpi} title="Bật/tắt thống kê nhanh">
            <BarChart3 className="mr-1.5 h-3.5 w-3.5" />
            <span className="hidden sm:inline">KPI</span>
            {kpiOpen ? <ChevronUp className="ml-1 h-3.5 w-3.5" /> : <ChevronDown className="ml-1 h-3.5 w-3.5" />}
          </Button>
          <Can permission={ASSET_PERMISSIONS.itemCreate}>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingAsset(null);
                setFormOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              <span className="hidden sm:inline">Nhập tài sản</span>
            </Button>
          </Can>
        </div>
      }
    >
      {kpiOpen && (
        <CollapsibleCard title="Tổng quan tài sản nhanh" defaultOpen className="mb-2">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard
              label="Tổng tài sản hoạt động"
              value={summary?.totalAssets ?? 0}
              color="blue"
              onClick={() => setQuery({ ...query, status: undefined, overdueOnly: false, pageNumber: 1 })}
            />
            <StatCard
              label="Sẵn sàng trong kho"
              value={summary?.inStockCount ?? 0}
              color="green"
              onClick={() => setQuery({ ...query, status: 'InStock', overdueOnly: false, pageNumber: 1 })}
            />
            <StatCard
              label="Đang cấp phát"
              value={summary?.allocatedCount ?? 0}
              color="purple"
              onClick={() => setQuery({ ...query, status: 'Allocated', overdueOnly: false, pageNumber: 1 })}
            />
            <StatCard
              label="Cho mượn / Quá hạn"
              value={`${summary?.onLoanCount ?? 0} (${summary?.overdueLoanCount ?? 0} trễ)`}
              color={(summary?.overdueLoanCount ?? 0) > 0 ? 'red' : 'orange'}
              onClick={() => setQuery({ ...query, overdueOnly: true, status: undefined, pageNumber: 1 })}
            />
            <StatCard
              label="Chờ ký / Thu hồi nghỉ việc"
              value={`${summary?.pendingConfirmationCount ?? 0} / ${summary?.pendingClearanceCount ?? 0}`}
              color={(summary?.pendingClearanceCount ?? 0) > 0 ? 'red' : 'gray'}
            />
          </div>
        </CollapsibleCard>
      )}

      {rows.length === 0 && !isLoading && !isError && !query.searchTerm && !query.status && !query.categoryId && !query.legalEntityId ? (
        <EmptyState
          title="Chưa có tài sản nào trong phạm vi hiển thị"
          description="Bắt đầu nhập kho Laptop, Thiết bị văn phòng hoặc Công cụ dụng cụ để theo dõi cấp phát."
          action={
            <Can permission={ASSET_PERMISSIONS.itemCreate}>
              <Button size="md" onClick={() => { setEditingAsset(null); setFormOpen(true); }}>
                <Plus className="mr-1.5 h-4 w-4" />
                Nhập tài sản đầu tiên
              </Button>
            </Can>
          }
        />
      ) : (
        <BaseDataGrid<AssetListItem>
          data={rows}
          columns={columns}
          keyExtractor={(r) => r.id}
          gridStorageKey="assets_registry_list"
          defaultRowHeight="normal"
          showColumnLetters
          enableExcelMode
          enableConditionalFormatting
          enablePagination={false}
          groupOptions={groupOptions}
          loading={isLoading}
          isError={isError}
          errorMessage={(error as { message?: string } | null)?.message ?? 'Không tải được danh sách tài sản.'}
          onRetry={() => refetch()}
          emptyText="Không tìm thấy tài sản nào phù hợp bộ lọc."
          searchQuery={searchText}
          onSearchQueryChange={setSearchText}
          onRefresh={() => refetch()}
          onRowClick={(row) => setDetailAssetId(row.id)}
          className="min-h-[360px] max-h-[calc(100dvh-200px)] short:min-h-[240px] short:max-h-[calc(100dvh-72px)]"
          toolbarExtraLeft={
            <div className="flex items-center gap-2 shrink-0">
              <CustomSelect
                size="sm"
                isClearable
                ariaLabel="Lọc theo pháp nhân"
                placeholder="Mọi pháp nhân"
                containerClassName="w-36 sm:w-44"
                value={query.legalEntityId ?? ''}
                onChange={(v) => setQuery({ ...query, legalEntityId: v || undefined, pageNumber: 1 })}
                options={legalEntities.map((le) => ({ value: le.id, label: le.name }))}
              />
              <CustomSelect
                size="sm"
                isClearable
                ariaLabel="Lọc theo nhóm"
                placeholder="Mọi nhóm TS"
                containerClassName="w-36 sm:w-44 hidden md:block"
                value={query.categoryId ?? ''}
                onChange={(v) => setQuery({ ...query, categoryId: v || undefined, pageNumber: 1 })}
                options={categories.map((c) => ({ value: c.id, label: c.name }))}
              />
              <CustomSelect
                size="sm"
                isClearable
                ariaLabel="Lọc theo trạng thái"
                placeholder="Mọi trạng thái"
                containerClassName="w-32 sm:w-40"
                value={query.status ?? ''}
                onChange={(v) => setQuery({ ...query, status: v || undefined, pageNumber: 1 })}
                options={Object.entries(ASSET_STATUS_LABELS).map(([value, label]) => ({ value, label }))}
              />
            </div>
          }
          customFilterChips={
            query.legalEntityId || query.categoryId || query.status || query.overdueOnly ? (
              <div className="flex items-center gap-1.5">
                {activeChips}
                <Button type="button" size="xs" variant="ghost" onClick={clearFilters}>
                  <RefreshCw className="mr-1 h-3 w-3" />
                  Xóa lọc
                </Button>
              </div>
            ) : undefined
          }
          renderRowActions={(row) => (
            <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                title="Tem QR"
                aria-label={`In tem QR ${row.assetCode}`}
                onClick={() => setQrAsset(row)}
              >
                <QrCode className="h-3.5 w-3.5" />
              </Button>
              <Can permission={ASSET_PERMISSIONS.allocationExecute}>
                {row.availableQty > 0 && !['PendingDisposal', 'Disposed', 'Lost', 'WrittenOff'].includes(row.status) && (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    title="Cấp phát nhanh"
                    onClick={() => setOpState({ mode: 'allocate', asset: row })}
                  >
                    <PackageCheck className="mr-1 h-3 w-3" />
                    Cấp
                  </Button>
                )}
              </Can>
            </div>
          )}
          footerSummary={() => (
            <ServerPagination
              page={query.pageNumber}
              pageSize={query.pageSize}
              totalItems={totalItems}
              isFetching={isFetching}
              itemLabel="tài sản"
              onPageChange={(page) => setQuery({ ...query, pageNumber: page })}
              onPageSizeChange={(pageSize) => setQuery({ ...query, pageSize, pageNumber: 1 })}
            />
          )}
        />
      )}

      <AssetDetailDrawer
        assetId={detailAssetId}
        onClose={() => setDetailAssetId(null)}
        onEdit={(asset) => {
          setEditingAsset(asset);
          setFormOpen(true);
        }}
        onOperate={(mode, asset, allocation) => setOpState({ mode, asset, allocation })}
        onShowQr={(asset) => setQrAsset(asset)}
      />

      <AssetFormModal
        isOpen={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingAsset(null);
        }}
        editingAsset={editingAsset}
        defaultLegalEntityId={query.legalEntityId}
        onReloadConflict={() => {
          refetch();
          setFormOpen(false);
        }}
      />

      <AssetOperationModal
        isOpen={Boolean(opState)}
        onClose={() => setOpState(null)}
        mode={opState?.mode ?? 'allocate'}
        asset={opState?.asset ?? null}
        allocation={opState?.allocation ?? null}
        onReloadConflict={() => {
          refetch();
          setOpState(null);
        }}
      />

      {qrAsset && (
        <QrLabelModal
          isOpen={Boolean(qrAsset)}
          onClose={() => setQrAsset(null)}
          assetCode={qrAsset.assetCode}
          assetName={qrAsset.name}
          legalEntityName={qrAsset.ownerLegalEntityName}
          serialNumber={qrAsset.serialNumber}
        />
      )}
    </PageContainer>
  );
};
