import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Calculator, Copy, Edit2, Info, Plus, Power, RefreshCw, RotateCcw } from 'lucide-react';
import {
  Button,
  Can,
  ConfirmDialog,
  CustomSelect,
  FilterChip,
  InlineFilterChips,
  PageContainer,
  SearchInput,
  Switch,
  Tabs,
} from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { StatusBadge } from '@/components/common/StatusBadge';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { TA_CATALOGS, getTaCatalogDef } from '../catalogs';
import { ConfirmConflictNote, TaScopeBadge, ALL_SCOPES, useRowConfirm } from '../../shared';
import { TaCatalogDrawer } from '../components/TaCatalogDrawer';
import { LegalEntitySettingsTab } from '../components/LegalEntitySettingsTab';
import { ShiftSimulationDrawer } from '../components/ShiftSimulationDrawer';
import { TA_SETUP_MANAGE_PERMISSION as MANAGE_PERMISSION, TA_SETUP_VIEW_PERMISSION as VIEW_PERMISSION } from '../constants';
import { useChangeTaSetupStatus, useTaSetupItems } from '../hooks/useTaSetup';
import type { TaAnyCatalogItem, TaCatalogKey, TaSetupTabKey, TaShift } from '../types';

const LE_SETTINGS_TAB = 'legal-entity-settings';

const TAB_ITEMS = [
  ...TA_CATALOGS.map((c) => ({ id: c.key, label: c.label, shortLabel: c.shortLabel })),
  { id: LE_SETTINGS_TAB, label: 'Cài đặt pháp nhân', shortLabel: 'Pháp nhân' },
];

/**
 * Cấu hình chấm công (TA-1): ca, mẫu ngày / tuần, quy tắc, bộ hệ số OT, loại nghỉ, cài đặt pháp nhân.
 * Tab, phạm vi, tìm kiếm và "hiện mục ngừng dùng" được giữ trên URL (giống HrmSetupPage).
 */
