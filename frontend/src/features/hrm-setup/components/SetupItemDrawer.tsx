import React, { useEffect, useMemo, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Button, Input, Select, SideDrawer, Switch, Textarea } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { useActiveLookupItems, useSaveHrmSetupItem } from '../hooks/useHrmSetup';
import { GROUP_WIDE_SCOPE } from '../constants';
import type { HrmSetupCatalogDef, HrmSetupFieldDef, HrmSetupItem } from '../types';

interface SetupItemDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  catalog: HrmSetupCatalogDef;
  item: HrmSetupItem | null;
  legalEntities: LegalEntityLookupDto[];
  /** Phạm vi mặc định khi tạo mới (theo bộ lọc đang chọn); undefined = dùng chung tập đoàn. */
  defaultLegalEntityId?: string;
  nextSortOrder: number;
}

type FormValues = Record<string, unknown> & {
  code: string;
  name: string;
  description: string;
  sortOrder: number;
  legalEntityId: string;
};

const CODE_PATTERN = /^[A-Za-z0-9_-]+$/;
const LEGAL_TBD_HELPER = 'TBD — chờ Pháp chế xác nhận; hiện chỉ dùng để cảnh báo, chưa chặn cứng.';

const fieldId = (catalogKey: string, key: string) => `hrm-setup-${catalogKey}-${key}`;

const buildDefaults = (catalog: HrmSetupCatalogDef, item: HrmSetupItem | null, legalEntityId: string, nextSortOrder: number): FormValues => {
  const values: FormValues = {
    code: item?.code ?? '',
    name: item?.name ?? '',
    description: item?.description ?? '',
    sortOrder: item?.sortOrder ?? nextSortOrder,
    legalEntityId: item ? item.legalEntityId ?? GROUP_WIDE_SCOPE : legalEntityId,
  };
  for (const field of catalog.fields) {
    const current = item?.[field.key];
    values[field.key] = current === undefined ? field.defaultValue : current ?? (field.type === 'text' ? '' : null);
  }
  return values;
};

