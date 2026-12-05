import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import {
  SideDrawer,
  Button,
  Input,
  Select,
  Textarea,
} from '@/components/common';
import { Catalog } from '../types/referenceData';
import { useCreateCatalog, useUpdateCatalog } from '../hooks/useCatalogs';
import { useAuthStore } from '../../../stores/authStore';
import {
  HelpTooltip,
  OwnerModuleBindingNotice,
} from '../../reference-data-onboarding';

interface CatalogDrawerFormProps {
  isOpen: boolean;
  onClose: () => void;
  catalog?: Catalog | null;
  onConflict: () => void;
}

interface FormValues {
  code: string;
  name: string;
  description: string;
  ownerModule: string;
  isSystem: boolean;
}

export const MODULE_OPTIONS = [
  { value: 'SYSTEM', label: 'SYSTEM — Quản trị Hệ thống' },
  { value: 'STUDENT', label: 'STUDENT — Hồ sơ Học viên' },
  { value: 'ADMISSION', label: 'ADMISSION — Tuyển sinh & Visa' },
  { value: 'PARTY', label: 'PARTY — Chủ thể & Hồ sơ 360' },
  { value: 'CRM', label: 'CRM — Khách hàng & Thương mại' },
  { value: 'ORG', label: 'ORG — Pháp nhân & Tổ chức' },
  { value: 'FINANCE', label: 'FINANCE — Tài chính Kế toán' },
];

export const CatalogDrawerForm: React.FC<CatalogDrawerFormProps> = ({
  isOpen,
  onClose,
  catalog,
  onConflict,
}) => {
  const isEditing = Boolean(catalog);
  const isAdmin = useAuthStore((state) => state.user?.isAdmin);

  const createMutation = useCreateCatalog();
  const updateMutation = useUpdateCatalog();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: {
      code: '',
      name: '',
      description: '',
      ownerModule: 'SYSTEM',
      isSystem: false,
    },
  });

  useEffect(() => {
    if (isOpen) {
      if (catalog) {
        reset({
          code: catalog.code,
          name: catalog.name,
          description: catalog.description || '',
          ownerModule: catalog.ownerModule,
          isSystem: catalog.isSystem,
        });
      } else {
        reset({
          code: '',
          name: '',
          description: '',
          ownerModule: 'SYSTEM',
          isSystem: false,
        });
      }
    }
  }, [isOpen, catalog, reset]);

  const onSubmit = async (values: FormValues) => {
    if (isEditing && catalog) {
      try {
        await updateMutation.mutateAsync({
          id: catalog.id,
          payload: {
            name: values.name,
            description: values.description,
            rowVersion: catalog.rowVersionBase64,
          },
        });
        onClose();
      } catch (err: any) {
        if (err.status === 409 || err.code === 'CONCURRENCY_CONFLICT') {
          onClose();
          onConflict();
        }
      }
    } else {
      try {
        await createMutation.mutateAsync({
          code: values.code,
          name: values.name,
          description: values.description,
          ownerModule: values.ownerModule,
          isSystem: values.isSystem,
        });
        onClose();
      } catch {
        // Error already handled in hook toast
      }
    }
  };

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Chỉnh sửa nhóm danh mục' : 'Thêm mới nhóm danh mục'}
      subtitle={
        isEditing
          ? `Mã: ${catalog?.code} | Chế độ: ${catalog?.managementModeLabel}`
          : 'Tạo nhóm danh mục dùng chung mới cho toàn hệ thống'
      }
      footer={
        <div className="flex items-center justify-end gap-3 w-full">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Hủy bỏ
          </Button>
          <Button
            onClick={handleSubmit(onSubmit)}
            isLoading={isSubmitting}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            {isEditing ? 'Lưu thay đổi' : 'Tạo mới'}
          </Button>
        </div>
      }
    >
      <form
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-5"
        data-onboarding-id="catalog-drawer-form"
      >
        {/* Mã nhóm danh mục */}
        <Input
          label="Mã nhóm danh mục (Code) *"
          disabled={isEditing}
          placeholder="Vd: KOREA_VISA_STATUS, COUNTRY..."
          error={errors.code?.message}
          helperText={
            isEditing
              ? 'Mã danh mục là khóa bất biến (immutable) để đảm bảo toàn vẹn dữ liệu tham chiếu.'
              : undefined
          }
          className="font-mono uppercase"
          {...register('code', {
            required: !isEditing ? 'Mã nhóm danh mục không được để trống' : false,
            pattern: !isEditing
              ? {
                  value: /^[A-Za-z0-9_.-]+$/,
                  message: 'Mã chỉ được chứa chữ cái, số, dấu chấm, dấu gạch ngang và gạch dưới',
                }
              : undefined,
            minLength: { value: 2, message: 'Tối thiểu 2 ký tự' },
            maxLength: { value: 50, message: 'Tối đa 50 ký tự' },
          })}
        />

        {/* Tên nhóm danh mục */}
        <Input
          label="Tên nhóm danh mục *"
          placeholder="Vd: Trạng thái hồ sơ Visa Hàn Quốc"
          error={errors.name?.message}
          {...register('name', {
            required: 'Tên nhóm danh mục không được để trống',
            minLength: { value: 2, message: 'Tối thiểu 2 ký tự' },
            maxLength: { value: 150, message: 'Tối đa 150 ký tự' },
          })}
        />

        {/* Phân hệ sở hữu */}
        <div className="space-y-2">
          <Select
            label="Phân hệ sở hữu (Owner Module) *"
            disabled={isEditing}
            options={MODULE_OPTIONS}
            error={errors.ownerModule?.message}
            {...register('ownerModule', { required: 'Vui lòng chọn phân hệ sở hữu' })}
          />
          <OwnerModuleBindingNotice compact />
        </div>

        {/* Mô tả */}
        <Textarea
          label="Mô tả nghiệp vụ"
          rows={3}
          placeholder="Nhập mô tả mục đích sử dụng nhóm danh mục..."
          error={errors.description?.message}
          {...register('description', { maxLength: { value: 500, message: 'Tối đa 500 ký tự' } })}
        />

        {/* Chế độ quản trị (chỉ hiển thị khi tạo và user là Admin) */}
        {!isEditing && isAdmin && (
          <div className="pt-2 border-t border-slate-100">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300"
                {...register('isSystem')}
              />
              <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <span>Nhóm hệ thống cốt lõi (SYSTEM_CONTROLLED)</span>
                <HelpTooltip
                  title="Chế độ SYSTEM_CONTROLLED"
                  text="Chỉ bật cho danh mục nền tảng bắt buộc của hệ thống. Nếu không tích chọn, nhóm sẽ ở chế độ ADMIN_MANAGED để dễ dàng bật/tắt khi vận hành."
                />
              </span>
            </label>
            <p className="text-xs text-slate-500 ml-6 mt-0.5">
              Nếu chọn, nhóm này sẽ bị khóa đổi mã và cấm ngừng sử dụng để bảo vệ luồng nghiệp vụ lõi.
            </p>
          </div>
        )}
      </form>
    </SideDrawer>
  );
};
