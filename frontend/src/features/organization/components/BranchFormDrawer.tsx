import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Building, Layers } from 'lucide-react';
import { SideDrawer, Button, Input, CustomSelect } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { branchService } from '../services/branchService';
import { Branch, CreateBranchRequest, UpdateBranchRequest } from '../branches';
import { useCreateBranch, useUpdateBranch } from '../hooks/useBranches';

interface FormValues {
  legalEntityId: string;
  businessUnitId: string;
  code: string;
  name: string;
  address: string;
  status: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  branch?: Branch | null;
}

const STATUS_OPTIONS = [
  { value: 'Active', label: 'Hoạt động (Active)' },
  { value: 'Inactive', label: 'Tạm ngưng (Inactive)' },
  { value: 'UnderLiquidation', label: 'Đang giải thể (UnderLiquidation)' },
];

const statusCodes: Record<string, number> = { Active: 1, Inactive: 2, UnderLiquidation: 3 };

export const BranchFormDrawer: React.FC<Props> = ({ isOpen, onClose, branch }) => {
  const isEdit = Boolean(branch);
  const queryClient = useQueryClient();
  const [selectedLegalEntityId, setSelectedLegalEntityId] = useState<string>('');

  const legalEntities = useQuery({
    queryKey: ['legal-entity-lookup'],
    queryFn: branchService.getLegalEntities,
    enabled: isOpen && !isEdit,
  });

  const businessUnits = useQuery({
    queryKey: ['business-units-for-branch', selectedLegalEntityId],
    queryFn: () => branchService.getBusinessUnits(selectedLegalEntityId || undefined),
    enabled: isOpen && Boolean(selectedLegalEntityId),
  });

  const createMutation = useCreateBranch();
  const updateMutation = useUpdateBranch();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isDirty },
  } = useForm<FormValues>({
    defaultValues: {
      legalEntityId: '',
      businessUnitId: '',
      code: '',
      name: '',
      address: '',
      status: 'Active',
    },
  });

  const currentLegalEntityId = watch('legalEntityId');
  const currentBusinessUnitId = watch('businessUnitId');
  const currentStatus = watch('status');

  useEffect(() => {
    if (currentLegalEntityId) {
      setSelectedLegalEntityId(currentLegalEntityId);
    }
  }, [currentLegalEntityId]);

  useEffect(() => {
    createMutation.reset();
    updateMutation.reset();
    if (branch) {
      setSelectedLegalEntityId(branch.legalEntityId);
      reset({
        legalEntityId: branch.legalEntityId,
        businessUnitId: branch.businessUnitId ?? '',
        code: branch.code,
        name: branch.name,
        address: branch.address ?? '',
        status: branch.status,
      });
    } else {
      setSelectedLegalEntityId('');
      reset({
        legalEntityId: '',
        businessUnitId: '',
        code: '',
        name: '',
        address: '',
        status: 'Active',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch, reset, isOpen]);

  const onSubmit = (values: FormValues) => {
    const status = statusCodes[values.status] ?? 1;
    const buId = values.businessUnitId ? values.businessUnitId : null;

    if (branch) {
      const request: UpdateBranchRequest = {
        businessUnitId: buId,
        name: values.name.trim(),
        address: values.address?.trim() || null,
        status,
        rowVersionBase64: branch.rowVersionBase64 ?? '',
      };
      updateMutation.mutate({ id: branch.id, request }, { onSuccess: onClose });
      return;
    }

    const request: CreateBranchRequest = {
      legalEntityId: values.legalEntityId,
      businessUnitId: buId,
      code: values.code.trim().toUpperCase(),
      name: values.name.trim(),
      address: values.address?.trim() || null,
      status,
    };
    createMutation.mutate(request, { onSuccess: onClose });
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const activeError = createMutation.error || updateMutation.error;

  const legalEntityOptions = (legalEntities.data ?? []).map((item) => ({
    value: item.id,
    label: `${item.code} — ${item.name}`,
  }));

  const buOptions = [
    { value: '', label: '-- Trực thuộc trực tiếp Pháp nhân (không qua BU) --' },
    ...(businessUnits.data?.items ?? []).map((item) => ({
      value: item.id,
      label: `${item.code} — ${item.name}`,
    })),
  ];

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      title={isEdit ? 'Chỉnh sửa cơ sở / chi nhánh' : 'Tạo mới cơ sở / chi nhánh'}
      subtitle={isEdit ? `Mã cơ sở: ${branch?.code}` : 'Đăng ký cơ sở hoặc chi nhánh đào tạo thuộc tổ chức'}
      icon={<MapPin className="w-4 h-4 text-amber-600" />}
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <Button variant="outline" onClick={onClose} disabled={isSaving}>
            Hủy
          </Button>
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
              queryClient.invalidateQueries({ queryKey: ['branches'] });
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
              onChange={(val) => {
                setValue('legalEntityId', val || '', { shouldDirty: true, shouldValidate: true });
                setValue('businessUnitId', '');
              }}
              options={legalEntityOptions}
              placeholder="-- Chọn pháp nhân --"
              icon={<Building className="w-4 h-4 text-blue-600" />}
              error={errors.legalEntityId?.message}
            />
          </div>
        )}

        <div>
          <CustomSelect
            label="Đơn vị kinh doanh trực thuộc (tùy chọn)"
            disabled={!selectedLegalEntityId || businessUnits.isLoading}
            value={currentBusinessUnitId}
            onChange={(val) => setValue('businessUnitId', val || '', { shouldDirty: true })}
            options={buOptions}
            placeholder="-- Chọn Khối Đào tạo / BU --"
            icon={<Layers className="w-4 h-4 text-emerald-600" />}
            helperText={
              !selectedLegalEntityId && !isEdit
                ? 'Chọn pháp nhân trước để hiển thị danh sách đơn vị kinh doanh.'
                : undefined
            }
          />
        </div>

        <Input
          label="Mã cơ sở / chi nhánh"
          required
          disabled={isEdit}
          placeholder="VD: HN_CAMPUS_01"
          className="uppercase font-mono"
          error={errors.code?.message}
          {...register('code', {
            required: 'Mã cơ sở là bắt buộc',
            maxLength: { value: 50, message: 'Tối đa 50 ký tự' },
            pattern: { value: /^[A-Za-z0-9_]+$/, message: 'Chỉ chấp nhận chữ cái, số và dấu gạch dưới' },
          })}
        />

        <Input
          label="Tên cơ sở / chi nhánh đào tạo"
          required
          placeholder="VD: Cơ sở Cầu Giấy - Viện Quốc tế"
          error={errors.name?.message}
          {...register('name', {
            required: 'Tên cơ sở là bắt buộc',
            maxLength: { value: 200, message: 'Tối đa 200 ký tự' },
          })}
        />

        <Input
          label="Địa chỉ cơ sở đào tạo"
          placeholder="VD: Số 123 Cầu Giấy, P. Dịch Vọng, TP. Hà Nội"
          error={errors.address?.message}
          {...register('address', {
            maxLength: { value: 500, message: 'Địa chỉ tối đa 500 ký tự' },
          })}
        />

        <CustomSelect
          label="Trạng thái hoạt động"
          value={currentStatus}
          onChange={(val) => val && setValue('status', val, { shouldDirty: true })}
          options={STATUS_OPTIONS}
        />
      </form>
    </SideDrawer>
  );
};

export default BranchFormDrawer;
