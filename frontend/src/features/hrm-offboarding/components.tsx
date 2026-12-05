import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Circle, CircleDashed, FileText, MinusCircle, UserCog, XCircle } from 'lucide-react';
import { Button, ChoiceButtons, ConfirmDialog, CustomSelect, DatePicker, Modal, SideDrawer, StatusBadge, Textarea, type SelectOption } from '@/components/common';
import { apiClient } from '@/lib/apiClient';
import { formatUtcDateTime } from '@/lib/utils';
import {
  CASE_STATUS, CHANNEL_LABELS, LOCK_MODE_LABELS, TASK_STATUS, daysBetween, dmy, offboardingService, openOffboardingLetter, useOffboardingCase, useOffboardingMutation,
  type AccountLockMode, type ApprovalTaskItem, type OffboardingCase, type OffboardingStatus, type ReasonOption, type ResolvedStep,
} from './api';
import { Link } from 'react-router-dom';
import { EXIT_STATUS, type ExitInterviewStatus } from './exitInterviewApi';
import { Can } from '@/components/common/AuthGuards';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { OffboardingProgress } from './OffboardingProgress';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';

export const CaseStatusPill: React.FC<{ status: OffboardingStatus }> = ({ status }) => {
  const s = CASE_STATUS[status];
  return <StatusBadge status={status} label={s?.label ?? status} tone={s?.tone ?? 'neutral'} size="sm" />;
};

/** Lý do nghỉ → options CustomSelect, gom theo nhóm (giữ thứ tự nhóm xuất hiện đầu tiên). */
export function reasonOptions(reasons: ReasonOption[]): SelectOption[] {
  const map = new Map<string, ReasonOption[]>();
  for (const r of reasons) map.set(r.groupName, [...(map.get(r.groupName) ?? []), r]);
  return [...map.entries()].flatMap(([group, items]) => items.map((r) => ({ value: r.id, label: r.name, group })));
}

/** Danh sách lý do nghỉ, gom theo nhóm (Tự nguyện / Không tự nguyện / Khách quan). */
export const ReasonSelect: React.FC<{
  reasons: ReasonOption[]; value: string; onChange: (id: string) => void; error?: string; id?: string;
}> = ({ reasons, value, onChange, error, id = 'offboarding-reason' }) => {
  const options = useMemo(() => reasonOptions(reasons), [reasons]);
  return (
    <CustomSelect id={id} label="Lý do nghỉ việc" required searchable={options.length > 8} value={value}
      onChange={(v) => onChange(v || '')} placeholder="— Chọn lý do —" options={options} error={error} />
  );
};

/** HR chọn thời điểm khóa tài khoản — PO: không có mặc định, chọn mỗi lần. */
export const LockModeChoice: React.FC<{
  value: AccountLockMode | ''; onChange: (v: AccountLockMode) => void; exitInterviewRequired: boolean; error?: string;
}> = ({ value, onChange, exitInterviewRequired, error }) => (
  <div>
    <ChoiceButtons<AccountLockMode> label="Khóa tài khoản đăng nhập" required value={value} onChange={onChange} error={error}
      options={[{ value: 'AtLastDay', label: LOCK_MODE_LABELS.AtLastDay }, { value: 'Immediate', label: LOCK_MODE_LABELS.Immediate }]} />
    {value === 'Immediate' && exitInterviewRequired && (
      <p className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
        Hồ sơ cần phỏng vấn nghỉ việc — khóa ngay thì nhân viên sẽ không tự điền được phiếu trên hệ thống.
      </p>
    )}
  </div>
);

const TaskIcon: React.FC<{ status: ApprovalTaskItem['status'] }> = ({ status }) => {
  const cls = 'h-4 w-4 shrink-0';
  if (status === 'Approved') return <CheckCircle2 className={`${cls} text-emerald-600`} />;
  if (status === 'Rejected') return <XCircle className={`${cls} text-rose-600`} />;
  if (status === 'Pending') return <Circle className={`${cls} text-amber-500`} />;
  if (status === 'Skipped' || status === 'Cancelled') return <MinusCircle className={`${cls} text-slate-300`} />;
  return <CircleDashed className={`${cls} text-slate-300`} />;
};

