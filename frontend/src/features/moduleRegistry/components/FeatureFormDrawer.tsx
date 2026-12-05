import React, { useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { SideDrawer } from '../../../components/common/Modal';
import { Button } from '../../../components/common/Button';
import { CustomSelect } from '@/components/common/CustomSelect';
import { 
  Feature, 
  FeatureType, 
  FeatureStatus, 
  DataClassification, 
  CreateFeatureRequest, 
  UpdateFeatureRequest 
} from '../types/moduleRegistry';
import { 
  useCreateFeature, 
  useUpdateFeature, 
  useModuleHierarchy, 
  useFeatures 
} from '../hooks/useModuleRegistry';

interface FeatureFormDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  feature?: Feature | null;
  defaultModuleId?: string;
  defaultParentFeatureId?: string;
}

interface FormValues {
  moduleId: string;
  code: string;
  name: string;
  description: string;
  featureType: FeatureType;
  parentFeatureId: string;
  routePath: string;
  apiEndpoint: string;
  componentKey: string;
  icon: string;
  orderIndex: number;
  supportedActions: string;
  status: FeatureStatus;
  ownerTeam: string;
  dataClassification: DataClassification;
  isEnabledGlobal: boolean;
}

const COMMON_FEATURE_ICONS = [
  'ShieldCheck', 'Users', 'Building2', 'Layers', 'Cpu', 'Database',
  'FileText', 'GitBranch', 'History', 'Share2', 'Key', 'Lock', 'CheckSquare'
];

