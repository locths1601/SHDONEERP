import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import {
  SideDrawer,
  Button,
  Input,
  Select,
  Textarea,
} from '@/components/common';
import { ReferenceDataItem, CreateItemPayload, UpdateItemPayload } from '../types/referenceData';
import { useCreateItem, useUpdateItem } from '../hooks/useItems';

interface ItemDrawerFormProps {
  isOpen: boolean;
  onClose: () => void;
  catalogId: string;
  catalogCode: string;
  catalogName: string;
  item?: ReferenceDataItem | null;
  existingItems: ReferenceDataItem[];
  onConflict: () => void;
}

interface FormValues {
  code: string;
  name: string;
  value: string;
  displayOrder: number;
  parentItemId: string;
  metadataJson: string;
}

export const ItemDrawerForm: React.FC<ItemDrawerFormProps> = ({
  isOpen,
  onClose,
  catalogId,
  catalogCode,
  catalogName,
  item,
  existingItems,
  onConflict,
}) => {
  const isEditing = Boolean(item);
  const createMutation = useCreateItem(catalogId);
  const updateMutation = useUpdateItem(catalogId);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: {
      code: '',
      name: '',
      value: '',
      displayOrder: 0,
      parentItemId: '',
      metadataJson: '',
    },
  });

  useEffect(() => {
    if (isOpen) {
      if (item) {
        reset({
          code: item.code,
          name: item.name,
          value: item.value || '',
          displayOrder: item.displayOrder,
          parentItemId: item.parentItemId || '',
          metadataJson: item.metadataJson || '',
        });
      } else {
        reset({
          code: '',
          name: '',
          value: '',
          displayOrder: existingItems.length > 0 ? (Math.max(...existingItems.map((i) => i.displayOrder)) + 1) : 1,
          parentItemId: '',
          metadataJson: '',
        });
      }
    }
  }, [isOpen, item, existingItems, reset]);

  // Lọc danh sách mục cha hợp lệ: cùng catalog và khác bản thân khi đang chỉnh sửa
  const availableParentItems = existingItems.filter(
    (i) => (!isEditing || i.id !== item?.id) && i.isActive
  );

  const onSubmit = async (values: FormValues) => {
    // Kiểm tra định dạng JSON nếu có nhập
    if (values.metadataJson && values.metadataJson.trim()) {
      try {
        JSON.parse(values.metadataJson.trim());
      } catch {
        setError('metadataJson', {
          type: 'manual',
          message: 'MetadataJson phải là chuỗi JSON hợp lệ (ví dụ: {"key": "value"}).',
        });
        return;
      }
    }

    try {
      if (isEditing && item) {
        const payload: UpdateItemPayload = {
          name: values.name.trim(),
          value: values.value.trim() || undefined,
          displayOrder: Number(values.displayOrder) || 0,
          parentItemId: values.parentItemId ? values.parentItemId : null,
          metadataJson: values.metadataJson.trim() || null,
          rowVersion: item.rowVersionBase64,
        };

        await updateMutation.mutateAsync({ itemId: item.id, payload });
        onClose();
      } else {
        const payload: CreateItemPayload = {
          code: values.code.trim().toUpperCase(),
          name: values.name.trim(),
          value: values.value.trim() || undefined,
          displayOrder: Number(values.displayOrder) || 0,
          parentItemId: values.parentItemId ? values.parentItemId : null,
          metadataJson: values.metadataJson.trim() || null,
        };

        await createMutation.mutateAsync(payload);
        onClose();
      }
    } catch (err: any) {
      if (err.status === 409 || err.code === 'CONCURRENCY_CONFLICT') {
        onClose();
        onConflict();
      }
    }
  };

  const parentOptions = [
    { value: '', label: '-- Không có (Cấp gốc) --' },
    ...availableParentItems.map((parent) => ({
      value: parent.id,
      label: `[${parent.code}] ${parent.name}`,
    })),
  ];

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Chỉnh sửa giá trị danh mục' : 'Thêm mới giá trị danh mục'}
      subtitle={`Thuộc nhóm: [${catalogCode}] ${catalogName}`}
      footer={
        <div className="flex items-center justify-end gap-3 w-full">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Hủy bỏ
          </Button>
          <Button onClick={handleSubmit(onSubmit)} isLoading={isSubmitting}>
            {isEditing ? 'Lưu thay đổi' : 'Tạo giá trị'}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {/* Mã giá trị */}
        <Input
          label="Mã giá trị (Code) *"
          disabled={isEditing}
          placeholder="VD: D4_VISA, VN_NATIONALITY"
          error={errors.code?.message}
          helperText={
            isEditing
              ? 'Mã giá trị là bất biến sau khi tạo để bảo vệ tính toàn vẹn dữ liệu.'
              : undefined
          }
          className="uppercase"
          {...register('code', {
            required: 'Mã giá trị không được để trống.',
            pattern: {
              value: /^[A-Za-z0-9_.-]+$/,
              message: 'Mã chỉ được chứa chữ cái, số, dấu gạch dưới, gạch ngang và chấm.',
            },
            maxLength: {
              value: 50,
              message: 'Mã giá trị tối đa 50 ký tự.',
            },
          })}
        />

        {/* Tên giá trị */}
        <Input
          label="Tên hiển thị *"
          placeholder="VD: Visa Du học Hàn Quốc D4-1"
          error={errors.name?.message}
          {...register('name', {
            required: 'Tên giá trị không được để trống.',
            maxLength: {
              value: 200,
              message: 'Tên giá trị tối đa 200 ký tự.',
            },
          })}
        />

        {/* Giá trị nghiệp vụ */}
        <Input
          label="Giá trị nghiệp vụ (Value)"
          placeholder="VD: D4-1, VN, KR (Dùng cho mapping code tích hợp)"
          error={errors.value?.message}
          {...register('value', {
            maxLength: {
              value: 500,
              message: 'Giá trị nghiệp vụ tối đa 500 ký tự.',
            },
          })}
        />

        {/* Thứ tự hiển thị & Mục cha */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
          <Input
            label="Thứ tự hiển thị"
            type="number"
            min={0}
            error={errors.displayOrder?.message}
            {...register('displayOrder', { valueAsNumber: true })}
          />

          <Select
            label="Thuộc mục cha (Parent)"
            options={parentOptions}
            {...register('parentItemId')}
          />
        </div>

        {/* Metadata JSON */}
        <Textarea
          label="Metadata mở rộng (JSON tùy chọn)"
          rows={3}
          placeholder='VD: {"isoCode": "VNM", "currency": "VND"}'
          error={errors.metadataJson?.message}
          helperText={
            !errors.metadataJson
              ? 'Định dạng JSON hợp lệ dùng cho các thiết lập đặc thù phân hệ.'
              : undefined
          }
          className="font-mono text-xs"
          {...register('metadataJson')}
        />
      </form>
    </SideDrawer>
  );
};

