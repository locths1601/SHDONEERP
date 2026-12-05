import React from 'react';
import { Controller, type Control, type FieldValues, type Path, type UseFormReturn } from 'react-hook-form';
import { Input, Select, Switch } from '@/components/common';
import type { SelectOption } from '@/components/common';
import { FIELD_ERROR, FIELD_HELP, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';

/** Giá trị form của mọi danh mục: trường chung + trường riêng (kiểu lỏng vì mỗi danh mục một bộ trường). */
export type TaFormValues = {
  code: string;
  name: string;
  legalEntityId: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mỗi danh mục một bộ trường riêng, kiểm tra tại catalogs.tsx
} & Record<string, any>;

export type TaForm = UseFormReturn<TaFormValues>;

/** Props chung của các khối trường riêng từng danh mục trong ngăn kéo. */
export interface CatalogSectionProps<TItem = unknown> {
  form: TaForm;
  /** Pháp nhân của mục (null = dùng chung) — dùng lọc lựa chọn tham chiếu cùng phạm vi. */
  scopeLegalEntityId: string | null;
  isOpen: boolean;
  /** Mục đang sửa (để giữ lựa chọn hiện tại dù đã ngừng dùng). */
  item: TItem | null;
}

export const toNumberOrNull = (value: unknown): number | null => {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

export const toInt = (value: unknown, fallback = 0): number => {
  const n = toNumberOrNull(value);
  return n === null ? fallback : Math.trunc(n);
};

export const fieldId = (scope: string, key: string) => `ta-${scope}-${key}`;

/**
 * Giá trị chuỗi từ `onChange` của `Select` dùng chung (nhận cả chuỗi lẫn sự kiện kiểu `{ target: { value } }`).
 */
export const selectValue = (v: unknown): string => {
  const target = (v as { target?: { value?: unknown } } | null | undefined)?.target;
  return String(target?.value ?? v ?? '');
};

/** Lưới 1 → 2 (→ 3) cột dùng `FORM_GRID` (ngang 16px, dọc 12px — Rule 20 mục 4). */
export const formGrid = (cols: 2 | 3 = 2) =>
  cn(FORM_GRID, 'grid-cols-1', cols === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2');

interface NumberFieldProps {
  form: TaForm;
  name: string;
  label: string;
  min?: number;
  max?: number;
  step?: number | string;
  required?: boolean;
  helperText?: string;
  suffix?: React.ReactNode;
  idScope: string;
}

/** Ô số nguyên/thập phân đăng ký với react-hook-form, kèm kiểm tra min/max như SetupItemDrawer. */
export function NumberField({ form, name, label, min, max, step, required, helperText, suffix, idScope }: NumberFieldProps) {
  const error = form.formState.errors[name]?.message as string | undefined;
  return (
    <Input
      id={fieldId(idScope, name)}
      label={label}
      required={required}
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      error={error}
      helperText={helperText}
      suffix={suffix}
      {...form.register(name, {
        required: required ? `${label} không được để trống.` : false,
        ...(min !== undefined ? { min: { value: min, message: `${label} tối thiểu ${min}.` } } : {}),
        ...(max !== undefined ? { max: { value: max, message: `${label} tối đa ${max}.` } } : {}),
      })}
    />
  );
}

interface SwitchRowProps<T extends FieldValues> {
  control: Control<T>;
  name: Path<T>;
  label: string;
  helper?: string;
  disabled?: boolean;
  idScope: string;
  onChanged?: (checked: boolean) => void;
  className?: string;
}

/** Hàng bật/tắt có nhãn + mô tả (giống trường boolean của SetupItemDrawer). */
export function SwitchRow<T extends FieldValues>({ control, name, label, helper, disabled, idScope, onChanged, className }: SwitchRowProps<T>) {
  const id = fieldId(idScope, String(name));
  const helpId = helper ? `${id}-help` : undefined;
  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <div
          className={cn(
            'flex items-start justify-between gap-4 rounded-md border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60',
            disabled && 'opacity-70',
            className
          )}
        >
          <label htmlFor={id} className={cn('min-w-0', disabled ? 'cursor-not-allowed' : 'cursor-pointer')}>
            <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{label}</span>
            {helper && (
              <span id={helpId} className={cn(FIELD_HELP, '!mt-0.5 block')}>
                {helper}
              </span>
            )}
          </label>
          <Switch
            id={id}
            aria-label={label}
            aria-describedby={helpId}
            checked={Boolean(field.value)}
            disabled={disabled}
            onCheckedChange={(checked) => {
              field.onChange(checked);
              onChanged?.(checked);
            }}
          />
        </div>
      )}
    />
  );
}

