import React, { useMemo } from 'react';
import { CustomSelect, type SelectOption } from '@/components/common';
import { useItemLookup } from '../../system-reference-data/hooks/useItems';
import { STUDENT_CATALOGS } from '../types/studentDirectory';

type StudentCatalogKey = keyof typeof STUDENT_CATALOGS;

interface StudentReferenceSelectProps {
  catalogKey: StudentCatalogKey;
  value?: string | null;
  onChange: (value: string | null) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  error?: string;
  helperText?: string;
  required?: boolean;
}

/**
 * Select danh mục MasterData của hồ sơ học viên (trình độ, bằng cấp, dân tộc, tình trạng hôn nhân, trường học).
 *
 * Nguồn dữ liệu: `GET /api/v1/system/reference-data/lookup/{catalogCode}` (SP phía backend).
 * Server-side lookup: chỉ 1 request, không tải toàn bộ item của catalog.
 */
export const StudentReferenceSelect: React.FC<StudentReferenceSelectProps> = ({
  catalogKey,
  value,
  onChange,
  label,
  placeholder = 'Chọn...',
  disabled,
  error,
  helperText,
  required,
}) => {
  const catalogCode = STUDENT_CATALOGS[catalogKey];
  const { data, isLoading, isError } = useItemLookup(catalogCode);

  const options: SelectOption[] = useMemo(
    () =>
      (data ?? []).map((item) => ({
        value: item.id,
        label: item.name,
        sublabel: item.code,
      })),
    [data]
  );

  const emptyHelper = useMemo(() => {
    if (!isLoading && !isError && options.length === 0) {
      return 'Danh mục hiện chưa có mục dữ liệu nào được khởi tạo.';
    }
    return helperText;
  }, [isLoading, isError, options.length, helperText]);

  return (
    <CustomSelect
      label={label}
      options={options}
      value={value ?? null}
      onChange={(next) => onChange(next || null)}
      placeholder={
        isLoading
          ? 'Đang tải danh mục...'
          : isError
            ? 'Không tải được danh mục'
            : options.length === 0
              ? 'Chưa có dữ liệu danh mục'
              : placeholder
      }
      disabled={disabled || isLoading}
      searchable
      isClearable
      error={error}
      helperText={emptyHelper}
      required={required}
    />
  );
};
