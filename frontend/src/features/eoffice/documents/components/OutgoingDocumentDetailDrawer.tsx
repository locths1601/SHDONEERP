import { useState } from 'react';
import { Check, Lock, Paperclip, Pencil, Send, Stamp, Undo2, X } from 'lucide-react';
import { Button, DatePicker, Modal, SideDrawer, StatusBadge, Textarea } from '@/components/common';
import { MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_ERROR, FIELD_LABEL, FORM_SECTION } from '@/lib/controlSize';
import { formatUtcDate } from '@/lib/utils';
import { todayIso } from '@/lib/hrmFormat';
import { AttachmentGallery, AttachmentUploader, useAttachmentUpload } from '../../files';
import { OUTGOING_KEYS, useOutgoingAction, useOutgoingDocument } from '../hooks/useOutgoingDocuments';
import { OUTGOING_BASE, OUTGOING_SIGNED_BASE, outgoingDocumentService } from '../outgoingDocumentService';
import {
  APPROVER_STATUS_LABEL,
  APPROVER_STATUS_TONE,
  BOOK_KIND_LABEL,
  CONFIDENTIALITY_LABEL,
  formatDay,
  isConfidential,
  isUrgent,
  OUTGOING_STATUS_LABEL,
  OUTGOING_STATUS_TONE,
  URGENCY_LABEL,
} from '../documentUi';
import { PersonPicker, type PickedPerson } from './PersonPicker';
import type { OutgoingApprover, OutgoingDocument } from '../types';

const MAX_APPROVERS = 10;
const COMMENT_MAX = 1000;

const LOG_LABEL: Record<string, string> = {
  Created: 'Tạo dự thảo',
  Updated: 'Sửa dự thảo',
  Submitted: 'Gửi duyệt',
  Approved: 'Duyệt',
  Returned: 'Trả lại',
  Recalled: 'Thu hồi',
  Numbered: 'Cấp số',
  Issued: 'Phát hành',
  ClerkReturned: 'Văn thư trả lại',
};

const MAX_SIGNED_FILES = 10;

interface Props {
  documentId: string | null;
  onClose: () => void;
  onEdit: (doc: OutgoingDocument) => void;
}

type Dialog = 'submit' | 'approve' | 'return' | 'recall' | 'issue' | 'clerkReturn' | null;

