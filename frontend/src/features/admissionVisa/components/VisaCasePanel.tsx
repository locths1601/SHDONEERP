import React, { useState } from 'react';
import { format } from 'date-fns';
import { Plane, Plus, Stamp, ListChecks } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  CustomSelect,
  DatePicker,
  EmptyState,
  Input,
  StatusBadge,
  Textarea,
} from '@/components/common';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import type { StatusTone } from '@/components/common/StatusBadge';
import { FORM_GRID } from '@/lib/controlSize';
import { cn, formatDateOnly } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import {
  useCreateVisaAttempt,
  useRecordVisaResult,
  useUpdateVisaProgress,
  useVisaCase,
} from '../hooks/useVisaCase';
import {
  VISA_CLOSED_STATUSES,
  VISA_PERMISSIONS,
  type UpdateVisaAttemptProgressPayload,
  type VisaAttemptDto,
  type VisaAttemptStatus,
} from '../types';

const STATUS_META: Record<VisaAttemptStatus, { label: string; tone: StatusTone }> = {
  Submitted: { label: 'Đã nộp', tone: 'info' },
  SupplementRequested: { label: 'Yêu cầu bổ sung', tone: 'warning' },
  Interview: { label: 'Hẹn phỏng vấn', tone: 'purple' },
  Granted: { label: 'Đậu visa', tone: 'success' },
  Refused: { label: 'Trượt visa', tone: 'danger' },
  Withdrawn: { label: 'Đã rút', tone: 'neutral' },
};

const PROGRESS_OPTIONS: { value: UpdateVisaAttemptProgressPayload['status']; label: string }[] = [
  { value: 'SupplementRequested', label: 'Yêu cầu bổ sung giấy tờ' },
  { value: 'Interview', label: 'Hẹn phỏng vấn' },
  { value: 'Submitted', label: 'Đã nộp (đã bổ sung xong)' },
  { value: 'Withdrawn', label: 'Rút lần nộp này' },
];

const RESULT_OPTIONS = [
  { value: 'Granted', label: 'Đậu visa' },
  { value: 'Refused', label: 'Trượt visa' },
];

/** Hồ sơ du học ở các trạng thái này chưa / không còn đi tới bước visa — khớp VisaCaseWriteService. */
const BLOCKED_APPLICATION_STATUSES = new Set(['Draft', 'Rejected', 'Withdrawn']);

type FormMode =
  | { kind: 'create' }
  | { kind: 'progress'; attempt: VisaAttemptDto }
  | { kind: 'result'; attempt: VisaAttemptDto };

const todayIso = () => format(new Date(), 'yyyy-MM-dd');
const blankToNull = (v: string) => (v.trim() ? v.trim() : null);

interface VisaCasePanelProps {
  applicationId: string;
  applicationStatus: string;
}

/**
 * Hồ sơ visa của một hồ sơ du học (PO-3 06/12/2026, US-KR-11 phần lõi): các lần nộp, tiến trình, kết quả.
 * Kết quả visa trên hồ sơ học viên do máy chủ cập nhật theo lần nộp mới nhất.
 */
