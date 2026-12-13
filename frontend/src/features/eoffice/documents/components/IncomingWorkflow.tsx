import { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, CornerUpLeft, Forward, MessageSquarePlus, UserCog, UserPlus, X } from 'lucide-react';
import { Button, DatePicker, Input, Modal, StatusBadge, Textarea } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_ERROR, FIELD_LABEL, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { formatUtcDate } from '@/lib/utils';
import { AttachmentGallery, AttachmentIcon, AttachmentUploader, useAttachmentUpload } from '../../files';
import { useIncomingAssignees, useIncomingWorkflow } from '../hooks/useIncomingDocuments';
import { INCOMING_RESULT_BASE } from '../incomingDocumentService';
import { dayKey, formatDay } from '../documentUi';
import type { IncomingAssigneeCandidate, IncomingAssignment, IncomingAssignmentStatus, IncomingDocument } from '../types';

const TEXT_MAX = 1000;
const RESULT_MAX = 2000;
const MAX_RESULT_FILES = 20;

export const ASSIGNMENT_STATUS_LABEL: Record<IncomingAssignmentStatus, string> = {
  Active: 'Đang xử lý',
  Delegated: 'Đã giao tiếp',
  Returned: 'Đã chuyển lại',
  Replaced: 'Đã đổi người',
  Completed: 'Hoàn thành',
};

const ASSIGNMENT_STATUS_TONE: Record<IncomingAssignmentStatus, 'warning' | 'info' | 'neutral' | 'success'> = {
  Active: 'warning',
  Delegated: 'info',
  Returned: 'neutral',
  Replaced: 'neutral',
  Completed: 'success',
};

type Dialog = 'assign' | 'reassign' | 'delegate' | 'due' | 'return' | 'progress' | 'opinion' | 'complete' | null;

// ================================================================== khối "Xử lý" trong chi tiết

/** Phân công đang có (mọi cấp), kết quả khi đã xong. Lượt đã đóng thu gọn một dòng. */
export function AssignmentSection({ doc }: { doc: IncomingDocument }) {
  if (doc.assignments.length === 0 && doc.status === 'AwaitingAssignment') {
    return (
      <section className={FORM_SECTION} aria-label="Xử lý">
        <span className={FIELD_LABEL}>Xử lý</span>
        <p className="text-[13px] text-muted-foreground">Chưa phân công.</p>
      </section>
    );
  }
  const open = doc.assignments.filter((a) => a.status === 'Active' || a.status === 'Delegated' || a.status === 'Completed');
  const closed = doc.assignments.filter((a) => a.status === 'Returned' || a.status === 'Replaced');
  return (
    <section className={FORM_SECTION} aria-label="Xử lý">
      <span className={FIELD_LABEL}>Xử lý</span>
      {doc.status === 'Completed' && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-[13px] dark:border-emerald-900 dark:bg-emerald-950/40">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium text-emerald-800 dark:text-emerald-200">Kết quả</span>
            <span className="text-muted-foreground">{doc.completedByName ?? '—'}</span>
            {doc.completedAtUtc && <span className="text-xs tabular-nums text-muted-foreground">{formatUtcDate(doc.completedAtUtc)}</span>}
          </div>
          <p className="whitespace-pre-line text-slate-800 dark:text-slate-200">{doc.resultNote}</p>
        </div>
      )}
      <ol className="space-y-2">
        {open.map((a) => <AssignmentItem key={a.id} a={a} />)}
      </ol>
      {doc.canViewContent && doc.resultAttachments.length > 0 && (
        <div>
          <span className={FIELD_LABEL}>Tệp kết quả</span>
          <AttachmentGallery basePath={INCOMING_RESULT_BASE} attachments={doc.resultAttachments} />
        </div>
      )}
      {closed.length > 0 && (
        <details className="text-[13px]">
          <summary className="cursor-pointer text-muted-foreground">Lượt đã đóng ({closed.length})</summary>
          <ol className="mt-2 space-y-2">
            {closed.map((a) => <AssignmentItem key={a.id} a={a} />)}
          </ol>
        </details>
      )}
    </section>
  );
}