/** Các bước duyệt của một đơn (đã giải người duyệt). */
export const ApprovalSteps: React.FC<{ steps: ApprovalTaskItem[]; onReassign?: (step: ApprovalTaskItem) => void }> = ({ steps, onReassign }) => (
  <ol className="space-y-2">
    {steps.map((s) => (
      <li key={s.id} className="flex gap-2 text-sm">
        <TaskIcon status={s.status} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium text-slate-900 dark:text-slate-100">{s.stepNo}. {s.stepName}</span>
            {s.approverUserId && s.approverDisplay
              ? <EmployeeNameTag userId={s.approverUserId} name={s.approverDisplay} nameClassName="font-normal text-slate-600 dark:text-slate-300" />
              : <span className="text-slate-600 dark:text-slate-300">{s.approverDisplay}</span>}
            <StatusBadge status={s.status} label={TASK_STATUS[s.status]?.label ?? s.status} tone={TASK_STATUS[s.status]?.tone ?? 'neutral'} size="sm" />
            {onReassign && (s.status === 'Pending' || s.status === 'Waiting') && (
              <button type="button" onClick={() => onReassign(s)} className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline">
                <UserCog className="h-3.5 w-3.5" />Đổi người duyệt
              </button>
            )}
          </div>
          {s.decidedAtUtc && s.status !== 'Skipped' && (
            <p className="flex flex-wrap items-center gap-x-1 text-xs text-slate-500">
              {s.decidedByName && (s.decidedByUserId
                ? <EmployeeNameTag userId={s.decidedByUserId} name={s.decidedByName} nameClassName="font-normal text-slate-500" />
                : s.decidedByName)}
              <span>· {formatUtcDateTime(s.decidedAtUtc)}</span>
            </p>
          )}
          {s.status === 'Pending' && s.dueAtUtc && <p className="text-xs text-slate-500">Hạn xử lý {dmy(s.dueAtUtc)}</p>}
          {s.comment && <p className="mt-0.5 rounded bg-slate-50 px-2 py-1 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">"{s.comment}"</p>}
          {s.note && <p className="text-xs text-slate-500">{s.note}</p>}
        </div>
      </li>
    ))}
  </ol>
);

/** Xem trước người duyệt (trước khi gửi đơn). */
export const ApprovalPreview: React.FC<{ steps: ResolvedStep[] }> = ({ steps }) => (
  <ol className="space-y-1 text-sm">
    {steps.map((s) => (
      <li key={s.stepNo} className={s.skipped ? 'text-slate-400 line-through decoration-slate-300' : 'text-slate-700 dark:text-slate-200'}>
        {s.stepNo}. <span className="font-medium">{s.stepName}</span>:{' '}
        {s.approverUserId && !s.skipped
          ? <EmployeeNameTag userId={s.approverUserId} name={s.approverDisplay} nameClassName="font-normal" />
          : s.approverDisplay}
        {s.note && <span className="ml-1 text-xs text-slate-500 no-underline">({s.note})</span>}
      </li>
    ))}
  </ol>
);

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm last:border-0 dark:border-slate-800">
    <span className="text-slate-500">{label}</span>
    <span className="text-right font-medium text-slate-900 dark:text-slate-100">{children}</span>
  </div>
);

/** Thông tin hồ sơ nghỉ việc (chỉ đọc). */
export const CaseFacts: React.FC<{ c: OffboardingCase }> = ({ c }) => (
  <div>
    <Fact label="Số hồ sơ"><span className="font-mono">{c.caseNumber}</span></Fact>
    <Fact label="Trạng thái"><CaseStatusPill status={c.status} /></Fact>
    <Fact label="Kênh tạo">{CHANNEL_LABELS[c.channel] ?? c.channel}</Fact>
    <Fact label="Ngày nộp đơn">{dmy(c.submittedDate)}</Fact>
    <Fact label="Ngày làm việc cuối đề xuất">{dmy(c.requestedLastDay)}</Fact>
    {c.approvedLastDay && c.approvedLastDay !== c.requestedLastDay && <Fact label="Ngày làm việc cuối được duyệt">{dmy(c.approvedLastDay)}</Fact>}
    <Fact label="Thời gian báo trước">{c.noticeDays} ngày</Fact>
    <Fact label="Lý do">{c.reasonGroupName} · {c.reasonName}</Fact>
    {c.reasonNote && <Fact label="Ghi chú">{c.reasonNote}</Fact>}
    <Fact label="Được tái tuyển dụng">{c.rehireEligible ? 'Có' : 'Không'}</Fact>
    <Fact label="Phỏng vấn nghỉ việc">
      {c.exitInterviewRequired ? 'Có' : `Không${c.exitInterviewWaiverReason ? ` — ${c.exitInterviewWaiverReason}` : ''}`}
      {c.exitInterviewId && c.exitInterviewStatus && (
        <ExitInterviewLink id={c.exitInterviewId} status={c.exitInterviewStatus} dueDate={c.exitInterviewDueDate} />
      )}
    </Fact>
    {c.accountLockMode && c.accountLockMode !== 'None' && (
      <Fact label="Khóa tài khoản">{LOCK_MODE_LABELS[c.accountLockMode]}{c.accountLockedAtUtc ? ` · đã khóa ${formatUtcDateTime(c.accountLockedAtUtc)}` : ''}</Fact>
    )}
    {c.letterFileName && (
      <Fact label="Đơn đính kèm">
        <button type="button" className="inline-flex items-center gap-1 text-blue-600 hover:underline" onClick={() => void downloadLetter(c)}>
          <FileText className="h-3.5 w-3.5" />{c.letterFileName}
        </button>
      </Fact>
    )}
    {c.decisionComment && <Fact label="Ý kiến khi duyệt / từ chối">{c.decisionComment}</Fact>}
    {c.cancelReason && <Fact label="Lý do rút / hủy">{c.cancelReason}</Fact>}
  </div>
);

