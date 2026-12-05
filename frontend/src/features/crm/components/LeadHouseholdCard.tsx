import React, { useEffect, useState } from 'react';
import { Controller, useForm, type Control } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { AlertTriangle, BadgeCheck, CalendarDays, Copy, CreditCard, Mail, PenLine, Phone, Save, Trash2, UserPlus, Users } from 'lucide-react';
import { Card } from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { Input } from '@/components/common/Input';
import { DatePicker } from '@/components/common/DatePicker';
import { CustomSelect } from '@/components/common/CustomSelect';
import { SideDrawer } from '@/components/common/SideDrawer';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState, isConflictError } from '@/components/common/QueryState';
import { FIELD_HELP } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import {
  buildParticipantRequest,
  canEditParticipant,
  canRemoveParticipant,
  dialablePhone,
  formatDobWithAge,
  getRelationLabel,
  householdErrorMessage,
  minorWarningText,
  NON_STUDENT_RELATIONS,
  participantDisplayName,
  participantPhone,
  participantRoleChips,
  participantToForm,
  RELATION_LABELS,
  studentOf,
  validateParticipantForm,
  type ParticipantFormValues,
} from '../householdHelpers';
import { useLeadHousehold, useRemoveParticipant, useSaveParticipant } from '../householdHooks';
import type { CrmParticipantDto } from '../householdTypes';
import { FORM_GRID_2, FormSection } from './CrmUi';

interface Props {
  leadId: string;
  /** Khi có: chỉ xem (vd. cơ hội đã đóng) — lý do hiện dưới tiêu đề. */
  readOnlyReason?: string | null;
  className?: string;
}

const CHECKBOX = 'h-4 w-4 rounded border-slate-300 accent-sky-600 shrink-0 disabled:cursor-not-allowed';

const RELATION_OPTIONS = NON_STUDENT_RELATIONS.map((r) => ({ value: r, label: RELATION_LABELS[r] }));

const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Đã sao chép số điện thoại');
  } catch {
    toast.error('Không sao chép được — hãy chọn và sao chép thủ công.');
  }
};

// ------------------------------------------------------------------ thẻ một người

const PersonCard: React.FC<{
  p: CrmParticipantDto;
  editable: boolean;
  onEdit: () => void;
  onRemove: () => void;
}> = ({ p, editable, onEdit, onRemove }) => {
  const phone = participantPhone(p);
  const dial = dialablePhone(p);
  const dob = formatDobWithAge(p.dateOfBirth, p.age);
  const chips = participantRoleChips(p);
  const maskedEdit = !canEditParticipant(p);
  return (
    <li
      className={cn(
        'rounded-md border p-2.5 space-y-1.5 min-w-0',
        p.isStudent ? 'border-sky-200 bg-sky-50/40 dark:border-sky-900 dark:bg-sky-950/20' : 'border-slate-200 dark:border-slate-700'
      )}
    >
      <div className="flex items-start gap-1.5 min-w-0">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={cn('text-[13px] font-semibold truncate', p.fullName ? 'text-slate-800 dark:text-slate-100' : 'text-slate-500 italic')} title={participantDisplayName(p)}>
              {participantDisplayName(p)}
            </span>
            {!p.isStudent && <span className="text-xs text-slate-500 shrink-0">· {getRelationLabel(p.relationToStudent)}</span>}
          </div>
          {p.partyId && (
            <span
              className="mt-0.5 inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
              title="Đã có hồ sơ khách hàng"
            >
              <BadgeCheck className="w-3 h-3" />
              <span className="tabular-nums">{p.partyCode || 'Đã có hồ sơ'}</span>
            </span>
          )}
        </div>
        {editable && (
          <div className="flex items-center shrink-0 -mr-1 -mt-0.5">
            <IconButton
              size="xs"
              icon={PenLine}
              label={maskedEdit ? 'Bạn không xem được dữ liệu đầy đủ nên không sửa được' : `Sửa ${participantDisplayName(p)}`}
              onClick={onEdit}
              disabled={maskedEdit}
            />
            {canRemoveParticipant(p) && (
              <IconButton size="xs" icon={Trash2} label={`Gỡ ${participantDisplayName(p)} khỏi gia đình`} onClick={onRemove} className="text-rose-600 hover:text-rose-700" />
            )}
          </div>
        )}
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {chips.map((c) => (
            <StatusBadge key={c.key} status={c.key} label={c.label} tone={c.tone} size="sm" />
          ))}
        </div>
      )}
      <dl className="space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-1.5 min-w-0">
          <Phone className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden />
          <dt className="sr-only">Điện thoại</dt>
          <dd className="relative min-w-0 truncate tabular-nums" title={p.isPhoneMasked && phone ? 'Số đã được che' : undefined}>
            {phone ?? <span className="text-slate-400">Chưa có SĐT</span>}
            {p.isPhoneMasked && phone && <span className="sr-only">(đã che)</span>}
          </dd>
          {dial && (
            <span className="ml-auto flex items-center shrink-0">
              <IconButton size="xs" icon={Copy} label="Sao chép số điện thoại" onClick={() => void copyText(dial)} />
              <a
                href={`tel:${dial}`}
                className="inline-flex h-[23px] w-[23px] items-center justify-center rounded-md text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-950/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                title="Gọi"
                aria-label={`Gọi ${participantDisplayName(p)}`}
              >
                <Phone className="w-3.5 h-3.5" />
              </a>
            </span>
          )}
        </div>
        {p.email && (
          <div className="flex items-center gap-1.5 min-w-0">
            <Mail className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden />
            <dt className="sr-only">Email</dt>
            <dd className="min-w-0 truncate" title={p.email}>
              {p.email}
            </dd>
          </div>
        )}
        {dob && (
          <div className="flex items-center gap-1.5">
            <CalendarDays className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden />
            <dt className="sr-only">Ngày sinh</dt>
            <dd className="tabular-nums">{dob}</dd>
          </div>
        )}
        {p.idNumber && (
          <div className="flex items-center gap-1.5">
            <CreditCard className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden />
            <dt className="sr-only">CCCD</dt>
            <dd className="tabular-nums">CCCD {p.idNumber}</dd>
          </div>
        )}
      </dl>
    </li>
  );
};

