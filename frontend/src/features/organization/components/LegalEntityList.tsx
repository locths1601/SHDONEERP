import React, { useState } from 'react';
import { Plus, Eye, Edit2, Trash2, CircleDot, Landmark } from 'lucide-react';
import { ListToolbar } from '../../../components/common/ListToolbar';
import { QuickFilterPopover } from '../../../components/common/datagrid/QuickFilterPopover';
import { DataGrid, Column } from '../../../components/common/DataGrid';
import { Button } from '../../../components/common/Button';
import { ConfirmDialog } from '../../../components/common/Modal';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { Can } from '../../../components/common/AuthGuards';
import { formatUtcDate } from '../../../lib/utils';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { LegalEntityDto, LegalEntityFilterQuery } from '../types';
import { useLegalEntitiesPaged, useDeleteLegalEntity } from '../hooks/useLegalEntities';
import { LegalEntityFormDrawer } from './LegalEntityFormDrawer';
import { LegalEntityDetailDrawer } from './LegalEntityDetailDrawer';

const DEFAULT_QUERY: LegalEntityFilterQuery = {
  page: 1,
  pageSize: 20,
  searchTerm: '',
  status: '',
  sortBy: 'CreatedAtUtc',
  sortOrder: 'DESC',
};

const STATUS_LABELS: Record<string, string> = {
  Active: 'Hoạt động',
  Inactive: 'Tạm ngưng',
  UnderLiquidation: 'Đang giải thể',
};

