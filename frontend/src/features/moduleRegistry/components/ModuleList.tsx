import React, { useState } from 'react';
import {
  CircleDot,
  Eye,
  Plus,
  Edit2,
  Trash2,
  Layers,
  Link2,
  Cpu,
  ShieldCheck,
  Building2,
  Users,
  Database,
  FileText,
  GitBranch,
  History,
  FolderTree,
} from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { Can } from '../../../components/common/AuthGuards';
import { ConfirmDialog } from '../../../components/common/Modal';
import { DataGrid, Column } from '../../../components/common/DataGrid';
import { ListToolbar } from '../../../components/common/ListToolbar';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { QuickFilterPopover } from '../../../components/common/datagrid/QuickFilterPopover';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { Module, ModuleFilter } from '../types/moduleRegistry';
import { useModules, useDeleteModule } from '../hooks/useModuleRegistry';
import { ModuleFormDrawer } from './ModuleFormDrawer';
import { ModuleDetailDrawer } from './ModuleDetailDrawer';
import { ModuleDependencyModal } from './ModuleDependencyModal';

const DEFAULT_QUERY: ModuleFilter = {
  page: 1,
  pageSize: 20,
  searchTerm: '',
  status: '',
};

const MODULE_STATUS_LABELS: Record<string, string> = {
  Active: 'Hoạt động',
  Beta: 'Thử nghiệm (Beta)',
  Deprecated: 'Khai tử',
  Inactive: 'Vô hiệu hóa',
};

