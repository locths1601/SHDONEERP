import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Layout,
  Plus,
  Table,
  Sparkles,
  Sliders,
  ExternalLink,
  HelpCircle,
} from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { Can } from '../../../components/common/AuthGuards';
import {
  useFormPublishedSchema,
  useFormDraft,
} from '../hooks/useSystemForms';
import { FormConfigWizardModal } from './FormConfigWizardModal';
import { RepeatableGroupConfigModal } from './RepeatableGroupConfigModal';
import {
  HelpTooltip,
  OwnerModuleBindingNotice,
  useOnboardingState,
} from '../../reference-data-onboarding';

interface CatalogFormApplicationTabProps {
  catalogId: string;
  catalogCode: string;
  catalogName: string;
}

export const CatalogFormApplicationTab: React.FC<CatalogFormApplicationTabProps> = ({
  catalogId,
  catalogCode,
  catalogName,
}) => {
  const navigate = useNavigate();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [repeatableModalOpen, setRepeatableModalOpen] = useState(false);
  const { registerActionHandler, canManageRefData, canViewStudents, startTour } =
    useOnboardingState();

  // Mặc định kiểm tra trên STUDENT_PROFILE
  const formCode = 'STUDENT_PROFILE';
  const schemaQuery = useFormPublishedSchema(formCode);
  const draftQuery = useFormDraft(formCode);

  useEffect(() => {
    return registerActionHandler((action) => {
      if (action === 'OPEN_FORM_WIZARD_STEP_1' && canManageRefData) {
        setWizardOpen(true);
      }
    });
  }, [registerActionHandler, canManageRefData]);

  const publishedFields = schemaQuery.data?.fields || [];
  const publishedPlacements = schemaQuery.data?.drawerPlacements || [];
  const publishedGroups = schemaQuery.data?.repeatableGroups || [];

  // Tìm các trường đang dùng Catalog này
  const matchedFields = publishedFields.filter(
    (f) => f.catalogId === catalogId || f.catalogCode === catalogCode
  );

  return (
    <div className="space-y-5 pt-2" data-onboarding-id="form-application-tab-container">
      {/* Banner giới thiệu No-Code Dynamic Forms */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50/50 dark:from-slate-900 dark:to-indigo-950/30 border border-blue-200/80 dark:border-blue-900/50 rounded-xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-blue-600 text-white shadow-xs">
              <Sparkles className="w-4 h-4" />
            </span>
            <h3 className="text-sm font-bold text-blue-950 dark:text-blue-100">
              Cấu hình hiển thị vào Biểu mẫu ERP
            </h3>
            <HelpTooltip
              title="Tại sao cần bước Áp dụng vào biểu mẫu?"
              text="Phân hệ sở hữu danh mục không quyết định màn hình hiển thị. Bạn cần tạo cấu hình tại đây để chọn đúng Màn hình, Tab, Vùng (Section) và Lưới nhập nhanh."
            />
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
            Đưa danh mục <strong className="text-blue-900 dark:text-blue-200">[{catalogCode}] {catalogName}</strong> thành hộp chọn (Dropdown) trên Ngăn kéo hồ sơ học viên (Drawer) và cột trên Lưới nhập nhanh Excel mà không cần can thiệp mã nguồn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => startTour('REF_DATA_WORKFLOW', 3)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 transition-colors cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-blue-600" />
            <span>Hướng dẫn cấu hình</span>
          </button>

          <Can permission="system.reference_data.manage">
            <Button
              size="sm"
              onClick={() => setWizardOpen(true)}
              data-onboarding-id="form-app-apply-btn"
              className="bg-blue-600 hover:bg-blue-700 text-white text-xs flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Áp dụng vào biểu mẫu</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setRepeatableModalOpen(true)}
              data-onboarding-id="form-app-repeatable-btn"
              className="text-xs flex items-center gap-1.5 border-slate-300 text-slate-700 hover:bg-slate-100"
            >
              <Table className="w-4 h-4 text-emerald-600" />
              <span>Thêm nhóm lặp (Sub-Grid)</span>
            </Button>
          </Can>
        </div>
      </div>

      <OwnerModuleBindingNotice compact />

      {/* Danh sách nơi Catalog đang được áp dụng */}
      <div className="bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-slate-500" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Trạng thái áp dụng trên biểu mẫu hiện hành
            </h4>
            <HelpTooltip
              title="Trạng thái xuất bản"
              text="Chỉ các trường đã được Xuất bản (Published) mới xuất hiện trên màn hình làm việc của nhân viên."
            />
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">
              Phiên bản xuất bản: <strong className="text-slate-800 dark:text-slate-200">#{schemaQuery.data?.version?.versionNo || 1}</strong>
            </span>
            {canViewStudents && matchedFields.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/students?onboardingVerify=drawer')}
                  data-onboarding-id="form-app-verify-drawer-link"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200 cursor-pointer"
                >
                  <span>Kiểm tra Drawer</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/students?view=quick-entry&onboardingVerify=grid')}
                  data-onboarding-id="form-app-verify-grid-link"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 cursor-pointer"
                >
                  <span>Kiểm tra Lưới Excel</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </div>

        {matchedFields.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <Layout className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Danh mục này chưa được gắn vào màn hình nào.{' '}
              {canManageRefData ? (
                <>
                  Bấm nút <strong>"Áp dụng vào biểu mẫu"</strong> bên trên để bắt đầu cấu hình.
                </>
              ) : (
                <span>Liên hệ quản trị viên để cấu hình hiển thị danh mục này lên biểu mẫu.</span>
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {matchedFields.map((field) => {
              const drawerPlacement = publishedPlacements.find((p) => p.fieldCode === field.fieldCode);
              return (
                <div
                  key={field.fieldCode}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-900 dark:text-blue-300 bg-blue-50 dark:bg-blue-950 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                        {field.fieldCode}
                      </span>
                      <span className="font-bold text-sm text-slate-900 dark:text-white">
                        {field.label}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        {field.controlType}
                      </span>
                      {field.required && (
                        <span className="text-[11px] px-2 py-0.5 rounded font-semibold bg-rose-100 text-rose-700">
                          BẮT BUỘC
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Màn hình: <strong>Hồ sơ học viên (STUDENT_PROFILE)</strong> • Nhóm: <strong>{field.sectionKey}</strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs">
                      <Layout className="w-3.5 h-3.5 text-blue-600" />
                      <span>Drawer Tab {drawerPlacement?.tabKey || 'GENERAL'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs">
                      <Table className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Cột Quick Entry Grid</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Danh sách các nhóm lặp đã publish */}
        {publishedGroups.length > 0 && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Nhóm lặp nhiều dòng (Repeatable Sub-Grids) đã xuất bản
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {publishedGroups.map((g) => (
                <div
                  key={g.groupCode}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      {g.groupCode}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded font-medium bg-slate-100 text-slate-700">
                      {g.bindingMode}
                    </span>
                  </div>
                  <h6 className="text-xs font-bold text-slate-900 dark:text-white">{g.label}</h6>
                  <p className="text-[11px] text-slate-500">
                    Gồm {g.columns?.length || 0} cột • Hiển thị tại tab {g.drawerTabKey} • Quick Entry: {g.quickEntrySummaryLabel || g.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <FormConfigWizardModal
        catalogId={catalogId}
        catalogCode={catalogCode}
        catalogName={catalogName}
        isOpen={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onPublished={() => {
          schemaQuery.refetch();
          draftQuery.refetch();
        }}
      />

      <RepeatableGroupConfigModal
        formCode={formCode}
        isOpen={repeatableModalOpen}
        onClose={() => setRepeatableModalOpen(false)}
        onPublished={() => {
          schemaQuery.refetch();
          draftQuery.refetch();
        }}
      />
    </div>
  );
};
