import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileUp, History, Mail, Paperclip, Phone, ShieldCheck, ShieldOff, UserRound, X } from 'lucide-react';
import { Card } from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { Input, Textarea } from '@/components/common/Input';
import { CustomSelect, type SelectOption } from '@/components/common/CustomSelect';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { SideDrawer } from '@/components/common/SideDrawer';
import { StatusBadge } from '@/components/common/StatusBadge';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState, isConflictError } from '@/components/common/QueryState';
import { FIELD_ERROR, FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { formatDateTimeVi } from '../crmHelpers';
import {
  buildConsentMatrix,
  buildRecordConsentRequest,
  CAPTURE_METHOD_LABELS,
  CONSENT_CHANNELS,
  CONTACT_POINT_TYPE_LABELS,
  CRM_CAPTURE_METHODS,
  emptyConsentForm,
  EVIDENCE_ACCEPT,
  evidenceStrengthLabel,
  getCaptureMethodLabel,
  getChannelLabel,
  getConsentActionMeta,
  getConsentStatusMeta,
  getConsentSummaryMeta,
  getRelationLabel,
  guardianRequired,
  householdErrorMessage,
  legalGuardiansOf,
  parseEvidenceJson,
  participantDisplayName,
  participantRoleChips,
  selectedPurposes,
  sortPurposes,
  validateConsentForm,
  validateEvidenceFile,
  type ConsentFormErrors,
  type ConsentFormMode,
  type ConsentFormState,
} from '../householdHelpers';
import { useLeadConsents, useLeadHousehold, useRecordConsents, useUploadConsentEvidence } from '../householdHooks';
import type { ConsentChannel, ConsentContactPointType, ConsentEventDto, CrmConsentCellDto, CrmConsentEvidenceDto, CrmLeadConsentsDto, CrmConsentCaptureMethod } from '../householdTypes';
import { FormSection } from './CrmUi';

interface Props {
  leadId: string;
  /** Khi có: ẩn nút ghi nhận (vd. cơ hội đã đóng). */
  readOnlyReason?: string | null;
  className?: string;
}

const HISTORY_PREVIEW = 5;
const ALL_CHANNELS = 'All';
type ChannelChoice = ConsentChannel | typeof ALL_CHANNELS;
const CHECKBOX = 'h-4 w-4 rounded border-slate-300 accent-sky-600 shrink-0 mt-0.5 disabled:cursor-not-allowed';

const CHANNEL_OPTIONS: { value: ChannelChoice; label: string }[] = [
  { value: ALL_CHANNELS, label: 'Mọi kênh' },
  ...CONSENT_CHANNELS.map((c) => ({ value: c as ChannelChoice, label: getChannelLabel(c) })),
];
const METHOD_OPTIONS = CRM_CAPTURE_METHODS.map((m) => ({ value: m, label: CAPTURE_METHOD_LABELS[m] }));
const CP_TYPE_OPTIONS = (['Phone', 'Email'] as ConsentContactPointType[]).map((t) => ({ value: t, label: CONTACT_POINT_TYPE_LABELS[t] }));

const formatBytes = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// ------------------------------------------------------------------ ma trận

const CellBadge: React.FC<{ cell: CrmConsentCellDto }> = ({ cell }) => {
  const m = getConsentStatusMeta(cell.status);
  return (
    <span title={cell.decidedAtUtc ? `${m.label} · ${formatDateTimeVi(cell.decidedAtUtc)}` : m.label}>
      <StatusBadge status={String(cell.status)} label={m.label} tone={m.tone} size="sm" />
    </span>
  );
};

const ConsentMatrix: React.FC<{ data: CrmLeadConsentsDto }> = ({ data }) => {
  const rows = useMemo(() => buildConsentMatrix(data), [data]);
  const contacts = data.contacts ?? [];
  if (contacts.length === 0)
    return <p className="rounded-md border border-dashed border-slate-200 dark:border-slate-700 px-3 py-4 text-center text-xs text-slate-500">Gia đình chưa có số điện thoại hoặc email nào để ghi nhận đồng ý.</p>;
  if (rows.length === 0) return <p className="text-xs text-slate-500 py-2">Chưa cấu hình mục đích xử lý dữ liệu nào.</p>;

  return (
    <div className="relative overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
            <th scope="col" className="sticky left-0 z-[1] bg-slate-50 dark:bg-slate-800 text-left font-semibold text-slate-600 dark:text-slate-300 px-2.5 py-2 min-w-[9rem] w-40">
              Mục đích
            </th>
            {contacts.map((c, i) => {
              const Icon = c.contactPointType === 'Email' ? Mail : Phone;
              return (
                <th key={c.contactPointId ?? `${c.contactPointType}-${i}`} scope="col" className="text-left font-normal px-2.5 py-2 min-w-[9.5rem] align-top">
                  <span className="block font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[14rem]" title={c.participantNames ?? undefined}>
                    {c.participantNames || '—'}
                  </span>
                  <span className="flex items-center gap-1 text-[11px] text-slate-500 tabular-nums min-w-0">
                    <Icon className="w-3 h-3 shrink-0" aria-hidden />
                    <span className="truncate max-w-[12rem]" title={c.isMasked ? `${c.contactValue} (đã che)` : c.contactValue}>
                      {c.contactValue}
                    </span>
                    {c.isMasked && <span className="sr-only">(đã che)</span>}
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((row) => (
            <tr key={row.purpose.code}>
              <th scope="row" className="sticky left-0 z-[1] bg-white dark:bg-slate-900 text-left align-top font-medium text-slate-700 dark:text-slate-200 px-2.5 py-2">
                <span className={cn('block', !row.purpose.isActive && 'text-slate-400 line-through')} title={row.purpose.description ?? undefined}>
                  {row.purpose.name}
                </span>
                {(row.purpose.requiresExplicitConsent || row.purpose.requiresBrand) && (
                  <span className="block text-[10px] font-normal text-slate-500">
                    {[row.purpose.requiresExplicitConsent && 'Cần đồng ý rõ ràng', row.purpose.requiresBrand && 'Theo thương hiệu'].filter(Boolean).join(' · ')}
                  </span>
                )}
              </th>
              {row.cells.map((cell, i) => (
                <td key={i} className="align-top px-2.5 py-2">
                  <div className="flex items-center gap-1 flex-wrap">
                    <CellBadge cell={cell.all} />
                    {/* Nhãn lặp ở mọi ô — chỉ cho trình đọc màn hình (Rule 25 mục 6). */}
                    <span className="sr-only">mọi kênh</span>
                  </div>
                  {cell.channels.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {cell.channels.map((ch) => {
                        const m = getConsentStatusMeta(ch.status);
                        return (
                          <span
                            key={String(ch.channel)}
                            className={cn(
                              'inline-flex items-center rounded border px-1 text-[10px] leading-4 whitespace-nowrap',
                              m.tone === 'success'
                                ? 'border-emerald-200 text-emerald-700 dark:border-emerald-900 dark:text-emerald-300'
                                : m.tone === 'danger'
                                  ? 'border-rose-200 text-rose-700 dark:border-rose-900 dark:text-rose-300'
                                  : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400'
                            )}
                            title={ch.decidedAtUtc ? formatDateTimeVi(ch.decidedAtUtc) : undefined}
                          >
                            {getChannelLabel(ch.channel)}: {m.label}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

// ------------------------------------------------------------------ lịch sử

const EventItem: React.FC<{ e: ConsentEventDto }> = ({ e }) => {
  const a = getConsentActionMeta(e.action);
  const ev = parseEvidenceJson(e.evidenceJson);
  const weak = evidenceStrengthLabel(e.evidenceStrength);
  return (
    <li className="text-xs py-2 first:pt-0 last:pb-0">
      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
        <StatusBadge status={String(e.action)} label={a.label} tone={a.tone} size="sm" />
        <span className="font-medium text-slate-800 dark:text-slate-100">{e.purposeName || e.purposeCode}</span>
        <span className="text-slate-500">· {getChannelLabel(e.channel)}</span>
        {e.brandCode && <span className="text-slate-500">· {e.brandCode}</span>}
        {weak && <StatusBadge status="weak" label={weak} tone="warning" size="sm" />}
      </div>
      <div className="mt-0.5 text-slate-600 dark:text-slate-300 min-w-0">
        <span>{e.subjectName || 'Không rõ người'}</span>
        <span className="text-slate-400"> · </span>
        <span className="tabular-nums">{e.contactValue}</span>
        {e.guardianName && <span className="text-slate-500"> · Giám hộ: {e.guardianName}</span>}
      </div>
      <div className="text-slate-500 tabular-nums">
        {e.capturedByName ?? 'Hệ thống'} · {formatDateTimeVi(e.occurredAtUtc)} · {getCaptureMethodLabel(e.captureMethod)}
        {e.privacyNoticeCode && (
          <span>
            {' '}
            · Thông báo {e.privacyNoticeCode}
            {e.privacyNoticeVersion != null ? ` v${e.privacyNoticeVersion}` : ''}
          </span>
        )}
        {e.evidenceDocumentId && (
          <span className="inline-flex items-center gap-0.5">
            {' '}
            · <Paperclip className="w-3 h-3" /> Có tệp bằng chứng
          </span>
        )}
      </div>
      {ev.note && <p className="mt-0.5 text-slate-600 dark:text-slate-300 break-words">“{ev.note}”</p>}
    </li>
  );
};

// ------------------------------------------------------------------ form ghi nhận

const ConsentDrawer: React.FC<{
  leadId: string;
  mode: ConsentFormMode | null;
  consents: CrmLeadConsentsDto;
  onClose: () => void;
  onReload: () => Promise<unknown>;
}> = ({ leadId, mode, consents, onClose, onReload }) => {
  const isOpen = mode !== null;
  const formMode: ConsentFormMode = mode ?? 'Grant';
  const household = useLeadHousehold(leadId, isOpen);
  const record = useRecordConsents();
  const upload = useUploadConsentEvidence();
  const participants = useMemo(() => household.data?.participants ?? [], [household.data]);
  const purposes = useMemo(() => sortPurposes(consents.purposes, true), [consents.purposes]);
  const [form, setForm] = useState<ConsentFormState>(() => emptyConsentForm());
  const [evidence, setEvidence] = useState<CrmConsentEvidenceDto | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [reloading, setReloading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Mở form → mặc định chủ thể là liên hệ chính, thương hiệu theo lead; mục đích KHÔNG tick sẵn.
  useEffect(() => {
    if (!isOpen) return;
    const primary = participants.find((p) => p.isPrimaryContact) ?? participants[0];
    setForm(emptyConsentForm(primary?.id ?? '', consents.brandCode ?? ''));
    setEvidence(null);
    setFileError(null);
    setTouched(false);
    setDirty(false);
    setSubmitError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, mode]);

  // Gia đình tải xong sau khi mở → điền chủ thể mặc định.
  useEffect(() => {
    if (isOpen && !form.participantId && participants.length) {
      const primary = participants.find((p) => p.isPrimaryContact) ?? participants[0];
      setForm((f) => ({ ...f, participantId: primary.id }));
    }
  }, [isOpen, participants, form.participantId]);

  const subject = participants.find((p) => p.id === form.participantId) ?? null;
  const chosen = selectedPurposes(form, purposes, formMode);
  const guardians = legalGuardiansOf(participants);
  const showGuardian = Boolean(subject?.isStudent && subject.isMinor);
  const needGuardian = guardianRequired(subject, chosen, formMode);
  const showBrand = !(formMode === 'Withdraw' && form.allPurposes) && chosen.some((p) => p.requiresBrand);
  const errors: ConsentFormErrors = validateConsentForm(form, { mode: formMode, purposes, subject });
  const shown = touched ? errors : {};

  const update = (patch: Partial<ConsentFormState>) => {
    setForm((f) => ({ ...f, ...patch }));
    setDirty(true);
  };

  const togglePurpose = (code: string) =>
    update({ purposeCodes: form.purposeCodes.includes(code) ? form.purposeCodes.filter((c) => c !== code) : [...form.purposeCodes, code] });

  const participantOptions: SelectOption[] = participants.map((p) => ({
    value: p.id,
    label: participantDisplayName(p),
    sublabel: [p.isStudent ? null : getRelationLabel(p.relationToStudent), ...participantRoleChips(p).map((c) => c.label)].filter(Boolean).join(' · '),
  }));
  const guardianOptions: SelectOption[] = guardians.map((g) => ({ value: g.id, label: participantDisplayName(g), sublabel: getRelationLabel(g.relationToStudent) }));

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const err = validateEvidenceFile(file);
    setFileError(err);
    if (err) return;
    try {
      const res = await upload.mutateAsync({ leadId, file });
      setEvidence(res);
      update({ evidenceDocumentId: res.documentId });
    } catch (e) {
      setFileError(householdErrorMessage(e, 'Không tải được tệp lên.'));
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const submit = async () => {
    setTouched(true);
    if (Object.keys(errors).length > 0) return;
    setSubmitError(null);
    try {
      await record.mutateAsync({ leadId, payload: buildRecordConsentRequest(form, purposes, formMode) });
      onClose();
    } catch (err) {
      setSubmitError(err);
    }
  };

  const reloadLatest = async () => {
    setReloading(true);
    try {
      await Promise.all([onReload(), household.refetch()]);
      setSubmitError(null);
    } finally {
      setReloading(false);
    }
  };

  const isWithdraw = formMode === 'Withdraw';

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={dirty && !record.isPending}
      icon={isWithdraw ? <ShieldOff className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
      title={isWithdraw ? 'Ghi nhận rút lại đồng ý' : 'Ghi nhận đồng ý liên lạc'}
      subtitle={
        isWithdraw
          ? 'Khách không muốn được liên hệ nữa — ghi nhận ngay để mọi kênh ngừng liên lạc'
          : 'Chỉ tick mục đích khách đã đồng ý rõ ràng. Không tick = Chưa rõ (không phải đồng ý)'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={record.isPending}>
            Huỷ
          </Button>
          <Button
            variant={isWithdraw ? 'danger' : 'primary'}
            icon={isWithdraw ? ShieldOff : ShieldCheck}
            loading={record.isPending}
            disabled={upload.isPending}
            onClick={() => void submit()}
          >
            {isWithdraw ? 'Ghi nhận rút lại' : 'Ghi nhận đồng ý'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {submitError != null && (
          <MutationErrorBanner
            error={isConflictError(submitError) ? submitError : { ...(submitError as object), message: householdErrorMessage(submitError, 'Không ghi nhận được.') }}
            isReloading={reloading}
            onReloadLatest={isConflictError(submitError) ? () => void reloadLatest() : undefined}
          />
        )}

        <FormSection icon={<UserRound className="w-3.5 h-3.5" />} title="Ai đồng ý / rút lại">
          {household.isError ? (
            <QueryErrorState compact error={household.error} onRetry={() => void household.refetch()} title="Không tải được danh sách người trong gia đình" />
          ) : (
            <div className="grid gap-x-4 gap-y-3 grid-cols-1 md:grid-cols-2">
              <CustomSelect
                label="Người là chủ thể dữ liệu"
                required
                options={participantOptions}
                value={form.participantId || null}
                onChange={(v) => update({ participantId: v || '', guardianParticipantId: '' })}
                disabled={household.isLoading}
                placeholder={household.isLoading ? 'Đang tải…' : 'Chọn người'}
                error={shown.participantId}
                helperText={subject?.isStudent && !subject.phoneNumber && !subject.email ? 'Học sinh chưa có SĐT / email — dùng điểm liên lạc của người giám hộ hoặc liên hệ chính.' : undefined}
              />
              <ChoiceButtons<ConsentContactPointType>
                label="Điểm liên lạc"
                value={form.contactPointType}
                options={CP_TYPE_OPTIONS}
                onChange={(v) => update({ contactPointType: v })}
              />
            </div>
          )}
          {showGuardian && (
            <div className="space-y-1">
              <p className="rounded-md border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
                Học sinh chưa đủ tuổi — đồng ý cho mục đích cần đồng ý rõ ràng phải do người giám hộ hợp pháp xác nhận.
              </p>
              <CustomSelect
                label="Người giám hộ xác nhận"
                required={needGuardian}
                options={guardianOptions}
                value={form.guardianParticipantId || null}
                onChange={(v) => update({ guardianParticipantId: v || '' })}
                isClearable
                placeholder={guardianOptions.length ? 'Chọn người giám hộ' : 'Chưa có người giám hộ hợp pháp'}
                disabled={guardianOptions.length === 0}
                error={shown.guardian}
                helperText={guardianOptions.length === 0 ? 'Đánh dấu "Giám hộ hợp pháp" cho bố / mẹ / người giám hộ ở thẻ Gia đình.' : undefined}
              />
            </div>
          )}
        </FormSection>

        <FormSection icon={<ShieldCheck className="w-3.5 h-3.5" />} title="Mục đích">
          {purposes.length === 0 ? (
            <p className={FIELD_HELP}>Chưa có mục đích xử lý dữ liệu nào đang hoạt động.</p>
          ) : (
            <fieldset>
              <legend className={FIELD_LABEL}>
                Mục đích {isWithdraw ? 'rút lại' : 'khách đồng ý'} <span className="text-rose-600">*</span>
              </legend>
              {isWithdraw && (
                <label className="flex items-start gap-2 py-1 cursor-pointer">
                  <input type="checkbox" className={CHECKBOX} checked={form.allPurposes} onChange={(e) => update({ allPurposes: e.target.checked })} />
                  <span className="text-[13px] font-medium text-rose-700 dark:text-rose-300">Tất cả mục đích (mọi kênh, mọi thương hiệu)</span>
                </label>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
                {purposes.map((p) => (
                  <label key={p.code} className={cn('flex items-start gap-2 py-1 min-w-0', isWithdraw && form.allPurposes ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer')}>
                    <input
                      type="checkbox"
                      className={CHECKBOX}
                      checked={(isWithdraw && form.allPurposes) || form.purposeCodes.includes(p.code)}
                      disabled={isWithdraw && form.allPurposes}
                      onChange={() => togglePurpose(p.code)}
                    />
                    <span className="min-w-0">
                      <span className="block text-[13px] text-slate-800 dark:text-slate-100">{p.name}</span>
                      {(p.description || p.requiresExplicitConsent || p.requiresBrand) && (
                        <span className="block text-[11px] text-slate-500">
                          {[p.description, p.requiresExplicitConsent && 'Cần đồng ý rõ ràng', p.requiresBrand && 'Theo thương hiệu'].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
              {shown.purposes && <p className={FIELD_ERROR}>{shown.purposes}</p>}
            </fieldset>
          )}
          {!(isWithdraw && form.allPurposes) && (
            <ChoiceButtons<ChannelChoice>
              label="Kênh"
              value={form.channel || ALL_CHANNELS}
              options={CHANNEL_OPTIONS}
              onChange={(v) => update({ channel: v === ALL_CHANNELS ? '' : v })}
            />
          )}
          {showBrand && (
            <Input
              label="Thương hiệu"
              required
              placeholder="Mã thương hiệu"
              value={form.brandCode}
              maxLength={50}
              onChange={(e) => update({ brandCode: e.target.value })}
              error={shown.brand}
              helperText={shown.brand ? undefined : 'Mục đích theo thương hiệu — mặc định là thương hiệu của lead.'}
            />
          )}
        </FormSection>

        <FormSection icon={<FileUp className="w-3.5 h-3.5" />} title="Bằng chứng">
          <ChoiceButtons<CrmConsentCaptureMethod>
            label="Cách ghi nhận"
            value={form.captureMethod}
            options={METHOD_OPTIONS}
            onChange={(v) => update({ captureMethod: v })}
          />
          {form.captureMethod === 'PaperForm' && (
            <div>
              <span className={FIELD_LABEL}>
                Ảnh / bản scan phiếu <span className="text-rose-600">*</span>
              </span>
              <input ref={fileRef} type="file" accept={EVIDENCE_ACCEPT} className="sr-only" id="consent-evidence-file" onChange={(e) => void onFile(e.target.files?.[0])} />
              {evidence ? (
                <div className="flex items-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs min-w-0">
                  <Paperclip className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                  <span className="truncate min-w-0" title={evidence.fileName}>
                    {evidence.fileName}
                  </span>
                  <span className="text-slate-500 shrink-0 tabular-nums">{formatBytes(evidence.fileSizeBytes)}</span>
                  <IconButton
                    size="xs"
                    icon={X}
                    label="Bỏ tệp"
                    className="ml-auto"
                    onClick={() => {
                      setEvidence(null);
                      update({ evidenceDocumentId: null });
                    }}
                  />
                </div>
              ) : (
                <Button variant="outline" icon={FileUp} loading={upload.isPending} onClick={() => fileRef.current?.click()}>
                  Chọn tệp
                </Button>
              )}
              {fileError || shown.evidence ? <p className={FIELD_ERROR}>{fileError ?? shown.evidence}</p> : <p className={FIELD_HELP}>PDF, JPG, PNG hoặc WEBP, tối đa 10 MB.</p>}
            </div>
          )}
          <Textarea
            label={form.captureMethod === 'VerbalCall' ? 'Ghi chú *' : 'Ghi chú (tuỳ chọn)'}
            rows={3}
            maxLength={1000}
            value={form.note}
            onChange={(e) => update({ note: e.target.value })}
            placeholder={form.captureMethod === 'VerbalCall' ? 'Tóm tắt lời khách xác nhận, ví dụ: "Mẹ đồng ý nhận tư vấn qua Zalo" — 10:15 gọi ra' : 'Bối cảnh ghi nhận'}
            error={shown.note}
          />
        </FormSection>
      </div>
    </SideDrawer>
  );
};

// ------------------------------------------------------------------ panel

/** "Đồng ý liên lạc" (FEAT-22) trên lead / cơ hội: ma trận mục đích × điểm liên lạc, lịch sử, ghi nhận đồng ý / rút lại. */
export const LeadConsentPanel: React.FC<Props> = ({ leadId, readOnlyReason, className }) => {
  const { data, isLoading, isError, error, refetch } = useLeadConsents(leadId);
  const [mode, setMode] = useState<ConsentFormMode | null>(null);
  const [showAll, setShowAll] = useState(false);
  const canManage = Boolean(data?.canManage) && !readOnlyReason;
  const summary = data ? getConsentSummaryMeta(data.consentSummary) : null;
  const events = data?.events ?? [];
  const visibleEvents = showAll ? events : events.slice(0, HISTORY_PREVIEW);

  let body: React.ReactNode;
  if (isLoading) body = <BlockSkeleton blocks={1} />;
  else if (isError && !data) body = <QueryErrorState compact error={error} onRetry={() => void refetch()} title="Không tải được trạng thái đồng ý" />;
  else if (data)
    body = (
      <div className="space-y-3">
        <ConsentMatrix data={data} />
        <section>
          <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1.5">
            <History className="w-3.5 h-3.5" /> Lịch sử ({events.length})
          </h4>
          {events.length === 0 ? (
            <p className="text-xs text-slate-500">Chưa có lần ghi nhận nào — mọi mục đích đang ở trạng thái Chưa rõ.</p>
          ) : (
            <>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleEvents.map((e) => (
                  <EventItem key={e.id} e={e} />
                ))}
              </ul>
              {events.length > HISTORY_PREVIEW && (
                <Button size="xs" variant="ghost" className="mt-1" onClick={() => setShowAll((s) => !s)}>
                  {showAll ? 'Thu gọn' : `Xem tất cả (${events.length})`}
                </Button>
              )}
            </>
          )}
        </section>
      </div>
    );

  return (
    <>
      <Card
        compact
        className={cn('min-w-0', className)}
        title={
          <span className="inline-flex items-center gap-1.5 flex-wrap">
            <ShieldCheck className="w-4 h-4" /> Đồng ý liên lạc
            {summary && <StatusBadge status={String(data?.consentSummary)} label={summary.label} tone={summary.tone} size="sm" />}
          </span>
        }
        description={readOnlyReason ?? undefined}
        actions={
          canManage ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <Button size="sm" variant="outline" icon={ShieldCheck} onClick={() => setMode('Grant')} aria-label="Ghi nhận đồng ý" title="Ghi nhận đồng ý">
                <span className="hidden sm:inline">Ghi nhận đồng ý</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                icon={ShieldOff}
                className="text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/40"
                onClick={() => setMode('Withdraw')}
                aria-label="Ghi nhận rút lại"
                title="Ghi nhận rút lại"
              >
                <span className="hidden sm:inline">Ghi nhận rút lại</span>
              </Button>
            </div>
          ) : undefined
        }
      >
        {body}
      </Card>
      {canManage && data && <ConsentDrawer leadId={leadId} mode={mode} consents={data} onClose={() => setMode(null)} onReload={() => refetch()} />}
    </>
  );
};
