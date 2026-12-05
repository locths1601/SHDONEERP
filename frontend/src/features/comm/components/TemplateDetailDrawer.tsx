import React, { useEffect, useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Check, Eye, FileText, History, Lock, Save, Send, X } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Textarea } from '@/components/common/Input';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { formatDateTimeVi } from '@/features/crm/crmHelpers';
import {
  buildTemplateRequest,
  checkTemplateContent,
  commErrorDetails,
  currentVersionLabel,
  draftMode,
  latestVersion,
  pendingVersion,
  templateToMetaForm,
  validateTemplateMeta,
  type TemplateMetaForm,
} from '../helpers';
import {
  toastCommError,
  useApproveTemplateVersion,
  useArchiveTemplate,
  useCommTemplate,
  useMergeFields,
  useRejectTemplateVersion,
  useSaveTemplateDraft,
  useSubmitTemplate,
  useUpdateTemplateMeta,
} from '../hooks';
import type { CommTemplateDetailDto, CommTemplateVersionDto } from '../types';
import { ExternalStatusBadge, TemplateStatusBadge, VersionStatusBadge } from './CommUi';
import { TemplateContentEditor, type ContentValue } from './TemplateContentEditor';
import { TemplateMetaFields } from './TemplateMetaFields';
import { TemplatePreviewPanel } from './TemplatePreviewPanel';

interface Props {
  templateId: string | null;
  onClose: () => void;
}

const errCode = (e: unknown) => (e as { code?: string } | null)?.code;
const contentOf = (v?: CommTemplateVersionDto | null): ContentValue => ({ subject: v?.subject ?? '', body: v?.body ?? '' });

const MODE_HINT: Record<string, string> = {
  edit: 'Đang sửa bản nháp mới nhất.',
  newVersion: 'Bản mới nhất đã duyệt (bất biến) — "Lưu nháp" sẽ tạo phiên bản mới.',
  locked: 'Phiên bản mới nhất đang chờ duyệt — chờ duyệt / từ chối rồi mới sửa tiếp.',
  archived: 'Mẫu đã lưu trữ — khôi phục để sửa.',
};

