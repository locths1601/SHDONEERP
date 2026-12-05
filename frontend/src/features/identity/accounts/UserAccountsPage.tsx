import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, UserCog, UserPlus, Users } from 'lucide-react';
import { Button, CustomSelect, EmptyState, PageContainer, SearchInput, StatusBadge } from '@/components/common';
import { Can } from '@/components/common/AuthGuards';
import { QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { ServerPagination } from '@/components/common/ServerPagination';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { formatUtcDateTime } from '@/lib/utils';
import { ColumnPicker, Dash, HrmDataTable, useGridColumns, type GridColumn, type SortState } from '@/pages/hrm/components/columns';
import { ACCOUNT_STATUS, deriveAccountStatus, loginMethodLabel } from './accountStatus';
import { useUserAccounts, type AccountStatusFilter, type UserAccountListItem, type UserAccountListQuery } from './api';
import { BulkCreateAccountsDrawer } from './BulkCreateAccountsDrawer';
import { CreateUserAccountDrawer } from './CreateUserAccountDrawer';
import { TemporaryPasswordModal } from './TemporaryPasswordModal';
import { UserAccountDrawer } from './UserAccountDrawer';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';

const COLUMNS: GridColumn<UserAccountListItem>[] = [
  {
    id: 'status',
    label: 'Trạng thái',
    defaultVisible: true,
    render: (r) => {
      const s = deriveAccountStatus(r);
      return <StatusBadge status={s} label={ACCOUNT_STATUS[s].label} tone={ACCOUNT_STATUS[s].tone} size="sm" />;
    },
  },
  {
    id: 'username',
    label: 'Tên đăng nhập',
    defaultVisible: true,
    sortKey: 'username',
    render: (r) => <span className="whitespace-nowrap font-mono text-xs">{r.username}</span>,
  },
  {
    id: 'email',
    label: 'Email',
    defaultVisible: true,
    sortKey: 'email',
    render: (r) => <span className="block max-w-[16rem] truncate" title={r.email}>{r.email}</span>,
  },
  {
    id: 'employee',
    label: 'Hồ sơ nhân sự',
    defaultVisible: true,
    render: (r) =>
      r.primaryEmployeeCode ? (
        <span className="whitespace-nowrap font-mono text-xs">{r.primaryEmployeeCode}{r.employeeCount > 1 ? ` +${r.employeeCount - 1}` : ''}</span>
      ) : (
        <span className="whitespace-nowrap text-amber-700 dark:text-amber-400 text-xs">Chưa gắn</span>
      ),
  },
  {
    id: 'groups',
    label: 'Nhóm quyền',
    defaultVisible: true,
    render: (r) => (r.groupNames ? <span className="block max-w-[18rem] truncate" title={r.groupNames}>{r.groupNames}</span> : <Dash />),
  },
  {
    id: 'method',
    label: 'Đăng nhập bằng',
    defaultVisible: false,
    render: (r) => <span className="whitespace-nowrap">{loginMethodLabel(r.hasPassword, r.hasSso)}</span>,
  },
  {
    id: 'lastLogin',
    label: 'Đăng nhập cuối',
    defaultVisible: true,
    sortKey: 'lastLogin',
    render: (r) =>
      r.lastLoginAtUtc ? (
        <span className="whitespace-nowrap tabular-nums">{formatUtcDateTime(r.lastLoginAtUtc)}</span>
      ) : (
        <span className="text-slate-400">Chưa</span>
      ),
  },
  {
    id: 'created',
    label: 'Tạo lúc',
    defaultVisible: false,
    sortKey: 'created',
    render: (r) => <span className="whitespace-nowrap tabular-nums">{formatUtcDateTime(r.createdAtUtc)}</span>,
  },
];

/** Whitelist sắp xếp của sp_Identity_User_GetPaged. */
const SERVER_SORT: Record<string, string> = {
  name: 'FullName',
  username: 'Username',
  email: 'Email',
  lastLogin: 'LastLoginAtUtc',
  created: 'CreatedAtUtc',
};

const STATUS_OPTIONS = [
  { value: '', label: 'Mọi trạng thái' },
  { value: 'Active', label: 'Hoạt động' },
  { value: 'MustChangePassword', label: 'Chờ đổi mật khẩu' },
  { value: 'Locked', label: 'Đã khóa' },
];
const EMPLOYEE_OPTIONS = [
  { value: '', label: 'Có / chưa gắn hồ sơ' },
  { value: 'true', label: 'Đã gắn hồ sơ' },
  { value: 'false', label: 'Chưa gắn hồ sơ' },
];

const DEFAULT_QUERY: UserAccountListQuery = {
  pageNumber: 1,
  pageSize: 25,
};

/**
 * Quản trị hệ thống → Tài khoản người dùng. `?userId=` mở sẵn chi tiết (liên kết từ hồ sơ nhân sự).
 */
export const UserAccountsPage: React.FC = () => {
  // Rule 25 mục 4: chiều cao khung bảng đo theo chỗ còn lại của màn hình, không đoán hằng số.
  const viewportFit = useViewportFitHeight({ minHeight: 300 });
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useUrlQueryState<UserAccountListQuery>(
    DEFAULT_QUERY,
    { pageNumber: 'number', pageSize: 'number', hasEmployee: 'boolean' },
    ['searchTerm', 'status', 'hasEmployee', 'sortBy', 'sortOrder', 'pageNumber', 'pageSize']
  );
  const [search, setSearch] = useState(query.searchTerm ?? '');
  const [sort, setSort] = useState<SortState>({ key: 'created', dir: 'desc' });
  const [createOpen, setCreateOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [created, setCreated] = useState<{ password: string; username: string } | null>(null);
  const openId = params.get('userId');
  const setOpenId = (id: string | null) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (id) n.set('userId', id);
        else n.delete('userId');
        return n;
      },
      { replace: true }
    );
  const set = (patch: Partial<UserAccountListQuery>) => setQuery((q) => ({ ...q, pageNumber: 1, ...patch }));

  useEffect(() => {
    const term = search.trim() || undefined;
    const t = window.setTimeout(
      () => setQuery((q) => (q.searchTerm === term ? q : { ...q, pageNumber: 1, searchTerm: term })),
      300
    );
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const onSort = (next: SortState) => {
    setSort(next);
    set({
      sortBy: next ? SERVER_SORT[next.key] : undefined,
      sortOrder: next ? (next.dir === 'asc' ? 'ASC' : 'DESC') : undefined,
    });
  };

  const { data: page, isLoading, isError, error, refetch, isFetching } = useUserAccounts(query);
  const rows = page?.items ?? [];
  const total = page?.totalItems ?? 0;
  const grid = useGridColumns('shd.identity.users.columns.v1', COLUMNS);
  const filtered = Boolean(query.searchTerm || query.status || query.hasEmployee !== undefined);

  return (
    <PageContainer
      compact
      title="Tài khoản người dùng"
      subtitle="Tạo, khóa / mở, đặt lại mật khẩu và gắn tài khoản với hồ sơ nhân sự"
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Quản trị hệ thống' }, { label: 'Tài khoản người dùng' }]}
      actions={
        <Can permission="identity.user.create">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1"
              onClick={() => setBulkOpen(true)}
              title="Tạo hàng loạt cho hồ sơ nhân sự chưa có tài khoản"
              aria-label="Tạo hàng loạt"
            >
              <Users className="h-4 w-4" />
              <span className="hidden lg:inline">Tạo hàng loạt</span>
            </Button>
            <Button size="sm" className="gap-1" onClick={() => setCreateOpen(true)}>
              <UserPlus className="h-4 w-4" />
              <span className="hidden sm:inline">Tạo tài khoản</span>
            </Button>
          </div>
        </Can>
      }
    >
      <div className="space-y-2.5">
        <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 h-11 short:h-10 shadow-2xs">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none">
            <div className="w-56 shrink-0 max-sm:w-44">
              <SearchInput value={search} onChange={setSearch} placeholder="Tên, tên đăng nhập, email, mã NV" />
            </div>
            <div className="w-44 shrink-0">
              <CustomSelect
                size="sm"
                value={query.status ?? ''}
                ariaLabel="Trạng thái"
                placeholder="Mọi trạng thái"
                options={STATUS_OPTIONS}
                onChange={(v) => set({ status: (v || undefined) as AccountStatusFilter | undefined })}
              />
            </div>
            <div className="w-44 shrink-0">
              <CustomSelect
                size="sm"
                value={query.hasEmployee === undefined ? '' : String(query.hasEmployee)}
                ariaLabel="Hồ sơ nhân sự"
                placeholder="Có / chưa gắn hồ sơ"
                options={EMPLOYEE_OPTIONS}
                onChange={(v) => set({ hasEmployee: v === '' || v == null ? undefined : v === 'true' })}
              />
            </div>
            {filtered && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setQuery(DEFAULT_QUERY);
                }}
                className="shrink-0 whitespace-nowrap text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer px-1"
              >
                Xóa lọc
              </button>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <ColumnPicker columns={COLUMNS} state={grid} />
            <Button
              variant="outline"
              size="sm"
              className="h-[26px] w-[26px] p-0"
              onClick={() => refetch()}
              aria-label="Làm mới"
              title="Làm mới"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          {isLoading ? (
            <TableSkeleton rows={8} cols={6} />
          ) : isError ? (
            <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được danh sách tài khoản" />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<UserCog className="h-6 w-6" />}
              className="border-0"
              title={filtered ? 'Không có tài khoản nào phù hợp bộ lọc' : 'Chưa có tài khoản nào'}
              description={filtered ? 'Thử bỏ bớt điều kiện lọc hoặc đổi từ khóa tìm kiếm.' : 'Tạo tài khoản người dùng mới hoặc tạo hàng loạt từ hồ sơ nhân sự.'}
              action={
                filtered ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearch('');
                      setQuery(DEFAULT_QUERY);
                    }}
                  >
                    Xóa bộ lọc
                  </Button>
                ) : (
                  <Can permission="identity.user.create">
                    <Button size="sm" onClick={() => setCreateOpen(true)}>
                      Tạo tài khoản
                    </Button>
                  </Can>
                )
              }
            />
          ) : (
            <div ref={viewportFit.ref} style={viewportFit.style} className="min-h-[300px] overflow-auto short:min-h-[240px]">
              <HrmDataTable
                rows={rows}
                rowKey={(r) => r.id}
                columns={grid.visible}
                onRowClick={(r) => setOpenId(r.id)}
                serverSort={{ sort, onChange: onSort, keys: Object.keys(SERVER_SORT) }}
                first={{
                  label: 'Họ tên',
                  sortKey: 'name',
                  render: (r) => (
                    <span className="block min-w-[10rem]">
                      <span className="block whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{r.fullName}</span>
                      {r.primaryEmployeeName && r.primaryEmployeeName !== r.fullName && (
                        <span className="block truncate text-xs text-slate-500">{r.primaryEmployeeName}</span>
                      )}
                    </span>
                  ),
                }}
              />
            </div>
          )}
          <ServerPagination
            page={query.pageNumber ?? 1}
            pageSize={query.pageSize ?? 25}
            totalItems={total}
            isFetching={isFetching}
            itemLabel="tài khoản"
            onPageChange={(p) => setQuery((q) => ({ ...q, pageNumber: p }))}
            onPageSizeChange={(size) => set({ pageSize: size })}
          />
        </div>
      </div>

      <UserAccountDrawer id={openId} onClose={() => setOpenId(null)} />
      <CreateUserAccountDrawer
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(result, username) => {
          setCreateOpen(false);
          if (result.temporaryPassword) setCreated({ password: result.temporaryPassword, username });
          setOpenId(result.userId);
        }}
      />
      <BulkCreateAccountsDrawer isOpen={bulkOpen} onClose={() => setBulkOpen(false)} />
      <TemporaryPasswordModal
        password={created?.password ?? null}
        username={created?.username}
        onClose={() => setCreated(null)}
      />
    </PageContainer>
  );
};
