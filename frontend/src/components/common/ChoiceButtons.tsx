import React from 'react';
import {
  CONTROL_HEIGHT,
  CONTROL_RADIUS,
  CONTROL_TEXT,
  FIELD_ERROR,
  FIELD_LABEL,
  type ControlSize,
} from '@/lib/controlSize';
import { cn } from '@/lib/utils';

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
}

export interface ChoiceButtonsProps<T extends string> {
  value: T | '' | null | undefined;
  options: ChoiceOption<T>[];
  onChange: (value: T) => void;
  /** Nhãn hiển thị phía trên (cũng là tên cho trình đọc màn hình). */
  label?: string;
  ariaLabel?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  size?: ControlSize;
  className?: string;
}

/**
 * Chọn một giá trị bằng nút bấm (HRM-EMP-001 UX-07): ít lựa chọn (≤ 5) thì hiện hết, không dùng dropdown.
 * Phím mũi tên trái / phải để đổi lựa chọn.
 */
export function ChoiceButtons<T extends string>({
  value,
  options,
  onChange,
  label,
  ariaLabel,
  required,
  disabled,
  error,
  size = 'md',
  className = '',
}: ChoiceButtonsProps<T>) {
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const move = (index: number, delta: number) => {
    const next = (index + delta + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div className={className}>
      {label && (
        <span className={FIELD_LABEL}>
          {label}
          {required && <span className="ml-0.5 text-rose-500" aria-hidden="true">*</span>}
        </span>
      )}
      <div role="radiogroup" aria-label={ariaLabel ?? label} className="flex flex-wrap gap-1.5">
        {options.map((o, i) => {
          const checked = value === o.value;
          return (
            <button
              key={o.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked || (!value && i === 0) ? 0 : -1}
              disabled={disabled}
              onClick={() => !checked && onChange(o.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  move(i, 1);
                }
                if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  move(i, -1);
                }
              }}
              className={cn(
                'border font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
                CONTROL_HEIGHT[size],
                CONTROL_TEXT[size],
                CONTROL_RADIUS,
                checked
                  ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                  : 'border-border bg-card text-foreground hover:border-primary/50 hover:bg-primary-soft/60'
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {error && <p className={FIELD_ERROR}>{error}</p>}
    </div>
  );
}
