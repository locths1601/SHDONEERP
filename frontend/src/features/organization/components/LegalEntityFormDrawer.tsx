import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { Building2 } from 'lucide-react';
import { SideDrawer, Button, Input, Textarea, CustomSelect } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { LegalEntityDto, CreateLegalEntityRequest, UpdateLegalEntityRequest } from '../types';
import { useCreateLegalEntity, useUpdateLegalEntity } from '../hooks/useLegalEntities';

interface FormData {
  code: string;
  name: string;
  tradingName: string;
  taxCode: string;
  phoneNumber: string;
  email: string;
  website: string;
  address: string;
  status: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  entityToEdit?: LegalEntityDto | null;
}

const STATUS_OPTIONS = [
  { value: 'Active', label: 'Đang hoạt động (Active)' },
  { value: 'Inactive', label: 'Tạm ngưng (Inactive)' },
  { value: 'UnderLiquidation', label: 'Đang làm thủ tục giải thể (UnderLiquidation)' },
];

export const LegalEntityFormDrawer: React.FC<Props> = ({ isOpen, onClose, entityToEdit }) => {
  const isEdit = !!entityToEdit;
  const createMutation = useCreateLegalEntity();
  const updateMutation = useUpdateLegalEntity();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isDirty },
  } = useForm<FormData>({
    defaultValues: {
      code: '',
      name: '',
      tradingName: '',
      taxCode: '',
      phoneNumber: '',
      email: '',
      website: '',
      address: '',
      status: 'Active',
    },
  });

  const currentStatus = watch('status');

  useEffect(() => {
    createMutation.reset();
    updateMutation.reset();
    if (entityToEdit) {
      reset({
        code: entityToEdit.code,
        name: entityToEdit.name,
        tradingName: entityToEdit.tradingName || '',
        taxCode: entityToEdit.taxCode || '',
        phoneNumber: entityToEdit.phoneNumber || '',
        email: entityToEdit.email || '',
        website: entityToEdit.website || '',
        address: entityToEdit.address || '',
        status: entityToEdit.status,
      });
    } else {
      reset({
        code: '',
        name: '',
        tradingName: '',
        taxCode: '',
        phoneNumber: '',
        email: '',
        website: '',
        address: '',
        status: 'Active',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityToEdit, isOpen, reset]);

  const onSubmit = async (data: FormData) => {
    const statusMap: Record<string, number> = {
      Active: 1,
      Inactive: 2,
      UnderLiquidation: 3,
    };

    if (isEdit && entityToEdit) {
      const updatePayload: UpdateLegalEntityRequest = {
        name: data.name,
        tradingName: data.tradingName || undefined,
        taxCode: data.taxCode || undefined,
        address: data.address || undefined,
        phoneNumber: data.phoneNumber || undefined,
        email: data.email || undefined,
        website: data.website || undefined,
        status: statusMap[data.status] || 1,
        rowVersionBase64: entityToEdit.rowVersionBase64 || '',
      };

      await updateMutation.mutateAsync({ id: entityToEdit.id, data: updatePayload });
      onClose();
    } else {
      const createPayload: CreateLegalEntityRequest = {
        code: data.code.toUpperCase().trim(),
        name: data.name.trim(),
        tradingName: data.tradingName || undefined,
        taxCode: data.taxCode || undefined,
        address: data.address || undefined,
        phoneNumber: data.phoneNumber || undefined,
        email: data.email || undefined,
        website: data.website || undefined,
        status: statusMap[data.status] || 1,
      };

      await createMutation.mutateAsync(createPayload);
      onClose();
    }
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const activeError = createMutation.error ?? updateMutation.error;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      title={isEdit ? 'Chỉnh sửa Pháp nhân' : 'Đăng ký Pháp nhân mới'}
      subtitle={isEdit ? `Mã pháp nhân: ${entityToEdit?.code}` : 'Khai báo đơn vị pháp lý mới trong hệ sinh thái SHD'}
      icon={<Building2 className="w-4 h-4 text-blue-600 dark:text-sky-400" />}
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
            Hủy
          </Button>
          <Button type="button" onClick={handleSubmit(onSubmit)} isLoading={isSaving}>
            {isEdit ? 'Lưu thay đổi' : 'Tạo mới'}
          </Button>
        </div>
      }
    >
      <form className="space-y-3" onSubmit={handleSubmit(onSubmit)}>
        <MutationErrorBanner error={activeError} />

        <section className={FORM_SECTION}>
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
            <Input
              label="Mã Pháp nhân"
              required
              disabled={isEdit}
              placeholder="Ví dụ: SHD_CORP"
              error={errors.code?.message}
              {...register('code', {
                required: 'Mã pháp nhân không được để trống',
                pattern: {
                  value: /^[A-Z0-9_]+$/i,
                  message: 'Chỉ chấp nhận chữ cái, số và dấu gạch dưới',
                },
              })}
            />

            <CustomSelect
              label="Trạng thái hoạt động"
              value={currentStatus}
              onChange={(val) => val && setValue('status', val, { shouldDirty: true })}
              options={STATUS_OPTIONS}
            />
          </div>

          <Input
            label="Tên đầy đủ của Pháp nhân"
            required
            placeholder="Ví dụ: Công ty Cổ phần Tập đoàn SHD"
            error={errors.name?.message}
            {...register('name', { required: 'Tên pháp nhân không được để trống' })}
          />

          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
            <Input
              label="Tên thương mại / Viết tắt"
              placeholder="Ví dụ: SHD Group"
              {...register('tradingName')}
            />

            <Input
              label="Mã số thuế"
              placeholder="0108999999"
              {...register('taxCode')}
            />
          </div>
        </section>

        <section className={FORM_SECTION}>
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
            <Input
              label="Số điện thoại"
              type="tel"
              placeholder="024.7777.8888"
              {...register('phoneNumber')}
            />

            <Input
              label="Email liên hệ"
              type="email"
              placeholder="contact@shdcorp.vn"
              {...register('email')}
            />
          </div>

          <Input
            label="Website"
            type="url"
            placeholder="https://shdcorp.vn"
            {...register('website')}
          />

          <Textarea
            label="Địa chỉ trụ sở"
            rows={2}
            placeholder="Địa chỉ đăng ký kinh doanh chính thức..."
            {...register('address')}
          />
        </section>
      </form>
    </SideDrawer>
  );
};

export default LegalEntityFormDrawer;
