import React, { useEffect, useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { SideDrawer } from '../../../components/common/Modal';
import { Button } from '../../../components/common/Button';
import { CustomSelect } from '../../../components/common/CustomSelect';
import { GeographyUnitType } from '../types/geography';
import {
  isConcurrencyConflict,
  useCreateGeographyUnitType,
  useGeographyUnitTypes,
  useUpdateGeographyUnitType,
} from '../hooks/useGeography';

const CODE_PATTERN = /^[A-Za-z0-9_.-]+$/;

const schema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Mã không được để trống.')
    .max(50, 'Mã tối đa 50 ký tự.')
    .regex(CODE_PATTERN, 'Mã chỉ được chứa chữ cái, số, dấu gạch dưới, gạch ngang và dấu chấm.'),
  name: z.string().trim().min(1, 'Tên không được để trống.').max(200, 'Tên tối đa 200 ký tự.'),
  description: z.string().max(500, 'Mô tả tối đa 500 ký tự.'),
  parentTypeId: z.string(),
  sortOrder: z.number().int().min(0, 'Thứ tự sắp xếp không được nhỏ hơn 0.'),
});

type FormValues = z.infer<typeof schema>;

interface GeographyUnitTypeDrawerFormProps {
  isOpen: boolean;
  onClose: () => void;
  item?: GeographyUnitType | null;
  onConflict: (err?: any) => void;
}

export const GeographyUnitTypeDrawerForm: React.FC<GeographyUnitTypeDrawerFormProps> = ({
  isOpen,
  onClose,
  item,
  onConflict,
}) => {
  const isEditing = Boolean(item);
  const createMutation = useCreateGeographyUnitType();
  const updateMutation = useUpdateGeographyUnitType();

  const { data: unitTypesData } = useGeographyUnitTypes({ page: 1, pageSize: 200 });
  const unitTypes = useMemo(() => unitTypesData?.items ?? [], [unitTypesData]);

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { code: '', name: '', description: '', parentTypeId: '', sortOrder: 0 },
  });

  useEffect(() => {
    if (!isOpen) return;
    if (item) {
      reset({
        code: item.code,
        name: item.name,
        description: item.description || '',
        parentTypeId: item.parentTypeId || '',
        sortOrder: item.sortOrder ?? 0,
      });
    } else {
      reset({ code: '', name: '', description: '', parentTypeId: '', sortOrder: 0 });
    }
  }, [isOpen, item, reset]);

  const availableParents = useMemo(
    () => unitTypes.filter((t) => !isEditing || t.id !== item?.id),
    [unitTypes, isEditing, item]
  );

  const onSubmit = async (values: FormValues) => {
    try {
      if (isEditing && item) {
        await updateMutation.mutateAsync({
          id: item.id,
          payload: {
            name: values.name.trim(),
            description: values.description.trim() || null,
            parentTypeId: values.parentTypeId || null,
            sortOrder: values.sortOrder,
            rowVersion: item.rowVersion || '',
          },
        });
      } else {
        await createMutation.mutateAsync({
          code: values.code.trim().toUpperCase(),
          name: values.name.trim(),
          description: values.description.trim() || null,
          parentTypeId: values.parentTypeId || null,
          sortOrder: values.sortOrder,
        });
      }
      onClose();
    } catch (err: any) {
      if (err?.code === 'DUPLICATE_CODE') {
        setError('code', {
          type: 'manual',
          message: 'Mã loại đơn vị đã tồn tại. Vui lòng chọn mã khác.',
        });
        return;
      }
      if (isConcurrencyConflict(err)) {
        onClose();
        onConflict(err);
      }
    }
  };

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const inputClass = (invalid?: boolean) =>
    `w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 ${
      invalid
        ? 'border-red-300 focus:ring-red-200 focus:border-red-500'
        : 'border-slate-300 focus:ring-blue-100 focus:border-blue-500'
    }`;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Chỉnh sửa loại đơn vị địa lý' : 'Thêm mới loại đơn vị địa lý'}
      subtitle="Loại đơn vị địa lý định nghĩa cấp hành chính (không hardcode số cấp)."
      footer={
        <div className="flex items-center justify-end gap-3 w-full">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Hủy bỏ
          </Button>
          <Button onClick={handleSubmit(onSubmit)} isLoading={isSubmitting}>
            {isEditing ? 'Lưu thay đổi' : 'Tạo mới'}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label htmlFor="ut-code" className="block text-sm font-medium text-slate-700 mb-1">
            Mã (Code) <span className="text-red-500">*</span>
          </label>
          <input
            id="ut-code"
            type="text"
            disabled={isEditing}
            placeholder="VD: PROVINCE, DISTRICT, WARD"
            {...register('code')}
            className={`${inputClass(Boolean(errors.code))} uppercase ${
              isEditing ? 'bg-slate-100 text-slate-500 cursor-not-allowed border-slate-200' : ''
            }`}
          />
          {errors.code && <p className="mt-1 text-xs text-red-500">{errors.code.message}</p>}
        </div>

        <div>
          <label htmlFor="ut-name" className="block text-sm font-medium text-slate-700 mb-1">
            Tên hiển thị <span className="text-red-500">*</span>
          </label>
          <input
            id="ut-name"
            type="text"
            placeholder="VD: Tỉnh / Thành phố"
            {...register('name')}
            className={inputClass(Boolean(errors.name))}
          />
          {errors.name && <p className="mt-1 text-xs text-red-500">{errors.name.message}</p>}
        </div>

        <div>
          <label htmlFor="ut-desc" className="block text-sm font-medium text-slate-700 mb-1">
            Mô tả
          </label>
          <textarea
            id="ut-desc"
            rows={3}
            {...register('description')}
            className={inputClass(Boolean(errors.description))}
          />
          {errors.description && <p className="mt-1 text-xs text-red-500">{errors.description.message}</p>}
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <div>
            <label htmlFor="ut-parent" className="block text-sm font-medium text-slate-700 mb-1">
              Loại cha
            </label>
            <Controller
              name="parentTypeId"
              control={control}
              render={({ field }) => (
                <CustomSelect
                  id="ut-parent"
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="-- Cấp quốc gia (không có cha) --"
                  options={[
                    { value: '', label: '-- Cấp quốc gia (không có cha) --' },
                    ...availableParents.map((t) => ({ value: t.id, label: `[${t.code}] ${t.name}` })),
                  ]}
                />
              )}
            />
          </div>
          <div>
            <label htmlFor="ut-sort" className="block text-sm font-medium text-slate-700 mb-1">
              Thứ tự sắp xếp
            </label>
            <input
              id="ut-sort"
              type="number"
              min={0}
              {...register('sortOrder', { valueAsNumber: true })}
              className={inputClass(Boolean(errors.sortOrder))}
            />
            {errors.sortOrder && <p className="mt-1 text-xs text-red-500">{errors.sortOrder.message}</p>}
          </div>
        </div>
      </form>
    </SideDrawer>
  );
};
