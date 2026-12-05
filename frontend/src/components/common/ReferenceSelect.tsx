import React, { useMemo } from 'react';
import { CustomSelect, type SelectOption } from './CustomSelect';
import { useItemLookup } from '../../features/system-reference-data/hooks/useItems';
import type { ItemLookup } from '../../features/system-reference-data/types/referenceData';

export interface ReferenceSelectProps {
  catalogCode: string;
  value?: string | null;
  onChange: (value: string | null, selectedItem?: ItemLookup | null) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  helperText?: string;
  size?: 'sm' | 'md' | 'lg';
  searchable?: boolean;
  clearable?: boolean;
  className?: string;
  icon?: React.ReactNode;
}

/**
 * Component Select danh mục Dữ liệu nguồn (Master Data Reference Select).
 * Tra cứu server-side qua endpoint: `GET /api/v1/system/reference-data/lookup/{catalogCode}`
 * Tự động cache qua React Query và hiển thị nhãn Tiếng Việt kèm mã code.
 */
export const ReferenceSelect: React.FC<ReferenceSelectProps> = ({
  catalogCode,
  value,
  onChange,
  label,
  placeholder = '-- Chọn từ danh mục --',
  disabled = false,
  required = false,
  error,
  helperText,
  size = 'md',
  searchable = true,
  clearable = true,
  className,
  icon,
}) => {
  const { data, isLoading, isError } = useItemLookup(catalogCode);

  const options: SelectOption[] = useMemo(() => {
    return (data ?? []).map((item) => ({
      value: item.id,
      label: item.name,
      sublabel: item.code,
    }));
  }, [data]);

  const itemsMap = useMemo(() => {
    const map = new Map<string, ItemLookup>();
    (data ?? []).forEach((item) => {
      map.set(item.id, item);
      map.set(item.code, item);
      map.set(item.name.toLowerCase(), item);
    });
    return map;
  }, [data]);

  const resolvedValue = useMemo(() => {
    if (!value) return null;
    // Check if value matches an option id directly
    if (options.some((o) => o.value === value)) {
      return value;
    }
    // Check if value is matching item code or name
    const found = itemsMap.get(value) || itemsMap.get(value.toLowerCase());
    if (found) {
      return found.id;
    }
    return value;
  }, [value, options, itemsMap]);

  const computedHelper = useMemo(() => {
    if (!isLoading && !isError && options.length === 0) {
      return 'Danh mục hiện chưa có mục dữ liệu nào được cấu hình.';
    }
    return helperText;
  }, [isLoading, isError, options.length, helperText]);

  const computedPlaceholder = useMemo(() => {
    if (isLoading) return 'Đang tải danh mục...';
    if (isError) return 'Không tải được danh mục';
    if (options.length === 0) return 'Chưa có dữ liệu danh mục';
    return placeholder;
  }, [isLoading, isError, options.length, placeholder]);

  return (
    <div className={className}>
      {label && (
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
          {icon}
          <span>{label}</span>
          {required && <span className="text-rose-500 font-bold">*</span>}
        </label>
      )}

      <CustomSelect
        options={options}
        value={resolvedValue}
        onChange={(nextVal) => {
          if (!nextVal) {
            onChange(null, null);
          } else {
            const foundItem = itemsMap.get(nextVal) ?? null;
            onChange(nextVal, foundItem);
          }
        }}
        placeholder={computedPlaceholder}
        disabled={disabled || isLoading}
        searchable={searchable}
        isClearable={clearable}
        error={error}
        helperText={computedHelper}
        size={size}
      />
    </div>
  );
};
