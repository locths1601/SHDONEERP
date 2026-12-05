import React, { useState, useEffect } from 'react';
import {
  Plus,
  Edit2,
  Power,
  CheckCircle,
  RefreshCw,
  AlertCircle,
  Shield,
  Layers,
  ListOrdered,
  CircleDot,
} from 'lucide-react';
import { QuickFilterPopover } from '../../../components/common/datagrid/QuickFilterPopover';
import { Button } from '../../../components/common/Button';
import { Can } from '../../../components/common/AuthGuards';
import { ConfirmDialog } from '../../../components/common/Modal';
import { DataGrid, Column } from '../../../components/common/DataGrid';
import { PageContainer } from '../../../components/common/PageContainer';
import { Catalog, CatalogFilter } from '../types/referenceData';
import {
  useCatalogs,
  useDeactivateCatalog,
  useActivateCatalog,
} from '../hooks/useCatalogs';
import { CatalogDrawerForm } from '../components/CatalogDrawerForm';
import { CatalogConflictModal } from '../components/CatalogConflictModal';
import { CatalogItemsView } from '../components/CatalogItemsView';
import {
  HelpButton,
  HelpTooltip,
  FirstTimeOnboardingBanner,
  ProcessFlowHelpButton,
  OnboardingTour,
  useOnboardingState,
} from '../../reference-data-onboarding';
import { SearchInput } from '@/components/common/Input';
import { InlineFilterChips, FilterChip } from '@/components/common/InlineFilterChips';
import { StatusBadge } from '@/components/common/StatusBadge';

