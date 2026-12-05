import React from 'react';
import { useFieldArray } from 'react-hook-form';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Input } from '@/components/common';
import { FIELD_HELP } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { CARD_COUNT_MODE_OPTIONS, LEAVE_PAY_TYPE_OPTIONS, ROUNDING_FORMULA_OPTIONS } from '../constants';
import { FormSection, InlineError, NumberField, SelectField, SwitchRow, fieldId, formGrid } from '../../shared';
import { type CatalogSectionProps } from './catalogSection';

const MIN = 'phút';

/** Quy tắc nhận log: khung giờ nhận log quanh giờ vào/ra và khoảng chống log trùng. */
export const LogRuleFields: React.FC<CatalogSectionProps> = ({ form }) => {
  const s = 'log-rules';
  return (
    <FormSection title="Khung nhận log" hint="Tối đa 1440 phút">
      <div className={formGrid(2)}>
        <NumberField form={form} idScope={s} name="beforeTimeInMinutes" label="Trước giờ vào" min={0} max={1440} required suffix={MIN} />
        <NumberField form={form} idScope={s} name="afterTimeInMinutes" label="Sau giờ vào" min={0} max={1440} required suffix={MIN} />
        <NumberField form={form} idScope={s} name="beforeTimeOutMinutes" label="Trước giờ ra" min={0} max={1440} required suffix={MIN} />
        <NumberField form={form} idScope={s} name="afterTimeOutMinutes" label="Sau giờ ra" min={0} max={1440} required suffix={MIN} />
        <NumberField
          form={form}
          idScope={s}
          name="rejectDuplicateWithinMinutes"
          label="Bỏ log trùng trong vòng"
          min={0}
          max={60}
          required
          suffix={MIN}
          helperText="Các lần chấm cách nhau ít hơn số phút này được coi là một lần."
        />
      </div>
    </FormSection>
  );
};

/** Quy tắc đi trễ / về sớm. */
export const LateEarlyRuleFields: React.FC<CatalogSectionProps> = ({ form }) => {
  const s = 'late-early-rules';
  return (
    <FormSection title="Miễn trừ" hint="Tối đa 240 phút">
      <div className={formGrid(2)}>
        <NumberField form={form} idScope={s} name="allowLateInMinutes" label="Cho phép vào trễ" min={0} max={240} required suffix={MIN} />
        <NumberField form={form} idScope={s} name="allowEarlyOutMinutes" label="Cho phép về sớm" min={0} max={240} required suffix={MIN} />
        <SwitchRow
          control={form.control}
          idScope={s}
          name="basedOnShiftEndPoints"
          label="Tính theo mốc đầu / cuối ca"
          helper="Đo trễ từ giờ bắt đầu ca và sớm từ giờ kết thúc ca (thay vì từng khoảng bắt buộc)."
        />
        <SwitchRow control={form.control} idScope={s} name="applyOnHoliday" label="Áp dụng cả ngày lễ" />
      </div>
    </FormSection>
  );
};

