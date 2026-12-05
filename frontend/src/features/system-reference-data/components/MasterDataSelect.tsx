import { useMemo } from 'react';
import { CustomSelect, type SelectOption } from '@/components/common';
import { useItemLookup } from '../hooks/useItems';

interface MasterDataSelectProps {
  id?: string;
  catalogCode: string;
  label: string;
  value?: string | null;
  fallbackLabel?: string | null;
  onChange: (itemId: string) => void;
  placeholder?: string;
  error?: string;
  helperText?: string;
  disabled?: boolean;
  required?: boolean;
  searchable?: boolean;
  isClearable?: boolean;
  modal?: boolean;
}

/**
 * Ô chọn giá trị từ Master Data dùng chung (`/admin/master-data`).
 * Nguồn dữ liệu: `GET /api/v1/system/reference-data/lookup/{catalogCode}`.
 */
export const MasterDataSelect: React.FC<MasterDataSelectProps> = ({
  id,
  catalogCode,
  label,
  value,
  fallbackLabel,
  onChange,
  placeholder,
  error,
  helperText,
  disabled,
  required,
  searchable = true,
  isClearable = true,
  modal,
}) => {
  const lookupQuery = useItemLookup(catalogCode);

  const options: SelectOption[] = useMemo(() => {
    const items = lookupQuery.data ?? [];
    const mapped: SelectOption[] = items.map((item) => ({
      value: item.id,
      label: item.name,
      sublabel: item.code,
    }));

    const current = (value ?? '').trim();
    if (current && !mapped.some((o) => String(o.value).toLowerCase() === current.toLowerCase())) {
      mapped.unshift({
        value: current,
        label: fallbackLabel?.trim() || current,
        sublabel: 'Giá trị hiện tại',
      });
    }
    return mapped;
  }, [lookupQuery.data, value, fallbackLabel]);

  const resolvedHelper = useMemo(() => {
    if (error) return undefined;
    if (lookupQuery.isError) {
      return `Không tải được danh mục ${catalogCode} từ /admin/master-data.`;
    }
    if (!lookupQuery.isLoading && (lookupQuery.data?.length ?? 0) === 0) {
      return `Chưa có dữ liệu trong danh mục ${catalogCode} (/admin/master-data).`;
    }
    return helperText;
  }, [catalogCode, error, helperText, lookupQuery.data, lookupQuery.isError, lookupQuery.isLoading]);

  return (
    <CustomSelect
      id={id}
      label={label}
      options={options}
      value={value || null}
      onChange={(next) => onChange(next)}
      placeholder={lookupQuery.isLoading ? 'Đang tải danh mục...' : placeholder || `Chọn ${label.toLowerCase()}`}
      disabled={disabled || lookupQuery.isLoading}
      searchable={searchable}
      isClearable={isClearable}
      required={required}
      error={error}
      helperText={resolvedHelper}
      modal={modal}
    />
  );
};
