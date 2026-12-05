import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ExternalLink, Loader2, RefreshCw, ShieldAlert, UsersRound } from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { Switch } from '@/components/ui/switch';
import { FIELD_HELP } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { useLostReasons } from '../hooks';
import { previewTransition, toastOpportunityError, useTransitionOpportunity } from '../opportunityHooks';
import {
  buildFieldValues,
  buildTransitionRequest,
  checklistItemsOf,
  checklistKey,
  computePopupReadiness,
  isPartyRealizationRequirement,
  fieldLabel,
  gateFailuresFromError,
  OVERRIDE_MIN_LENGTH,
  pendingChecklistItems,
  staticFieldValue,
  type ChecklistDrafts,
  type ChecklistDraftStatus,
  type EffectiveRequirement,
  type GateFailure,
} from '../opportunityHelpers';
import type { CrmOpportunityChecklistItemDto, CrmOpportunityDto, CrmStageGatePreviewDto } from '../opportunityTypes';
import { GateFieldInput, GateRequirementGroups } from './OpportunityUi';

const isConflict = (err: unknown) => (err as { code?: string } | null)?.code === 'CONCURRENCY_CONFLICT';
const PREVIEW_DEBOUNCE_MS = 450;

interface Props {
  opportunity: CrmOpportunityDto;
  preview: CrmStageGatePreviewDto;
  onClose: () => void;
  onTransitioned: (opp: CrmOpportunityDto) => void;
  onReload: () => Promise<unknown>;
  /** Mở hộp thoại "Tạo hồ sơ khách hàng" (điều kiện PartyRealization — không vượt được). */
  onOpenRealize?: () => void;
}

/** Ô checklist trong popup: Chưa xong / Xong / Miễn (+ lý do). */
const ChecklistDraftRow: React.FC<{
  item: CrmOpportunityChecklistItemDto;
  draft?: { status: ChecklistDraftStatus; waiveReason?: string };
  onChange: (d: { status: ChecklistDraftStatus; waiveReason?: string } | null) => void;
  showWaiveError: boolean;
}> = ({ item, draft, onChange, showWaiveError }) => {
  const status = draft?.status ?? (item.status as ChecklistDraftStatus);
  const options = [
    { value: 'Pending' as const, label: 'Chưa xong' },
    { value: 'Done' as const, label: 'Xong' },
    ...(item.allowWaive ? [{ value: 'Waived' as const, label: 'Miễn' }] : []),
  ];
  return (
    <li className="py-1.5">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[13px] min-w-0 flex-1 break-words">
          {item.label}
          {item.isMandatory ? <span className="text-rose-600 ml-0.5">*</span> : <span className="ml-1 text-[11px] text-slate-500">(không bắt buộc)</span>}
          {item.documentCode && <span className="ml-1.5 text-[11px] font-mono text-slate-500">{item.documentCode}</span>}
        </span>
        <ChoiceButtons<ChecklistDraftStatus>
          ariaLabel={`Trạng thái mục ${item.label}`}
          size="xs"
          value={status}
          options={options}
          onChange={(v) => onChange(v === item.status ? null : { status: v, waiveReason: v === 'Waived' ? draft?.waiveReason ?? '' : undefined })}
          className="shrink-0"
        />
      </div>
      {status === 'Waived' && (
        <Input
          aria-label={`Lý do miễn ${item.label}`}
          controlSize="sm"
          className="mt-1"
          placeholder="Lý do miễn (bắt buộc)"
          maxLength={300}
          value={draft?.waiveReason ?? ''}
          onChange={(e) => onChange({ status: 'Waived', waiveReason: e.target.value })}
          error={showWaiveError && !draft?.waiveReason?.trim() ? 'Nhập lý do miễn' : undefined}
        />
      )}
    </li>
  );
};