/** Trạng thái phiếu phỏng vấn + liên kết sang màn HR (chỉ hiện liên kết khi có quyền xem kết quả). */
const ExitInterviewLink: React.FC<{ id: string; status: string; dueDate?: string | null }> = ({ id, status, dueDate }) => {
  const st = EXIT_STATUS[status as ExitInterviewStatus];
  if (!st) return null;
  return (
    <span className="ml-2 inline-flex flex-wrap items-center gap-1.5">
      <StatusBadge status={status} label={st.label} tone={st.tone} size="sm" />
      {dueDate && status === 'Pending' && <span className="text-xs text-slate-500">hạn {dmy(dueDate)}</span>}
      <Can permission="hrm.exit_interview.view">
        <Link to={`/hrm/exit-interviews?id=${id}`} className="text-xs text-blue-600 hover:underline">Mở phiếu</Link>
      </Can>
    </span>
  );
};

/** Mở đơn đính kèm (giữ tên export cũ cho các màn đang import). Lỗi được báo bằng toast. */
export async function downloadLetter(c: OffboardingCase) {
  await openOffboardingLetter(c);
}

/** Ngăn chi tiết hồ sơ nghỉ việc + khu vực duyệt / từ chối (khi người đang xem là người duyệt của bước đang chờ). */
export const OffboardingCaseDrawer: React.FC<{ caseId: string | null; onClose: () => void }> = ({ caseId, onClose }) => {
  const { data: c, isLoading, isError, error, refetch } = useOffboardingCase(caseId);
  const [comment, setComment] = useState('');
  const [lastDay, setLastDay] = useState('');
  const [lockMode, setLockMode] = useState<AccountLockMode | ''>('');
  const [rehire, setRehire] = useState<'yes' | 'no'>('yes');
  const [exitRequired, setExitRequired] = useState<'yes' | 'no'>('yes');
  const [waiver, setWaiver] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [rejectTried, setRejectTried] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelTried, setCancelTried] = useState(false);
  const [reassignStep, setReassignStep] = useState<ApprovalTaskItem | null>(null);
  const [reassignUser, setReassignUser] = useState('');

  useEffect(() => {
    if (!c) return;
    setComment('');
    setLastDay((c.approvedLastDay ?? c.requestedLastDay).slice(0, 10));
    setLockMode('');
    setRehire(c.rehireEligible ? 'yes' : 'no');
    setExitRequired(c.exitInterviewRequired ? 'yes' : 'no');
    setWaiver('');
    setShowErrors(false);
    setRejectTried(false);
    setCancelOpen(false);
    setCancelReason('');
    setCancelTried(false);
    setReassignStep(null);
  }, [c?.id, c?.rowVersionBase64]); // eslint-disable-line react-hooks/exhaustive-deps

  const approve = useOffboardingMutation(
    () => offboardingService.approve(c!.id, {
      comment: comment.trim() || undefined,
      ...(c!.canAdjustOutcome ? {
        approvedLastDay: lastDay, accountLockMode: c!.hasUserAccount ? (lockMode || undefined) : undefined,
        rehireEligible: rehire === 'yes', exitInterviewRequired: exitRequired === 'yes',
        exitInterviewWaiverReason: exitRequired === 'no' ? waiver.trim() : undefined,
      } : {}),
      rowVersionBase64: c!.rowVersionBase64,
    }),
    (r) => (r.status === 'Recorded' || r.status === 'Left' ? 'Đã duyệt xong — nghỉ việc đã được ghi nhận vào hồ sơ.' : 'Đã duyệt, đơn chuyển sang bước tiếp theo.'),
  );
  const reject = useOffboardingMutation(
    () => offboardingService.reject(c!.id, { comment: comment.trim(), rowVersionBase64: c!.rowVersionBase64 }),
    'Đã từ chối đơn nghỉ việc.',
  );

  const cancel = useOffboardingMutation(
    () => offboardingService.cancel(c!.id, { reason: cancelReason.trim(), rowVersionBase64: c!.rowVersionBase64 }),
    'Đã hủy nghỉ việc — nhân sự tiếp tục làm việc.',
  );
  const reassign = useOffboardingMutation(
    () => offboardingService.reassign(c!.id, { taskId: reassignStep!.id, userId: reassignUser }),
    'Đã đổi người duyệt.',
  );
  const { data: people = [] } = useQuery({
    queryKey: ['hrm-employees-lookup', 'reassign'],
    queryFn: async () => (await apiClient.get<Array<{ id: string; fullName: string; employeeCode: string; userId?: string | null }>>('/hrm/employees/lookup')) || [],
    enabled: Boolean(reassignStep),
  });
  const userOptions = people.filter((p) => p.userId && p.id !== c?.employeeId)
    .map((p) => ({ value: p.userId!, label: p.fullName, sublabel: p.employeeCode }));

  const isFinalStep = Boolean(c && c.steps.filter((s) => s.status === 'Waiting').length === 0);
  const errors: Record<string, string> = {};
  if (c?.canAdjustOutcome) {
    if (!lastDay) errors.lastDay = 'Chọn ngày làm việc cuối.';
    if (isFinalStep && c.hasUserAccount && !lockMode) errors.lockMode = 'Chọn thời điểm khóa tài khoản.';
    if (exitRequired === 'no' && c.exitInterviewRequired && !waiver.trim()) errors.waiver = 'Ghi lý do miễn phỏng vấn.';
  }

  const onApprove = () => {
    setShowErrors(true);
    if (Object.keys(errors).length) return;
    approve.mutate(undefined, { onSuccess: onClose });
  };
  const onReject = () => {
    setRejectTried(true);
    if (!comment.trim()) return;
    reject.mutate(undefined, { onSuccess: onClose });
  };

  return (
    <SideDrawer isOpen={Boolean(caseId)} onClose={onClose}
      title={c ? `Nghỉ việc — ${c.employeeName}` : 'Hồ sơ nghỉ việc'}
      subtitle={c ? `${c.employeeCode} · ${c.positionName ?? ''} · ${c.department ?? ''}` : undefined}
      footer={c?.canCancel && !c.canDecide ? (
        <div className="flex w-full justify-end">
          <Button variant="outline" className="border-rose-300 text-rose-700 hover:bg-rose-50" onClick={() => setCancelOpen(true)}>
            Hủy nghỉ việc
          </Button>
        </div>
      ) : c?.canDecide ? (
        <div className="flex w-full justify-end gap-2">
          <Button variant="outline" className="border-rose-300 text-rose-700 hover:bg-rose-50" isLoading={reject.isPending} onClick={onReject}>
            Không duyệt
          </Button>
          <Button isLoading={approve.isPending} onClick={onApprove}>
            {isFinalStep ? 'Duyệt & ghi nhận nghỉ việc' : 'Duyệt'}
          </Button>
        </div>
      ) : undefined}>
      {isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không mở được hồ sơ nghỉ việc" compact />
      ) : isLoading || !c ? (
        <BlockSkeleton />
      ) : (
        <div className="space-y-5 p-1">
          <OffboardingProgress c={c} className="rounded-xl bg-slate-50 px-2 py-3 dark:bg-slate-800/40" />
          <section>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Người nghỉ</h3>
            <Fact label="Nhân viên"><EmployeeNameTag employeeId={c.employeeId} name={c.employeeName} code={c.employeeCode} to={`/hrm/employees/${c.employeeId}`} /></Fact>
            <Fact label="Pháp nhân">{c.legalEntityName}</Fact>
            <Fact label="Quản lý trực tiếp">{c.managerName && c.managerEmployeeId
              ? <EmployeeNameTag employeeId={c.managerEmployeeId} name={c.managerName} code={c.managerEmployeeCode} />
              : (c.managerName ?? '—')}</Fact>
            <Fact label="Ngày vào làm">{dmy(c.joinedDate)}</Fact>
            <Fact label="Hợp đồng hiện tại">{c.currentContractTypeName ? `${c.currentContractTypeName}${c.currentContractTo ? ` · đến ${dmy(c.currentContractTo)}` : ''}` : '—'}</Fact>
          </section>
          <section>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Đơn nghỉ việc</h3>
            <CaseFacts c={c} />
          </section>
          {c.steps.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Các bước duyệt</h3>
              <ApprovalSteps steps={c.steps} onReassign={c.canReassign ? (s) => { setReassignUser(''); setReassignStep(s); } : undefined} />
            </section>
          )}
          {c.canDecide && (
            <section className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3 dark:border-blue-900 dark:bg-blue-950/20">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Ý kiến của bạn</h3>
              {c.canAdjustOutcome && (
                <>
                  <DatePicker label="Ngày làm việc cuối được duyệt" required value={lastDay} onChange={(v) => setLastDay(v || '')}
                    error={showErrors ? errors.lastDay : undefined}
                    helperText={lastDay ? `Báo trước ${daysBetween(c.submittedDate, lastDay)} ngày kể từ ngày nộp đơn` : undefined} />
                  {isFinalStep && c.hasUserAccount && (
                    <LockModeChoice value={lockMode} onChange={setLockMode} exitInterviewRequired={exitRequired === 'yes'}
                      error={showErrors ? errors.lockMode : undefined} />
                  )}
                  <ChoiceButtons<'yes' | 'no'> label="Được tái tuyển dụng" value={rehire} onChange={setRehire}
                    options={[{ value: 'yes', label: 'Có' }, { value: 'no', label: 'Không' }]} />
                  <ChoiceButtons<'yes' | 'no'> label="Phỏng vấn nghỉ việc" value={exitRequired} onChange={setExitRequired}
                    options={[{ value: 'yes', label: 'Cần' }, { value: 'no', label: 'Miễn' }]} />
                  {exitRequired === 'no' && c.exitInterviewRequired && (
                    <Textarea label="Lý do miễn phỏng vấn" required rows={2} value={waiver}
                      onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setWaiver(e.target.value)}
                      error={showErrors ? errors.waiver : undefined} />
                  )}
                </>
              )}
              <Textarea label="Ý kiến" rows={3} value={comment} placeholder="Bắt buộc khi không duyệt"
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setComment(e.target.value)}
                error={rejectTried && !comment.trim() ? 'Ghi lý do không duyệt.' : undefined} />
            </section>
          )}
        </div>
      )}

      {/* Không truyền onOpenChange: khi bấm xác nhận mà thiếu lý do, hộp thoại (controlled) vẫn mở để hiện lỗi;
          chỉ đóng khi bấm "Đóng"/Esc (onClose) hoặc khi hủy thành công. */}
      <ConfirmDialog open={cancelOpen} onClose={() => { if (!cancel.isPending) setCancelOpen(false); }}
        variant="danger" title={c ? `Hủy nghỉ việc của ${c.employeeName}?` : 'Hủy nghỉ việc?'}
        confirmLabel="Hủy nghỉ việc" cancelLabel="Đóng" isLoading={cancel.isPending}
        onConfirm={() => { setCancelTried(true); if (cancelReason.trim()) cancel.mutate(undefined, { onSuccess: () => setCancelOpen(false) }); }}
        description={
          <div className="space-y-3">
            <p>Hồ sơ <span className="font-mono">{c?.caseNumber}</span> sẽ bị hủy. Nhân sự tiếp tục làm việc: phân công, hợp đồng, gói lương và tài khoản đăng nhập được trả lại như trước khi ghi nhận nghỉ việc.</p>
            {c && c.voidedActionCount > 0 && (
              <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
                {c.voidedActionCount} quyết định nhân sự đã tự hủy khi ghi nhận nghỉ việc sẽ <b>không</b> được khôi phục — hãy lập lại nếu cần.
              </p>
            )}
            <Textarea label="Lý do hủy" required rows={2} value={cancelReason}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setCancelReason(e.target.value)}
              error={cancelTried && !cancelReason.trim() ? 'Ghi lý do hủy nghỉ việc.' : undefined} />
          </div>
        } />

      <Modal isOpen={Boolean(reassignStep)} onClose={() => setReassignStep(null)} title={`Đổi người duyệt — ${reassignStep?.stepName ?? ''}`} size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReassignStep(null)}>Hủy</Button>
            <Button disabled={!reassignUser} isLoading={reassign.isPending}
              onClick={() => reassign.mutate(undefined, { onSuccess: () => setReassignStep(null) })}>
              Giao cho người này
            </Button>
          </div>
        }>
        <div className="space-y-2 text-sm">
          <p className="text-slate-600 dark:text-slate-300">Hiện tại: {reassignStep?.approverDisplay ?? '—'}</p>
          <CustomSelect searchable modal label="Người duyệt mới" value={reassignUser} onChange={setReassignUser}
            placeholder="Chọn nhân sự có tài khoản đăng nhập" options={userOptions} />
        </div>
      </Modal>
    </SideDrawer>
  );
};
