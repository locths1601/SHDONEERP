import React, { useEffect, useState } from 'react';
import { BellRing, CalendarPlus, CheckCircle2, ShieldOff } from 'lucide-react';
import { Button, DatePicker, Modal, SideDrawer, StatusBadge, Textarea } from '@/components/common';
import { formatUtcDateTime } from '@/lib/utils';
import { dmy, todayIso } from '../api';
import { EXIT_STATUS, exitInterviewService, useExitInterview, useExitMutation } from '../exitInterviewApi';
import { ExitAnswersView } from './ExitQuestionForm';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { ContactQuickButton } from '@/features/hrm-shared/EmployeeNameTag';

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex gap-3 border-b border-slate-100 py-1.5 text-sm last:border-0 dark:border-slate-800">
    <span className="w-40 shrink-0 text-slate-500">{label}</span>
    <span className="min-w-0 text-slate-900 dark:text-slate-100">{children}</span>
  </div>
);

type Dialog = null | 'extend' | 'waive' | 'complete';

/**
 * Chi tiết phiếu phỏng vấn nghỉ việc (HR): câu trả lời theo ảnh chụp câu hỏi, nhận xét nội bộ (nhân viên không thấy),
 * nhắc điền, gia hạn, miễn, hoàn tất (khóa câu trả lời). Quản lý trực tiếp không có quyền mở màn này.
 */
