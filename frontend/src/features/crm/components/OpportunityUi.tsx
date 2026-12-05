import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, XCircle } from 'lucide-react';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { DatePicker, Input } from '@/components/common/Input';
import { MoneyInput } from '@/components/common/MoneyInput';
import { StatusBadge } from '@/components/common/StatusBadge';
import { cn } from '@/lib/utils';
import { useCrmIntakes } from '../hooks';
import { getIntakeStatusMeta } from '../crmHelpers';
import { REQUIREMENT_TYPE_META } from '../pipelineHelpers';
import {
  fieldLabel,
  getChecklistStatusMeta,
  getChecklistTemplateStatusMeta,
  groupRequirementResults,
  inferFieldInputType,
  type EffectiveRequirement,
} from '../opportunityHelpers';
import type { CrmRequirementType } from '../types';
import { BranchSelect } from './CrmUi';

// ------------------------------------------------------------------ badges

export const ChecklistStatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const m = getChecklistStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size="sm" />;
};

export const ChecklistTemplateStatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const m = getChecklistTemplateStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size="sm" />;
};

// ------------------------------------------------------------------ chọn kỳ nhập học

export const IntakeSelect: React.FC<{
  programId?: string | null;
  value?: string | null;
  onChange: (v: string) => void;
  label?: string;
  ariaLabel?: string;
  required?: boolean;
  error?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  containerClassName?: string;
  /** Giữ hiển thị kỳ đang chọn dù không còn "chọn được" (vd. đã đóng). */
  currentLabel?: string | null;
}> = ({ programId, value, onChange, label = 'Kỳ nhập học', ariaLabel, required, error, disabled, size, containerClassName, currentLabel }) => {
  const q = useCrmIntakes(programId, true);
  const options: SelectOption[] = useMemo(() => {
    const list = (q.data ?? []).map((i) => ({ value: i.id, label: i.name, sublabel: `${i.code} · ${getIntakeStatusMeta(i.status).label}` }));
    if (value && currentLabel && !list.some((o) => o.value === value)) list.unshift({ value, label: currentLabel, sublabel: 'Kỳ hiện tại' });
    return list;
  }, [q.data, value, currentLabel]);
  return (
    <CustomSelect
      label={ariaLabel ? undefined : label}
      ariaLabel={ariaLabel}
      options={options}
      value={value || null}
      onChange={onChange}
      required={required}
      error={error}
      size={size}
      containerClassName={containerClassName}
      disabled={disabled || !programId || q.isLoading}
      placeholder={!programId ? 'Chọn chương trình trước' : q.isLoading ? 'Đang tải…' : options.length ? 'Chọn kỳ nhập học' : 'Không có kỳ đang mở'}
      searchable
      isClearable
    />
  );
};

// ------------------------------------------------------------------ ô nhập theo kiểu trường

export interface GateFieldContext {
  programId?: string | null;
  legalEntityId?: string | null;
  businessUnitId?: string | null;
}

/** Ô nhập cho RequiredField / popupFieldCodes theo fieldInputType (Number/Date/Text/Intake/Branch). */
export const GateFieldInput: React.FC<{
  fieldCode: string;
  inputType?: string | null;
  value: string;
  onChange: (v: string) => void;
  ctx: GateFieldContext;
  size?: 'sm' | 'md';
  label?: string;
  hideLabel?: boolean;
  error?: string;
  disabled?: boolean;
}> = ({ fieldCode, inputType, value, onChange, ctx, size = 'md', label, hideLabel, error, disabled }) => {
  const type = inferFieldInputType(fieldCode, inputType);
  const text = label ?? fieldLabel(fieldCode);
  const aria = hideLabel ? text : undefined;
  switch (type) {
    case 'Number':
      if (fieldCode === 'EstimatedValue')
        return (
          <MoneyInput
            label={hideLabel ? undefined : text}
            ariaLabel={aria}
            value={value === '' ? null : Number(value)}
            onChange={(n) => onChange(n == null ? '' : String(n))}
            size={size}
            error={error}
            disabled={disabled}
            currencySuffix="đ"
          />
        );
      return (
        <Input
          label={hideLabel ? undefined : text}
          aria-label={aria}
          type="number"
          step="any"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onWheel={(e) => (e.target as HTMLInputElement).blur()}
          controlSize={size}
          error={error}
          disabled={disabled}
          className="tabular-nums"
        />
      );
    case 'Date':
      return <DatePicker label={hideLabel ? undefined : text} value={value || null} onChange={(v) => onChange(v || '')} size={size} error={error} disabled={disabled} isClearable />;
    case 'Intake':
      return <IntakeSelect programId={ctx.programId} label={text} ariaLabel={aria} value={value} onChange={(v) => onChange(v || '')} size={size} error={error} disabled={disabled} />;
    case 'Branch':
      return (
        <BranchSelect
          label={text}
          ariaLabel={aria}
          legalEntityId={ctx.legalEntityId}
          businessUnitId={ctx.businessUnitId}
          value={value}
          onChange={(v) => onChange(v || '')}
          size={size}
          error={error}
          disabled={disabled}
        />
      );
    default:
      return (
        <Input
          label={hideLabel ? undefined : text}
          aria-label={aria}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          controlSize={size}
          error={error}
          disabled={disabled}
          maxLength={500}
        />
      );
  }
};

