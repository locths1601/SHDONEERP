import React, { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { PenLine, Save, Target, UserRound } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { useUpdateLead } from '../hooks';
import { PRIORITY_TIER_META, SUBMITTER_RELATION_LABELS } from '../crmHelpers';
import type { CrmLeadDetailDto, PriorityTier, SubmitterRelation, UpdateCrmLeadRequest } from '../types';
import { BranchSelect, FORM_GRID_2, FormSection, ProgramSelect } from './CrmUi';

const schema = z.object({
  fullName: z.string().trim().min(2, 'Nhập họ tên (tối thiểu 2 ký tự)').max(200, 'Tối đa 200 ký tự'),
  email: z.string().trim().max(256).email('Email không hợp lệ').or(z.literal('')).optional(),
  submitterRelation: z.enum(['Self', 'Parent', 'Other']),
  programId: z.string().optional().nullable(),
  targetProgram: z.string().max(200, 'Tối đa 200 ký tự').optional().nullable(),
  priorityTier: z.enum(['Hot', 'Warm', 'Cold']),
  branchId: z.string().optional().nullable(),
  brandCode: z.string().max(50).optional().nullable(),
});
type FormValues = z.infer<typeof schema>;

const RELATION_OPTIONS = (Object.keys(SUBMITTER_RELATION_LABELS) as SubmitterRelation[]).map((v) => ({ value: v, label: SUBMITTER_RELATION_LABELS[v] }));
const PRIORITY_OPTIONS = (Object.keys(PRIORITY_TIER_META) as PriorityTier[]).map((v) => ({ value: v, label: PRIORITY_TIER_META[v].label }));

const asEnum = <T extends string>(v: string | null | undefined, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;

const toForm = (lead: CrmLeadDetailDto): FormValues => ({
  fullName: lead.fullName ?? '',
  email: lead.email ?? '',
  submitterRelation: asEnum(lead.submitterRelation, ['Self', 'Parent', 'Other'] as const, 'Self'),
  programId: lead.programId ?? null,
  targetProgram: lead.targetProgram ?? '',
  priorityTier: asEnum(lead.priorityTier, ['Hot', 'Warm', 'Cold'] as const, 'Warm'),
  branchId: lead.scopeBranchId ?? null,
  brandCode: lead.brandCode ?? '',
});

interface Props {
  isOpen: boolean;
  onClose: () => void;
  lead: CrmLeadDetailDto | undefined;
  /** Tải lại chi tiết lead (dùng cho nút "Tải lại dữ liệu mới nhất" khi 409). */
  onReload: () => Promise<unknown>;
}

/**
 * Sửa thông tin lead. RowVersion được chốt lúc mở form — nếu người khác đã sửa, backend trả 409 và form
 * giữ nguyên dữ liệu đang nhập; người dùng chủ động bấm "Tải lại dữ liệu mới nhất" để lấy bản mới.
 */
export const LeadEditDrawer: React.FC<Props> = ({ isOpen, onClose, lead, onReload }) => {
  const update = useUpdateLead();
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [conflict, setConflict] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);

  const { control, register, handleSubmit, reset, formState } = useForm<FormValues>({ resolver: zodResolver(schema) });

  // Chỉ nạp dữ liệu khi mở form (không ghi đè dữ liệu đang nhập khi cache tự làm mới).
  useEffect(() => {
    if (isOpen && lead) {
      reset(toForm(lead));
      setRowVersion(lead.rowVersion ?? null);
      setConflict(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, lead?.id]);

  const reloadLatest = async () => {
    setReloading(true);
    try {
      const res = (await onReload()) as { data?: CrmLeadDetailDto } | undefined;
      const fresh = res?.data;
      if (fresh) {
        reset(toForm(fresh));
        setRowVersion(fresh.rowVersion ?? null);
      }
      setConflict(null);
    } finally {
      setReloading(false);
    }
  };

  const onSubmit = handleSubmit(async (v) => {
    if (!lead) return;
    const payload: UpdateCrmLeadRequest = {
      fullName: v.fullName.trim(),
      email: v.email?.trim() || null,
      submitterRelation: v.submitterRelation,
      programId: v.programId || null,
      targetProgram: v.targetProgram?.trim() || null,
      priorityTier: v.priorityTier,
      branchId: v.branchId || null,
      brandCode: v.brandCode?.trim() || null,
      rowVersion,
    };
    try {
      setConflict(null);
      await update.mutateAsync({ id: lead.id, payload });
      onClose();
    } catch (err) {
      if ((err as { code?: string })?.code === 'CONCURRENCY_CONFLICT') setConflict(err);
    }
  });

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty && !update.isPending}
      icon={<PenLine className="w-5 h-5" />}
      title={`Sửa lead ${lead?.leadCode ?? ''}`.trim()}
      subtitle="Số điện thoại không sửa tại đây — liên hệ quản trị nếu cần đổi số định danh lead"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Huỷ
          </Button>
          <Button icon={Save} loading={update.isPending} onClick={onSubmit} disabled={!lead}>
            Lưu thay đổi
          </Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={onSubmit} noValidate>
        <MutationErrorBanner error={conflict} onReloadLatest={reloadLatest} isReloading={reloading} />
        <FormSection icon={<UserRound className="w-3.5 h-3.5" />} title="Thông tin liên hệ">
          <Controller
            control={control}
            name="submitterRelation"
            render={({ field }) => <ChoiceButtons<SubmitterRelation> label="Người liên hệ là" value={field.value} onChange={field.onChange} options={RELATION_OPTIONS} />}
          />
          <div className={FORM_GRID_2}>
            <Input label="Họ tên" required {...register('fullName')} error={formState.errors.fullName?.message} />
            <Input label="Email" type="email" {...register('email')} error={formState.errors.email?.message} />
            <Controller
              control={control}
              name="priorityTier"
              render={({ field }) => <ChoiceButtons<PriorityTier> label="Mức độ ưu tiên" value={field.value} onChange={field.onChange} options={PRIORITY_OPTIONS} />}
            />
            <Input label="Thương hiệu" {...register('brandCode')} />
          </div>
        </FormSection>
        <FormSection icon={<Target className="w-3.5 h-3.5" />} title="Nhu cầu & cơ sở">
          <div className={FORM_GRID_2}>
            <Controller control={control} name="programId" render={({ field }) => <ProgramSelect value={field.value} onChange={(x) => field.onChange(x || null)} />} />
            <Input label="Nhu cầu / chương trình quan tâm (tự do)" {...register('targetProgram')} error={formState.errors.targetProgram?.message} />
            <Controller
              control={control}
              name="branchId"
              render={({ field }) => (
                <BranchSelect
                  legalEntityId={lead?.scopeLegalEntityId ?? null}
                  businessUnitId={lead?.scopeBusinessUnitId ?? null}
                  value={field.value}
                  onChange={(x) => field.onChange(x || null)}
                />
              )}
            />
          </div>
        </FormSection>
      </form>
    </SideDrawer>
  );
};