// ------------------------------------------------------------------ form thêm / sửa

const schema = z.object({
  fullName: z.string().max(200, 'Tối đa 200 ký tự'),
  phoneNumber: z.string().max(30, 'Tối đa 30 ký tự'),
  email: z.string().trim().max(256).email('Email không hợp lệ').or(z.literal('')),
  zaloPhone: z.string().max(30, 'Tối đa 30 ký tự'),
  dateOfBirth: z.string(),
  idNumber: z.string().max(20, 'Tối đa 20 ký tự'),
  relationToStudent: z.string(),
  isPrimaryContact: z.boolean(),
  isDecisionMaker: z.boolean(),
  isPayer: z.boolean(),
  isLegalGuardian: z.boolean(),
});

const RoleBox: React.FC<{
  control: Control<ParticipantFormValues>;
  name: 'isPrimaryContact' | 'isDecisionMaker' | 'isPayer' | 'isLegalGuardian';
  label: string;
  hint?: string;
  disabled?: boolean;
}> = ({ control, name, label, hint, disabled }) => (
  <Controller
    control={control}
    name={name}
    render={({ field }) => (
      <label className={cn('flex items-start gap-2 min-w-0', disabled ? 'cursor-not-allowed opacity-80' : 'cursor-pointer')}>
        <input type="checkbox" className={cn(CHECKBOX, 'mt-0.5')} checked={field.value} disabled={disabled} onChange={(e) => field.onChange(e.target.checked)} />
        <span className="min-w-0">
          <span className="text-[13px] text-slate-800 dark:text-slate-100">{label}</span>
          {hint && <span className={cn(FIELD_HELP, '!mt-0 block')}>{hint}</span>}
        </span>
      </label>
    )}
  />
);

