import React, { useState } from 'react';
import {
  Eye,
  Plus,
  Edit2,
  Trash2,
  ShieldCheck,
  Building2,
  Users,
  Database,
  FileText,
  GitBranch,
  History,
  Cpu,
  Key,
  Globe,
  Layers,
  CircleDot,
  Boxes,
} from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { Can } from '../../../components/common/AuthGuards';
import { ConfirmDialog } from '../../../components/common/Modal';
import { DataGrid, Column } from '../../../components/common/DataGrid';
import { ListToolbar, type FilterChipItem } from '../../../components/common/ListToolbar';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { QuickFilterPopover } from '../../../components/common/datagrid/QuickFilterPopover';
import { useUrlQueryState } from '@/hooks/useUrlState';
import { Feature, FeatureFilter, FeatureType, DataClassification } from '../types/moduleRegistry';
import { useFeatures, useDeleteFeature, useModuleHierarchy } from '../hooks/useModuleRegistry';
import { FeatureFormDrawer } from './FeatureFormDrawer';
import { FeatureDetailDrawer } from './FeatureDetailDrawer';

const DEFAULT_QUERY: FeatureFilter = {
  page: 1,
  pageSize: 20,
  searchTerm: '',
  moduleId: '',
  featureType: '',
  status: '',
};

const STATUS_LABELS: Record<string, string> = {
  Active: 'Hoạt động',
  Beta: 'Thử nghiệm (Beta)',
  Deprecated: 'Sắp khai tử',
  Disabled: 'Vô hiệu hóa',
};