/** Một dòng lịch sử phiên bản: trạng thái, người soạn, người duyệt, lý do từ chối. */
const VersionRow: React.FC<{ v: CommTemplateVersionDto; isCurrent: boolean; selected: boolean; onView: () => void }> = ({ v, isCurrent, selected, onView }) => (
  <li className={cn('px-3 py-2 space-y-1 min-w-0', selected && 'bg-blue-50/70 dark:bg-sky-950/30')}>
    <div className="flex items-center gap-2 min-w-0 flex-wrap">
      <span className="font-mono text-[13px] font-semibold tabular-nums">v{v.versionNo}</span>
      <VersionStatusBadge status={v.status} />
      {isCurrent && <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Đang dùng</span>}
      <ExternalStatusBadge status={v.externalStatus} />
      {v.externalTemplateId && <span className="text-[11px] font-mono text-slate-500 truncate">ZNS #{v.externalTemplateId}</span>}
      <button
        type="button"
        onClick={onView}
        aria-pressed={selected}
        className="ml-auto inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs text-blue-700 dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-sky-950/40 shrink-0"
      >
        <Eye className="w-3.5 h-3.5" /> {selected ? 'Đang xem' : 'Xem'}
      </button>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300 min-w-0">
      <div className="flex items-center gap-1 min-w-0">
        <span className="text-slate-500 shrink-0">Soạn:</span>
        {v.authorUserId || v.authorName ? <EmployeeNameTag name={v.authorName || 'Người dùng'} userId={v.authorUserId} /> : <span>—</span>}
        <span className="text-slate-400 tabular-nums shrink-0 hidden md:inline">· {formatDateTimeVi(v.updatedAtUtc ?? v.createdAtUtc)}</span>
      </div>
      {(v.approvedByUserId || v.approvedByName) && (
        <div className="flex items-center gap-1 min-w-0">
          <span className="text-slate-500 shrink-0">{v.status === 'Rejected' ? 'Từ chối:' : 'Duyệt:'}</span>
          <EmployeeNameTag name={v.approvedByName || 'Người dùng'} userId={v.approvedByUserId} />
          {v.approvedAtUtc && <span className="text-slate-400 tabular-nums shrink-0 hidden md:inline">· {formatDateTimeVi(v.approvedAtUtc)}</span>}
        </div>
      )}
      {v.submittedAtUtc && (
        <div className="text-slate-500 tabular-nums">Gửi duyệt: {formatDateTimeVi(v.submittedAtUtc)}</div>
      )}
    </div>
    {v.rejectReason && (
      <p className="rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 px-2 py-1 text-xs text-rose-800 dark:text-rose-200 break-words">
        Lý do từ chối: {v.rejectReason}
      </p>
    )}
  </li>
);

/** SCR-CRM-14 — chi tiết mẫu tin: thông tin, soạn nội dung + trường trộn + xem trước, gửi duyệt / duyệt / từ chối, lịch sử phiên bản. */
export const TemplateDetailDrawer: React.FC<Props> = ({ templateId, onClose }) => {
  const isOpen = Boolean(templateId);
  const q = useCommTemplate(templateId);
  const t: CommTemplateDetailDto | null = q.data ?? null;
  const fieldsQ = useMergeFields(isOpen);
  const me = useAuthStore((s) => s.user?.id ?? null);

  const updateMeta = useUpdateTemplateMeta();
  const saveDraft = useSaveTemplateDraft();
  const submit = useSubmitTemplate();
  const approve = useApproveTemplateVersion();
  const reject = useRejectTemplateVersion();
  const archive = useArchiveTemplate();

  const [meta, setMeta] = useState<TemplateMetaForm | null>(null);
  const [metaBase, setMetaBase] = useState('');
  const [metaTouched, setMetaTouched] = useState(false);
  const [metaError, setMetaError] = useState<unknown>(null);
  const [content, setContent] = useState<ContentValue>({ subject: '', body: '' });
  const [contentBase, setContentBase] = useState('');
  const [contentTouched, setContentTouched] = useState(false);
  const [contentError, setContentError] = useState<unknown>(null);
  const [viewVersionId, setViewVersionId] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [reloading, setReloading] = useState(false);

  const latest = latestVersion(t);
  const pending = pendingVersion(t);
  const mode = t ? draftMode(t) : 'locked';

  // Nạp lại form khi mở mẫu khác / khi rowVersion hoặc phiên bản mới nhất thay đổi (sau lưu / duyệt).
  useEffect(() => {
    if (!t) return;
    const m = templateToMetaForm(t);
    setMeta(m);
    setMetaBase(JSON.stringify(m));
    setMetaTouched(false);
    setMetaError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t?.id, t?.rowVersion]);

  useEffect(() => {
    if (!t) return;
    const c = contentOf(latest);
    setContent(c);
    setContentBase(JSON.stringify(c));
    setContentTouched(false);
    setContentError(null);
    setViewVersionId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t?.id, latest?.id, latest?.status, latest?.updatedAtUtc]);

  useEffect(() => {
    if (!isOpen) {
      setMeta(null);
      setRejectOpen(false);
      setConfirmArchive(false);
    }
  }, [isOpen]);

  const fields = fieldsQ.data ?? [];
  const allowed = fieldsQ.data ? fields.map((f) => f.key) : null;
  const samples = useMemo(() => Object.fromEntries(fields.map((f) => [f.key, f.sample])), [fields]);

  const canEdit = Boolean(t?.canEdit);
  const viewing = viewVersionId ? t?.versions.find((v) => v.id === viewVersionId) ?? null : null;
  const contentEditable = canEdit && !viewing && (mode === 'edit' || mode === 'newVersion');
  const shownContent = viewing ? contentOf(viewing) : content;

  const metaDirty = canEdit && meta != null && JSON.stringify(meta) !== metaBase;
  const contentDirty = contentEditable && JSON.stringify(content) !== contentBase;
  const metaErrors = meta ? validateTemplateMeta(meta) : {};
  const check = t ? checkTemplateContent(t.channel, meta?.messageClass ?? t.messageClass, content.subject, content.body, allowed, samples) : { errors: [], warnings: [] };
  const lockMessageClass = Boolean(t?.versions.some((v) => v.status === 'Approved' || v.status === 'PendingApproval' || v.status === 'Superseded'));

  const selfApprovalBlocked = Boolean(pending && t?.messageClass === 'Marketing' && me && pending.authorUserId === me);
  const busy = updateMeta.isPending || saveDraft.isPending || submit.isPending || approve.isPending || reject.isPending || archive.isPending;

  const reloadLatest = async () => {
    setReloading(true);
    try {
      await q.refetch();
    } finally {
      setReloading(false);
    }
  };

  const saveMeta = async () => {
    if (!t || !meta) return;
    setMetaTouched(true);
    if (Object.keys(metaErrors).length) return;
    setMetaError(null);
    try {
      await updateMeta.mutateAsync({ id: t.id, payload: buildTemplateRequest(meta, { rowVersion: t.rowVersion ?? null }) });
    } catch (e) {
      const code = errCode(e);
      if (code === 'CONCURRENCY_CONFLICT' || code === 'VALIDATION_ERROR' || code === 'FORBIDDEN') setMetaError(e);
      else toastCommError(e, 'Không lưu được thông tin mẫu.');
    }
  };

  /** Lưu nội dung; trả true nếu lưu thành công (hoặc không có gì để lưu). */
  const saveContent = async (): Promise<boolean> => {
    if (!t) return false;
    setContentTouched(true);
    if (check.errors.length) return false;
    setContentError(null);
    try {
      await saveDraft.mutateAsync({ id: t.id, payload: { subject: t.channel === 'Email' ? content.subject : null, body: content.body, parametersJson: latest?.parametersJson ?? null } });
      return true;
    } catch (e) {
      const code = errCode(e);
      if (code === 'VALIDATION_ERROR' || code === 'FORBIDDEN' || code === 'CONCURRENCY_CONFLICT') setContentError(e);
      else toastCommError(e, 'Không lưu được nháp.');
      return false;
    }
  };

  const doSubmit = async () => {
    if (!t) return;
    setContentTouched(true);
    if (check.errors.length) return;
    let versionNo = latest?.versionNo ?? 1;
    if (contentDirty) {
      const wasNew = mode === 'newVersion';
      if (!(await saveContent())) return;
      if (wasNew) versionNo += 1;
    }
    setContentError(null);
    try {
      await submit.mutateAsync({ id: t.id, versionNo });
    } catch (e) {
      if (errCode(e) === 'VALIDATION_ERROR') setContentError(e);
      else toastCommError(e, 'Không gửi duyệt được.');
    }
  };

  const doApprove = async () => {
    if (!t || !pending) return;
    try {
      await approve.mutateAsync({ id: t.id, versionId: pending.id, versionNo: pending.versionNo });
    } catch (e) {
      toastCommError(e, 'Không duyệt được phiên bản.');
    }
  };

  const doReject = async () => {
    if (!t || !pending || !rejectReason.trim()) return;
    try {
      await reject.mutateAsync({ id: t.id, versionId: pending.id, versionNo: pending.versionNo, reason: rejectReason.trim() });
      setRejectOpen(false);
      setRejectReason('');
    } catch (e) {
      toastCommError(e, 'Không từ chối được phiên bản.');
    }
  };

  const doArchive = async (archived: boolean) => {
    if (!t) return;
    try {
      await archive.mutateAsync({ id: t.id, archived });
      setConfirmArchive(false);
    } catch {
      /* toast ở hook */
    }
  };

  const canSubmit = canEdit && !viewing && (mode === 'edit' || (mode === 'newVersion' && contentDirty));

  let body: React.ReactNode;
  if (q.isLoading) body = <BlockSkeleton blocks={4} />;
  else if (q.isError || !t || !meta) body = <QueryErrorState error={q.error} onRetry={() => void q.refetch()} title="Không tải được mẫu tin" />;
  else
    body = (
      <div className="space-y-3">
        {t.status === 'Archived' && (
          <p className="flex items-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
            <Archive className="w-3.5 h-3.5 shrink-0" /> Mẫu đã lưu trữ — không dùng để gửi. {canEdit ? 'Khôi phục để sửa tiếp.' : ''}
          </p>
        )}
        {pending && (
          <div className="flex items-center gap-2 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 px-3 py-2 min-w-0">
            <span className="text-xs text-amber-900 dark:text-amber-200 min-w-0 flex-1">
              <b>v{pending.versionNo}</b> đang chờ duyệt{pending.authorName ? ` (soạn: ${pending.authorName})` : ''}.
              {selfApprovalBlocked && ' Bạn là người soạn mẫu Marketing này — cần người khác duyệt (BR-CRM-039).'}
              {!t.canApprove && ' Cần quyền comm.template.approve để duyệt.'}
            </span>
            {t.canApprove && (
              <span className="flex items-center gap-1.5 shrink-0">
                <Button size="sm" variant="outline" icon={X} onClick={() => setRejectOpen(true)} disabled={busy} title="Từ chối phiên bản" aria-label="Từ chối phiên bản">
                  <span className="hidden sm:inline">Từ chối</span>
                </Button>
                <Button
                  size="sm"
                  icon={Check}
                  onClick={() => void doApprove()}
                  loading={approve.isPending}
                  disabled={busy || selfApprovalBlocked}
                  title={selfApprovalBlocked ? 'Mẫu Marketing không được tự duyệt (BR-CRM-039)' : 'Duyệt phiên bản'}
                  aria-label="Duyệt phiên bản"
                >
                  <span className="hidden sm:inline">Duyệt</span>
                </Button>
              </span>
            )}
          </div>
        )}

        <section className={FORM_SECTION} aria-label="Thông tin mẫu">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">Thông tin mẫu</h3>
            {canEdit && metaDirty && (
              <Button size="sm" className="ml-auto" icon={Save} loading={updateMeta.isPending} disabled={busy && !updateMeta.isPending} onClick={() => void saveMeta()}>
                Lưu thông tin
              </Button>
            )}
          </div>
          <MutationErrorBanner error={metaError} isReloading={reloading} onReloadLatest={errCode(metaError) === 'CONCURRENCY_CONFLICT' ? () => void reloadLatest() : undefined} />
          <TemplateMetaFields
            value={meta}
            onChange={(p) => setMeta((m) => (m ? { ...m, ...p } : m))}
            errors={metaErrors}
            showErrors={metaTouched}
            isNew={false}
            readOnly={!canEdit || t.status === 'Archived'}
            lockMessageClass={lockMessageClass}
            selfId={t.id}
          />
        </section>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">
          <section className={FORM_SECTION} aria-label="Nội dung">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 shrink-0">Nội dung</h3>
              {viewing ? (
                <>
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 min-w-0 truncate">
                    <Lock className="w-3 h-3 shrink-0" /> Đang xem v{viewing.versionNo} (chỉ đọc)
                  </span>
                  <button type="button" onClick={() => setViewVersionId(null)} className="ml-auto text-xs text-blue-700 dark:text-sky-300 hover:underline shrink-0">
                    Về bản mới nhất
                  </button>
                </>
              ) : (
                <>
                  {latest && <span className="font-mono text-[11px] text-slate-500 shrink-0">v{latest.versionNo}</span>}
                  {latest && <VersionStatusBadge status={latest.status} />}
                  <span className="text-[11px] text-slate-500 min-w-0 truncate" title={MODE_HINT[mode]}>
                    {canEdit ? MODE_HINT[mode] : 'Chỉ xem.'}
                  </span>
                </>
              )}
            </div>
            <MutationErrorBanner
              error={contentError && commErrorDetails(contentError).length === 0 ? contentError : null}
              isReloading={reloading}
              onReloadLatest={errCode(contentError) === 'CONCURRENCY_CONFLICT' ? () => void reloadLatest() : undefined}
            />
            <TemplateContentEditor
              channel={t.channel}
              value={shownContent}
              onChange={setContent}
              mergeFields={fields}
              mergeFieldsLoading={fieldsQ.isLoading}
              readOnly={!contentEditable}
              errors={[...(contentEditable && (contentTouched || contentDirty) ? check.errors : []), ...commErrorDetails(contentError)]}
            />
            {contentEditable && check.warnings.length > 0 && (
              <ul className="space-y-0.5">
                {check.warnings.map((w) => (
                  <li key={w} className="text-xs text-amber-700 dark:text-amber-300">
                    {w}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <TemplatePreviewPanel
            templateId={t.id}
            channel={t.channel}
            messageClass={meta.messageClass}
            brandCode={meta.brandCode}
            subject={shownContent.subject}
            body={shownContent.body}
          />
        </div>

        <section className={FORM_SECTION} aria-label="Lịch sử phiên bản">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500" />
            <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">Lịch sử phiên bản</h3>
            <span className="text-[11px] text-slate-500 tabular-nums">{t.versions.length}</span>
            <span className="ml-auto text-[11px] text-slate-500 hidden sm:inline">Bản đã duyệt không sửa được — sửa sẽ tạo phiên bản mới.</span>
          </div>
          {t.versions.length === 0 ? (
            <p className="text-xs text-slate-500">Chưa có phiên bản.</p>
          ) : (
            <ol className="divide-y divide-slate-100 dark:divide-slate-800 rounded-md border border-slate-200 dark:border-slate-800">
              {t.versions.map((v) => (
                <VersionRow
                  key={v.id}
                  v={v}
                  isCurrent={v.id === t.currentVersionId}
                  selected={viewing?.id === v.id}
                  onView={() => setViewVersionId(v.id === latest?.id && !viewing ? null : viewing?.id === v.id ? null : v.id)}
                />
              ))}
            </ol>
          )}
        </section>
      </div>
    );

  const dirty = metaDirty || contentDirty;

  return (
    <>
      <SideDrawer
        isOpen={isOpen}
        onClose={onClose}
        isDirty={dirty && !busy}
        icon={<FileText className="w-5 h-5" />}
        title={t ? `${t.code} · ${t.name}` : 'Mẫu tin'}
        subtitle={t ? `${currentVersionLabel(t.currentVersionNo)} · mới nhất v${t.latestVersionNo}` : undefined}
        headerActions={t ? <TemplateStatusBadge status={t.status} /> : undefined}
        footer={
          t ? (
            <div className="flex items-center gap-2 w-full min-w-0">
              {canEdit &&
                (t.status === 'Archived' ? (
                  <Button variant="outline" icon={ArchiveRestore} onClick={() => void doArchive(false)} loading={archive.isPending} disabled={busy} title="Khôi phục mẫu" aria-label="Khôi phục mẫu">
                    <span className="hidden sm:inline">Khôi phục</span>
                  </Button>
                ) : (
                  <Button variant="ghost" icon={Archive} onClick={() => setConfirmArchive(true)} disabled={busy} title="Lưu trữ mẫu" aria-label="Lưu trữ mẫu">
                    <span className="hidden sm:inline">Lưu trữ</span>
                  </Button>
                ))}
              {dirty && <span className="hidden md:inline text-[11px] text-amber-700 dark:text-amber-300 truncate">Có thay đổi chưa lưu</span>}
              <div className="flex items-center gap-2 ml-auto shrink-0">
                <Button variant="ghost" onClick={onClose} disabled={busy} className="hidden sm:inline-flex">
                  Đóng
                </Button>
                {canEdit && contentEditable && (
                  <Button variant="outline" icon={Save} loading={saveDraft.isPending && !submit.isPending} disabled={busy || !contentDirty} onClick={() => void saveContent()} title="Lưu nháp" aria-label="Lưu nháp">
                    <span className="hidden sm:inline">Lưu nháp</span>
                  </Button>
                )}
                {canEdit && (
                  <Button
                    icon={Send}
                    loading={submit.isPending}
                    disabled={busy || !canSubmit}
                    onClick={() => void doSubmit()}
                    title={
                      mode === 'locked'
                        ? 'Đang chờ duyệt'
                        : mode === 'newVersion' && !contentDirty
                          ? 'Sửa nội dung để tạo phiên bản mới rồi gửi duyệt'
                          : t.messageClass === 'Marketing'
                            ? 'Gửi duyệt (Marketing cần người khác duyệt)'
                            : 'Gửi duyệt (người có quyền duyệt sẽ tự duyệt mẫu Giao dịch / Chăm sóc KH)'
                    }
                  >
                    Gửi duyệt
                  </Button>
                )}
              </div>
            </div>
          ) : undefined
        }
      >
        {body}
        {/* Hộp lý do từ chối nằm TRONG Sheet (Radix khoá focus / pointer ngoài Sheet). */}
        <Modal
          isOpen={rejectOpen}
          onClose={() => setRejectOpen(false)}
          title={pending ? `Từ chối v${pending.versionNo}` : 'Từ chối phiên bản'}
          size="md"
          isDirty={rejectReason.trim().length > 0 && !reject.isPending}
          footer={
            <div className="flex items-center justify-end gap-2 w-full">
              <Button variant="ghost" onClick={() => setRejectOpen(false)} disabled={reject.isPending}>
                Hủy
              </Button>
              <Button variant="danger" icon={X} loading={reject.isPending} disabled={!rejectReason.trim()} onClick={() => void doReject()}>
                Từ chối
              </Button>
            </div>
          }
        >
          <Textarea
            label="Lý do từ chối"
            required
            rows={4}
            maxLength={1000}
            showCharCount
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Vd. Thiếu thông tin chi nhánh, sai giọng văn thương hiệu…"
            helperText="Người soạn sẽ thấy lý do trong lịch sử phiên bản và sửa thành bản nháp mới."
          />
        </Modal>
      </SideDrawer>


      <ConfirmDialog
        isOpen={confirmArchive}
        onClose={() => setConfirmArchive(false)}
        title="Lưu trữ mẫu tin?"
        message={t ? `Mẫu ${t.code} sẽ không dùng để gửi tin nữa. Có thể khôi phục lại sau.` : ''}
        confirmLabel="Lưu trữ"
        variant="warning"
        isLoading={archive.isPending}
        onConfirm={() => void doArchive(true)}
      />
    </>
  );
};

