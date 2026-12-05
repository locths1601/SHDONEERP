import React, { useMemo } from 'react';
import { Controller, useFieldArray, useWatch } from 'react-hook-form';
import { ArrowDownUp, Plus, Trash2 } from 'lucide-react';
import { Button, ChoiceButtons, Select, Switch, TimePicker } from '@/components/common';
import { FIELD_ERROR, FIELD_HELP } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import type { TaShiftPeriod } from '../../types';
import {
  validateShiftPeriods,
  type ShiftPeriodInput,
  type ShiftPeriodIssue,
} from '../../utils/shiftPeriods';
import {
  chronologicalOrder,
  computeShiftTimeline,
  isChronological,
  periodKind,
  suggestNextPeriod,
} from '../../utils/shiftTimeline';
import { formatDuration, joinOffset, splitOffset } from '../../utils/timeOffset';
import { FormSection, InlineError, fieldId, selectValue, toNumberOrNull, type TaForm } from './formParts';
import { SEGMENT_ROW_BORDER_CLASS, ShiftTimeline } from './ShiftTimeline';

/** Một dòng khoảng thời gian trong form (giờ + cờ "hôm sau" thay cho offset phút). */
export interface ShiftPeriodRow {
  startTime: string;
  startNextDay: boolean;
  endTime: string;
  endNextDay: boolean;
  isWorking: boolean;
  useForCardCount: boolean;
  isRequired: boolean;
  /** '0' = không OT. */
  otIndex: string;
  autoApproveOt: boolean;
}

export const newPeriodRow = (over: Partial<ShiftPeriodRow> = {}): ShiftPeriodRow => ({
  startTime: '08:00',
  startNextDay: false,
  endTime: '17:00',
  endNextDay: false,
  isWorking: true,
  useForCardCount: true,
  isRequired: true,
  otIndex: '0',
  autoApproveOt: false,
  ...over,
});

export const periodToRow = (p: TaShiftPeriod): ShiftPeriodRow => {
  const start = splitOffset(p.startOffsetMinutes);
  const end = splitOffset(p.endOffsetMinutes);
  return {
    startTime: start.time,
    startNextDay: start.nextDay,
    endTime: end.time,
    endNextDay: end.nextDay,
    isWorking: p.isWorking,
    useForCardCount: p.useForCardCount,
    isRequired: p.isRequired,
    otIndex: String(p.otIndex ?? 0),
    autoApproveOt: p.autoApproveOt,
  };
};

/** Dòng form → khoảng (offset phút); giờ trống/sai định dạng thành NaN để bộ kiểm tra báo lỗi. */
export const rowToPeriodInput = (r: ShiftPeriodRow): ShiftPeriodInput => ({
  startOffsetMinutes: joinOffset(r.startTime, r.startNextDay) ?? Number.NaN,
  endOffsetMinutes: joinOffset(r.endTime, r.endNextDay) ?? Number.NaN,
  isWorking: Boolean(r.isWorking),
  useForCardCount: Boolean(r.isWorking && r.useForCardCount),
  isRequired: Boolean(r.isWorking && r.isRequired),
  otIndex: toNumberOrNull(r.otIndex) ?? 0,
  autoApproveOt: Boolean(r.autoApproveOt),
});

interface ShiftPeriodEditorProps {
  form: TaForm;
  /** Các mức OT của bộ hệ số OT đang chọn (rỗng khi chưa chọn bộ). */
  otIndexes: number[];
  otScaleSetSelected: boolean;
  /** Lỗi từ backend gắn vào nhóm khoảng (vd. TA_PERIOD_OVERLAP). */
  serverError?: string;
}

const s = 'shifts';

type PeriodKindChoice = 'work' | 'break';
const KIND_OPTIONS: { value: PeriodKindChoice; label: string }[] = [
  { value: 'work', label: 'Làm việc' },
  { value: 'break', label: 'Nghỉ' },
];

