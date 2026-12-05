import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BadgeCheck, Info, UserPlus, UsersRound } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Textarea } from '@/components/common/Input';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState, isConflictError } from '@/components/common/QueryState';
import { cn } from '@/lib/utils';
import { formatDateVi } from '../crmHelpers';
import {
  buildRealizeRequest,
  formatPartyMatchedFields,
  formatRealizeSummary,
  getRealizeStatusMeta,
  getRelationLabel,
  householdErrorMessage,
  NEW_PARTY,
  realizeNeedsReason,
  realizeOverrideForbidden,
  summarizeRealize,
  type RealizeChoices,
} from '../householdHelpers';
import { useRealizeParties, useRealizePreview } from '../householdHooks';
import type { CrmRealizeCandidateDto, CrmRealizeParticipantDto } from '../householdTypes';
import type { CrmOpportunityDto } from '../opportunityTypes';

interface Props {
  isOpen: boolean;
  opportunity: CrmOpportunityDto;
  onClose: () => void;
  /** 409: tải lại cơ hội (RowVersion mới). */
  onReloadOpportunity: () => Promise<unknown>;
}

const RADIO = 'h-3.5 w-3.5 mt-0.5 shrink-0 accent-sky-600 disabled:cursor-not-allowed';

const CandidateOption: React.FC<{
  name: string;
  c: CrmRealizeCandidateDto;
  checked: boolean;
  disabled: boolean;
  onSelect: () => void;
}> = ({ name, c, checked, disabled, onSelect }) => {
  const fields = formatPartyMatchedFields(c.matchedFields);
  const block = c.action === 'Block';
  return (
    <label
      className={cn(
        'flex items-start gap-2 rounded-md border px-2.5 py-2 min-w-0',
        checked ? 'border-sky-300 bg-sky-50/70 dark:border-sky-800 dark:bg-sky-950/30' : 'border-slate-200 dark:border-slate-700',
        disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
      )}
    >
      <input type="radio" name={name} className={RADIO} checked={checked} disabled={disabled} onChange={onSelect} />
      <span className="min-w-0 flex-1 text-xs space-y-0.5">
        <span className="flex items-center gap-1.5 flex-wrap">
          <span className="font-medium text-[13px] text-slate-800 dark:text-slate-100">Dùng hồ sơ này: {c.fullName}</span>
          <StatusBadge status={c.action} label={block ? 'Trùng chặn' : 'Nghi trùng'} tone={block ? 'danger' : 'warning'} size="sm" />
        </span>
        <span className="block text-slate-600 dark:text-slate-300 tabular-nums">
          {[c.dateOfBirth ? `Sinh ${formatDateVi(c.dateOfBirth)}` : null, c.phone, c.email, c.idNumber ? `CCCD ${c.idNumber}` : null].filter(Boolean).join(' · ') || '—'}
        </span>
        {fields && <span className="block text-slate-500">Trùng: {fields}</span>}
      </span>
    </label>
  );
};

