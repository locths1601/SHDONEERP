import React, { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CalendarDays, CalendarRange, Save } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { DatePicker } from '@/components/common/DatePicker';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { MasterDataSelect } from '@/features/system-reference-data/components/MasterDataSelect';
import { useSaveCrmIntake } from '../hooks';
import { toDateInput } from '../crmHelpers';
import type { CrmIntakeDto, CrmProgramDto, SaveCrmIntakeRequest } from '../types';
import { FORM_GRID_2, FormSection } from './CrmUi';

export const INTAKE_TERM_CATALOG = 'STUDENT_INTAKE_TERM';

const optDate = z.string().optional().nullable();
const schema = z
  .object({
    intakeTermItemId: z.string().min(1, 'Chọn kỳ nhập học'),
    code: z
      .string()
      .trim()
      .max(50, 'Tối đa 50 ký tự')
      .regex(/^[A-Z0-9_]*$/, 'Chỉ dùng chữ HOA, số và dấu _')
      .optional()
      .or(z.literal('')),
    name: z.string().trim().min(2, 'Nhập tên kỳ').max(200, 'Tối đa 200 ký tự'),
    startDate: z.string().min(1, 'Chọn ngày khai giảng'),
    applicationDeadline: optDate,
    documentDeadline: optDate,
    visaDeadline: optDate,
    capacity: z
      .union([z.number(), z.nan()])
      .optional()
      .nullable()
      .refine((v) => v == null || Number.isNaN(v) || (Number.isInteger(v) && v > 0 && v <= 100000), 'Chỉ tiêu phải là số nguyên > 0'),
  })
  .refine((v) => !v.applicationDeadline || v.applicationDeadline <= v.startDate, { path: ['applicationDeadline'], message: 'Hạn nộp hồ sơ phải trước ngày khai giảng' })
  .refine((v) => !v.documentDeadline || v.documentDeadline <= v.startDate, { path: ['documentDeadline'], message: 'Hạn giấy tờ phải trước ngày khai giảng' })
  .refine((v) => !v.visaDeadline || v.visaDeadline <= v.startDate, { path: ['visaDeadline'], message: 'Hạn visa phải trước ngày khai giảng' });
type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = { intakeTermItemId: '', code: '', name: '', startDate: '', applicationDeadline: null, documentDeadline: null, visaDeadline: null, capacity: null };

const toForm = (i: CrmIntakeDto): FormValues => ({
  intakeTermItemId: i.intakeTermItemId,
  code: i.code ?? '',
  name: i.name,
  startDate: toDateInput(i.startDate) ?? '',
  applicationDeadline: toDateInput(i.applicationDeadline),
  documentDeadline: toDateInput(i.documentDeadline),
  visaDeadline: toDateInput(i.visaDeadline),
  capacity: i.capacity ?? null,
});

interface Props {
  isOpen: boolean;
  onClose: () => void;
  program: CrmProgramDto;
  intake: CrmIntakeDto | null;
  onReload: () => Promise<CrmIntakeDto | undefined>;
}

