import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch, type Control, type FieldPath } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Calculator, Plus, Trash2 } from 'lucide-react';
import { Button, EmptyState, Input, Select, Switch, SideDrawer, TimePicker } from '@/components/common';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { FIELD_ERROR, FORM_GRID } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { FormSection, asTaApiError, sameScope, selectValue } from '../../shared';
import { useSimulateShift, useTaActiveItems } from '../hooks/useTaSetup';
import type { TaLeaveType, TaShift, TaShiftSimulationResult, TaSimLeaveUnit } from '../types';
import {
  SIM_LIMITS,
  defaultSimulationValues,
  fromMinutes,
  serverFieldPath,
  simulationSchema,
  toMinutes,
  toSimulationRequest,
  type SimulationFormValues,
} from '../utils/simulationForm';
import { ShiftSimulationResult } from './ShiftSimulationResult';

interface ShiftSimulationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  shift: TaShift | null;
  legalEntities: LegalEntityLookupDto[];
  /** Pháp nhân đang lọc trên màn (ưu tiên làm mặc định cho ca dùng chung). */
  defaultLegalEntityId?: string;
}

const NOT_FOUND_CODE = 'TA_SIMULATION_NOT_FOUND';
const NOT_FOUND_MESSAGE =
  'Không giả lập được với pháp nhân này: ca không dùng được cho pháp nhân đã chọn, hoặc loại nghỉ không dùng được cho pháp nhân / đơn vị nghỉ đã chọn.';

const DAY_KIND_OPTIONS = [
  { value: 'Required', label: 'Ngày làm bắt buộc' },
  { value: 'Optional', label: 'Ngày nghỉ tuần có ca' },
  { value: 'Holiday', label: 'Ngày lễ' },
];
const LEAVE_UNIT_OPTIONS: { value: TaSimLeaveUnit; label: string }[] = [
  { value: 'Day', label: 'Cả ngày' },
  { value: 'HalfDay', label: 'Nửa ngày' },
  { value: 'Hour', label: 'Theo giờ' },
];
const MISSION_UNIT_OPTIONS = [
  { value: 'Day', label: 'Cả ngày' },
  { value: 'HalfDay', label: 'Nửa ngày' },
  { value: 'Hour', label: 'Theo giờ' },
  { value: 'MultiDay', label: 'Nhiều ngày' },
];
const SESSION_OPTIONS = [
  { value: 'AM', label: 'Sáng' },
  { value: 'PM', label: 'Chiều' },
];
const NO_SESSION = '__NONE__';
const OT_MODE_OPTIONS = [
  { value: 'TimeRange', label: 'Khoảng giờ' },
  { value: 'ByHour', label: 'Theo số giờ' },
];
const COMPENSATION_OPTIONS = [
  { value: 'Pay', label: 'Trả tiền' },
  { value: 'CompOff', label: 'Nghỉ bù' },
];

const simId = (key: string) => `ta-sim-${key}`;
const toNullableNumber = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v));
const toZeroNumber = (v: unknown) => (v === '' || v === null || v === undefined ? 0 : Number(v));

type SimControl = Control<SimulationFormValues>;

/** Lỗi gắn với một ô (từ zod hoặc từ lỗi theo trường của máy chủ). */
function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className={FIELD_ERROR}>
      {message}
    </p>
  );
}

