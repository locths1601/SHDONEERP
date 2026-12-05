import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  HelpCircle,
  Play,
  RotateCcw,
  CheckCircle2,
  Circle,
  ExternalLink,
  Compass,
  ListChecks,
  BookOpen,
  Shield,
  Layers,
  Sparkles,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { SideDrawer } from '../../components/common/Modal';
import { useOnboardingState } from './useOnboardingState';
import {
  useFormPublishedSchema,
  useFormDraft,
} from '../systemForms/hooks/useSystemForms';
import { Catalog } from '../system-reference-data/types/referenceData';

export interface HelpButtonProps {
  catalogs?: Catalog[];
  selectedCatalog?: Catalog | null;
  compact?: boolean;
}

export const HelpButton: React.FC<HelpButtonProps> = ({
  catalogs = [],
  selectedCatalog = null,
  compact = false,
}) => {
  const navigate = useNavigate();
  const {
    helpCenterOpen,
    setHelpCenterOpen,
    startTour,
    hasCompletedOverview,
    hasCompletedWorkflow,
    manualChecklist,
    toggleManualChecklist,
    dismissedInvite,
    resetDismissedInvite,
    canManageRefData,
    canViewStudents,
  } = useOnboardingState();

  // Derive real system status for checklist items 1-4 (never faked by tour Next clicks!)
  const schemaQuery = useFormPublishedSchema('STUDENT_PROFILE');
  const draftQuery = useFormDraft('STUDENT_PROFILE');

  const totalCatalogs = catalogs.length + (selectedCatalog && !catalogs.length ? 1 : 0);
  const hasCatalogExists = totalCatalogs > 0;

  const hasCatalogWithItems =
    Boolean(selectedCatalog && selectedCatalog.itemCount > 0) ||
    catalogs.some((c) => c.itemCount > 0);

  const publishedFields = schemaQuery.data?.fields || [];
  const draftFields = draftQuery.data?.fields || [];

  const publishedCatalogFields = publishedFields.filter(
    (f) =>
      Boolean(f.catalogId || f.catalogCode) &&
      (!selectedCatalog ||
        f.catalogId === selectedCatalog.id ||
        f.catalogCode === selectedCatalog.code)
  );

  const draftCatalogFields = draftFields.filter(
    (f) =>
      Boolean(f.catalogId) &&
      (!selectedCatalog || f.catalogId === selectedCatalog.id)
  );

  const hasFormBindingRegistered =
    publishedCatalogFields.length > 0 || draftCatalogFields.length > 0;
  const hasPublishedConfig = publishedCatalogFields.length > 0;

  const publishedVersionNo = schemaQuery.data?.version?.versionNo;

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setHelpCenterOpen(true)}
        data-onboarding-id="help-trigger-btn"
        aria-label="Mở hướng dẫn sử dụng và danh sách kiểm tra cấu hình"
        className="flex items-center gap-1.5 border-blue-200 bg-blue-50/60 text-blue-700 hover:bg-blue-100 hover:border-blue-300 dark:bg-slate-800 dark:text-sky-300 dark:border-slate-700"
      >
        <HelpCircle className="w-4 h-4 text-blue-600 dark:text-sky-400" />
        <span>{compact ? 'Hướng dẫn' : 'Hướng dẫn sử dụng'}</span>
      </Button>

      <SideDrawer
        isOpen={helpCenterOpen}
        onClose={() => setHelpCenterOpen(false)}
        title="Hướng dẫn cấu hình Dữ liệu nguồn & Biểu mẫu"
        subtitle="Tự thực hiện từ tạo Nhóm danh mục đến hiển thị trên Hồ sơ học viên & Lưới nhập nhanh"
        footer={
          <div className="flex items-center justify-between w-full">
            <div className="text-xs text-slate-500">
              {dismissedInvite ? (
                <button
                  type="button"
                  onClick={resetDismissedInvite}
                  className="text-blue-600 hover:underline cursor-pointer"
                >
                  Bật lại lời mời hướng dẫn đầu trang
                </button>
              ) : (
                <span>Bạn luôn có thể mở lại hướng dẫn này bất kỳ lúc nào.</span>
              )}
            </div>
            <Button
              variant="outline"
              onClick={() => setHelpCenterOpen(false)}
            >
              Đóng
            </Button>
          </div>
        }
      >
        <div
          className="space-y-6"
          data-onboarding-id="help-center-drawer-content"
        >
          {/* 1. GUIDED TOURS */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              <Compass className="w-4 h-4 text-blue-600" />
              <span>1. Hướng dẫn tương tác từng bước (Guided Tour)</span>
            </div>

            <div className="grid grid-cols-1 gap-3">
              {/* Tour A */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                      Tour A • 6 bước
                    </span>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Khám phá nhanh màn hình Dữ liệu nguồn
                    </h4>
                    {hasCompletedOverview && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        Đã xem
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Chỉ rõ vị trí thanh tìm kiếm, bộ lọc phân hệ, mã nhóm danh mục, chế độ quản trị và cách mở danh sách giá trị.
                  </p>
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => startTour('REF_DATA_OVERVIEW', 0)}
                  data-onboarding-id="start-tour-a-btn"
                  className="bg-blue-600 hover:bg-blue-700 text-white shrink-0 flex items-center gap-1.5"
                >
                  {hasCompletedOverview ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Xem lại Tour A</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Bắt đầu Tour A</span>
                    </>
                  )}
                </Button>
              </div>

              {/* Tour B */}
              <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
                        Tour B • 10 bước
                      </span>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        Quy trình đầy đủ: Danh mục → Biểu mẫu → Xuất bản → Kiểm chứng
                      </h4>
                      {hasCompletedWorkflow && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Đã xem
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Hướng dẫn thực hành qua từng màn hình: tạo nhóm, thêm giá trị, cấu hình nơi hiển thị (Drawer / Quick Entry Grid), xem trước, xuất bản và kiểm tra kết quả.
                    </p>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => startTour('REF_DATA_WORKFLOW', 0)}
                    data-onboarding-id="start-tour-b-btn"
                    className="border-indigo-300 text-indigo-700 hover:bg-indigo-100 shrink-0 flex items-center gap-1.5"
                  >
                    {hasCompletedWorkflow ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Xem lại từ đầu</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Bắt đầu Tour B</span>
                      </>
                    )}
                  </Button>
                </div>

                {/* Jump to specific stage in Tour B */}
                <div className="pt-2 border-t border-indigo-200/60 dark:border-indigo-900/40 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500 font-medium mr-1">Nhảy nhanh tới bước:</span>
                  <button
                    type="button"
                    onClick={() => startTour('REF_DATA_WORKFLOW', 0)}
                    className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-600 cursor-pointer"
                  >
                    1. Tạo nhóm (B1–B2)
                  </button>
                  <button
                    type="button"
                    onClick={() => startTour('REF_DATA_WORKFLOW', 2)}
                    className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-600 cursor-pointer"
                  >
                    2. Thêm giá trị (B3)
                  </button>
                  <button
                    type="button"
                    onClick={() => startTour('REF_DATA_WORKFLOW', 3)}
                    className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-600 cursor-pointer"
                  >
                    3. Áp dụng biểu mẫu (B4–B7)
                  </button>
                  <button
                    type="button"
                    onClick={() => startTour('REF_DATA_WORKFLOW', 7)}
                    className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-600 cursor-pointer"
                  >
                    4. Xem trước &amp; Xuất bản (B8–B9)
                  </button>
                  <button
                    type="button"
                    onClick={() => startTour('REF_DATA_WORKFLOW', 9)}
                    className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-600 cursor-pointer"
                  >
                    5. Kiểm chứng kết quả (B10)
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 2. ONBOARDING CHECKLIST */}
          <div
            className="space-y-3"
            data-onboarding-id="onboarding-checklist-section"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                <ListChecks className="w-4 h-4 text-emerald-600" />
                <span>2. Danh sách kiểm tra cấu hình thực tế (Checklist)</span>
              </div>
              {selectedCatalog && (
                <span className="text-[11px] font-mono bg-blue-50 text-blue-800 px-2 py-0.5 rounded border border-blue-200">
                  Đang xét: {selectedCatalog.code}
                </span>
              )}
            </div>

            <p className="text-xs text-slate-500">
              Trạng thái mục 1–4 được đối chiếu trực tiếp từ dữ liệu hệ thống (không tự đánh dấu hoàn thành khi chỉ bấm xem hướng dẫn). Mục 5–6 do bạn tích xác nhận sau khi kiểm tra giao diện thực tế.
            </p>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
              {/* Item 1 */}
              <div className="p-3.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {hasCatalogExists ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      1. Kiểm tra nhóm danh mục đã tồn tại
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {hasCatalogExists
                        ? `Hệ thống đã ghi nhận ${selectedCatalog ? `nhóm [${selectedCatalog.code}]` : `${totalCatalogs} nhóm danh mục`}.`
                        : 'Chưa có nhóm danh mục nào. Hãy tạo nhóm danh mục mới.'}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                    hasCatalogExists
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {hasCatalogExists ? 'Hệ thống đã xác nhận' : 'Chưa hoàn thành'}
                </span>
              </div>

              {/* Item 2 */}
              <div className="p-3.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {hasCatalogWithItems ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      2. Có các giá trị danh mục (Items) cần sử dụng
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {hasCatalogWithItems
                        ? selectedCatalog
                          ? `Nhóm [${selectedCatalog.code}] đang có ${selectedCatalog.itemCount} giá trị.`
                          : 'Đã có nhóm danh mục chứa các giá trị lựa chọn.'
                        : 'Nhóm danh mục chưa có giá trị con nào để hiển thị trong Dropdown.'}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                    hasCatalogWithItems
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {hasCatalogWithItems ? 'Hệ thống đã xác nhận' : 'Cần thêm giá trị'}
                </span>
              </div>

              {/* Item 3 */}
              <div className="p-3.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {hasFormBindingRegistered ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      3. Đã đăng ký cấu hình Áp dụng vào biểu mẫu
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {hasFormBindingRegistered
                        ? `Đã gắn ${publishedCatalogFields.length || draftCatalogFields.length} trường danh mục vào biểu mẫu Hồ sơ học viên.`
                        : 'Danh mục này chưa được gắn vào biểu mẫu nào. Hãy mở tab "Áp dụng vào biểu mẫu".'}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                    hasFormBindingRegistered
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {hasFormBindingRegistered ? 'Hệ thống đã xác nhận' : 'Chưa cấu hình'}
                </span>
              </div>

              {/* Item 4 */}
              <div className="p-3.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {hasPublishedConfig ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      4. Đã Xem trước và Xuất bản (Publish) bản cấu hình
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {hasPublishedConfig
                        ? `Đang áp dụng tại phiên bản xuất bản #${publishedVersionNo || 1} (${publishedCatalogFields.map((f) => f.label).join(', ')}).`
                        : 'Chưa có trường nào thuộc danh mục này được Xuất bản.'}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                    hasPublishedConfig
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {hasPublishedConfig ? `Đã xuất bản v${publishedVersionNo || 1}` : 'Chưa xuất bản'}
                </span>
              </div>

              {/* Item 5 - Manual verification */}
              <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/40 dark:bg-slate-800/30">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={manualChecklist.verifiedDrawer}
                    onChange={() => toggleManualChecklist('verifiedDrawer')}
                    data-onboarding-id="checklist-verify-drawer-checkbox"
                    className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      5. Đã kiểm tra trường hiển thị trong Ngăn kéo hồ sơ (Drawer)
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Mở Danh bạ học viên, bấm "+ Thêm học viên" hoặc "Sửa" để kiểm tra trường Dropdown mới.
                    </div>
                  </div>
                </label>
                <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0">
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                    {manualChecklist.verifiedDrawer ? 'Người dùng đã kiểm tra' : 'Cần người dùng kiểm tra'}
                  </span>
                  {canViewStudents && (
                    <button
                      type="button"
                      onClick={() => {
                        setHelpCenterOpen(false);
                        navigate('/students?onboardingVerify=drawer');
                      }}
                      data-onboarding-id="checklist-goto-drawer-btn"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                    >
                      <span>Mở Drawer</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Item 6 - Manual verification */}
              <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/40 dark:bg-slate-800/30">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={manualChecklist.verifiedGrid}
                    onChange={() => toggleManualChecklist('verifiedGrid')}
                    data-onboarding-id="checklist-verify-grid-checkbox"
                    className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      6. Đã kiểm tra cột trong Lưới nhập nhanh Excel (Quick Entry Grid)
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Chuyển sang chế độ "Nhập nhanh Excel" trên trang Học viên để kiểm tra cột mới và hộp chọn trong ô.
                    </div>
                  </div>
                </label>
                <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0">
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                    {manualChecklist.verifiedGrid ? 'Người dùng đã kiểm tra' : 'Cần người dùng kiểm tra'}
                  </span>
                  {canViewStudents && (
                    <button
                      type="button"
                      onClick={() => {
                        setHelpCenterOpen(false);
                        navigate('/students?view=quick-entry&onboardingVerify=grid');
                      }}
                      data-onboarding-id="checklist-goto-grid-btn"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                    >
                      <span>Mở Lưới Excel</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 3. QUICK REFERENCE / TERMINOLOGY */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              <BookOpen className="w-4 h-4 text-amber-600" />
              <span>3. Những điều cần lưu ý khi quản trị</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1">
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-blue-600" />
                  <span>Phân hệ sở hữu ≠ Màn hình hiển thị</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  Chọn phân hệ <code>STUDENT</code> khi tạo nhóm danh mục chỉ để phân loại quản lý. Để trường xuất hiện trên hồ sơ, bạn bắt buộc phải vào tab <strong>Áp dụng vào biểu mẫu</strong>.
                </p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1">
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-purple-600" />
                  <span>SYSTEM_CONTROLLED vs ADMIN_MANAGED</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  Nhóm <code>SYSTEM_CONTROLLED</code> là danh mục lõi của hệ thống nên không thể tự ý vô hiệu hóa. Các nhóm do quản trị viên tạo mới nên để <code>ADMIN_MANAGED</code>.
                </p>
              </div>
            </div>

            {!canManageRefData && (
              <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300">
                <strong>Quyền hiện tại:</strong> Tài khoản của bạn đang có quyền Xem (<code>system.reference_data.view</code>). Các nút Tạo mới, Chỉnh sửa và Xuất bản sẽ được ẩn để đảm bảo an toàn phân quyền.
              </div>
            )}
          </div>
        </div>
      </SideDrawer>
    </>
  );
};