/** Quy tắc chung: làm tròn giờ công, quy công, OT. */
export const GeneralRuleFields: React.FC<CatalogSectionProps> = ({ form }) => {
  const s = 'general-rules';
  const mode = form.watch('cardCountMode') as string;
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'thresholds' as never });
  const thresholdError = form.formState.errors.thresholds?.message as string | undefined;
  const modeHelper = CARD_COUNT_MODE_OPTIONS.find((o) => o.value === mode)?.helper;
  const thresholdErrorId = fieldId(s, 'thresholds-error');

  return (
    <>
      <FormSection title="Giờ công">
        <div className={formGrid(2)}>
          <NumberField form={form} idScope={s} name="workingRoundingMinutes" label="Bước làm tròn giờ công" min={0} max={60} required suffix={MIN} helperText="0 = không làm tròn." />
          <SelectField form={form} idScope={s} name="workingRoundingFormula" label="Cách làm tròn giờ công" options={ROUNDING_FORMULA_OPTIONS} required />
        </div>
      </FormSection>

      <FormSection title="Quy công">
        <SelectField
          form={form}
          idScope={s}
          name="cardCountMode"
          label="Chế độ quy công"
          options={CARD_COUNT_MODE_OPTIONS.map(({ value, label }) => ({ value, label }))}
          helperText={modeHelper}
          required
          onChanged={(next) => {
            if (next === 'Threshold' && fields.length === 0) append({ minMinutes: 240, cardCount: 0.5 } as never);
            form.clearErrors('thresholds');
          }}
        />
        {mode === 'Threshold' && (
          <div
            role="group"
            aria-label="Bậc quy công"
            aria-describedby={thresholdError ? thresholdErrorId : undefined}
            className="space-y-2 rounded-md border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/40"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                Bậc quy công <span className="font-normal tabular-nums text-slate-500 dark:text-slate-400">({fields.length}/10)</span>
              </p>
              <Button type="button" variant="outline" disabled={fields.length >= 10} onClick={() => append({ minMinutes: '', cardCount: '' } as never)}>
                <Plus className="mr-1 h-4 w-4" /> Thêm bậc
              </Button>
            </div>
            <p className={cn(FIELD_HELP, '!mt-0')}>Đủ số phút làm việc thì được số công tương ứng. Số phút và số công phải tăng dần.</p>
            {fields.map((f, i) => (
              <div key={f.id} className="grid grid-cols-[1fr_1fr_auto] items-end gap-x-4 gap-y-3">
                <Input
                  id={fieldId(s, `thresholds-${i}-minMinutes`)}
                  label={i === 0 ? 'Từ (phút)' : undefined}
                  aria-label={`Số phút bậc ${i + 1}`}
                  type="number"
                  min={1}
                  max={1440}
                  suffix={MIN}
                  {...form.register(`thresholds.${i}.minMinutes`)}
                />
                <Input
                  id={fieldId(s, `thresholds-${i}-cardCount`)}
                  label={i === 0 ? 'Số công' : undefined}
                  aria-label={`Số công bậc ${i + 1}`}
                  type="number"
                  step="0.01"
                  min={0}
                  max={3}
                  suffix="công"
                  {...form.register(`thresholds.${i}.cardCount`)}
                />
                <Button type="button" variant="ghost" size="icon" aria-label={`Xoá bậc ${i + 1}`} title={`Xoá bậc ${i + 1}`} onClick={() => remove(i)}>
                  <Trash2 className="h-4 w-4 text-rose-500 dark:text-rose-400" />
                </Button>
              </div>
            ))}
            {fields.length === 0 && <p className={cn(FIELD_HELP, '!mt-0')}>Chưa có bậc nào — bấm “Thêm bậc”.</p>}
            <InlineError id={thresholdErrorId}>{thresholdError}</InlineError>
          </div>
        )}
        <div className={formGrid(3)}>
          <NumberField form={form} idScope={s} name="cardCountDecimals" label="Số chữ số thập phân" min={0} max={3} required />
          <SelectField form={form} idScope={s} name="cardCountRoundingFormula" label="Cách làm tròn công" options={ROUNDING_FORMULA_OPTIONS} required />
          <NumberField
            form={form}
            idScope={s}
            name="cardCountIfMissingLog"
            label="Công khi thiếu log"
            min={0}
            max={3}
            step="0.01"
            helperText="Bỏ trống = tính theo giờ thực tế."
          />
        </div>
        <SwitchRow control={form.control} idScope={s} name="halfCardCountRounding" label="Làm tròn về bội số 0,5 công" />
      </FormSection>

      <FormSection title="Làm thêm giờ (OT)">
        <div className={formGrid(3)}>
          <NumberField form={form} idScope={s} name="otMinimumMinutes" label="OT tối thiểu" min={0} max={480} required suffix={MIN} />
          <NumberField form={form} idScope={s} name="otBlockMinutes" label="Block OT" min={0} max={120} required suffix={MIN} />
          <SelectField form={form} idScope={s} name="otRoundingFormula" label="Làm tròn OT" options={ROUNDING_FORMULA_OPTIONS} required />
        </div>
      </FormSection>
    </>
  );
};

