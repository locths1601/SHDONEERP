import React, { useState } from 'react';
import { Eye, Plus, Edit2, Trash2, MapPin } from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { Can } from '../../../components/common/AuthGuards';
import { ConfirmDialog } from '../../../components/common/Modal';
import { DataGrid, Column } from '../../../components/common/DataGrid';
import { ListToolbar } from '../../../components/common/ListToolbar';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { Branch, BranchFilter } from '../branches';
import { useBranches, useDeleteBranch } from '../hooks/useBranches';
import { BranchDetailDrawer } from './BranchDetailDrawer';
import { BranchFormDrawer } from './BranchFormDrawer';

const DEFAULT_QUERY: BranchFilter = {
  page: 1,
  pageSize: 20,
  searchTerm: '',
  sortBy: 'CreatedAtUtc',
  sortOrder: 'DESC',
};

const STATUS_LABELS: Record<string, string> = {
  Active: 'Hoạt động',
  Inactive: 'Tạm ngưng',
  UnderLiquidation: 'Đang giải thể',
};

export const BranchList: React.FC = () => {
  const [query, setQuery] = useUrlQueryState<BranchFilter>(DEFAULT_QUERY, {
    page: 'number',
    pageSize: 'number',
  });
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Branch | null>(null);

  const { data, isLoading, isError, error, refetch, isFetching } = useBranches(query);
  const deleteMutation = useDeleteBranch();

  const hasFilters = Boolean(query.searchTerm);

  const columns: Column<Branch>[] = [
    {
      key: 'code',
      header: 'Mã cơ sở',
      width: '140px',
      stickyLeft: true,
      render: (row) => (
        <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
          <MapPin className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
          <span>{row.code}</span>
        </div>
      ),
    },
    {
      key: 'name',
      header: 'Tên cơ sở / Chi nhánh',
      minWidth: '210px',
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
      key: 'businessUnit',
      header: 'Đơn vị kinh doanh (BU)',
      render: (row) => (
        <span className="text-slate-600 dark:text-slate-300 text-xs">
          {row.businessUnitCode ? (
            <>
              <span className="font-mono font-medium">{row.businessUnitCode}</span> — {row.businessUnitName}
            </>
          ) : (
            <span className="text-slate-400 italic">Trực thuộc Pháp nhân</span>
          )}
        </span>
      ),
    },
    {
      key: 'address',
      header: 'Địa chỉ',
      render: (row) => (
        <span className="text-slate-600 dark:text-slate-300 text-xs truncate max-w-xs block" title={row.address ?? ''}>
          {row.address || '—'}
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
          label={STATUS_LABELS[row.status] ?? row.status}
          tone={row.status === 'Active' ? 'success' : row.status === 'UnderLiquidation' ? 'danger' : 'warning'}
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
          <Can permission="org.branch.edit">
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
          <Can permission="org.branch.delete">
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
        searchPlaceholder="Tìm theo mã, tên hoặc địa chỉ cơ sở..."
        onRefresh={() => {
          void refetch();
        }}
        isRefreshing={isFetching}
        primaryAction={
          <Can permission="org.branch.create">
            <Button
              size="sm"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              Tạo cơ sở / chi nhánh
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
        errorTitle="Không tải được danh sách cơ sở đào tạo"
        emptyIcon={<MapPin className="h-6 w-6" />}
        emptyTitle={hasFilters ? 'Không tìm thấy cơ sở phù hợp' : 'Chưa có cơ sở đào tạo / chi nhánh'}
        emptyDescription={
          hasFilters
            ? 'Thử xóa từ khóa tìm kiếm để xem toàn bộ cơ sở thuộc phạm vi của bạn.'
            : 'Chưa có cơ sở nào thuộc phạm vi phân quyền hiện tại.'
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" onClick={() => setQuery(DEFAULT_QUERY)}>
              Xóa tìm kiếm
            </Button>
          ) : (
            <Can permission="org.branch.create">
              <Button
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                Tạo cơ sở đầu tiên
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

      <BranchFormDrawer isOpen={formOpen} onClose={() => setFormOpen(false)} branch={editing} />
      <BranchDetailDrawer id={detailId} onClose={() => setDetailId(null)} />
      <ConfirmDialog
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) {
            deleteMutation.mutate(deleting.id, { onSuccess: () => setDeleting(null) });
          }
        }}
        title="Ngừng hoạt động cơ sở đào tạo"
        message={`Bạn có chắc chắn muốn ngừng hoạt động cơ sở "${deleting?.name ?? ''}" (${deleting?.code ?? ''})?`}
        confirmLabel="Ngừng hoạt động"
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
};