const ParticipantDrawer: React.FC<{
  leadId: string;
  isOpen: boolean;
  participant: CrmParticipantDto | null;
  onClose: () => void;
  onReload: () => Promise<unknown>;
}> = ({ leadId, isOpen, participant, onClose, onReload }) => {
  const save = useSaveParticipant();
  const isStudent = Boolean(participant?.isStudent);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);

  const { control, register, handleSubmit, reset, setError, formState } = useForm<ParticipantFormValues>({
    resolver: zodResolver(schema),
    defaultValues: participantToForm(participant),
  });

  useEffect(() => {
    if (isOpen) {
      reset(participantToForm(participant));
      setSubmitError(null);
    }
    // Chỉ reset khi mở / đổi người — không reset khi bản ghi được làm mới trong lúc đang sửa (trừ khi tải lại 409).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, participant?.id]);

  const onSubmit = handleSubmit(async (v) => {
    const errors = validateParticipantForm(v, { isStudent });
    const keys = Object.keys(errors) as (keyof ParticipantFormValues)[];
    if (keys.length) {
      keys.forEach((k) => setError(k, { message: errors[k] }));
      return;
    }
    setSubmitError(null);
    try {
      await save.mutateAsync({ leadId, participantId: participant?.id ?? null, payload: buildParticipantRequest(v, { isStudent, rowVersion: participant?.rowVersion }) });
      onClose();
    } catch (err) {
      setSubmitError(err);
    }
  });

  const reloadLatest = async () => {
    setReloading(true);
    try {
      await onReload();
      setSubmitError(null);
    } finally {
      setReloading(false);
    }
  };

  const wasPrimary = Boolean(participant?.isPrimaryContact);
  const title = participant ? (isStudent ? 'Sửa thông tin học sinh' : `Sửa ${participantDisplayName(participant)}`) : 'Thêm người vào gia đình';

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty && !save.isPending}
      icon={participant ? <PenLine className="w-5 h-5" /> : <UserPlus className="w-5 h-5" />}
      title={title}
      subtitle="Thông tin gia đình dùng để liên hệ, xác định người giám hộ và tạo hồ sơ khách hàng khi chốt"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
            Huỷ
          </Button>
          <Button icon={Save} loading={save.isPending} onClick={onSubmit}>
            {participant ? 'Lưu' : 'Thêm'}
          </Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={onSubmit} noValidate>
        {submitError != null && (
          <MutationErrorBanner
            error={isConflictError(submitError) ? submitError : { ...(submitError as object), message: householdErrorMessage(submitError, 'Không lưu được thông tin.') }}
            isReloading={reloading}
            onReloadLatest={isConflictError(submitError) ? () => void reloadLatest() : undefined}
          />
        )}
        <FormSection icon={<Users className="w-3.5 h-3.5" />} title={isStudent ? 'Học sinh' : 'Thông tin người thân'}>
          <div className={FORM_GRID_2}>
            <Input label="Họ tên" placeholder={isStudent ? 'Họ tên đầy đủ của học sinh' : 'Nguyễn Thị B'} {...register('fullName')} error={formState.errors.fullName?.message} />
            {!isStudent && (
              <Controller
                control={control}
                name="relationToStudent"
                render={({ field }) => (
                  <CustomSelect label="Quan hệ với học sinh" required options={RELATION_OPTIONS} value={field.value} onChange={(v) => field.onChange(v || 'Other')} />
                )}
              />
            )}
            <Input
              label="Số điện thoại"
              inputMode="tel"
              placeholder="0912 345 678"
              required={wasPrimary}
              {...register('phoneNumber')}
              error={formState.errors.phoneNumber?.message}
            />
            <Input label="Email" type="email" placeholder="email@vidu.com" {...register('email')} error={formState.errors.email?.message} />
            <Input label="Số Zalo" inputMode="tel" placeholder="Nếu khác số điện thoại" {...register('zaloPhone')} error={formState.errors.zaloPhone?.message} />
            <Controller
              control={control}
              name="dateOfBirth"
              render={({ field }) => (
                <DatePicker label="Ngày sinh" value={field.value || null} onChange={(v) => field.onChange(v || '')} isClearable maxDate={new Date()} />
              )}
            />
            <Input
              label="Số CCCD"
              placeholder="12 chữ số"
              {...register('idNumber')}
              disabled={Boolean(participant?.partyId && participant.idNumber)}
              helperText={participant?.partyId && participant.idNumber ? 'Đã có hồ sơ khách hàng — sửa CCCD trên hồ sơ khách hàng.' : undefined}
              error={formState.errors.idNumber?.message}
            />
          </div>
        </FormSection>
        <FormSection icon={<BadgeCheck className="w-3.5 h-3.5" />} title="Vai trò" hint="Mỗi gia đình có đúng một liên hệ chính (bắt buộc có số điện thoại). Đặt người khác làm liên hệ chính sẽ chuyển vai trò từ người cũ.">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
            <RoleBox
              control={control}
              name="isPrimaryContact"
              label="Liên hệ chính"
              disabled={wasPrimary}
              hint={wasPrimary ? 'Muốn đổi, hãy đặt người khác làm liên hệ chính.' : 'Tên / SĐT của lead sẽ theo người này.'}
            />
            <RoleBox control={control} name="isDecisionMaker" label="Người quyết định" />
            <RoleBox control={control} name="isPayer" label="Người chi trả" />
            {!isStudent && <RoleBox control={control} name="isLegalGuardian" label="Giám hộ hợp pháp" hint="Ký đồng ý thay học sinh chưa đủ tuổi." />}
          </div>
        </FormSection>
      </form>
    </SideDrawer>
  );
};

