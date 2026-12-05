import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, GitMerge, Info } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Textarea } from '@/components/common/Input';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState, isConflictError } from '@/components/common/QueryState';
import { cn } from '@/lib/utils';
import { formatDateTimeVi } from '../crmHelpers';
import {
  buildMergeRequest,
  formatLastInteraction,
  formatMergeSummary,
  getMergeFieldValue,
  MERGE_FIELD_LABELS,
  MERGE_REASON_MIN,
  mergeErrorMessage,
  mergeFieldDiffers,
  resolveMergeChoices,
  summarizeMergeMoves,
  validateMergeReason,
} from '../duplicateHelpers';
import { useLeadMergePreview, useMergeLeads } from '../duplicateHooks';
import { CRM_MERGE_FIELDS, type CrmLeadMergeCandidateDto, type CrmMergeField, type CrmMergeFieldChoices } from '../duplicateTypes';
import { LeadStatusBadge } from './CrmUi';

export interface LeadMergeDialogProps {
  isOpen: boolean;
  /** 2–3 lead cùng khối kinh doanh. */
  leadIds: string[];
  onClose: () => void;
  onMerged: (survivorId: string) => void;
}

const LABEL_CELL = 'sticky left-0 z-[1] bg-white dark:bg-slate-900 text-left align-top px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 w-36 min-w-[9rem]';
const CELL = 'align-top px-3 py-2 text-[13px] min-w-[13rem]';
const RADIO = 'h-3.5 w-3.5 mt-0.5 shrink-0 accent-sky-600 disabled:cursor-not-allowed';

const StatRow: React.FC<{ label: string; leads: CrmLeadMergeCandidateDto[]; survivorId: string; render: (l: CrmLeadMergeCandidateDto) => React.ReactNode }> = ({
  label,
  leads,
  survivorId,
  render,
}) => (
  <tr>
    <th scope="row" className={cn(LABEL_CELL, 'font-normal text-slate-500 dark:text-slate-400')}>
      {label}
    </th>
    {leads.map((l) => (
      <td key={l.id} className={cn(CELL, 'text-xs text-slate-600 dark:text-slate-300 tabular-nums', l.id === survivorId && 'bg-sky-50/60 dark:bg-sky-950/20')}>
        {render(l)}
      </td>
    ))}
  </tr>
);

/**
 * SCR-CRM-10 — Hợp nhất lead (FEAT-34): bảng so sánh 2–3 cột, chọn lead giữ lại và nguồn giá trị từng trường,
 * tóm tắt dữ liệu sẽ chuyển, bắt buộc lý do, xác nhận lần hai (không hoàn tác).
 */
