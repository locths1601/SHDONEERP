import React, { useState } from 'react';
import { Plus, Eye, Trash2, User, Building, CircleDot, BookUser } from 'lucide-react';
import { ListToolbar } from '../../../components/common/ListToolbar';
import { QuickFilterPopover } from '../../../components/common/datagrid/QuickFilterPopover';
import { DataGrid, Column } from '../../../components/common/DataGrid';
import { Button } from '../../../components/common/Button';
import { ConfirmDialog } from '../../../components/common/Modal';
import { Can } from '../../../components/common/AuthGuards';
import { formatUtcDate } from '../../../lib/utils';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { PartyListItemDto, PartyFilterQuery } from '../types';
import { usePartiesPaged, useDeleteParty } from '../hooks/useParties';
import { PartyFormDrawer } from './PartyFormDrawer';
import { PartyDetailDrawer } from './PartyDetailDrawer';
import { StatusBadge } from '@/components/common/StatusBadge';

const PARTY_TYPE_TABS: Array<{ value: string; label: string; title: string; icon?: React.ReactNode }> = [
  { value: '', label: 'Tất cả', title: 'Tất cả đối tượng' },
  { value: 'Person', label: 'Cá nhân', title: 'Học viên & Cá nhân (Person)', icon: <User className="w-3.5 h-3.5" /> },
  { value: 'Organization', label: 'Tổ chức', title: 'Đối tác & Tổ chức (Organization)', icon: <Building className="w-3.5 h-3.5" /> },
];

const DEFAULT_QUERY: PartyFilterQuery = {
  pageNumber: 1,
  pageSize: 20,
  searchTerm: '',
  partyType: '',
  status: '',
  sortBy: 'CreatedAtUtc',
  sortOrder: 'DESC',
};

