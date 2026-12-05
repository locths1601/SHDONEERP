import React, { useEffect, useMemo, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { Button, ChoiceButtons, DatePicker, OrgUnitTreeSelect, Select, SideDrawer, Textarea } from '@/components/common';
import type { SelectOption } from '@/components/common';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { branchService } from '@/features/organization/services/branchService';
import { FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { SCOPE_TYPE_LABELS, SCOPE_TYPE_OPTIONS } from '../../constants';
import { useDrawerInitialFocus } from '../../hooks/useDrawerInitialFocus';
import { useTaActiveItems } from '../../hooks/useTaSetup';
import { TA_SCHEDULE_QUERY_KEY, useSaveTaAssignment } from '../../hooks/useTaSchedule';
import type { TaScheduleAssignment, TaScheduleScopeType } from '../../types';
import { dateOnly, toIsoDate } from '../../utils/dates';
import { ScopeTypeBadge } from '../TaBadges';
import { TaMutationBanner } from '../TaMutationBanner';
import { FormSection, formGrid, refLabel, sameScope, selectValue } from '../setup/formParts';
import { WeekChips } from '../setup/WeekChips';
import { AssignmentScopeTarget } from './AssignmentScopeTarget';
import { EmployeeSelect } from './EmployeePicker';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  item: TaScheduleAssignment | null;
  legalEntities: LegalEntityLookupDto[];
  defaultLegalEntityId?: string;
}

interface FormValues {
  scopeType: TaScheduleScopeType;
  legalEntityId: string;
  scopeId: string;
  weeklyPatternId: string;
  effectiveFrom: string;
  effectiveTo: string;
  note: string;
}

const buildDefaults = (item: TaScheduleAssignment | null, defaultLe?: string): FormValues => ({
  scopeType: item?.scopeType ?? 'Employee',
  legalEntityId: item?.legalEntityId ?? defaultLe ?? '',
  scopeId: item?.scopeId ?? '',
  weeklyPatternId: item?.weeklyPatternId ?? '',
  effectiveFrom: dateOnly(item?.effectiveFrom) || toIsoDate(new Date()),
  effectiveTo: dateOnly(item?.effectiveTo),
  note: item?.note ?? '',
});

const id = (k: string) => `ta-assignment-${k}`;

/** Gán mẫu tuần cho một phạm vi (toàn tập đoàn / pháp nhân / chi nhánh / đơn vị / nhân viên) trong một khoảng hiệu lực. */
export const AssignmentDrawer: React.FC<Props> = ({ isOpen, onClose, item, legalEntities, defaultLegalEntityId }) => {
  const isEditing = Boolean(item);
  const saveMutation = useSaveTaAssignment();
  const isListFetching = useIsFetching({ queryKey: TA_SCHEDULE_QUERY_KEY }) > 0;
  const rowVersionRef = useRef<string | null>(item?.rowVersionBase64 ?? null);
  const { control, register, handleSubmit, reset, watch, setValue, setError, clearErrors, formState } = useForm<FormValues>({
    defaultValues: buildDefaults(item, defaultLegalEntityId),
  });
  const { errors, isDirty } = formState;

  useEffect(() => {
    if (isOpen) {
      saveMutation.reset();
      rowVersionRef.current = item?.rowVersionBase64 ?? null;
      reset(buildDefaults(item, defaultLegalEntityId));
    }
  }, [isOpen, item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tạo mới: lựa chọn "Gán cho" đang chọn; sửa: ô mẫu tuần (phạm vi bị khoá).
  useDrawerInitialFocus(isOpen, isEditing ? `#${id('weeklyPattern')}` : `#${id('scopeType')} [role="radio"][aria-checked="true"]`, item?.id);

  const scopeType = watch('scopeType');
  const legalEntityId = watch('legalEntityId');
  const weeklyPatternId = watch('weeklyPatternId');
  const effectiveFrom = watch('effectiveFrom');
  const effectiveTo = watch('effectiveTo');
  // Pháp nhân của phạm vi: quyết định mẫu tuần hợp lệ (dùng chung hoặc cùng pháp nhân).
  const scopeLegalEntityId = isEditing ? item?.legalEntityId ?? null : scopeType === 'Global' ? null : legalEntityId || null;

  const { data: branches = [] } = useQuery({
    queryKey: ['branches-lookup', legalEntityId || 'all'],
    queryFn: async () => (await branchService.getLookup(legalEntityId || undefined)) || [],
    enabled: isOpen && !isEditing && scopeType === 'Branch',
    staleTime: 5 * 60 * 1000,
  });
  const { data: weeklyPatterns = [] } = useTaActiveItems('weekly-patterns', isOpen);

  const patternOptions = useMemo<SelectOption[]>(() => {
    const list = sameScope(weeklyPatterns, scopeLegalEntityId);
    const opts: SelectOption[] = list.map((p) => ({ value: p.id, label: refLabel(p), sublabel: `${p.workingDayCount} ngày làm / tuần` }));
    if (item?.weeklyPatternId && !list.some((p) => p.id === item.weeklyPatternId)) {
      opts.push({ value: item.weeklyPatternId, label: `${item.weeklyPatternCode} — ${item.weeklyPatternName} (ngừng dùng)` });
    }
    return opts;
  }, [weeklyPatterns, scopeLegalEntityId, item]);
  const selectedPattern = useMemo(() => weeklyPatterns.find((p) => p.id === weeklyPatternId), [weeklyPatterns, weeklyPatternId]);

  const leOptions = useMemo(() => legalEntities.map((le) => ({ value: le.id, label: le.name })), [legalEntities]);

  const onSubmit = async (v: FormValues) => {
    if (v.effectiveTo && v.effectiveTo < v.effectiveFrom) {
      setError('effectiveTo', { type: 'manual', message: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.' });
      return;
    }
    const scopeId = v.scopeType === 'Global' ? null : v.scopeType === 'LegalEntity' ? v.legalEntityId || null : v.scopeId || null;
    if (!isEditing && v.scopeType !== 'Global' && !scopeId) {
      setError(v.scopeType === 'LegalEntity' ? 'legalEntityId' : 'scopeId', { type: 'manual', message: 'Phải chọn đối tượng được gán lịch.' });
      return;
    }
    try {
      if (isEditing && item) {
        await saveMutation.mutateAsync({
          id: item.id,
          payload: {
            weeklyPatternId: v.weeklyPatternId,
            effectiveFrom: v.effectiveFrom,
            effectiveTo: v.effectiveTo || null,
            note: v.note.trim() || null,
            rowVersionBase64: rowVersionRef.current ?? '',
          },
        });
      } else {
        await saveMutation.mutateAsync({
          payload: {
            scopeType: v.scopeType,
            scopeId,
            weeklyPatternId: v.weeklyPatternId,
            effectiveFrom: v.effectiveFrom,
            effectiveTo: v.effectiveTo || null,
            note: v.note.trim() || null,
          },
        });
      }
      onClose();
    } catch {
      // SCHEDULE_OVERLAP / phạm vi / 403 / 409: hiển thị ở banner trong form.
    }
  };

  const renderScopePicker = () => {
    if (scopeType === 'Global') {
      return <p className={FIELD_HELP}>Áp dụng cho mọi nhân viên chưa có gán lịch ở tầng cụ thể hơn (pháp nhân, chi nhánh, đơn vị, nhân viên).</p>;
    }
    return (
      <div className={formGrid(2)}>
        <Controller
          name="legalEntityId"
          control={control}
          render={({ field }) => (
            <Select
              id={id('legalEntity')}
              label="Pháp nhân"
              required={scopeType === 'LegalEntity'}
              options={leOptions}
              value={field.value}
              onChange={(v: unknown) => {
                field.onChange(selectValue(v));
                setValue('scopeId', '');
                setValue('weeklyPatternId', '');
                clearErrors(['legalEntityId', 'scopeId']);
              }}
              placeholder="Chọn pháp nhân"
              isClearable={scopeType !== 'LegalEntity'}
              searchable={leOptions.length > 8}
              error={errors.legalEntityId?.message}
              helperText={scopeType === 'LegalEntity' ? undefined : 'Lọc chi nhánh / đơn vị / nhân viên và mẫu tuần theo pháp nhân.'}
            />
          )}
        />
        {scopeType === 'Branch' && (
          <Controller
            name="scopeId"
            control={control}
            render={({ field }) => (
              <Select
                id={id('branch')}
                label="Chi nhánh"
                required
                options={branches.map((b) => ({ value: b.id, label: `${b.code} — ${b.name}` }))}
                value={field.value}
                onChange={(v: unknown) => {
                  const next = selectValue(v);
                  field.onChange(next);
                  const b = branches.find((x) => x.id === next);
                  if (b && !legalEntityId) setValue('legalEntityId', b.legalEntityId);
                  clearErrors('scopeId');
                }}
                placeholder="Chọn chi nhánh"
                searchable
                error={errors.scopeId?.message}
              />
            )}
          />
        )}
        {scopeType === 'OrgUnit' && (
          <Controller
            name="scopeId"
            control={control}
            render={({ field }) => (
              <OrgUnitTreeSelect
                id={id('orgUnit')}
                label="Đơn vị"
                required
                value={field.value || null}
                legalEntityId={legalEntityId || undefined}
                onLegalEntityChange={(le) => setValue('legalEntityId', le)}
                onChange={(next) => {
                  field.onChange(next);
                  clearErrors('scopeId');
                }}
                error={errors.scopeId?.message}
                modal
              />
            )}
          />
        )}
        {scopeType === 'Employee' && (
          <Controller
            name="scopeId"
            control={control}
            render={({ field }) => (
              <EmployeeSelect
                id={id('employee')}
                label="Nhân viên"
                required
                value={field.value}
                legalEntityId={legalEntityId || undefined}
                onChange={(next) => {
                  field.onChange(next);
                  clearErrors('scopeId');
                }}
                error={errors.scopeId?.message}
              />
            )}
          />
        )}
      </div>
    );
  };

  const isSubmitting = saveMutation.isPending;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      title={isEditing ? 'Sửa gán lịch' : 'Gán lịch làm việc'}
      subtitle={isEditing && item ? `${SCOPE_TYPE_LABELS[item.scopeType]}: ${item.scopeName ?? item.scopeCode ?? 'Toàn tập đoàn'}` : 'Gán mẫu tuần theo phạm vi'}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button onClick={handleSubmit(onSubmit)} isLoading={isSubmitting}>
            {isEditing ? 'Lưu thay đổi' : 'Gán lịch'}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <TaMutationBanner
          error={saveMutation.error}
          isReloading={isListFetching}
          onReloadLatest={
            isEditing
              ? () => {
                  saveMutation.reset();
                  rowVersionRef.current = item?.rowVersionBase64 ?? null;
                  reset(buildDefaults(item, defaultLegalEntityId));
                }
              : undefined
          }
        />

        <FormSection title="Đối tượng được gán" hint="Tầng cụ thể hơn được ưu tiên: nhân viên → đơn vị → chi nhánh → pháp nhân → toàn tập đoàn">
          {isEditing && item ? (
            <div>
              <span className={FIELD_LABEL}>Phạm vi</span>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <ScopeTypeBadge scopeType={item.scopeType} size="md" />
                <AssignmentScopeTarget assignment={item} />
                {item.legalEntityName && item.scopeType !== 'LegalEntity' && (
                  <span className="truncate text-xs text-slate-500 dark:text-slate-400" title={item.legalEntityName}>
                    · {item.legalEntityName}
                  </span>
                )}
              </div>
              <p className={FIELD_HELP}>Phạm vi không đổi được — muốn đổi đối tượng, hãy xoá và gán lại.</p>
            </div>
          ) : (
            <>
              <div id={id('scopeType')}>
                <Controller
                  name="scopeType"
                  control={control}
                  render={({ field }) => (
                    <ChoiceButtons
                      label="Gán cho"
                      required
                      value={field.value}
                      options={SCOPE_TYPE_OPTIONS}
                      onChange={(next) => {
                        field.onChange(next);
                        setValue('scopeId', '');
                        setValue('weeklyPatternId', '');
                        clearErrors();
                      }}
                    />
                  )}
                />
              </div>
              {renderScopePicker()}
            </>
          )}
        </FormSection>

        <FormSection title="Lịch áp dụng">
          <Controller
            name="weeklyPatternId"
            control={control}
            rules={{ required: 'Phải chọn mẫu tuần.' }}
            render={({ field }) => (
              <Select
                id={id('weeklyPattern')}
                label="Mẫu tuần"
                required
                options={patternOptions}
                value={field.value}
                onChange={(v: unknown) => field.onChange(selectValue(v))}
                placeholder={scopeType !== 'Global' && !scopeLegalEntityId && !isEditing ? 'Chọn pháp nhân trước để thấy mẫu riêng' : 'Chọn mẫu tuần'}
                searchable={patternOptions.length > 8}
                isClearable={false}
                error={errors.weeklyPatternId?.message}
                helperText="Chỉ mẫu tuần đang dùng, dùng chung hoặc cùng pháp nhân với đối tượng."
              />
            )}
          />
          {selectedPattern && (
            <div>
              <span className={FIELD_LABEL}>Tuần mẫu (T2 → CN)</span>
              <div className="overflow-x-auto pb-0.5">
                <WeekChips item={selectedPattern} />
              </div>
            </div>
          )}

          <div className={formGrid(2)}>
            <Controller
              name="effectiveFrom"
              control={control}
              rules={{ required: 'Phải chọn ngày bắt đầu.' }}
              render={({ field }) => (
                <DatePicker
                  id={id('from')}
                  label="Hiệu lực từ"
                  required
                  value={field.value}
                  onChange={(v) => field.onChange(v)}
                  isClearable={false}
                  error={errors.effectiveFrom?.message}
                />
              )}
            />
            <Controller
              name="effectiveTo"
              control={control}
              render={({ field }) => (
                <DatePicker
                  id={id('to')}
                  label="Đến ngày"
                  value={field.value}
                  onChange={(v) => {
                    field.onChange(v);
                    clearErrors('effectiveTo');
                  }}
                  minDate={effectiveFrom || undefined}
                  error={errors.effectiveTo?.message}
                  helperText="Bỏ trống = không thời hạn."
                />
              )}
            />
          </div>

          {!isEditing && !effectiveTo && (
            <p className="flex items-start gap-2 rounded-md bg-sky-50 px-3 py-2 text-xs text-sky-800 ring-1 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              Gán lịch không có ngày kết thúc sẽ tự đóng gán lịch đang mở (không thời hạn) của cùng đối tượng vào ngày trước ngày hiệu lực mới.
            </p>
          )}

          <Textarea
            id={id('note')}
            label="Ghi chú"
            rows={2}
            error={errors.note?.message}
            {...register('note', { maxLength: { value: 500, message: 'Ghi chú tối đa 500 ký tự.' } })}
          />
        </FormSection>
      </form>
    </SideDrawer>
  );
};