export const ModuleList: React.FC = () => {
  const [query, setQuery] = useUrlQueryState<ModuleFilter>(DEFAULT_QUERY, {
    page: 'number',
    pageSize: 'number',
  });

  const [formOpen, setFormOpen] = useState(false);
  const [editingModule, setEditingModule] = useState<Module | null>(null);
  const [detailModuleId, setDetailModuleId] = useState<string | null>(null);
  const [dependencyModuleId, setDependencyModuleId] = useState<string | null>(null);
  const [deletingModule, setDeletingModule] = useState<Module | null>(null);

  const { data, isLoading, isError, error, refetch, isFetching } = useModules(query);
  const deleteMutation = useDeleteModule();

  const hasFilters = Boolean(query.searchTerm || query.status);

  const renderIcon = (iconName: string) => {
    switch (iconName) {
      case 'ShieldCheck':
        return <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />;
      case 'Building2':
        return <Building2 className="w-4 h-4 text-blue-600 dark:text-sky-400" />;
      case 'Users':
        return <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'Database':
        return <Database className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'FileText':
        return <FileText className="w-4 h-4 text-purple-600 dark:text-purple-400" />;
      case 'GitBranch':
        return <GitBranch className="w-4 h-4 text-pink-600 dark:text-pink-400" />;
      case 'History':
        return <History className="w-4 h-4 text-slate-600 dark:text-slate-400" />;
      case 'Cpu':
        return <Cpu className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />;
      default:
        return <Layers className="w-4 h-4 text-blue-600 dark:text-sky-400" />;
    }
  };

  const columns: Column<Module>[] = [
    {
      key: 'code',
      header: 'Mã phân hệ',
      width: '165px',
      stickyLeft: true,
      render: (row) => (
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
            {renderIcon(row.icon)}
          </div>
          <div>
            <span className="font-mono font-bold text-xs text-slate-900 dark:text-slate-100 block leading-tight">{row.code}</span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">v{row.version}</span>
          </div>
        </div>
      ),
    },
    {
      key: 'name',
      header: 'Tên phân hệ & Nghiệp vụ',
      minWidth: '220px',
      render: (row) => (
        <div className="min-w-0">
          <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 block">{row.name}</span>
          {row.description && (
            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">{row.description}</p>
          )}
        </div>
      ),
    },
    {
      key: 'parentModuleName',
      header: 'Phân hệ cha',
      width: '170px',
      render: (row) =>
        row.parentModuleName ? (
          <div className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
            <FolderTree className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">{row.parentModuleName}</span>
          </div>
        ) : (
          <span className="text-xs text-slate-400 italic">-- Gốc --</span>
        ),
    },
    {
      key: 'featureCount',
      header: 'Tính năng',
      width: '110px',
      render: (row) => (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium tabular-nums bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-sky-300 border border-blue-200 dark:border-blue-800/80">
          <Cpu className="w-3 h-3" />
          {row.featureCount}
        </span>
      ),
    },
    {
      key: 'dependencyCount',
      header: 'Phụ thuộc',
      width: '110px',
      render: (row) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setDependencyModuleId(row.id);
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium tabular-nums bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
          title="Nhấp để xem/quản lý quan hệ phụ thuộc"
        >
          <Link2 className="w-3 h-3 text-slate-500 dark:text-slate-400" />
          {row.dependencyCount}
        </button>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '130px',
      render: (row) => (
        <StatusBadge
          status={row.status}
          label={MODULE_STATUS_LABELS[row.status] ?? row.status}
          size="sm"
        />
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      width: '140px',
      align: 'right',
      stickyRight: true,
      render: (row) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setDetailModuleId(row.id)}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            title="Xem chi tiết"
            aria-label={`Xem chi tiết ${row.name}`}
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDependencyModuleId(row.id)}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            title="Quản lý quan hệ phụ thuộc"
            aria-label={`Phụ thuộc của ${row.name}`}
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
          <Can permission="system.module.manage">
            <button
              type="button"
              onClick={() => {
                setEditingModule(row);
                setFormOpen(true);
              }}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-amber-600 dark:text-slate-400 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              title="Chỉnh sửa"
              aria-label={`Chỉnh sửa ${row.name}`}
            >
              <Edit2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setDeletingModule(row)}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
              title="Xóa phân hệ"
              aria-label={`Xóa ${row.name}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </Can>
        </div>
      ),
    },
  ];

  const handleDeleteConfirm = async () => {
    if (!deletingModule) return;
    await deleteMutation.mutateAsync(deletingModule.id);
    setDeletingModule(null);
  };

  return (
    <div className="space-y-2.5 w-full min-w-0">
      <ListToolbar
        searchTerm={query.searchTerm || ''}
        onSearchChange={(searchTerm) => setQuery((q) => ({ ...q, searchTerm, page: 1 }))}
        onRefresh={() => refetch()}
        isRefreshing={isFetching}
        searchPlaceholder="Tìm kiếm theo mã, tên hoặc mô tả phân hệ..."
        filters={
          <QuickFilterPopover
            query={query}
            storageKey="shd_filters_modules"
            matchCount={data?.totalItems}
            onChange={(patch) => setQuery((q) => ({ ...q, ...patch, page: 1 }))}
            fields={[
              {
                id: 'status',
                label: 'Trạng thái',
                icon: CircleDot,
                options: [
                  { value: 'Active', label: 'Hoạt động (Active)' },
                  { value: 'Beta', label: 'Thử nghiệm (Beta)' },
                  { value: 'Deprecated', label: 'Khai tử (Deprecated)' },
                  { value: 'Inactive', label: 'Vô hiệu hóa (Inactive)' },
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
                  label: `Trạng thái: ${MODULE_STATUS_LABELS[query.status] ?? query.status}`,
                  onRemove: () => setQuery((q) => ({ ...q, status: '', page: 1 })),
                },
              ]
            : []
        }
        onResetFilters={() => setQuery(DEFAULT_QUERY)}
        primaryAction={
          <Can permission="system.module.manage">
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setEditingModule(null);
                setFormOpen(true);
              }}
            >
              Thêm Phân hệ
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
        errorTitle="Không tải được danh sách phân hệ"
        page={data?.page || query.page || 1}
        pageSize={data?.pageSize || query.pageSize || 20}
        totalItems={data?.totalItems || 0}
        totalPages={data?.totalPages || 1}
        onPageChange={(page) => setQuery((q) => ({ ...q, page }))}
        onPageSizeChange={(pageSize) => setQuery((q) => ({ ...q, pageSize, page: 1 }))}
        onRowClick={(row) => setDetailModuleId(row.id)}
        emptyIcon={<Layers className="w-6 h-6" />}
        emptyTitle={hasFilters ? 'Không tìm thấy phân hệ phù hợp' : 'Chưa có phân hệ nào được đăng ký'}
        emptyDescription={
          hasFilters
            ? 'Thử xóa bộ lọc hoặc đổi từ khóa tìm kiếm.'
            : 'Hệ thống chưa có metadata phân hệ phù hợp.'
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" onClick={() => setQuery(DEFAULT_QUERY)}>
              Xóa bộ lọc
            </Button>
          ) : undefined
        }
      />

      <ModuleFormDrawer
        isOpen={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingModule(null);
        }}
        module={editingModule}
      />

      <ModuleDetailDrawer
        isOpen={!!detailModuleId}
        onClose={() => setDetailModuleId(null)}
        moduleId={detailModuleId}
        onEdit={() => {
          const m = data?.items.find((item) => item.id === detailModuleId);
          if (m) {
            setDetailModuleId(null);
            setEditingModule(m);
            setFormOpen(true);
          }
        }}
        onManageDependencies={() => {
          setDependencyModuleId(detailModuleId);
        }}
      />

      <ModuleDependencyModal
        isOpen={!!dependencyModuleId}
        onClose={() => setDependencyModuleId(null)}
        moduleId={dependencyModuleId}
      />

      <ConfirmDialog
        isOpen={!!deletingModule}
        onClose={() => setDeletingModule(null)}
        onConfirm={handleDeleteConfirm}
        title="Xác nhận xóa Phân hệ"
        message={`Bạn có chắc chắn muốn xóa phân hệ "${deletingModule?.name}" (${deletingModule?.code})? Hành động này sẽ thất bại nếu phân hệ đang chứa tính năng hoặc có phân hệ con trực thuộc.`}
        confirmLabel="Xác nhận xóa"
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
};
