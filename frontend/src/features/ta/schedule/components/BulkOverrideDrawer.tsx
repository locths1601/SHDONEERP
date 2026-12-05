import React, { useEffect, useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Button, DatePicker, Select, SideDrawer, Textarea } from '@/components/common';
import type { SelectOption } from '@/components/common';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import {
  ALL_SCOPES,
  useDrawerInitialFocus,
  addDays,
  inclusiveDayCount,
  isoDayOfWeek,
  toIsoDate,
  formatOffsetRange,
  TaMutationBanner,
  FormSection,
  formGrid,
  refLabel,
  sameScope,
  selectValue,
  EmployeeMultiSelect,
} from '../../shared';
import { MAX_BULK_EMPLOYEES, MAX_RANGE_DAYS } from '../constants';
import { useTaActiveItems } from '../../setup';
import { useBulkUpsertTaOverrides } from '../hooks/useTaSchedule';
import { hasUnsavedOverrideDays } from '../utils/overrideWrite';
import { WeekdayToggleGroup } from './WeekdayToggleGroup';

/** Giá trị điền sẵn khi mở từ một ngữ cảnh cụ thể (vd. bấm "Đổi ca ngày này" trên bảng phân ca). */
export interface BulkOverrideInitial {
  employeeIds?: string[];
  fromDate?: string;
  toDate?: string;
  legalEntityId?: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  legalEntities: LegalEntityLookupDto[];
  defaultLegalEntityId?: string;
  /** Tuỳ chọn: điền sẵn nhân viên / khoảng ngày / pháp nhân mỗi lần mở. Bỏ trống = form trống như cũ. */
  initial?: BulkOverrideInitial | null;
}

interface FormValues {
  legalEntityId: string;
  employeeIds: string[];
  fromDate: string;
  toDate: string;
  isoDaysOfWeek: number[];
  dailyPatternId: string;
  reason: string;
}

const id = (k: string) => `ta-bulk-override-${k}`;

const buildDefaults = (le?: string, initial?: BulkOverrideInitial | null): FormValues => {
  const today = toIsoDate(new Date());
  const fromDate = initial?.fromDate || today;
  const toDate = initial?.toDate && initial.toDate >= fromDate ? initial.toDate : fromDate;
  return {
    legalEntityId: initial?.legalEntityId ?? le ?? '',
    employeeIds: initial?.employeeIds ? [...initial.employeeIds] : [],
    fromDate,
    toDate,
    isoDaysOfWeek: [],
    dailyPatternId: '',
    reason: '',
  };
};

/** Số ngày thực sự được đổi ca trong khoảng (theo các thứ đã chọn). */
export function countAffectedDays(fromDate: string, toDate: string, isoDays: number[]): number {
  const total = inclusiveDayCount(fromDate, toDate);
  if (!isoDays.length) return total;
  let n = 0;
  for (let i = 0; i < total && i < 400; i++) if (isoDays.includes(isoDayOfWeek(addDays(fromDate, i)))) n++;
  return n;
}

