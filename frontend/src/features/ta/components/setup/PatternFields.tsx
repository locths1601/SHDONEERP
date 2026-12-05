import React, { useMemo } from 'react';
import { useWatch } from 'react-hook-form';
import type { SelectOption } from '@/components/common';
import { FIELD_HELP } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { ISO_WEEKDAYS, NONE_OPTION } from '../../constants';
import { useTaActiveItems } from '../../hooks/useTaSetup';
import type { TaDailyPattern, TaWeeklyPattern } from '../../types';
import { formatOffsetRange } from '../../utils/timeOffset';
import { FormSection, SelectField, SwitchRow, formGrid, refLabel, sameScope, type CatalogSectionProps } from './formParts';

/** Thứ tự trường mẫu ngày của mẫu tuần (Thứ 2 → Chủ nhật). */
export const WEEK_DAY_FIELDS = [
  'monPatternId',
  'tuePatternId',
  'wedPatternId',
  'thuPatternId',
  'friPatternId',
  'satPatternId',
  'sunPatternId',
] as const;

export const WEEK_DAY_CODE_FIELDS = [
  'monPatternCode',
  'tuePatternCode',
  'wedPatternCode',
  'thuPatternCode',
  'friPatternCode',
  'satPatternCode',
  'sunPatternCode',
] as const;

/** Mẫu ngày: một ca hoặc ngày nghỉ. */
export const DailyPatternFields: React.FC<CatalogSectionProps<TaDailyPattern>> = ({ form, scopeLegalEntityId, isOpen, item }) => {
  const s = 'daily-patterns';
  const { data: shifts } = useTaActiveItems('shifts', isOpen);
  const shiftId = useWatch({ control: form.control, name: 'shiftId' }) as string;
  const isOff = !shiftId || shiftId === NONE_OPTION;

  const options = useMemo<SelectOption[]>(() => {
    const list = sameScope(shifts ?? [], scopeLegalEntityId);
    const opts: SelectOption[] = [
      { value: NONE_OPTION, label: 'Ngày nghỉ (không có ca)' },
      ...list.map((x) => ({
        value: x.id,
        label: refLabel(x),
        sublabel: formatOffsetRange(x.startOffsetMinutes, x.endOffsetMinutes) || undefined,
      })),
    ];
    if (item?.shiftId && !list.some((x) => x.id === item.shiftId)) {
      opts.push({ value: item.shiftId, label: `${item.shiftCode ?? 'Ca hiện tại'} (ngừng dùng / khác phạm vi)` });
    }
    return opts;
  }, [shifts, scopeLegalEntityId, item?.shiftId, item?.shiftCode]);

  return (
    <FormSection title="Ca trong ngày">
      <div className={formGrid(2)}>
        <SelectField
          form={form}
          idScope={s}
          name="shiftId"
          label="Ca làm việc"
          options={options}
          required
          helperText="Chọn “Ngày nghỉ” cho mẫu ngày không đi làm (vd. Chủ nhật)."
          onChanged={(next) => {
            if (!next || next === NONE_OPTION) form.setValue('requiredOneShift', false, { shouldDirty: true });
          }}
        />
        <SwitchRow
          control={form.control}
          idScope={s}
          name="requiredOneShift"
          label="Bắt buộc đi làm"
          helper={isOff ? 'Ngày nghỉ luôn không bắt buộc.' : 'Không có log trong ngày thì tính vắng.'}
          disabled={isOff}
          className="self-start sm:mt-5"
        />
      </div>
    </FormSection>
  );
};

/** Mẫu tuần: chọn mẫu ngày cho từng thứ. */
export const WeeklyPatternFields: React.FC<CatalogSectionProps<TaWeeklyPattern>> = ({ form, scopeLegalEntityId, isOpen, item }) => {
  const s = 'weekly-patterns';
  const { data: dailyPatterns } = useTaActiveItems('daily-patterns', isOpen);
  const selectedIds = useWatch({ control: form.control, name: [...WEEK_DAY_FIELDS] }) as (string | undefined)[];

  const scoped = useMemo(() => sameScope(dailyPatterns ?? [], scopeLegalEntityId), [dailyPatterns, scopeLegalEntityId]);
  const baseOptions = useMemo<SelectOption[]>(
    () =>
      scoped.map((x) => ({
        value: x.id,
        label: refLabel(x),
        sublabel: x.shiftId ? formatOffsetRange(x.startOffsetMinutes, x.endOffsetMinutes) || x.shiftName || undefined : 'Ngày nghỉ',
      })),
    [scoped]
  );

  const optionsFor = (dayIdx: number): SelectOption[] => {
    const currentId = item?.[WEEK_DAY_FIELDS[dayIdx]];
    if (currentId && !baseOptions.some((o) => o.value === currentId)) {
      return [...baseOptions, { value: currentId, label: `${item?.[WEEK_DAY_CODE_FIELDS[dayIdx]] ?? 'Mẫu hiện tại'} (ngừng dùng / khác phạm vi)` }];
    }
    return baseOptions;
  };

  // Tóm tắt trực tiếp: số ngày làm / nghỉ theo các mẫu ngày đang chọn.
  const summary = useMemo(() => {
    const byId = new Map(scoped.map((d) => [d.id, d]));
    let work = 0;
    let off = 0;
    selectedIds.forEach((id) => {
      const d = id ? byId.get(id) : undefined;
      if (!d) return;
      if (d.shiftId) work++;
      else off++;
    });
    return { work, off, chosen: selectedIds.filter(Boolean).length };
  }, [scoped, selectedIds]);

  return (
    <FormSection
      title="Mẫu ngày theo thứ"
      hint={summary.chosen > 0 ? `${summary.work} ngày làm · ${summary.off} ngày nghỉ` : 'Chọn mẫu ngày cho đủ 7 thứ'}
    >
      <p className={cn(FIELD_HELP, '!mt-0')}>Chỉ hiện mẫu ngày đang dùng, dùng chung hoặc cùng pháp nhân.</p>
      <div className={cn(formGrid(2), 'xl:grid-cols-3')}>
        {ISO_WEEKDAYS.map((d, idx) => (
          <SelectField
            key={d.iso}
            form={form}
            idScope={s}
            name={WEEK_DAY_FIELDS[idx]}
            label={d.long}
            options={optionsFor(idx)}
            required
            placeholder="Chọn mẫu ngày"
          />
        ))}
      </div>
    </FormSection>
  );
};
