import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Plus,
  Edit2,
  Power,
  CheckCircle,
  RefreshCw,
  AlertCircle,
  Shield,
  Layers,
  FileCode,
  Sliders,
  List,
  HelpCircle,
  CircleDot,
} from 'lucide-react';
import { QuickFilterPopover } from '../../../components/common/datagrid/QuickFilterPopover';
import { Button } from '../../../components/common/Button';
import { Can } from '../../../components/common/AuthGuards';
import { ConfirmDialog } from '../../../components/common/Modal';
import { DataGrid, Column } from '../../../components/common/DataGrid';
import { Catalog, ReferenceDataItem, ItemFilter } from '../types/referenceData';
import {
  useItems,
  useDeactivateItem,
  useActivateItem,
} from '../hooks/useItems';
import { ItemDrawerForm } from './ItemDrawerForm';
import { CatalogConflictModal } from './CatalogConflictModal';
import { CatalogFormApplicationTab } from '../../systemForms/components/CatalogFormApplicationTab';
import {
  HelpTooltip,
  ProcessFlowHelpButton,
  useOnboardingState,
} from '../../reference-data-onboarding';
import { PageContainer } from '../../../components/common/PageContainer';
import { SearchInput } from '@/components/common/Input';
import { InlineFilterChips, FilterChip } from '@/components/common/InlineFilterChips';
import { StatusBadge } from '@/components/common/StatusBadge';

interface CatalogItemsViewProps {
  catalog: Catalog;
  onBack: () => void;
  /** Nút cấp trang (vd: HelpButton) hiển thị ở cuối header. */
  headerActions?: React.ReactNode;
}