/** Chi tiết văn bản đi / nội bộ (EO-05): thông tin, chuỗi duyệt theo vòng, tệp, lịch sử; thao tác theo vai trò. */
export function OutgoingDocumentDetailDrawer({ documentId, onClose, onEdit }: Props) {
  const detail = useOutgoingDocument(documentId);
  const doc = detail.data;
  const [dialog, setDialog] = useState<Dialog>(null);
  const canIssue = !!doc && doc.isClerk && doc.status === 'AwaitingIssue';
  const canPublish = !!doc && doc.isClerk && doc.status === 'Numbered';
  const hasActions = !!doc && (doc.canEdit || doc.canRecall || doc.canApprove || canIssue || canPublish);

  return (
    <SideDrawer
      isOpen={!!documentId}
      onClose={onClose}
      title={doc ? (doc.symbol ? `Văn bản ${doc.symbol}` : `Dự thảo: ${BOOK_KIND_LABEL[doc.bookKind].toLowerCase()}`) : 'Văn bản đi'}
      footer={
        doc && hasActions ? (
          <div className="flex w-full min-w-0 items-center justify-end gap-2 overflow-x-auto">
            <Button variant="outline" className="mr-auto" onClick={onClose}>Đóng</Button>
            {doc.canRecall && (
              <Button variant="outline" onClick={() => setDialog('recall')} title="Thu hồi dự thảo để sửa" aria-label="Thu hồi">
                <Undo2 className="h-3.5 w-3.5" />
                <span className="ml-1 hidden sm:inline">Thu hồi</span>
              </Button>
            )}
            {doc.canEdit && (
              <>
                <Button variant="outline" onClick={() => onEdit(doc)} title="Sửa dự thảo" aria-label="Sửa dự thảo">
                  <Pencil className="h-3.5 w-3.5" />
                  <span className="ml-1 hidden sm:inline">Sửa</span>
                </Button>
                <Button onClick={() => setDialog('submit')}>
                  <Send className="mr-1 h-3.5 w-3.5" />
                  Gửi duyệt
                </Button>
              </>
            )}
            {canIssue && (
              <>
                <Button variant="outline" onClick={() => setDialog('clerkReturn')} title="Trả lại người soạn" aria-label="Trả lại người soạn">
                  <X className="h-3.5 w-3.5" />
                  <span className="ml-1 hidden sm:inline">Trả lại</span>
                </Button>
                <Button onClick={() => setDialog('issue')}>
                  <Stamp className="mr-1 h-3.5 w-3.5" />
                  Cấp số
                </Button>
              </>
            )}
            {canPublish && (
              <Button onClick={() => setDialog('issue')}>
                <Stamp className="mr-1 h-3.5 w-3.5" />
                Phát hành
              </Button>
            )}
            {doc.canApprove && (
              <>
                <Button variant="outline" onClick={() => setDialog('return')}>
                  <X className="mr-1 h-3.5 w-3.5" />
                  Trả lại
                </Button>
                <Button onClick={() => setDialog('approve')}>
                  <Check className="mr-1 h-3.5 w-3.5" />
                  Duyệt
                </Button>
              </>
            )}
          </div>
        ) : undefined
      }
    >
      {detail.isLoading && <p className="text-sm text-muted-foreground">Đang tải…</p>}
      {detail.isError && <QueryErrorState error={detail.error} onRetry={() => void detail.refetch()} title="Không mở được văn bản" />}
      {doc && <DetailBody doc={doc} />}
      {doc && dialog === 'submit' && <SubmitDialog doc={doc} onClose={() => setDialog(null)} />}
      {doc && dialog === 'issue' && <IssueDialog doc={doc} onClose={() => setDialog(null)} />}
      {doc && (dialog === 'approve' || dialog === 'return' || dialog === 'recall' || dialog === 'clerkReturn') && (
        <DecisionDialog doc={doc} mode={dialog} onClose={() => setDialog(null)} />
      )}
    </SideDrawer>
  );
}

