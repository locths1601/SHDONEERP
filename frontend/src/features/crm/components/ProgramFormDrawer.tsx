import React, { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { BookOpen, Save, Settings2 } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { CustomSelect } from '@/components/common/CustomSelect';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { Switch } from '@/components/ui/switch';
import { FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { useSaveCrmProgram } from '../hooks';
import { COUNTRY_CODE_PATTERN, normalizeProgramCode, PROGRAM_CODE_PATTERN, PROGRAM_TYPE_LABELS } from '../crmHelpers';
import type { CrmProgramDto, CrmProgramStatus, SaveCrmProgramRequest } from '../types';
import { BusinessUnitSelect, FORM_GRID_2, FormSection } from './CrmUi';

const schema = z.object({
  code: z.string().trim().min(2, 'Mã tối thiểu 2 ký tự').max(50, 'Tối đa 50 ký tự').regex(PROGRAM_CODE_PATTERN, 'Chỉ dùng chữ HOA A-Z, số 0-9 và dấu _'),
  name: z.string().trim().min(2, 'Nhập tên chương trình').max(200, 'Tối đa 200 ký tự'),
  countryCode: z.string().trim().regex(COUNTRY_CODE_PATTERN, 'Mã quốc gia ISO 2 chữ (vd. KR, JP, DE)'),
  programType: z.string().min(1, 'Chọn loại chương trình'),
  owningBusinessUnitId: z.string().min(1, 'Chọn đơn vị sở hữu'),
  requiresIntake: z.boolean(),
  displayOrder: z.number({ invalid_type_error: 'Nhập số' }).int('Số nguyên').min(0, '≥ 0').max(9999),
  status: z.enum(['Active', 'Inactive']),
});
type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = { code: '', name: '', countryCode: '', programType: '', owningBusinessUnitId: '', requiresIntake: true, displayOrder: 0, status: 'Active' };
const TYPE_OPTIONS = Object.entries(PROGRAM_TYPE_LABELS).map(([value, label]) => ({ value, label, sublabel: value }));
const STATUS_OPTIONS: { value: CrmProgramStatus; label: string }[] = [
  { value: 'Active', label: 'Đang áp dụng' },
  { value: 'Inactive', label: 'Ngừng áp dụng' },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  program: CrmProgramDto | null;
  onSaved?: (p: CrmProgramDto) => void;
  onReload: () => Promise<CrmProgramDto | undefined>;
}

export const ProgramFormDrawer: React.FC<Props> = ({ isOpen, onClose, program, onSaved, onReload }) => {
  const isEdit = Boolean(program);
  const save = useSaveCrmProgram();
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [conflict, setConflict] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);
  const { control, register, handleSubmit, reset, formState } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  const toForm = (p: CrmProgramDto): FormValues => ({
    code: p.code,
    name: p.name,
    countryCode: p.countryCode,
    programType: p.programType,
    owningBusinessUnitId: p.owningBusinessUnitId,
    requiresIntake: p.requiresIntake,
    displayOrder: p.displayOrder,
    status: p.status === 'Inactive' ? 'Inactive' : 'Active',
  });

  useEffect(() => {
    if (!isOpen) return;
    reset(program ? toForm(program) : EMPTY);
    setRowVersion(program?.rowVersion ?? null);
    setConflict(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, program?.id]);

  const onSubmit = handleSubmit(async (v) => {
    const payload: SaveCrmProgramRequest = {
      ...v,
      code: v.code.trim(),
      name: v.name.trim(),
      countryCode: v.countryCode.trim().toUpperCase(),
      productIds: program?.productIds ?? [],
      rowVersion: isEdit ? rowVersion : null,
    };
    try {
      setConflict(null);
      const saved = await save.mutateAsync({ id: program?.id, payload });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      if ((err as { code?: string })?.code === 'CONCURRENCY_CONFLICT') setConflict(err);
    }
  });

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty && !save.isPending}
      icon={<BookOpen className="w-5 h-5" />}
      title={isEdit ? `Sửa chương trình ${program?.code}` : 'Thêm chương trình'}
      subtitle="Chương trình là danh mục sản phẩm tư vấn — lead và cơ hội gắn vào chương trình"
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
        <FormSection icon={<BookOpen className="w-3.5 h-3.5" />} title="Định danh">
          <div className={FORM_GRID_2}>
            <Controller
              control={control}
              name="code"
              render={({ field }) => (
                <Input
                  label="Mã chương trình"
                  required
                  value={field.value}
                  onChange={(e) => field.onChange(normalizeProgramCode(e.target.value))}
                  onBlur={field.onBlur}
                  placeholder="KR_D41"
                  className="font-mono uppercase"
                  helperText="Chữ HOA, số và dấu _ — dùng làm mã form web (ProgramCode)."
                  error={formState.errors.code?.message}
                />
              )}
            />
            <Input label="Tên chương trình" required placeholder="Du học Hàn Quốc hệ tiếng D4-1" {...register('name')} error={formState.errors.name?.message} />
            <Controller
              control={control}
              name="countryCode"
              render={({ field }) => (
                <Input
                  label="Quốc gia (ISO-2)"
                  required
                  maxLength={2}
                  value={field.value}
                  onChange={(e) => field.onChange(e.target.value.replace(/[^a-z]/gi, '').toUpperCase().slice(0, 2))}
                  onBlur={field.onBlur}
                  placeholder="KR"
                  className="font-mono uppercase"
                  error={formState.errors.countryCode?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="programType"
              render={({ field }) => (
                <CustomSelect label="Loại chương trình" required options={TYPE_OPTIONS} value={field.value || null} onChange={field.onChange} error={formState.errors.programType?.message} />
              )}
            />
          </div>
        </FormSection>
        <FormSection icon={<Settings2 className="w-3.5 h-3.5" />} title="Vận hành">
          <div className={FORM_GRID_2}>
            <Controller
              control={control}
              name="owningBusinessUnitId"
              render={({ field }) => <BusinessUnitSelect label="Đơn vị sở hữu" required value={field.value} onChange={(x) => field.onChange(x || '')} error={formState.errors.owningBusinessUnitId?.message} />}
            />
            <Input label="Thứ tự hiển thị" type="number" min={0} {...register('displayOrder', { valueAsNumber: true })} error={formState.errors.displayOrder?.message} />
            <Controller
              control={control}
              name="requiresIntake"
              render={({ field }) => (
                <div>
                  <span className={FIELD_LABEL}>Bắt buộc chọn kỳ nhập học</span>
                  <label className="flex items-center gap-2 h-[30px] text-[13px] cursor-pointer">
                    <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Bắt buộc chọn kỳ nhập học" />
                    {field.value ? 'Có — cơ hội phải gắn kỳ' : 'Không'}
                  </label>
                  <p className={FIELD_HELP}>Tắt với khoá ngắn hạn khai giảng liên tục.</p>
                </div>
              )}
            />
            <Controller
              control={control}
              name="status"
              render={({ field }) => <ChoiceButtons<CrmProgramStatus> label="Trạng thái" value={field.value} onChange={field.onChange} options={STATUS_OPTIONS} />}
            />
          </div>
        </FormSection>
      </form>
    </SideDrawer>
  );
};
