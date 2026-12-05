import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers } from 'lucide-react';
import { SideDrawer, Button, Input, CustomSelect } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { businessUnitService } from '../services/businessUnitService';
import { BusinessUnit, CreateBusinessUnitRequest, UpdateBusinessUnitRequest } from '../businessUnits';
import { useCreateBusinessUnit, useUpdateBusinessUnit } from '../hooks/useBusinessUnits';

interface FormValues {
  legalEntityId: string;
  code: string;
  name: string;
  status: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  businessUnit?: BusinessUnit | null;
}

const STATUS_OPTIONS = [
  { value: 'Active', label: 'Hoạt động (Active)' },
  { value: 'Inactive', label: 'Tạm ngưng (Inactive)' },
  { value: 'UnderLiquidation', label: 'Đang giải thể (UnderLiquidation)' },
];

const statusCodes: Record<string, number> = { Active: 1, Inactive: 2, UnderLiquidation: 3 };

export const BusinessUnitFormDrawer: React.FC<Props> = ({ isOpen, onClose, businessUnit }) => {
  const isEdit = Boolean(businessUnit);
  const queryClient = useQueryClient();
  const legalEntities = useQuery({
    queryKey: ['legal-entity-lookup'],
    queryFn: businessUnitService.getLegalEntities,
    enabled: isOpen && !isEdit,
  });
  const createMutation = useCreateBusinessUnit();
  const updateMutation = useUpdateBusinessUnit();
  const { register, handleSubmit, reset, watch, setValue, formState: { errors, isDirty } } = useForm<FormValues>({
    defaultValues: {
      legalEntityId: '',
      code: '',
      name: '',
      status: 'Active',
    },
  });

  const currentLegalEntityId = watch('legalEntityId');
  const currentStatus = watch('status');

  useEffect(() => {
    createMutation.reset();
    updateMutation.reset();
    reset({
      legalEntityId: businessUnit?.legalEntityId ?? '',
      code: businessUnit?.code ?? '',
      name: businessUnit?.name ?? '',
      status: businessUnit?.status ?? 'Active',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessUnit, reset, isOpen]);

  const onSubmit = (values: FormValues) => {
    const status = statusCodes[values.status] ?? 1;
    if (businessUnit) {
      const request: UpdateBusinessUnitRequest = {
        name: values.name.trim(),
        status,
        rowVersionBase64: businessUnit.rowVersionBase64 ?? '',
      };
      updateMutation.mutate({ id: businessUnit.id, request }, { onSuccess: onClose });
      return;
    }

    const request: CreateBusinessUnitRequest = {
      legalEntityId: values.legalEntityId,
      code: values.code.trim().toUpperCase(),
      name: values.name.trim(),
      status,
    };
    createMutation.mutate(request, { onSuccess: onClose });
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const activeError = createMutation.error || updateMutation.error;

  const legalEntityOptions = (legalEntities.data ?? []).map((entity) => ({
    value: entity.id,
    label: `${entity.code} — ${entity.name}`,
  }));

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      title={isEdit ? 'Chỉnh sửa đơn vị kinh doanh' : 'Tạo đơn vị kinh doanh'}
      subtitle={isEdit ? `Mã đơn vị: ${businessUnit?.code}` : 'Đơn vị kinh doanh thuộc một pháp nhân được cấp quyền'}
      icon={<Layers className="w-4 h-4 text-emerald-600" />}
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <Button variant="outline" onClick={onClose} disabled={isSaving}>Hủy</Button>
          <Button onClick={handleSubmit(onSubmit)} isLoading={isSaving}>
            {isEdit ? 'Lưu thay đổi' : 'Tạo mới'}
          </Button>
        </div>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
        {activeError && (
          <MutationErrorBanner
            error={activeError}
            onReloadLatest={() => {
              createMutation.reset();
              updateMutation.reset();
              queryClient.invalidateQueries({ queryKey: ['business-units'] });
            }}
          />
        )}
        {!isEdit && (
          <div>
            <CustomSelect
              label="Pháp nhân chủ quản"
              required
              disabled={legalEntities.isLoading}
              value={currentLegalEntityId}
              onChange={(val) => setValue('legalEntityId', val || '', { shouldDirty: true, shouldValidate: true })}
              options={legalEntityOptions}
              placeholder="Chọn pháp nhân"
              error={errors.legalEntityId?.message}
            />
            {legalEntities.isError && <p role="alert" className="mt-1 text-xs text-red-600">Không tải được danh sách pháp nhân.</p>}
          </div>
        )}

        {!isEdit && (
          <Input
            label="Mã đơn vị"
            required
            placeholder="VD: BU_IT, BU_LANGUAGE"
            className="uppercase"
            error={errors.code?.message}
            {...register('code', {
              required: 'Mã đơn vị không được để trống',
              maxLength: { value: 50, message: 'Mã đơn vị tối đa 50 ký tự' },
              pattern: { value: /^[A-Za-z0-9_]+$/, message: 'Chỉ dùng chữ cái, chữ số và dấu gạch dưới' },
            })}
          />
        )}

        <Input
          label="Tên đơn vị"
          required
          placeholder="VD: Khối Đào tạo Công nghệ Thông tin"
          error={errors.name?.message}
          {...register('name', {
            required: 'Tên đơn vị không được để trống',
            maxLength: { value: 200, message: 'Tên đơn vị tối đa 200 ký tự' },
          })}
        />

        <CustomSelect
          label="Trạng thái"
          value={currentStatus}
          onChange={(val) => val && setValue('status', val, { shouldDirty: true })}
          options={STATUS_OPTIONS}
        />
      </form>
    </SideDrawer>
  );
};

export default BusinessUnitFormDrawer;