// ------------------------------------------------------------------ danh sách kết quả gate

const StatusIcon: React.FC<{ r: EffectiveRequirement }> = ({ r }) => {
  if (r.effectiveStatus === 'Pass') return <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-label="Đạt" />;
  if (r.effectiveStatus === 'Skipped') return <CircleDashed className="w-4 h-4 text-slate-400 shrink-0" aria-label="Chưa đánh giá" />;
  if (!r.isBlocking) return <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" aria-label="Cảnh báo" />;
  return <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" aria-label="Chưa đạt" />;
};

const GROUP_TONE: Record<string, string> = {
  blocking: 'text-rose-700 dark:text-rose-300',
  warning: 'text-amber-700 dark:text-amber-300',
  pass: 'text-emerald-700 dark:text-emerald-300',
  skipped: 'text-slate-500',
};

/**
 * Kết quả gate nhóm theo Chặn / Cảnh báo / Đạt / Chưa đánh giá. `renderAction` cho popup chèn ô nhập,
 * checklist hoặc lối tắt dưới dòng Fail; simulator để trống (chỉ đọc).
 */
export const GateRequirementGroups: React.FC<{
  items: EffectiveRequirement[];
  renderAction?: (r: EffectiveRequirement, index: number) => React.ReactNode;
  stageName?: (code: string) => string;
  emptyText?: string;
}> = ({ items, renderAction, stageName, emptyText = 'Không có điều kiện nào cho bước chuyển này.' }) => {
  const groups = groupRequirementResults(items);
  if (groups.length === 0) return <p className="text-xs text-slate-500 py-1">{emptyText}</p>;
  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <section key={g.key} aria-label={g.label}>
          <h4 className={cn('text-[11px] font-semibold uppercase tracking-wide mb-1', GROUP_TONE[g.key])}>
            {g.label} <span className="tabular-nums font-normal">({g.items.length})</span>
          </h4>
          <ul className="rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
            {g.items.map((r) => {
              const idx = items.indexOf(r);
              const action = renderAction?.(r, idx);
              const typeLabel = REQUIREMENT_TYPE_META[r.requirementType as CrmRequirementType]?.label ?? r.requirementType;
              const when = `${r.kind === 'Exit' ? 'Khi rời' : 'Khi vào'} ${stageName ? stageName(r.stageCode) : r.stageCode}`;
              return (
                <li key={idx} className="px-3 py-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="mt-0.5">
                      <StatusIcon r={r} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap text-[13px]">
                        <span className="font-medium text-slate-800 dark:text-slate-100 break-words" title={[typeLabel, when, r.fieldCode].filter(Boolean).join(' · ')}>
                          {r.message || REQUIREMENT_TYPE_META[r.requirementType as CrmRequirementType]?.label || r.requirementType}
                        </span>
                        {r.resolvedLocally && <span className="text-[11px] text-emerald-700 dark:text-emerald-300">(đạt khi xác nhận)</span>}
                      </div>
                      {/* Một dòng phụ: loại điều kiện (khi nhãn chính là thông điệp riêng) + thời điểm; mã trường kỹ thuật chỉ ở title (Rule 25 mục 6). */}
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                        {r.message && (
                          <>
                            <span>{typeLabel}</span>
                            <span>·</span>
                          </>
                        )}
                        <span>{when}</span>
                      </div>
                      {action && <div className="mt-2">{action}</div>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
};