/** Cờ bật/tắt gọn trong dòng khoảng (dùng `Switch` chung thay cho checkbox tự vẽ). */
function FlagSwitch({
  id,
  label,
  title,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  title?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-700 dark:text-slate-200',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
      )}
    >
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
      {label}
    </label>
  );
}

/** Ô giờ + nút "Hôm sau" (mốc thuộc ngày kế tiếp của ngày công) cùng chiều cao cỡ `sm`. */
function TimeWithNextDay({
  form,
  index,
  field,
  label,
  nextDay,
  onNextDayChange,
}: {
  form: TaForm;
  index: number;
  field: 'start' | 'end';
  label: string;
  nextDay: boolean;
  onNextDayChange: (v: boolean) => void;
}) {
  const what = field === 'start' ? 'bắt đầu' : 'kết thúc';
  return (
    <div className="flex min-w-0 items-end gap-1.5">
      <div className="min-w-0 flex-1">
        <Controller
          name={`periods.${index}.${field}Time`}
          control={form.control}
          render={({ field: f }) => (
            <TimePicker
              id={fieldId(s, `periods-${index}-${field}`)}
              label={label}
              value={f.value}
              onChange={(v) => {
                f.onChange(v);
                form.clearErrors('periods');
              }}
              isClearable={false}
              size="sm"
            />
          )}
        />
      </div>
      <Button
        type="button"
        size="sm"
        variant={nextDay ? 'primary' : 'outline'}
        aria-pressed={nextDay}
        aria-label={`Giờ ${what} của khoảng ${index + 1} thuộc ngày hôm sau`}
        title={nextDay ? `Giờ ${what} đang tính sang ngày hôm sau (+1) — bấm để bỏ` : `Bấm nếu giờ ${what} đã qua nửa đêm (ngày hôm sau, +1)`}
        className="shrink-0 px-2"
        onClick={() => onNextDayChange(!nextDay)}
      >
        <span className="sm:hidden">+1</span>
        <span className="hidden sm:inline">Hôm sau</span>
      </Button>
    </div>
  );
}

/**
 * Bộ soạn khoảng thời gian của ca: thanh thời gian trực quan + tóm tắt giờ ca / giờ công chuẩn, mỗi dòng gồm
 * giờ bắt đầu/kết thúc (+ "hôm sau" cho ca qua đêm), loại khoảng, cờ tính công / bắt buộc, mức OT
 * (chỉ các mức của bộ hệ số OT đã chọn). Kiểm tra ngay khi nhập.
 */