function AssignmentItem({ a }: { a: IncomingAssignment }) {
  return (
    <li className="rounded-md border border-slate-200 p-2.5 text-[13px] dark:border-slate-700" style={{ marginLeft: `${Math.min(a.level - 1, 3) * 16}px` }}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-xs text-muted-foreground">{a.level === 1 ? 'Lãnh đạo giao' : `Giao tiếp cấp ${a.level}`}</span>
        <StatusBadge status={a.status} label={ASSIGNMENT_STATUS_LABEL[a.status]} tone={ASSIGNMENT_STATUS_TONE[a.status]} size="sm" />
        {a.dueDate && <span className="text-xs tabular-nums text-muted-foreground">Hạn {formatDay(a.dueDate)}</span>}
      </div>
      <dl className="mt-1 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 gap-y-1">
        <dt className="text-muted-foreground">Người giao</dt>
        <dd className="min-w-0"><EmployeeNameTag userId={a.assignerUserId} name={a.assignerName ?? '—'} /></dd>
        <dt className="text-muted-foreground">Chủ trì</dt>
        <dd className="min-w-0"><EmployeeNameTag userId={a.leadUserId} name={a.leadName ?? '—'} code={a.leadEmployeeCode ?? undefined} /></dd>
        {a.coordinators.length > 0 && (
          <>
            <dt className="text-muted-foreground">Phối hợp</dt>
            <dd className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
              {a.coordinators.map((c) => (
                <EmployeeNameTag key={c.userId} userId={c.userId} name={c.fullName ?? '—'} code={c.employeeCode ?? undefined} />
              ))}
            </dd>
          </>
        )}
        {a.direction && (
          <>
            <dt className="text-muted-foreground">Chỉ đạo</dt>
            <dd className="min-w-0 whitespace-pre-line">{a.direction}</dd>
          </>
        )}
      </dl>
    </li>
  );
}

// ================================================================== nút thao tác + hộp thoại

/** Nút thao tác theo vai trò của người xem (máy chủ kiểm lại) và hộp thoại tương ứng. */
export function WorkflowActions({ doc }: { doc: IncomingDocument }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);
  const active = doc.assignments.find((a) => a.status === 'Active') ?? null;

  const buttons: { key: Dialog; label: string; icon: React.ReactNode; primary?: boolean }[] = [];
  if (doc.canAssign) buttons.push({ key: 'assign', label: 'Phân công', icon: <UserPlus className="h-3.5 w-3.5" />, primary: true });
  if (doc.isLead) {
    buttons.push({ key: 'progress', label: 'Cập nhật tiến độ', icon: <MessageSquarePlus className="h-3.5 w-3.5" /> });
    buttons.push({ key: 'delegate', label: 'Giao tiếp', icon: <Forward className="h-3.5 w-3.5" /> });
    buttons.push({ key: 'return', label: 'Chuyển lại', icon: <CornerUpLeft className="h-3.5 w-3.5" /> });
  }
  if (doc.isCoordinator && !doc.isLead) buttons.push({ key: 'opinion', label: 'Ghi ý kiến', icon: <MessageSquarePlus className="h-3.5 w-3.5" /> });
  if (doc.canManage) {
    buttons.push({ key: 'reassign', label: 'Đổi phân công', icon: <UserCog className="h-3.5 w-3.5" /> });
    buttons.push({ key: 'due', label: 'Gia hạn', icon: <CalendarClock className="h-3.5 w-3.5" /> });
  }
  if (doc.isLead) buttons.push({ key: 'complete', label: 'Hoàn thành', icon: <CheckCircle2 className="h-3.5 w-3.5" />, primary: true });
  if (buttons.length === 0) return null;

  return (
    <>
      {buttons.map((b) => (
        <Button key={b.key} variant={b.primary ? 'default' : 'outline'} onClick={() => setDialog(b.key)} title={b.label} aria-label={b.label}>
          {b.icon}
          <span className={b.primary ? 'ml-1' : 'ml-1 hidden lg:inline'}>{b.label}</span>
        </Button>
      ))}
      {(dialog === 'assign' || dialog === 'reassign' || dialog === 'delegate') && (
        <AssignDialog doc={doc} mode={dialog} active={active} onClose={close} />
      )}
      {dialog === 'due' && <DueDialog doc={doc} onClose={close} />}
      {(dialog === 'return' || dialog === 'progress' || dialog === 'opinion') && <NoteDialog doc={doc} mode={dialog} onClose={close} />}
      {dialog === 'complete' && <CompleteDialog doc={doc} onClose={close} />}
    </>
  );
}