export const PartyList: React.FC = () => {
  const [query, setQuery] = useUrlQueryState<PartyFilterQuery>(DEFAULT_QUERY, {
    pageNumber: 'number',
    pageSize: 'number',
  });

  const [formDrawerOpen, setFormDrawerOpen] = useState(false);
  const [detailPartyId, setDetailPartyId] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [partyToDelete, setPartyToDelete] = useState<PartyListItemDto | null>(null);

  const { data, isLoading, isError, error, refetch, isFetching } = usePartiesPaged(query);
  const deleteMutation = useDeleteParty();

  const hasFilters = Boolean(query.searchTerm || query.partyType || query.status);

  const handleOpenCreate = () => setFormDrawerOpen(true);
  const handleOpenDetail = (party: PartyListItemDto) => setDetailPartyId(party.id);
  const handleOpenDelete = (party: PartyListItemDto) => {
    setPartyToDelete(party);
    setDeleteConfirmOpen(true);
  };

  const handleConfirmDelete = () => {
    if (partyToDelete) {
      deleteMutation.mutate(partyToDelete.id, {
        onSuccess: () => {
          setDeleteConfirmOpen(false);
          setPartyToDelete(null);
        },
      });
    }
  };

  const columns: Column<PartyListItemDto>[] = [
    {
      key: 'code',
      header: 'Mã định danh',
      width: '140px',
      stickyLeft: true,
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline">
          {row.code}
        </span>
      ),
    },
    {
      key: 'partyType',
      header: 'Loại Party',
      width: '130px',
      render: (row) => (
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium border ${
            row.partyType === 'Person'
              ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-sky-300 border-blue-200 dark:border-blue-800/80'
              : 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/80'
          }`}
        >
          {row.partyType === 'Person' ? <User className="w-3 h-3" /> : <Building className="w-3 h-3" />}
          {row.partyType === 'Person' ? 'Cá nhân' : 'Tổ chức'}
        </span>
      ),
    },
    {
      key: 'displayName',
      header: 'Họ tên / Tên tổ chức',
      minWidth: '220px',
      render: (row) => <span className="font-semibold text-slate-900 dark:text-slate-100">{row.displayName}</span>,
    },
    {
      key: 'email',
      header: 'Email chính',
      width: '185px',
      render: (row) => (
        <span className="text-xs text-slate-600 dark:text-slate-300 truncate block max-w-[175px]" title={row.primaryEmail || ''}>
          {row.primaryEmail || '—'}
        </span>
      ),
    },
    {
      key: 'phone',
      header: 'Số điện thoại',
      width: '130px',
      render: (row) => <span className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">{row.primaryPhone || '—'}</span>,
    },
    {
      key: 'roles',
      header: 'Vai trò',
      width: '105px',
      render: (row) => (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold tabular-nums bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700">
          {row.roleCount} vai trò
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '125px',
      render: (row) => (
        <StatusBadge
          status={row.status}
          label={({ Active: 'Hoạt động', Inactive: 'Tạm ngưng' } as Record<string, string>)[row.status] ?? row.status}
          size="sm"
        />
      ),
    },
    {
      key: 'createdAt',
      header: 'Ngày tạo',
      width: '125px',
      render: (row) => <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{formatUtcDate(row.createdAtUtc)}</span>,
    },
    {
      key: 'actions',
      header: 'Thao tác',
      width: '100px',
      align: 'right',
      stickyRight: true,
      render: (row) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => handleOpenDetail(row)}
            title="Xem chi tiết 360"
            aria-label={`Xem chi tiết ${row.displayName}`}
            className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-400 transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>

          <Can permission="party.profile.edit">
            <button
              type="button"
              onClick={() => handleOpenDelete(row)}
              title="Xóa hồ sơ"
              aria-label={`Xóa hồ sơ ${row.displayName}`}
              className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition-colors cursor-pointer"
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
        searchTerm={query.searchTerm || ''}
        onSearchChange={(searchTerm) => setQuery((prev) => ({ ...prev, searchTerm, pageNumber: 1 }))}
        searchPlaceholder="Tìm theo mã, họ tên, công ty, email, SĐT..."
        onRefresh={() => refetch()}
        isRefreshing={isFetching}
        filters={
          <div className="flex items-center gap-2">
            <div
              className="inline-flex items-center p-0.5 h-[26px] rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 shrink-0"
              role="tablist"
              aria-label="Lọc theo loại đối tượng"
            >
              {PARTY_TYPE_TABS.map((tab) => {
                const isActive = (query.partyType || '') === tab.value;
                return (
                  <button
                    key={tab.value || 'all'}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setQuery((prev) => ({ ...prev, partyType: tab.value, pageNumber: 1 }))}
                    title={tab.title}
                    className={`inline-flex items-center gap-1.5 h-[23px] px-2.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-sky-400 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
            <QuickFilterPopover
              query={query}
              storageKey="shd_filters_parties"
              matchCount={data?.totalItems}
              onChange={(patch) => setQuery((prev) => ({ ...prev, ...patch, pageNumber: 1 }))}
              fields={[
                {
                  id: 'status',
                  label: 'Trạng thái',
                  icon: CircleDot,
                  options: [
                    { value: 'Active', label: 'Hoạt động' },
                    { value: 'Inactive', label: 'Tạm ngưng' },
                  ],
                },
              ]}
            />
          </div>
        }
        filterChips={
          query.status
            ? [
                {
                  key: 'status',
                  label: `Trạng thái: ${query.status === 'Active' ? 'Hoạt động' : query.status === 'Inactive' ? 'Tạm ngưng' : query.status}`,
                  onRemove: () => setQuery((prev) => ({ ...prev, status: '', pageNumber: 1 })),
                },
              ]
            : []
        }
        onResetFilters={() => setQuery(DEFAULT_QUERY)}
        primaryAction={
          <Can permission="party.profile.create">
            <Button size="sm" onClick={handleOpenCreate} icon={<Plus className="w-4 h-4" />}>
              Thêm hồ sơ Party
            </Button>
          </Can>
        }
      />

      <DataGrid
        columns={columns}
        data={data?.items || []}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được danh sách hồ sơ Party 360"
        page={data?.page || query.pageNumber || 1}
        pageSize={data?.pageSize || query.pageSize || 20}
        totalItems={data?.totalItems || 0}
        totalPages={data?.totalPages || 0}
        onPageChange={(page) => setQuery((prev) => ({ ...prev, pageNumber: page }))}
        onPageSizeChange={(pageSize) => setQuery((prev) => ({ ...prev, pageSize, pageNumber: 1 }))}
        onRowClick={handleOpenDetail}
        emptyIcon={<BookUser className="w-6 h-6" />}
        emptyTitle={hasFilters ? 'Không tìm thấy hồ sơ Party phù hợp' : 'Chưa có hồ sơ Party nào'}
        emptyDescription={
          hasFilters
            ? 'Thử xóa bộ lọc hoặc đổi từ khóa tìm kiếm.'
            : 'Khởi tạo hồ sơ định danh cá nhân hoặc đối tác đầu tiên.'
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" onClick={() => setQuery(DEFAULT_QUERY)}>
              Xóa bộ lọc
            </Button>
          ) : (
            <Can permission="party.profile.create">
              <Button size="sm" onClick={handleOpenCreate} icon={<Plus className="w-4 h-4" />}>
                Thêm hồ sơ Party
              </Button>
            </Can>
          )
        }
      />

      <PartyFormDrawer isOpen={formDrawerOpen} onClose={() => setFormDrawerOpen(false)} />
      <PartyDetailDrawer partyId={detailPartyId} onClose={() => setDetailPartyId(null)} />

      <ConfirmDialog
        isOpen={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Xác nhận xóa hồ sơ Party"
        message={`Bạn có chắc chắn muốn xóa hồ sơ "${partyToDelete?.displayName}" (${partyToDelete?.code})? Hành động này sẽ được ghi nhận vào nhật ký kiểm toán.`}
        confirmLabel="Xóa hồ sơ"
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
};
