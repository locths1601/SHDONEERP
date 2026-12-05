import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Sparkles,
  CheckCircle2,
  ArrowLeft,
  Layout,
  Table,
  X,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { useOnboardingState } from './useOnboardingState';
import { useFormPublishedSchema } from '../systemForms/hooks/useSystemForms';

export interface StudentVerificationBannerProps {
  currentView: 'list' | 'quick-entry';
  onSwitchView: (view: 'list' | 'quick-entry') => void;
  onOpenSampleDrawer?: () => void;
}

/**
 * Banner kiểm chứng cấu hình Dữ liệu nguồn & Trường động.
 *
 * QUY TẮC HIỂN THỊ (BẢO VỆ END-USER):
 * - TUYỆT ĐỐI KHÔNG hiển thị cho người dùng cuối (End-user / Nhân viên tuyển sinh) khi truy cập
 *   trực tiếp menu "Danh bạ học viên" (/students).
 * - CHỈ hiển thị khi người dùng là Quản trị viên/người có quyền Dữ liệu nguồn ĐANG TRONG TOUR HƯỚNG DẪN
 *   (activeTourId === 'REF_DATA_WORKFLOW' - Bước 10) hoặc chuyển tới qua đường dẫn kiểm chứng (?onboardingVerify=...).
 * - Cho phép đóng (X) bất kỳ lúc nào để không làm phiền không gian làm việc.
 */
export const StudentVerificationBanner: React.FC<StudentVerificationBannerProps> = ({
  currentView,
  onSwitchView,
  onOpenSampleDrawer,
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isDismissed, setIsDismissed] = useState(false);

  const {
    canViewRefData,
    canManageStudents,
    activeTourId,
    manualChecklist,
    toggleManualChecklist,
  } = useOnboardingState();

  const isVerifying = Boolean(
    activeTourId === 'REF_DATA_WORKFLOW' || searchParams.get('onboardingVerify')
  );

  const schemaQuery = useFormPublishedSchema('STUDENT_PROFILE');
  const publishedFields = (schemaQuery.data?.fields || []).filter(
    (f) => (f.catalogId || f.catalogCode) && f.catalogIsActive !== false
  );

  // Không hiển thị nếu không phải trong luồng kiểm chứng cấu hình, không có quyền ref data hoặc đã đóng
  if (!isVerifying || !canViewRefData || isDismissed) {
    return null;
  }

  const handleDismiss = () => {
    setIsDismissed(true);
    if (searchParams.has('onboardingVerify')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('onboardingVerify');
      setSearchParams(nextParams, { replace: true });
    }
  };

  return (
    <div
      data-onboarding-id="student-verify-anchor"
      className="mb-3 bg-gradient-to-r from-indigo-50/90 via-blue-50/70 to-emerald-50/60 dark:from-slate-900 dark:to-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 rounded-xl px-4 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs shadow-2xs relative"
    >
      <div className="flex items-start sm:items-center gap-2.5 pr-6 lg:pr-0">
        <span className="p-1.5 rounded-lg bg-indigo-600 text-white shrink-0">
          <Sparkles className="w-3.5 h-3.5" />
        </span>
        <div>
          <div className="font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
            <span>Kiểm chứng cấu hình Dữ liệu nguồn &amp; Trường động</span>
            {publishedFields.length > 0 && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200">
                Đang áp dụng: {publishedFields.map((f) => f.label).join(', ')}
              </span>
            )}
          </div>
          <p className="text-slate-600 dark:text-slate-300 mt-0.5">
            Mở <strong>Thêm/Sửa học viên (Drawer)</strong> hoặc chuyển sang <strong>Nhập nhanh Excel</strong> để xem trường Dropdown đã xuất bản. Hệ thống không tự lưu dữ liệu khi bạn chỉ xem thử.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {canManageStudents && onOpenSampleDrawer && (
          <Button
            variant="outline"
            size="sm"
            onClick={onOpenSampleDrawer}
            data-onboarding-id="verify-open-drawer-btn"
            className="text-xs border-blue-300 text-blue-700 hover:bg-blue-100/70 flex items-center gap-1.5 h-auto py-1.5"
          >
            <Layout className="w-3.5 h-3.5" />
            <span>Mở thử Drawer</span>
          </Button>
        )}

        {canManageStudents && (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              onSwitchView(currentView === 'quick-entry' ? 'list' : 'quick-entry')
            }
            data-onboarding-id="verify-switch-grid-btn"
            className="text-xs border-emerald-300 text-emerald-800 hover:bg-emerald-100/70 flex items-center gap-1.5 h-auto py-1.5"
          >
            <Table className="w-3.5 h-3.5" />
            <span>
              {currentView === 'quick-entry'
                ? 'Về Danh sách hồ sơ'
                : 'Kiểm tra Lưới nhập nhanh'}
            </span>
          </Button>
        )}

        <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer text-[11px] font-medium text-slate-700 dark:text-slate-200">
          <input
            type="checkbox"
            checked={manualChecklist.verifiedDrawer}
            onChange={() => toggleManualChecklist('verifiedDrawer')}
            className="rounded border-slate-300 text-blue-600"
          />
          <span>Đã xem Drawer</span>
        </label>

        <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer text-[11px] font-medium text-slate-700 dark:text-slate-200">
          <input
            type="checkbox"
            checked={manualChecklist.verifiedGrid}
            onChange={() => toggleManualChecklist('verifiedGrid')}
            className="rounded border-slate-300 text-emerald-600"
          />
          <span>Đã xem Grid</span>
        </label>

        <button
          type="button"
          onClick={() => navigate('/admin/reference-data')}
          data-onboarding-id="verify-back-to-refdata-btn"
          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 dark:text-sky-400 px-2 py-1 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Về Dữ liệu nguồn</span>
          {manualChecklist.verifiedDrawer && manualChecklist.verifiedGrid && (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          )}
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          title="Đóng thông báo kiểm chứng"
          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-colors cursor-pointer ml-1"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