const ASSIGN_TITLE = { assign: 'Phân công xử lý', reassign: 'Đổi phân công', delegate: 'Giao tiếp cho người khác' } as const;

function AssignDialog({ doc, mode, active, onClose }: { doc: IncomingDocument; mode: 'assign' | 'reassign' | 'delegate'; active: IncomingAssignment | null; onClose: () => void }) {
  const run = useIncomingWorkflow(doc.id);
  const start = mode === 'reassign' && active;
  const [lead, setLead] = useState<Picked | null>(start ? { userId: active.leadUserId, fullName: active.leadName ?? '—', employeeCode: active.leadEmployeeCode } : null);
  const [coordinators, setCoordinators] = useState<Picked[]>(
    start ? active.coordinators.map((c) => ({ userId: c.userId, fullName: c.fullName ?? '—', employeeCode: c.employeeCode })) : [],
  );
  const initialDue = mode === 'delegate' ? '' : dayKey(doc.dueDate);
  const [due, setDue] = useState<string>(initialDue);
  const [direction, setDirection] = useState(start ? active.direction ?? '' : '');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const docDue = dayKey(doc.dueDate);

  const errors = {
    lead: !lead ? 'Chọn người chủ trì.' : null,
    reason: mode === 'reassign' && !reason.trim() ? 'Ghi lý do đổi phân công.' : null,
    due: mode === 'delegate' && due && docDue && due > docDue ? `Không sau hạn của văn bản (${formatDay(doc.dueDate!)}).` : null,
  };
  const invalid = Object.values(errors).some(Boolean);

  const submit = () => {
    setTried(true);
    if (invalid || !lead) return;
    run.mutate(
      {
        kind: mode,
        payload: {
          leadUserId: lead.userId,
          coordinatorUserIds: coordinators.map((c) => c.userId),
          dueDate: due || null,
          direction: direction.trim() || null,
          reason: mode === 'reassign' ? reason.trim() : null,
          rowVersionBase64: doc.rowVersionBase64,
        },
      },
      { onSuccess: onClose },
    );
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      title={ASSIGN_TITLE[mode]}
      description={mode === 'delegate' ? 'Bạn giao việc cho người khác chủ trì; bạn vẫn theo dõi và nhận lại nếu họ chuyển lại.' : undefined}
      isDirty={!!lead || coordinators.length > 0 || !!direction}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={run.isPending}>Hủy</Button>
          <Button onClick={submit} isLoading={run.isPending}>{mode === 'reassign' ? 'Đổi phân công' : mode === 'delegate' ? 'Giao tiếp' : 'Phân công'}</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <MutationErrorBanner error={run.error} onReloadLatest={() => { run.reset(); onClose(); }} />
        <PersonPicker documentId={doc.id} label="Người chủ trì" required single value={lead ? [lead] : []}
          onChange={(p) => setLead(p[0] ?? null)} exclude={coordinators.map((c) => c.userId)} error={tried ? errors.lead : null} />
        <PersonPicker documentId={doc.id} label="Người phối hợp" value={coordinators} onChange={setCoordinators}
          exclude={lead ? [lead.userId] : []} max={30} />
        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2 [&>*]:min-w-0`}>
          <DatePicker label={mode === 'delegate' ? 'Hạn hoàn thành (cấp này)' : 'Hạn xử lý'} value={due} onChange={(v) => setDue(v ?? '')}
            minDate={dayKey(doc.receivedDate) || undefined} maxDate={mode === 'delegate' ? docDue || undefined : undefined}
            error={tried ? errors.due ?? undefined : undefined} />
        </div>
        <Textarea id="pc-direction" label="Ý kiến chỉ đạo" rows={3} maxLength={TEXT_MAX} value={direction} onChange={(e) => setDirection(e.target.value)} />
        {mode === 'reassign' && (
          <Textarea id="pc-reason" label="Lý do đổi phân công" required rows={2} maxLength={TEXT_MAX} value={reason}
            onChange={(e) => setReason(e.target.value)} error={tried ? errors.reason ?? undefined : undefined} />
        )}
      </div>
    </Modal>
  );
}

function DueDialog({ doc, onClose }: { doc: IncomingDocument; onClose: () => void }) {
  const run = useIncomingWorkflow(doc.id);
  const [due, setDue] = useState(dayKey(doc.dueDate));
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const errors = { due: !due ? 'Chọn hạn mới.' : null, reason: !reason.trim() ? 'Ghi lý do gia hạn.' : null };
  const submit = () => {
    setTried(true);
    if (errors.due || errors.reason) return;
    run.mutate({ kind: 'due', payload: { dueDate: due, reason: reason.trim(), rowVersionBase64: doc.rowVersionBase64 } }, { onSuccess: onClose });
  };
  return (
    <Modal isOpen onClose={onClose} title="Gia hạn xử lý" isDirty={!!reason}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={run.isPending}>Hủy</Button>
          <Button onClick={submit} isLoading={run.isPending}>Lưu hạn mới</Button>
        </div>
      }>
      <div className="space-y-3">
        <MutationErrorBanner error={run.error} onReloadLatest={() => { run.reset(); onClose(); }} />
        <p className="text-[13px] text-muted-foreground">Hạn hiện tại: <span className="tabular-nums text-foreground">{doc.dueDate ? formatDay(doc.dueDate) : 'chưa có'}</span></p>
        <DatePicker label="Hạn xử lý mới" required value={due} onChange={(v) => setDue(v ?? '')} minDate={dayKey(doc.receivedDate) || undefined}
          error={tried ? errors.due ?? undefined : undefined} />
        <Textarea id="gh-reason" label="Lý do" required rows={2} maxLength={TEXT_MAX} value={reason} onChange={(e) => setReason(e.target.value)}
          error={tried ? errors.reason ?? undefined : undefined} />
      </div>
    </Modal>
  );
}

const NOTE_COPY = {
  return: { title: 'Chuyển lại', label: 'Lý do chuyển lại', button: 'Chuyển lại', required: 'Ghi lý do chuyển lại.' },
  progress: { title: 'Cập nhật tiến độ', label: 'Tiến độ / ý kiến', button: 'Ghi', required: 'Nhập nội dung.' },
  opinion: { title: 'Ghi ý kiến phối hợp', label: 'Ý kiến', button: 'Ghi ý kiến', required: 'Nhập ý kiến.' },
} as const;

function NoteDialog({ doc, mode, onClose }: { doc: IncomingDocument; mode: 'return' | 'progress' | 'opinion'; onClose: () => void }) {
  const run = useIncomingWorkflow(doc.id);
  const copy = NOTE_COPY[mode];
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const files = useResultFiles(doc, mode === 'progress');
  const error = !note.trim() ? copy.required : null;
  const submit = () => {
    setTried(true);
    if (error || files.busy) return;
    const payload = { rowVersionBase64: doc.rowVersionBase64 };
    if (mode === 'return') run.mutate({ kind: 'return', payload: { ...payload, reason: note.trim() } }, { onSuccess: onClose });
    else run.mutate({ kind: 'progress', payload: { ...payload, note: note.trim(), resultAttachmentIds: files.changed ? files.ids : null } }, { onSuccess: onClose });
  };
  return (
    <Modal isOpen onClose={onClose} title={copy.title} size={mode === 'progress' ? 'lg' : 'md'} isDirty={!!note}
      description={mode === 'return' ? (doc.assignments.find((a) => a.status === 'Active')?.level === 1
        ? 'Văn bản quay về "Chờ phân công" để lãnh đạo giao lại.'
        : 'Người đã giao việc cho bạn nhận lại văn bản.') : undefined}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={run.isPending}>Hủy</Button>
          <Button onClick={submit} isLoading={run.isPending} disabled={files.busy}>{copy.button}</Button>
        </div>
      }>
      <div className="space-y-3">
        <MutationErrorBanner error={run.error} onReloadLatest={() => { run.reset(); onClose(); }} />
        <Textarea id={`xl-${mode}`} label={copy.label} required rows={4} maxLength={TEXT_MAX} value={note} onChange={(e) => setNote(e.target.value)}
          error={tried ? error ?? undefined : undefined} />
        {mode === 'progress' && files.node}
      </div>
    </Modal>
  );
}

function CompleteDialog({ doc, onClose }: { doc: IncomingDocument; onClose: () => void }) {
  const run = useIncomingWorkflow(doc.id);
  const [result, setResult] = useState('');
  const [tried, setTried] = useState(false);
  const files = useResultFiles(doc, true);
  const error = !result.trim() ? 'Ghi kết quả xử lý.' : null;
  const submit = () => {
    setTried(true);
    if (error || files.busy) return;
    run.mutate(
      { kind: 'complete', payload: { resultNote: result.trim(), resultAttachmentIds: files.ids, rowVersionBase64: doc.rowVersionBase64 } },
      { onSuccess: onClose },
    );
  };
  return (
    <Modal isOpen onClose={onClose} title="Hoàn thành xử lý" size="lg" isDirty={!!result}
      description="Sau khi hoàn thành, văn bản không còn trong danh sách cần xử lý; người giao việc nhận thông báo."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={run.isPending}>Hủy</Button>
          <Button onClick={submit} isLoading={run.isPending} disabled={files.busy}>Hoàn thành</Button>
        </div>
      }>
      <div className="space-y-3">
        <MutationErrorBanner error={run.error} onReloadLatest={() => { run.reset(); onClose(); }} />
        <Textarea id="xl-result" label="Kết quả xử lý" required rows={4} maxLength={RESULT_MAX} value={result} onChange={(e) => setResult(e.target.value)}
          error={tried ? error ?? undefined : undefined} />
        {files.node}
      </div>
    </Modal>
  );
}

/** Tệp kết quả: giữ tệp đã có (gỡ được) + tải thêm. `ids` là toàn bộ tệp muốn giữ. */
function useResultFiles(doc: IncomingDocument, enabled: boolean) {
  const uploads = useAttachmentUpload(INCOMING_RESULT_BASE, doc.legalEntityId);
  const [kept, setKept] = useState<string[]>(() => doc.resultAttachments.map((a) => a.id));
  const [errors, setErrors] = useState<string[]>([]);
  const ids = [...kept, ...uploads.attachments.map((a) => a.id)];
  const changed = uploads.attachments.length > 0 || kept.length !== doc.resultAttachments.length;
  const busy = uploads.isUploading || uploads.hasPending;
  const node = enabled ? (
    <div className="space-y-2">
      <span className={FIELD_LABEL}>Tệp kết quả</span>
      {kept.length > 0 && (
        <ul className="space-y-1">
          {doc.resultAttachments.filter((a) => kept.includes(a.id)).map((a) => (
            <li key={a.id} className="flex min-w-0 items-center gap-2 rounded-md border border-slate-200 px-2 py-1 text-[13px] dark:border-slate-700">
              <AttachmentIcon kind={a.kind} extension={a.extension} />
              <span className="min-w-0 flex-1 truncate">{a.fileName}</span>
              <button type="button" className="rounded p-0.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Gỡ ${a.fileName}`}
                onClick={() => setKept((k) => k.filter((id) => id !== a.id))}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <AttachmentUploader
        items={uploads.items}
        addFiles={(files) => {
          const room = MAX_RESULT_FILES - ids.length;
          const list = Array.from(files);
          const rejected = uploads.addFiles(list.slice(0, Math.max(0, room)));
          if (list.length > room) rejected.push(`Tối đa ${MAX_RESULT_FILES} tệp kết quả.`);
          setErrors(rejected);
          return rejected;
        }}
        retry={uploads.retry}
        remove={uploads.remove}
        disabled={ids.length >= MAX_RESULT_FILES}
      />
      {errors.map((e) => <p key={e} className={FIELD_ERROR}>{e}</p>)}
    </div>
  ) : null;
  return { ids, changed, busy, node };
}