const toNumberOrNull = (value: unknown) => {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const fieldLabel = (field: HrmSetupFieldDef) =>
  `${field.label}${field.required ? ' *' : ''}${field.pendingLegalConfirmation ? ' (TBD)' : ''}`;

const fieldHelper = (field: HrmSetupFieldDef) =>
  [field.helper, field.pendingLegalConfirmation ? LEGAL_TBD_HELPER : undefined].filter(Boolean).join(' ') || undefined;

export const SetupItemDrawer: React.FC<SetupItemDrawerProps> = ({
  isOpen,
  onClose,
  catalog,
  item,
  legalEntities,
  defaultLegalEntityId,
  nextSortOrder,
}) => {
  const isEditing = Boolean(item);
  const saveMutation = useSaveHrmSetupItem(catalog.key);
  // Mỗi danh mục hiện có tối đa một trường 'lookup'
  const lookupField = catalog.fields.find((f) => f.type === 'lookup');
  const { data: lookupItems = [] } = useActiveLookupItems(lookupField?.lookupCatalog, isOpen && Boolean(lookupField));
  const initialScope = defaultLegalEntityId ?? GROUP_WIDE_SCOPE;
  // Phiên bản bản ghi lúc nạp form. `item` là bản "sống" (lấy theo danh sách mới nhất) nên KHÔNG đọc
  // rowVersion từ nó khi lưu: sau 409 danh sách tự tải lại, đọc trực tiếp sẽ ghi đè dữ liệu người khác
  // mà người dùng chưa xem. Chỉ cập nhật khi mở form hoặc bấm "Tải lại mới nhất".
  const rowVersionRef = useRef<string | null>(item?.rowVersionBase64 ?? null);

  const {
    control,
    register,
    handleSubmit,
    reset,
    watch,
    setError,
    clearErrors,
    formState: { errors, isDirty },
  } = useForm<FormValues>({
    defaultValues: buildDefaults(catalog, item, initialScope, nextSortOrder),
  });

  useEffect(() => {
    if (isOpen) {
      saveMutation.reset();
      rowVersionRef.current = item?.rowVersionBase64 ?? null;
      reset(buildDefaults(catalog, item, initialScope, nextSortOrder));
    }
  }, [isOpen, item?.id, catalog.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const values = watch();
  const selectedScope = (values.legalEntityId as string) || GROUP_WIDE_SCOPE;
  const selectedLegalEntityId = selectedScope === GROUP_WIDE_SCOPE ? null : selectedScope;

  const scopeOptions = useMemo(
    () => [
      { value: GROUP_WIDE_SCOPE, label: 'Dùng chung tập đoàn' },
      ...legalEntities.map((le) => ({ value: le.id, label: `Riêng: ${le.name}` })),
    ],
    [legalEntities]
  );

  // Mục tham chiếu hợp lệ: mục chung, hoặc mục của cùng pháp nhân (vd. lý do ↔ nhóm lý do, chức danh ↔ nhóm chức danh).
  const lookupOptions = useMemo(() => {
    const scopeId = isEditing ? item?.legalEntityId ?? null : selectedLegalEntityId;
    const options = lookupItems
      .filter((g) => !g.legalEntityId || g.legalEntityId === scopeId)
      .map((g) => ({ value: g.id, label: `${g.name}${g.legalEntityId ? ' (riêng)' : ''}` }));
    return lookupField && !lookupField.required ? [{ value: '', label: lookupField.emptyLabel ?? '— Không chọn —' }, ...options] : options;
  }, [lookupItems, selectedLegalEntityId, isEditing, item, lookupField]);

  const onSubmit = async (form: FormValues) => {
    const crossErrors = catalog.validate?.(form) ?? {};
    const crossKeys = Object.keys(crossErrors);
    if (crossKeys.length > 0) {
      crossKeys.forEach((key) => setError(key as any, { type: 'manual', message: crossErrors[key] }));
      return;
    }

    const payload: Record<string, unknown> = {
      name: String(form.name).trim(),
      description: String(form.description ?? '').trim() || null,
      sortOrder: toNumberOrNull(form.sortOrder) ?? 0,
    };
    for (const field of catalog.fields) {
      const visible = field.visibleWhen ? field.visibleWhen(form) : true;
      const raw = form[field.key];
      if (field.type === 'number') payload[field.key] = visible ? toNumberOrNull(raw) : null;
      else if (field.type === 'boolean') payload[field.key] = Boolean(raw);
      else if (field.type === 'text') payload[field.key] = String(raw ?? '').trim() || null;
      else payload[field.key] = raw || null;
    }

    if (isEditing && item) {
      payload.rowVersionBase64 = rowVersionRef.current ?? '';
    } else {
      payload.code = String(form.code).trim().toUpperCase();
      if (catalog.scoped) payload.legalEntityId = selectedLegalEntityId;
    }

    try {
      await saveMutation.mutateAsync({ id: item?.id, payload });
      onClose();
    } catch (err: any) {
      if (err?.code === 'DUPLICATE_CODE') setError('code', { type: 'server', message: err.message });
      else if (err?.code === 'RANGE_OVERLAP') {
        const firstRangeField = catalog.fields.find((f) => f.type === 'number');
        if (firstRangeField) setError(firstRangeField.key as any, { type: 'server', message: err.message });
      }
      // Lỗi 409 Conflict giữ nguyên ngăn kéo để người dùng xem cảnh báo và bấm "Tải lại mới nhất" (Rule 25 & Rule 50)
    }
  };

  const renderField = (field: HrmSetupFieldDef) => {
    if (field.visibleWhen && !field.visibleWhen(values)) return null;
    const error = errors[field.key]?.message as string | undefined;
    const id = fieldId(catalog.key, field.key);

    if (field.type === 'boolean') {
      return (
        <Controller
          key={field.key}
          name={field.key}
          control={control}
          render={({ field: f }) => (
            <div className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-700">
              <label htmlFor={id} className="min-w-0 cursor-pointer">
                <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{fieldLabel(field)}</span>
                {field.helper && <span className="mt-0.5 block text-xs text-slate-500">{field.helper}</span>}
                {error && <span className="mt-0.5 block text-xs text-red-600">{error}</span>}
              </label>
              <Switch
                id={id}
                aria-label={field.label}
                checked={Boolean(f.value)}
                onCheckedChange={(checked) => {
                  f.onChange(checked);
                  // Lỗi chéo (vd. HĐ thử việc phải có thời hạn) được tính lại khi gửi.
                  clearErrors(field.key as any);
                }}
              />
            </div>
          )}
        />
      );
    }

    if (field.type === 'select' || field.type === 'lookup') {
      const options = field.type === 'lookup' ? lookupOptions : field.options ?? [];
      return (
        <Controller
          key={field.key}
          name={field.key}
          control={control}
          rules={{ required: field.required ? `${field.label} không được để trống.` : false }}
          render={({ field: f }) => (
            <Select
              id={id}
              label={fieldLabel(field)}
              options={options}
              value={(f.value as string) ?? ''}
              onChange={(v: any) => f.onChange(String(v?.target?.value ?? v ?? ''))}
              error={error}
              helperText={fieldHelper(field)}
              searchable={options.length > 8}
            />
          )}
        />
      );
    }

    return (
      <Input
        key={field.key}
        id={id}
        label={fieldLabel(field)}
        type={field.type === 'number' ? 'number' : 'text'}
        min={field.min}
        max={field.max}
        error={error}
        helperText={fieldHelper(field)}
        {...register(field.key, {
          required: field.required ? `${field.label} không được để trống.` : false,
          ...(field.type === 'number' && field.min !== undefined
            ? { min: { value: field.min, message: `${field.label} tối thiểu ${field.min}.` } }
            : {}),
          ...(field.type === 'number' && field.max !== undefined
            ? { max: { value: field.max, message: `${field.label} tối đa ${field.max}.` } }
            : {}),
        })}
      />
    );
  };

  const isSubmitting = saveMutation.isPending;
  const scopeLabel = item
    ? item.legalEntityId
      ? `Riêng: ${item.legalEntityName ?? 'pháp nhân'}`
      : 'Dùng chung tập đoàn'
    : undefined;

  const bannerError =
    saveMutation.error && !['DUPLICATE_CODE', 'RANGE_OVERLAP'].includes((saveMutation.error as any)?.code)
      ? saveMutation.error
      : null;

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
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <MutationErrorBanner
          error={bannerError}
          onReloadLatest={
            isEditing
              ? () => {
                  saveMutation.reset();
                  rowVersionRef.current = item?.rowVersionBase64 ?? null;
                  reset(buildDefaults(catalog, item, initialScope, nextSortOrder));
                }
              : undefined
          }
        />
        {item?.isSystem && (
          <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800 ring-1 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900">
            Mục hệ thống: được đổi tên và thuộc tính, nhưng không được ngừng sử dụng vì nghiệp vụ hệ thống phụ thuộc vào mã này.
          </p>
        )}

        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-[1fr_120px]">
          <Input
            id={fieldId(catalog.key, 'code')}
            label="Mã *"
            disabled={isEditing}
            placeholder={`VD: ${catalog.codeExample}`}
            className="uppercase"
            error={errors.code?.message as string | undefined}
            helperText={isEditing ? 'Mã không đổi được sau khi tạo.' : 'Chữ không dấu, số, "_" hoặc "-".'}
            {...register('code', {
              required: 'Mã không được để trống.',
              maxLength: { value: 50, message: 'Mã tối đa 50 ký tự.' },
              pattern: { value: CODE_PATTERN, message: 'Mã chỉ gồm chữ không dấu, số, "_" hoặc "-".' },
            })}
          />
          <Input
            id={fieldId(catalog.key, 'sortOrder')}
            label="Thứ tự"
            type="number"
            min={0}
            error={errors.sortOrder?.message as string | undefined}
            {...register('sortOrder', { min: { value: 0, message: 'Không được âm.' } })}
          />
        </div>

        <Input
          id={fieldId(catalog.key, 'name')}
          label="Tên hiển thị *"
          error={errors.name?.message as string | undefined}
          {...register('name', {
            required: 'Tên không được để trống.',
            maxLength: { value: 200, message: 'Tên tối đa 200 ký tự.' },
          })}
        />

        {catalog.scoped &&
          (isEditing ? (
            <Input
              id={fieldId(catalog.key, 'scope')}
              label="Phạm vi áp dụng"
              value={scopeLabel}
              disabled
              readOnly
              helperText="Phạm vi không đổi được sau khi tạo."
            />
          ) : (
            <Controller
              name="legalEntityId"
              control={control}
              render={({ field: f }) => (
                <Select
                  id={fieldId(catalog.key, 'scope')}
                  label="Phạm vi áp dụng"
                  options={scopeOptions}
                  value={(f.value as string) || GROUP_WIDE_SCOPE}
                  onChange={(v: any) => f.onChange(String(v?.target?.value ?? v ?? '') || GROUP_WIDE_SCOPE)}
                  isClearable={false}
                  helperText="Mục dùng chung hiển thị cho mọi pháp nhân và cần quyền quản trị toàn tập đoàn. Mục riêng chỉ hiển thị cho pháp nhân đó."
                />
              )}
            />
          ))}

        {catalog.fields.map(renderField)}

        <Textarea
          id={fieldId(catalog.key, 'description')}
          label="Mô tả"
          rows={3}
          error={errors.description?.message as string | undefined}
          {...register('description', { maxLength: { value: 500, message: 'Mô tả tối đa 500 ký tự.' } })}
        />
      </form>
    </SideDrawer>
  );
};
