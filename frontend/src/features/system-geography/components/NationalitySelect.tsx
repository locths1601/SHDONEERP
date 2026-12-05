import { useMemo } from 'react';
import { CustomSelect, type SelectOption } from '@/components/common';
import { useGeographyCountries } from '../hooks/useGeography';

interface NationalitySelectProps {
  id?: string;
  label?: string;
  value?: string | null;
  onChange: (value: string) => void;
  error?: string;
  helperText?: string;
  disabled?: boolean;
  required?: boolean;
  modal?: boolean;
}

/**
 * Chọn Quốc tịch từ danh mục Quốc gia chuẩn (/admin/geography?tab=countries).
 * Nguồn dữ liệu: `GET /api/v1/system/geography/countries?isActive=true`.
 */
export const NationalitySelect: React.FC<NationalitySelectProps> = ({
  id,
  label = 'Quốc tịch',
  value,
  onChange,
  error,
  helperText,
  disabled,
  required,
  modal,
}) => {
  const countriesQuery = useGeographyCountries({
    isActive: true,
    page: 1,
    pageSize: 200,
    sortBy: 'Name',
    sortOrder: 'ASC',
  });

  const options: SelectOption[] = useMemo(() => {
    const items = countriesQuery.data?.items ?? [];
    const mapped: SelectOption[] = items.map((country) => ({
      value: country.name,
      label: country.name,
      sublabel: country.code,
    }));

    const current = (value ?? '').trim();
    if (current && !mapped.some((opt) => String(opt.value).toLowerCase() === current.toLowerCase())) {
      mapped.unshift({
        value: current,
        label: current,
        sublabel: 'Giá trị hiện tại',
      });
    }
    return mapped;
  }, [countriesQuery.data, value]);

  const resolvedHelper = useMemo(() => {
    if (error) return undefined;
    if (countriesQuery.isError) {
      return 'Không tải được danh mục quốc gia từ /admin/geography?tab=countries.';
    }
    if (!countriesQuery.isLoading && (countriesQuery.data?.items.length ?? 0) === 0) {
      return 'Chưa có quốc gia nào trong /admin/geography?tab=countries.';
    }
    return helperText;
  }, [countriesQuery.data, countriesQuery.isError, countriesQuery.isLoading, error, helperText]);

  return (
    <CustomSelect
      id={id}
      label={label}
      options={options}
      value={value || null}
      onChange={(next) => onChange(next)}
      placeholder={countriesQuery.isLoading ? 'Đang tải quốc gia...' : 'Chọn quốc tịch'}
      disabled={disabled || countriesQuery.isLoading}
      searchable
      required={required}
      error={error}
      helperText={resolvedHelper}
      modal={modal}
    />
  );
};