/** SCR-CRM-09P — Stage Popup: điền trường thiếu, tick checklist, lý do Lost, ghi chú, vượt điều kiện. */
export const StageGatePopup: React.FC<Props> = ({ opportunity: opp, preview: initialPreview, onClose, onTransitioned, onReload, onOpenRealize }) => {
  const transition = useTransitionOpportunity();
  const [preview, setPreview] = useState(initialPreview);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<unknown>(null);
  const [touched, setTouched] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [gateFailures, setGateFailures] = useState<GateFailure[]>([]);
  const [reloading, setReloading] = useState(false);

  // Trường cần nhập: RequiredField chưa đạt ở lần preview đầu + popupFieldCodes của transition (giữ ổn định khi ✗ → ✓).
  const fieldTypes = useMemo(() => {
    const m: Record<string, string | null | undefined> = {};
    initialPreview.requirements.forEach((r) => r.fieldCode && (m[r.fieldCode] = r.fieldInputType));
    return m;
  }, [initialPreview]);
  const shownFieldCodes = useMemo(() => {
    const s = new Set<string>();
    initialPreview.requirements.forEach((r) => r.fieldCode && r.status === 'Fail' && s.add(r.fieldCode));
    (initialPreview.popupFieldCodes ?? []).forEach((c) => s.add(c));
    return s;
  }, [initialPreview]);
  const requirementFieldCodes = useMemo(() => new Set(initialPreview.requirements.filter((r) => r.fieldCode).map((r) => r.fieldCode as string)), [initialPreview]);
  const extraFieldCodes = [...shownFieldCodes].filter((c) => !requirementFieldCodes.has(c));
  const checklistTemplateIds = useMemo(
    () => new Set(initialPreview.requirements.filter((r) => r.requirementType === 'Checklist' && r.status === 'Fail' && r.checklistTemplateId).map((r) => r.checklistTemplateId as string)),
    [initialPreview]
  );

  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    shownFieldCodes.forEach((c) => (init[c] = staticFieldValue(opp, c) ?? ''));
    return init;
  });
  const [checklistDrafts, setChecklistDrafts] = useState<ChecklistDrafts>({});
  const [lostReasonId, setLostReasonId] = useState('');
  const [comment, setComment] = useState('');
  const [overrideEnabled, setOverrideEnabled] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');

  const readiness = computePopupReadiness(preview, opp.checklist, { checklistDrafts, lostReasonId, comment, overrideEnabled, overrideReason });
  const isLost = preview.toCategory === 'Lost';
  const { data: lostReasons = [], isLoading: reasonsLoading } = useLostReasons(readiness.needsLostReason);
  const reasonOptions: SelectOption[] = useMemo(
    () => lostReasons.map((r) => ({ value: r.id, label: r.reasonText, sublabel: r.category || r.code, group: r.category || undefined })),
    [lostReasons]
  );

  // Xem trước lại (debounce) khi giá trị trường đổi — server đánh giá với giá trị hiện có + giá trị đang nhập.
  const fieldPayload = useMemo(() => buildFieldValues(fieldValues, fieldTypes), [fieldValues, fieldTypes]);
  const fieldKey = JSON.stringify(fieldPayload);
  const seq = useRef(0);
  const firstRun = useRef(true);
  const runPreview = async () => {
    const my = ++seq.current;
    setPreviewing(true);
    try {
      const res = await previewTransition(opp.id, { toStageCode: initialPreview.toStageCode, fieldValues: fieldPayload });
      if (my === seq.current) {
        setPreview(res);
        setPreviewError(null);
      }
    } catch (err) {
      if (my === seq.current) setPreviewError(err);
    } finally {
      if (my === seq.current) setPreviewing(false);
    }
  };
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    const t = window.setTimeout(() => void runPreview(), PREVIEW_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldKey, opp.rowVersion]);

  const dirty = Object.values(fieldValues).some(Boolean) || Object.keys(checklistDrafts).length > 0 || Boolean(lostReasonId || comment || overrideReason);
  const stageName = (code: string) => opp.stages.find((s) => s.stageCode === code)?.name ?? code;
  const ctx = { programId: opp.programId, legalEntityId: opp.owningLegalEntityId, businessUnitId: opp.owningBusinessUnitId };
  const setField = (code: string, v: string) => setFieldValues((s) => ({ ...s, [code]: v }));

  const submit = async () => {
    setTouched(true);
    if (!readiness.canSubmit) return;
    setSubmitError(null);
    setGateFailures([]);
    const payload = buildTransitionRequest({
      toStageCode: preview.toStageCode,
      rowVersion: opp.rowVersion,
      fieldValues: fieldPayload,
      checklistDrafts,
      needsLostReason: readiness.needsLostReason,
      lostReasonId,
      comment,
      overrideReason: readiness.useOverride ? overrideReason : null,
    });
    try {
      const res = await transition.mutateAsync({ id: opp.id, payload });
      toast.success(`Đã chuyển sang ${preview.toStageName || stageName(preview.toStageCode)}${readiness.useOverride ? ' (vượt điều kiện)' : ''}`);
      onTransitioned(res);
      onClose();
    } catch (err) {
      const failures = gateFailuresFromError(err);
      if (failures.length || (err as { code?: string })?.code === 'CRM_STAGE_GATE_FAILED') {
        setGateFailures(failures);
        void runPreview();
        toastOpportunityError(err, '');
        return;
      }
      if ((err as { code?: string })?.code === 'CRM_PARTY_DECISION_REQUIRED') {
        // Cần quyết định hồ sơ trùng → không phải lỗi form; mở thẳng "Tạo hồ sơ khách hàng" nếu có thể.
        void runPreview();
        toastOpportunityError(err, 'Cần tạo hồ sơ khách hàng trước khi chốt.', { onOpenRealize: openRealize });
        return;
      }
      setSubmitError(err);
      if (!isConflict(err)) toastOpportunityError(err, 'Không chuyển được giai đoạn.');
    }
  };

  const openRealize = onOpenRealize
    ? () => {
        onClose();
        onOpenRealize();
      }
    : undefined;

  const renderAction = (r: EffectiveRequirement) => {
    if (isPartyRealizationRequirement(r) && r.effectiveStatus === 'Fail') {
      return (
        <div className="flex items-center gap-2 flex-wrap">
          {openRealize ? (
            <Button size="xs" variant="outline" icon={UsersRound} onClick={openRealize}>
              Mở Tạo hồ sơ khách hàng
            </Button>
          ) : (
            <span className="text-xs text-slate-600 dark:text-slate-300">Mở “Tạo hồ sơ khách hàng” trên trang cơ hội để xử lý.</span>
          )}
          <span className="text-[11px] text-slate-500">Điều kiện này không thể vượt.</span>
        </div>
      );
    }
    if (r.fieldCode && shownFieldCodes.has(r.fieldCode)) {
      const failMsg = gateFailures.find((f) => f.field === r.fieldCode)?.message;
      return (
        <div className="max-w-sm">
          <GateFieldInput
            fieldCode={r.fieldCode}
            inputType={r.fieldInputType ?? fieldTypes[r.fieldCode]}
            value={fieldValues[r.fieldCode] ?? ''}
            onChange={(v) => setField(r.fieldCode as string, v)}
            ctx={ctx}
            size="sm"
            hideLabel
            error={failMsg}
          />
        </div>
      );
    }
    if (r.requirementType === 'Checklist' && r.checklistTemplateId && (checklistTemplateIds.has(r.checklistTemplateId) || r.effectiveStatus === 'Fail')) {
      const pending = pendingChecklistItems(opp.checklist, r.checklistTemplateId);
      if (checklistItemsOf(opp.checklist, r.checklistTemplateId).length === 0)
        return <p className={FIELD_HELP}>Cơ hội chưa có mục nào của mẫu checklist này — báo quản trị kiểm tra cấu hình.</p>;
      if (pending.length === 0) return null;
      return (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-md bg-slate-50/70 dark:bg-slate-800/40 px-2">
          {pending.map((it) => {
            const key = checklistKey(it.templateId, it.itemCode);
            return (
              <ChecklistDraftRow
                key={key}
                item={it}
                draft={checklistDrafts[key]}
                showWaiveError={touched}
                onChange={(d) =>
                  setChecklistDrafts((s) => {
                    const next = { ...s };
                    if (d) next[key] = d;
                    else delete next[key];
                    return next;
                  })
                }
              />
            );
          })}
        </ul>
      );
    }
    if (r.requirementType === 'RequiredActivity' && r.effectiveStatus === 'Fail') {
      return (
        <div className="flex items-center gap-2 flex-wrap">
          <a
            href={`/crm/leads/${opp.leadId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="relative inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-sky-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded"
            title="Mở tab mới — ghi xong bấm “Kiểm tra lại”"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Ghi nhật ký tư vấn
            <span className="sr-only"> (mở tab mới — ghi xong bấm “Kiểm tra lại”)</span>
          </a>
        </div>
      );
    }
    return null;
  };

  const blocking = readiness.remainingBlocking.length;
  const toName = preview.toStageName || stageName(preview.toStageCode);

  return (
    <Modal
      isOpen
      onClose={() => !transition.isPending && onClose()}
      size="xl"
      isDirty={dirty && !transition.isPending}
      title={
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <span className="truncate">{stageName(preview.fromStageCode || opp.stageCode)}</span>
          <ArrowRight className="w-4 h-4 shrink-0 text-slate-400" />
          <span className={cn('truncate', isLost && 'text-rose-700 dark:text-rose-300')}>{toName}</span>
        </span>
      }
      description={`${opp.opportunityCode} · ${opp.studentName}`}
      headerActions={
        <Button variant="ghost" size="sm" icon={previewing ? Loader2 : RefreshCw} onClick={() => void runPreview()} disabled={previewing} title="Kiểm tra lại điều kiện" aria-label="Kiểm tra lại điều kiện">
          <span className="hidden sm:inline">Kiểm tra lại</span>
        </Button>
      }
      footer={
        <div className="flex items-center gap-2 w-full min-w-0">
          <p className={cn('text-xs min-w-0 truncate mr-auto', readiness.canSubmit ? 'text-slate-500' : 'text-rose-700 dark:text-rose-300')} title={readiness.blockedReason ?? undefined} aria-live="polite">
            {previewing ? 'Đang kiểm tra lại điều kiện…' : readiness.blockedReason ?? (readiness.useOverride ? 'Sẽ chuyển với lý do vượt điều kiện.' : 'Đủ điều kiện để chuyển.')}
          </p>
          <Button variant="ghost" onClick={onClose} disabled={transition.isPending}>
            Huỷ
          </Button>
          <Button
            variant={isLost ? 'danger' : 'primary'}
            loading={transition.isPending}
            disabled={!readiness.canSubmit || previewing}
            title={readiness.blockedReason ?? undefined}
            onClick={submit}
            className={readiness.useOverride && !isLost ? 'bg-amber-600 hover:bg-amber-700 text-white' : undefined}
          >
            {readiness.useOverride ? 'Chuyển dù chưa đủ điều kiện' : isLost ? 'Đánh dấu thất bại' : 'Xác nhận chuyển'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <MutationErrorBanner
          error={submitError}
          isReloading={reloading}
          onReloadLatest={
            isConflict(submitError)
              ? async () => {
                  setReloading(true);
                  try {
                    await onReload();
                    setSubmitError(null);
                  } finally {
                    setReloading(false);
                  }
                }
              : undefined
          }
        />
        {previewError != null && <MutationErrorBanner error={previewError} />}
        {gateFailures.length > 0 && (
          <div role="alert" className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/80 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
            <p className="font-semibold">Máy chủ từ chối: còn điều kiện chưa đạt</p>
            <ul className="list-disc pl-4 mt-1 space-y-0.5">
              {gateFailures.map((f, i) => (
                <li key={i}>
                  {f.field && <span className="font-mono mr-1">{fieldLabel(f.field)}:</span>}
                  {f.message}
                </li>
              ))}
            </ul>
          </div>
        )}
        {!preview.isTransitionAllowed && (
          <p className="rounded-md bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">Pipeline (chế độ Chặt chẽ) không cho phép chuyển từ giai đoạn hiện tại sang giai đoạn này.</p>
        )}

        <GateRequirementGroups items={readiness.effective} renderAction={renderAction} stageName={stageName} emptyText={isLost ? 'Chuyển sang Thất bại không đánh giá điều kiện rời giai đoạn.' : undefined} />

        {extraFieldCodes.length > 0 && (
          <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">Thông tin cần cập nhật khi chuyển</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3">
              {extraFieldCodes.map((c) => (
                <GateFieldInput key={c} fieldCode={c} inputType={fieldTypes[c]} value={fieldValues[c] ?? ''} onChange={(v) => setField(c, v)} ctx={ctx} />
              ))}
            </div>
          </section>
        )}

        {(readiness.needsLostReason || readiness.needsComment || isLost) && (
          <section className="space-y-3">
            {readiness.needsLostReason && (
              <CustomSelect
                label="Lý do thất bại"
                required
                options={reasonOptions}
                value={lostReasonId || null}
                onChange={(v) => setLostReasonId(v || '')}
                searchable
                disabled={reasonsLoading}
                placeholder={reasonsLoading ? 'Đang tải…' : 'Chọn lý do'}
                error={touched ? readiness.errors.lostReason : undefined}
                helperText={!reasonsLoading && reasonOptions.length === 0 ? 'Chưa cấu hình danh mục lý do mất.' : undefined}
              />
            )}
            <Textarea
              label={readiness.needsComment ? 'Ghi chú *' : 'Ghi chú (tuỳ chọn)'}
              rows={3}
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Căn cứ quyết định — hiển thị trong lịch sử cơ hội"
              error={touched ? readiness.errors.comment : undefined}
            />
          </section>
        )}
        {!readiness.needsLostReason && !readiness.needsComment && !isLost && (
          <Textarea label="Ghi chú (tuỳ chọn)" rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Hiển thị trong lịch sử cơ hội" />
        )}

        {blocking > 0 && preview.canOverride && !readiness.overrideAllowed && (
          <p className="flex items-start gap-1.5 rounded-md bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-px" />
            Không thể vượt điều kiện khi chưa tạo hồ sơ khách hàng — hoàn tất “Tạo hồ sơ khách hàng” trước.
          </p>
        )}
        {blocking > 0 && readiness.overrideAllowed && (
          <section className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-2">
            <label className="flex items-center gap-2 text-sm font-medium text-amber-900 dark:text-amber-200 cursor-pointer">
              <Switch checked={overrideEnabled} onCheckedChange={setOverrideEnabled} aria-label="Chuyển dù chưa đủ điều kiện" />
              <ShieldAlert className="w-4 h-4" /> Chuyển dù chưa đủ điều kiện
            </label>
            <p className="text-xs text-amber-800 dark:text-amber-300">
              Cơ hội sẽ mang huy hiệu “Vượt điều kiện” cho tới khi đủ {blocking} điều kiện còn thiếu. Lý do được ghi vào lịch sử và nhật ký kiểm toán.
            </p>
            {overrideEnabled && (
              <Textarea
                label={`Lý do vượt điều kiện (tối thiểu ${OVERRIDE_MIN_LENGTH} ký tự)`}
                required
                rows={3}
                maxLength={1000}
                showCharCount
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                error={touched || overrideReason.length > 0 ? readiness.errors.override : undefined}
              />
            )}
          </section>
        )}
      </div>
    </Modal>
  );
};
