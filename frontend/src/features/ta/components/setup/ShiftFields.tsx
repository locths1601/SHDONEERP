import React, { useMemo } from 'react';
import { useWatch } from 'react-hook-form';
import { Textarea } from '@/components/common';
import type { SelectOption } from '@/components/common';
import { NONE_OPTION } from '../../constants';
import { useTaActiveItems } from '../../hooks/useTaSetup';
import type { TaConfigItem, TaShift } from '../../types';
import {
  FormSection,
  NumberField,
  SelectField,
  SwitchRow,
  fieldId,
  formGrid,
  refLabel,
  sameScope,
  type CatalogSectionProps,
} from './formParts';
import { ShiftPeriodEditor } from './ShiftPeriodEditor';

const s = 'shifts';

/** Lựa chọn tham chiếu: mục đang dùng cùng phạm vi + giữ lựa chọn hiện tại (dù đã ngừng dùng). */
function useRefOptions<T extends TaConfigItem>(
  items: T[] | undefined,
  scopeLegalEntityId: string | null,
  current: { id?: string | null; code?: string | null } | null
): SelectOption[] {
  return useMemo(() => {
    const list = sameScope(items ?? [], scopeLegalEntityId);
    const options: SelectOption[] = [{ value: NONE_OPTION, label: '— Không chọn —' }, ...list.map((x) => ({ value: x.id, label: refLabel(x) }))];
    if (current?.id && !list.some((x) => x.id === current.id)) {
      options.push({ value: current.id, label: `${current.code ?? 'Mục hiện tại'} (ngừng dùng / khác phạm vi)` });
    }
    return options;
  }, [items, scopeLegalEntityId, current?.id, current?.code]);
}

/** Ca làm việc: thông tin chung, quy tắc áp dụng, bộ hệ số OT và bộ soạn khoảng thời gian. */
export const ShiftFields: React.FC<CatalogSectionProps<TaShift> & { periodServerError?: string }> = ({
  form,
  scopeLegalEntityId,
  isOpen,
  item,
  periodServerError,
}) => {
  const { data: logRules } = useTaActiveItems('log-rules', isOpen);
  const { data: lateEarlyRules } = useTaActiveItems('late-early-rules', isOpen);
  const { data: generalRules } = useTaActiveItems('general-rules', isOpen);
  const { data: otSets } = useTaActiveItems('ot-scale-sets', isOpen);

  const logOptions = useRefOptions(logRules, scopeLegalEntityId, item ? { id: item.logRuleId, code: item.logRuleCode } : null);
  const lateOptions = useRefOptions(lateEarlyRules, scopeLegalEntityId, item ? { id: item.lateEarlyRuleId, code: item.lateEarlyRuleCode } : null);
  const generalOptions = useRefOptions(generalRules, scopeLegalEntityId, item ? { id: item.generalRuleId, code: item.generalRuleCode } : null);
  const otSetOptions = useRefOptions(otSets, scopeLegalEntityId, item ? { id: item.otScaleSetId, code: item.otScaleSetCode } : null);

  const otScaleSetId = useWatch({ control: form.control, name: 'otScaleSetId' }) as string;
  const otScaleSetSelected = Boolean(otScaleSetId && otScaleSetId !== NONE_OPTION);
  const otIndexes = useMemo(() => {
    const set = (otSets ?? []).find((x) => x.id === otScaleSetId);
    return set ? [...new Set(set.lines.map((l) => l.otIndex))].sort((a, b) => a - b) : [];
  }, [otSets, otScaleSetId]);

  return (
    <>
      <FormSection title="Thông tin ca">
        <div className={formGrid(2)}>
          <NumberField
            form={form}
            idScope={s}
            name="shiftCardCount"
            label="Công của ca"
            min={0}
            max={3}
            step="0.01"
            required
            suffix="công"
            helperText="0 – 3 công (vd. 1 = một công)."
          />
          <SwitchRow
            control={form.control}
            idScope={s}
            name="isAttendanceExempt"
            label="Miễn chấm công"
            helper="Không cần log vẫn đủ công."
            className="self-start sm:mt-5"
          />
        </div>
        <Textarea
          id={fieldId(s, 'description')}
          label="Mô tả"
          rows={2}
          error={form.formState.errors.description?.message as string | undefined}
          {...form.register('description', { maxLength: { value: 500, message: 'Mô tả tối đa 500 ký tự.' } })}
        />
      </FormSection>

      <FormSection title="Quy tắc áp dụng" hint="Chỉ hiện mục đang dùng, dùng chung hoặc cùng pháp nhân">
        <div className={formGrid(2)}>
          <SelectField form={form} idScope={s} name="logRuleId" label="Quy tắc nhận log" options={logOptions} />
          <SelectField form={form} idScope={s} name="lateEarlyRuleId" label="Quy tắc trễ / sớm" options={lateOptions} />
          <SelectField form={form} idScope={s} name="generalRuleId" label="Quy tắc chung" options={generalOptions} />
          <SelectField
            form={form}
            idScope={s}
            name="otScaleSetId"
            label="Bộ hệ số OT"
            options={otSetOptions}
            helperText={otScaleSetSelected ? `Mức OT có sẵn: ${otIndexes.map((n) => `OT${n}`).join(', ') || '—'}` : 'Bắt buộc khi ca có khoảng OT.'}
            onChanged={() => form.clearErrors('periods')}
          />
        </div>
      </FormSection>

      <ShiftPeriodEditor form={form} otIndexes={otIndexes} otScaleSetSelected={otScaleSetSelected} serverError={periodServerError} />
    </>
  );
};
