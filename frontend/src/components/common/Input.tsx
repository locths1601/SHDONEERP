import React, { useEffect, useId, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { CustomSelect, SelectOption } from './CustomSelect';
import { DatePicker, DateTimePicker, type DatePickerProps } from './DatePicker';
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
import { cn } from '@/lib/utils';

export { DatePicker, DateTimePicker, type DatePickerProps };

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  icon?: React.ReactNode;
  /** Đơn vị / nội dung đặt ở cuối ô (vd. "tháng", "%", "đ"). */
  suffix?: React.ReactNode;
  /** Thang kích thước đồng bộ với nút (xs 28 · sm 32 · md 36 · lg 40). */
  controlSize?: ControlSize;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input({
  label,
  error,
  helperText,
  icon,
  suffix,
  controlSize = 'md',
  className = '',
  id,
  type,
  step,
  onWheel,
  ...props
}, ref) {
  const autoId = useId();
  const inputId = id || (label ? `${label.toLowerCase().replace(/\s+/g, '-')}-${autoId}` : autoId);
  const descId = error ? `${inputId}-err` : helperText ? `${inputId}-help` : undefined;
  const isNumber = type === 'number';

  if (type === 'date' || type === 'datetime-local') {
    const handleDateChange = (val: string, ev?: React.ChangeEvent<HTMLInputElement>) => {
      if (!props.onChange) return;
      const syntheticEvent = ev || ({
        target: { value: val, name: props.name || '' },
        currentTarget: { value: val, name: props.name || '' },
      } as unknown as React.ChangeEvent<HTMLInputElement>);
      (props.onChange as any)(syntheticEvent);
    };

    return (
      <DatePicker
        id={id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined)}
        name={props.name}
        label={label}
        error={error}
        helperText={helperText}
        value={props.value as any}
        onChange={handleDateChange}
        placeholder={props.placeholder}
        disabled={props.disabled}
        required={props.required}
        size={controlSize === 'xs' ? 'sm' : controlSize}
        className={className}
        showTime={type === 'datetime-local'}
      />
    );
  }

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className={FIELD_LABEL}>
          {label} {props.required && <span className="text-rose-500" aria-hidden="true">*</span>}
        </label>
      )}
      <div className="relative">
        {icon && (
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
            {icon}
          </div>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={descId}
          type={type ?? 'text'}
          // Ô số: mặc định step="any" để không chặn submit với số lẻ (trước đây ô này là text, nhận mọi giá trị).
          step={step ?? (isNumber ? 'any' : undefined)}
          // Ô số: lăn chuột khi đang focus sẽ đổi giá trị ngoài ý muốn (vd cuộn trong modal) — bỏ focus thay vì đổi số.
          onWheel={onWheel ?? (isNumber ? (e) => e.currentTarget.blur() : undefined)}
          className={cn(
            'w-full bg-white dark:bg-slate-800/90 border transition-all outline-none',
            CONTROL_HEIGHT[controlSize],
            CONTROL_TEXT[controlSize],
            CONTROL_RADIUS,
            error
              ? 'border-rose-500 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
              : cn('border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 shadow-2xs', CONTROL_FOCUS),
            'text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500',
            'disabled:cursor-not-allowed disabled:opacity-65 disabled:bg-slate-50 dark:disabled:bg-slate-900/60',
            'read-only:bg-slate-50/80 dark:read-only:bg-slate-900/50',
            isNumber && 'tabular-nums',
            icon && 'pl-9',
            suffix && 'pr-12',
            className
          )}
          {...props}
        />
        {suffix && (
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-xs text-slate-500 dark:text-slate-400">
            {suffix}
          </div>
        )}
      </div>
      {error ? (
        <p id={descId} className={FIELD_ERROR}>{error}</p>
      ) : helperText ? (
        <p id={descId} className={FIELD_HELP}>{helperText}</p>
      ) : null}
    </div>
  );
});

export interface SearchInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'size'> {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  placeholder?: string;
  /** Mặc định `sm` (32px) — ô tìm kiếm thường nằm trên thanh công cụ của lưới (lib/controlSize.ts). */
  size?: 'sm' | 'md' | 'lg';
}

const SEARCH_SIZE = { sm: 'h-[26px] text-xs', md: 'h-[30px] text-[13px]', lg: 'h-[33px] text-[13px]' } as const;

