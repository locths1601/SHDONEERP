import React, { useState } from 'react';
import { Eye, Plus, Edit2, Trash2, Users, Shield, ShieldCheck, UserCheck } from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { Can } from '../../../components/common/AuthGuards';
import { ConfirmDialog } from '../../../components/common/Modal';
import { DataGrid, Column } from '../../../components/common/DataGrid';
import { ListToolbar } from '../../../components/common/ListToolbar';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { UserGroup, UserGroupFilter, ScopeType } from '../types/userGroup';
import { useUserGroups, useDeleteUserGroup } from '../hooks/useUserGroups';
import { UserGroupFormDrawer } from './UserGroupFormDrawer';
import { UserGroupDetailDrawer } from './UserGroupDetailDrawer';
import { UserGroupMembersDrawer } from './UserGroupMembersDrawer';
import { UserGroupPermissionMatrixDrawer } from './UserGroupPermissionMatrixDrawer';
import { UserEffectivePermissionsModal } from './UserEffectivePermissionsModal';

const DEFAULT_QUERY: UserGroupFilter = {
  page: 1,
  pageSize: 20,
  searchTerm: '',
};

const SCOPE_META: Record<ScopeType, { label: string; tone: 'purple' | 'info' | 'success' | 'warning' }> = {
  Global: { label: 'Toàn cầu (Global)', tone: 'purple' },
  LegalEntity: { label: 'Pháp nhân (Legal Entity)', tone: 'info' },
  BusinessUnit: { label: 'Khối Đào tạo (BU)', tone: 'success' },
  Branch: { label: 'Cơ sở / Campus', tone: 'warning' },
};