export const IntakeFormDrawer: React.FC<Props> = ({ isOpen, onClose, program, intake, onReload }) => {
  const isEdit = Boolean(intake);
  const save = useSaveCrmIntake();
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [conflict, setConflict] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);
  const { control, register, handleSubmit, reset, formState, getValues, setValue } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  useEffect(() => {
    if (!isOpen) return;
    reset(intake ? toForm(intake) : EMPTY);
    setRowVersion(intake?.rowVersion ?? null);
    setConflict(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, intake?.id]);

  const onSubmit = handleSubmit(async (v) => {
    const payload: SaveCrmIntakeRequest = {
      intakeTermItemId: v.intakeTermItemId,
      code: v.code?.trim() || null,
      name: v.name.trim(),
      startDate: v.startDate.slice(0, 10),
      applicationDeadline: v.applicationDeadline || null,
      documentDeadline: v.documentDeadline || null,
      visaDeadline: v.visaDeadline || null,
      capacity: v.capacity == null || Number.isNaN(v.capacity) ? null : v.capacity,
      rowVersion: isEdit ? rowVersion : null,
    };
    try {
      setConflict(null);
      await save.mutateAsync({ id: intake?.id, programId: program.id, payload });
      onClose();
    } catch (err) {
      if ((err as { code?: string })?.code === 'CONCURRENCY_CONFLICT') setConflict(err);
    }
  });

  const dateField = (name: 'startDate' | 'applicationDeadline' | 'documentDeadline' | 'visaDeadline', label: string, required = false) => (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <DatePicker
          label={label}
          required={required}
          value={field.value || null}
          onChange={(x) => field.onChange(x ? x.slice(0, 10) : required ? '' : null)}
          isClearable={!required}
          error={formState.errors[name]?.message}
        />
      )}
    />
  );

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty && !save.isPending}
      icon={<CalendarRange className="w-5 h-5" />}
      title={isEdit ? `Sửa kỳ ${intake?.code}` : `Thêm kỳ nhập học · ${program.code}`}
      subtitle={program.name}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Huỷ
          </Button>
          <Button icon={Save} loading={save.isPending} onClick={onSubmit}>
            Lưu
          </Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={onSubmit} noValidate>
        <MutationErrorBanner
          error={conflict}
          isReloading={reloading}
          onReloadLatest={async () => {
            setReloading(true);
            try {
              const fresh = await onReload();
              if (fresh) {
                reset(toForm(fresh));
                setRowVersion(fresh.rowVersion ?? null);
              }
              setConflict(null);
            } finally {
              setReloading(false);
            }
          }}
        />
        <FormSection icon={<CalendarRange className="w-3.5 h-3.5" />} title="Kỳ nhập học">
          <div className={FORM_GRID_2}>
            <Controller
              control={control}
              name="intakeTermItemId"
              render={({ field }) => (
                <MasterDataSelect
                  catalogCode={INTAKE_TERM_CATALOG}
                  label="Kỳ (danh mục dùng chung)"
                  required
                  value={field.value}
                  fallbackLabel={intake?.intakeTermName}
                  modal
                  onChange={(id) => field.onChange(id || '')}
                  error={formState.errors.intakeTermItemId?.message}
                />
              )}
            />
            <Input label="Tên kỳ" required placeholder="Kỳ tháng 3/2027" {...register('name')} error={formState.errors.name?.message} />
            <Controller
              control={control}
              name="code"
              render={({ field }) => (
                <Input
                  label="Mã kỳ"
                  value={field.value ?? ''}
                  onChange={(e) => field.onChange(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))}
                  onBlur={field.onBlur}
                  placeholder={isEdit ? '' : `Để trống: tự sinh ${program.code}_YYYY_MM`}
                  className="font-mono"
                  helperText={isEdit ? undefined : 'Để trống để hệ thống tự sinh theo ngày khai giảng.'}
                  error={formState.errors.code?.message}
                />
              )}
            />
            <Input
              label="Chỉ tiêu"
              type="number"
              min={1}
              placeholder="Không giới hạn"
              {...register('capacity', { setValueAs: (x) => (x === '' || x == null ? null : Number(x)) })}
              error={formState.errors.capacity?.message}
            />
          </div>
        </FormSection>
        <FormSection icon={<CalendarDays className="w-3.5 h-3.5" />} title="Mốc thời gian" hint="Các hạn chót phải trước ngày khai giảng. Kỳ đang mở tự đóng khi qua hạn nộp hồ sơ.">
          <div className={FORM_GRID_2}>
            {dateField('startDate', 'Ngày khai giảng', true)}
            {dateField('applicationDeadline', 'Hạn nộp hồ sơ')}
            {dateField('documentDeadline', 'Hạn hoàn thiện giấy tờ')}
            {dateField('visaDeadline', 'Hạn nộp visa')}
          </div>
          {!isEdit && (
            <button
              type="button"
              className="text-xs text-blue-600 dark:text-sky-400 hover:underline"
              onClick={() => {
                const s = getValues('startDate');
                if (!s) return;
                const d = new Date(`${s}T00:00:00`);
                const shift = (days: number) => {
                  const x = new Date(d);
                  x.setDate(x.getDate() - days);
                  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
                };
                setValue('applicationDeadline', shift(90), { shouldDirty: true });
                setValue('documentDeadline', shift(60), { shouldDirty: true });
                setValue('visaDeadline', shift(30), { shouldDirty: true });
              }}
            >
              Gợi ý hạn chót (−90 / −60 / −30 ngày so với khai giảng)
            </button>
          )}
        </FormSection>
      </form>
    </SideDrawer>
  );
};