export function VisaCasePanel({ applicationId, applicationStatus }: VisaCasePanelProps) {
  const canView = useAuthStore((s) => s.hasPermission(VISA_PERMISSIONS.view));
  const canManage = useAuthStore((s) => s.hasPermission(VISA_PERMISSIONS.manage));
  const canApprove = useAuthStore((s) => s.hasPermission(VISA_PERMISSIONS.approve));
  const query = useVisaCase(canView ? applicationId : null);
  const [mode, setMode] = useState<FormMode | null>(null);

  if (!canView) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
        Bạn chưa có quyền xem hồ sơ visa ({VISA_PERMISSIONS.view}).
      </p>
    );
  }

  const attempts = query.data?.attempts ?? [];
  const openAttempt = attempts.find((a) => !VISA_CLOSED_STATUSES.has(a.status));
  const granted = attempts.some((a) => a.status === 'Granted');
  const applicationBlocked = BLOCKED_APPLICATION_STATUSES.has(applicationStatus);
  const canOpenNew = canManage && !openAttempt && !granted && !applicationBlocked;
  const newAttemptTitle = applicationBlocked
    ? 'Hồ sơ du học đang nháp, bị từ chối hoặc đã rút nên chưa ghi được lần nộp visa.'
    : undefined;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60">
      <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
        <Plane className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden />
        <h3
          className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900 dark:text-slate-100"
          title="Các lần nộp visa của hồ sơ du học này. Kết quả visa trên hồ sơ học viên đi theo lần nộp mới nhất."
        >
          Hồ sơ visa{attempts.length > 0 ? ` · ${attempts.length} lần nộp` : ''}
        </h3>
        {canManage && attempts.length > 0 && !granted && (
          // Nút bị khoá không hiện tooltip: đặt lý do lên khung bọc, tên nút giữ nguyên.
          <span title={openAttempt ? 'Lần nộp hiện tại chưa có kết quả. Ghi kết quả hoặc rút lần đó trước.' : newAttemptTitle}>
            <Button
              size="sm"
              variant="outline"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              disabled={!canOpenNew || mode?.kind === 'create'}
              onClick={() => setMode({ kind: 'create' })}
            >
              Ghi lần nộp mới
            </Button>
          </span>
        )}
      </div>

      <div className="space-y-3 p-4 short:p-3">
        {query.isLoading ? (
          <BlockSkeleton blocks={1} />
        ) : query.isError ? (
          <QueryErrorState error={query.error} onRetry={() => query.refetch()} compact />
        ) : (
          <>
            {mode?.kind === 'create' && (
              <CreateAttemptForm applicationId={applicationId} onDone={() => setMode(null)} />
            )}

            {attempts.length === 0 && mode?.kind !== 'create' && (
              <EmptyState
                icon={<Stamp className="h-6 w-6" />}
                title="Chưa ghi lần nộp visa nào"
                description={
                  applicationBlocked
                    ? 'Hồ sơ du học cần được nộp và chưa bị từ chối / rút thì mới ghi lần nộp visa.'
                    : undefined
                }
                action={
                  canOpenNew
                    ? { label: 'Ghi lần nộp visa', onClick: () => setMode({ kind: 'create' }), icon: <Plus className="h-4 w-4" /> }
                    : undefined
                }
              />
            )}

            {attempts.length > 0 && (
              <ol className="space-y-2" aria-label="Các lần nộp visa, mới nhất trước">
                {attempts.map((attempt) => (
                  <li key={attempt.id}>
                    <AttemptRow
                      attempt={attempt}
                      canManage={canManage}
                      canApprove={canApprove}
                      activeKind={mode && mode.kind !== 'create' && mode.attempt.id === attempt.id ? mode.kind : null}
                      onProgress={() => setMode({ kind: 'progress', attempt })}
                      onResult={() => setMode({ kind: 'result', attempt })}
                    />
                    {mode?.kind === 'progress' && mode.attempt.id === attempt.id && (
                      <ProgressForm applicationId={applicationId} attempt={attempt} onDone={() => setMode(null)} />
                    )}
                    {mode?.kind === 'result' && mode.attempt.id === attempt.id && (
                      <ResultForm applicationId={applicationId} attempt={attempt} onDone={() => setMode(null)} />
                    )}
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function AttemptRow({
  attempt,
  canManage,
  canApprove,
  activeKind,
  onProgress,
  onResult,
}: {
  attempt: VisaAttemptDto;
  canManage: boolean;
  canApprove: boolean;
  activeKind: 'progress' | 'result' | null;
  onProgress: () => void;
  onResult: () => void;
}) {
  const meta = STATUS_META[attempt.status] ?? { label: attempt.status, tone: 'neutral' as StatusTone };
  const isOpen = !VISA_CLOSED_STATUSES.has(attempt.status);
  const supplementOverdue =
    attempt.status === 'SupplementRequested' &&
    !!attempt.supplementDueDate &&
    attempt.supplementDueDate.slice(0, 10) < todayIso();

  // Một dòng phụ là dữ liệu của lần nộp (Rule 25 mục 6); nội dung bổ sung / nguồn kết quả nằm trong tooltip.
  let detail: React.ReactNode = (
    <>
      Nộp {formatDateOnly(attempt.submittedOn)}
      {attempt.receiptNumber ? ` · Biên nhận ${attempt.receiptNumber}` : ''}
    </>
  );
  let detailTitle: string | undefined = attempt.notes ?? undefined;
  if (attempt.status === 'SupplementRequested') {
    detail = (
      <span className={cn(supplementOverdue && 'font-semibold text-rose-600 dark:text-rose-400')}>
        Hạn bổ sung {formatDateOnly(attempt.supplementDueDate)}
        {supplementOverdue ? ' · quá hạn' : ''}
      </span>
    );
    detailTitle = attempt.supplementNote ?? undefined;
  } else if (attempt.status === 'Interview') {
    detail = <>Phỏng vấn {formatDateOnly(attempt.interviewOn)}</>;
  } else if (attempt.status === 'Granted' || attempt.status === 'Refused') {
    detail = (
      <>
        Kết quả {formatDateOnly(attempt.resultOn)} · {attempt.resultSource}
      </>
    );
    detailTitle = [attempt.resultRecordedByName && `Người ghi: ${attempt.resultRecordedByName}`, attempt.notes]
      .filter(Boolean)
      .join(' · ') || undefined;
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
            Lần {attempt.attemptNo} · {attempt.submissionChannel}
          </span>
          <StatusBadge status={attempt.status} label={meta.label} tone={meta.tone} />
        </div>
        <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400" title={detailTitle}>
          {detail}
        </div>
      </div>
      {isOpen && (canManage || canApprove) && (
        <div className="flex shrink-0 items-center gap-1.5">
          {canManage && (
            <Button size="xs" variant="outline" leftIcon={<ListChecks className="h-3.5 w-3.5" />}
              disabled={activeKind === 'progress'} onClick={onProgress}>
              Cập nhật tiến trình
            </Button>
          )}
          {canApprove && (
            <Button size="xs" variant="primary" leftIcon={<Stamp className="h-3.5 w-3.5" />}
              disabled={activeKind === 'result'} onClick={onResult}>
              Ghi kết quả
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function FormShell({ title, children, footer }: { title: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="mt-2 space-y-3 rounded-lg border border-sky-200 bg-sky-50/50 p-3 dark:border-sky-900/60 dark:bg-sky-950/20">
      <div className="text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">{title}</div>
      {children}
      <div className="flex items-center justify-end gap-2">{footer}</div>
    </div>
  );
}

function CreateAttemptForm({ applicationId, onDone }: { applicationId: string; onDone: () => void }) {
  const mutation = useCreateVisaAttempt(applicationId);
  const [channel, setChannel] = useState('');
  const [submittedOn, setSubmittedOn] = useState(todayIso());
  const [receipt, setReceipt] = useState('');
  const [notes, setNotes] = useState('');
  const [touched, setTouched] = useState(false);
  const channelError = touched && !channel.trim() ? 'Vui lòng nhập nơi nộp.' : undefined;
  const dateError = touched && !submittedOn ? 'Vui lòng chọn ngày nộp.' : undefined;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!channel.trim() || !submittedOn) return;
    mutation.mutate(
      { submissionChannel: channel.trim(), submittedOn, receiptNumber: blankToNull(receipt), notes: blankToNull(notes) },
      { onSuccess: onDone },
    );
  };

  return (
    <form onSubmit={submit} noValidate>
      <FormShell
        title="Ghi lần nộp visa"
        footer={
          <>
            <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>Huỷ</Button>
            <Button type="submit" variant="primary" loading={mutation.isPending}>Lưu lần nộp</Button>
          </>
        }
      >
        <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-3')}>
          <Input label="Nơi nộp *" placeholder="VD: KVAC Hà Nội" value={channel} maxLength={100}
            onChange={(e) => setChannel(e.target.value)} error={channelError} />
          <DatePicker label="Ngày nộp *" value={submittedOn} maxDate={todayIso()}
            onChange={(v) => setSubmittedOn(v)} error={dateError} />
          <Input label="Số biên nhận" value={receipt} maxLength={50} onChange={(e) => setReceipt(e.target.value)} />
        </div>
        <Textarea label="Ghi chú" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </FormShell>
    </form>
  );
}

function ProgressForm({ applicationId, attempt, onDone }: { applicationId: string; attempt: VisaAttemptDto; onDone: () => void }) {
  const mutation = useUpdateVisaProgress(applicationId);
  const [status, setStatus] = useState<UpdateVisaAttemptProgressPayload['status']>(
    attempt.status === 'SupplementRequested' ? 'Submitted' : 'SupplementRequested',
  );
  const [supplementNote, setSupplementNote] = useState(attempt.supplementNote ?? '');
  const [supplementDueDate, setSupplementDueDate] = useState(attempt.supplementDueDate?.slice(0, 10) ?? '');
  const [interviewOn, setInterviewOn] = useState(attempt.interviewOn?.slice(0, 10) ?? '');
  const [receipt, setReceipt] = useState('');
  const [notes, setNotes] = useState('');
  const [touched, setTouched] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  const errors = {
    note: touched && status === 'SupplementRequested' && !supplementNote.trim() ? 'Vui lòng ghi nội dung cần bổ sung.' : undefined,
    due: touched && status === 'SupplementRequested' && !supplementDueDate ? 'Vui lòng chọn hạn nộp bổ sung.' : undefined,
    interview: touched && status === 'Interview' && !interviewOn ? 'Vui lòng chọn ngày phỏng vấn.' : undefined,
  };

  const send = () =>
    mutation.mutate(
      {
        attemptId: attempt.id,
        payload: {
          status,
          receiptNumber: blankToNull(receipt),
          supplementNote: status === 'SupplementRequested' ? blankToNull(supplementNote) : null,
          supplementDueDate: status === 'SupplementRequested' ? supplementDueDate || null : null,
          interviewOn: status === 'Interview' ? interviewOn || null : null,
          notes: blankToNull(notes),
          rowVersion: attempt.rowVersion ?? '',
        },
      },
      { onSuccess: onDone, onSettled: () => setConfirmWithdraw(false) },
    );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if ((status === 'SupplementRequested' && (!supplementNote.trim() || !supplementDueDate)) || (status === 'Interview' && !interviewOn)) return;
    if (status === 'Withdrawn') {
      setConfirmWithdraw(true);
      return;
    }
    send();
  };

  return (
    <form onSubmit={submit} noValidate>
      <FormShell
        title={`Cập nhật tiến trình lần ${attempt.attemptNo}`}
        footer={
          <>
            <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>Huỷ</Button>
            <Button type="submit" variant={status === 'Withdrawn' ? 'danger' : 'primary'} loading={mutation.isPending && !confirmWithdraw}>
              {status === 'Withdrawn' ? 'Rút lần nộp' : 'Lưu tiến trình'}
            </Button>
          </>
        }
      >
        <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-3')}>
          <CustomSelect label="Tiến trình *" value={status} options={PROGRESS_OPTIONS}
            onChange={(v) => setStatus(v as UpdateVisaAttemptProgressPayload['status'])} />
          {status === 'SupplementRequested' && (
            <DatePicker label="Hạn nộp bổ sung *" value={supplementDueDate} minDate={attempt.submittedOn}
              onChange={(v) => setSupplementDueDate(v)} error={errors.due} />
          )}
          {status === 'Interview' && (
            <DatePicker label="Ngày phỏng vấn *" value={interviewOn} minDate={attempt.submittedOn}
              onChange={(v) => setInterviewOn(v)} error={errors.interview} />
          )}
          {!attempt.receiptNumber && (
            <Input label="Số biên nhận" value={receipt} maxLength={50} onChange={(e) => setReceipt(e.target.value)} />
          )}
        </div>
        {status === 'SupplementRequested' && (
          <Textarea label="Nội dung cần bổ sung *" rows={2} maxLength={1000} value={supplementNote}
            onChange={(e) => setSupplementNote(e.target.value)} error={errors.note} />
        )}
        <Textarea label="Ghi chú" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </FormShell>
      <ConfirmDialog
        open={confirmWithdraw}
        onOpenChange={setConfirmWithdraw}
        title={`Rút lần nộp visa thứ ${attempt.attemptNo}?`}
        message="Lần nộp sẽ đóng ở trạng thái Đã rút và không sửa được nữa. Lịch sử vẫn được giữ; có thể ghi lần nộp mới sau đó."
        confirmLabel="Rút lần nộp"
        variant="danger"
        loading={mutation.isPending}
        onConfirm={send}
      />
    </form>
  );
}

function ResultForm({ applicationId, attempt, onDone }: { applicationId: string; attempt: VisaAttemptDto; onDone: () => void }) {
  const mutation = useRecordVisaResult(applicationId);
  const [status, setStatus] = useState<'Granted' | 'Refused'>('Granted');
  const [resultOn, setResultOn] = useState(todayIso());
  const [source, setSource] = useState('');
  const [notes, setNotes] = useState('');
  const [touched, setTouched] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const sourceError = touched && !source.trim() ? 'Vui lòng ghi nguồn kết quả.' : undefined;
  const dateError = touched && !resultOn ? 'Vui lòng chọn ngày có kết quả.' : undefined;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!source.trim() || !resultOn) return;
    setConfirming(true);
  };

  const send = () =>
    mutation.mutate(
      {
        attemptId: attempt.id,
        payload: { status, resultOn, resultSource: source.trim(), notes: blankToNull(notes), rowVersion: attempt.rowVersion ?? '' },
      },
      { onSuccess: onDone, onSettled: () => setConfirming(false) },
    );

  return (
    <form onSubmit={submit} noValidate>
      <FormShell
        title={`Ghi kết quả lần ${attempt.attemptNo}`}
        footer={
          <>
            <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>Huỷ</Button>
            <Button type="submit" variant="primary">Ghi kết quả</Button>
          </>
        }
      >
        <div className={cn(FORM_GRID, 'grid-cols-1 sm:grid-cols-3')}>
          <CustomSelect label="Kết quả *" value={status} options={RESULT_OPTIONS}
            onChange={(v) => setStatus(v as 'Granted' | 'Refused')} />
          <DatePicker label="Ngày có kết quả *" value={resultOn} minDate={attempt.submittedOn} maxDate={todayIso()}
            onChange={(v) => setResultOn(v)} error={dateError} />
          <Input label="Nguồn kết quả *" placeholder="VD: Tra cứu KVAC" value={source} maxLength={200}
            onChange={(e) => setSource(e.target.value)} error={sourceError} />
        </div>
        <Textarea label="Ghi chú" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </FormShell>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={status === 'Granted' ? 'Ghi kết quả Đậu visa?' : 'Ghi kết quả Trượt visa?'}
        message="Kết quả là chính thức: lần nộp sẽ đóng và không sửa được nữa. Kết quả visa trên hồ sơ học viên được cập nhật theo."
        confirmLabel={status === 'Granted' ? 'Ghi Đậu visa' : 'Ghi Trượt visa'}
        variant={status === 'Granted' ? 'primary' : 'danger'}
        loading={mutation.isPending}
        onConfirm={send}
      />
    </form>
  );
}
