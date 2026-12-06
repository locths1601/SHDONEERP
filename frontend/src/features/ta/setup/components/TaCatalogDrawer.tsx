import React, { useEffect, useMemo, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useIsFetching } from '@tanstack/react-query';
import { Button, Input, Select, SideDrawer } from '@/components/common';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { FIELD_HELP, FIELD_LABEL, FORM_GRID } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import type { TaCatalogDef } from '../catalogs';
import {
  GROUP_WIDE_SCOPE,
  useDrawerInitialFocus,
  asTaApiError,
  TaScopeBadge,
  TaMutationBanner,
  FormSection,
  fieldId,
  selectValue,
  type TaFormValues,
} from '../../shared';
import { TA_SETUP_QUERY_KEY, useSaveTaSetupItem } from '../hooks/useTaSetup';
import type { TaAnyCatalogItem } from '../types';

interface TaCatalogDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  catalog: TaCatalogDef;
  item: TaAnyCatalogItem | null;
  /** Tạo mới từ một mục có sẵn ("Sao chép"): form lấy giá trị của mục này, Mã để trống, Tên thêm hậu tố. Bỏ qua khi `item` có giá trị. */
  copyFrom?: TaAnyCatalogItem | null;
  legalEntities: LegalEntityLookupDto[];
  /** Phạm vi mặc định khi tạo mới (theo bộ lọc đang chọn); undefined = dùng chung tập đoàn. */
  defaultLegalEntityId?: string;
}

const CODE_PATTERN = /^[A-Za-z0-9_.-]+$/;

/** Lỗi backend gắn vào nhóm khoảng thời gian của ca (hiển thị trong bộ soạn khoảng thay vì banner). */
const PERIOD_ERROR_CODES = new Set([
  'TA_PERIOD_OVERLAP',
  'TA_INVALID_PERIOD_RANGE',
  'TA_BREAK_PERIOD_FLAGS',
  'TA_OT_PERIOD_FLAGS',
  'TA_AUTO_OT_WITHOUT_INDEX',
  'TA_SHIFT_NO_WORKING_PERIOD',
  'TA_SHIFT_PERIODS_REQUIRED',
  'TA_OT_SCALE_REQUIRED',
  'OT_INDEX_NOT_IN_SCALE',
]);

const COPY_NAME_SUFFIX = ' (bản sao)';

const buildDefaults = (
  catalog: TaCatalogDef,
  item: TaAnyCatalogItem | null,
  scope: string,
  copyFrom: TaAnyCatalogItem | null = null
): TaFormValues => {
  if (!item && copyFrom) {
    // Sao chép: giữ phạm vi + các trường riêng của mục nguồn; Mã phải nhập lại, Tên gắn hậu tố để phân biệt.
    return {
      code: '',
      name: `${copyFrom.name}${COPY_NAME_SUFFIX}`,
      legalEntityId: copyFrom.legalEntityId ?? GROUP_WIDE_SCOPE,
      ...catalog.defaults(copyFrom),
    };
  }
  return {
    code: item?.code ?? '',
    name: item?.name ?? '',
    legalEntityId: item ? item.legalEntityId ?? GROUP_WIDE_SCOPE : scope,
    ...catalog.defaults(item),
  };
};

/**
 * Ngăn kéo tạo / sửa một mục thiết lập TA: Mã + Tên + Phạm vi (bất biến sau khi tạo) và khối trường riêng của danh mục.
 */