export const ShiftPeriodEditor: React.FC<ShiftPeriodEditorProps> = ({ form, otIndexes, otScaleSetSelected, serverError }) => {
  const { fields, append, remove, replace } = useFieldArray({ control: form.control, name: 'periods' as never });
  const watched = useWatch({ control: form.control, name: 'periods' }) as ShiftPeriodRow[] | undefined;
  const rows = useMemo(() => watched ?? [], [watched]);
  const shiftCardCount = toNumberOrNull(useWatch({ control: form.control, name: 'shiftCardCount' })) ?? 0;

  const inputs = useMemo(() => rows.map(rowToPeriodInput), [rows]);
  const issues: ShiftPeriodIssue[] = useMemo(
    () =>
      validateShiftPeriods(inputs, {
        shiftCardCount,
        otScaleSetSelected,
        allowedOtIndexes: otScaleSetSelected ? otIndexes : undefined,
      }),
    [inputs, shiftCardCount, otScaleSetSelected, otIndexes]
  );
  const timeline = useMemo(() => computeShiftTimeline(inputs), [inputs]);
  const invalidIndexes = useMemo(() => new Set(issues.filter((x) => x.index !== null).map((x) => x.index as number)), [issues]);
  const generalIssues = issues.filter((i) => i.index === null);
  const submitError = form.formState.errors.periods?.message as string | undefined;
  const outOfOrder = !isChronological(inputs);
  const groupErrorId = fieldId(s, 'periods-error');
  const hasGroupError = generalIssues.length > 0 || Boolean(serverError) || Boolean(submitError && !issues.length);

  const otOptions = useMemo(() => {
    const set = new Set(otIndexes);
    // Giữ mức đang dùng dù bộ hệ số không còn khai báo, để người dùng thấy và sửa (không âm thầm xoá).
    rows.forEach((r) => {
      const n = Number(r.otIndex);
      if (n > 0) set.add(n);
    });
    return [
      { value: '0', label: 'Không OT' },
      ...[...set].sort((a, b) => a - b).map((n) => ({ value: String(n), label: `OT${n}${otIndexes.includes(n) ? '' : ' (chưa khai báo)'}` })),
    ];
  }, [otIndexes, rows]);

  const setRow = (i: number, patch: Partial<ShiftPeriodRow>) => {
    Object.entries(patch).forEach(([k, v]) => form.setValue(`periods.${i}.${k}`, v, { shouldDirty: true }));
    form.clearErrors('periods');
  };

  /** Thêm khoảng nối tiếp: bắt đầu = mốc kết thúc muộn nhất hiện có. */
  const addPeriod = () => {
    const next = suggestNextPeriod(inputs);
    const start = splitOffset(next.start);
    const end = splitOffset(next.end);
    append(newPeriodRow({ startTime: start.time, startNextDay: start.nextDay, endTime: end.time, endNextDay: end.nextDay }) as never);
    form.clearErrors('periods');
  };

  const sortByStart = () => {
    const current = (form.getValues('periods') as ShiftPeriodRow[]) ?? [];
    replace(chronologicalOrder(current.map(rowToPeriodInput)).map((idx) => current[idx]) as never);
    form.clearErrors('periods');
  };

  return (
    <FormSection title="Khoảng thời gian" hint={`${fields.length}/20 khoảng`}>
      <ShiftTimeline timeline={timeline} invalidIndexes={invalidIndexes} />
      <p className={cn(FIELD_HELP, '!mt-0')}>
        Giờ tính từ 00:00 của ngày công. Ca qua đêm: bật “Hôm sau” cho các mốc sau nửa đêm. Khoảng nghỉ không tính công, không OT.
      </p>

      <div className="space-y-2" role="group" aria-label="Các khoảng thời gian của ca" aria-describedby={hasGroupError ? groupErrorId : undefined}>
        {fields.map((f, i) => {
          const row = rows[i] ?? newPeriodRow();
          const input = inputs[i] ?? rowToPeriodInput(row);
          const rowIssues = issues.filter((x) => x.index === i);
          const isOt = Number(row.otIndex) > 0;
          const kind = periodKind(input);
          const issuesId = fieldId(s, `periods-${i}-issues`);
          const duration = input.endOffsetMinutes - input.startOffsetMinutes;
          return (
            <div
              key={f.id}
              role="group"
              aria-label={`Khoảng ${i + 1}`}
              aria-invalid={rowIssues.length > 0 || undefined}
              aria-describedby={rowIssues.length ? issuesId : undefined}
              className={cn(
                'rounded-md border border-l-4 p-3',
                rowIssues.length ? 'border-rose-300 dark:border-rose-800' : 'border-slate-200 dark:border-slate-700',
                SEGMENT_ROW_BORDER_CLASS[kind],
                kind === 'break'
                  ? 'bg-slate-50 dark:bg-slate-800/50'
                  : kind === 'ot'
                    ? 'bg-amber-50/60 dark:bg-amber-950/20'
                    : 'bg-white dark:bg-slate-900'
              )}
              data-testid={`ta-period-row-${i}`}
              data-kind={kind}
            >
              <div className="grid grid-cols-2 items-end gap-x-4 gap-y-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_136px_auto]">
                <TimeWithNextDay
                  form={form}
                  index={i}
                  field="start"
                  label="Bắt đầu"
                  nextDay={Boolean(row.startNextDay)}
                  onNextDayChange={(v) => setRow(i, { startNextDay: v, ...(v ? { endNextDay: true } : {}) })}
                />
                <TimeWithNextDay
                  form={form}
                  index={i}
                  field="end"
                  label="Kết thúc"
                  nextDay={Boolean(row.endNextDay)}
                  onNextDayChange={(v) => setRow(i, { endNextDay: v })}
                />
                <ChoiceButtons<PeriodKindChoice>
                  label="Loại"
                  ariaLabel={`Loại của khoảng ${i + 1}`}
                  size="sm"
                  options={KIND_OPTIONS}
                  value={row.isWorking ? 'work' : 'break'}
                  onChange={(next) =>
                    setRow(
                      i,
                      next === 'work'
                        ? { isWorking: true }
                        : { isWorking: false, useForCardCount: false, isRequired: false, otIndex: '0', autoApproveOt: false }
                    )
                  }
                />
                <Select
                  id={fieldId(s, `periods-${i}-otIndex`)}
                  label="Mức OT"
                  size="sm"
                  options={otOptions}
                  value={row.otIndex ?? '0'}
                  disabled={!row.isWorking}
                  isClearable={false}
                  onChange={(v: unknown) => {
                    const next = selectValue(v) || '0';
                    setRow(i, Number(next) > 0 ? { otIndex: next, useForCardCount: false, isRequired: false } : { otIndex: '0', autoApproveOt: false });
                  }}
                />
                <div className="col-span-2 flex justify-end xl:col-span-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-8 px-0"
                    aria-label={`Xoá khoảng ${i + 1}`}
                    title={fields.length <= 1 ? 'Ca cần ít nhất một khoảng' : `Xoá khoảng ${i + 1}`}
                    disabled={fields.length <= 1}
                    onClick={() => {
                      remove(i);
                      form.clearErrors('periods');
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-rose-500 dark:text-rose-400" />
                  </Button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <FlagSwitch
                  id={fieldId(s, `periods-${i}-useForCardCount`)}
                  label="Tính công"
                  title="Thời gian của khoảng được tính vào giờ công chuẩn"
                  checked={Boolean(row.useForCardCount)}
                  disabled={!row.isWorking || isOt}
                  onChange={(v) => setRow(i, { useForCardCount: v })}
                />
                <FlagSwitch
                  id={fieldId(s, `periods-${i}-isRequired`)}
                  label="Bắt buộc có mặt"
                  title="Vắng trong khoảng này bị tính trễ / sớm / vắng"
                  checked={Boolean(row.isRequired)}
                  disabled={!row.isWorking || isOt}
                  onChange={(v) => setRow(i, { isRequired: v })}
                />
                <FlagSwitch
                  id={fieldId(s, `periods-${i}-autoApproveOt`)}
                  label="Tự duyệt OT"
                  title="Chỉ áp dụng cho khoảng có mức OT"
                  checked={Boolean(row.autoApproveOt)}
                  disabled={!isOt}
                  onChange={(v) => setRow(i, { autoApproveOt: v })}
                />
                {Number.isFinite(duration) && duration > 0 && (
                  <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatDuration(duration)}</span>
                )}
              </div>
              {rowIssues.length > 0 && (
                <ul id={issuesId} role="alert" className={cn(FIELD_ERROR, 'space-y-0.5')}>
                  {rowIssues.map((x, k) => (
                    <li key={k}>{x.message}</li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
        <div id={groupErrorId} className="space-y-2 empty:hidden">
          {generalIssues.map((x) => (
            <InlineError key={x.code}>{x.message}</InlineError>
          ))}
          {serverError && <InlineError>{serverError}</InlineError>}
          {submitError && !issues.length && <InlineError>{submitError}</InlineError>}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" onClick={addPeriod} disabled={fields.length >= 20} title="Thêm khoảng nối tiếp sau khoảng kết thúc muộn nhất">
          <Plus className="mr-1 h-4 w-4" /> Thêm khoảng
        </Button>
        {outOfOrder && (
          <Button type="button" variant="ghost" onClick={sortByStart} title="Sắp xếp lại các dòng theo giờ bắt đầu (khi lưu luôn được sắp theo giờ)">
            <ArrowDownUp className="mr-1 h-4 w-4" /> Sắp theo giờ bắt đầu
          </Button>
        )}
      </div>
    </FormSection>
  );
};
