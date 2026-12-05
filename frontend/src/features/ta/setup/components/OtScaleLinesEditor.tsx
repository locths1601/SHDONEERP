import React from 'react';
import { Controller, useFieldArray } from 'react-hook-form';
import { Plus, Trash2 } from 'lucide-react';
import { Button, ChoiceButtons, Input, Select } from '@/components/common';
import { FIELD_HELP } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { DAY_TYPE_OPTIONS, FormSection, InlineError, fieldId, selectValue } from '../../shared';
import { type CatalogSectionProps } from './catalogSection';

export interface OtLineFormRow {
  otIndex: string;
  name: string;
  dayType: string;
  isNight: boolean;
  ratePercent: string | number;
}

const OT_INDEX_OPTIONS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: `OT${i + 1}` }));

type DayPart = 'day' | 'night';
const DAY_PART_OPTIONS: { value: DayPart; label: string }[] = [
  { value: 'day', label: 'Ngày' },
  { value: 'night', label: 'Đêm' },
];

/** Kiểm tra danh sách mức OT phía client (giống TA_OT_INDEX_DUPLICATE / TA_OT_DAYTYPE_DUPLICATE / TA_INVALID_OT_RATE). */
export function validateOtLines(rows: OtLineFormRow[]): string | null {
  if (rows.length === 0) return 'Bộ hệ số OT cần ít nhất một mức.';
  if (rows.length > 10) return 'Bộ hệ số OT tối đa 10 mức (OT1 – OT10).';
  const indexes = new Set<string>();
  const combos = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const label = r.otIndex ? `OT${r.otIndex}` : `Dòng ${i + 1}`;
    if (!r.otIndex) return `Dòng ${i + 1}: chọn mức OT.`;
    if (!String(r.name ?? '').trim()) return `${label}: tên không được trống.`;
    const rate = Number(r.ratePercent);
    if (r.ratePercent === '' || !Number.isFinite(rate) || rate <= 0 || rate > 1000) return `${label}: hệ số phải trong khoảng (0, 1000] %.`;
    if (indexes.has(r.otIndex)) return `Mức ${label} khai báo hơn một lần.`;
    indexes.add(r.otIndex);
    const combo = `${r.dayType}|${r.isNight ? 1 : 0}`;
    if (combos.has(combo)) return 'Mỗi tổ hợp loại ngày × ngày/đêm chỉ ứng với một mức OT.';
    combos.add(combo);
  }
  return null;
}

/** Danh sách mức OT của bộ hệ số: OTx — loại ngày — ngày/đêm — % hệ số. */
export const OtScaleLinesEditor: React.FC<CatalogSectionProps> = ({ form }) => {
  const s = 'ot-scale-sets';
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'lines' as never });
  const error = form.formState.errors.lines?.message as string | undefined;
  const errorId = fieldId(s, 'lines-error');

  const addLine = () => {
    const rows = (form.getValues('lines') as OtLineFormRow[]) ?? [];
    const used = new Set(rows.map((r) => r.otIndex));
    const next = OT_INDEX_OPTIONS.find((o) => !used.has(o.value))?.value ?? '';
    append({ otIndex: next, name: next ? `OT${next}` : '', dayType: 'Workday', isNight: false, ratePercent: 150 } as never);
    form.clearErrors('lines');
  };

  return (
    <FormSection title="Mức OT" hint={`${fields.length}/10 mức`}>
      <p className={cn(FIELD_HELP, '!mt-0')}>Mỗi tổ hợp loại ngày × ngày / đêm ứng với một mức OT. Ca chỉ dùng được các mức đã khai báo ở đây.</p>
      <div className="space-y-2" role="group" aria-label="Danh sách mức OT" aria-describedby={error ? errorId : undefined}>
        {fields.map((f, i) => (
          <div
            key={f.id}
            role="group"
            aria-label={`Mức OT dòng ${i + 1}`}
            className="grid grid-cols-2 items-end gap-x-4 gap-y-3 rounded-md border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/40 lg:grid-cols-[88px_minmax(0,1fr)_160px_auto_116px_auto]"
          >
            <Controller
              name={`lines.${i}.otIndex`}
              control={form.control}
              render={({ field }) => (
                <Select
                  id={fieldId(s, `lines-${i}-otIndex`)}
                  label="Mức"
                  options={OT_INDEX_OPTIONS}
                  value={field.value ?? ''}
                  onChange={(v: unknown) => {
                    field.onChange(selectValue(v));
                    form.clearErrors('lines');
                  }}
                  isClearable={false}
                  size="sm"
                />
              )}
            />
            <Input id={fieldId(s, `lines-${i}-name`)} label="Tên" controlSize="sm" {...form.register(`lines.${i}.name`)} />
            <Controller
              name={`lines.${i}.dayType`}
              control={form.control}
              render={({ field }) => (
                <Select
                  id={fieldId(s, `lines-${i}-dayType`)}
                  label="Loại ngày"
                  options={DAY_TYPE_OPTIONS}
                  value={field.value ?? 'Workday'}
                  onChange={(v: unknown) => {
                    field.onChange(selectValue(v) || 'Workday');
                    form.clearErrors('lines');
                  }}
                  isClearable={false}
                  size="sm"
                />
              )}
            />
            <Controller
              name={`lines.${i}.isNight`}
              control={form.control}
              render={({ field }) => (
                <ChoiceButtons<DayPart>
                  label="Khung giờ"
                  ariaLabel={`Khung giờ của mức OT dòng ${i + 1}`}
                  size="sm"
                  options={DAY_PART_OPTIONS}
                  value={field.value ? 'night' : 'day'}
                  onChange={(next) => {
                    field.onChange(next === 'night');
                    form.clearErrors('lines');
                  }}
                />
              )}
            />
            <Input
              id={fieldId(s, `lines-${i}-ratePercent`)}
              label="Hệ số"
              type="number"
              step="0.01"
              min={0}
              max={1000}
              controlSize="sm"
              suffix="%"
              {...form.register(`lines.${i}.ratePercent`)}
            />
            <div className="col-span-2 flex justify-end lg:col-span-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-8 px-0"
                aria-label={`Xoá mức OT dòng ${i + 1}`}
                title={`Xoá mức OT dòng ${i + 1}`}
                onClick={() => {
                  remove(i);
                  form.clearErrors('lines');
                }}
              >
                <Trash2 className="h-4 w-4 text-rose-500 dark:text-rose-400" />
              </Button>
            </div>
          </div>
        ))}
        {fields.length === 0 && <p className={cn(FIELD_HELP, '!mt-0')}>Chưa có mức OT nào — bấm “Thêm mức OT”.</p>}
        <InlineError id={errorId}>{error}</InlineError>
      </div>
      <div>
        <Button type="button" variant="outline" onClick={addLine} disabled={fields.length >= 10}>
          <Plus className="mr-1 h-4 w-4" /> Thêm mức OT
        </Button>
      </div>
    </FormSection>
  );
};