const ParticipantRow: React.FC<{
  p: CrmRealizeParticipantDto;
  choice: RealizeChoices[string];
  disabled: boolean;
  onChoose: (value: string) => void;
}> = ({ p, choice, disabled, onChoose }) => {
  const m = getRealizeStatusMeta(p.status);
  const name = `realize-${p.participantId}`;
  const blockNoOverride = p.candidates.some((c) => c.action === 'Block' && !c.canOverride);
  const selected = choice ? (choice.decision === 'UseExisting' ? choice.partyId : NEW_PARTY) : null;
  return (
    <li className="rounded-md border border-slate-200 dark:border-slate-700 p-3 space-y-2 min-w-0">
      <div className="flex items-start gap-2 min-w-0">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">{p.fullName || <span className="italic text-slate-500">Chưa có tên</span>}</span>
            <span className="text-xs text-slate-500">· {p.isStudent ? 'Học sinh' : getRelationLabel(p.relationToStudent)}</span>
            {p.isRequired && <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">Bắt buộc</span>}
          </div>
          <div className="text-[11px] text-slate-500">
            {[p.isLegalGuardian && 'Giám hộ hợp pháp', p.isPayer && 'Người chi trả'].filter(Boolean).join(' · ')}
          </div>
        </div>
        <span className="flex items-center gap-1 shrink-0">
          <StatusBadge status={String(p.status)} label={m.label} tone={m.tone} size="sm" />
          {p.status === 'Linked' && p.partyCode && <span className="text-[11px] tabular-nums text-slate-600 dark:text-slate-300">{p.partyCode}</span>}
        </span>
      </div>
      {p.issues.length > 0 && (
        <ul className={cn('text-xs space-y-0.5 list-disc pl-4', p.status === 'Invalid' ? 'text-rose-700 dark:text-rose-300' : 'text-amber-800 dark:text-amber-300')}>
          {p.issues.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
      {p.status === 'NeedsDecision' && (
        <fieldset className="space-y-1.5" aria-label={`Quyết định cho ${p.fullName ?? 'người này'}`}>
          {p.candidates.map((c) => (
            <CandidateOption key={c.partyId} name={name} c={c} checked={selected === c.partyId} disabled={disabled} onSelect={() => onChoose(c.partyId)} />
          ))}
          <label
            className={cn(
              'flex items-start gap-2 rounded-md border px-2.5 py-2',
              selected === NEW_PARTY ? 'border-sky-300 bg-sky-50/70 dark:border-sky-800 dark:bg-sky-950/30' : 'border-dashed border-slate-300 dark:border-slate-700',
              disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
            )}
          >
            <input type="radio" name={name} className={RADIO} checked={selected === NEW_PARTY} disabled={disabled} onChange={() => onChoose(NEW_PARTY)} />
            <span className="text-xs min-w-0">
              <span className="block font-medium text-[13px] text-slate-800 dark:text-slate-100">Không phải người này — tạo mới</span>
              {blockNoOverride && selected === NEW_PARTY && (
                <span className="block text-rose-700 dark:text-rose-300">Có hồ sơ trùng ở mức Chặn và bạn không có quyền vượt — hãy chọn hồ sơ có sẵn hoặc nhờ quản lý.</span>
              )}
            </span>
          </label>
        </fieldset>
      )}
    </li>
  );
};

/** "Tạo hồ sơ khách hàng" (BR-CRM-032): xem trước từng người trong gia đình, quyết định hồ sơ trùng, tạo / liên kết Party. */
export const RealizePartiesDialog: React.FC<Props> = ({ isOpen, opportunity: opp, onClose, onReloadOpportunity }) => {
  const preview = useRealizePreview(opp.id, isOpen);
  const realize = useRealizeParties();
  const [choices, setChoices] = useState<RealizeChoices>({});
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);
  const isLost = opp.stageCategory === 'Lost';

  useEffect(() => {
    if (!isOpen) return;
    setChoices({});
    setReason('');
    setTouched(false);
    setConfirmOpen(false);
    setSubmitError(null);
  }, [isOpen]);

  const data = preview.data;
  const summary = useMemo(() => summarizeRealize(data, choices), [data, choices]);
  const needsReason = realizeNeedsReason(data, choices);
  const overrideForbidden = realizeOverrideForbidden(data, choices);
  const reasonError = touched && needsReason && !reason.trim() ? 'Nhập lý do tạo mới dù có hồ sơ trùng' : undefined;
  const nothingToDo = summary.create + summary.useExisting === 0;

  let blockedReason: string | null = null;
  if (isLost) blockedReason = 'Cơ hội đã thất bại — không tạo hồ sơ khách hàng.';
  else if (summary.undecided > 0) blockedReason = `Còn ${summary.undecided} người cần chọn hồ sơ có sẵn hoặc tạo mới.`;
  else if (overrideForbidden) blockedReason = 'Không có quyền tạo mới khi trùng ở mức Chặn.';
  else if (nothingToDo) blockedReason = 'Không có hồ sơ nào cần tạo hoặc liên kết.';
  else if (needsReason && !reason.trim()) blockedReason = 'Nhập lý do tạo mới dù trùng.';

  const choose = (participantId: string, value: string) => {
    setChoices((c) => ({ ...c, [participantId]: value === NEW_PARTY ? { decision: 'CreateNew' } : { decision: 'UseExisting', partyId: value } }));
  };

  const requestSubmit = () => {
    setTouched(true);
    if (blockedReason) return;
    setConfirmOpen(true);
  };

  const doSubmit = async () => {
    if (!data) return;
    setSubmitError(null);
    try {
      await realize.mutateAsync({ opportunityId: opp.id, leadId: opp.leadId, payload: buildRealizeRequest(data, choices, { reason, rowVersion: opp.rowVersion }) });
      setConfirmOpen(false);
      onClose();
    } catch (err) {
      setConfirmOpen(false);
      setSubmitError(err);
      const status = (err as { status?: number } | null)?.status;
      if (status === 422) void preview.refetch();
    }
  };

  const reloadLatest = async () => {
    setReloading(true);
    try {
      await Promise.all([onReloadOpportunity(), preview.refetch()]);
      setSubmitError(null);
    } finally {
      setReloading(false);
    }
  };

  let body: React.ReactNode;
  if (preview.isLoading) body = <BlockSkeleton blocks={2} />;
  else if (preview.isError && !data) body = <QueryErrorState compact error={preview.error} onRetry={() => void preview.refetch()} title="Không tải được bản xem trước hồ sơ khách hàng" />;
  else if (data)
    body = (
      <div className="space-y-3">
        {submitError != null && (
          <MutationErrorBanner
            error={isConflictError(submitError) ? submitError : { ...(submitError as object), message: householdErrorMessage(submitError, 'Không tạo được hồ sơ khách hàng.') }}
            isReloading={reloading}
            onReloadLatest={isConflictError(submitError) ? () => void reloadLatest() : undefined}
          />
        )}
        {isLost && (
          <p className="flex items-start gap-2 rounded-md bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
            <Info className="w-4 h-4 shrink-0" /> Cơ hội đã thất bại — chỉ xem, không tạo hồ sơ khách hàng.
          </p>
        )}
        {data.studentPartyId && (
          <p className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
            <BadgeCheck className="w-4 h-4 shrink-0" /> Học sinh đã có hồ sơ khách hàng.
          </p>
        )}
        {data.isBlocked && !isLost && (
          <p className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Chưa chốt thành công được: còn người bắt buộc (học sinh, giám hộ, người chi trả) thiếu thông tin hoặc có thể trùng hồ sơ.
          </p>
        )}
        {data.participants.length === 0 ? (
          <p className="text-xs text-slate-500">Gia đình chưa có ai — thêm học sinh và người thân ở thẻ Gia đình.</p>
        ) : (
          <ul className={cn('space-y-2', preview.isFetching && 'opacity-70')} aria-busy={preview.isFetching}>
            {data.participants.map((p) => (
              <ParticipantRow key={p.participantId} p={p} choice={choices[p.participantId]} disabled={isLost || realize.isPending} onChoose={(v) => choose(p.participantId, v)} />
            ))}
          </ul>
        )}
        {needsReason && (
          <Textarea
            label="Lý do tạo mới dù có hồ sơ trùng *"
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ví dụ: trùng SĐT vì dùng số của bố, đã xác minh CCCD khác người"
            error={reasonError}
            helperText={reasonError ? undefined : 'Ghi vào nhật ký quyết định trùng.'}
          />
        )}
        <p className="text-xs text-slate-600 dark:text-slate-300">{formatRealizeSummary(summary)}</p>
      </div>
    );

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !realize.isPending && onClose()}
      size="xl"
      isDirty={(Object.keys(choices).length > 0 || reason.trim().length > 0) && !realize.isPending}
      title={
        <span className="inline-flex items-center gap-2">
          <UsersRound className="w-4 h-4" /> Tạo hồ sơ khách hàng
        </span>
      }
      description={`${opp.opportunityCode} · ${opp.studentName}`}
      footer={
        <div className="flex items-center gap-2 w-full min-w-0">
          <p className={cn('text-xs min-w-0 truncate mr-auto', blockedReason ? 'text-rose-700 dark:text-rose-300' : 'text-slate-500')} title={blockedReason ?? undefined}>
            {data ? blockedReason ?? 'Sẵn sàng tạo / liên kết hồ sơ.' : ''}
          </p>
          <Button variant="ghost" onClick={onClose} disabled={realize.isPending}>
            Đóng
          </Button>
          <Button icon={UserPlus} loading={realize.isPending} disabled={!data || isLost || Boolean(blockedReason && !(needsReason && !reason.trim()))} onClick={requestSubmit} title={blockedReason ?? undefined}>
            Tạo hồ sơ
          </Button>
        </div>
      }
    >
      {body}
      <ConfirmDialog
        isOpen={confirmOpen}
        title="Xác nhận tạo hồ sơ khách hàng"
        isLoading={realize.isPending}
        confirmLabel="Tạo hồ sơ"
        variant="primary"
        description={
          <span className="block space-y-1">
            <span className="block">{formatRealizeSummary(summary)}.</span>
            {summary.useExisting > 0 && <span className="block">Người được gắn với hồ sơ có sẵn sẽ dùng chung lịch sử khách hàng.</span>}
            {summary.invalid > 0 && <span className="block text-amber-700 dark:text-amber-300">{summary.invalid} người thiếu thông tin sẽ chưa được tạo.</span>}
          </span>
        }
        onClose={() => !realize.isPending && setConfirmOpen(false)}
        onConfirm={() => void doSubmit()}
      />
    </Modal>
  );
};