/** Đổi ca hàng loạt: gán một mẫu ngày cho nhiều nhân viên × nhiều ngày (ghi đè ngày đã đổi ca). */
export const BulkOverrideDrawer: React.FC<Props> = ({ isOpen, onClose, legalEntities, defaultLegalEntityId, initial }) => {
  const mutation = useBulkUpsertTaOverrides();
  const { control, register, handleSubmit, reset, watch, setValue, setError, clearErrors, formState } = useForm<FormValues>({
    defaultValues: buildDefaults(defaultLegalEntityId, initial),
  });
  const { errors, isDirty } = formState;

  useEffect(() => {
    if (isOpen) {
      mutation.reset();
      reset(buildDefaults(defaultLegalEntityId, initial));
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Đã điền sẵn nhân viên + ngày → đưa con trỏ thẳng tới ô còn thiếu (mẫu ngày).
  useDrawerInitialFocus(isOpen, `#${id(initial?.employeeIds?.length ? 'dailyPattern' : 'legalEntity')}`);

  const legalEntityId = watch('legalEntityId');
  const fromDate = watch('fromDate');
  const toDate = watch('toDate');
  const isoDays = watch('isoDaysOfWeek');
  const employeeIds = watch('employeeIds');

  const { data: dailyPatterns = [] } = useTaActiveItems('daily-patterns', isOpen);
  const patternOptions = useMemo<SelectOption[]>(
    () =>
      sameScope(dailyPatterns, legalEntityId || null).map((p) => ({
        value: p.id,
        label: refLabel(p),
        sublabel: p.shiftId ? formatOffsetRange(p.startOffsetMinutes, p.endOffsetMinutes) || p.shiftName || undefined : 'Ngày nghỉ',
      })),
    [dailyPatterns, legalEntityId]
  );
  const legalEntityOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))],
    [legalEntities]
  );

  const dayCount = inclusiveDayCount(fromDate, toDate);
  const affectedDays = countAffectedDays(fromDate, toDate, isoDays);
  const totalChanges = employeeIds.length * affectedDays;

  const onSubmit = async (v: FormValues) => {
    let ok = true;
    if (!v.employeeIds.length) {
      setError('employeeIds', { type: 'manual', message: 'Chọn ít nhất một nhân viên.' });
      ok = false;
    }
    if (!v.fromDate || !v.toDate || v.toDate < v.fromDate) {
      setError('toDate', { type: 'manual', message: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.' });
      ok = false;
    } else if (inclusiveDayCount(v.fromDate, v.toDate) > MAX_RANGE_DAYS) {
      setError('toDate', { type: 'manual', message: `Khoảng ngày tối đa ${MAX_RANGE_DAYS} ngày.` });
      ok = false;
    } else if (countAffectedDays(v.fromDate, v.toDate, v.isoDaysOfWeek) === 0) {
      setError('toDate', { type: 'manual', message: 'Không có ngày nào trong khoảng khớp các thứ đã chọn.' });
      ok = false;
    }
    if (!ok) return;
    try {
      const result = await mutation.mutateAsync({
        employeeIds: v.employeeIds,
        fromDate: v.fromDate,
        toDate: v.toDate,
        dailyPatternId: v.dailyPatternId,
        source: 'Manual',
        reason: v.reason.trim() || null,
        isoDaysOfWeek: v.isoDaysOfWeek.length ? [...v.isoDaysOfWeek].sort() : null,
      });
      // Còn ngày chưa lưu (lô bị người khác tranh chấp): giữ form để lưu lại, ngày đã lưu chỉ bị ghi đè.
      if (!hasUnsavedOverrideDays(result)) onClose();
    } catch {
      // REFERENCE_SCOPE_MISMATCH / INVALID_DATE_RANGE / 403… hiển thị ở banner.
    }
  };

  const isSubmitting = mutation.isPending;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      title="Đổi ca hàng loạt"
      subtitle="Gán mẫu ngày cho nhiều nhân viên trong một khoảng ngày (ghi đè ngày đã đổi ca)"
      footer={
        <div className="flex w-full min-w-0 items-center justify-between gap-3">
          <span
            className="min-w-0 truncate text-xs tabular-nums text-slate-600 dark:text-slate-300"
            aria-live="polite"
            title={`${employeeIds.length} nhân viên × ${affectedDays} ngày = ${totalChanges} ngày công được đổi ca`}
          >
            <strong className="text-slate-900 dark:text-slate-100">{employeeIds.length}</strong> nhân viên ×{' '}
            <strong className="text-slate-900 dark:text-slate-100">{affectedDays}</strong> ngày
            <span className="hidden sm:inline"> = {totalChanges} lượt đổi ca</span>
          </span>
          <div className="flex shrink-0 items-center gap-3">
            <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
              Hủy
            </Button>
            <Button onClick={handleSubmit(onSubmit)} isLoading={isSubmitting}>
              Đổi ca
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <TaMutationBanner error={mutation.error} />

        <FormSection title="Nhân viên">
          <Controller
            name="legalEntityId"
            control={control}
            render={({ field }) => (
              <Select
                id={id('legalEntity')}
                label="Pháp nhân"
                options={legalEntityOptions}
                value={field.value || ALL_SCOPES}
                onChange={(v: unknown) => {
                  const next = selectValue(v);
                  field.onChange(next === ALL_SCOPES ? '' : next);
                  setValue('employeeIds', []);
                  setValue('dailyPatternId', '');
                  clearErrors(['employeeIds', 'dailyPatternId']);
                }}
                isClearable={false}
                searchable={legalEntityOptions.length > 8}
                helperText="Lọc nhân viên và mẫu ngày riêng của pháp nhân. Không chọn: chỉ dùng được mẫu ngày dùng chung."
              />
            )}
          />

          <Controller
            name="employeeIds"
            control={control}
            render={({ field }) => (
              <EmployeeMultiSelect
                id={id('employees')}
                value={field.value}
                onChange={(ids) => {
                  field.onChange(ids);
                  clearErrors('employeeIds');
                }}
                legalEntityId={legalEntityId || undefined}
                max={MAX_BULK_EMPLOYEES}
                error={errors.employeeIds?.message}
              />
            )}
          />
        </FormSection>

        <FormSection title="Khoảng ngày" hint={`${affectedDays}/${dayCount} ngày được đổi ca`}>
          <div className={formGrid(2)}>
            <Controller
              name="fromDate"
              control={control}
              rules={{ required: 'Chọn ngày bắt đầu.' }}
              render={({ field }) => (
                <DatePicker
                  id={id('from')}
                  label="Từ ngày"
                  required
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v);
                    if (v && (!toDate || toDate < v)) setValue('toDate', v);
                    clearErrors('toDate');
                  }}
                  isClearable={false}
                  error={errors.fromDate?.message}
                />
              )}
            />
            <Controller
              name="toDate"
              control={control}
              rules={{ required: 'Chọn ngày kết thúc.' }}
              render={({ field }) => (
                <DatePicker
                  id={id('to')}
                  label="Đến ngày"
                  required
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v);
                    clearErrors('toDate');
                  }}
                  minDate={fromDate || undefined}
                  maxDate={fromDate ? addDays(fromDate, MAX_RANGE_DAYS - 1) : undefined}
                  isClearable={false}
                  error={errors.toDate?.message}
                  helperText={`${dayCount} ngày (tối đa ${MAX_RANGE_DAYS}).`}
                />
              )}
            />
          </div>

          <WeekdayToggleGroup
            label="Chỉ áp dụng các thứ"
            helperText="Không chọn thứ nào = áp dụng mọi ngày trong khoảng."
            value={isoDays}
            onChange={(next) => {
              setValue('isoDaysOfWeek', next, { shouldDirty: true });
              clearErrors('toDate');
            }}
          />
        </FormSection>

        <FormSection title="Ca áp dụng">
          <Controller
            name="dailyPatternId"
            control={control}
            rules={{ required: 'Chọn mẫu ngày.' }}
            render={({ field }) => (
              <Select
                id={id('dailyPattern')}
                label="Mẫu ngày áp dụng"
                required
                options={patternOptions}
                value={field.value}
                onChange={(v: unknown) => field.onChange(selectValue(v))}
                placeholder="Chọn mẫu ngày (ca hoặc ngày nghỉ)"
                searchable={patternOptions.length > 8}
                isClearable={false}
                error={errors.dailyPatternId?.message}
                helperText="Ngày đã đổi ca trước đó trong khoảng sẽ bị ghi đè bằng mẫu ngày này."
              />
            )}
          />

          <Textarea
            id={id('reason')}
            label="Lý do"
            rows={2}
            error={errors.reason?.message}
            {...register('reason', { maxLength: { value: 500, message: 'Lý do tối đa 500 ký tự.' } })}
          />
        </FormSection>
      </form>
    </SideDrawer>
  );
};