export const TaCatalogDrawer: React.FC<TaCatalogDrawerProps> = ({
  isOpen,
  onClose,
  catalog,
  item,
  copyFrom = null,
  legalEntities,
  defaultLegalEntityId,
}) => {
  const isEditing = Boolean(item);
  const saveMutation = useSaveTaSetupItem(catalog.key);
  const isListFetching = useIsFetching({ queryKey: TA_SETUP_QUERY_KEY }) > 0;
  const initialScope = defaultLegalEntityId ?? GROUP_WIDE_SCOPE;
  // Phiên bản bản ghi lúc nạp form. `item` là bản "sống" (lấy theo danh sách mới nhất) nên KHÔNG đọc
  // rowVersion từ nó khi lưu: sau 409 danh sách tự tải lại, đọc trực tiếp sẽ ghi đè dữ liệu người khác
  // mà người dùng chưa xem. Chỉ cập nhật khi mở form hoặc bấm "Tải lại mới nhất".
  const rowVersionRef = useRef<string | null>(item?.rowVersionBase64 ?? null);

  const form = useForm<TaFormValues>({ defaultValues: buildDefaults(catalog, item, initialScope) });
  const {
    control,
    register,
    handleSubmit,
    reset,
    watch,
    setError,
    formState: { errors, isDirty },
  } = form;

  useEffect(() => {
    if (isOpen) {
      saveMutation.reset();
      rowVersionRef.current = item?.rowVersionBase64 ?? null;
      reset(buildDefaults(catalog, item, initialScope, copyFrom));
    }
  }, [isOpen, item?.id, copyFrom?.id, catalog.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ô đầu tiên nhập được: Mã khi tạo mới, Tên khi sửa (Mã bị khoá).
  useDrawerInitialFocus(isOpen, `#${fieldId(catalog.key, isEditing ? 'name' : 'code')}`, item?.id ?? copyFrom?.id);

  const selectedScope = (watch('legalEntityId') as string) || GROUP_WIDE_SCOPE;
  const scopeLegalEntityId = isEditing ? item?.legalEntityId ?? null : selectedScope === GROUP_WIDE_SCOPE ? null : selectedScope;

  const scopeOptions = useMemo(
    () => [
      { value: GROUP_WIDE_SCOPE, label: 'Dùng chung tập đoàn' },
      ...legalEntities.map((le) => ({ value: le.id, label: `Riêng: ${le.name}` })),
    ],
    [legalEntities]
  );

  const onSubmit = async (values: TaFormValues) => {
    const crossErrors = catalog.validate?.(values) ?? {};
    const keys = Object.keys(crossErrors).filter((k) => crossErrors[k]);
    if (keys.length > 0) {
      keys.forEach((key) => setError(key, { type: 'manual', message: crossErrors[key] }));
      return;
    }

    const payload: Record<string, unknown> = {
      name: String(values.name).trim(),
      ...catalog.toPayload(values),
    };
    if (isEditing) {
      payload.rowVersionBase64 = rowVersionRef.current ?? '';
    } else {
      payload.code = String(values.code).trim().toUpperCase();
      payload.legalEntityId = scopeLegalEntityId;
    }

    try {
      await saveMutation.mutateAsync({ id: item?.id, payload });
      onClose();
    } catch (err) {
      const e = asTaApiError(err);
      if (e.code === 'DUPLICATE_CODE') setError('code', { type: 'server', message: e.message }, { shouldFocus: true });
      // Lỗi khác (409, phạm vi, khoảng ca…) giữ ngăn kéo mở và hiển thị trong form.
    }
  };

  const serverError = saveMutation.error ? asTaApiError(saveMutation.error) : null;
  const periodServerError =
    serverError?.code && PERIOD_ERROR_CODES.has(serverError.code) && catalog.key === 'shifts' ? serverError.message : undefined;
  const bannerError = serverError && serverError.code !== 'DUPLICATE_CODE' && !periodServerError ? saveMutation.error : null;
  const isSubmitting = saveMutation.isPending;
  const Section = catalog.Section;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      title={isEditing ? `Sửa: ${item?.name}` : catalog.createLabel}
      subtitle={catalog.label}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button onClick={handleSubmit(onSubmit)} isLoading={isSubmitting}>
            {isEditing ? 'Lưu thay đổi' : 'Tạo mới'}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <TaMutationBanner
          error={bannerError}
          isReloading={isListFetching}
          onReloadLatest={
            isEditing
              ? () => {
                  saveMutation.reset();
                  rowVersionRef.current = item?.rowVersionBase64 ?? null;
                  reset(buildDefaults(catalog, item, initialScope));
                }
              : undefined
          }
        />

        <FormSection title="Thông tin chung">
          <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)]')}>
            <Input
              id={fieldId(catalog.key, 'code')}
              label="Mã"
              required
              disabled={isEditing}
              placeholder={`VD: ${catalog.codeExample}`}
              className="uppercase"
              error={errors.code?.message as string | undefined}
              helperText={isEditing ? 'Mã không đổi được sau khi tạo.' : 'Chữ không dấu, số, "_", "-" hoặc ".".'}
              {...register('code', {
                required: 'Mã không được để trống.',
                maxLength: { value: 50, message: 'Mã tối đa 50 ký tự.' },
                pattern: { value: CODE_PATTERN, message: 'Mã chỉ gồm chữ không dấu, số, "_", "-" hoặc ".".' },
              })}
            />
            <Input
              id={fieldId(catalog.key, 'name')}
              label="Tên hiển thị"
              required
              error={errors.name?.message as string | undefined}
              {...register('name', {
                required: 'Tên không được để trống.',
                maxLength: { value: 200, message: 'Tên tối đa 200 ký tự.' },
              })}
            />
          </div>

          {isEditing ? (
            <div>
              <span className={FIELD_LABEL}>Phạm vi áp dụng</span>
              <TaScopeBadge legalEntityId={item?.legalEntityId} legalEntityName={item?.legalEntityName} size="md" />
              <p className={FIELD_HELP}>Phạm vi không đổi được sau khi tạo.</p>
            </div>
          ) : (
            <Controller
              name="legalEntityId"
              control={control}
              render={({ field }) => (
                <Select
                  id={fieldId(catalog.key, 'scope')}
                  label="Phạm vi áp dụng"
                  options={scopeOptions}
                  value={(field.value as string) || GROUP_WIDE_SCOPE}
                  onChange={(v: unknown) => field.onChange(selectValue(v) || GROUP_WIDE_SCOPE)}
                  isClearable={false}
                  searchable={scopeOptions.length > 8}
                  helperText="Mục dùng chung hiển thị cho mọi pháp nhân. Mục riêng chỉ tham chiếu được mục dùng chung hoặc cùng pháp nhân."
                />
              )}
            />
          )}
        </FormSection>

        <Section form={form} scopeLegalEntityId={scopeLegalEntityId} isOpen={isOpen} item={item ?? copyFrom} periodServerError={periodServerError} />
      </form>
    </SideDrawer>
  );
};