export const ExitInterviewDrawer: React.FC<{ id: string | null; onClose: () => void }> = ({ id, onClose }) => {
  const { data: d, isLoading, isError, error, refetch } = useExitInterview(id);
  const [note, setNote] = useState('');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [dueDate, setDueDate] = useState('');
  const [waiveReason, setWaiveReason] = useState('');
  const [tried, setTried] = useState(false);
  useEffect(() => {
    setNote(d?.hrNote ?? '');
    setDialog(null);
    setTried(false);
    setWaiveReason('');
    setDueDate(d ? (d.dueDate.slice(0, 10) < todayIso() ? todayIso() : d.dueDate.slice(0, 10)) : '');
  }, [d?.id, d?.rowVersionBase64]); // eslint-disable-line react-hooks/exhaustive-deps

  const rv = d?.rowVersionBase64;
  const remind = useExitMutation(() => exitInterviewService.remind(d!.id), 'Đã gửi email nhắc nhân viên.');
  const extend = useExitMutation(() => exitInterviewService.extend(d!.id, { dueDate, rowVersionBase64: rv }), 'Đã gia hạn và báo nhân viên.');
  const waive = useExitMutation(() => exitInterviewService.waive(d!.id, { reason: waiveReason.trim(), rowVersionBase64: rv }), 'Đã miễn phỏng vấn nghỉ việc.');
  const complete = useExitMutation(() => exitInterviewService.complete(d!.id, { note: note.trim() || undefined, rowVersionBase64: rv }),
    'Đã hoàn tất — câu trả lời được khóa.');
  const saveNote = useExitMutation(() => exitInterviewService.saveNote(d!.id, { note: note.trim() || undefined, rowVersionBase64: rv }), 'Đã lưu nhận xét nội bộ.');
  const status = d ? EXIT_STATUS[d.status] : null;
  const hasAnswers = d && (d.status === 'Submitted' || d.status === 'Completed') && d.questions.length > 0;

  return (
    <SideDrawer isOpen={Boolean(id)} onClose={onClose}
      isDirty={Boolean(d && (note.trim() || '') !== (d.hrNote ?? ''))}
      title={d ? `Phỏng vấn nghỉ việc — ${d.employeeName}` : 'Phiếu phỏng vấn nghỉ việc'}
      subtitle={d ? (
        <span className="inline-flex items-center gap-1">
          {[d.employeeCode, d.jobTitle, d.department].filter(Boolean).join(' · ')}
          <ContactQuickButton contactRef={{ employeeId: d.employeeId }} name={d.employeeName} />
        </span>
      ) : undefined}
      footer={d && (d.canRemind || d.canExtend || d.canWaive || d.canComplete) ? (
        <div className="flex w-full flex-wrap justify-end gap-2">
          {d.canRemind && (
            <Button variant="outline" className="gap-1" isLoading={remind.isPending} onClick={() => remind.mutate(undefined)}
              disabled={d.accountLocked} title={d.accountLocked ? 'Tài khoản đã khóa — nhân viên không đăng nhập được' : undefined}>
              <BellRing className="h-4 w-4" />Nhắc điền
            </Button>
          )}
          {d.canExtend && <Button variant="outline" className="gap-1" onClick={() => setDialog('extend')}><CalendarPlus className="h-4 w-4" />Gia hạn</Button>}
          {d.canWaive && (
            <Button variant="outline" className="gap-1 border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-800/70 dark:text-rose-300 dark:hover:bg-rose-950/40" onClick={() => { setTried(false); setDialog('waive'); }}>
              <ShieldOff className="h-4 w-4" />Miễn phỏng vấn
            </Button>
          )}
          {d.canComplete && <Button className="gap-1" onClick={() => setDialog('complete')}><CheckCircle2 className="h-4 w-4" />Hoàn tất</Button>}
        </div>
      ) : undefined}>
      {isLoading ? (
        <BlockSkeleton />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} />
      ) : d && status ? (
        <div className="space-y-5">
          <section>
            <Fact label="Trạng thái"><StatusBadge status={d.status} label={status.label} tone={status.tone} /></Fact>
            <Fact label="Số hồ sơ nghỉ việc"><span className="font-mono">{d.caseNumber}</span></Fact>
            <Fact label="Pháp nhân">{d.legalEntityName}</Fact>
            <Fact label="Lý do nghỉ việc">{d.reasonGroupName ? `${d.reasonGroupName} · ` : ''}{d.reasonName}</Fact>
            <Fact label="Ngày làm việc cuối">{dmy(d.lastDay)}</Fact>
            <Fact label="Hạn điền">
              <span className={d.isOverdue ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}>{dmy(d.dueDate)}{d.isOverdue ? ' — quá hạn' : ''}</span>
            </Fact>
            <Fact label="Mẫu phỏng vấn">{d.templateName ? `${d.templateName}${d.formVersionNo ? ` · phiên bản ${d.formVersionNo}` : ''}` : 'Chưa có mẫu áp dụng'}</Fact>
            <Fact label="Đã gửi phiếu">{d.invitedAtUtc ? formatUtcDateTime(d.invitedAtUtc) : '—'}</Fact>
            <Fact label="Đã nhắc">{d.reminderCount > 0 ? `${d.reminderCount} lần · gần nhất ${formatUtcDateTime(d.lastRemindedAtUtc)}` : 'Chưa nhắc'}</Fact>
            {d.submittedAtUtc && <Fact label="Nhân viên gửi lúc">{formatUtcDateTime(d.submittedAtUtc)}</Fact>}
            <Fact label="Tài khoản nhân viên">{!d.hasUserAccount ? 'Không có tài khoản — không tự điền được' : d.accountLocked ? 'Đã khóa — không đăng nhập được' : 'Đang hoạt động'}</Fact>
            {d.declineReason && <Fact label="Lý do từ chối">{d.declineReason}</Fact>}
            {d.waiveReason && <Fact label={d.status === 'Cancelled' ? 'Lý do hủy' : 'Lý do miễn'}>{d.waiveReason}</Fact>}
            {d.closedAtUtc && <Fact label="Kết thúc">{formatUtcDateTime(d.closedAtUtc)}{d.closedByName ? ` · ${d.closedByName}` : ''}</Fact>}
          </section>

          {d.questions.length === 0 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              Chưa có mẫu phỏng vấn áp dụng cho hồ sơ này khi phát phiếu — hãy thiết lập mẫu hoặc miễn phỏng vấn.
            </p>
          )}

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Câu trả lời của nhân viên</h3>
            {hasAnswers ? <ExitAnswersView questions={d.questions} answers={d.answers} /> : (
              <p className="text-sm text-slate-500">{d.status === 'Pending' ? 'Nhân viên chưa gửi phiếu.' : 'Không có câu trả lời.'}</p>
            )}
          </section>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Nhận xét nội bộ (nhân viên không thấy)</h3>
            <Textarea rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} disabled={!d.canEditNote}
              placeholder={d.canEditNote ? 'Ghi chú của Phòng Nhân sự: rủi ro, đề xuất cải thiện…' : 'Chưa có nhận xét.'} />
            {d.canEditNote && (
              <div className="mt-2 flex justify-end">
                <Button variant="outline" size="sm" isLoading={saveNote.isPending} disabled={(note.trim() || '') === (d.hrNote ?? '')}
                  onClick={() => saveNote.mutate(undefined)}>Lưu nhận xét</Button>
              </div>
            )}
          </section>
        </div>
      ) : null}

      <Modal isOpen={dialog === 'extend'} onClose={() => setDialog(null)} title="Gia hạn điền phiếu" size="sm"
        footer={<div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDialog(null)}>Hủy</Button>
          <Button isLoading={extend.isPending} disabled={!dueDate || dueDate < todayIso()}
            onClick={() => extend.mutate(undefined, { onSuccess: () => setDialog(null) })}>Gia hạn</Button>
        </div>}>
        <DatePicker label="Hạn điền mới" required value={dueDate} onChange={(v) => setDueDate(v || '')}
          error={dueDate && dueDate < todayIso() ? 'Hạn mới không thể trước hôm nay.' : undefined} />
        {d?.accountLocked && <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">Tài khoản nhân viên đã khóa — gia hạn không giúp nhân viên tự điền được.</p>}
      </Modal>

      <Modal isOpen={dialog === 'waive'} onClose={() => setDialog(null)} title="Miễn phỏng vấn nghỉ việc" size="md"
        isDirty={Boolean(waiveReason.trim())}
        footer={<div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDialog(null)}>Đóng</Button>
          <Button variant="danger" isLoading={waive.isPending} onClick={() => {
            setTried(true);
            if (!waiveReason.trim()) return;
            waive.mutate(undefined, { onSuccess: () => setDialog(null) });
          }}>Miễn phỏng vấn</Button>
        </div>}>
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
          Phiếu sẽ đóng, nhân viên không điền được nữa. Nếu nhân viên đã qua ngày làm việc cuối, hồ sơ nghỉ việc được đóng luôn.
        </p>
        <Textarea label="Lý do miễn" required rows={3} maxLength={500} value={waiveReason} onChange={(e) => setWaiveReason(e.target.value)}
          error={tried && !waiveReason.trim() ? 'Hãy ghi lý do miễn phỏng vấn.' : undefined} />
      </Modal>

      <Modal isOpen={dialog === 'complete'} onClose={() => setDialog(null)} title="Hoàn tất phỏng vấn nghỉ việc" size="md"
        footer={<div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDialog(null)}>Hủy</Button>
          <Button isLoading={complete.isPending} onClick={() => complete.mutate(undefined, { onSuccess: () => setDialog(null) })}>Hoàn tất</Button>
        </div>}>
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
          Câu trả lời sẽ được khóa; nhân viên không sửa và không xem lại được nữa.
        </p>
        <Textarea label="Nhận xét nội bộ (không bắt buộc)" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>
    </SideDrawer>
  );
};