// ------------------------------------------------------------------ thẻ "Gia đình"

/** SCR-CRM-09 — "Gia đình" (FEAT-23): học sinh + người thân, vai trò, liên hệ nhanh; thêm / sửa / gỡ. */
export const LeadHouseholdCard: React.FC<Props> = ({ leadId, readOnlyReason, className }) => {
  const { data, isLoading, isError, error, refetch } = useLeadHousehold(leadId);
  const remove = useRemoveParticipant();
  const [editing, setEditing] = useState<{ participant: CrmParticipantDto | null } | null>(null);
  const [removing, setRemoving] = useState<CrmParticipantDto | null>(null);

  const editable = Boolean(data?.canEdit) && !readOnlyReason;
  const student = studentOf(data);
  const participants = data?.participants ?? [];

  const doRemove = async () => {
    if (!removing) return;
    try {
      await remove.mutateAsync({ leadId, participantId: removing.id, rowVersion: removing.rowVersion });
      setRemoving(null);
    } catch (err) {
      setRemoving(null);
      toast.error(householdErrorMessage(err, 'Không gỡ được người này.'), (err as { traceId?: string })?.traceId ? { description: `Mã tra cứu: ${(err as { traceId?: string }).traceId}` } : undefined);
      if (isConflictError(err)) void refetch();
    }
  };

  let body: React.ReactNode;
  if (isLoading) body = <BlockSkeleton blocks={2} className="[&>div]:p-3" />;
  else if (isError && !data) body = <QueryErrorState compact error={error} onRetry={() => void refetch()} title="Không tải được thông tin gia đình" />;
  else if (participants.length === 0)
    body = (
      <EmptyState
        icon={<Users className="w-5 h-5" />}
        title="Chưa có thông tin gia đình"
        description="Thêm học sinh và người thân để biết ai là người liên hệ, người quyết định và người chi trả."
        action={editable ? { label: 'Thêm người', onClick: () => setEditing({ participant: null }) } : undefined}
        className="p-4 sm:p-5"
      />
    );
  else
    body = (
      <div className="space-y-2">
        {student?.isMinor && (
          <div role="alert" className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
            <span>{minorWarningText(data?.minorAgeThreshold ?? 16)}</span>
          </div>
        )}
        {(data?.warnings ?? []).length > 0 && (
          <ul className="rounded-md border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200 space-y-0.5">
            {data?.warnings.map((w) => (
              <li key={w} className="flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
                <span className="min-w-0">{w}</span>
              </li>
            ))}
          </ul>
        )}
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {participants.map((p) => (
            <PersonCard key={p.id} p={p} editable={editable} onEdit={() => setEditing({ participant: p })} onRemove={() => setRemoving(p)} />
          ))}
        </ul>
      </div>
    );

  return (
    <>
      <Card
        compact
        className={cn('min-w-0', className)}
        title={
          <span className="inline-flex items-center gap-1.5">
            <Users className="w-4 h-4" /> Gia đình{participants.length ? ` (${participants.length})` : ''}
          </span>
        }
        description={readOnlyReason ?? undefined}
        actions={
          editable && participants.length > 0 ? (
            <Button size="sm" variant="outline" icon={UserPlus} onClick={() => setEditing({ participant: null })} aria-label="Thêm người vào gia đình" title="Thêm người vào gia đình">
              <span className="hidden sm:inline">Thêm người</span>
            </Button>
          ) : undefined
        }
      >
        {body}
      </Card>

      {editable && (
        <ParticipantDrawer
          leadId={leadId}
          isOpen={Boolean(editing)}
          participant={editing?.participant ? participants.find((p) => p.id === editing.participant?.id) ?? editing.participant : null}
          onClose={() => setEditing(null)}
          onReload={() => refetch()}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(removing)}
        title="Gỡ khỏi gia đình?"
        destructive
        isLoading={remove.isPending}
        confirmLabel="Gỡ"
        description={
          <span className="block space-y-1">
            <span className="block">
              Gỡ <strong>{removing ? participantDisplayName(removing) : ''}</strong> ({removing ? getRelationLabel(removing.relationToStudent) : ''}) khỏi gia đình của lead này.
            </span>
            <span className="block">Lịch sử đồng ý liên lạc đã ghi vẫn được giữ.</span>
          </span>
        }
        onClose={() => !remove.isPending && setRemoving(null)}
        onConfirm={() => void doRemove()}
      />
    </>
  );
};