export const LeadMergeDialog: React.FC<LeadMergeDialogProps> = ({ isOpen, leadIds, onClose, onMerged }) => {
  const [survivorId, setSurvivorId] = useState<string | null>(null);
  const [userChoices, setUserChoices] = useState<CrmMergeFieldChoices>({});
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const merge = useMergeLeads();
  const idsKey = leadIds.join(',');

  useEffect(() => {
    if (!isOpen) return;
    setSurvivorId(null);
    setUserChoices({});
    setReason('');
    setReasonError(undefined);
    setConfirmOpen(false);
    setSubmitError(null);
  }, [isOpen, idsKey]);

  const countOk = leadIds.length >= 2 && leadIds.length <= 3;
  const preview = useLeadMergePreview(leadIds, survivorId, isOpen && countOk);
  const data = preview.data;
  const leads = useMemo(() => data?.leads ?? [], [data]);
  const effectiveSurvivor = survivorId ?? data?.suggestedSurvivorId ?? leads[0]?.id ?? '';
  const choices = useMemo(
    () => (leads.length ? resolveMergeChoices(leads, effectiveSurvivor, data?.defaultFieldChoices, userChoices) : null),
    [leads, effectiveSurvivor, data?.defaultFieldChoices, userChoices]
  );
  const summary = useMemo(() => summarizeMergeMoves(leads, effectiveSurvivor), [leads, effectiveSurvivor]);
  const survivor = leads.find((l) => l.id === effectiveSurvivor);
  const previewErrors = data?.errors ?? [];
  // Bản so sánh đang tải lại theo lead giữ lại mới → chưa cho hợp nhất trên dữ liệu cũ.
  const refreshing = preview.isFetching;
  const canSubmit = Boolean(choices && survivor) && previewErrors.length === 0 && !refreshing && !merge.isPending;

  const requestMerge = () => {
    const err = validateMergeReason(reason);
    setReasonError(err ?? undefined);
    if (err || !canSubmit) return;
    setConfirmOpen(true);
  };

  const doMerge = async () => {
    if (!choices || !survivor) return;
    setSubmitError(null);
    try {
      const res = await merge.mutateAsync(buildMergeRequest(leads.map((l) => l.id), survivor.id, choices, reason));
      setConfirmOpen(false);
      onMerged(res?.survivorId ?? survivor.id);
    } catch (err) {
      setConfirmOpen(false);
      setSubmitError(err);
      // 422 / 409: điều kiện hợp nhất có thể đã đổi → tải lại bản so sánh.
      const status = (err as { status?: number } | null)?.status;
      if (status === 422 || isConflictError(err)) void preview.refetch();
    }
  };

  const setChoice = (field: CrmMergeField, id: string) => setUserChoices((c) => ({ ...c, [field]: id }));

  let body: React.ReactNode;
  if (!countOk) {
    body = <p className="text-sm text-slate-600 dark:text-slate-300">Chọn 2 hoặc 3 lead cùng khối kinh doanh để hợp nhất.</p>;
  } else if (preview.isLoading) {
    body = <BlockSkeleton blocks={2} />;
  } else if (preview.isError && !data) {
    body = <QueryErrorState compact error={preview.error} onRetry={() => preview.refetch()} title="Không tải được bản so sánh lead" />;
  } else if (data && choices) {
    body = (
      <div className="space-y-3">
        {previewErrors.length > 0 && (
          <div role="alert" className="flex gap-2 rounded-md border border-rose-200 bg-rose-50/90 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <p className="font-semibold">Chưa hợp nhất được</p>
              <ul className="list-disc pl-4 space-y-0.5">
                {previewErrors.map((e) => (
                  <li key={e.code + e.message}>{mergeErrorMessage({ code: e.code, message: e.message })}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {submitError != null && (
          <MutationErrorBanner
            error={isConflictError(submitError) ? submitError : { ...(submitError as object), message: mergeErrorMessage(submitError) }}
            isReloading={refreshing}
            onReloadLatest={isConflictError(submitError) ? () => void preview.refetch().then(() => setSubmitError(null)) : undefined}
          />
        )}

        <div className="relative overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
          <table className={cn('w-full border-collapse', refreshing && 'opacity-70')} aria-busy={refreshing}>
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                <th scope="col" className={cn(LABEL_CELL, 'bg-slate-50 dark:bg-slate-800/50')}>
                  Trường
                </th>
                {leads.map((l) => (
                  <th key={l.id} scope="col" className={cn(CELL, 'text-left font-normal', l.id === effectiveSurvivor && 'bg-sky-50 dark:bg-sky-950/30')}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-100 truncate">{l.leadCode}</span>
                      <LeadStatusBadge status={l.status} />
                    </div>
                    <label className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 cursor-pointer">
                      <input
                        type="radio"
                        name="merge-survivor"
                        className={RADIO}
                        checked={l.id === effectiveSurvivor}
                        disabled={merge.isPending}
                        onChange={() => setSurvivorId(l.id)}
                      />
                      Giữ lại
                    </label>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {CRM_MERGE_FIELDS.map((field) => {
                const differs = mergeFieldDiffers(leads, field);
                return (
                  <tr key={field}>
                    <th scope="row" className={LABEL_CELL}>
                      {MERGE_FIELD_LABELS[field]}
                      {differs && <span className="block text-[10px] font-normal text-amber-600 dark:text-amber-400">Khác nhau</span>}
                    </th>
                    {leads.map((l) => {
                      const value = getMergeFieldValue(l, field);
                      const selected = choices[field] === l.id;
                      const radioDisabled = merge.isPending || (value === null && leads.some((x) => getMergeFieldValue(x, field) !== null));
                      return (
                        <td key={l.id} className={cn(CELL, l.id === effectiveSurvivor && 'bg-sky-50/60 dark:bg-sky-950/20')}>
                          <label className={cn('flex items-start gap-1.5 min-w-0', radioDisabled ? 'cursor-default' : 'cursor-pointer')}>
                            <input
                              type="radio"
                              name={`merge-field-${field}`}
                              className={RADIO}
                              checked={selected}
                              disabled={radioDisabled}
                              onChange={() => setChoice(field, l.id)}
                              aria-label={`${MERGE_FIELD_LABELS[field]}: lấy từ ${l.leadCode}`}
                            />
                            <span className={cn('min-w-0 break-words', selected ? 'font-medium text-slate-900 dark:text-slate-50' : 'text-slate-600 dark:text-slate-300')}>
                              {value ?? <span className="text-slate-400">—</span>}
                              {field === 'Phone' && l.isPhoneMasked && value && <span className="ml-1 text-[11px] text-slate-500">(đã che)</span>}
                            </span>
                          </label>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              <StatRow label="Touchpoint" leads={leads} survivorId={effectiveSurvivor} render={(l) => l.touchpointCount} />
              <StatRow label="Nhật ký tư vấn" leads={leads} survivorId={effectiveSurvivor} render={(l) => l.consultationLogCount} />
              <StatRow label="Cơ hội (đang mở)" leads={leads} survivorId={effectiveSurvivor} render={(l) => `${l.opportunityCount} (${l.openOpportunityCount})`} />
              <StatRow label="Người phụ trách" leads={leads} survivorId={effectiveSurvivor} render={(l) => l.assignedToName || 'Chưa giao'} />
              <StatRow label="Ngày tạo" leads={leads} survivorId={effectiveSurvivor} render={(l) => formatDateTimeVi(l.createdAtUtc)} />
              <StatRow label="Tương tác gần nhất" leads={leads} survivorId={effectiveSurvivor} render={(l) => formatLastInteraction(l.lastInteractedAtUtc)} />
            </tbody>
          </table>
        </div>

        <div className="flex gap-2 rounded-md border border-sky-200 bg-sky-50/80 p-3 text-xs text-sky-800 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5 min-w-0">
            <p className="font-medium">{formatMergeSummary(summary)}</p>
            <p>
              Người phụ trách không chọn được — giữ theo lead giữ lại
              {survivor ? (
                <>
                  {' '}
                  (<span className="font-medium">{survivor.assignedToName || 'chưa giao'}</span>)
                </>
              ) : null}
              .
            </p>
          </div>
        </div>

        <Textarea
          label="Lý do hợp nhất *"
          rows={2}
          value={reason}
          maxLength={500}
          onChange={(e) => {
            setReason(e.target.value);
            setReasonError(undefined);
          }}
          placeholder="Ví dụ: cùng một học sinh, lead tạo trùng từ form web và nhập tay"
          error={reasonError}
          helperText={reasonError ? undefined : `Tối thiểu ${MERGE_REASON_MIN} ký tự — ghi vào lịch sử hợp nhất.`}
        />
      </div>
    );
  } else {
    body = <BlockSkeleton blocks={1} />;
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      title={
        <span className="inline-flex items-center gap-2">
          <GitMerge className="w-4 h-4" /> Hợp nhất lead
        </span>
      }
      description="Chọn lead giữ lại và giá trị muốn giữ cho từng trường. Thao tác không hoàn tác được."
      isDirty={(reason.trim().length > 0 || Object.keys(userChoices).length > 0) && !merge.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={merge.isPending}>
            Huỷ
          </Button>
          <Button
            variant="danger"
            icon={GitMerge}
            loading={merge.isPending}
            disabled={!canSubmit}
            onClick={requestMerge}
            title={previewErrors.length > 0 ? 'Xử lý các lỗi chặn ở trên trước khi hợp nhất' : undefined}
          >
            Hợp nhất
          </Button>
        </>
      }
    >
      {body}
      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => !merge.isPending && setConfirmOpen(false)}
        title="Xác nhận hợp nhất lead"
        destructive
        isLoading={merge.isPending}
        confirmLabel="Hợp nhất"
        description={
          <span className="space-y-1 block">
            <span className="block">
              Giữ lại <strong>{summary.survivorCode}</strong>; {summary.mergedCodes.join(', ')} sẽ bị hợp nhất và ẩn khỏi danh sách.
            </span>
            <span className="block">{formatMergeSummary(summary)}</span>
            <span className="block font-medium">Không thể hoàn tác.</span>
          </span>
        }
        onConfirm={() => void doMerge()}
      />
    </Modal>
  );
};
