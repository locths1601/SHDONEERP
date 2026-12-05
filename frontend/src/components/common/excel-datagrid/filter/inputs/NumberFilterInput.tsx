import React, {} from 'react';
import { FilterOperator, NumberRangeValue } from '../filterTypes';

interface NumberFilterInputProps {
  operator: FilterOperator;
  value: any;
  onChange: (val: any) => void;
  unit?: string;
  placeholder?: string;
  className?: string;
}

/**
 * Format string with Vietnamese thousand separator (1.000.000)
 */
function formatNumberDisplay(val: number | string | undefined | null): string {
  if (val === undefined || val === null || val === '') return '';
  const num = Number(val);
  if (isNaN(num)) return String(val);
  return new Intl.NumberFormat('vi-VN').format(num);
}

/**
 * Clean formatted string back to raw number or undefined
 */
function parseNumberInput(rawStr: string): number | undefined {
  if (!rawStr || rawStr.trim() === '') return undefined;
  // Giữ lại dấu trừ và dấu chấm thập phân (hoặc phẩy)
  const clean = rawStr.replace(/\./g, '').replace(/,/g, '.').trim();
  const num = Number(clean);
  return isNaN(num) ? undefined : num;
}

export function NumberFilterInput({
  operator,
  value,
  onChange,
  unit,
  placeholder = 'Nhập số...',
  className = '',
}: NumberFilterInputProps) {
  // 1. Dạng khoảng (Between)
  if (operator === 'between') {
    const range: NumberRangeValue =
      typeof value === 'object' && value !== null ? value : {};

    const handleMinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const parsed = parseNumberInput(e.target.value);
      onChange({
        ...range,
        min: parsed,
      });
    };

    const handleMaxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const parsed = parseNumberInput(e.target.value);
      onChange({
        ...range,
        max: parsed,
      });
    };

    return (
      <div className={`flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0 ${className}`}>
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            inputMode="numeric"
            value={range.min !== undefined && range.min !== null ? formatNumberDisplay(range.min) : ''}
            onChange={handleMinChange}
            placeholder="Từ..."
            aria-label="Giá trị từ"
            className="h-[26px] w-full px-2.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs tabular-nums"
          />
        </div>
        <span className="text-xs text-slate-400 shrink-0 font-medium">đến</span>
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            inputMode="numeric"
            value={range.max !== undefined && range.max !== null ? formatNumberDisplay(range.max) : ''}
            onChange={handleMaxChange}
            placeholder="Đến..."
            aria-label="Giá trị đến"
            className="h-[26px] w-full px-2.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs tabular-nums"
          />
        </div>
        {unit && (
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">
            {unit}
          </span>
        )}
      </div>
    );
  }

  // 2. Dạng số đơn (equals, gt, gte, lt, lte, not_equals)
  const displayVal =
    value !== undefined && value !== null && value !== '' ? formatNumberDisplay(value) : '';

  const handleSingleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const parsed = parseNumberInput(e.target.value);
    onChange(parsed);
  };

  return (
    <div className={`relative flex items-center gap-1.5 flex-1 min-w-0 ${className}`}>
      <input
        type="text"
        inputMode="numeric"
        value={displayVal}
        onChange={handleSingleChange}
        placeholder={placeholder}
        aria-label="Giá trị số lọc"
        className="h-[26px] w-full px-2.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs tabular-nums"
      />
      {unit && (
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">
          {unit}
        </span>
      )}
    </div>
  );
}
