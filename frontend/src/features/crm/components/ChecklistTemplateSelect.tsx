import React, { useMemo } from 'react';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { useChecklistTemplates } from '../opportunityHooks';

/** Chọn mẫu checklist Đã xuất bản cho điều kiện Checklist của pipeline (thay ô nhập GUID tự do ở A2). */
export const ChecklistTemplateSelect: React.FC<{ value: string | null; onChange: (v: string) => void; error?: string; disabled?: boolean }> = ({ value, onChange, error, disabled }) => {
  const q = useChecklistTemplates('Published');
  const options: SelectOption[] = useMemo(() => {
    const list: SelectOption[] = [...(q.data ?? [])]
      .filter((t) => t.status === 'Published')
      .sort((a, b) => a.code.localeCompare(b.code) || b.versionNo - a.versionNo)
      .map((t) => ({ value: t.id, label: t.name, sublabel: `${t.code} · v${t.versionNo} · ${t.items?.length ?? 0} mục` }));
    if (value && !q.isLoading && !list.some((o) => o.value.toString().toLowerCase() === value.toLowerCase())) {
      list.unshift({ value, label: `Mẫu không còn xuất bản (${value.slice(0, 8)}…)`, sublabel: 'Chọn lại mẫu khác', disabled: true });
    }
    return list;
  }, [q.data, q.isLoading, value]);

  return (
    <CustomSelect
      label="Mẫu checklist"
      required
      options={options}
      value={value}
      onChange={onChange}
      searchable
      error={error}
      disabled={disabled || q.isLoading}
      placeholder={q.isLoading ? 'Đang tải…' : options.length ? 'Chọn mẫu đã xuất bản' : 'Chưa có mẫu đã xuất bản'}
      helperText={
        q.isError
          ? 'Không tải được danh sách mẫu checklist.'
          : !q.isLoading && options.length === 0
            ? 'Tạo và xuất bản mẫu tại CRM › Mẫu checklist.'
            : 'Chỉ hiện mẫu Đã xuất bản; mỗi phiên bản là một mẫu riêng.'
      }
    />
  );
};