export const CatalogItemsView: React.FC<CatalogItemsViewProps> = ({ catalog, onBack, headerActions }) => {
  const [filter, setFilter] = useState<ItemFilter>({
    catalogId: catalog.id,
    page: 1,
    pageSize: 10,
    searchTerm: '',
    isActive: '',
    sortBy: 'DisplayOrder',
    sortOrder: 'ASC',
  });

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ReferenceDataItem | null>(null);
  const [actionItem, setActionItem] = useState<{
    item: ReferenceDataItem;
    type: 'deactivate' | 'activate';
  } | null>(null);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'items' | 'forms'>('items');

  const { data, isLoading, isError, error, refetch, isFetching } = useItems(catalog.id, filter);
  const deactivateMutation = useDeactivateItem(catalog.id);
  const activateMutation = useActivateItem(catalog.id);
  const { startTour, registerActionHandler } = useOnboardingState();

  useEffect(() => {
    return registerActionHandler((action) => {
      if (action === 'SWITCH_TO_FORM_APP_TAB') {
        setActiveTab('forms');
      } else if (action === 'OPEN_FORM_WIZARD_STEP_1') {
        setActiveTab('forms');
      }
    });
  }, [registerActionHandler]);

  const handleSearchChange = (value: string) => {
    setFilter((prev) => ({ ...prev, searchTerm: value, page: 1 }));
  };

  const handlePageChange = (newPage: number) => {
    setFilter((prev) => ({ ...prev, page: newPage }));
  };

  const handleOpenCreate = () => {
    setEditingItem(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (item: ReferenceDataItem) => {
    setEditingItem(item);
    setFormOpen(true);
  };

  const handleConfirmAction = async () => {
    if (!actionItem) return;
    const { item, type } = actionItem;

    try {
      if (type === 'deactivate') {
        await deactivateMutation.mutateAsync({
          itemId: item.id,
          payload: { rowVersion: item.rowVersionBase64 },
        });
      } else {
        await activateMutation.mutateAsync({
          itemId: item.id,
          payload: { rowVersion: item.rowVersionBase64 },
        });
      }
      setActionItem(null);
    } catch (err: any) {
      if (err.status === 409 || err.code === 'CONCURRENCY_CONFLICT') {
        setActionItem(null);
        setConflictModalOpen(true);
      }
    }
  };

  const isMutating = deactivateMutation.isPending || activateMutation.isPending;
  const isCatalogInactive = !catalog.isActive;

  const columns: Column<ReferenceDataItem>[] = [
    {
      key: 'displayOrder',
      header: (
        <span className="inline-flex items-center gap-1">
          <span>Thứ tự</span>
          <HelpTooltip
            title="Thứ tự hiển thị"
            text="Số nhỏ hiển thị trước trong danh sách hộp chọn (Dropdown)."
          />
        </span>
      ),
      width: '90px',
      align: 'center',
      render: (item) => (
        <span className="font-mono text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
          {item.displayOrder}
        </span>
      ),
    },
    {
      key: 'code',
      header: 'Mã giá trị (Code)',
      width: '180px',
      render: (item) => (
        <div className="font-mono font-semibold text-emerald-900 text-xs bg-emerald-50 px-2 py-1 rounded inline-block border border-emerald-200">
          {item.code}
        </div>
      ),
    },
    {
      key: 'name',
      header: 'Tên giá trị & Thông tin phụ',
      render: (item) => (
        <div>
          <div className="font-medium text-slate-900">{item.name}</div>
          {item.parentItemCode && (
            <div className="text-xs text-slate-500 mt-0.5">
              Mục cha:{' '}
              <span className="font-mono font-medium text-slate-700">
                [{item.parentItemCode}] {item.parentItemName}
              </span>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'value',
      header: 'Giá trị nghiệp vụ (Value)',
      width: '180px',
      render: (item) =>
        item.value ? (
          <span className="font-mono text-xs text-slate-700 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
            {item.value}
          </span>
        ) : (
          <span className="text-xs text-slate-400" title="Chưa đặt giá trị">—</span>
        ),
    },
    {
      key: 'metadataJson',
      header: 'Metadata',
      width: '110px',
      align: 'center',
      render: (item) =>
        item.metadataJson ? (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono bg-amber-50 text-amber-700 border border-amber-200"
            title={item.metadataJson}
          >
            <FileCode className="w-3 h-3 text-amber-500" />
            JSON
          </span>
        ) : (
          <span className="text-xs text-slate-300">--</span>
        ),
    },
    {
      key: 'isActive',
      header: 'Trạng thái',
      width: '120px',
      align: 'center',
      render: (item) => (
        <StatusBadge status={item.isActive ? 'Active' : 'Inactive'} label={item.isActive ? 'Hoạt động' : 'Ngừng sử dụng'} size="sm" />
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      width: '130px',
      align: 'right',
      render: (item) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          <Can permission="system.reference_data.manage">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleOpenEdit(item)}
              disabled={isCatalogInactive}
              className="text-slate-600 hover:text-blue-600 hover:bg-blue-50 p-1.5 h-auto disabled:opacity-40"
              title={isCatalogInactive ? 'Nhóm danh mục đang ngừng hoạt động' : 'Chỉnh sửa giá trị'}
              aria-label={`Chỉnh sửa giá trị ${item.name}`}
            >
              <Edit2 className="w-4 h-4" />
            </Button>

            {item.isActive ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setActionItem({ item, type: 'deactivate' })}
                disabled={isCatalogInactive}
                className="text-slate-600 hover:text-amber-600 hover:bg-amber-50 p-1.5 h-auto disabled:opacity-40"
                title={isCatalogInactive ? 'Nhóm danh mục đang ngừng hoạt động' : 'Vô hiệu hóa giá trị'}
                aria-label={`Vô hiệu hóa giá trị ${item.name}`}
              >
                <Power className="w-4 h-4" />
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setActionItem({ item, type: 'activate' })}
                disabled={isCatalogInactive}
                className="text-slate-600 hover:text-emerald-600 hover:bg-emerald-50 p-1.5 h-auto disabled:opacity-40"
                title={isCatalogInactive ? 'Nhóm danh mục đang ngừng hoạt động' : 'Kích hoạt lại giá trị'}
                aria-label={`Kích hoạt lại giá trị ${item.name}`}
              >
                <CheckCircle className="w-4 h-4" />
              </Button>
            )}
          </Can>
        </div>
      ),
    },
  ];

  const tabBtnClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
      active
        ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-sky-400 shadow-2xs'
        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
    }`;

  return (
    <PageContainer
      compact
      title={catalog.name}
      subtitle={catalog.description || 'Không có mô tả chi tiết'}
      breadcrumbs={[{ label: 'Dữ liệu nguồn (Master Data)' }, { label: catalog.name }]}
      headerMeta={
        <div className="flex items-center gap-1.5 min-w-0 overflow-hidden whitespace-nowrap">
          <span className="font-mono text-xs font-bold text-blue-900 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 shrink-0">
            {catalog.code}
          </span>
          <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
            <Layers className="w-3 h-3 text-slate-500" />
            <span>{catalog.ownerModule}</span>
            <HelpTooltip
              title="Phân hệ sở hữu danh mục"
              text="Phân hệ sở hữu không tự động gắn danh mục vào màn hình. Hãy chọn tab 'Áp dụng vào biểu mẫu' để gắn vào Hồ sơ học viên hoặc Lưới nhập nhanh."
            />
          </span>
          {catalog.isSystem ? (
            <span
              className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200 shrink-0"
              title="Danh mục hệ thống cốt lõi (SYSTEM_CONTROLLED)"
            >
              <Shield className="w-3 h-3 text-purple-500" />
              SYSTEM_CONTROLLED
            </span>
          ) : (
            <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200 shrink-0">
              ADMIN_MANAGED
            </span>
          )}
          <StatusBadge status={catalog.isActive ? 'Active' : 'Inactive'} label={catalog.isActive ? 'Hoạt động' : 'Ngừng sử dụng'} size="sm" />
          {/* Cảnh báo INACTIVE: badge trong header thay cho banner */}
          {isCatalogInactive && (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0"
              title="Nhóm danh mục này đang ở trạng thái ngừng sử dụng (INACTIVE). Các thao tác thêm mới và cập nhật giá trị con đã bị khóa."
              role="status"
            >
              <AlertCircle className="w-3 h-3 text-amber-600" />
              Đã khóa chỉnh sửa
            </span>
          )}
        </div>
      }
      actions={
        <div className="flex items-center gap-2" data-onboarding-id="refdata-page-header">
          <Button
            variant="outline"
            size="sm"
            onClick={onBack}
            className="flex items-center gap-1.5 text-slate-600 hover:text-slate-900 border-slate-300 shrink-0"
            title="Quay lại danh mục"
            aria-label="Quay lại danh mục"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden 2xl:inline">Quay lại danh mục</span>
          </Button>
          <button
            type="button"
            onClick={() => startTour('REF_DATA_WORKFLOW', activeTab === 'forms' ? 3 : 2)}
            data-onboarding-id="catalog-items-step-help-btn"
            title="Hướng dẫn bước này"
            aria-label="Hướng dẫn bước này"
            className="inline-flex items-center gap-1 h-[26px] px-2.5 rounded-md text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <HelpCircle className="w-3.5 h-3.5 text-blue-600" />
            <span className="hidden 2xl:inline">Hướng dẫn bước này</span>
          </button>
          <ProcessFlowHelpButton activeStage={activeTab === 'forms' ? 3 : 2} />
          {headerActions}
        </div>
      }
    >
    <div className="space-y-2.5">
      {/* Hàng toolbar duy nhất: tab Items / Áp dụng + tìm kiếm + bộ lọc + làm mới + thêm */}
      <div
        data-onboarding-id="catalog-items-toolbar"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 h-12 shadow-sm flex items-center justify-between gap-2 min-w-0"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto scrollbar-none py-0.5">
          <div className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('items')}
              data-onboarding-id="catalog-tab-items"
              className={tabBtnClass(activeTab === 'items')}
              title="Giá trị danh mục (Items)"
            >
              <List className="w-3.5 h-3.5" />
              <span>Giá trị<span className="hidden xl:inline"> danh mục</span></span>
              <span className="text-[10px] px-1.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 leading-4">
                {data?.totalItems ?? 0}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('forms')}
              data-onboarding-id="catalog-tab-forms"
              className={tabBtnClass(activeTab === 'forms')}
              title="Mẹo: Sau khi thêm đủ Giá trị, hãy chuyển sang tab Áp dụng vào biểu mẫu để đưa lên màn hình."
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Áp dụng vào biểu mẫu</span>
            </button>
          </div>

          {activeTab === 'items' && (
            <>
              <SearchInput
                value={filter.searchTerm || ''}
                onChange={handleSearchChange}
                placeholder="Tìm theo mã hoặc tên giá trị..."
                aria-label="Tìm theo mã hoặc tên giá trị"
                className="w-44 sm:w-56 md:w-64 shrink-0"
              />

              <div className="shrink-0">
                <QuickFilterPopover
                  query={{ isActive: filter.isActive === '' || filter.isActive === undefined ? '' : String(filter.isActive) }}
                  storageKey="shd_filters_catalog_items"
                  matchCount={data?.totalItems}
                  onChange={(patch) =>
                    setFilter((prev) => ({ ...prev, isActive: patch.isActive ? patch.isActive === 'true' : '', page: 1 }))
                  }
                  fields={[
                    {
                      id: 'isActive',
                      label: 'Trạng thái',
                      icon: CircleDot,
                      options: [
                        { value: 'true', label: 'Đang hoạt động (ACTIVE)' },
                        { value: 'false', label: 'Ngừng sử dụng (INACTIVE)' },
                      ],
                    },
                  ]}
                />
              </div>
            </>
          )}
        </div>

        {activeTab === 'items' && filter.isActive !== '' && filter.isActive !== undefined && (
          <InlineFilterChips
            onClearAll={() => setFilter((prev) => ({ ...prev, isActive: '', page: 1 }))}
            className="min-w-[96px] flex-none"
          >
            <FilterChip
              label={`Trạng thái: ${filter.isActive ? 'Hoạt động' : 'Ngừng sử dụng'}`}
              onRemove={() => setFilter((prev) => ({ ...prev, isActive: '', page: 1 }))}
            />
          </InlineFilterChips>
        )}

        {activeTab === 'items' && (
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
              className="text-slate-600 border-slate-300"
              title="Làm mới danh sách"
              aria-label="Làm mới danh sách giá trị"
            >
              <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>

            <Can permission="system.reference_data.manage">
              <Button
                size="sm"
                onClick={handleOpenCreate}
                disabled={isCatalogInactive}
                data-onboarding-id="catalog-item-add-btn"
                className="flex items-center gap-1.5 whitespace-nowrap"
                title={isCatalogInactive ? 'Nhóm danh mục đang ngừng hoạt động' : 'Thêm giá trị'}
              >
                <Plus className="w-4 h-4" />
                Thêm giá trị
              </Button>
            </Can>
          </div>
        )}
      </div>

      {activeTab === 'forms' ? (
        <CatalogFormApplicationTab
          catalogId={catalog.id}
          catalogCode={catalog.code}
          catalogName={catalog.name}
        />
      ) : (
        <>
          {/* Error Banner */}
          {isError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-red-800 text-sm">
              <AlertCircle className="w-5 h-5 text-red-600 mt-0.5 flex-shrink-0" />
              <div className="flex-1">
                <div className="font-semibold">Lỗi tải danh sách giá trị danh mục</div>
                <div className="text-xs mt-0.5 text-red-700">
                  {(error as any)?.message || 'Không thể kết nối đến máy chủ API.'}
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={() => refetch()} className="border-red-300 text-red-700">
                Thử lại
              </Button>
            </div>
          )}

          {/* Items DataGrid */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <DataGrid<ReferenceDataItem>
              columns={columns}
              data={data?.items || []}
              isLoading={isLoading}
              totalItems={data?.totalItems || 0}
              totalPages={data?.totalPages || 0}
              page={data?.page || filter.page}
              pageSize={data?.pageSize || filter.pageSize}
              onPageChange={handlePageChange}
              emptyTitle="Chưa có giá trị. Thêm các lựa chọn để dùng trong Dropdown"
              emptyDescription={`Nhóm danh mục [${catalog.code}] hiện chưa có giá trị con nào. Hãy thêm các lựa chọn để nhân viên có thể chọn trên biểu mẫu.`}
              emptyAction={
                !isCatalogInactive ? (
                  <Can permission="system.reference_data.manage">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleOpenCreate}
                      className="bg-blue-600 hover:bg-blue-700 text-white"
                    >
                      <Plus className="w-4 h-4 mr-1.5" />
                      Thêm giá trị đầu tiên
                    </Button>
                  </Can>
                ) : undefined
              }
            />
          </div>

          {/* Item Drawer Form */}
          <ItemDrawerForm
            isOpen={formOpen}
            onClose={() => setFormOpen(false)}
            catalogId={catalog.id}
            catalogCode={catalog.code}
            catalogName={catalog.name}
            item={editingItem}
            existingItems={data?.items || []}
            onConflict={() => setConflictModalOpen(true)}
          />
        </>
      )}

      {/* Confirm Deactivate / Activate Dialog */}
      <ConfirmDialog
        isOpen={Boolean(actionItem)}
        onClose={() => setActionItem(null)}
        onConfirm={handleConfirmAction}
        isLoading={isMutating}
        title={
          actionItem?.type === 'deactivate'
            ? 'Xác nhận ngừng sử dụng giá trị'
            : 'Xác nhận kích hoạt lại giá trị'
        }
        message={
          actionItem?.type === 'deactivate'
            ? `Bạn có chắc chắn muốn vô hiệu hóa giá trị [${actionItem?.item.code}] ${actionItem?.item.name}? Giá trị này sẽ không còn xuất hiện trong các danh mục lựa chọn mới.`
            : `Bạn có chắc chắn muốn kích hoạt lại giá trị [${actionItem?.item.code}] ${actionItem?.item.name}?`
        }
        confirmLabel={actionItem?.type === 'deactivate' ? 'Vô hiệu hóa' : 'Kích hoạt lại'}
        variant={actionItem?.type === 'deactivate' ? 'danger' : 'primary'}
      />

      {/* 409 Conflict Modal */}
      <CatalogConflictModal
        isOpen={conflictModalOpen}
        onClose={() => setConflictModalOpen(false)}
        onReload={() => {
          setConflictModalOpen(false);
          refetch();
        }}
      />
    </div>
    </PageContainer>
  );
};