export const MasterDataCatalogListPage: React.FC = () => {
  const [filter, setFilter] = useState<CatalogFilter>({
    page: 1,
    pageSize: 10,
    searchTerm: '',
    ownerModule: '',
    isActive: '',
    isSystem: '',
    sortBy: 'Code',
    sortOrder: 'ASC',
  });

  const [selectedCatalog, setSelectedCatalog] = useState<Catalog | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingCatalog, setEditingCatalog] = useState<Catalog | null>(null);
  const [actionCatalog, setActionCatalog] = useState<{
    catalog: Catalog;
    type: 'deactivate' | 'activate';
  } | null>(null);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);

  const { data, isLoading, isError, error, refetch, isFetching } = useCatalogs(filter);
  const deactivateMutation = useDeactivateCatalog();
  const activateMutation = useActivateCatalog();
  const { registerActionHandler, canManageRefData } = useOnboardingState();

  // Register guided tour context actions
  useEffect(() => {
    return registerActionHandler((action) => {
      if (action === 'OPEN_CREATE_CATALOG' && canManageRefData) {
        setSelectedCatalog(null);
        setEditingCatalog(null);
        setFormOpen(true);
      } else if (action === 'OPEN_FIRST_CATALOG_ITEMS') {
        setFormOpen(false);
        const catalogs = data?.items || [];
        const preferred =
          catalogs.find((c) => c.code === 'STUDENT_LEAD_SOURCE') || catalogs[0];
        if (preferred) {
          setSelectedCatalog(preferred);
        }
      }
    });
  }, [registerActionHandler, canManageRefData, data?.items]);

  const handleSearchChange = (value: string) => {
    setFilter((prev) => ({ ...prev, searchTerm: value, page: 1 }));
  };

  const activeChips: { key: string; label: string; onRemove: () => void }[] = [];
  if (filter.ownerModule) {
    activeChips.push({
      key: 'ownerModule',
      label: `Phân hệ: ${filter.ownerModule}`,
      onRemove: () => setFilter((prev) => ({ ...prev, ownerModule: '', page: 1 })),
    });
  }
  if (filter.isActive !== '' && filter.isActive !== undefined) {
    activeChips.push({
      key: 'isActive',
      label: `Trạng thái: ${filter.isActive ? 'Hoạt động' : 'Ngừng dùng'}`,
      onRemove: () => setFilter((prev) => ({ ...prev, isActive: '', page: 1 })),
    });
  }
  if (filter.isSystem !== '' && filter.isSystem !== undefined) {
    activeChips.push({
      key: 'isSystem',
      label: `Chế độ: ${filter.isSystem ? 'SYSTEM_CONTROLLED' : 'ADMIN_MANAGED'}`,
      onRemove: () => setFilter((prev) => ({ ...prev, isSystem: '', page: 1 })),
    });
  }

  const handlePageChange = (newPage: number) => {
    setFilter((prev) => ({ ...prev, page: newPage }));
  };

  const handleOpenCreate = () => {
    setEditingCatalog(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (catalog: Catalog) => {
    setEditingCatalog(catalog);
    setFormOpen(true);
  };

  const handleConfirmAction = async () => {
    if (!actionCatalog) return;
    const { catalog, type } = actionCatalog;

    try {
      if (type === 'deactivate') {
        await deactivateMutation.mutateAsync({
          id: catalog.id,
          payload: { rowVersion: catalog.rowVersionBase64 },
        });
      } else {
        await activateMutation.mutateAsync({
          id: catalog.id,
          payload: { rowVersion: catalog.rowVersionBase64 },
        });
      }
      setActionCatalog(null);
    } catch (err: any) {
      if (err.status === 409 || err.code === 'CONCURRENCY_CONFLICT') {
        setActionCatalog(null);
        setConflictModalOpen(true);
      }
    }
  };

  const handleConflictReload = () => {
    setConflictModalOpen(false);
    refetch();
  };

  const columns: Column<Catalog>[] = [
    {
      key: 'code',
      header: (
        <span className="inline-flex items-center gap-1" data-onboarding-id="catalog-code-col">
          <span>Mã nhóm (Code)</span>
          <HelpTooltip
            title="Mã nhóm danh mục (Code)"
            text="Định danh ổn định của nhóm danh mục (ví dụ: STUDENT_LEAD_SOURCE). Không thay đổi sau khi tạo để bảo toàn liên kết với biểu mẫu."
          />
        </span>
      ),
      width: '190px',
      render: (cat) => (
        <div className="font-mono font-semibold text-blue-900 text-xs bg-blue-50 px-2 py-1 rounded inline-block border border-blue-200">
          {cat.code}
        </div>
      ),
    },
    {
      key: 'name',
      header: 'Tên nhóm & Mô tả',
      render: (cat) => (
        <div>
          <div className="font-medium text-slate-900">{cat.name}</div>
          {cat.description && (
            <div className="text-xs text-slate-500 line-clamp-1 mt-0.5">{cat.description}</div>
          )}
        </div>
      ),
    },
    {
      key: 'ownerModule',
      header: (
        <span
          className="inline-flex items-center gap-1"
          data-onboarding-id="catalog-owner-mode-col"
        >
          <span>Phân hệ</span>
          <HelpTooltip
            title="Phân hệ sở hữu ≠ Màn hình hiển thị"
            text="Phân hệ sở hữu danh mục không quyết định màn hình hiển thị. Để đưa danh mục lên màn hình thực tế, hãy mở nhóm danh mục và cấu hình tại tab 'Áp dụng vào biểu mẫu'."
          />
        </span>
      ),
      width: '130px',
      render: (cat) => (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200"
          title={`Phân hệ quản trị: ${cat.ownerModule}. Mở danh mục để cấu hình màn hình hiển thị.`}
        >
          <Layers className="w-3 h-3 text-slate-500" />
          {cat.ownerModule}
        </span>
      ),
    },
    {
      key: 'isSystem',
      header: (
        <span className="inline-flex items-center gap-1">
          <span>Chế độ quản trị</span>
          <HelpTooltip
            title="Chế độ quản trị danh mục"
            text="SYSTEM_CONTROLLED: Danh mục lõi hệ thống, bị khóa ngừng sử dụng để bảo vệ nghiệp vụ. ADMIN_MANAGED: Danh mục do quản trị viên tạo và chủ động bật/tắt."
          />
        </span>
      ),
      width: '175px',
      render: (cat) =>
        cat.isSystem ? (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200"
            title="Danh mục hệ thống cốt lõi (SYSTEM_CONTROLLED) — không thể ngừng sử dụng"
          >
            <Shield className="w-3 h-3 text-purple-500" />
            SYSTEM_CONTROLLED
          </span>
        ) : (
          <span
            className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200"
            title="Danh mục do quản trị viên quản lý (ADMIN_MANAGED)"
          >
            ADMIN_MANAGED
          </span>
        ),
    },
    {
      key: 'itemCount',
      header: (
        <span className="inline-flex items-center gap-1" data-onboarding-id="catalog-items-action">
          <span>Số giá trị</span>
          <HelpTooltip
            title="Các giá trị lựa chọn (Items)"
            text="Nhấn vào số lượng giá trị để mở danh sách các lựa chọn của Dropdown và truy cập tab 'Áp dụng vào biểu mẫu'."
          />
        </span>
      ),
      width: '120px',
      align: 'center',
      render: (cat) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedCatalog(cat);
          }}
          aria-label={`Xem ${cat.itemCount} giá trị và cấu hình biểu mẫu của nhóm ${cat.code}`}
          className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors border border-blue-200 cursor-pointer"
          title="Xem & quản lý các giá trị con (Items) và Áp dụng vào biểu mẫu"
        >
          <ListOrdered className="w-3 h-3" />
          {cat.itemCount}
        </button>
      ),
    },
    {
      key: 'isActive',
      header: 'Trạng thái',
      width: '120px',
      align: 'center',
      render: (cat) => (
        <StatusBadge status={cat.isActive ? 'Active' : 'Inactive'} label={cat.isActive ? 'Hoạt động' : 'Ngừng sử dụng'} size="sm" />
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      width: '140px',
      align: 'right',
      render: (cat) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSelectedCatalog(cat)}
            className="text-slate-600 hover:text-blue-600 hover:bg-blue-50 p-1.5 h-auto"
            title="Quản lý các giá trị con"
            aria-label={`Quản lý các giá trị con và áp dụng biểu mẫu cho ${cat.name}`}
          >
            <ListOrdered className="w-4 h-4" />
          </Button>

          <Can permission="system.reference_data.manage">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleOpenEdit(cat)}
              className="text-slate-600 hover:text-blue-600 hover:bg-blue-50 p-1.5 h-auto"
              title="Chỉnh sửa thông tin nhóm danh mục"
              aria-label={`Chỉnh sửa thông tin nhóm danh mục ${cat.name}`}
            >
              <Edit2 className="w-4 h-4" />
            </Button>

            {!cat.isSystem &&
              (cat.isActive ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setActionCatalog({ catalog: cat, type: 'deactivate' })}
                  className="text-slate-600 hover:text-rose-600 hover:bg-rose-50 p-1.5 h-auto"
                  title="Ngừng sử dụng nhóm danh mục"
                  aria-label={`Ngừng sử dụng nhóm danh mục ${cat.name}`}
                >
                  <Power className="w-4 h-4" />
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setActionCatalog({ catalog: cat, type: 'activate' })}
                  className="text-slate-600 hover:text-emerald-600 hover:bg-emerald-50 p-1.5 h-auto"
                  title="Kích hoạt lại nhóm danh mục"
                  aria-label={`Kích hoạt lại nhóm danh mục ${cat.name}`}
                >
                  <CheckCircle className="w-4 h-4" />
                </Button>
              ))}
          </Can>
        </div>
      ),
    },
  ];

  if (selectedCatalog) {
    // CatalogItemsView tự dựng PageContainer compact (tên nhóm danh mục làm tiêu đề).
    return (
      <>
        <OnboardingTour />
        <CatalogItemsView
          catalog={selectedCatalog}
          onBack={() => {
            setSelectedCatalog(null);
            refetch();
          }}
          headerActions={
            <HelpButton
              compact
              catalogs={data?.items || []}
              selectedCatalog={selectedCatalog}
            />
          }
        />
      </>
    );
  }

  return (
    <PageContainer
      compact
      title="Dữ liệu nguồn (Master Data)"
      subtitle="Quản lý các nhóm danh mục tham chiếu chuẩn hóa toàn hệ sinh thái ERP"
      actions={
        <div className="flex items-center gap-2" data-onboarding-id="refdata-page-header">
          <ProcessFlowHelpButton activeStage={1} />
          <HelpButton compact catalogs={data?.items || []} />

          <Can permission="system.reference_data.manage">
            <Button
              variant="primary"
              size="sm"
              onClick={handleOpenCreate}
              data-onboarding-id="catalog-add-action"
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Thêm nhóm danh mục
            </Button>
          </Can>
        </div>
      }
    >
      <OnboardingTour />

      <div className="space-y-2.5 mb-2.5">
        {/* Lời mời hướng dẫn lần đầu (có điều kiện + đóng được: Để sau / Không hỏi lại) */}
        <FirstTimeOnboardingBanner />

        {/* Hàng toolbar duy nhất: tìm kiếm + bộ lọc + chip đang lọc + làm mới */}
        <div
          data-onboarding-id="catalog-search-filters"
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 h-12 shadow-sm flex items-center justify-between gap-2 min-w-0"
        >
          <div className="flex items-center gap-2 min-w-0 overflow-x-auto scrollbar-none py-0.5">
          <SearchInput
            value={filter.searchTerm || ''}
            onChange={handleSearchChange}
            placeholder="Tìm theo mã code hoặc tên nhóm danh mục..."
            aria-label="Tìm theo mã code hoặc tên nhóm danh mục"
            className="w-52 sm:w-64 md:w-80 shrink-0"
          />

          <div className="shrink-0">
          <QuickFilterPopover
            query={{
              ownerModule: filter.ownerModule ?? '',
              isActive: filter.isActive === '' || filter.isActive === undefined ? '' : String(filter.isActive),
              isSystem: filter.isSystem === '' || filter.isSystem === undefined ? '' : String(filter.isSystem),
            }}
            storageKey="shd_filters_master_data_catalogs"
            matchCount={data?.totalItems}
            onChange={(patch) =>
              setFilter((prev) => {
                const next = { ...prev, page: 1 };
                const toBool = (v?: string) => (v ? v === 'true' : '');
                if ('ownerModule' in patch) next.ownerModule = patch.ownerModule ?? '';
                if ('isActive' in patch) next.isActive = toBool(patch.isActive);
                if ('isSystem' in patch) next.isSystem = toBool(patch.isSystem);
                return next;
              })
            }
            fields={[
              {
                id: 'ownerModule',
                label: 'Phân hệ sở hữu',
                icon: Layers,
                options: ['SYSTEM', 'STUDENT', 'ADMISSION', 'PARTY', 'CRM', 'ORG', 'FINANCE'].map((m) => ({ value: m, label: m })),
              },
              {
                id: 'isActive',
                label: 'Trạng thái',
                icon: CircleDot,
                options: [
                  { value: 'true', label: 'Đang hoạt động (ACTIVE)' },
                  { value: 'false', label: 'Ngừng dùng (INACTIVE)' },
                ],
              },
              {
                id: 'isSystem',
                label: 'Chế độ quản trị',
                icon: Shield,
                options: [
                  { value: 'false', label: 'ADMIN_MANAGED' },
                  { value: 'true', label: 'SYSTEM_CONTROLLED' },
                ],
              },
            ]}
          />
          </div>
          </div>

          {activeChips.length > 0 && (
            <InlineFilterChips
              onClearAll={() => setFilter((prev) => ({ ...prev, ownerModule: '', isActive: '', isSystem: '', page: 1 }))}
              className="min-w-[96px]"
            >
              {activeChips.map((chip) => (
                <FilterChip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
              ))}
            </InlineFilterChips>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="text-slate-600 border-slate-300 shrink-0 ml-auto"
            title="Làm mới"
            aria-label="Làm mới danh sách nhóm danh mục"
          >
            <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Error Banner nếu có lỗi API */}
      {isError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 mb-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
            <div>
              <p className="font-semibold text-sm">Không thể tải danh sách nhóm danh mục</p>
              <p className="text-xs text-rose-600 mt-0.5">{(error as any)?.message || 'Lỗi kết nối máy chủ.'}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()} className="border-rose-300 text-rose-700 hover:bg-rose-100">
            Thử lại
          </Button>
        </div>
      )}

      {/* DataGrid hiển thị bảng dữ liệu (Bao gồm Loading và Empty state) */}
      <DataGrid
        columns={columns}
        data={data?.items || []}
        isLoading={isLoading}
        page={data?.page || 1}
        pageSize={data?.pageSize || 10}
        totalItems={data?.totalItems || 0}
        totalPages={data?.totalPages || 0}
        onPageChange={handlePageChange}
        emptyTitle="Chưa có nhóm danh mục nào"
        emptyDescription="Hệ thống chưa có nhóm danh mục phù hợp với bộ lọc tìm kiếm của bạn."
        emptyAction={
          <Can permission="system.reference_data.manage">
            <Button
              variant="primary"
              size="sm"
              onClick={handleOpenCreate}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Tạo nhóm danh mục đầu tiên
            </Button>
          </Can>
        }
      />

      {/* Drawer Form Thêm / Sửa */}
      <CatalogDrawerForm
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        catalog={editingCatalog}
        onConflict={() => setConflictModalOpen(true)}
      />

      {/* Dialog Xác nhận Đổi Trạng thái (Ngừng dùng / Kích hoạt) */}
      <ConfirmDialog
        isOpen={Boolean(actionCatalog)}
        onClose={() => setActionCatalog(null)}
        onConfirm={handleConfirmAction}
        title={actionCatalog?.type === 'deactivate' ? 'Ngừng sử dụng nhóm danh mục' : 'Kích hoạt lại nhóm danh mục'}
        message={
          actionCatalog?.type === 'deactivate'
            ? `Bạn có chắc chắn muốn ngừng sử dụng nhóm danh mục '${actionCatalog?.catalog.name}' (${actionCatalog?.catalog.code})? Dữ liệu lịch sử đã dùng nhóm này vẫn được bảo toàn.`
            : `Bạn có chắc chắn muốn kích hoạt lại nhóm danh mục '${actionCatalog?.catalog.name}' (${actionCatalog?.catalog.code})?`
        }
        confirmLabel={actionCatalog?.type === 'deactivate' ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
        variant={actionCatalog?.type === 'deactivate' ? 'danger' : 'primary'}
        isLoading={deactivateMutation.isPending || activateMutation.isPending}
      />

      {/* Modal Xử lý Xung đột Đồng thời (409) */}
      <CatalogConflictModal
        isOpen={conflictModalOpen}
        onClose={() => setConflictModalOpen(false)}
        onReload={handleConflictReload}
      />
    </PageContainer>
  );
};
