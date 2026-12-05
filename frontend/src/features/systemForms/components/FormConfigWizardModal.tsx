import React, { useState, useEffect } from 'react';
import {
  X,
  Layout,
  CheckCircle2,
  Eye,
  Send,
  HelpCircle,
  Table,
  Sliders,
  Info,
} from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { Input } from '../../../components/common/Input';
import { CustomSelect } from '../../../components/common/CustomSelect';
import { ConfirmDialog } from '../../../components/common/Modal';
import {
  useConfigurableScreens,
  useFormDraft,
  useUpdateDraft,
  usePublishDraft,
  useCreateDraft,
} from '../hooks/useSystemForms';
import { FormFieldDraftInput, FormFieldPlacementDraftInput } from '../types/systemForms';
import { toast } from 'sonner';
import {
  HelpTooltip,
  DataClassificationCallout,
  useOnboardingState,
} from '../../reference-data-onboarding';

interface FormConfigWizardModalProps {
  catalogId: string;
  catalogCode: string;
  catalogName: string;
  isOpen: boolean;
  onClose: () => void;
  onPublished?: () => void;
}

export const FormConfigWizardModal: React.FC<FormConfigWizardModalProps> = ({
  catalogId,
  catalogCode,
  catalogName,
  isOpen,
  onClose,
  onPublished,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);

  // Form State
  const [selectedFormCode, setSelectedFormCode] = useState<string>('STUDENT_PROFILE');
  const [selectedSectionKey, setSelectedSectionKey] = useState<string>('GENERAL');
  const [selectedTabKey, setSelectedTabKey] = useState<string>('GENERAL');

  const [fieldCode, setFieldCode] = useState<string>(`custom_${catalogCode.toLowerCase()}`);
  const [label, setLabel] = useState<string>(catalogName);
  const [controlType, setControlType] = useState<'SELECT' | 'MULTISELECT'>('SELECT');
  const [required, setRequired] = useState<boolean>(false);
  const [displayOrder, setDisplayOrder] = useState<number>(50);
  const [dataClassification, setDataClassification] = useState<
    'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED'
  >('INTERNAL');

  // Placements
  const [enableDrawer, setEnableDrawer] = useState<boolean>(true);
  const [enableGrid, setEnableGrid] = useState<boolean>(true);
  const [gridColumnOrder, setGridColumnOrder] = useState<number>(85);
  const [gridDefaultVisible, setGridDefaultVisible] = useState<boolean>(true);
  const [gridEditable, setGridEditable] = useState<boolean>(true);
  const [gridWidth, setGridWidth] = useState<number>(160);

  const screensQuery = useConfigurableScreens();
  const draftQuery = useFormDraft(selectedFormCode);
  const createDraftMutation = useCreateDraft(selectedFormCode);
  const updateDraftMutation = useUpdateDraft(selectedFormCode);
  const publishMutation = usePublishDraft(selectedFormCode);
  const { registerActionHandler, canManageRefData } = useOnboardingState();

  useEffect(() => {
    if (!isOpen) return;
    return registerActionHandler((action) => {
      if (action === 'WIZARD_GO_STEP_2') setStep(2);
      else if (action === 'WIZARD_GO_STEP_3') setStep(3);
      else if (action === 'WIZARD_GO_STEP_4') setStep(4);
    });
  }, [isOpen, registerActionHandler]);

  if (!isOpen) return null;

  const currentScreen = (screensQuery.data || []).find((s) => s.formCode === selectedFormCode);

  const SECTIONS = [
    { sectionKey: 'GENERAL', tabKey: 'GENERAL', name: 'Thông tin cá nhân & Liên hệ' },
    { sectionKey: 'GENERAL_EXTRA', tabKey: 'GENERAL', name: 'Nguyện vọng & Kế hoạch du học' },
    { sectionKey: 'STAFF_IN_CHARGE', tabKey: 'GENERAL', name: 'Nhân sự phụ trách' },
    { sectionKey: 'EDUCATION', tabKey: 'EDUCATION', name: 'Học vấn & Bằng cấp' },
    { sectionKey: 'ADDRESS_CONTACT', tabKey: 'ADDRESS_CONTACT', name: 'Địa chỉ thường trú & tạm trú' },
    { sectionKey: 'FAMILY_FINANCE', tabKey: 'FAMILY_FINANCE', name: 'Gia đình & Tài chính' },
  ];

  const handleNext = () => {
    if (step === 2) {
      if (!fieldCode.trim()) {
        toast.error('Vui lòng nhập mã trường.');
        return;
      }
      if (!label.trim()) {
        toast.error('Vui lòng nhập tên nhãn hiển thị.');
        return;
      }
    }
    if (step === 3 && !enableDrawer && !enableGrid) {
      toast.error('Vui lòng chọn ít nhất một nơi hiển thị (Drawer hoặc Lưới nhập nhanh).');
      return;
    }
    setStep((s) => Math.min(4, s + 1) as any);
  };

  const handleBack = () => {
    setStep((s) => Math.max(1, s - 1) as any);
  };

  const executePublish = async () => {
    try {
      // 1. Đảm bảo draft tồn tại
      let currentDraft = draftQuery.data;
      if (!currentDraft) {
        currentDraft = await createDraftMutation.mutateAsync();
      }

      // 2. Merge field mới vào draft fields
      const existingFields: FormFieldDraftInput[] = (currentDraft?.fields || [])
        .filter((f) => f.fieldCode !== fieldCode.trim().toLowerCase())
        .map((f) => ({
          fieldCode: f.fieldCode,
          sectionKey: f.sectionKey,
          label: f.label,
          controlType: f.controlType,
          bindingMode: f.bindingMode,
          bindingKey: f.bindingKey,
          catalogId: f.catalogId,
          required: f.required,
          readOnly: f.readOnly,
          visible: f.visible,
          displayOrder: f.displayOrder,
          dataClassification: f.dataClassification,
          validationJson: f.validationJson,
          defaultValue: f.defaultValue,
        }));

      existingFields.push({
        fieldCode: fieldCode.trim().toLowerCase(),
        sectionKey: selectedSectionKey,
        label: label.trim(),
        controlType,
        bindingMode: 'DYNAMIC_VALUE',
        bindingKey: null,
        catalogId,
        required,
        readOnly: false,
        visible: true,
        displayOrder,
        dataClassification,
        validationJson: null,
        defaultValue: null,
      });

      // 3. Merge placements
      const existingPlacements: FormFieldPlacementDraftInput[] = (currentDraft?.placements || [])
        .filter((p) => p.fieldCode !== fieldCode.trim().toLowerCase())
        .map((p) => ({
          fieldCode: p.fieldCode,
          surface: p.surface,
          gridKey: p.gridKey,
          tabKey: p.tabKey,
          sectionKey: p.sectionKey,
          columnOrder: p.columnOrder,
          defaultVisible: p.defaultVisible,
          gridEditable: p.gridEditable,
          width: p.width,
        }));

      if (enableDrawer) {
        existingPlacements.push({
          fieldCode: fieldCode.trim().toLowerCase(),
          surface: 'DRAWER',
          gridKey: null,
          tabKey: selectedTabKey,
          sectionKey: selectedSectionKey,
          columnOrder: displayOrder,
          defaultVisible: true,
          gridEditable: true,
          width: 150,
        });
      }

      if (enableGrid) {
        existingPlacements.push({
          fieldCode: fieldCode.trim().toLowerCase(),
          surface: 'QUICK_ENTRY_GRID',
          gridKey: 'STUDENT_QUICK_ENTRY',
          tabKey: null,
          sectionKey: null,
          columnOrder: gridColumnOrder,
          defaultVisible: gridDefaultVisible,
          gridEditable,
          width: gridWidth,
        });
      }

      // 4. Update draft
      await updateDraftMutation.mutateAsync({
        fields: existingFields,
        placements: existingPlacements,
        repeatableGroups: currentDraft?.repeatableGroups || [],
      });

      // 5. Publish draft
      await publishMutation.mutateAsync();

      setConfirmPublishOpen(false);
      toast.success(`Đã xuất bản trường "${label}" vào biểu mẫu thành công!`);
      onPublished?.();
      onClose();
    } catch (err: any) {
      setConfirmPublishOpen(false);
      toast.error(err?.message || 'Có lỗi xảy ra khi xuất bản.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-800/40">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Áp dụng danh mục vào Biểu mẫu ERP
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Gắn danh mục <strong className="text-slate-800 dark:text-slate-200">{catalogName}</strong> ({catalogCode}) thành trường nhập liệu động
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng cửa sổ cấu hình"
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="px-6 py-3 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800/60 flex items-center justify-between text-xs font-semibold">
          <div className={`flex items-center gap-2 ${step >= 1 ? 'text-blue-600 dark:text-sky-400' : 'text-slate-400'}`}>
            <span className="w-6 h-6 rounded-full flex items-center justify-center border font-bold">1</span>
            <span>Màn hình &amp; Vị trí</span>
          </div>
          <div className="h-px w-8 bg-slate-200 dark:bg-slate-700" />
          <div className={`flex items-center gap-2 ${step >= 2 ? 'text-blue-600 dark:text-sky-400' : 'text-slate-400'}`}>
            <span className="w-6 h-6 rounded-full flex items-center justify-center border font-bold">2</span>
            <span>Cấu hình trường</span>
          </div>
          <div className="h-px w-8 bg-slate-200 dark:bg-slate-700" />
          <div className={`flex items-center gap-2 ${step >= 3 ? 'text-blue-600 dark:text-sky-400' : 'text-slate-400'}`}>
            <span className="w-6 h-6 rounded-full flex items-center justify-center border font-bold">3</span>
            <span>Nơi hiển thị</span>
          </div>
          <div className="h-px w-8 bg-slate-200 dark:bg-slate-700" />
          <div className={`flex items-center gap-2 ${step >= 4 ? 'text-blue-600 dark:text-sky-400' : 'text-slate-400'}`}>
            <span className="w-6 h-6 rounded-full flex items-center justify-center border font-bold">4</span>
            <span>Xem trước &amp; Xuất bản</span>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* BƯỚC 1: Chọn Màn hình & Vị trí */}
          {step === 1 && (
            <div className="space-y-5" data-onboarding-id="wizard-step-1-panel">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
                  <span>1. Chọn màn hình áp dụng</span>
                  <HelpTooltip
                    title="Màn hình áp dụng"
                    text="Chỉ các màn hình đã đăng ký hỗ trợ biểu mẫu động trong hệ thống mới được liệt kê tại đây."
                  />
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(screensQuery.data || [
                    {
                      formCode: 'STUDENT_PROFILE',
                      formName: 'Hồ sơ học viên (STUDENT-DIR-01)',
                      featureCode: 'STUDENT_PROFILE',
                      featureName: 'Hồ sơ học viên (STUDENT-DIR-01)',
                      moduleName: 'Học viên (STUDENT)',
                      routePath: '/students',
                    },
                  ]).map((screen: any) => (
                    <div
                      key={screen.formCode || screen.featureCode}
                      onClick={() => setSelectedFormCode(screen.formCode || 'STUDENT_PROFILE')}
                      className={`p-4 rounded-xl border cursor-pointer transition-all ${
                        selectedFormCode === screen.formCode
                          ? 'border-blue-600 bg-blue-50/50 dark:border-sky-500 dark:bg-sky-950/30 ring-1 ring-blue-600'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 bg-white dark:bg-slate-850'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                            {screen.formName || screen.featureName}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            Phân hệ: {screen.moduleName} • Đường dẫn: <code className="text-slate-700 dark:text-slate-300">{screen.routePath}</code>
                          </p>
                        </div>
                        {selectedFormCode === screen.formCode && (
                          <CheckCircle2 className="w-5 h-5 text-blue-600 dark:text-sky-400 shrink-0" />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
                  <span>2. Chọn Nhóm trường (Section) trong Drawer</span>
                  <HelpTooltip
                    title="Vùng hiển thị (Section) trong Ngăn kéo hồ sơ"
                    text="Chọn Tab và nhóm thông tin mà trường này sẽ đứng cùng (ví dụ: Thông tin cá nhân, Học vấn, Gia đình & Tài chính)."
                  />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SECTIONS.map((sec) => (
                    <div
                      key={sec.sectionKey}
                      onClick={() => {
                        setSelectedSectionKey(sec.sectionKey);
                        setSelectedTabKey(sec.tabKey);
                      }}
                      className={`p-3 rounded-lg border text-xs cursor-pointer transition-all ${
                        selectedSectionKey === sec.sectionKey
                          ? 'border-blue-600 bg-blue-50/60 font-semibold text-blue-900 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-500'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span>{sec.name}</span>
                        <span className="text-[10px] text-slate-400 uppercase">Tab {sec.tabKey}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* BƯỚC 2: Cấu hình Trường */}
          {step === 2 && (
            <div className="space-y-4" data-onboarding-id="wizard-step-2-panel">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    <span>Mã trường (Field Code) *</span>
                    <HelpTooltip
                      title="Mã trường kỹ thuật"
                      text="Định danh lưu trữ của trường (chữ thường, số và gạch dưới). Giữ nguyên mã này để dữ liệu đã nhập không bị tách rời."
                    />
                  </label>
                  <Input
                    value={fieldCode}
                    onChange={(e) => setFieldCode(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                    placeholder="ví dụ: student_lead_source"
                    className="font-mono text-xs"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">Chỉ gồm chữ thường, số và dấu gạch dưới.</p>
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    <span>Tên nhãn hiển thị (Label) *</span>
                    <HelpTooltip
                      title="Tên nhãn hiển thị"
                      text="Tên tiếng Việt thân thiện hiển thị cho nhân viên trên Drawer và tiêu đề cột trên Lưới nhập nhanh Excel."
                    />
                  </label>
                  <Input
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="ví dụ: Nguồn biết đến SHD"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-3">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    <span>Loại điều khiển</span>
                    <HelpTooltip
                      title="Loại điều khiển (Control Type)"
                      text="SELECT: Chọn 1 giá trị từ danh mục. MULTISELECT: Cho phép chọn nhiều giá trị cùng lúc."
                    />
                  </label>
                  <CustomSelect
                    size="sm"
                    ariaLabel="Loại điều khiển"
                    value={controlType}
                    onChange={(v) => setControlType(v as any)}
                    options={[
                      { value: 'SELECT', label: 'Hộp chọn đơn (Select 1 giá trị)' },
                      { value: 'MULTISELECT', label: 'Hộp chọn nhiều (Multi-Select)' },
                    ]}
                  />
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    <span>Phân loại bảo mật</span>
                    <HelpTooltip
                      title="Phân loại dữ liệu (Data Classification)"
                      text="INTERNAL: Dữ liệu nghiệp vụ nội bộ. CONFIDENTIAL / RESTRICTED: Dữ liệu nhạy cảm cần hạn chế quyền truy cập và ghi nhận kiểm toán."
                    />
                  </label>
                  <CustomSelect
                    size="sm"
                    ariaLabel="Phân loại bảo mật"
                    value={dataClassification}
                    onChange={(v) => setDataClassification(v as any)}
                    options={[
                      { value: 'INTERNAL', label: 'INTERNAL (Nội bộ thông thường)' },
                      { value: 'CONFIDENTIAL', label: 'CONFIDENTIAL (Bảo mật)' },
                      { value: 'RESTRICTED', label: 'RESTRICTED (Hạn chế nghiêm ngặt)' },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Thứ tự hiển thị
                  </label>
                  <Input
                    type="number"
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(parseInt(e.target.value) || 0)}
                  />
                </div>
              </div>

              <DataClassificationCallout classification={dataClassification} />

              <div className="flex items-center gap-6 pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={required}
                    onChange={(e) => setRequired(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Bắt buộc nhập dữ liệu (Required)</span>
                  <HelpTooltip
                    title="Trường bắt buộc"
                    text="Nếu bật, hệ thống sẽ yêu cầu nhân viên phải chọn giá trị trước khi lưu hồ sơ học viên."
                  />
                </label>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <HelpCircle className="w-4 h-4 text-blue-500 shrink-0" />
                <span>
                  Danh mục nguồn: <strong className="text-slate-800 dark:text-slate-200">[{catalogCode}] {catalogName}</strong> (Các giá trị con đang ACTIVE sẽ tự động được tải vào hộp chọn).
                </span>
              </div>
            </div>
          )}

          {/* BƯỚC 3: Chọn Nơi hiển thị */}
          {step === 3 && (
            <div className="space-y-5" data-onboarding-id="wizard-step-3-panel">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  <span>Chọn bề mặt hiển thị (Drawer / Quick Entry Grid / Cả hai)</span>
                  <HelpTooltip
                    title="Khác biệt giữa Drawer và Quick Entry Grid"
                    text="Drawer: Ngăn kéo nhập chi tiết từng học viên. Quick Entry Grid: Bảng nhập hàng loạt kiểu Excel. Bạn có thể bật một trong hai hoặc bật cả hai."
                  />
                </label>
              </div>

              {/* Drawer Placement */}
              <div
                className={`p-4 rounded-xl border transition-all ${
                  enableDrawer
                    ? 'border-blue-600 bg-blue-50/40 dark:border-sky-500 dark:bg-sky-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-850 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <label className="flex items-center gap-2.5 cursor-pointer font-bold text-sm text-slate-900 dark:text-white">
                    <input
                      type="checkbox"
                      checked={enableDrawer}
                      onChange={(e) => setEnableDrawer(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                    />
                    <Layout className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                    <span>Hiển thị trên Ngăn kéo chi tiết (DRAWER)</span>
                  </label>
                </div>
                {enableDrawer && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 pl-6">
                    Sẽ xuất hiện tại tab <strong className="text-slate-800 dark:text-slate-200">{selectedTabKey}</strong> • Nhóm{' '}
                    <strong className="text-slate-800 dark:text-slate-200">{selectedSectionKey}</strong>.
                  </p>
                )}
              </div>

              {/* Quick Entry Grid Placement */}
              <div
                className={`p-4 rounded-xl border transition-all space-y-3 ${
                  enableGrid
                    ? 'border-blue-600 bg-blue-50/40 dark:border-sky-500 dark:bg-sky-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-850 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2.5 cursor-pointer font-bold text-sm text-slate-900 dark:text-white">
                    <input
                      type="checkbox"
                      checked={enableGrid}
                      onChange={(e) => setEnableGrid(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                    />
                    <Table className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Tự động sinh cột trên Lưới nhập nhanh Excel (QUICK_ENTRY_GRID)</span>
                  </label>
                </div>

                {enableGrid && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pl-6 pt-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Thứ tự cột trên Grid
                      </label>
                      <Input
                        type="number"
                        value={gridColumnOrder}
                        onChange={(e) => setGridColumnOrder(parseInt(e.target.value) || 0)}
                        className="text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Độ rộng cột (px)
                      </label>
                      <Input
                        type="number"
                        value={gridWidth}
                        onChange={(e) => setGridWidth(parseInt(e.target.value) || 160)}
                        className="text-xs"
                      />
                    </div>
                    <div className="flex flex-col justify-end pb-1.5 space-y-1">
                      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={gridDefaultVisible}
                          onChange={(e) => setGridDefaultVisible(e.target.checked)}
                          className="rounded text-blue-600"
                        />
                        <span>Hiện cột mặc định</span>
                      </label>
                      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={gridEditable}
                          onChange={(e) => setGridEditable(e.target.checked)}
                          className="rounded text-blue-600"
                        />
                        <span>Cho phép sửa ô</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* BƯỚC 4: Xem trước & Xuất bản */}
          {step === 4 && (
            <div className="space-y-5" data-onboarding-id="wizard-step-4-preview">
              <div className="p-4 bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-sm">Sẵn sàng xuất bản phiên bản mới</h4>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                    Trường <strong className="text-emerald-900 dark:text-emerald-100">{label}</strong> sẽ được lưu vào Bản nháp (Draft) và Xuất bản (Publish) vào{' '}
                    <strong>{currentScreen?.formName || 'Hồ sơ học viên'}</strong> khi bạn xác nhận.
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-blue-50/60 dark:bg-slate-800 border border-blue-200/70 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2">
                <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Phân biệt Xem trước (Preview) và Xuất bản (Publish):</strong> Bản xem trước bên dưới chỉ mô phỏng giao diện để bạn kiểm tra, hoàn toàn không ảnh hưởng tới dữ liệu đang vận hành. Chỉ khi bạn bấm <strong>"Xuất bản ngay"</strong> và xác nhận, trường mới chính thức hiển thị tại màn hình Học viên.
                </div>
              </div>

              {/* Live Preview Box */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 bg-slate-50 dark:bg-slate-900 space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
                  <Eye className="w-4 h-4 text-blue-600" />
                  <span>Bản xem trước trực quan (Live Visual Preview)</span>
                </div>

                {enableDrawer && (
                  <div className="bg-white dark:bg-slate-850 p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block mb-2">
                      Xem trước trong Drawer [{selectedTabKey} &gt; {selectedSectionKey}]
                    </span>
                    <div className="max-w-sm">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {label} {required && <span className="text-rose-500">*</span>}
                      </label>
                      <CustomSelect
                        size="sm"
                        disabled
                        ariaLabel={label}
                        value=""
                        options={[]}
                        placeholder={`-- Chọn ${label.toLowerCase()} (${catalogName}) --`}
                      />
                    </div>
                  </div>
                )}

                {enableGrid && (
                  <div className="bg-white dark:bg-slate-850 p-4 rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                    <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block mb-2">
                      Xem trước cột trên Lưới nhập nhanh Excel
                    </span>
                    <table className="text-xs border border-slate-200 dark:border-slate-700 w-full">
                      <thead>
                        <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                          <th className="p-2 border border-slate-200">Họ đệm</th>
                          <th className="p-2 border border-slate-200">Tên</th>
                          <th className="p-2 border border-slate-200 bg-blue-100/70 text-blue-900 border-blue-300">
                            {label} {required && '*'} (Cột động)
                          </th>
                          <th className="p-2 border border-slate-200">Số điện thoại</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="p-2 border border-slate-200 text-slate-400">Nguyễn Văn</td>
                          <td className="p-2 border border-slate-200 text-slate-400">An</td>
                          <td className="p-2 border border-blue-200 bg-blue-50/50 font-medium text-blue-900">
                            [Chọn từ {catalogCode}]
                          </td>
                          <td className="p-2 border border-slate-200 text-slate-400">0912345678</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex items-center justify-between">
          <Button variant="outline" size="sm" onClick={step === 1 ? onClose : handleBack}>
            {step === 1 ? 'Hủy bỏ' : 'Quay lại'}
          </Button>

          <div className="flex items-center gap-2">
            {step < 4 ? (
              <Button size="sm" onClick={handleNext} data-onboarding-id="wizard-next-step-btn">
                Tiếp tục
              </Button>
            ) : canManageRefData ? (
              <Button
                size="sm"
                onClick={() => setConfirmPublishOpen(true)}
                disabled={publishMutation.isPending || updateDraftMutation.isPending}
                data-onboarding-id="wizard-publish-btn"
                className="bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5"
              >
                <Send className="w-4 h-4" />
                <span>{publishMutation.isPending ? 'Đang xuất bản...' : 'Xuất bản ngay'}</span>
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Explicit Confirmation before Publishing */}
      <ConfirmDialog
        isOpen={confirmPublishOpen}
        onClose={() => setConfirmPublishOpen(false)}
        onConfirm={executePublish}
        isLoading={publishMutation.isPending || updateDraftMutation.isPending}
        title="Xác nhận Xuất bản cấu hình biểu mẫu"
        message={`Bạn có chắc chắn muốn xuất bản trường "${label}" (${fieldCode}) từ danh mục [${catalogCode}] lên màn hình Hồ sơ học viên? Sau khi xuất bản, trường này sẽ hiển thị ngay trên giao diện nhập liệu.`}
        confirmLabel="Xác nhận Xuất bản"
        variant="primary"
      />
    </div>
  );
};
