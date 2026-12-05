import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { SideDrawer } from '../../../components/common/Modal';
import { Button } from '../../../components/common/Button';
import { GeographySource } from '../types/geography';
import {
  isConcurrencyConflict,
  useCreateGeographySource,
  useUpdateGeographySource,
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
  sourceUrl: z.string().max(300, 'Đường dẫn tối đa 300 ký tự.'),
});

type FormValues = z.infer<typeof schema>;

interface GeographySourceDrawerFormProps {
  isOpen: boolean;
  onClose: () => void;
  item?: GeographySource | null;
  onConflict: (err?: any) => void;
}

export const GeographySourceDrawerForm: React.FC<GeographySourceDrawerFormProps> = ({
  isOpen,
  onClose,
  item,
  onConflict,
}) => {
  const isEditing = Boolean(item);
  const createMutation = useCreateGeographySource();
  const updateMutation = useUpdateGeographySource();

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { code: '', name: '', description: '', sourceUrl: '' },
  });

  useEffect(() => {
    if (!isOpen) return;
    if (item) {
      reset({
        code: item.code,
        name: item.name,
        description: item.description || '',
        sourceUrl: item.sourceUrl || '',
      });
    } else {
      reset({ code: '', name: '', description: '', sourceUrl: '' });
    }
  }, [isOpen, item, reset]);

  const onSubmit = async (values: FormValues) => {
    try {
      if (isEditing && item) {
        await updateMutation.mutateAsync({
          id: item.id,
          payload: {
            name: values.name.trim(),
            description: values.description.trim() || null,
            sourceUrl: values.sourceUrl.trim() || null,
            rowVersion: item.rowVersion || '',
          },
        });
      } else {
        await createMutation.mutateAsync({
          code: values.code.trim().toUpperCase(),
          name: values.name.trim(),
          description: values.description.trim() || null,
          sourceUrl: values.sourceUrl.trim() || null,
        });
      }
      onClose();
    } catch (err: any) {
      if (err?.code === 'DUPLICATE_CODE') {
        setError('code', {
          type: 'manual',
          message: 'Mã nguồn đã tồn tại. Vui lòng chọn mã khác.',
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
      title={isEditing ? 'Chỉnh sửa nguồn dữ liệu địa lý' : 'Thêm mới nguồn dữ liệu địa lý'}
      subtitle="Nguồn dữ liệu dùng để truy vết phiên bản hiệu lực của đơn vị địa lý."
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
          <label htmlFor="src-code" className="block text-sm font-medium text-slate-700 mb-1">
            Mã (Code) <span className="text-red-500">*</span>
          </label>
          <input
            id="src-code"
            type="text"
            disabled={isEditing}
            placeholder="VD: GSO, WEF, ISO3166"
            {...register('code')}
            className={`${inputClass(Boolean(errors.code))} uppercase ${
              isEditing ? 'bg-slate-100 text-slate-500 cursor-not-allowed border-slate-200' : ''
            }`}
          />
          {errors.code && <p className="mt-1 text-xs text-red-500">{errors.code.message}</p>}
        </div>

        <div>
          <label htmlFor="src-name" className="block text-sm font-medium text-slate-700 mb-1">
            Tên nguồn <span className="text-red-500">*</span>
          </label>
          <input
            id="src-name"
            type="text"
            placeholder="VD: Cục Thống kê"
            {...register('name')}
            className={inputClass(Boolean(errors.name))}
          />
          {errors.name && <p className="mt-1 text-xs text-red-500">{errors.name.message}</p>}
        </div>

        <div>
          <label htmlFor="src-desc" className="block text-sm font-medium text-slate-700 mb-1">
            Mô tả
          </label>
          <textarea
            id="src-desc"
            rows={3}
            {...register('description')}
            className={inputClass(Boolean(errors.description))}
          />
          {errors.description && <p className="mt-1 text-xs text-red-500">{errors.description.message}</p>}
        </div>

        <div>
          <label htmlFor="src-url" className="block text-sm font-medium text-slate-700 mb-1">
            Đường dẫn tham chiếu
          </label>
          <input
            id="src-url"
            type="text"
            placeholder="https://..."
            {...register('sourceUrl')}
            className={inputClass(Boolean(errors.sourceUrl))}
          />
          {errors.sourceUrl && <p className="mt-1 text-xs text-red-500">{errors.sourceUrl.message}</p>}
        </div>
      </form>
    </SideDrawer>
  );
};
