import { Lock, Pencil } from 'lucide-react';
import { Button, SideDrawer, StatusBadge } from '@/components/common';
import { QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_LABEL, FORM_SECTION } from '@/lib/controlSize';
import { formatUtcDate } from '@/lib/utils';
import { AttachmentGallery } from '../../files';
import { useIncomingDocument } from '../hooks/useIncomingDocuments';
import { INCOMING_BASE } from '../incomingDocumentService';
import { AssignmentSection, WorkflowActions } from './IncomingWorkflow';
import {
  CONFIDENTIALITY_LABEL,
  formatDay,
  INCOMING_STATUS_LABEL,
  INCOMING_STATUS_TONE,
  isConfidential,
  isUrgent,
  URGENCY_LABEL,
} from '../documentUi';
import type { IncomingDocument, IncomingDocumentLog } from '../types';

interface Props {
  documentId: string | null;
  onClose: () => void;
  onEdit: (doc: IncomingDocument) => void;
}

const LOG_LABEL: Record<string, string> = {
  Registered: 'Vào sổ',
  Updated: 'Sửa thông tin sổ',
  Assigned: 'Phân công',
  Reassigned: 'Đổi phân công',
  DueChanged: 'Gia hạn',
  Delegated: 'Giao tiếp',
  Returned: 'Chuyển lại',
  Progress: 'Cập nhật tiến độ',
  Opinion: 'Ý kiến phối hợp',
  Completed: 'Hoàn thành',
};

/** Chi tiết văn bản đến (VT-L02): thông tin sổ, tệp (văn bản mật chỉ người có quyền xem mật mở được — VT-S02), lịch sử. */
export function IncomingDocumentDetailDrawer({ documentId, onClose, onEdit }: Props) {
  const detail = useIncomingDocument(documentId);
  const doc = detail.data;

  return (
    <SideDrawer
      isOpen={!!documentId}
      onClose={onClose}
      title={doc ? `Văn bản đến số ${doc.incomingNumber}/${doc.year}` : 'Văn bản đến'}
      footer={
        doc && (doc.canEdit || doc.canAssign || doc.canManage || doc.isLead || doc.isCoordinator) ? (
          <div className="flex w-full min-w-0 items-center justify-end gap-2 overflow-x-auto">
            <Button variant="outline" className="mr-auto" onClick={onClose}>Đóng</Button>
            {doc.canEdit && (
              <Button variant="outline" onClick={() => onEdit(doc)} title="Sửa thông tin sổ" aria-label="Sửa thông tin sổ">
                <Pencil className="h-3.5 w-3.5" />
                <span className="ml-1 hidden lg:inline">Sửa thông tin sổ</span>
              </Button>
            )}
            <WorkflowActions doc={doc} />
          </div>
        ) : undefined
      }
    >
      {detail.isLoading && <p className="text-sm text-muted-foreground">Đang tải…</p>}
      {detail.isError && <QueryErrorState error={detail.error} onRetry={() => void detail.refetch()} title="Không mở được văn bản" />}
      {doc && <DetailBody doc={doc} />}
    </SideDrawer>
  );
}

