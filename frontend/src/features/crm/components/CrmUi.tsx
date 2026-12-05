import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FIELD_HELP, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { businessUnitService } from '@/features/organization/services/businessUnitService';
import { branchService } from '@/features/organization/services/branchService';
import { getIntakeStatusMeta, getLeadStatusMeta, getPriorityMeta, getProgramStatusMeta } from '../crmHelpers';
import { useCrmPrograms } from '../hooks';

// ------------------------------------------------------------------ badges

export const LeadStatusBadge: React.FC<{ status: string; size?: 'sm' | 'md' }> = ({ status, size = 'sm' }) => {
  const m = getLeadStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size={size} />;
};

export const IntakeStatusBadge: React.FC<{ status: string; size?: 'sm' | 'md' }> = ({ status, size = 'sm' }) => {
  const m = getIntakeStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size={size} />;
};

export const ProgramStatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const m = getProgramStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size="sm" />;
};

export const PriorityBadge: React.FC<{ tier: string }> = ({ tier }) => {
  const m = getPriorityMeta(tier);
  return <StatusBadge status={tier} label={m.label} tone={m.tone} size="sm" />;
};

// ------------------------------------------------------------------ bố cục form

/** Khối form có viền (FORM_SECTION: p-4, space-y-3) + tiêu đề có icon. */
export const FormSection: React.FC<{ icon: React.ReactNode; title: string; hint?: string; children: React.ReactNode }> = ({ icon, title, hint, children }) => (
  <section className={FORM_SECTION}>
    <div className="flex items-center gap-2 min-w-0">
      <span className="w-6 h-6 rounded-md bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">{icon}</span>
      <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate">{title}</h3>
    </div>
    {hint && <p className={FIELD_HELP + ' !mt-1'}>{hint}</p>}
    {children}
  </section>
);

/** Lưới form chuẩn 2 cột (FORM_GRID: gap-x-4 gap-y-3). */
export const FORM_GRID_2 = `${FORM_GRID} grid-cols-1 md:grid-cols-2`;

// ------------------------------------------------------------------ chọn tổ chức / chương trình

interface SelectBase {
  label?: string;
  value?: string | null;
  onChange: (v: string) => void;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  isClearable?: boolean;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  containerClassName?: string;
}

export const LegalEntitySelect: React.FC<SelectBase> = ({ label = 'Pháp nhân', ...p }) => {
  const q = useQuery({ queryKey: ['legal-entities', 'lookup'], queryFn: () => legalEntityService.getLookup(), staleTime: 1000 * 60 * 10 });
  const options: SelectOption[] = useMemo(
    () => (q.data ?? []).filter((x) => !x.status || x.status === 'Active').map((x) => ({ value: x.id, label: x.name, sublabel: x.code })),
    [q.data]
  );
  return (
    <CustomSelect
      label={p.ariaLabel ? undefined : label}
      ariaLabel={p.ariaLabel}
      options={options}
      value={p.value || null}
      onChange={p.onChange}
      error={p.error}
      required={p.required}
      disabled={p.disabled || q.isLoading}
      placeholder={q.isLoading ? 'Đang tải…' : p.placeholder ?? 'Chọn pháp nhân'}
      searchable
      isClearable={p.isClearable}
      size={p.size}
      containerClassName={p.containerClassName}
    />
  );
};

export const BusinessUnitSelect: React.FC<SelectBase & { legalEntityId?: string | null }> = ({ label = 'Đơn vị kinh doanh', legalEntityId, ...p }) => {
  const q = useQuery({
    queryKey: ['business-units', 'crm-lookup', legalEntityId ?? null],
    queryFn: () => businessUnitService.getPaged({ legalEntityId: legalEntityId || undefined, pageSize: 100, status: 'Active' }),
    staleTime: 1000 * 60 * 10,
  });
  const options: SelectOption[] = useMemo(
    () => (q.data?.items ?? []).map((x) => ({ value: x.id, label: x.name, sublabel: legalEntityId ? x.code : `${x.code} · ${x.legalEntityName}` })),
    [q.data, legalEntityId]
  );
  return (
    <CustomSelect
      label={p.ariaLabel ? undefined : label}
      ariaLabel={p.ariaLabel}
      options={options}
      value={p.value || null}
      onChange={p.onChange}
      error={p.error}
      required={p.required}
      disabled={p.disabled || q.isLoading}
      placeholder={q.isLoading ? 'Đang tải…' : p.placeholder ?? 'Chọn đơn vị kinh doanh'}
      searchable
      isClearable={p.isClearable}
      size={p.size}
      containerClassName={p.containerClassName}
    />
  );
};

/** Trả kèm legalEntityId của BU để form lead tự điền pháp nhân khi chọn BU trước. */
export const useBusinessUnitLookup = () =>
  useQuery({
    queryKey: ['business-units', 'crm-lookup', null],
    queryFn: () => businessUnitService.getPaged({ pageSize: 100, status: 'Active' }),
    staleTime: 1000 * 60 * 10,
  });

export const BranchSelect: React.FC<SelectBase & { legalEntityId?: string | null; businessUnitId?: string | null }> = ({
  label = 'Cơ sở / chi nhánh',
  legalEntityId,
  businessUnitId,
  ...p
}) => {
  const q = useQuery({
    queryKey: ['branches', 'lookup', legalEntityId ?? undefined, businessUnitId ?? undefined],
    queryFn: () => branchService.getLookup(legalEntityId || undefined, businessUnitId || undefined),
    staleTime: 1000 * 60 * 10,
  });
  const options: SelectOption[] = useMemo(
    () => (q.data ?? []).filter((x) => !x.status || x.status === 'Active').map((x) => ({ value: x.id, label: x.name, sublabel: x.code })),
    [q.data]
  );
  return (
    <CustomSelect
      label={p.ariaLabel ? undefined : label}
      ariaLabel={p.ariaLabel}
      options={options}
      value={p.value || null}
      onChange={p.onChange}
      error={p.error}
      required={p.required}
      disabled={p.disabled || q.isLoading}
      placeholder={q.isLoading ? 'Đang tải…' : p.placeholder ?? (options.length ? 'Chọn cơ sở' : 'Không có cơ sở phù hợp')}
      searchable
      isClearable={p.isClearable ?? true}
      size={p.size}
      containerClassName={p.containerClassName}
    />
  );
};

export const ProgramSelect: React.FC<SelectBase & { activeOnly?: boolean }> = ({ label = 'Chương trình', activeOnly = true, ...p }) => {
  const q = useCrmPrograms(activeOnly ? { status: 'Active' } : undefined);
  const options: SelectOption[] = useMemo(
    () =>
      [...(q.data ?? [])]
        .sort((a, b) => a.displayOrder - b.displayOrder || a.code.localeCompare(b.code))
        .map((x) => ({ value: x.id, label: x.name, sublabel: `${x.code} · ${x.countryCode}` })),
    [q.data]
  );
  return (
    <CustomSelect
      label={p.ariaLabel ? undefined : label}
      ariaLabel={p.ariaLabel}
      options={options}
      value={p.value || null}
      onChange={p.onChange}
      error={p.error}
      required={p.required}
      disabled={p.disabled || q.isLoading}
      placeholder={q.isLoading ? 'Đang tải…' : p.placeholder ?? 'Chọn chương trình'}
      searchable
      isClearable={p.isClearable ?? true}
      size={p.size}
      containerClassName={p.containerClassName}
      helperText={!q.isLoading && options.length === 0 && !p.ariaLabel ? 'Chưa có chương trình đang áp dụng — cấu hình tại CRM › Chương trình & kỳ nhập học.' : undefined}
    />
  );
};