export function SearchInput({
  value,
  onChange,
  onClear,
  placeholder = 'Tìm kiếm...',
  className = '',
  size = 'sm',
  onKeyDown,
  ...props
}: SearchInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  // Phím tắt `/` để nhảy nhanh vào ô tìm kiếm đầu tiên đang hiển thị trên trang (khi không gõ trong ô nhập khác).
  useEffect(() => {
    const handleSlash = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (document.querySelector('[role="dialog"], [data-radix-popper-content-wrapper]')) return;
      const firstVisible = Array.from(document.querySelectorAll<HTMLInputElement>('[data-erp-search-input]')).find(
        (el) => el.offsetParent !== null && !el.disabled
      );
      if (firstVisible && firstVisible === inputRef.current) {
        e.preventDefault();
        firstVisible.focus();
        firstVisible.select();
      }
    };
    window.addEventListener('keydown', handleSlash);
    return () => window.removeEventListener('keydown', handleSlash);
  }, []);

  return (
    <div className={cn('relative', className)}>
      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" aria-hidden="true" />
      <input
        ref={inputRef}
        data-erp-search-input=""
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
            if (value) {
              e.preventDefault();
              e.stopPropagation();
              onChange('');
              onClear?.();
            } else {
              e.currentTarget.blur();
            }
          }
          onKeyDown?.(e);
        }}
        placeholder={placeholder}
        aria-label={props['aria-label'] ?? placeholder}
        autoCorrect="off"
        spellCheck={false}
        className={cn(
          'w-full pl-8 pr-7 rounded-md',
          SEARCH_SIZE[size],
          'bg-white dark:bg-slate-800/90',
          'border border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600',
          'text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500',
          CONTROL_FOCUS,
          'outline-none transition-all shadow-2xs disabled:opacity-60 disabled:cursor-not-allowed'
        )}
        {...props}
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            onChange('');
            if (onClear) onClear();
            inputRef.current?.focus();
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-0.5 rounded transition-colors cursor-pointer"
          title="Xóa tìm kiếm (Esc)"
          aria-label="Xóa tìm kiếm"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      ) : (
        <kbd
          aria-hidden="true"
          className="hidden sm:inline-flex absolute right-2 top-1/2 -translate-y-1/2 items-center px-1.5 py-0.5 text-[10px] font-mono font-medium text-slate-400 bg-slate-100 dark:bg-slate-700/60 rounded border border-slate-200 dark:border-slate-600 pointer-events-none"
        >
          /
        </kbd>
      )}
    </div>
  );
}

export interface SelectProps {
  label?: string;
  error?: string;
  helperText?: string;
  options: SelectOption[];
  placeholder?: string;
  containerClassName?: string;
  className?: string;
  id?: string;
  name?: string;
  value?: string | number | null;
  defaultValue?: string | number;
  disabled?: boolean;
  required?: boolean;
  searchable?: boolean;
  isClearable?: boolean;
  size?: 'sm' | 'md' | 'lg';
  /** Nhận cả `register()` của react-hook-form (đối số đầu có `.target.value`). */
  onChange?: (val: any, event?: any) => unknown;
  onBlur?: (...args: any[]) => unknown;
  ref?: React.Ref<unknown>;
}

export function Select({
  label,
  error,
  helperText,
  options = [],
  placeholder,
  className = '',
  containerClassName,
  id,
  name,
  value,
  disabled = false,
  required = false,
  searchable,
  isClearable,
  size = 'md',
  onChange,
  ...props
}: SelectProps & Record<string, any>) {
  const isCustomWidth = className.includes('w-') || className.includes('max-w-');
  const defaultContainerClass = isCustomWidth ? '' : 'w-full';

  // Support both e.target.value and direct string value
  const handleChange = (newVal: string) => {
    if (!onChange) return;
    const eventOrString = new String(newVal) as any;
    eventOrString.target = { value: newVal, name: name || '' };
    eventOrString.currentTarget = { value: newVal, name: name || '' };
    eventOrString.value = newVal;

    const syntheticEvent = {
      target: { value: newVal, name: name || '' },
      currentTarget: { value: newVal, name: name || '' },
      value: newVal,
    } as unknown as React.ChangeEvent<HTMLSelectElement>;

    (onChange as any)(eventOrString, syntheticEvent);
  };

  return (
    <CustomSelect
      id={id}
      name={name}
      label={label}
      error={error}
      helperText={helperText}
      options={options}
      placeholder={placeholder}
      value={value !== undefined ? value : props.defaultValue}
      disabled={disabled}
      required={required}
      searchable={searchable}
      isClearable={isClearable}
      size={size}
      className={className}
      containerClassName={containerClassName ?? defaultContainerClass}
      onChange={handleChange}
    />
  );
}

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helperText?: string;
  showCharCount?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({
  label,
  error,
  helperText,
  showCharCount,
  className = '',
  maxLength,
  value,
  id,
  ...props
}, ref) {
  const autoId = useId();
  const textareaId = id || (label ? `${label.toLowerCase().replace(/\s+/g, '-')}-${autoId}` : autoId);
  const descId = error ? `${textareaId}-err` : helperText ? `${textareaId}-help` : undefined;
  const currentLength = typeof value === 'string' ? value.length : 0;

  return (
    <div className="w-full">
      {(label || (showCharCount && maxLength)) && (
        <div className="mb-1 flex items-center justify-between gap-2">
          {label && (
            <label htmlFor={textareaId} className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              {label} {props.required && <span className="text-rose-500" aria-hidden="true">*</span>}
            </label>
          )}
          {showCharCount && maxLength && (
            <span className="text-[11px] tabular-nums text-slate-400">
              {currentLength}/{maxLength}
            </span>
          )}
        </div>
      )}
      <textarea
        ref={ref}
        id={textareaId}
        aria-invalid={error ? true : undefined}
        aria-describedby={descId}
        maxLength={maxLength}
        value={value}
        className={cn(
          'w-full px-3 py-2 text-sm rounded-md resize-y',
          'bg-white dark:bg-slate-800/90',
          error
            ? 'border border-rose-500 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
            : cn('border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 shadow-2xs', CONTROL_FOCUS),
          'text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500',
          'disabled:cursor-not-allowed disabled:opacity-65 disabled:bg-slate-50 dark:disabled:bg-slate-900/60',
          'read-only:bg-slate-50/80 dark:read-only:bg-slate-900/50',
          'outline-none transition-all',
          className
        )}
        {...props}
      />
      {error ? (
        <p id={descId} className={FIELD_ERROR}>{error}</p>
      ) : helperText ? (
        <p id={descId} className={FIELD_HELP}>{helperText}</p>
      ) : null}
    </div>
  );
});