function DetailBody({ doc }: { doc: IncomingDocument }) {
  return (
    <div className="space-y-3">
      <section className={FORM_SECTION}>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={doc.status} label={INCOMING_STATUS_LABEL[doc.status]} tone={INCOMING_STATUS_TONE[doc.status]} />
          {doc.isOverdue && <StatusBadge status="Overdue" label="Quá hạn" tone="danger" />}
          {isUrgent(doc.urgency) && <StatusBadge status={doc.urgency} label={URGENCY_LABEL[doc.urgency]} tone="danger" />}
          {isConfidential(doc.confidentiality) && (
            <StatusBadge status={doc.confidentiality} label={CONFIDENTIALITY_LABEL[doc.confidentiality]} tone="purple" />
          )}
        </div>
        <p className="text-[15px] font-semibold leading-snug text-slate-900 dark:text-slate-100">{doc.summary}</p>
        <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px]">
          <dt className="text-muted-foreground">Số ký hiệu</dt>
          <dd className="min-w-0 font-medium">{doc.symbol}</dd>
          <dt className="text-muted-foreground">Loại văn bản</dt>
          <dd className="min-w-0">{doc.documentTypeName}</dd>
          <dt className="text-muted-foreground">Cơ quan ban hành</dt>
          <dd className="min-w-0">{doc.issuingAuthority}</dd>
          <dt className="text-muted-foreground">Người ký · ngày ký</dt>
          <dd className="min-w-0 tabular-nums">{doc.signerName ? `${doc.signerName} · ` : ''}{formatDay(doc.signedDate)}</dd>
          <dt className="text-muted-foreground">Ngày đến</dt>
          <dd className="min-w-0 tabular-nums">{formatDay(doc.receivedDate)}</dd>
          <dt className="text-muted-foreground">Hạn xử lý</dt>
          <dd className={`min-w-0 tabular-nums ${doc.isOverdue ? 'font-medium text-rose-600 dark:text-rose-400' : ''}`}>
            {doc.dueDate ? formatDay(doc.dueDate) : '—'}
          </dd>
          <dt className="text-muted-foreground">Sổ</dt>
          <dd className="min-w-0">{doc.bookName} · {doc.legalEntityName}</dd>
          <dt className="text-muted-foreground">Người vào sổ</dt>
          <dd className="min-w-0">
            <EmployeeNameTag userId={doc.createdByUserId} name={doc.createdByName ?? '—'} />
          </dd>
        </dl>
      </section>

      <AssignmentSection doc={doc} />

      <section className={FORM_SECTION} aria-label="Tệp văn bản">
        <span className={FIELD_LABEL}>Tệp văn bản</span>
        {doc.canViewContent ? (
          doc.attachments.length > 0 ? (
            <AttachmentGallery basePath={INCOMING_BASE} attachments={doc.attachments} />
          ) : (
            <p className="text-[13px] text-muted-foreground">Chưa có tệp.</p>
          )
        ) : (
          <p className="flex items-center gap-1.5 text-[13px] text-slate-600 dark:text-slate-300">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
            Văn bản {CONFIDENTIALITY_LABEL[doc.confidentiality].toLowerCase()}: bạn không có quyền xem nội dung tệp.
          </p>
        )}
      </section>

      <section className={FORM_SECTION} aria-label="Lịch sử">
        <span className={FIELD_LABEL}>Lịch sử</span>
        <ol className="space-y-2">
          {doc.logs.map((l) => <LogItem key={l.id} log={l} />)}
        </ol>
      </section>
    </div>
  );
}

function LogItem({ log }: { log: IncomingDocumentLog }) {
  const changes = parseChanges(log.changesJson);
  return (
    <li className="text-[13px]">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-medium">{LOG_LABEL[log.action] ?? log.action}</span>
        <span className="text-muted-foreground">{log.actorName ?? '—'}</span>
        <span className="text-xs tabular-nums text-muted-foreground">{formatUtcDate(log.createdAtUtc)}</span>
      </div>
      {log.note && <p className="text-slate-700 dark:text-slate-300">{log.note}</p>}
      {changes.length > 0 && (
        <ul className="mt-0.5 space-y-0.5 text-xs">
          {changes.map((c) => (
            <li key={c.field} className="min-w-0">
              <span className="text-muted-foreground">{c.field}: </span>
              <span className="line-through decoration-slate-400">{c.before || '—'}</span>
              <span className="text-muted-foreground"> → </span>
              <span>{c.after || '—'}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

interface FieldChange {
  field: string;
  before: string | null;
  after: string | null;
}

const parseChanges = (json: string | null): FieldChange[] => {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) ? (parsed as FieldChange[]).filter((c) => typeof c?.field === 'string') : [];
  } catch {
    return [];
  }
};