function DetailBody({ doc }: { doc: OutgoingDocument }) {
  const named = doc.recipients.filter((r) => !r.sourceOrgUnitId);
  const rounds = [...new Set(doc.approvers.map((a) => a.round))].sort((a, b) => b - a);
  return (
    <div className="space-y-3">
      <section className={FORM_SECTION}>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={doc.status} label={OUTGOING_STATUS_LABEL[doc.status]} tone={OUTGOING_STATUS_TONE[doc.status]} />
          {isUrgent(doc.urgency) && <StatusBadge status={doc.urgency} label={URGENCY_LABEL[doc.urgency]} tone="danger" />}
          {isConfidential(doc.confidentiality) && (
            <StatusBadge status={doc.confidentiality} label={CONFIDENTIALITY_LABEL[doc.confidentiality]} tone="purple" />
          )}
        </div>
        <p className="text-[15px] font-semibold leading-snug text-slate-900 dark:text-slate-100">{doc.summary}</p>
        <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px]">
          {doc.symbol && (
            <>
              <dt className="text-muted-foreground">Số ký hiệu</dt>
              <dd className="min-w-0 font-semibold tabular-nums">{doc.symbol}</dd>
              <dt className="text-muted-foreground">Ngày ban hành</dt>
              <dd className="min-w-0 tabular-nums">{formatDay(doc.issuedDate)}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Loại văn bản</dt>
          <dd className="min-w-0">{doc.documentTypeName}</dd>
          <dt className="text-muted-foreground">Sổ</dt>
          <dd className="min-w-0">{doc.bookName} · {doc.legalEntityName}</dd>
          <dt className="text-muted-foreground">Người ký</dt>
          <dd className="min-w-0"><EmployeeNameTag userId={doc.signerUserId} name={doc.signerName ?? '—'} /></dd>
          <dt className="text-muted-foreground">Người soạn</dt>
          <dd className="min-w-0"><EmployeeNameTag userId={doc.createdByUserId} name={doc.createdByName ?? '—'} /></dd>
          {doc.externalRecipients && (
            <>
              <dt className="text-muted-foreground">Nơi nhận ngoài</dt>
              <dd className="min-w-0 whitespace-pre-line">{doc.externalRecipients}</dd>
            </>
          )}
          {named.length > 0 && (
            <>
              <dt className="text-muted-foreground">Người nhận</dt>
              <dd className="min-w-0">
                <ul className="flex flex-wrap gap-x-3 gap-y-1">
                  {named.map((r) => <li key={r.userId}><EmployeeNameTag userId={r.userId} name={r.fullName ?? '—'} /></li>)}
                </ul>
              </dd>
            </>
          )}
          {doc.recipientUnits.length > 0 && (
            <>
              <dt className="text-muted-foreground">Phòng ban nhận</dt>
              <dd className="min-w-0">
                <ul className="flex flex-wrap gap-x-3 gap-y-1">
                  {doc.recipientUnits.map((u) => (
                    <li key={u.orgUnitId} title={doc.status === 'Issued' ? 'Số người nhận tại ngày phát hành, gồm cả phòng con' : 'Mọi người trong phòng ban (gồm phòng con) sẽ nhận khi phát hành'}>
                      {u.name ?? 'Phòng ban không còn hoạt động'}
                      {doc.status === 'Issued' && <span className="text-muted-foreground"> · {u.memberCount} người</span>}
                    </li>
                  ))}
                </ul>
              </dd>
            </>
          )}
        </dl>
      </section>

      {rounds.length > 0 && (
        <section className={FORM_SECTION} aria-label="Duyệt">
          <span className={FIELD_LABEL}>Duyệt</span>
          {rounds.map((r) => (
            <div key={r} className="space-y-1">
              {rounds.length > 1 && <p className="text-xs font-medium text-muted-foreground">Lần gửi {r}</p>}
              <ol className="space-y-1.5">
                {doc.approvers.filter((a) => a.round === r).sort((a, b) => a.stepOrder - b.stepOrder).map((a) => <ApproverItem key={a.id} approver={a} />)}
              </ol>
            </div>
          ))}
        </section>
      )}
      {doc.noApproverConfirmed && doc.approvers.every((a) => a.round !== doc.round) && (
        <p className="text-[13px] text-muted-foreground">Lần gửi này không qua duyệt — người soạn đã xác nhận chuyển thẳng văn thư.</p>
      )}

      {doc.status === 'Issued' && doc.canViewContent && (
        <section className={FORM_SECTION} aria-label="Bản đã ký">
          <span className={FIELD_LABEL}>Bản đã ký</span>
          {doc.signedAttachments.length > 0 ? (
            <AttachmentGallery basePath={OUTGOING_SIGNED_BASE} attachments={doc.signedAttachments} />
          ) : (
            <p className="text-[13px] text-muted-foreground">Chưa có tệp.</p>
          )}
        </section>
      )}

      <section className={FORM_SECTION} aria-label="Nội dung">
        <span className={FIELD_LABEL}>Nội dung</span>
        {doc.canViewContent ? (
          <>
            {doc.content ? <p className="whitespace-pre-line text-[13px]">{doc.content}</p> : null}
            {doc.attachments.length > 0 ? (
              <AttachmentGallery basePath={OUTGOING_BASE} attachments={doc.attachments} />
            ) : !doc.content ? (
              <p className="text-[13px] text-muted-foreground">Chưa có nội dung hoặc tệp.</p>
            ) : null}
          </>
        ) : (
          <p className="flex items-center gap-1.5 text-[13px] text-slate-600 dark:text-slate-300">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
            Văn bản {CONFIDENTIALITY_LABEL[doc.confidentiality].toLowerCase()}: bạn không có quyền xem nội dung.
          </p>
        )}
      </section>

      <section className={FORM_SECTION} aria-label="Lịch sử">
        <span className={FIELD_LABEL}>Lịch sử</span>
        <ol className="space-y-2">
          {doc.logs.map((l) => (
            <li key={l.id} className="text-[13px]">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium">{LOG_LABEL[l.action] ?? l.action}</span>
                <span className="text-muted-foreground">{l.actorName ?? '—'}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{formatUtcDate(l.createdAtUtc)}</span>
              </div>
              {l.note && <p className="whitespace-pre-line text-slate-700 dark:text-slate-300">{l.note}</p>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function ApproverItem({ approver: a }: { approver: OutgoingApprover }) {
  return (
    <li className="text-[13px]">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="w-4 shrink-0 text-xs tabular-nums text-muted-foreground">{a.stepOrder}.</span>
        <EmployeeNameTag userId={a.userId} name={a.fullName ?? '—'} />
        <StatusBadge status={a.status} label={APPROVER_STATUS_LABEL[a.status]} tone={APPROVER_STATUS_TONE[a.status]} size="sm" />
        {a.actedAtUtc && <span className="text-xs tabular-nums text-muted-foreground">{formatUtcDate(a.actedAtUtc)}</span>}
      </div>
      {a.comment && <p className="ml-6 whitespace-pre-line text-slate-700 dark:text-slate-300">{a.comment}</p>}
    </li>
  );
}

/** Gửi duyệt: chọn người duyệt theo thứ tự (gợi ý lại danh sách lần trước). Không chọn ai thì phải xác nhận chuyển thẳng văn thư. */
function SubmitDialog({ doc, onClose }: { doc: OutgoingDocument; onClose: () => void }) {
  const run = useOutgoingAction(doc.id);
  const lastRound = Math.max(0, ...doc.approvers.map((a) => a.round));
  const [approvers, setApprovers] = useState<PickedPerson[]>(() =>
    doc.approvers
      .filter((a) => a.round === lastRound)
      .sort((a, b) => a.stepOrder - b.stepOrder)
      .map((a) => ({ userId: a.userId, fullName: a.fullName ?? '—', employeeCode: a.employeeCode })),
  );
  const [confirmNone, setConfirmNone] = useState(false);
  const [tried, setTried] = useState(false);
  const noneUnconfirmed = approvers.length === 0 && !confirmNone;

  const submit = async () => {
    setTried(true);
    if (noneUnconfirmed) return;
    try {
      await run.mutateAsync({
        kind: 'submit',
        payload: { approverUserIds: approvers.map((a) => a.userId), confirmNoApprover: approvers.length === 0, rowVersionBase64: doc.rowVersionBase64 },
      });
      onClose();
    } catch {
      // MutationErrorBanner hiện lỗi.
    }
  };

  return (
    <Modal isOpen onClose={onClose} size="lg" title="Gửi duyệt"
      description="Người duyệt lần lượt theo thứ tự; người sau chỉ thấy dự thảo khi tới lượt. Duyệt xong, văn thư cấp số và phát hành."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={run.isPending}>Hủy</Button>
          <Button onClick={() => void submit()} isLoading={run.isPending}>
            {approvers.length === 0 ? 'Chuyển văn thư' : 'Gửi duyệt'}
          </Button>
        </div>
      }>
      <div className="space-y-3">
        <MutationErrorBanner error={run.error} onReloadLatest={() => { run.reset(); onClose(); }} />
        <PersonPicker
          queryKey={OUTGOING_KEYS.people(doc.legalEntityId, 'Approver')}
          fetcher={(search) => outgoingDocumentService.searchPeople(doc.legalEntityId, 'Approver', search)}
          label="Người duyệt"
          orderable
          max={MAX_APPROVERS}
          exclude={[doc.createdByUserId]}
          value={approvers}
          onChange={(p) => { setApprovers(p); setConfirmNone(false); }}
        />
        {approvers.length === 0 && (
          <div role="alert" className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-[13px] dark:border-amber-800 dark:bg-amber-950/40">
            <p className="font-medium text-amber-800 dark:text-amber-300">Chưa chọn người duyệt: văn bản sẽ chuyển thẳng văn thư cấp số, không qua ai duyệt.</p>
            <label className="flex cursor-pointer items-center gap-2 text-slate-800 dark:text-slate-200">
              <input type="checkbox" className="h-3.5 w-3.5 rounded border-slate-300" checked={confirmNone} onChange={(e) => setConfirmNone(e.target.checked)} />
              Tôi xác nhận văn bản này không cần duyệt
            </label>
            {tried && noneUnconfirmed && <p className={FIELD_ERROR}>Chọn người duyệt hoặc tích xác nhận.</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}

const DECISION_COPY = {
  approve: { title: 'Duyệt dự thảo', button: 'Duyệt', label: 'Ý kiến', required: false },
  return: { title: 'Trả lại dự thảo', button: 'Trả lại', label: 'Lý do trả lại', required: true },
  recall: { title: 'Thu hồi dự thảo', button: 'Thu hồi', label: 'Ghi chú', required: false },
  clerkReturn: { title: 'Trả lại người soạn', button: 'Trả lại', label: 'Lý do trả lại', required: true },
} as const;

function DecisionDialog({ doc, mode, onClose }: { doc: OutgoingDocument; mode: 'approve' | 'return' | 'recall' | 'clerkReturn'; onClose: () => void }) {
  const run = useOutgoingAction(doc.id);
  const copy = DECISION_COPY[mode];
  const [comment, setComment] = useState('');
  const [tried, setTried] = useState(false);
  const missing = copy.required && !comment.trim();
  const pendingAfter = doc.approvers.filter((a) => a.round === doc.round && a.status === 'Waiting').length;

  const submit = async () => {
    setTried(true);
    if (missing) return;
    const payload = { comment: comment.trim() || null, rowVersionBase64: doc.rowVersionBase64 };
    try {
      if (mode === 'return') await run.mutateAsync({ kind: 'return', payload: { ...payload, comment: comment.trim() } });
      else if (mode === 'clerkReturn') await run.mutateAsync({ kind: 'clerkReturn', payload: { reason: comment.trim(), rowVersionBase64: doc.rowVersionBase64 } });
      else await run.mutateAsync({ kind: mode, payload });
      onClose();
    } catch {
      // MutationErrorBanner hiện lỗi.
    }
  };

  const description =
    mode === 'approve'
      ? pendingAfter > 0 ? `Dự thảo chuyển tiếp cho người duyệt kế tiếp (còn ${pendingAfter} người).` : 'Bạn là người duyệt cuối: dự thảo chuyển văn thư cấp số.'
      : mode === 'return'
        ? 'Dự thảo về lại người soạn để sửa; những người duyệt sau bạn không còn phải duyệt lần này.'
        : mode === 'clerkReturn'
          ? 'Văn bản chưa cấp số, về lại người soạn để sửa và gửi duyệt lại.'
        : 'Dự thảo về lại trạng thái Dự thảo để bạn sửa và gửi lại.';

  return (
    <Modal isOpen onClose={onClose} title={copy.title} description={description} isDirty={!!comment}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={run.isPending}>Hủy</Button>
          <Button variant={mode === 'return' || mode === 'clerkReturn' ? 'destructive' : 'default'} onClick={() => void submit()} isLoading={run.isPending}>{copy.button}</Button>
        </div>
      }>
      <div className="space-y-3">
        <MutationErrorBanner error={run.error} onReloadLatest={() => { run.reset(); onClose(); }} />
        <Textarea id={`vbdi-${mode}`} label={copy.label} required={copy.required} rows={3} maxLength={COMMENT_MAX}
          value={comment} onChange={(e) => setComment(e.target.value)}
          error={tried && missing ? 'Nhập lý do trả lại.' : undefined} />
      </div>
    </Modal>
  );
}

/**
 * Văn thư cấp số và phát hành (EO-06): ngày ban hành (không sau hôm nay), tải bản đã ký (Q11: ký giấy / hệ thống khác).
 * Số và số ký hiệu do máy chủ cấp theo sổ và năm của ngày ban hành.
 */
function IssueDialog({ doc, onClose }: { doc: OutgoingDocument; onClose: () => void }) {
  const run = useOutgoingAction(doc.id);
  const uploads = useAttachmentUpload(OUTGOING_SIGNED_BASE, doc.legalEntityId);
  /** Đã cấp số trước (PO 15/12/2026): chỉ còn tải bản ký và phát hành; số, ngày ban hành giữ nguyên. */
  const numbered = doc.status === 'Numbered';
  const today = todayIso();
  const [issuedDate, setIssuedDate] = useState(today);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const fileMissing = uploads.attachments.length === 0;
  const busy = uploads.isUploading || uploads.hasPending;
  const minDate = `${Number(today.slice(0, 4)) - 1}-01-01`;
  const signedAttachmentIds = uploads.attachments.map((a) => a.id);

  const submit = async (mode: 'issue' | 'assignNumber') => {
    setTried(true);
    if (busy || (!numbered && !issuedDate)) return;
    if (mode === 'issue' && fileMissing) return;
    try {
      if (numbered) {
        await run.mutateAsync({ kind: 'publish', payload: { signedAttachmentIds, rowVersionBase64: doc.rowVersionBase64 } });
      } else {
        await run.mutateAsync({ kind: mode, payload: { issuedDate, signedAttachmentIds, rowVersionBase64: doc.rowVersionBase64 } });
      }
      onClose();
    } catch {
      // MutationErrorBanner hiện lỗi (thiếu chữ viết tắt đơn vị, 409…).
    }
  };

  return (
    <Modal isOpen onClose={onClose} size="lg" title={numbered ? `Phát hành văn bản ${doc.symbol ?? ''}` : 'Cấp số'}
      description={numbered
        ? 'Tải bản đã ký lên để phát hành. Sau khi phát hành, văn bản không sửa và không thu hồi được.'
        : `Số tự cấp theo ${doc.bookName}, đánh lại từ 1 mỗi năm. Có thể cấp số trước để ghi lên bản trình ký, tải bản đã ký sau. Sau khi phát hành, văn bản không sửa và không thu hồi được.`}
      isDirty={uploads.items.length > 0}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={run.isPending}>Hủy</Button>
          {!numbered && (
            <Button variant="outline" onClick={() => void submit('assignNumber')} isLoading={run.isPending && run.variables?.kind === 'assignNumber'}
              disabled={busy || run.isPending} title="Lấy số ngay, tải bản đã ký và phát hành sau">
              Chỉ cấp số
            </Button>
          )}
          <Button onClick={() => void submit('issue')} isLoading={run.isPending && run.variables?.kind !== 'assignNumber'} disabled={busy || run.isPending}>
            {numbered ? 'Phát hành' : 'Cấp số và phát hành'}
          </Button>
        </div>
      }>
      <div className="space-y-3">
        <MutationErrorBanner error={run.error} onReloadLatest={() => { run.reset(); onClose(); }} />
        {numbered ? (
          <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
            <dt className="text-muted-foreground">Số ký hiệu</dt>
            <dd className="font-semibold tabular-nums">{doc.symbol}</dd>
            <dt className="text-muted-foreground">Ngày ban hành</dt>
            <dd className="tabular-nums">{formatDay(doc.issuedDate)}</dd>
          </dl>
        ) : (
          <DatePicker label="Ngày ban hành" required value={issuedDate} onChange={(v) => setIssuedDate(v ?? '')} maxDate={today} minDate={minDate}
            error={tried && !issuedDate ? 'Chọn ngày ban hành.' : undefined} />
        )}
        <div>
          <span className={FIELD_LABEL}>Bản đã ký{numbered && <span className="text-rose-500"> *</span>}</span>
          <AttachmentUploader
            items={uploads.items}
            addFiles={(files) => {
              const room = MAX_SIGNED_FILES - uploads.items.length;
              const list = Array.from(files);
              const rejected = uploads.addFiles(list.slice(0, Math.max(0, room)));
              if (list.length > room) rejected.push(`Tối đa ${MAX_SIGNED_FILES} tệp.`);
              setUploadErrors(rejected);
              return rejected;
            }}
            retry={uploads.retry}
            remove={uploads.remove}
            disabled={uploads.items.length >= MAX_SIGNED_FILES}
          />
          {tried && fileMissing && !busy && run.variables?.kind !== 'assignNumber' && (
            <p className={FIELD_ERROR}>Tải lên bản đã ký (bản scan có chữ ký, dấu) để phát hành.</p>
          )}
          {uploadErrors.map((e) => <p key={e} className={FIELD_ERROR}><Paperclip className="mr-1 inline h-3 w-3" />{e}</p>)}
        </div>
      </div>
    </Modal>
  );
}