/** Kiểm tra bậc quy công phía client (giống TA_THRESHOLD_NOT_INCREASING / TA_INVALID_THRESHOLD). */
export function validateThresholds(rows: { minMinutes: unknown; cardCount: unknown }[]): string | null {
  if (rows.length === 0) return 'Chế độ quy công theo ngưỡng cần ít nhất một bậc.';
  if (rows.length > 10) return 'Tối đa 10 bậc quy công.';
  let prevMin = -1;
  let prevCard = -1;
  for (let i = 0; i < rows.length; i++) {
    const min = Number(rows[i].minMinutes);
    const card = Number(rows[i].cardCount);
    if (rows[i].minMinutes === '' || !Number.isInteger(min) || min < 1 || min > 1440) return `Bậc ${i + 1}: số phút phải là số nguyên trong khoảng 1 – 1440.`;
    if (rows[i].cardCount === '' || !Number.isFinite(card) || card <= 0 || card > 3) return `Bậc ${i + 1}: số công phải trong khoảng (0, 3].`;
    if (min <= prevMin || card <= prevCard) return 'Các bậc phải có số phút tăng dần và số công tăng dần.';
    prevMin = min;
    prevCard = card;
  }
  return null;
}

/** Loại nghỉ. */
export const LeaveTypeFields: React.FC<CatalogSectionProps> = ({ form }) => {
  const s = 'leave-types';
  const payType = form.watch('payType') as string;
  const deductBalance = Boolean(form.watch('deductBalance'));
  const unitError = form.formState.errors.allowDay?.message as string | undefined;
  const unitErrorId = fieldId(s, 'units-error');
  return (
    <>
      <FormSection title="Hưởng lương">
        <div className={formGrid(2)}>
          <SelectField
            form={form}
            idScope={s}
            name="payType"
            label="Hình thức"
            options={LEAVE_PAY_TYPE_OPTIONS}
            required
            onChanged={(next) => {
              if (next !== 'Paid') {
                form.setValue('deductBalance', false, { shouldDirty: true });
                form.setValue('debitsCompOff', false, { shouldDirty: true });
              }
            }}
          />
          <SwitchRow
            control={form.control}
            idScope={s}
            name="deductBalance"
            label="Trừ quỹ phép"
            helper={payType === 'Paid' ? 'Ngày nghỉ được trừ vào quỹ phép năm.' : 'Chỉ loại nghỉ có lương mới được trừ quỹ phép.'}
            disabled={payType !== 'Paid'}
            onChanged={(checked) => {
              if (checked) form.setValue('debitsCompOff', false, { shouldDirty: true });
            }}
            className="self-end"
          />
          <SwitchRow
            control={form.control}
            idScope={s}
            name="debitsCompOff"
            label="Trừ sổ nghỉ bù"
            helper={
              payType !== 'Paid'
                ? 'Chỉ loại nghỉ có lương mới được trừ sổ nghỉ bù.'
                : deductBalance
                  ? 'Loại nghỉ đã trừ quỹ phép thì không trừ sổ nghỉ bù.'
                  : 'Đơn nghỉ loại này dùng phút trong sổ nghỉ bù (OT bù đã nhân hệ số).'
            }
            disabled={payType !== 'Paid' || deductBalance}
          />
        </div>
      </FormSection>

      <FormSection title="Đơn vị đăng ký" hint="Cho phép ít nhất một đơn vị">
        <div role="group" aria-label="Đơn vị đăng ký" aria-describedby={unitError ? unitErrorId : undefined} className={formGrid(3)}>
          <SwitchRow control={form.control} idScope={s} name="allowDay" label="Cả ngày" onChanged={() => form.clearErrors('allowDay')} />
          <SwitchRow control={form.control} idScope={s} name="allowHalfDay" label="Nửa ngày" onChanged={() => form.clearErrors('allowDay')} />
          <SwitchRow control={form.control} idScope={s} name="allowHour" label="Theo giờ" onChanged={() => form.clearErrors('allowDay')} />
        </div>
        <InlineError id={unitErrorId}>{unitError}</InlineError>
      </FormSection>

      <FormSection title="Khác">
        <SwitchRow control={form.control} idScope={s} name="requiresAttachment" label="Bắt buộc đính kèm chứng từ" />
        <div className={formGrid(2)}>
          <NumberField form={form} idScope={s} name="maxDaysPerRequest" label="Tối đa mỗi đơn" min={0.5} max={365} step="0.5" suffix="ngày" helperText="Bỏ trống = không giới hạn." />
          <NumberField form={form} idScope={s} name="orderIndex" label="Thứ tự hiển thị" min={0} required />
        </div>
      </FormSection>
    </>
  );
};