// ================================================================== chọn người

interface Picked {
  userId: string;
  fullName: string;
  employeeCode: string | null;
}

interface PickerProps {
  documentId: string;
  label: string;
  value: Picked[];
  onChange: (people: Picked[]) => void;
  exclude?: string[];
  single?: boolean;
  required?: boolean;
  max?: number;
  error?: string | null;
}

/** Tìm người nhận việc theo tên / mã NV — chỉ người có quyền xem văn bản đến của pháp nhân (máy chủ lọc). */
function PersonPicker({ documentId, label, value, onChange, exclude = [], single, required, max = 30, error }: PickerProps) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search.trim()), 250);
    return () => window.clearTimeout(t);
  }, [search]);
  const result = useIncomingAssignees(documentId, debounced, open);
  const chosen = new Set([...value.map((p) => p.userId), ...exclude]);
  const list = (result.data ?? []).filter((c) => !chosen.has(c.userId));
  const full = !single && value.length >= max;

  const pick = (c: IncomingAssigneeCandidate) => {
    const p = { userId: c.userId, fullName: c.fullName, employeeCode: c.employeeCode };
    onChange(single ? [p] : [...value, p]);
    setSearch('');
    if (single) setOpen(false);
  };

  return (
    <div className="min-w-0">
      <span className={FIELD_LABEL}>{label}{required && <span className="text-rose-500"> *</span>}</span>
      {value.length > 0 && (
        <ul className="mb-1.5 flex flex-wrap gap-1.5" aria-label={label}>
          {value.map((p) => (
            <li key={p.userId} className="inline-flex max-w-full items-center gap-1 rounded-md border border-slate-200 bg-slate-50 py-0.5 pl-2 pr-1 text-[13px] dark:border-slate-700 dark:bg-slate-800">
              <span className="truncate">{p.fullName}</span>
              {p.employeeCode && <span className="text-xs text-muted-foreground">{p.employeeCode}</span>}
              <button type="button" className="rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700" aria-label={`Bỏ ${p.fullName}`}
                onClick={() => onChange(value.filter((v) => v.userId !== p.userId))}>
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {(single ? value.length === 0 || open : !full) && (
        <div className="relative">
          <Input
            aria-label={`Tìm ${label.toLowerCase()}`}
            placeholder="Gõ tên hoặc mã nhân viên…"
            value={search}
            onFocus={() => setOpen(true)}
            onChange={(e) => { setSearch(e.target.value); setOpen(true); }}
            onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          />
          {open && (
            <ul role="listbox" aria-label={`Gợi ý ${label.toLowerCase()}`}
              className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
              {result.isFetching && list.length === 0 && <li className="px-3 py-1.5 text-[13px] text-muted-foreground">Đang tìm…</li>}
              {!result.isFetching && list.length === 0 && <li className="px-3 py-1.5 text-[13px] text-muted-foreground">Không có người phù hợp.</li>}
              {list.map((c) => (
                <li key={c.userId} role="option" aria-selected={false}>
                  <button type="button" className="flex w-full min-w-0 items-baseline gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-slate-100 dark:hover:bg-slate-800"
                    onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)}>
                    <span className="truncate font-medium">{c.fullName}</span>
                    {c.employeeCode && <span className="shrink-0 text-xs text-muted-foreground">{c.employeeCode}</span>}
                    {c.orgUnitName && <span className="min-w-0 truncate text-xs text-muted-foreground">{c.orgUnitName}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <p className={FIELD_ERROR}>{error}</p>}
    </div>
  );
}

