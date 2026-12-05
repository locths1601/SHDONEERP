import { useEffect, useId, useState } from 'react';
import { cn } from '@/lib/utils';
import {
  CONTROL_FOCUS,
  CONTROL_HEIGHT,
  CONTROL_RADIUS,
  CONTROL_TEXT,
  FIELD_ERROR,
  FIELD_HELP,
  FIELD_LABEL,
  type ControlSize,
} from '@/lib/controlSize';

export interface MoneyInputProps {
  id?: string;
  value: number | null;
  onChange: (value: number | null) => void;
  label?: string;
  required?: boolean;
  error?: string;
  helperText?: string;
  /** Accessible name when no visible `<label htmlFor>` points at this input. */
  ariaLabel?: string;
  disabled?: boolean;
  placeholder?: string;
  size?: ControlSize;
  currencySuffix?: string;
  className?: string;
}

/**
 * Ô nhập số tiền VNĐ: hiển thị phân cách hàng nghìn theo vi-VN, giá trị trả về là số nguyên.
 * Ô trống trả về `null` (chưa thiết lập) — khác với 0 (giá trị hợp lệ).
 */
export function MoneyInput({
  id,
  value,
  onChange,
  label,
  required,
  error,
  helperText,
  ariaLabel,
  disabled,
  placeholder = '—',
  size = 'md',
  currencySuffix,
  className,
}: MoneyInputProps) {
  const autoId = useId();
  const inputId = id || autoId;
  const descId = error ? `${inputId}-err` : helperText ? `${inputId}-help` : undefined;
  const format = (v: number | null) => (v == null ? '' : v.toLocaleString('vi-VN'));
  const [text, setText] = useState(format(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(format(value));
  }, [value, focused]);

  const inputEl = (
    <div className="relative w-full">
      <input
        id={inputId}
        aria-label={label ? undefined : ariaLabel}
        aria-invalid={error ? true : undefined}
        aria-describedby={descId}
        inputMode="numeric"
        autoComplete="off"
        disabled={disabled}
        value={text}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          setText(e.target.value);
          const digits = e.target.value.replace(/\D/g, '');
          onChange(digits === '' ? null : Number(digits));
        }}
        className={cn(
          'w-full border bg-white text-right tabular-nums text-slate-900 outline-none transition-all shadow-2xs',
          CONTROL_HEIGHT[size],
          CONTROL_TEXT[size],
          CONTROL_RADIUS,
          error
            ? 'border-rose-500 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
            : cn('border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600', CONTROL_FOCUS),
          'placeholder:text-slate-400 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500',
          'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-transparent disabled:text-slate-700 dark:disabled:bg-transparent dark:disabled:text-slate-300 disabled:shadow-none',
          currencySuffix && 'pr-9',
          className
        )}
      />
      {currencySuffix && !disabled && (
        <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-xs font-medium text-slate-400">
          {currencySuffix}
        </span>
      )}
    </div>
  );

  if (!label && !error && !helperText) return inputEl;

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className={FIELD_LABEL}>
          {label} {required && <span className="text-rose-500" aria-hidden="true">*</span>}
        </label>
      )}
      {inputEl}
      {error ? (
        <p id={descId} className={FIELD_ERROR}>{error}</p>
      ) : helperText ? (
        <p id={descId} className={FIELD_HELP}>{helperText}</p>
      ) : null}
    </div>
  );
}