export const UserGroupList: React.FC = () => {
  const [query, setQuery] = useUrlQueryState<UserGroupFilter>(DEFAULT_QUERY, {
    page: 'number',
    pageSize: 'number',
  });

  const [formOpen, setFormOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<UserGroup | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<UserGroup | null>(null);

  const [membersGroupId, setMembersGroupId] = useState<{ id: string; name: string; scopeType: ScopeType } | null>(null);
  const [permissionsGroupId, setPermissionsGroupId] = useState<{ id: string; name: string } | null>(null);
  const [effectivePermsModalOpen, setEffectivePermsModalOpen] = useState(false);

  const { data, isLoading, isError, error, refetch, isFetching } = useUserGroups(query);
  const deleteMutation = useDeleteUserGroup();

  const hasFilters = Boolean(query.searchTerm);

  const columns: Column<UserGroup>[] = [
    {
      key: 'code',
      header: 'Mã nhóm',
      width: '160px',
      stickyLeft: true,
      render: (row) => (
        <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
          <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-sky-400 shrink-0" />
          <span>{row.code}</span>
          {row.isSystem && (
            <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 rounded font-sans font-medium">
              Hệ thống
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'name',
      header: 'Tên nhóm người dùng',
      minWidth: '220px',
      render: (row) => (
        <div className="min-w-0">
          <span className="font-semibold text-slate-900 dark:text-slate-100 block">{row.name}</span>
          {row.description && (
            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">{row.description}</p>
          )}
        </div>
      ),
    },
    {
      key: 'scopeType',
      header: 'Phạm vi gán (Scope)',
      width: '185px',
      render: (row) => {
        const meta = SCOPE_META[row.scopeType];
        return meta ? (
          <StatusBadge status={row.scopeType} label={meta.label} tone={meta.tone} size="sm" />
        ) : (
          <StatusBadge status={row.scopeType} size="sm" />
        );
      },
    },
    {
      key: 'members',
      header: 'Thành viên',
      width: '140px',
      render: (row) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMembersGroupId({ id: row.id, name: row.name, scopeType: row.scopeType });
          }}
          className="inline-flex items-center gap-1.5 h-7 text-xs font-medium tabular-nums text-blue-700 dark:text-sky-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200/80 dark:border-blue-800/80 px-2.5 rounded-md transition-colors cursor-pointer"
          title="Nhấp để quản lý thành viên và phân bổ phạm vi"
        >
          <Users className="h-3.5 w-3.5" />
          <span>{row.memberCount} thành viên</span>
        </button>
      ),
    },
    {
      key: 'permissions',
      header: 'Quyền trực tiếp',
      width: '145px',
      render: (row) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setPermissionsGroupId({ id: row.id, name: row.name });
          }}
          className="inline-flex items-center gap-1.5 h-7 text-xs font-medium tabular-nums text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200/80 dark:border-emerald-800/80 px-2.5 rounded-md transition-colors cursor-pointer"
          title="Nhấp để cấp / chỉnh sửa quyền trực tiếp cho nhóm"
        >
          <Shield className="h-3.5 w-3.5" />
          <span>{row.permissionCount} quyền hạn</span>
        </button>
      ),
    },
    {
      key: 'isActive',
      header: 'Trạng thái',
      width: '115px',
      render: (row) => (
        <StatusBadge status={row.isActive ? 'Active' : 'Locked'} label={row.isActive ? 'Hoạt động' : 'Khóa'} size="sm" />
      ),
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
            onClick={() => setDetailId(row.id)}
            title="Xem chi tiết nhóm"
            aria-label={`Xem chi tiết nhóm ${row.name}`}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-400 transition-colors cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>

          <Can permission="identity.group.edit">
            <button
              type="button"
              onClick={() => {
                setEditingGroup(row);
                setFormOpen(true);
              }}
              title="Chỉnh sửa thông tin nhóm"
              aria-label={`Chỉnh sửa nhóm ${row.name}`}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-amber-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-amber-400 transition-colors cursor-pointer"
            >
              <Edit2 className="h-3.5 w-3.5" />
            </button>
          </Can>

          <Can permission="identity.group.delete">
            <button
              type="button"
              onClick={() => !row.isSystem && setDeletingGroup(row)}
              disabled={row.isSystem}
              title={row.isSystem ? 'Không thể xóa nhóm hệ thống' : 'Xóa nhóm người dùng'}
              aria-label={`Xóa nhóm ${row.name}`}
              className={`h-7 w-7 inline-flex items-center justify-center rounded-md transition-colors ${
                row.isSystem
                  ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed'
                  : 'text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 cursor-pointer'
              }`}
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
        searchTerm={query.searchTerm || ''}
        onSearchChange={(val) => setQuery((prev) => ({ ...prev, searchTerm: val, page: 1 }))}
        searchPlaceholder="Tìm theo mã nhóm, tên nhóm..."
        onRefresh={() => refetch()}
        isRefreshing={isFetching}
        extraActions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setEffectivePermsModalOpen(true)}
            className="shrink-0 whitespace-nowrap"
            title="Tra cứu quyền hiệu lực"
            aria-label="Tra cứu quyền hiệu lực"
          >
            <UserCheck className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
            <span className="hidden xl:inline">Tra cứu quyền hiệu lực</span>
          </Button>
        }
        primaryAction={
          <Can permission="identity.group.create">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingGroup(null);
                setFormOpen(true);
              }}
              icon={<Plus className="h-4 w-4" />}
              className="whitespace-nowrap"
            >
              Tạo nhóm quyền mới
            </Button>
          </Can>
        }
      />

      <DataGrid<UserGroup>
        columns={columns}
        data={data?.items || []}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được danh sách nhóm người dùng"
        emptyIcon={<ShieldCheck className="h-6 w-6" />}
        emptyTitle={hasFilters ? 'Không tìm thấy nhóm quyền phù hợp' : 'Chưa có nhóm người dùng nào'}
        emptyDescription={
          hasFilters
            ? 'Thử xóa từ khóa tìm kiếm.'
            : 'Khởi tạo nhóm quyền đầu tiên theo mô hình Direct GBAC.'
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" onClick={() => setQuery(DEFAULT_QUERY)}>
              Xóa tìm kiếm
            </Button>
          ) : undefined
        }
        page={query.page || 1}
        pageSize={query.pageSize || 20}
        totalItems={data?.totalItems || 0}
        onPageChange={(p) => setQuery((prev) => ({ ...prev, page: p }))}
        onPageSizeChange={(pageSize) => setQuery((prev) => ({ ...prev, pageSize, page: 1 }))}
        onRowClick={(row) => setDetailId(row.id)}
      />

      {formOpen && (
        <UserGroupFormDrawer
          isOpen={formOpen}
          initialData={editingGroup}
          onClose={() => {
            setFormOpen(false);
            setEditingGroup(null);
          }}
        />
      )}

      {detailId && (
        <UserGroupDetailDrawer
          groupId={detailId}
          onClose={() => setDetailId(null)}
          onEdit={() => {
            const found = data?.items.find((g) => g.id === detailId);
            if (found) {
              setDetailId(null);
              setEditingGroup(found);
              setFormOpen(true);
            }
          }}
        />
      )}

      {membersGroupId && (
        <UserGroupMembersDrawer
          groupId={membersGroupId.id}
          groupName={membersGroupId.name}
          groupScopeType={membersGroupId.scopeType}
          onClose={() => setMembersGroupId(null)}
        />
      )}

      {permissionsGroupId && (
        <UserGroupPermissionMatrixDrawer
          groupId={permissionsGroupId.id}
          groupName={permissionsGroupId.name}
          onClose={() => setPermissionsGroupId(null)}
        />
      )}

      {effectivePermsModalOpen && (
        <UserEffectivePermissionsModal
          isOpen={effectivePermsModalOpen}
          onClose={() => setEffectivePermsModalOpen(false)}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(deletingGroup)}
        title="Xóa nhóm người dùng"
        message={`Bạn có chắc chắn muốn xóa nhóm "${deletingGroup?.name}" (${deletingGroup?.code})? Toàn bộ liên kết thành viên và quyền gắn với nhóm này sẽ bị thu hồi ngay lập tức.`}
        confirmLabel="Xác nhận xóa"
        variant="danger"
        isLoading={deleteMutation.isPending}
        onConfirm={async () => {
          if (deletingGroup) {
            await deleteMutation.mutateAsync(deletingGroup.id);
            setDeletingGroup(null);
          }
        }}
        onClose={() => setDeletingGroup(null)}
      />
    </div>
  );
};
