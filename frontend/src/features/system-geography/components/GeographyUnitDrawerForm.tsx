import React, { useEffect, useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { SideDrawer } from '../../../components/common/Modal';
import { Button } from '../../../components/common/Button';
import { CustomSelect } from '../../../components/common/CustomSelect';
import {
  GeographyCountry,
  GeographySource,
  GeographyUnit,
  GeographyUnitType,
} from '../types/geography';
import {
  useCreateGeographyCountry,
  useCreateGeographyUnit,
  useGeographyCountries,
  useGeographyCountryById,
  useGeographySources,
  useGeographyUnitById,
  useGeographyUnitTypes,
  isConcurrencyConflict,
  useUpdateGeographyCountry,
  useUpdateGeographyUnit,
} from '../hooks/useGeography';

export type GeographyDrawerMode = 'unit' | 'country';

const CODE_PATTERN = /^[A-Za-z0-9_.-]+$/;

const schema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Mã không được để trống.')
    .max(50, 'Mã tối đa 50 ký tự.')
    .regex(CODE_PATTERN, 'Mã chỉ được chứa chữ cái, số, dấu gạch dưới, gạch ngang và dấu chấm.'),
  name: z
    .string()
    .trim()
    .min(1, 'Tên không được để trống.')
    .max(200, 'Tên tối đa 200 ký tự.'),
  unitTypeId: z.string().min(1, 'Vui lòng chọn loại đơn vị.'),
  countryId: z.string(),
  parentUnitId: z.string(),
  sourceId: z.string(),
  sourceVersion: z.string().max(100, 'Phiên bản nguồn tối đa 100 ký tự.'),
  effectiveFromUtc: z.string(),
});

type FormValues = z.infer<typeof schema>;

interface GeographyUnitDrawerFormProps {
  isOpen: boolean;
  onClose: () => void;
  mode?: GeographyDrawerMode;
  /** Bản ghi đang sửa (null = tạo mới). */
  item?: GeographyUnit | null;
  /** Quốc gia cha khi tạo đơn vị con từ cây địa lý. */
  defaultCountryId?: string;
  defaultParentUnitId?: string;
  /** Danh sách đơn vị cha ứng viên (dùng cho select, mặc định lấy từ API). */
  parentCandidates?: GeographyUnit[];
  onConflict: (err?: any) => void;
}

const toDateTimeLocal = (value?: string | null): string => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
};

const toIsoUtc = (value: string): string | null => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
};

