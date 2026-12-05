import React, { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { BaseDataGrid, type DataGridColumn } from '@/components/common/datagrid/index';
import {
  Button,
  CustomSelect,
  EmptyState,
  PageContainer,
  ServerPagination,
  StatusBadge,
} from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import { QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { useLegalEntityLookup } from '@/features/hrm-shared/useLegalEntityLookup';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { hrmDate } from '@/lib/hrmFormat';
import { formatUtcDateTime } from '@/lib/utils';
import { ASSET_PERMISSIONS, useAssetRequests } from '../api';
import { AssetRequestDetailDrawer } from '../components/AssetRequestDetailDrawer';
import { AssetRequestFormModal } from '../components/AssetRequestFormModal';
import {
  ASSET_REQUEST_STATUS_LABELS,
  ASSET_REQUEST_TYPE_LABELS,
  type AssetRequestListItem,
  type AssetRequestListQuery,
} from '../types';

const DEFAULTS: AssetRequestListQuery = { pageNumber: 1, pageSize: 25, pendingOnly: false };
const KINDS = { pageNumber: 'number', pageSize: 'number', pendingOnly: 'boolean' } as const;
const KEYS: Array<keyof AssetRequestListQuery & string> = [
  'searchTerm',
  'legalEntityId',
  'status',
  'requestType',
  'pendingOnly',
  'pageNumber',
  'pageSize',
];

export const AssetRequestsPage: React.FC = () => {
  const [query, setQuery] = useUrlQueryState<AssetRequestListQuery>(DEFAULTS, KINDS, KEYS);
  const [searchText, setSearchText] = useState(query.searchTerm ?? '');
  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  const { data: legalEntities = [] } = useLegalEntityLookup();
  const { data, isLoading, isFetching, isError, error, refetch } = useAssetRequests(query);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if ((query.searchTerm ?? '') !== searchText.trim()) {
        setQuery({ ...query, searchTerm: searchText.trim() || undefined, pageNumber: 1 });
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchText, query, setQuery]);

  const rows = data?.items ?? [];
  const totalItems = data?.totalItems ?? 0;

  const columns = useMemo<DataGridColumn<AssetRequestListItem>[]>(
    () => [
      {
        id: 'requestNo',
        header: 'Mã phiếu',
        accessorKey: 'requestNo',
        width: 155,
        pinned: 'left',
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-blue-700 dark:text-sky-400">{row.requestNo}</span>
        ),
      },
      {
        id: 'targetEmployee',
        header: 'Nhân sự nhận',
        accessorFn: (r) => `${r.targetEmployeeName} (${r.targetEmployeeCode})`,
        minWidth: 195,
        cell: ({ row }) => (
          <EmployeeNameTag employeeId={row.targetEmployeeId} name={row.targetEmployeeName} code={row.targetEmployeeCode} />
        ),
      },
      {
        id: 'categoriesSummary',
        header: 'Tài sản đề xuất',
        accessorKey: 'categoriesSummary',
        minWidth: 210,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="truncate font-medium text-foreground" title={row.categoriesSummary}>
              {row.categoriesSummary || '—'}
            </div>
            <div className="truncate text-[11px] text-muted-foreground" title={row.reason}>
              {row.reason}
            </div>
          </div>
        ),
      },
      {
        id: 'requestType',
        header: 'Loại yêu cầu',
        accessorKey: 'requestType',
        width: 155,
        cell: ({ row }) => <span className="text-xs">{ASSET_REQUEST_TYPE_LABELS[row.requestType] ?? row.requestType}</span>,
      },
      {
        id: 'status',
        header: 'Trạng thái',
        accessorKey: 'status',
        width: 185,
        cell: ({ row }) => (
          <StatusBadge
            status={row.status}
            label={ASSET_REQUEST_STATUS_LABELS[row.status] ?? row.status}
            size="sm"
          />
        ),
      },
      {
        id: 'progress',
        header: 'Đã cấp / YC',
        accessorFn: (r) => r.totalFulfilledQty,
        width: 105,
        align: 'right',
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">
            <span className="font-semibold">{row.totalFulfilledQty}</span>/{row.totalRequestedQty}
          </span>
        ),
      },
      {
        id: 'neededByDate',
        header: 'Ngày cần',
        accessorKey: 'neededByDate',
        width: 105,
        cell: ({ row }) => <span className="text-xs tabular-nums">{hrmDate(row.neededByDate)}</span>,
      },
      {
        id: 'createdAtUtc',
        header: 'Ngày tạo',
        accessorKey: 'createdAtUtc',
        width: 135,
        cell: ({ row }) => <span className="text-xs tabular-nums">{formatUtcDateTime(row.createdAtUtc)}</span>,
      },
    ],
    []
  );

  const errStatus = (error as { status?: number; statusCode?: number } | null);
  if (errStatus?.status === 403 || errStatus?.statusCode === 403) {
    return (
      <PageContainer compact title="Đề xuất cấp phát tài sản" breadcrumbs={[{ label: 'Tài sản', href: '/assets' }, { label: 'Đề xuất cấp phát' }]}>
        <QueryErrorState error={error} title="Bạn không có quyền xem danh sách đề xuất cấp phát (asset.request.view)" />
      </PageContainer>
    );
  }

  return (
    <PageContainer
      compact
      title="Đề xuất & Duyệt cấp phát"
      subtitle="Tiếp nhận yêu cầu cấp phát/mượn tài sản từ nhân sự, phê duyệt và xuất kho theo phiếu."
      breadcrumbs={[{ label: 'Tài sản', href: '/assets' }, { label: 'Đề xuất cấp phát' }]}
      headerMeta={<span className="text-xs text-muted-foreground tabular-nums">({totalItems} phiếu)</span>}
      actions={
        <Can permission={ASSET_PERMISSIONS.requestCreate}>
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            <span className="hidden sm:inline">Tạo đề xuất</span>
          </Button>
        </Can>
      }
    >
      {rows.length === 0 && !isLoading && !isError && !query.searchTerm && !query.status && !query.legalEntityId && !query.pendingOnly ? (
        <EmptyState
          title="Chưa có phiếu đề xuất cấp phát nào"
          description="Nhân sự có thể tự đề xuất tại mục 'Tài sản của tôi' hoặc bạn có thể tạo phiếu đề xuất thay cho nhân sự tại đây."
          action={
            <Can permission={ASSET_PERMISSIONS.requestCreate}>
              <Button size="md" onClick={() => setCreateOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Tạo phiếu đề xuất đầu tiên
              </Button>
            </Can>
          }
        />
      ) : (
        <BaseDataGrid<AssetRequestListItem>
          data={rows}
          columns={columns}
          keyExtractor={(r) => r.id}
          gridStorageKey="assets_requests_list"
          defaultRowHeight="normal"
          showColumnLetters
          enableExcelMode
          enablePagination={false}
          loading={isLoading}
          isError={isError}
          errorMessage={(error as { message?: string } | null)?.message ?? 'Không tải được danh sách đề xuất.'}
          onRetry={() => refetch()}
          emptyText="Không có phiếu đề xuất nào khớp bộ lọc."
          searchQuery={searchText}
          onSearchQueryChange={setSearchText}
          onRefresh={() => refetch()}
          onRowClick={(row) => setDetailId(row.id)}
          className="min-h-[360px] max-h-[calc(100dvh-200px)] short:min-h-[240px] short:max-h-[calc(100dvh-72px)]"
          toolbarExtraLeft={
            <div className="flex items-center gap-2 shrink-0">
              <CustomSelect
                size="sm"
                isClearable
                ariaLabel="Pháp nhân"
                placeholder="Mọi pháp nhân"
                containerClassName="w-36 sm:w-44"
                value={query.legalEntityId ?? ''}
                onChange={(v) => setQuery({ ...query, legalEntityId: v || undefined, pageNumber: 1 })}
                options={legalEntities.map((le) => ({ value: le.id, label: le.name }))}
              />
              <CustomSelect
                size="sm"
                isClearable
                ariaLabel="Trạng thái"
                placeholder="Mọi trạng thái"
                containerClassName="w-36 sm:w-44"
                value={query.status ?? ''}
                onChange={(v) => setQuery({ ...query, status: v || undefined, pageNumber: 1 })}
                options={Object.entries(ASSET_REQUEST_STATUS_LABELS).map(([value, label]) => ({ value, label }))}
              />
              <Button
                type="button"
                size="sm"
                variant={query.pendingOnly ? 'primary' : 'outline'}
                onClick={() => setQuery({ ...query, pendingOnly: !query.pendingOnly, pageNumber: 1 })}
              >
                Cần duyệt / Xuất kho
              </Button>
            </div>
          }
          footerSummary={() => (
            <ServerPagination
              page={query.pageNumber}
              pageSize={query.pageSize}
              totalItems={totalItems}
              isFetching={isFetching}
              itemLabel="phiếu"
              onPageChange={(page) => setQuery({ ...query, pageNumber: page })}
              onPageSizeChange={(pageSize) => setQuery({ ...query, pageSize, pageNumber: 1 })}
            />
          )}
        />
      )}

      <AssetRequestFormModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        defaultLegalEntityId={query.legalEntityId}
      />

      <AssetRequestDetailDrawer requestId={detailId} onClose={() => setDetailId(null)} />
    </PageContainer>
  );
};