/** Ô giờ "HH:mm" + nút "Hôm sau"; giá trị form là phút kể từ 00:00 của ngày công. */
function SimTimeField({
  control,
  name,
  id,
  label,
  nextDayLabel,
}: {
  control: SimControl;
  name: FieldPath<SimulationFormValues>;
  id: string;
  label: string;
  nextDayLabel: string;
}) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => {
        const minutes = typeof field.value === 'number' && Number.isFinite(field.value) ? field.value : null;
        const parts = minutes === null ? null : fromMinutes(minutes);
        const nextDay = parts?.nextDay ?? false;
        return (
          <div className="min-w-0">
            <div className="flex min-w-0 items-end gap-1.5">
              <div className="w-36 min-w-0">
                <label htmlFor={id} className="sr-only">
                  {label}
                </label>
                <TimePicker
                  id={id}
                  value={parts?.hhmm ?? ''}
                  onChange={(v) => field.onChange(v ? toMinutes(v, nextDay) : null)}
                  isClearable={false}
                  size="md"
                />
              </div>
              <Button
                type="button"
                size="md"
                variant={nextDay ? 'primary' : 'outline'}
                aria-pressed={nextDay}
                aria-label={nextDayLabel}
                title={nextDay ? 'Giờ này thuộc ngày hôm sau (+1) — bấm để bỏ' : 'Bấm nếu giờ này đã qua nửa đêm (ngày hôm sau, +1)'}
                className="shrink-0 px-2"
                disabled={parts === null}
                onClick={() => parts && field.onChange(toMinutes(parts.hhmm, !nextDay))}
              >
                +1
              </Button>
            </div>
            <FieldError message={fieldState.error?.message} />
          </div>
        );
      }}
    />
  );
}

/** Ô chọn gắn react-hook-form (giá trị chuỗi; `nullable` = có lựa chọn "—" ứng với null). */
function SimSelect({
  control,
  name,
  id,
  label,
  options,
  nullable,
  disabled,
  onChanged,
  className,
}: {
  control: SimControl;
  name: FieldPath<SimulationFormValues>;
  id: string;
  label: string;
  options: { value: string; label: string }[];
  nullable?: boolean;
  disabled?: boolean;
  onChanged?: (value: string) => void;
  className?: string;
}) {
  const allOptions = nullable ? [{ value: NO_SESSION, label: '—' }, ...options] : options;
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <div className={cn('min-w-0', className)}>
          <Select
            id={id}
            aria-label={label}
            options={allOptions}
            value={(field.value as string | null) ?? (nullable ? NO_SESSION : '')}
            onChange={(v: unknown) => {
              const next = selectValue(v);
              const value = nullable && next === NO_SESSION ? null : next;
              field.onChange(value);
              onChanged?.(next);
            }}
            isClearable={false}
            searchable={allOptions.length > 8}
            disabled={disabled}
            placeholder={label}
          />
          <FieldError message={fieldState.error?.message} />
        </div>
      )}
    />
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="md" className="w-[30px] shrink-0 px-0" title={label} aria-label={label} onClick={onClick}>
      <Trash2 className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" />
    </Button>
  );
}

function AddButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onClick} title={label} aria-label={label}>
      <Plus className="h-3.5 w-3.5 sm:mr-1" />
      <span className="hidden sm:inline">Thêm</span>
    </Button>
  );
}

const rowClass = 'flex min-w-0 flex-wrap items-start gap-2';

/**
 * Ngăn kéo "Giả lập ca": nhập một ngày giả định (lần chấm, nghỉ, công tác, OT, đơn trễ / sớm) cho một ca đã lưu và xem
 * ngay các chỉ số bảng công tính ra (cùng bộ tính công). Tự tính một lần khi mở; sau đó bấm "Tính lại". Không ghi gì.
 */