export const TaSetupPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab = (TAB_ITEMS.some((t) => t.id === rawTab) ? rawTab : TA_CATALOGS[0].key) as TaSetupTabKey;
  const isSettingsTab = activeTab === LE_SETTINGS_TAB;
  const catalog = getTaCatalogDef(isSettingsTab ? TA_CATALOGS[0].key : (activeTab as TaCatalogKey));
  const searchTerm = searchParams.get('q') ?? '';
  // undefined = mọi mục được thấy; có giá trị = mục dùng chung + mục riêng của pháp nhân đó.
  const legalEntityId = searchParams.get('le') || undefined;
  const includeInactive = searchParams.get('inactive') === '1';

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setSearchParams(next, { replace: true });
  };

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TaAnyCatalogItem | null>(null);
  const [copySource, setCopySource] = useState<TaAnyCatalogItem | null>(null);
  const [simulationOpen, setSimulationOpen] = useState(false);
  const [simulationShift, setSimulationShift] = useState<TaShift | null>(null);

  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });

  const {
    data: rawItems,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useTaSetupItems(
    catalog.key,
    { legalEntityId, includeInactive, searchTerm: searchTerm.trim() || undefined },
    !isSettingsTab
  );
  const items = useMemo(() => (rawItems ?? []) as TaAnyCatalogItem[], [rawItems]);
  const statusMutation = useChangeTaSetupStatus(catalog.key);

  const liveEditingItem = useMemo(
    () => (editingItem ? items.find((i) => i.id === editingItem.id) ?? editingItem : null),
    [editingItem, items]
  );

  const openCreate = () => {
    setEditingItem(null);
    setCopySource(null);
    setDrawerOpen(true);
  };
  const openEdit = (item: TaAnyCatalogItem) => {
    setEditingItem(item);
    setCopySource(null);
    setDrawerOpen(true);
  };
  // Sao chép = tạo mới điền sẵn từ mục nguồn (lưu bằng POST tạo, không phải cập nhật).
  const openCopy = (item: TaAnyCatalogItem) => {
    setEditingItem(null);
    setCopySource(item);
    setDrawerOpen(true);
  };
  // Chỉ danh mục ca: các danh mục khác còn cần xử lý riêng (vd. mã tham chiếu, dòng con) nên chưa bật.
  const canCopy = catalog.key === 'shifts';
  // Giả lập một ngày: chỉ ca đã lưu (quyền xem cấu hình là đủ — giả lập không ghi gì).
  const canSimulate = catalog.key === 'shifts';
  const openSimulation = (item: TaAnyCatalogItem) => {
    setSimulationShift(item as TaShift);
    setSimulationOpen(true);
  };

  // Ngừng dùng / kích hoạt lại: lỗi thường hiện toast (vd. HAS_DEPENDENT_RECORDS); 409 phiên bản thì tải lại
  // và giữ hộp thoại mở với dữ liệu mới nhất để người dùng xác nhận lại.
  const statusConfirm = useRowConfirm<TaAnyCatalogItem>({
    run: (row) => statusMutation.mutateAsync({ id: row.id, activate: !row.isActive, rowVersionBase64: row.rowVersionBase64 }),
    reload: async () => ((await refetch()).data ?? []) as TaAnyCatalogItem[],
    stillApplies: (fresh, previous) => fresh.isActive === previous.isActive,
  });
  const statusTarget = statusConfirm.target;

  const columns: Column<TaAnyCatalogItem>[] = [
    {
      key: 'code',
      header: 'Mã',
      width: '140px',
      accessorFn: (i) => i.code,
      render: (i) => <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">{i.code}</span>,
    },
    {
      key: 'name',
      header: 'Tên',
      minWidth: '200px',
      accessorFn: (i) => i.name,
      render: (i) => <div className="truncate font-medium text-slate-800 dark:text-slate-100" title={i.name}>{i.name}</div>,
    },
    {
      key: 'scope',
      header: 'Phạm vi',
      width: '170px',
      accessorFn: (i) => (i.legalEntityId ? i.legalEntityName ?? 'Riêng pháp nhân' : 'Chung tập đoàn'),
      render: (i) => <TaScopeBadge legalEntityId={i.legalEntityId} legalEntityName={i.legalEntityName} />,
    },
    ...catalog.columns.map(
      (c): Column<TaAnyCatalogItem> => ({
        key: c.key,
        header: c.label,
        width: c.width,
        minWidth: c.minWidth,
        align: c.align,
        accessorFn: c.value,
        render: c.render,
      })
    ),
    {
      key: 'status',
      header: 'Trạng thái',
      width: '110px',
      accessorFn: (i) => (i.isActive ? 'Đang dùng' : 'Ngừng dùng'),
      render: (i) => <StatusBadge status={i.isActive ? 'Active' : 'Inactive'} label={i.isActive ? 'Đang dùng' : 'Ngừng dùng'} size="sm" />,
    },
    {
      key: 'actions',
      header: '',
      // Ca: 4 nút (Giả lập, Sao chép, Sửa, Ngừng dùng) trên một hàng.
      width: canSimulate ? '144px' : '112px',
      align: 'right',
      stickyRight: true,
      render: (i) => (
        <div className="flex items-center justify-end gap-1">
          {canSimulate && (
            <Can permission={VIEW_PERMISSION}>
              <Button variant="ghost" size="xs" className="w-7 px-0" title={`Giả lập ${i.name}`} aria-label={`Giả lập ${i.name}`} onClick={() => openSimulation(i)}>
                <Calculator className="h-3.5 w-3.5" />
              </Button>
            </Can>
          )}
          <Can permission={MANAGE_PERMISSION}>
            {canCopy && (
              <Button variant="ghost" size="xs" className="w-7 px-0" title={`Sao chép ${i.name}`} aria-label={`Sao chép ${i.name}`} onClick={() => openCopy(i)}>
                <Copy className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button variant="ghost" size="xs" className="w-7 px-0" title={`Sửa ${i.name}`} aria-label={`Sửa ${i.name}`} onClick={() => openEdit(i)}>
              <Edit2 className="h-3.5 w-3.5" />
            </Button>
            {i.isActive ? (
              <Button variant="ghost" size="xs" className="w-7 px-0" title={`Ngừng sử dụng ${i.name}`} aria-label={`Ngừng sử dụng ${i.name}`} onClick={() => statusConfirm.open(i)}>
                <Power className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" />
              </Button>
            ) : (
              <Button variant="ghost" size="xs" className="w-7 px-0" title={`Kích hoạt lại ${i.name}`} aria-label={`Kích hoạt lại ${i.name}`} onClick={() => statusConfirm.open(i)}>
                <RotateCcw className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              </Button>
            )}
          </Can>
        </div>
      ),
    },
  ];

  const scopeFilterOptions = [
    { value: ALL_SCOPES, label: 'Tất cả phạm vi' },
    ...legalEntities.map((le) => ({ value: le.id, label: `Chung + riêng ${le.name}` })),
  ];
  const scopeFilterName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'pháp nhân đã chọn' : null;
  const hasFilter = Boolean(legalEntityId || includeInactive);
  const clearFilters = () => updateParams({ le: null, inactive: null });

  const description = isSettingsTab
    ? 'Giờ đêm, kỳ công, nghỉ bù, lịch nghỉ lễ của từng pháp nhân.'
    : catalog.description;

  return (
    <PageContainer
      compact
      title="Cấu hình chấm công"
      subtitle="Ca, mẫu lịch, quy tắc, bộ hệ số OT, loại nghỉ và cài đặt pháp nhân"
      breadcrumbs={[{ label: 'Chấm công (TA)' }, { label: 'Cấu hình chấm công' }]}
      headerMeta={
        <span className="inline-flex max-w-full items-center gap-1 text-xs text-slate-500 dark:text-slate-400" title={description}>
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="hidden truncate 2xl:inline">{description}</span>
          <span className="sr-only 2xl:hidden">{description}</span>
        </span>
      }
      actions={
        <>
          {/* Tab nằm trong cụm actions của header (QUY TẮC 2 HÀNG); quá dài thì cuộn + menu "Tất cả tab" */}
          <div className="w-full min-w-0 lg:w-[18rem] xl:w-[30rem] 2xl:w-[40rem]">
            <Tabs
              tabs={TAB_ITEMS}
              activeTab={activeTab}
              onChange={(tab) => updateParams({ tab, q: null })}
              showDropdown
              size="sm"
              className="!border-b-0 !bg-transparent"
            />
          </div>
          {!isSettingsTab && (
            <Can permission={MANAGE_PERMISSION}>
              <Button onClick={openCreate} className="shrink-0" title={catalog.createLabel} aria-label={catalog.createLabel}>
                <Plus className="h-4 w-4 sm:mr-1.5" />
                <span className="hidden sm:inline">{catalog.createLabel}</span>
              </Button>
            </Can>
          )}
        </>
      }
    >
      {isSettingsTab ? (
        <LegalEntitySettingsTab searchTerm={searchTerm} onSearchChange={(q) => updateParams({ q: q || null })} />
      ) : (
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
          gridStorageKey={`ta-setup-${activeTab}`}
          // Hàng 2 duy nhất: tìm kiếm + bộ lọc + chip đang lọc nằm trong vùng cuộn ngang bên trái; "Làm mới" ghim bên phải.
          toolbarExtraLeft={
            <>
              <div className="w-40 shrink-0 sm:w-44 xl:w-60">
                <SearchInput
                  value={searchTerm}
                  onChange={(q) => updateParams({ q })}
                  onClear={() => updateParams({ q: null })}
                  placeholder="Tìm theo mã hoặc tên…"
                  aria-label="Tìm theo mã hoặc tên"
                />
              </div>
              <div className="w-36 shrink-0 sm:w-44 xl:w-56">
                <CustomSelect
                  options={scopeFilterOptions}
                  value={legalEntityId ?? ALL_SCOPES}
                  onChange={(next) => updateParams({ le: next && next !== ALL_SCOPES ? next : null })}
                  isClearable={false}
                  searchable={scopeFilterOptions.length > 8}
                  size="sm"
                  ariaLabel="Lọc theo phạm vi"
                  title="Lọc theo phạm vi: mục dùng chung + mục riêng của pháp nhân được chọn"
                />
              </div>
              <label
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap px-1 text-xs text-slate-600 dark:text-slate-300"
                title="Hiện cả mục đã ngừng dùng"
              >
                <Switch
                  aria-label="Hiện mục ngừng dùng"
                  checked={includeInactive}
                  onCheckedChange={(c) => updateParams({ inactive: c ? '1' : null })}
                />
                <span className="hidden xl:inline">Ngừng dùng</span>
              </label>
              {hasFilter && (
                <InlineFilterChips onClearAll={clearFilters} className="min-w-[96px]">
                  {scopeFilterName && <FilterChip label={`Phạm vi: chung + ${scopeFilterName}`} onRemove={() => updateParams({ le: null })} />}
                  {includeInactive && <FilterChip label="Gồm mục ngừng dùng" onRemove={() => updateParams({ inactive: null })} />}
                </InlineFilterChips>
              )}
            </>
          }
          toolbarExtraRight={
            <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới danh mục" aria-label="Làm mới danh mục" onClick={() => refetch()}>
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
          }
          emptyTitle={searchTerm || hasFilter ? 'Không có mục khớp bộ lọc' : 'Chưa có mục nào'}
          emptyDescription={
            searchTerm || hasFilter
              ? 'Thử từ khoá khác hoặc bỏ bớt bộ lọc.'
              : `Thêm ${catalog.label.toLowerCase()} đầu tiên để bắt đầu.`
          }
          emptyAction={
            searchTerm || hasFilter ? (
              <Button size="sm" variant="outline" onClick={() => updateParams({ q: null, le: null, inactive: null })}>
                Xoá tìm kiếm và bộ lọc
              </Button>
            ) : (
              <Can permission={MANAGE_PERMISSION}>
                <Button size="sm" onClick={openCreate}>
                  <Plus className="mr-1.5 h-4 w-4" />
                  {catalog.createLabel}
                </Button>
              </Can>
            )
          }
        />
      )}

      {!isSettingsTab && (
        <TaCatalogDrawer
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          catalog={catalog}
          item={liveEditingItem}
          copyFrom={copySource}
          legalEntities={legalEntities}
          defaultLegalEntityId={legalEntityId}
        />
      )}

      {canSimulate && (
        <ShiftSimulationDrawer
          isOpen={simulationOpen}
          onClose={() => setSimulationOpen(false)}
          shift={simulationShift}
          legalEntities={legalEntities}
          defaultLegalEntityId={legalEntityId}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        onClose={statusConfirm.close}
        isLoading={statusConfirm.busy}
        title={statusTarget?.isActive ? `Ngừng sử dụng ${catalog.label.toLowerCase()}?` : `Kích hoạt lại ${catalog.label.toLowerCase()}?`}
        description={
          statusTarget ? (
            <div className="space-y-2">
              {statusConfirm.conflict && <ConfirmConflictNote />}
              <p>
                <strong className="text-foreground">
                  {statusTarget.code} — {statusTarget.name}
                </strong>{' '}
                ({statusTarget.legalEntityId ? `riêng ${statusTarget.legalEntityName ?? 'pháp nhân'}` : 'dùng chung tập đoàn'}){' '}
                {statusTarget.isActive
                  ? 'sẽ không còn xuất hiện trong các lựa chọn khi khai báo mới.'
                  : 'sẽ xuất hiện lại trong các lựa chọn.'}
              </p>
              {statusTarget.isActive && (
                <ul className="list-disc space-y-0.5 pl-4">
                  <li>Dữ liệu đã dùng mục này (ca, mẫu lịch, gán lịch, lịch đã tính) vẫn giữ nguyên.</li>
                  <li>Hệ thống từ chối nếu mục đang được ca / mẫu lịch / gán lịch khác sử dụng.</li>
                  <li>Có thể kích hoạt lại bất cứ lúc nào (bật “Ngừng dùng” trên thanh công cụ để thấy mục).</li>
                </ul>
              )}
            </div>
          ) : undefined
        }
        confirmLabel={statusTarget?.isActive ? 'Ngừng sử dụng' : 'Kích hoạt'}
        variant={statusTarget?.isActive ? 'danger' : 'primary'}
        onConfirm={statusConfirm.confirm}
      />
    </PageContainer>
  );
};

export default TaSetupPage;