export const GeographyUnitDrawerForm: React.FC<GeographyUnitDrawerFormProps> = ({
  isOpen,
  onClose,
  mode = 'unit',
  item,
  defaultCountryId,
  defaultParentUnitId,
  parentCandidates,
  onConflict,
}) => {
  const isEditing = Boolean(item);
  const isCountryMode = mode === 'country';

  const createUnit = useCreateGeographyUnit();
  const updateUnit = useUpdateGeographyUnit();
  const createCountry = useCreateGeographyCountry();
  const updateCountry = useUpdateGeographyCountry();

  // Danh mục phục vụ select
  const { data: unitTypesData } = useGeographyUnitTypes({ page: 1, pageSize: 200 });
  const { data: countriesData } = useGeographyCountries({ page: 1, pageSize: 200 });
  const { data: sourcesData } = useGeographySources({ page: 1, pageSize: 200 });

  // Khi sửa: SP danh sách đơn vị KHÔNG trả SourceId/SourceVersion (và không trả CountryCode),
  // nên phải nạp chi tiết (GET /units/{id} hoặc GET /countries/{id}) để không làm mất dữ liệu.
  const unitDetailQuery = useGeographyUnitById(
    isEditing && !isCountryMode ? item?.id ?? null : null
  );
  const countryDetailQuery = useGeographyCountryById(
    isEditing && isCountryMode ? item?.id ?? null : null
  );
  const effectiveItem = unitDetailQuery.data ?? countryDetailQuery.data ?? item;
  // Chờ nạp xong chi tiết trước khi cho lưu — nếu không, form sẽ gửi sourceId/sourceVersion
  // rỗng do SP danh sách không trả 2 cột này (mất liên kết nguồn dữ liệu).
  const isDetailLoading =
    isEditing && (unitDetailQuery.isLoading || countryDetailQuery.isLoading);
  // Không cho lưu khi nạp chi tiết thất bại: form sẽ thiếu sourceId/sourceVersion.
  const isDetailFailed =
    isEditing && (unitDetailQuery.isError || countryDetailQuery.isError);

  const unitTypes: GeographyUnitType[] = useMemo(() => unitTypesData?.items ?? [], [unitTypesData]);
  const countries: GeographyCountry[] = useMemo(() => countriesData?.items ?? [], [countriesData]);
  const sources: GeographySource[] = useMemo(() => sourcesData?.items ?? [], [sourcesData]);

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      code: '',
      name: '',
      unitTypeId: '',
      countryId: '',
      parentUnitId: '',
      sourceId: '',
      sourceVersion: '',
      effectiveFromUtc: '',
    },
  });

  useEffect(() => {
    if (!isOpen) return;
    // Chờ nạp xong chi tiết: nếu reset từ dòng danh sách (thiếu SourceId/SourceVersion)
    // rồi lại reset lần nữa khi chi tiết về, thì những gõ vào của người dùng bị xoá mất.
    if (isEditing && (unitDetailQuery.isLoading || countryDetailQuery.isLoading)) return;

    const current = effectiveItem;

    if (current) {
      reset({
        code: current.code,
        name: current.name,
        unitTypeId: current.unitTypeId || '',
        countryId: current.countryId || '',
        parentUnitId: current.parentUnitId || '',
        sourceId: current.sourceId || '',
        sourceVersion: current.sourceVersion || '',
        effectiveFromUtc: toDateTimeLocal(current.effectiveFromUtc),
      });
    } else {
      reset({
        code: '',
        name: '',
        unitTypeId: '',
        countryId: isCountryMode ? '' : defaultCountryId || '',
        parentUnitId: isCountryMode ? '' : defaultParentUnitId || '',
        sourceId: '',
        sourceVersion: '',
        effectiveFromUtc: '',
      });
    }
  }, [
    isOpen,
    effectiveItem,
    defaultCountryId,
    defaultParentUnitId,
    isCountryMode,
    isEditing,
    unitDetailQuery.isLoading,
    countryDetailQuery.isLoading,
    reset,
  ]);

  const availableUnitTypes = useMemo(() => {
    if (isCountryMode) {
      // Quốc gia chỉ dùng loại đơn vị cấp quốc gia (ParentTypeId = null).
      return unitTypes.filter((t) => !t.parentTypeId);
    }
    return unitTypes;
  }, [unitTypes, isCountryMode]);

  const availableParents = useMemo(() => {
    const list = parentCandidates ?? [];
    return list.filter((u) => (!isEditing || u.id !== item?.id) && u.isActive);
  }, [parentCandidates, isEditing, item]);

  const onSubmit = async (values: FormValues) => {
    try {
      if (isEditing && effectiveItem) {
        const rowVersion = effectiveItem.rowVersion || '';
        if (isCountryMode) {
          await updateCountry.mutateAsync({
            id: effectiveItem.id,
            payload: {
              name: values.name.trim(),
              sourceId: values.sourceId || null,
              sourceVersion: values.sourceVersion.trim() || null,
              effectiveFromUtc: toIsoUtc(values.effectiveFromUtc),
              rowVersion,
            },
          });
        } else {
          await updateUnit.mutateAsync({
            id: effectiveItem.id,
            payload: {
              name: values.name.trim(),
              parentUnitId: values.parentUnitId || null,
              sourceId: values.sourceId || null,
              sourceVersion: values.sourceVersion.trim() || null,
              effectiveFromUtc: toIsoUtc(values.effectiveFromUtc),
              rowVersion,
            },
          });
        }
        onClose();
      } else {
        if (isCountryMode) {
          await createCountry.mutateAsync({
            code: values.code.trim().toUpperCase(),
            name: values.name.trim(),
            unitTypeId: values.unitTypeId,
            sourceId: values.sourceId || null,
            sourceVersion: values.sourceVersion.trim() || null,
            effectiveFromUtc: toIsoUtc(values.effectiveFromUtc),
          });
        } else {
          await createUnit.mutateAsync({
            code: values.code.trim().toUpperCase(),
            name: values.name.trim(),
            unitTypeId: values.unitTypeId,
            countryId: values.countryId || null,
            parentUnitId: values.parentUnitId || null,
            sourceId: values.sourceId || null,
            sourceVersion: values.sourceVersion.trim() || null,
            effectiveFromUtc: toIsoUtc(values.effectiveFromUtc),
          });
        }
        onClose();
      }
    } catch (err: any) {
      if (err?.code === 'DUPLICATE_CODE') {
        setError('code', {
          type: 'manual',
          message: 'Mã đã tồn tại trong phạm vi hiện tại. Vui lòng chọn mã khác.',
        });
        return;
      }
      if (isConcurrencyConflict(err)) {
        onClose();
        onConflict(err);
        return;
      }
      if (err?.code === 'CYCLIC_HIERARCHY' || err?.code === 'CANNOT_PARENT_SELF') {
        setError('parentUnitId', {
          type: 'manual',
          message: 'Đơn vị cha không hợp lệ: thao tác này sẽ tạo vòng lặp phân cấp.',
        });
      }
    }
  };

  const isSubmitting =
    createUnit.isPending || updateUnit.isPending || createCountry.isPending || updateCountry.isPending;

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
      title={isEditing
        ? isCountryMode
          ? 'Chỉnh sửa quốc gia'
          : 'Chỉnh sửa đơn vị địa lý'
        : isCountryMode
        ? 'Thêm mới quốc gia'
        : 'Thêm mới đơn vị địa lý'}
      subtitle={
        isCountryMode
          ? 'Quốc gia là đơn vị cấp gốc, không có quốc gia cha hay đơn vị cha.'
          : 'Đơn vị địa lý nằm trong một quốc gia và thuộc (tuỳ chọn) một đơn vị cha.'
      }
      footer={
        <div className="flex items-center justify-end gap-3 w-full">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Hủy bỏ
          </Button>
          <Button
            onClick={handleSubmit(onSubmit)}
            isLoading={isSubmitting}
            disabled={isDetailLoading || isDetailFailed}
          >
            {isEditing ? 'Lưu thay đổi' : 'Tạo mới'}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {isDetailFailed && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            Không tải được chi tiết bản ghi (mã phiên bản / nguồn dữ liệu). Vui lòng đóng và thử lại
            để tránh ghi đè dữ liệu.
          </div>
        )}

        {/* Mã */}
        <div>
          <label htmlFor="geo-code" className="block text-sm font-medium text-slate-700 mb-1">
            Mã (Code) <span className="text-red-500">*</span>
          </label>
          <input
            id="geo-code"
            type="text"
            disabled={isEditing}
            placeholder="VD: VN, HCM, TPHCM"
            {...register('code')}
            className={`${inputClass(Boolean(errors.code))} uppercase ${
              isEditing ? 'bg-slate-100 text-slate-500 cursor-not-allowed border-slate-200' : ''
            }`}
          />
          {errors.code && <p className="mt-1 text-xs text-red-500">{errors.code.message}</p>}
          {isEditing && (
            <p className="mt-1 text-xs text-slate-400">
              Mã là bất biến sau khi tạo để bảo vệ tính toàn vẹn dữ liệu tham chiếu.
            </p>
          )}
        </div>

        {/* Tên */}
        <div>
          <label htmlFor="geo-name" className="block text-sm font-medium text-slate-700 mb-1">
            Tên hiển thị <span className="text-red-500">*</span>
          </label>
          <input
            id="geo-name"
            type="text"
            placeholder="VD: Việt Nam, Thành phố Hồ Chí Minh"
            {...register('name')}
            className={inputClass(Boolean(errors.name))}
          />
          {errors.name && <p className="mt-1 text-xs text-red-500">{errors.name.message}</p>}
        </div>

        {/* Loại đơn vị */}
        <div>
          <label htmlFor="geo-unit-type" className="block text-sm font-medium text-slate-700 mb-1">
            Loại đơn vị <span className="text-red-500">*</span>
          </label>
          <Controller
            name="unitTypeId"
            control={control}
            render={({ field }) => (
              <CustomSelect
                id="geo-unit-type"
                disabled={isEditing}
                required
                value={field.value}
                onChange={field.onChange}
                placeholder="-- Chọn loại đơn vị --"
                options={availableUnitTypes.map((t) => ({ value: t.id, label: `[${t.code}] ${t.name}` }))}
              />
            )}
          />
          {errors.unitTypeId && <p className="mt-1 text-xs text-red-500">{errors.unitTypeId.message}</p>}
          {isEditing && (
            <p className="mt-1 text-xs text-slate-400">
              Loại đơn vị không thay đổi sau khi tạo (backend không cho cập nhật trường này).
            </p>
          )}
        </div>

        {/* Quốc gia */}
        {!isCountryMode && (
          <div>
            <label htmlFor="geo-country" className="block text-sm font-medium text-slate-700 mb-1">
              Quốc gia
            </label>
            <Controller
              name="countryId"
              control={control}
              render={({ field }) => (
                <CustomSelect
                  id="geo-country"
                  disabled={isEditing}
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="-- Chưa chọn quốc gia --"
                  options={[
                    { value: '', label: '-- Chưa chọn quốc gia --' },
                    ...countries.map((c) => ({ value: c.id, label: `[${c.code}] ${c.name}` })),
                  ]}
                />
              )}
            />
            {errors.countryId && <p className="mt-1 text-xs text-red-500">{errors.countryId.message}</p>}
            {isEditing && (
              <p className="mt-1 text-xs text-slate-400">Quốc gia không thay đổi sau khi tạo.</p>
            )}
          </div>
        )}

        {/* Đơn vị cha */}
        {!isCountryMode && (
          <div>
            <label htmlFor="geo-parent" className="block text-sm font-medium text-slate-700 mb-1">
              Đơn vị cha
            </label>
            <Controller
              name="parentUnitId"
              control={control}
              render={({ field }) => (
                <CustomSelect
                  id="geo-parent"
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="-- Không có (cấp gốc trong quốc gia) --"
                  options={[
                    { value: '', label: '-- Không có (cấp gốc trong quốc gia) --' },
                    ...availableParents.map((p) => ({ value: p.id, label: `[${p.code}] ${p.name}` })),
                  ]}
                />
              )}
            />
            {errors.parentUnitId && <p className="mt-1 text-xs text-red-500">{errors.parentUnitId.message}</p>}
          </div>
        )}

        {/* Nguồn dữ liệu */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <div>
            <label htmlFor="geo-source" className="block text-sm font-medium text-slate-700 mb-1">
              Nguồn dữ liệu
            </label>
            <Controller
              name="sourceId"
              control={control}
              render={({ field }) => (
                <CustomSelect
                  id="geo-source"
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="-- Không có --"
                  options={[
                    { value: '', label: '-- Không có --' },
                    ...sources.map((s) => ({ value: s.id, label: `[${s.code}] ${s.name}` })),
                  ]}
                />
              )}
            />
          </div>
          <div>
            <label htmlFor="geo-source-version" className="block text-sm font-medium text-slate-700 mb-1">
              Phiên bản nguồn
            </label>
            <input
              id="geo-source-version"
              type="text"
              placeholder="VD: 2024-Q1"
              {...register('sourceVersion')}
              className={inputClass(Boolean(errors.sourceVersion))}
            />
            {errors.sourceVersion && (
              <p className="mt-1 text-xs text-red-500">{errors.sourceVersion.message}</p>
            )}
          </div>
        </div>

        {/* Ngày hiệu lực */}
        <div>
          <label htmlFor="geo-effective-from" className="block text-sm font-medium text-slate-700 mb-1">
            Hiệu lực từ
          </label>
          <input
            id="geo-effective-from"
            type="datetime-local"
            {...register('effectiveFromUtc')}
            className={inputClass(Boolean(errors.effectiveFromUtc))}
          />
          {errors.effectiveFromUtc && (
            <p className="mt-1 text-xs text-red-500">{errors.effectiveFromUtc.message}</p>
          )}
          <p className="mt-1 text-xs text-slate-400">
            Để trống nếu đơn vị có hiệu lực từ trước. Đổi tên sẽ tạo phiên bản lịch sử mới, không sửa bản ghi cũ.
          </p>
        </div>
      </form>
    </SideDrawer>
  );
};