export const ShiftSimulationDrawer: React.FC<ShiftSimulationDrawerProps> = ({ isOpen, onClose, shift, legalEntities, defaultLegalEntityId }) => {
  const mutation = useSimulateShift();
  const [lastResult, setLastResult] = useState<TaShiftSimulationResult | null>(null);
  const autoRanFor = useRef<string | null>(null);
  const { data: leaveTypeItems } = useTaActiveItems('leave-types', isOpen);
  const allLeaveTypes = useMemo(() => (leaveTypeItems ?? []) as TaLeaveType[], [leaveTypeItems]);

  const defaultLe =
    shift?.legalEntityId ??
    (defaultLegalEntityId && legalEntities.some((le) => le.id === defaultLegalEntityId) ? defaultLegalEntityId : legalEntities[0]?.id) ??
    '';

  const form = useForm<SimulationFormValues>({
    resolver: zodResolver(simulationSchema),
    defaultValues: shift ? defaultSimulationValues(shift, defaultLe) : undefined,
  });
  const { control, handleSubmit, reset, register, setError, setValue, formState } = form;
  const punches = useFieldArray({ control, name: 'punches' });
  const leaves = useFieldArray({ control, name: 'leaves' });
  const missions = useFieldArray({ control, name: 'missions' });
  const ots = useFieldArray({ control, name: 'ots' });
  const watchedLe = useWatch({ control, name: 'legalEntityId' });
  const watchedLeaves = useWatch({ control, name: 'leaves' }) ?? [];
  const watchedMissions = useWatch({ control, name: 'missions' }) ?? [];
  const watchedOts = useWatch({ control, name: 'ots' }) ?? [];
  const watchedPunches = useWatch({ control, name: 'punches' }) ?? [];

  const leaveTypes = useMemo(() => sameScope(allLeaveTypes, watchedLe || null), [allLeaveTypes, watchedLe]);
  const leaveTypeOptions = useMemo(() => leaveTypes.map((t) => ({ value: t.id, label: `${t.code} — ${t.name}` })), [leaveTypes]);

  // Đổi pháp nhân: dòng nghỉ có loại không dùng được ở pháp nhân mới thì bỏ loại (zod báo "Chọn loại nghỉ."), không gửi mã cũ.
  useEffect(() => {
    if (!allLeaveTypes.length) return;
    const usable = new Set(leaveTypes.map((t) => t.id));
    form.getValues('leaves').forEach((l, i) => {
      if (l.leaveTypeId && !usable.has(l.leaveTypeId)) setValue(`leaves.${i}.leaveTypeId`, '');
    });
  }, [leaveTypes]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = (values: SimulationFormValues) => {
    if (!shift) return;
    mutation.mutate(
      { shiftId: shift.id, body: toSimulationRequest(values) },
      {
        onSuccess: (data) => setLastResult(data),
        onError: (err) => {
          const details = (err as { details?: { field?: string; message?: string }[] }).details ?? [];
          if (asTaApiError(err).status !== 400) return;
          details
            .filter((d) => d.field)
            .forEach((d) =>
              setError(serverFieldPath(d.field as string) as FieldPath<SimulationFormValues>, { type: 'server', message: d.message })
            );
        },
      }
    );
  };

  // Mở ngăn kéo cho một ca: điền mặc định và tự tính đúng một lần (chờ có pháp nhân khi ca dùng chung).
  useEffect(() => {
    if (!isOpen || !shift) {
      autoRanFor.current = null;
      return;
    }
    if (autoRanFor.current === shift.id) return;
    const values = defaultSimulationValues(shift, defaultLe);
    reset(values);
    mutation.reset();
    setLastResult(null);
    if (defaultLe) {
      autoRanFor.current = shift.id;
      run(values);
    }
  }, [isOpen, shift?.id, defaultLe]); // eslint-disable-line react-hooks/exhaustive-deps

  const legalEntityOptions = useMemo(() => {
    if (shift?.legalEntityId) {
      const name = shift.legalEntityName ?? legalEntities.find((le) => le.id === shift.legalEntityId)?.name ?? 'Pháp nhân của ca';
      return [{ value: shift.legalEntityId, label: name }];
    }
    return legalEntities.map((le) => ({ value: le.id, label: le.name }));
  }, [shift, legalEntities]);

  const leaveUnitOptions = (leaveTypeId: string) => {
    const t = allLeaveTypes.find((x) => x.id === leaveTypeId);
    if (!t) return LEAVE_UNIT_OPTIONS;
    return LEAVE_UNIT_OPTIONS.filter((o) => (o.value === 'Day' ? t.allowDay : o.value === 'HalfDay' ? t.allowHalfDay : t.allowHour));
  };

  const error = mutation.error;
  const apiError = error ? asTaApiError(error) : null;
  const isFieldError = apiError?.status === 400 && ((error as { details?: unknown[] }).details?.length ?? 0) > 0;
  const listError = (key: 'punches' | 'leaves' | 'missions' | 'ots') => {
    const e = formState.errors[key] as { message?: string; root?: { message?: string } } | undefined;
    return e?.message ?? e?.root?.message;
  };

  const renderResultArea = () => {
    if (error && apiError?.status === 403) return <QueryErrorState error={error} compact />;
    if (error && apiError?.code === NOT_FOUND_CODE)
      return <MutationErrorBanner error={{ code: apiError.code, message: NOT_FOUND_MESSAGE, traceId: apiError.traceId }} />;
    if (error && apiError?.status !== 400)
      return (
        <QueryErrorState
          error={error}
          compact
          title="Không tính được giả lập"
          onRetry={() => mutation.variables && mutation.mutate(mutation.variables, { onSuccess: (data) => setLastResult(data) })}
        />
      );
    return (
      <>
        {error && !isFieldError && <MutationErrorBanner error={{ code: apiError?.code, message: apiError?.message, traceId: apiError?.traceId }} />}
        {lastResult ? (
          <ShiftSimulationResult result={lastResult} isRefreshing={mutation.isPending} />
        ) : mutation.isPending ? (
          <BlockSkeleton blocks={2} />
        ) : (
          !error && (
            <EmptyState
              icon={<Calculator className="h-5 w-5" />}
              title="Chưa có kết quả"
              description="Chọn pháp nhân và bấm “Tính lại” để xem công của ngày giả lập."
            />
          )
        )}
      </>
    );
  };

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={shift ? `Giả lập ca ${shift.code} — ${shift.name}` : 'Giả lập ca'}
      subtitle="Nhập một ngày giả định và xem công bảng công sẽ tính. Giả lập không ghi dữ liệu."
      icon={<Calculator className="h-4 w-4" />}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
          <Button onClick={handleSubmit(run)} isLoading={mutation.isPending} disabled={!shift}>
            Tính lại
          </Button>
        </div>
      }
    >
      {shift && (
        <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <form onSubmit={handleSubmit(run)} className="min-w-0 space-y-3" noValidate aria-label="Đầu vào giả lập">
            <FormSection ariaLabel="Ngày giả lập">
              <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-2')}>
                <Controller
                  name="legalEntityId"
                  control={control}
                  render={({ field, fieldState }) => (
                    <div className="min-w-0" title={shift.legalEntityId ? 'Ca riêng của pháp nhân — chỉ giả lập trong pháp nhân này.' : undefined}>
                      <Select
                        id={simId('legal-entity')}
                        label="Pháp nhân"
                        options={legalEntityOptions}
                        value={field.value ?? ''}
                        onChange={(v: unknown) => field.onChange(selectValue(v))}
                        isClearable={false}
                        searchable={legalEntityOptions.length > 8}
                        disabled={Boolean(shift.legalEntityId)}
                        error={fieldState.error?.message}
                        placeholder="Chọn pháp nhân"
                      />
                    </div>
                  )}
                />
                <Controller
                  name="dayKind"
                  control={control}
                  render={({ field, fieldState }) => (
                    <Select
                      id={simId('day-kind')}
                      label="Loại ngày"
                      options={DAY_KIND_OPTIONS}
                      value={field.value}
                      onChange={(v: unknown) => field.onChange(selectValue(v))}
                      isClearable={false}
                      error={fieldState.error?.message}
                    />
                  )}
                />
              </div>
            </FormSection>

            <FormSection
              title="Chấm công"
              hint={
                <AddButton
                  label="Thêm lần chấm"
                  disabled={punches.fields.length >= SIM_LIMITS.punches}
                  onClick={() => {
                    const last = watchedPunches[watchedPunches.length - 1]?.minute;
                    const next = typeof last === 'number' && Number.isFinite(last) ? Math.min(last + 60, 2880) : shift.startOffsetMinutes ?? 480;
                    punches.append({ minute: next, outOfZone: false });
                  }}
                />
              }
            >
              {punches.fields.map((f, i) => (
                <div key={f.id} data-testid={`sim-punch-row-${i}`} className={rowClass}>
                  <span className="w-14 shrink-0 pt-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">{i % 2 === 0 ? 'Vào' : 'Ra'}</span>
                  <SimTimeField
                    control={control}
                    name={`punches.${i}.minute`}
                    id={simId(`punches-${i}-time`)}
                    label={`Lần chấm ${i + 1}`}
                    nextDayLabel={`Lần chấm ${i + 1} thuộc ngày hôm sau`}
                  />
                  <Controller
                    name={`punches.${i}.outOfZone`}
                    control={control}
                    render={({ field }) => (
                      <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap pt-1.5 text-xs text-slate-700 dark:text-slate-200" title="Giả lập chấm công bằng điện thoại ngoài bán kính GPS / Wi-Fi cho phép. Vẫn tính công, nhưng ngày đó chuyển sang 'Cần giải trình'.">
                        <Switch checked={Boolean(field.value)} onCheckedChange={field.onChange} aria-label={`Lần chấm ${i + 1} ngoài vị trí`} />
                        Ngoài vị trí
                      </label>
                    )}
                  />
                  <RemoveButton label={`Xoá lần chấm ${i + 1}`} onClick={() => punches.remove(i)} />
                </div>
              ))}
              <FieldError message={listError('punches')} />
            </FormSection>

            <FormSection
              title="Nghỉ"
              hint={
                <AddButton
                  label="Thêm nghỉ"
                  disabled={leaves.fields.length >= SIM_LIMITS.leaves}
                  onClick={() => {
                    const t = leaveTypes[0];
                    const unit = t ? leaveUnitOptions(t.id)[0]?.value ?? 'Day' : 'Day';
                    leaves.append({ leaveTypeId: t?.id ?? '', unit, halfDaySession: null, startMinute: null, endMinute: null });
                  }}
                />
              }
            >
              {leaves.fields.map((f, i) => {
                const row = watchedLeaves[i];
                return (
                  <div key={f.id} data-testid={`sim-leave-row-${i}`} className={rowClass}>
                    <SimSelect
                      control={control}
                      name={`leaves.${i}.leaveTypeId`}
                      id={simId(`leaves-${i}-type`)}
                      label={`Loại nghỉ ${i + 1}`}
                      options={leaveTypeOptions}
                      className="w-full sm:w-52"
                      onChanged={(id) => {
                        const units = leaveUnitOptions(id);
                        if (row && !units.some((u) => u.value === row.unit) && units[0]) setValue(`leaves.${i}.unit`, units[0].value);
                      }}
                    />
                    <SimSelect
                      control={control}
                      name={`leaves.${i}.unit`}
                      id={simId(`leaves-${i}-unit`)}
                      label={`Đơn vị nghỉ ${i + 1}`}
                      options={leaveUnitOptions(row?.leaveTypeId ?? '')}
                      className="w-32"
                      onChanged={(u) => {
                        if (u !== 'HalfDay') setValue(`leaves.${i}.halfDaySession`, null);
                        if (u !== 'Hour') {
                          setValue(`leaves.${i}.startMinute`, null);
                          setValue(`leaves.${i}.endMinute`, null);
                        }
                      }}
                    />
                    {row?.unit === 'HalfDay' && (
                      <SimSelect
                        control={control}
                        name={`leaves.${i}.halfDaySession`}
                        id={simId(`leaves-${i}-session`)}
                        label={`Buổi nghỉ ${i + 1}`}
                        options={SESSION_OPTIONS}
                        nullable
                        className="w-28"
                      />
                    )}
                    {row?.unit === 'Hour' && (
                      <>
                        <SimTimeField
                          control={control}
                          name={`leaves.${i}.startMinute`}
                          id={simId(`leaves-${i}-start`)}
                          label={`Giờ bắt đầu nghỉ ${i + 1}`}
                          nextDayLabel={`Giờ bắt đầu nghỉ ${i + 1} thuộc ngày hôm sau`}
                        />
                        <SimTimeField
                          control={control}
                          name={`leaves.${i}.endMinute`}
                          id={simId(`leaves-${i}-end`)}
                          label={`Giờ kết thúc nghỉ ${i + 1}`}
                          nextDayLabel={`Giờ kết thúc nghỉ ${i + 1} thuộc ngày hôm sau`}
                        />
                      </>
                    )}
                    <RemoveButton label={`Xoá dòng nghỉ ${i + 1}`} onClick={() => leaves.remove(i)} />
                  </div>
                );
              })}
              <FieldError message={listError('leaves')} />
            </FormSection>

            <FormSection
              title="Công tác"
              hint={
                <AddButton
                  label="Thêm công tác"
                  disabled={missions.fields.length >= SIM_LIMITS.missions}
                  onClick={() => missions.append({ unit: 'Day', halfDaySession: null, startMinute: null, endMinute: null })}
                />
              }
            >
              {missions.fields.map((f, i) => {
                const row = watchedMissions[i];
                const needsRange = row?.unit === 'Hour' || row?.unit === 'HalfDay';
                return (
                  <div key={f.id} data-testid={`sim-mission-row-${i}`} className={rowClass}>
                    <SimSelect
                      control={control}
                      name={`missions.${i}.unit`}
                      id={simId(`missions-${i}-unit`)}
                      label={`Đơn vị công tác ${i + 1}`}
                      options={MISSION_UNIT_OPTIONS}
                      className="w-32"
                      onChanged={(u) => {
                        if (u !== 'HalfDay') setValue(`missions.${i}.halfDaySession`, null);
                        if (u !== 'Hour' && u !== 'HalfDay') {
                          setValue(`missions.${i}.startMinute`, null);
                          setValue(`missions.${i}.endMinute`, null);
                        }
                      }}
                    />
                    {row?.unit === 'HalfDay' && (
                      <SimSelect
                        control={control}
                        name={`missions.${i}.halfDaySession`}
                        id={simId(`missions-${i}-session`)}
                        label={`Buổi công tác ${i + 1}`}
                        options={SESSION_OPTIONS}
                        nullable
                        className="w-28"
                      />
                    )}
                    {needsRange && (
                      <>
                        <SimTimeField
                          control={control}
                          name={`missions.${i}.startMinute`}
                          id={simId(`missions-${i}-start`)}
                          label={`Giờ bắt đầu công tác ${i + 1}`}
                          nextDayLabel={`Giờ bắt đầu công tác ${i + 1} thuộc ngày hôm sau`}
                        />
                        <SimTimeField
                          control={control}
                          name={`missions.${i}.endMinute`}
                          id={simId(`missions-${i}-end`)}
                          label={`Giờ kết thúc công tác ${i + 1}`}
                          nextDayLabel={`Giờ kết thúc công tác ${i + 1} thuộc ngày hôm sau`}
                        />
                      </>
                    )}
                    <RemoveButton label={`Xoá dòng công tác ${i + 1}`} onClick={() => missions.remove(i)} />
                  </div>
                );
              })}
              <FieldError message={listError('missions')} />
            </FormSection>

            <FormSection
              title="OT đã duyệt"
              hint={
                <AddButton
                  label="Thêm OT"
                  disabled={ots.fields.length >= SIM_LIMITS.ots}
                  onClick={() =>
                    ots.append({
                      mode: 'TimeRange',
                      startMinute: null,
                      endMinute: null,
                      beforeHours: null,
                      centerHours: null,
                      afterHours: null,
                      compensation: 'Pay',
                    })
                  }
                />
              }
            >
              {ots.fields.map((f, i) => {
                const row = watchedOts[i];
                const rowError = (formState.errors.ots?.[i] as { message?: string } | undefined)?.message;
                return (
                  <div key={f.id} data-testid={`sim-ot-row-${i}`} className="min-w-0">
                    <div className={rowClass}>
                      <SimSelect
                        control={control}
                        name={`ots.${i}.mode`}
                        id={simId(`ots-${i}-mode`)}
                        label={`Cách khai OT ${i + 1}`}
                        options={OT_MODE_OPTIONS}
                        className="w-32"
                        onChanged={(mode) => {
                          // Ô của cách khai còn lại bị ẩn: bỏ giá trị để zod / máy chủ không báo lỗi ở ô không thấy.
                          if (mode === 'ByHour') {
                            setValue(`ots.${i}.startMinute`, null);
                            setValue(`ots.${i}.endMinute`, null);
                          } else {
                            setValue(`ots.${i}.beforeHours`, null);
                            setValue(`ots.${i}.centerHours`, null);
                            setValue(`ots.${i}.afterHours`, null);
                          }
                        }}
                      />
                      {row?.mode === 'ByHour' ? (
                        (['beforeHours', 'centerHours', 'afterHours'] as const).map((k) => (
                          <div key={k} className="w-24">
                            <Input
                              id={simId(`ots-${i}-${k}`)}
                              type="number"
                              inputMode="decimal"
                              min={0}
                              max={24}
                              step="0.25"
                              placeholder={k === 'beforeHours' ? 'Trước ca' : k === 'centerHours' ? 'Giữa ca' : 'Sau ca'}
                              aria-label={`Số giờ OT ${k === 'beforeHours' ? 'trước ca' : k === 'centerHours' ? 'giữa ca' : 'sau ca'} ${i + 1}`}
                              title={k === 'beforeHours' ? 'Giờ OT trước ca' : k === 'centerHours' ? 'Giờ OT giữa ca' : 'Giờ OT sau ca'}
                              suffix="giờ"
                              error={formState.errors.ots?.[i]?.[k]?.message}
                              {...register(`ots.${i}.${k}`, { setValueAs: toNullableNumber })}
                            />
                          </div>
                        ))
                      ) : (
                        <>
                          <SimTimeField
                            control={control}
                            name={`ots.${i}.startMinute`}
                            id={simId(`ots-${i}-start`)}
                            label={`Giờ bắt đầu OT ${i + 1}`}
                            nextDayLabel={`Giờ bắt đầu OT ${i + 1} thuộc ngày hôm sau`}
                          />
                          <SimTimeField
                            control={control}
                            name={`ots.${i}.endMinute`}
                            id={simId(`ots-${i}-end`)}
                            label={`Giờ kết thúc OT ${i + 1}`}
                            nextDayLabel={`Giờ kết thúc OT ${i + 1} thuộc ngày hôm sau`}
                          />
                        </>
                      )}
                      <SimSelect
                        control={control}
                        name={`ots.${i}.compensation`}
                        id={simId(`ots-${i}-compensation`)}
                        label={`Hình thức bù OT ${i + 1}`}
                        options={COMPENSATION_OPTIONS}
                        className="w-28"
                      />
                      <RemoveButton label={`Xoá dòng OT ${i + 1}`} onClick={() => ots.remove(i)} />
                    </div>
                    <FieldError message={rowError} />
                  </div>
                );
              })}
              <FieldError message={listError('ots')} />
            </FormSection>

            <FormSection title="Đơn trễ / sớm đã duyệt">
              <div className={cn(FORM_GRID, 'grid-cols-2')}>
                <Input
                  id={simId('late')}
                  label="Trễ"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  suffix="phút"
                  title="Số phút đi trễ được duyệt"
                  error={formState.errors.lateEarly?.lateInMinutes?.message}
                  {...register('lateEarly.lateInMinutes', { setValueAs: toZeroNumber })}
                />
                <Input
                  id={simId('early')}
                  label="Sớm"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  suffix="phút"
                  title="Số phút về sớm được duyệt"
                  error={formState.errors.lateEarly?.earlyOutMinutes?.message}
                  {...register('lateEarly.earlyOutMinutes', { setValueAs: toZeroNumber })}
                />
              </div>
            </FormSection>
          </form>

          <div className="min-w-0 space-y-3">{renderResultArea()}</div>
        </div>
      )}
    </SideDrawer>
  );
};