export const FeatureFormDrawer: React.FC<FeatureFormDrawerProps> = ({
  isOpen,
  onClose,
  feature,
  defaultModuleId,
  defaultParentFeatureId,
}) => {
  const isEditing = !!feature;
  const createMutation = useCreateFeature();
  const updateMutation = useUpdateFeature();
  const { data: hierarchy } = useModuleHierarchy();

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: {
      moduleId: defaultModuleId || '',
      code: '',
      name: '',
      description: '',
      featureType: 'Screen',
      parentFeatureId: '',
      routePath: '',
      apiEndpoint: '',
      componentKey: '',
      icon: 'Cpu',
      orderIndex: 0,
      supportedActions: '["view", "create", "edit", "delete"]',
      status: 'Active',
      ownerTeam: 'Platform Team',
      dataClassification: 'Internal',
      isEnabledGlobal: true,
    },
  });

  const selectedModuleId = watch('moduleId');
  const { data: siblingFeaturesData } = useFeatures({
    moduleId: selectedModuleId || undefined,
    pageSize: 100,
  });

  useEffect(() => {
    if (isOpen) {
      if (feature) {
        reset({
          moduleId: feature.moduleId,
          code: feature.code,
          name: feature.name,
          description: feature.description || '',
          featureType: feature.featureType,
          parentFeatureId: feature.parentFeatureId || '',
          routePath: feature.routePath || '',
          apiEndpoint: feature.apiEndpoint || '',
          componentKey: feature.componentKey || '',
          icon: feature.icon || 'Cpu',
          orderIndex: feature.orderIndex || 0,
          supportedActions: feature.supportedActions || '["view"]',
          status: feature.status,
          ownerTeam: feature.ownerTeam || 'Platform Team',
          dataClassification: feature.dataClassification || 'Internal',
          isEnabledGlobal: feature.isEnabledGlobal,
        });
      } else {
        reset({
          moduleId: defaultModuleId || (hierarchy && hierarchy.length > 0 ? hierarchy[0].id : ''),
          code: '',
          name: '',
          description: '',
          featureType: 'Screen',
          parentFeatureId: defaultParentFeatureId || '',
          routePath: '',
          apiEndpoint: '',
          componentKey: '',
          icon: 'Cpu',
          orderIndex: 0,
          supportedActions: '["view", "create", "edit", "delete"]',
          status: 'Active',
          ownerTeam: 'Platform Team',
          dataClassification: 'Internal',
          isEnabledGlobal: true,
        });
      }
    }
  }, [isOpen, feature, defaultModuleId, hierarchy, reset]);

  const onSubmit = async (values: FormValues) => {
    const parentId = values.parentFeatureId ? values.parentFeatureId : null;

    if (isEditing && feature) {
      const updateReq: UpdateFeatureRequest = {
        name: values.name,
        description: values.description || undefined,
        featureType: values.featureType,
        parentFeatureId: parentId,
        routePath: values.routePath || undefined,
        apiEndpoint: values.apiEndpoint || undefined,
        componentKey: values.componentKey || undefined,
        icon: values.icon || undefined,
        orderIndex: Number(values.orderIndex),
        supportedActions: values.supportedActions || undefined,
        status: values.status,
        ownerTeam: values.ownerTeam,
        dataClassification: values.dataClassification,
        isEnabledGlobal: values.isEnabledGlobal,
      };
      await updateMutation.mutateAsync({ id: feature.id, request: updateReq });
    } else {
      const createReq: CreateFeatureRequest = {
        moduleId: values.moduleId,
        code: values.code,
        name: values.name,
        description: values.description || undefined,
        featureType: values.featureType,
        parentFeatureId: parentId,
        routePath: values.routePath || undefined,
        apiEndpoint: values.apiEndpoint || undefined,
        componentKey: values.componentKey || undefined,
        icon: values.icon || undefined,
        orderIndex: Number(values.orderIndex),
        supportedActions: values.supportedActions || undefined,
        status: values.status,
        ownerTeam: values.ownerTeam,
        dataClassification: values.dataClassification,
        isEnabledGlobal: values.isEnabledGlobal,
      };
      await createMutation.mutateAsync(createReq);
    }
    onClose();
  };

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Cập nhật Tính năng (Feature)' : 'Đăng ký Tính năng mới'}
      subtitle={isEditing ? `Mã tính năng: ${feature?.code}` : 'Đăng ký metadata chức năng, endpoint và phân loại dữ liệu'}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button variant="primary" onClick={handleSubmit(onSubmit)} isLoading={isSubmitting}>
            {isEditing ? 'Lưu thay đổi' : 'Đăng ký Tính năng'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {/* Module Selection */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
            Phân hệ Trực thuộc (Module) <span className="text-rose-500">*</span>
          </label>
          <Controller
            name="moduleId"
            control={control}
            rules={{ required: 'Phân hệ là bắt buộc' }}
            render={({ field }) => (
              <CustomSelect
                value={field.value}
                onChange={(v) => field.onChange(v)}
                disabled={isEditing}
                placeholder="-- Chọn phân hệ trực thuộc --"
                options={(hierarchy ?? []).map((m) => ({ value: m.id, label: `${m.name} (${m.code})` }))}
              />
            )}
          />
          {errors.moduleId && <p className="text-xs text-rose-500 mt-1">{errors.moduleId.message}</p>}
        </div>

        {/* Feature Code */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
            Mã Tính năng (FeatureCode) <span className="text-rose-500">*</span>
          </label>
          <input
            {...register('code', {
              required: 'Mã tính năng là bắt buộc',
              pattern: {
                value: /^[a-z0-9_.]+$/,
                message: 'Chỉ chấp nhận chữ thường, số, dấu chấm và gạch dưới',
              },
            })}
            disabled={isEditing}
            placeholder="Ví dụ: identity.user_groups, org.legal_entities"
            className="w-full px-3 py-2 text-sm font-mono border rounded-lg border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-500"
          />
          {errors.code && <p className="text-xs text-rose-500 mt-1">{errors.code.message}</p>}
          {!isEditing && (
            <p className="text-[11px] text-slate-500 mt-1">Mã định danh duy nhất và ổn định xuyên suốt vòng đời hệ thống.</p>
          )}
        </div>

        {/* Feature Name */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
            Tên Tính năng <span className="text-rose-500">*</span>
          </label>
          <input
            {...register('name', { required: 'Tên tính năng là bắt buộc' })}
            placeholder="Ví dụ: Quản trị Nhóm quyền & Scope (GBAC)"
            className="w-full px-3 py-2 text-sm border rounded-lg border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {errors.name && <p className="text-xs text-rose-500 mt-1">{errors.name.message}</p>}
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
            Mô tả nghiệp vụ
          </label>
          <textarea
            {...register('description')}
            rows={2}
            placeholder="Mô tả mục đích và phạm vi sử dụng của chức năng này..."
            className="w-full px-3 py-2 text-sm border rounded-lg border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          {/* Feature Type */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Loại Tính năng (FeatureType)
            </label>
            <Controller
              name="featureType"
              control={control}
              render={({ field }) => (
                <CustomSelect
                  value={field.value}
                  onChange={(v) => field.onChange(v as FeatureType)}
                  options={[
                    { value: 'Screen', label: 'Screen (Màn hình giao diện)' },
                    { value: 'Api', label: 'Api (Endpoint dịch vụ)' },
                    { value: 'BusinessProcess', label: 'BusinessProcess (Quy trình nghiệp vụ)' },
                    { value: 'Report', label: 'Report (Báo cáo & Phân tích)' },
                    { value: 'Component', label: 'Component (Thành phần UI/Widget)' },
                    { value: 'Service', label: 'Service (Dịch vụ nền)' },
                  ]}
                />
              )}
            />
          </div>

          {/* Status */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Trạng thái
            </label>
            <Controller
              name="status"
              control={control}
              render={({ field }) => (
                <CustomSelect
                  value={field.value}
                  onChange={(v) => field.onChange(v as FeatureStatus)}
                  options={[
                    { value: 'Active', label: 'Active (Hoạt động)' },
                    { value: 'Beta', label: 'Beta (Thử nghiệm)' },
                    { value: 'Disabled', label: 'Disabled (Tắt)' },
                    { value: 'Deprecated', label: 'Deprecated (Khai tử)' },
                  ]}
                />
              )}
            />
          </div>
        </div>

        {/* Parent Feature */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
            Tính năng cha (Phân cấp con nếu áp dụng)
          </label>
          <Controller
            name="parentFeatureId"
            control={control}
            render={({ field }) => (
              <CustomSelect
                value={field.value}
                onChange={(v) => field.onChange(v)}
                placeholder="-- Tính năng cấp 1 (Không có cha) --"
                options={[
                  { value: '', label: '-- Tính năng cấp 1 (Không có cha) --' },
                  ...(siblingFeaturesData?.items ?? [])
                    .filter((f) => f.id !== feature?.id)
                    .map((f) => ({ value: f.id, label: `${f.name} (${f.code})` })),
                ]}
              />
            )}
          />
        </div>

        {/* Technical References */}
        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-3">
          <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
            Thông tin Kỹ thuật (Route & API Reference)
          </span>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Route Path (Frontend)
              </label>
              <input
                {...register('routePath')}
                placeholder="/admin/user-groups"
                className="w-full px-3 py-1.5 text-xs font-mono border rounded-lg border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                API Endpoint (Backend)
              </label>
              <input
                {...register('apiEndpoint')}
                placeholder="/api/v1/identity/user-groups"
                className="w-full px-3 py-1.5 text-xs font-mono border rounded-lg border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Component Key
              </label>
              <input
                {...register('componentKey')}
                placeholder="UserGroupList"
                className="w-full px-3 py-1.5 text-xs font-mono border rounded-lg border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                Biểu tượng (Icon)
              </label>
              <Controller
                name="icon"
                control={control}
                render={({ field }) => (
                  <CustomSelect
                    size="sm"
                    value={field.value}
                    onChange={(v) => field.onChange(v)}
                    options={COMMON_FEATURE_ICONS.map((i) => ({ value: i, label: i }))}
                  />
                )}
              />
            </div>
          </div>
        </div>

        {/* Ownership & Classification */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Đội ngũ Phụ trách (Owner Team)
            </label>
            <input
              {...register('ownerTeam')}
              placeholder="Ví dụ: Security Team, Platform Team"
              className="w-full px-3 py-2 text-sm border rounded-lg border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Phân loại Dữ liệu (Classification)
            </label>
            <Controller
              name="dataClassification"
              control={control}
              render={({ field }) => (
                <CustomSelect
                  value={field.value}
                  onChange={(v) => field.onChange(v as DataClassification)}
                  options={[
                    { value: 'Public', label: 'Public (Công khai)' },
                    { value: 'Internal', label: 'Internal (Nội bộ tiêu chuẩn)' },
                    { value: 'Confidential', label: 'Confidential (Bảo mật cao)' },
                    { value: 'Restricted', label: 'Restricted (Nghiêm ngặt)' },
                  ]}
                />
              )}
            />
          </div>
        </div>

        {/* Supported Actions */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
            Danh sách Hành động Hỗ trợ (JSON Array)
          </label>
          <input
            {...register('supportedActions')}
            placeholder='["view", "create", "edit", "delete"]'
            className="w-full px-3 py-2 text-sm font-mono border rounded-lg border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Định nghĩa các actions được module hỗ trợ (ví dụ: view, create, edit, delete, export, assign, approve).
          </p>
        </div>

        {/* Global Enabled Flag */}
        <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
          <input
            type="checkbox"
            id="isEnabledGlobal"
            {...register('isEnabledGlobal')}
            className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
          />
          <label htmlFor="isEnabledGlobal" className="text-xs font-medium text-slate-700 cursor-pointer">
            Kích hoạt tính năng trên toàn hệ thống (Global Enablement Flag)
          </label>
        </div>
      </form>
    </SideDrawer>
  );
};
