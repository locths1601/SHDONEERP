import React, { useState } from 'react';
import { Eye, Plus, Edit2, Trash2, Layers } from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { Can } from '../../../components/common/AuthGuards';
import { ConfirmDialog } from '../../../components/common/Modal';
import { DataGrid, Column } from '../../../components/common/DataGrid';
import { ListToolbar } from '../../../components/common/ListToolbar';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { BusinessUnit, BusinessUnitFilter } from '../businessUnits';
import { useBusinessUnits, useDeleteBusinessUnit } from '../hooks/useBusinessUnits';
import { BusinessUnitDetailDrawer } from './BusinessUnitDetailDrawer';
import { BusinessUnitFormDrawer } from './BusinessUnitFormDrawer';

const DEFAULT_QUERY: BusinessUnitFilter = {
  page: 1,
  pageSize: 20,
  searchTerm: '',
  sortBy: 'CreatedAtUtc',
  sortOrder: 'DESC',
};

export const BusinessUnitList: React.FC = () => {
  const [query, setQuery] = useUrlQueryState<BusinessUnitFilter>(DEFAULT_QUERY, {
    page: 'number',
    pageSize: 'number',
  });
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BusinessUnit | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<BusinessUnit | null>(null);
  const { data, isLoading, isError, error, refetch, isFetching } = useBusinessUnits(query);
  const deleteMutation = useDeleteBusinessUnit();

  const hasFilters = Boolean(query.searchTerm);

  const columns: Column<BusinessUnit>[] = [
    {
      key: 'code',
      header: 'Mã đơn vị',
      width: '150px',
      stickyLeft: true,
      render: (row) => (
        <span className="font-mono text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 px-2 py-0.5 rounded border border-slate-200/80 dark:border-slate-700">
          {row.code}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Tên đơn vị',
      minWidth: '220px',
      render: (row) => <span className="font-semibold text-slate-900 dark:text-slate-100">{row.name}</span>,
    },
    {
      key: 'legalEntity',
      header: 'Pháp nhân',
      render: (row) => (
        <span className="text-slate-600 dark:text-slate-300 text-xs">
          <span className="font-mono font-medium">{row.legalEntityCode}</span> — {row.legalEntityName}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '130px',
      render: (row) => (
        <StatusBadge
          status={row.status}
          label={row.status === 'Active' ? 'Hoạt động' : row.status === 'Inactive' ? 'Tạm ngưng' : 'Đang giải thể'}
          tone={row.status === 'Active' ? 'success' : row.status === 'Inactive' ? 'warning' : 'danger'}
          size="sm"
        />
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      width: '116px',
      align: 'right',
      stickyRight: true,
      render: (row) => (
        <div className="flex justify-end gap-1" onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            title="Xem chi tiết"
            aria-label={`Xem ${row.code}`}
            onClick={() => setDetailId(row.id)}
            className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-400 transition-colors cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <Can permission="org.business_unit.edit">
            <button
              type="button"
              title="Chỉnh sửa"
              aria-label={`Sửa ${row.code}`}
              onClick={() => {
                setEditing(row);
                setFormOpen(true);
              }}
              className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-amber-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-amber-400 transition-colors cursor-pointer"
            >
              <Edit2 className="h-3.5 w-3.5" />
            </button>
          </Can>
          <Can permission="org.business_unit.delete">
            <button
              type="button"
              title="Ngừng hoạt động"
              aria-label={`Ngừng ${row.code}`}
              onClick={() => setDeleting(row)}
              className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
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
        onSearchChange={(searchTerm) => setQuery((current) => ({ ...current, searchTerm, page: 1 }))}
        searchPlaceholder="Tìm theo mã hoặc tên đơn vị..."
        onRefresh={() => {
          void refetch();
        }}
        isRefreshing={isFetching}
        primaryAction={
          <Can permission="org.business_unit.create">
            <Button
              size="sm"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              Tạo đơn vị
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
        errorTitle="Không tải được danh sách đơn vị kinh doanh"
        emptyIcon={<Layers className="h-6 w-6" />}
        emptyTitle={hasFilters ? 'Không tìm thấy đơn vị phù hợp' : 'Chưa có đơn vị kinh doanh'}
        emptyDescription={
          hasFilters ? 'Thử xóa từ khóa tìm kiếm.' : 'Không có dữ liệu phù hợp với phạm vi quyền hiện tại.'
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" onClick={() => setQuery(DEFAULT_QUERY)}>
              Xóa tìm kiếm
            </Button>
          ) : (
            <Can permission="org.business_unit.create">
              <Button
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                Tạo đơn vị đầu tiên
              </Button>
            </Can>
          )
        }
        page={data?.page ?? query.page}
        pageSize={data?.pageSize ?? query.pageSize}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages ?? 0}
        onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
        onPageSizeChange={(pageSize) => setQuery((current) => ({ ...current, pageSize, page: 1 }))}
        onRowClick={(row) => setDetailId(row.id)}
      />

      <BusinessUnitFormDrawer isOpen={formOpen} onClose={() => setFormOpen(false)} businessUnit={editing} />
      <BusinessUnitDetailDrawer id={detailId} onClose={() => setDetailId(null)} />
      <ConfirmDialog
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) {
            deleteMutation.mutate(deleting.id, { onSuccess: () => setDeleting(null) });
          }
        }}
        title="Ngừng đơn vị kinh doanh"
        message={`Bạn có chắc muốn ngừng "${deleting?.name ?? ''}"? Thao tác không xóa dữ liệu chi nhánh.`}
        confirmLabel="Ngừng hoạt động"
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
};