export const FeatureList: React.FC = () => {
  const [query, setQuery] = useUrlQueryState<FeatureFilter>(DEFAULT_QUERY, {
    page: 'number',
    pageSize: 'number',
  });

  const [formOpen, setFormOpen] = useState(false);
  const [editingFeature, setEditingFeature] = useState<Feature | null>(null);
  const [detailFeatureId, setDetailFeatureId] = useState<string | null>(null);
  const [deletingFeature, setDeletingFeature] = useState<Feature | null>(null);

  const { data, isLoading, isError, error, refetch, isFetching } = useFeatures(query);
  const { data: moduleHierarchy } = useModuleHierarchy();
  const deleteMutation = useDeleteFeature();

  const hasFilters = Boolean(query.searchTerm || query.moduleId || query.featureType || query.status);

  const getTypeBadge = (type: FeatureType) => {
    const map: Record<FeatureType, { label: string; tone: 'info' | 'purple' | 'warning' | 'neutral' }> = {
      Screen: { label: 'Screen', tone: 'info' },
      Component: { label: 'Component', tone: 'purple' },
      Report: { label: 'Report', tone: 'warning' },
      Api: { label: 'API', tone: 'info' },
      BusinessProcess: { label: 'Process', tone: 'purple' },
      Service: { label: 'Service', tone: 'neutral' },
    };
    const m = map[type] ?? { label: type, tone: 'neutral' };
    return <StatusBadge status={type} label={m.label} tone={m.tone} size="sm" />;
  };

  const getClassificationBadge = (cls: DataClassification) => {
    const map: Record<DataClassification, { tone: 'success' | 'info' | 'warning' | 'danger' }> = {
      Public: { tone: 'success' },
      Internal: { tone: 'info' },
      Confidential: { tone: 'warning' },
      Restricted: { tone: 'danger' },
    };
    return <StatusBadge status={cls} label={cls} tone={map[cls]?.tone ?? 'neutral'} size="sm" />;
  };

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
        return <Globe className="w-4 h-4 text-blue-600 dark:text-sky-400" />;
    }
  };

  const columns: Column<Feature>[] = [
    {
      key: 'code',
      header: 'Mã tính năng & Loại',
      width: '185px',
      stickyLeft: true,
      render: (row) => (
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
            {renderIcon(row.icon || '')}
          </div>
          <div>
            <span className="font-mono font-bold text-xs text-slate-900 dark:text-slate-100 block leading-tight">{row.code}</span>
            <div className="mt-1">{getTypeBadge(row.featureType)}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'name',
      header: 'Tên tính năng & Module',
      minWidth: '220px',
      render: (row) => (
        <div className="min-w-0">
          <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 block">{row.name}</span>
          <div className="flex items-center gap-2 mt-1">
            <span
              className="inline-flex items-center font-mono text-[11px] px-1.5 py-0.5 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-sky-300 font-semibold rounded border border-blue-200 dark:border-blue-800/80"
              title={row.moduleName || undefined}
            >
              {row.moduleCode}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'routing',
      header: 'Route & API Endpoint',
      width: '240px',
      render: (row) => (
        <div className="space-y-1 text-xs min-w-0">
          {row.routePath && (
            <div className="flex items-center gap-1 font-mono text-slate-700 dark:text-slate-300 truncate" title={row.routePath}>
              <span className="text-[10px] text-slate-400 font-sans">UI:</span>
              <span className="truncate">{row.routePath}</span>
            </div>
          )}
          {row.apiEndpoint && (
            <div className="flex items-center gap-1 font-mono text-blue-600 dark:text-sky-400 truncate" title={row.apiEndpoint}>
              <span className="text-[10px] text-slate-400 font-sans">API:</span>
              <span className="truncate">{row.apiEndpoint}</span>
            </div>
          )}
          {!row.routePath && !row.apiEndpoint && <span className="text-slate-400" title="Chưa thiết lập route / API">—</span>}
        </div>
      ),
    },
    {
      key: 'classification',
      header: 'Phân loại / Phụ trách',
      width: '165px',
      render: (row) => (
        <div className="space-y-1">
          <div>{getClassificationBadge(row.dataClassification)}</div>
          {row.ownerTeam && (
            <span className="text-xs text-slate-600 dark:text-slate-400 block truncate">
              {row.ownerTeam}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'actionsCount',
      header: 'Hành động',
      width: '105px',
      align: 'center',
      render: (row) => (
        <span className="inline-flex items-center gap-1 font-mono text-xs font-bold tabular-nums px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md border border-slate-200 dark:border-slate-700">
          <Key className="w-3 h-3 text-blue-600 dark:text-sky-400" />
          {row.actionCount}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '125px',
      render: (row) => <StatusBadge status={row.status} label={STATUS_LABELS[row.status] ?? row.status} size="sm" />,
    },
    {
      key: 'operations',
      header: 'Thao tác',
      width: '116px',
      align: 'right',
      stickyRight: true,
      render: (row) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setDetailFeatureId(row.id)}
            className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            title="Xem chi tiết & mã quyền"
            aria-label={`Xem chi tiết ${row.name}`}
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <Can permission="system.feature.manage">
            <button
              type="button"
              onClick={() => {
                setEditingFeature(row);
                setFormOpen(true);
              }}
              className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-amber-600 dark:text-slate-400 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              title="Chỉnh sửa tính năng"
              aria-label={`Chỉnh sửa ${row.name}`}
            >
              <Edit2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setDeletingFeature(row)}
              className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
              title="Xóa tính năng"
              aria-label={`Xóa ${row.name}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </Can>
        </div>
      ),
    },
  ];

  const featureFilterChips: FilterChipItem[] = [];
  if (query.moduleId) {
    const mod = (moduleHierarchy ?? []).find((m) => m.id === query.moduleId);
    featureFilterChips.push({
      key: 'moduleId',
      label: `Phân hệ: ${mod ? mod.code : query.moduleId}`,
      onRemove: () => setQuery((prev) => ({ ...prev, moduleId: '', page: 1 })),
    });
  }
  if (query.featureType) {
    featureFilterChips.push({
      key: 'featureType',
      label: `Loại: ${query.featureType}`,
      onRemove: () => setQuery((prev) => ({ ...prev, featureType: '', page: 1 })),
    });
  }
  if (query.status) {
    featureFilterChips.push({
      key: 'status',
      label: `Trạng thái: ${STATUS_LABELS[query.status] ?? query.status}`,
      onRemove: () => setQuery((prev) => ({ ...prev, status: '', page: 1 })),
    });
  }

  const handleDeleteConfirm = async () => {
    if (!deletingFeature) return;
    try {
      await deleteMutation.mutateAsync(deletingFeature.id);
      setDeletingFeature(null);
    } catch {
      // toast error handled in hook
    }
  };

  return (
    <div className="space-y-2.5 w-full min-w-0">
      <ListToolbar
        searchPlaceholder="Tìm theo mã hoặc tên tính năng..."
        searchTerm={query.searchTerm || ''}
        onSearchChange={(searchTerm) => setQuery((prev) => ({ ...prev, searchTerm, page: 1 }))}
        onRefresh={() => refetch()}
        isRefreshing={isFetching}
        filters={
          <QuickFilterPopover
            query={query}
            storageKey="shd_filters_features"
            matchCount={data?.totalItems}
            onChange={(patch) => setQuery((prev) => ({ ...prev, ...patch, page: 1 }))}
            fields={[
              {
                id: 'moduleId',
                label: 'Phân hệ',
                icon: Boxes,
                options: (moduleHierarchy ?? []).map((mod) => ({ value: mod.id, label: `${mod.code} - ${mod.name}` })),
              },
              {
                id: 'featureType',
                label: 'Loại',
                icon: Layers,
                options: [
                  { value: 'Screen', label: 'Màn hình (Screen)' },
                  { value: 'Component', label: 'Thành phần (Component)' },
                  { value: 'Report', label: 'Báo cáo (Report)' },
                  { value: 'Api', label: 'API Endpoint' },
                  { value: 'BusinessProcess', label: 'Nghiệp vụ (Process)' },
                  { value: 'Service', label: 'Dịch vụ (Service)' },
                ],
              },
              {
                id: 'status',
                label: 'Trạng thái',
                icon: CircleDot,
                options: [
                  { value: 'Active', label: 'Hoạt động (Active)' },
                  { value: 'Beta', label: 'Thử nghiệm (Beta)' },
                  { value: 'Deprecated', label: 'Sắp khai tử (Deprecated)' },
                  { value: 'Disabled', label: 'Vô hiệu hóa (Disabled)' },
                ],
              },
            ]}
          />
        }
        filterChips={featureFilterChips}
        onResetFilters={() => setQuery(DEFAULT_QUERY)}
        primaryAction={
          <Can permission="system.feature.manage">
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setEditingFeature(null);
                setFormOpen(true);
              }}
              className="shrink-0 whitespace-nowrap"
            >
              Đăng ký tính năng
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
        errorTitle="Không tải được danh sách tính năng"
        page={data?.page || query.page || 1}
        pageSize={data?.pageSize || query.pageSize || 20}
        totalItems={data?.totalItems || 0}
        totalPages={data?.totalPages || 0}
        onPageChange={(page) => setQuery((prev) => ({ ...prev, page }))}
        onPageSizeChange={(pageSize) => setQuery((prev) => ({ ...prev, pageSize, page: 1 }))}
        onRowClick={(row) => setDetailFeatureId(row.id)}
        emptyIcon={<Boxes className="w-6 h-6" />}
        emptyTitle={hasFilters ? 'Không tìm thấy tính năng phù hợp' : 'Chưa có tính năng nào'}
        emptyDescription={
          hasFilters ? 'Thử xóa bộ lọc hoặc đổi từ khóa tìm kiếm.' : 'Hiện chưa có tính năng nào được đăng ký.'
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" onClick={() => setQuery(DEFAULT_QUERY)}>
              Xóa bộ lọc
            </Button>
          ) : (
            <Can permission="system.feature.manage">
              <Button
                variant="outline"
                size="sm"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => {
                  setEditingFeature(null);
                  setFormOpen(true);
                }}
              >
                Tạo tính năng đầu tiên
              </Button>
            </Can>
          )
        }
      />

      <FeatureFormDrawer
        isOpen={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingFeature(null);
        }}
        feature={editingFeature}
        defaultModuleId={query.moduleId}
      />

      <FeatureDetailDrawer
        isOpen={!!detailFeatureId}
        onClose={() => setDetailFeatureId(null)}
        featureId={detailFeatureId}
        onEdit={() => {
          const feat = data?.items.find((x) => x.id === detailFeatureId);
          if (feat) {
            setDetailFeatureId(null);
            setEditingFeature(feat);
            setFormOpen(true);
          }
        }}
      />

      <ConfirmDialog
        isOpen={!!deletingFeature}
        onClose={() => setDeletingFeature(null)}
        onConfirm={handleDeleteConfirm}
        title="Xác nhận xóa Tính năng"
        message={`Bạn có chắc chắn muốn xóa tính năng "${deletingFeature?.code} - ${deletingFeature?.name}" không? Thao tác này sẽ xóa toàn bộ các hành động và cấu hình quyền liên quan.`}
        confirmLabel="Xóa tính năng"
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
};