interface SelectFieldProps {
  form: TaForm;
  name: string;
  label: string;
  options: SelectOption[];
  required?: boolean;
  helperText?: string;
  placeholder?: string;
  disabled?: boolean;
  idScope: string;
  onChanged?: (value: string) => void;
}

export function SelectField({ form, name, label, options, required, helperText, placeholder, disabled, idScope, onChanged }: SelectFieldProps) {
  const error = form.formState.errors[name]?.message as string | undefined;
  return (
    <Controller
      name={name}
      control={form.control}
      rules={{ required: required ? `${label} không được để trống.` : false }}
      render={({ field }) => (
        <Select
          id={fieldId(idScope, name)}
          label={label}
          required={required}
          options={options}
          value={(field.value as string) ?? ''}
          onChange={(v: unknown) => {
            const next = selectValue(v);
            field.onChange(next);
            onChanged?.(next);
          }}
          error={error}
          helperText={helperText}
          placeholder={placeholder}
          disabled={disabled}
          isClearable={false}
          searchable={options.length > 8}
        />
      )}
    />
  );
}

/** Tiêu đề nhóm trường trong ngăn kéo. */
export function SectionTitle({ children, hint, id }: { children: React.ReactNode; hint?: React.ReactNode; id?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h3 id={id} className="shrink-0 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
        {children}
      </h3>
      {hint && (
        <span className="min-w-0 truncate text-xs text-slate-500 dark:text-slate-400" title={typeof hint === 'string' ? hint : undefined}>
          {hint}
        </span>
      )}
    </div>
  );
}

/**
 * Thẻ nhóm trường trong ngăn kéo: `FORM_SECTION` (đệm 16px, các phần tử cách nhau 12px) + tiêu đề tuỳ chọn.
 */
export function FormSection({
  title,
  hint,
  children,
  className,
  ariaLabel,
}: {
  title?: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  const headingId = React.useId();
  return (
    <section className={cn(FORM_SECTION, className)} aria-labelledby={title ? headingId : undefined} aria-label={title ? undefined : ariaLabel}>
      {title && (
        <SectionTitle id={headingId} hint={hint}>
          {title}
        </SectionTitle>
      )}
      {children}
    </section>
  );
}

/** Thông báo lỗi chung của một nhóm trường (vd. danh sách dòng). */
export function InlineError({ children, id }: { children?: React.ReactNode; id?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className={cn(FIELD_ERROR, '!mt-0 rounded-md bg-rose-50 px-2.5 py-1.5 ring-1 ring-rose-200 dark:bg-rose-950/40 dark:ring-rose-900')}>
      {children}
    </p>
  );
}

/** Lọc mục tham chiếu hợp lệ: mục dùng chung hoặc cùng pháp nhân với mục đang khai báo. */
export function sameScope<T extends { legalEntityId: string | null }>(items: T[], scopeLegalEntityId: string | null): T[] {
  return items.filter((x) => !x.legalEntityId || x.legalEntityId === scopeLegalEntityId);
}

export const refLabel = (x: { code: string; name: string; legalEntityId: string | null }) =>
  `${x.code} — ${x.name}${x.legalEntityId ? ' (riêng)' : ''}`;
