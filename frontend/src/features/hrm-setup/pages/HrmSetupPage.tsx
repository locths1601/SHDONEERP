import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Edit2, Info, Lock, Plus, Power, RefreshCw, RotateCcw } from 'lucide-react';
import {
  Badge,
  Button,
  Can,
  ConfirmDialog,
  PageContainer,
  SearchInput,
  Select,
  Switch,
  Tabs,
} from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { HRM_SETUP_CATALOGS, getCatalogDef } from '../catalogs';
import { SetupItemDrawer } from '../components/SetupItemDrawer';
import { ALL_SCOPES, HRM_SETUP_MANAGE_PERMISSION as MANAGE_PERMISSION } from '../constants';
import { useChangeHrmSetupStatus, useHrmSetupItems } from '../hooks/useHrmSetup';
import type { HrmSetupCatalogKey, HrmSetupItem } from '../types';
import { StatusBadge } from '@/components/common/StatusBadge';

/**
 * Thiết lập danh mục nhân sự (HRM-SETUP-001 / S1).
 * Trạng thái tab, bộ lọc phạm vi, tìm kiếm và "hiện mục ngừng dùng" được giữ trên URL (Rule 50 — DO #6).
 */
export const HrmSetupPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeKey = (HRM_SETUP_CATALOGS.some((c) => c.key === searchParams.get('tab'))
    ? searchParams.get('tab')
    : HRM_SETUP_CATALOGS[0].key) as HrmSetupCatalogKey;
  const catalog = getCatalogDef(activeKey);
  const searchTerm = searchParams.get('q') ?? '';
  // Phạm vi lọc: undefined = tất cả (mục chung + mọi mục riêng); có giá trị = mục chung + riêng của pháp nhân đó.
  const legalEntityId = catalog.scoped ? searchParams.get('le') || undefined : undefined;
  const includeInactive = searchParams.get('inactive') === '1';

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setSearchParams(next, { replace: true });
  };

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<HrmSetupItem | null>(null);
  const [statusTarget, setStatusTarget] = useState<HrmSetupItem | null>(null);

  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });

  const { data: items = [], isLoading, isError, error, refetch } = useHrmSetupItems(activeKey, {
    legalEntityId,
    includeInactive,
    searchTerm: searchTerm.trim() || undefined,
  });
  const statusMutation = useChangeHrmSetupStatus(activeKey);

  const nextSortOrder = useMemo(
    () => (items.length ? Math.max(...items.map((i) => i.sortOrder)) + 10 : 10),
    [items]
  );
  const liveEditingItem = useMemo(
    () => (editingItem ? items.find((i) => i.id === editingItem.id) ?? editingItem : null),
    [editingItem, items]
  );

  const openCreate = () => {
    setEditingItem(null);
    setDrawerOpen(true);
  };
  const openEdit = (item: HrmSetupItem) => {
    setEditingItem(item);
    setDrawerOpen(true);
  };

  const confirmStatusChange = async () => {
    if (!statusTarget) return;
    try {
      await statusMutation.mutateAsync({
        id: statusTarget.id,
        activate: !statusTarget.isActive,
        rowVersionBase64: statusTarget.rowVersionBase64,
      });
    } catch {
      // Lỗi đã được hiển thị qua toast trong onError của mutation; danh sách tự tải lại ở onSettled.
    } finally {
      setStatusTarget(null);
    }
  };

  const columns: Column<HrmSetupItem>[] = [
    {
      key: 'sortOrder',
      header: 'TT',
      width: '60px',
      align: 'center',
      render: (i) => <span className="font-mono text-xs text-slate-500">{i.sortOrder}</span>,
    },
    {
      key: 'code',
      header: 'Mã',
      width: '190px',
      render: (i) => (
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">
          {i.code}
          {i.isSystem && (
            <span title="Mục hệ thống — không được ngừng sử dụng">
              <Lock className="h-3 w-3 text-slate-400" />
            </span>
          )}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Tên',
      minWidth: '220px',
      render: (i) => <div className="truncate font-medium text-slate-800 dark:text-slate-100">{i.name}</div>,
    },
    {
      key: 'description',
      header: 'Mô tả',
      minWidth: '220px',
      render: (i) => (i.description
        ? <div className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300" title={i.description}>{i.description}</div>
        : <span className="text-xs text-slate-400">—</span>),
    },
    ...(catalog.scoped
      ? [
          {
            key: 'scope',
            header: 'Phạm vi',
            width: '170px',
            render: (i: HrmSetupItem) =>
              i.legalEntityId ? (
                <span title={i.legalEntityName ?? undefined}>
                  <Badge variant="secondary" size="sm" className="max-w-[150px]">
                    <span className="min-w-0 truncate">{i.legalEntityName ?? 'Riêng pháp nhân'}</span>
                  </Badge>
                </span>
              ) : (
                <Badge variant="outline" size="sm" className="whitespace-nowrap">Chung tập đoàn</Badge>
              ),
          } as Column<HrmSetupItem>,
        ]
      : []),
    ...catalog.columns.map(
      (c) => ({ key: c.key, header: c.label, width: c.width, render: c.render }) as Column<HrmSetupItem>
    ),
    {
      key: 'status',
      header: 'Trạng thái',
      width: '110px',
      render: (i) =>
        <StatusBadge status={i.isActive ? 'Active' : 'Inactive'} label={i.isActive ? 'Đang dùng' : 'Ngừng dùng'} size="sm" />,
    },
    {
      key: 'actions',
      header: '',
      width: '96px',
      align: 'right',
      stickyRight: true,
      render: (i) => (
        <Can permission={catalog.managePermission ?? MANAGE_PERMISSION}>
          <div className="flex items-center justify-end gap-1">
            <Button variant="ghost" size="icon" title="Sửa" aria-label={`Sửa ${i.name}`} onClick={() => openEdit(i)}>
              <Edit2 className="h-4 w-4" />
            </Button>
            {i.isActive ? (
              <Button
                variant="ghost"
                size="icon"
                title={i.isSystem ? 'Mục hệ thống không được ngừng sử dụng' : 'Ngừng sử dụng'}
                aria-label={`Ngừng sử dụng ${i.name}`}
                disabled={i.isSystem}
                onClick={() => setStatusTarget(i)}
              >
                <Power className="h-4 w-4 text-rose-500" />
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                title="Kích hoạt lại"
                aria-label={`Kích hoạt lại ${i.name}`}
                onClick={() => setStatusTarget(i)}
              >
                <RotateCcw className="h-4 w-4 text-emerald-600" />
              </Button>
            )}
          </div>
        </Can>
      ),
    },
  ];

  const scopeFilterOptions = [
    { value: ALL_SCOPES, label: 'Tất cả phạm vi' },
    ...legalEntities.map((le) => ({ value: le.id, label: `Chung + riêng ${le.name}` })),
  ];

  return (
    <PageContainer
      compact
      title="Thiết lập danh mục nhân sự"
      subtitle="Danh mục nền dùng cho hồ sơ, hợp đồng, nghỉ việc và báo cáo nhân sự"
      breadcrumbs={[{ label: 'Nhân sự (HRM)' }, { label: 'Thiết lập danh mục' }]}
      headerMeta={
        catalog.description ? (
          <span
            className="inline-flex max-w-full items-center gap-1 text-xs text-slate-500 dark:text-slate-400"
            title={catalog.description}
          >
            {/* Rule 25 §6: mô tả tĩnh của danh mục chỉ ở tooltip + trình đọc màn hình, không thành dòng chữ */}
            <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="sr-only">{catalog.description}</span>
          </span>
        ) : undefined
      }
      actions={
        <>
          {/* Tab danh mục nằm trong cụm actions của header (QUY TẮC 2 HÀNG); quá dài thì cuộn + menu "Tất cả tab" */}
          <div className="w-full min-w-0 lg:w-[18rem] xl:w-[30rem] 2xl:w-[40rem]">
            <Tabs
              tabs={HRM_SETUP_CATALOGS.map((c) => ({ id: c.key, label: c.label, shortLabel: c.shortLabel }))}
              activeTab={activeKey}
              onChange={(tab) => updateParams({ tab, le: null, q: null })}
              showDropdown
              size="sm"
              className="!border-b-0 !bg-transparent"
            />
          </div>
          <Can permission={catalog.managePermission ?? MANAGE_PERMISSION}>
            <Button onClick={openCreate} className="shrink-0" title={catalog.createLabel} aria-label={catalog.createLabel}>
              <Plus className="h-4 w-4 sm:mr-1.5" />
              <span className="hidden sm:inline">{catalog.createLabel}</span>
            </Button>
          </Can>
        </>
      }
    >
      {/* Hàng 2 duy nhất = toolbar của lưới: tìm kiếm bên trái; phạm vi, ngừng dùng, làm mới bên phải */}
      <DataGrid
        columns={columns}
        data={items}
        rowKey={(row) => row.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được danh mục"
        density="compact"
        stickyHeader
        gridStorageKey={`hrm-setup-catalog-${activeKey}`}
        toolbarExtraLeft={
          <div className="w-44 shrink-0 xl:w-60">
            <SearchInput
              value={searchTerm}
              onChange={(q) => updateParams({ q })}
              onClear={() => updateParams({ q: null })}
              placeholder="Tìm theo mã hoặc tên…"
            />
          </div>
        }
        toolbarExtraRight={
          <>
            {catalog.scoped && (
              <div className="w-28 shrink-0 sm:w-40 xl:w-56">
                <Select
                  options={scopeFilterOptions}
                  value={legalEntityId ?? ALL_SCOPES}
                  onChange={(v: any) => {
                    const next = String(v?.target?.value ?? v ?? '');
                    updateParams({ le: next && next !== ALL_SCOPES ? next : null });
                  }}
                  isClearable={false}
                  size="sm"
                />
              </div>
            )}
            <label
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300"
              title="Hiện mục ngừng dùng"
            >
              <Switch
                aria-label="Hiện mục ngừng dùng"
                checked={includeInactive}
                onCheckedChange={(c) => updateParams({ inactive: c ? '1' : null })}
              />
              <span className="hidden 2xl:inline">Hiện mục ngừng dùng</span>
            </label>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0 px-2"
              title="Làm mới danh mục"
              aria-label="Làm mới danh mục"
              onClick={() => refetch()}
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            </Button>
          </>
        }
        emptyTitle={searchTerm ? 'Không có mục khớp tìm kiếm' : 'Chưa có mục nào'}
        emptyDescription={
          searchTerm ? 'Thử từ khóa khác hoặc xóa bộ lọc.' : `Thêm ${catalog.label.toLowerCase()} đầu tiên để bắt đầu.`
        }
        emptyAction={
          searchTerm ? (
            <Button size="sm" variant="outline" onClick={() => updateParams({ q: null })}>
              Xoá tìm kiếm
            </Button>
          ) : (
            <Can permission={catalog.managePermission ?? MANAGE_PERMISSION}>
              <Button size="sm" onClick={openCreate}>
                <Plus className="mr-1.5 h-4 w-4" />
                {catalog.createLabel}
              </Button>
            </Can>
          )
        }
      />

      <SetupItemDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        catalog={catalog}
        item={liveEditingItem}
        legalEntities={legalEntities}
        defaultLegalEntityId={legalEntityId}
        nextSortOrder={nextSortOrder}
      />

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={statusTarget?.isActive ? 'Ngừng sử dụng mục danh mục?' : 'Kích hoạt lại mục danh mục?'}
        description={
          statusTarget?.isActive
            ? `“${statusTarget?.name}” sẽ không còn xuất hiện trong các lựa chọn nghiệp vụ. Dữ liệu đã dùng mục này vẫn giữ nguyên.`
            : `“${statusTarget?.name}” sẽ xuất hiện lại trong các lựa chọn nghiệp vụ.`
        }
        confirmLabel={statusTarget?.isActive ? 'Ngừng sử dụng' : 'Kích hoạt'}
        variant={statusTarget?.isActive ? 'danger' : 'primary'}
        onConfirm={confirmStatusChange}
      />
    </PageContainer>
  );
};

export default HrmSetupPage;