export const LegalEntityList: React.FC = () => {
  const [query, setQuery] = useUrlQueryState<LegalEntityFilterQuery>(DEFAULT_QUERY, {
    page: 'number',
    pageSize: 'number',
  });

  const [formDrawerOpen, setFormDrawerOpen] = useState(false);
  const [selectedEntityForEdit, setSelectedEntityForEdit] = useState<LegalEntityDto | null>(null);
  const [detailEntityId, setDetailEntityId] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [entityToDelete, setEntityToDelete] = useState<LegalEntityDto | null>(null);

  const { data, isLoading, isError, error, refetch, isFetching } = useLegalEntitiesPaged(query);
  const deleteMutation = useDeleteLegalEntity();

  const hasFilters = Boolean(query.searchTerm || query.status);

  const handleOpenCreate = () => {
    setSelectedEntityForEdit(null);
    setFormDrawerOpen(true);
  };

  const handleOpenEdit = (entity: LegalEntityDto) => {
    setSelectedEntityForEdit(entity);
    setFormDrawerOpen(true);
  };

  const handleOpenDelete = (entity: LegalEntityDto) => {
    setEntityToDelete(entity);
    setDeleteConfirmOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (entityToDelete) {
      await deleteMutation.mutateAsync(entityToDelete.id);
      setDeleteConfirmOpen(false);
      setEntityToDelete(null);
    }
  };

  const columns: Column<LegalEntityDto>[] = [
    {
      key: 'code',
      header: 'Mã Pháp nhân',
      width: '150px',
      stickyLeft: true,
      render: (row) => (
        <span className="font-mono font-bold text-xs bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 px-2 py-0.5 rounded border border-slate-200/80 dark:border-slate-700">
          {row.code}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Tên Pháp nhân / Đơn vị',
      minWidth: '240px',
      render: (row) => (
        <div className="min-w-0">
          <span className="font-semibold text-slate-900 dark:text-slate-100 block truncate" title={row.name}>
            {row.name}
          </span>
          {row.tradingName && (
            <span className="text-xs text-slate-500 dark:text-slate-400 block truncate">{row.tradingName}</span>
          )}
        </div>
      ),
    },
    {
      key: 'taxCode',
      header: 'Mã số thuế',
      width: '140px',
      render: (row) => <span className="text-slate-600 dark:text-slate-300 font-mono text-xs tabular-nums">{row.taxCode || '—'}</span>,
    },
    {
      key: 'contact',
      header: 'Liên hệ',
      width: '190px',
      render: (row) => (
        <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5 min-w-0">
          {row.phoneNumber && <div className="tabular-nums">{row.phoneNumber}</div>}
          {row.email && <div className="truncate text-slate-400 dark:text-slate-400" title={row.email}>{row.email}</div>}
          {!row.phoneNumber && !row.email && <div className="text-slate-400">—</div>}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '135px',
      render: (row) => (
        <StatusBadge
          status={row.status}
          label={STATUS_LABELS[row.status] ?? row.status}
          tone={row.status === 'Active' ? 'success' : row.status === 'UnderLiquidation' ? 'danger' : 'warning'}
          size="sm"
        />
      ),
    },
    {
      key: 'createdAtUtc',
      header: 'Ngày tạo',
      width: '130px',
      render: (row) => <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{formatUtcDate(row.createdAtUtc)}</span>,
    },
    {
      key: 'actions',
      header: 'Thao tác',
      width: '116px',
      align: 'right',
      stickyRight: true,
      render: (row) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setDetailEntityId(row.id)}
            className="h-[23px] w-[23px] inline-flex items-center justify-center text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
            title="Xem chi tiết"
            aria-label={`Xem chi tiết ${row.name}`}
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <Can permission="org.legal_entity.edit">
            <button
              type="button"
              onClick={() => handleOpenEdit(row)}
              className="h-[23px] w-[23px] inline-flex items-center justify-center text-slate-500 hover:text-amber-600 dark:text-slate-400 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
              title="Chỉnh sửa"
              aria-label={`Chỉnh sửa ${row.name}`}
            >
              <Edit2 className="w-3.5 h-3.5" />
            </button>
          </Can>
          <Can permission="org.legal_entity.delete">
            <button
              type="button"
              onClick={() => handleOpenDelete(row)}
              className="h-[23px] w-[23px] inline-flex items-center justify-center text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors cursor-pointer"
              title="Xóa pháp nhân"
              aria-label={`Xóa ${row.name}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </Can>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-2.5 w-full min-w-0">
      <ListToolbar
        searchTerm={query.searchTerm}
        onSearchChange={(searchTerm) => setQuery((prev) => ({ ...prev, searchTerm, page: 1 }))}
        searchPlaceholder="Tìm kiếm theo mã, tên, MST, email..."
        onRefresh={() => refetch()}
        isRefreshing={isFetching}
        filters={
          <QuickFilterPopover
            query={query}
            storageKey="shd_filters_legal_entities"
            matchCount={data?.totalItems}
            onChange={(patch) => setQuery((prev) => ({ ...prev, ...patch, page: 1 }))}
            fields={[
              {
                id: 'status',
                label: 'Trạng thái',
                icon: CircleDot,
                options: [
                  { value: 'Active', label: 'Đang hoạt động' },
                  { value: 'Inactive', label: 'Tạm ngưng' },
                  { value: 'UnderLiquidation', label: 'Đang giải thể' },
                ],
              },
            ]}
          />
        }
        filterChips={
          query.status
            ? [
                {
                  key: 'status',
                  label: `Trạng thái: ${STATUS_LABELS[query.status] ?? query.status}`,
                  onRemove: () => setQuery((prev) => ({ ...prev, status: '', page: 1 })),
                },
              ]
            : []
        }
        onResetFilters={() => setQuery(DEFAULT_QUERY)}
        primaryAction={
          <Can permission="org.legal_entity.create">
            <Button size="sm" onClick={handleOpenCreate} icon={<Plus className="w-4 h-4" />}>
              Thêm Pháp nhân
            </Button>
          </Can>
        }
      />

      <DataGrid
        columns={columns}
        data={data?.items}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được danh sách pháp nhân"
        page={data?.page || query.page || 1}
        pageSize={data?.pageSize || query.pageSize || 20}
        totalItems={data?.totalItems || 0}
        totalPages={data?.totalPages || 0}
        onPageChange={(page) => setQuery((prev) => ({ ...prev, page }))}
        onPageSizeChange={(pageSize) => setQuery((prev) => ({ ...prev, pageSize, page: 1 }))}
        onRowClick={(row) => setDetailEntityId(row.id)}
        emptyIcon={<Landmark className="w-6 h-6" />}
        emptyTitle={hasFilters ? 'Không tìm thấy pháp nhân phù hợp' : 'Chưa có pháp nhân nào'}
        emptyDescription={
          hasFilters
            ? 'Thử xóa bộ lọc hoặc đổi từ khóa tìm kiếm.'
            : 'Khai báo công ty thành viên hoặc pháp nhân đầu tiên trong hệ sinh thái SHD Corp.'
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" onClick={() => setQuery(DEFAULT_QUERY)}>
              Xóa bộ lọc
            </Button>
          ) : (
            <Can permission="org.legal_entity.create">
              <Button size="sm" onClick={handleOpenCreate} icon={<Plus className="w-4 h-4" />}>
                Thêm Pháp nhân đầu tiên
              </Button>
            </Can>
          )
        }
      />

      <LegalEntityFormDrawer
        isOpen={formDrawerOpen}
        onClose={() => setFormDrawerOpen(false)}
        entityToEdit={selectedEntityForEdit}
      />

      <LegalEntityDetailDrawer
        entityId={detailEntityId}
        onClose={() => setDetailEntityId(null)}
        onEdit={() => {
          if (detailEntityId && data?.items) {
            const found = data.items.find((x) => x.id === detailEntityId);
            if (found) {
              setDetailEntityId(null);
              handleOpenEdit(found);
            }
          }
        }}
      />

      <ConfirmDialog
        isOpen={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Xác nhận xóa Pháp nhân"
        message={`Bạn có chắc chắn muốn xóa pháp nhân "${entityToDelete?.name}" (${entityToDelete?.code})? Hành động này sẽ chuyển trạng thái pháp nhân sang đã xóa mềm.`}
        confirmLabel="Xác nhận xóa"
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
};
