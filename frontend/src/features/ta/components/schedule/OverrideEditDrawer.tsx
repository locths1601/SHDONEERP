import React, { useEffect, useMemo, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useIsFetching } from '@tanstack/react-query';
import { Button, Select, SideDrawer, Textarea } from '@/components/common';
import type { SelectOption } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_LABEL } from '@/lib/controlSize';
import { useDrawerInitialFocus } from '../../hooks/useDrawerInitialFocus';
import { useTaActiveItems } from '../../hooks/useTaSetup';
import { TA_SCHEDULE_QUERY_KEY, useUpdateTaOverride } from '../../hooks/useTaSchedule';
import type { TaDailyOverride } from '../../types';
import { formatDateVi, isoDayOfWeek } from '../../utils/dates';
import { formatWeekdayDateVi } from '../../utils/schedule';
import { formatOffsetRange } from '../../utils/timeOffset';
import { OverrideSourceBadge } from '../TaBadges';
import { TaMutationBanner } from '../TaMutationBanner';
import { FormSection, formGrid, refLabel, sameScope, selectValue } from '../setup/formParts';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  item: TaDailyOverride | null;
}

interface FormValues {
  dailyPatternId: string;
  reason: string;
}

const id = (k: string) => `ta-override-${k}`;

/** Sửa một ngày đổi ca: mẫu ngày + lý do. */
export const OverrideEditDrawer: React.FC<Props> = ({ isOpen, onClose, item }) => {
  const mutation = useUpdateTaOverride();
  const isListFetching = useIsFetching({ queryKey: TA_SCHEDULE_QUERY_KEY }) > 0;
  const rowVersionRef = useRef<string | null>(item?.rowVersionBase64 ?? null);
  const defaults = (): FormValues => ({ dailyPatternId: item?.dailyPatternId ?? '', reason: item?.reason ?? '' });
  const { control, register, handleSubmit, reset, formState } = useForm<FormValues>({ defaultValues: defaults() });

  useEffect(() => {
    if (isOpen) {
      mutation.reset();
      rowVersionRef.current = item?.rowVersionBase64 ?? null;
      reset(defaults());
    }
  }, [isOpen, item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useDrawerInitialFocus(isOpen, `#${id('dailyPattern')}`, item?.id);

  const { data: dailyPatterns = [] } = useTaActiveItems('daily-patterns', isOpen);
  const options = useMemo<SelectOption[]>(() => {
    const list = sameScope(dailyPatterns, item?.legalEntityId ?? null);
    const opts: SelectOption[] = list.map((p) => ({
      value: p.id,
      label: refLabel(p),
      sublabel: p.shiftId ? formatOffsetRange(p.startOffsetMinutes, p.endOffsetMinutes) || undefined : 'Ngày nghỉ',
    }));
    if (item && !list.some((p) => p.id === item.dailyPatternId)) {
      opts.push({ value: item.dailyPatternId, label: `${item.dailyPatternCode} — ${item.dailyPatternName} (ngừng dùng)` });
    }
    return opts;
  }, [dailyPatterns, item]);

  const onSubmit = async (v: FormValues) => {
    if (!item) return;
    try {
      await mutation.mutateAsync({
        id: item.id,
        payload: { dailyPatternId: v.dailyPatternId, reason: v.reason.trim() || null, rowVersionBase64: rowVersionRef.current ?? '' },
      });
      onClose();
    } catch {
      // 403 / 409 / lỗi khác: hiển thị ở banner trong form.
    }
  };

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty}
      title="Sửa đổi ca"
      subtitle={item ? `${item.employeeName ?? ''} ${item.employeeCode} · ${formatDateVi(item.workDate)}`.trim() : undefined}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button onClick={handleSubmit(onSubmit)} isLoading={mutation.isPending}>
            Lưu thay đổi
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <TaMutationBanner
          error={mutation.error}
          isReloading={isListFetching}
          onReloadLatest={() => {
            mutation.reset();
            rowVersionRef.current = item?.rowVersionBase64 ?? null;
            reset(defaults());
          }}
        />

        {item && (
          <FormSection title="Ngày đổi ca" hint="Không đổi được nhân viên và ngày — xoá rồi tạo đổi ca mới nếu cần">
            <dl className={formGrid(3)}>
              <div className="min-w-0">
                <dt className={FIELD_LABEL}>Nhân viên</dt>
                <dd className="min-w-0">
                  <EmployeeNameTag employeeId={item.employeeId} name={item.employeeName ?? item.employeeCode} code={item.employeeCode} nameClassName="text-sm" />
                  {item.legalEntityName && <p className="truncate text-xs text-slate-500 dark:text-slate-400" title={item.legalEntityName}>{item.legalEntityName}</p>}
                </dd>
              </div>
              <div>
                <dt className={FIELD_LABEL}>Ngày</dt>
                <dd className="text-sm tabular-nums text-slate-900 dark:text-slate-100">{formatWeekdayDateVi(item.workDate, isoDayOfWeek(item.workDate))}</dd>
              </div>
              <div>
                <dt className={FIELD_LABEL}>Nguồn</dt>
                <dd>
                  <OverrideSourceBadge source={item.source} size="md" />
                </dd>
              </div>
            </dl>
          </FormSection>
        )}

        <FormSection title="Ca áp dụng">
          <Controller
            name="dailyPatternId"
            control={control}
            rules={{ required: 'Chọn mẫu ngày.' }}
            render={({ field }) => (
              <Select
                id={id('dailyPattern')}
                label="Mẫu ngày"
                required
                options={options}
                value={field.value}
                onChange={(v: unknown) => field.onChange(selectValue(v))}
                searchable={options.length > 8}
                isClearable={false}
                error={formState.errors.dailyPatternId?.message}
                helperText="Chỉ mẫu ngày đang dùng, dùng chung hoặc cùng pháp nhân với nhân viên."
              />
            )}
          />
          <Textarea
            id={id('reason')}
            label="Lý do"
            rows={2}
            {...register('reason', { maxLength: { value: 500, message: 'Lý do tối đa 500 ký tự.' } })}
            error={formState.errors.reason?.message}
          />
        </FormSection>
      </form>
    </SideDrawer>
  );
};
