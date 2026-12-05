import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Lock, MessageSquareQuote, ShieldCheck } from 'lucide-react';
import { Button, EmptyState, Modal, PageContainer, StatusBadge, Textarea } from '@/components/common';
import { dmy, todayIso, daysBetween } from '../api';
import {
  EXIT_STATUS, exitInterviewService, missingRequired, useExitMutation, useMyExitInterviews,
  type AnswerValue, type MyExitInterview,
} from '../exitInterviewApi';
import { ExitQuestionField } from '../exit/ExitQuestionForm';
import { hrmDateTime } from '@/lib/hrmFormat';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';

/**
 * Của tôi → Phiếu phỏng vấn nghỉ việc (E5.3, PO: chỉ nhân viên tự điền trên web).
 * Sửa / gửi lại được tới khi Phòng Nhân sự hoàn tất hoặc quá hạn; có thể từ chối trả lời.
 */
export const MyExitInterviewPage: React.FC = () => {
  const { data = [], isLoading, isError, error, refetch } = useMyExitInterviews();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const current = useMemo(() => data.find((d) => d.id === selectedId) ?? data.find((d) => d.canRespond) ?? data[0], [data, selectedId]);

  return (
    <PageContainer compact title="Phiếu phỏng vấn nghỉ việc" subtitle="Chia sẻ của bạn giúp công ty làm tốt hơn — chỉ Phòng Nhân sự được xem câu trả lời"
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Của tôi' }, { label: 'Phiếu phỏng vấn nghỉ việc' }]}>
      {isLoading ? (
        <BlockSkeleton />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} />
      ) : data.length === 0 ? (
        <EmptyState
          icon={<MessageSquareQuote className="h-6 w-6" />}
          title="Bạn chưa có phiếu phỏng vấn nghỉ việc nào"
          description="Phiếu được gửi khi nghỉ việc của bạn đã được ghi nhận và cần phỏng vấn."
        />
      ) : (
        <div className="space-y-4">
          {data.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {data.map((d) => (
                <button key={d.id} type="button" onClick={() => setSelectedId(d.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    d.id === current?.id
                      ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-sky-500 dark:bg-sky-950/40 dark:text-sky-200'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}>
                  {d.caseNumber} · {EXIT_STATUS[d.status].label}
                </button>
              ))}
            </div>
          )}
          {current && <InterviewForm key={`${current.id}-${current.rowVersionBase64}`} item={current} />}
        </div>
      )}
    </PageContainer>
  );
};

const InterviewForm: React.FC<{ item: MyExitInterview }> = ({ item }) => {
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(item.answers ?? {});
  const [tried, setTried] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  useEffect(() => setAnswers(item.answers ?? {}), [item.id, item.rowVersionBase64]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = useExitMutation(
    () => exitInterviewService.submit(item.id, { answers, rowVersionBase64: item.rowVersionBase64 }),
    item.status === 'Submitted' ? 'Đã cập nhật câu trả lời.' : 'Cảm ơn bạn — phiếu đã được gửi tới Phòng Nhân sự.',
  );
  const decline = useExitMutation(
    () => exitInterviewService.decline(item.id, { reason: declineReason.trim() || undefined, rowVersionBase64: item.rowVersionBase64 }),
    'Đã ghi nhận bạn không tham gia phỏng vấn.',
  );
  const missing = missingRequired(item.questions, answers);
  const daysLeft = daysBetween(todayIso(), item.dueDate);
  const status = EXIT_STATUS[item.status];

  const onSubmit = () => {
    setTried(true);
    if (missing.length) {
      document.getElementById(`exit-q-${missing[0]}`)?.focus();
      return;
    }
    submit.mutate(undefined);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={item.status} label={status.label} tone={status.tone} />
            <span className="font-mono text-xs text-slate-500">{item.caseNumber}</span>
            {item.templateName && <span className="text-xs text-slate-500">· {item.templateName}</span>}
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200">
            <CalendarClock className="h-4 w-4 text-slate-400" />
            Hạn điền <b>{dmy(item.dueDate)}</b>
            {item.canRespond && <span className={daysLeft <= 2 ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}>({daysLeft === 0 ? 'hôm nay' : `còn ${daysLeft} ngày`})</span>}
            {item.isOverdue && <span className="font-semibold text-rose-600 dark:text-rose-400">— đã quá hạn, liên hệ Phòng Nhân sự để được gia hạn</span>}
          </p>
        </div>
        <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400 sm:max-w-xs">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          Chỉ Phòng Nhân sự xem được câu trả lời; quản lý trực tiếp không xem được.
        </p>
      </div>

      {item.status === 'Completed' ? (
        <Notice icon={<Lock className="h-5 w-5" />} text="Phòng Nhân sự đã hoàn tất phiếu của bạn. Cảm ơn bạn đã chia sẻ!" />
      ) : item.status === 'Declined' ? (
        <Notice text={`Bạn đã chọn không tham gia phỏng vấn${item.declineReason ? ` — ${item.declineReason}` : ''}.`} />
      ) : item.status === 'Waived' ? (
        <Notice text="Phòng Nhân sự đã miễn phỏng vấn nghỉ việc cho bạn." />
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
          {item.status === 'Submitted' && (
            <p className="mb-4 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:bg-blue-950/30 dark:text-blue-200">
              Bạn đã gửi phiếu{item.submittedAtUtc ? ` lúc ${hrmDateTime(item.submittedAtUtc)}` : ''}. Bạn vẫn sửa được tới khi Phòng Nhân sự hoàn tất.
            </p>
          )}
          <div className="space-y-5">
            {item.questions.map((q, i) => (
              <ExitQuestionField key={q.fieldCode} q={q} index={i} value={answers[q.fieldCode]} disabled={!item.canRespond}
                onChange={(v) => setAnswers((a) => ({ ...a, [q.fieldCode]: v }))}
                error={tried && missing.includes(q.fieldCode) ? 'Câu này bắt buộc.' : undefined} />
            ))}
          </div>
          {item.canRespond && (
            <div className="mt-6 flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
              <Button variant="ghost" size="sm" onClick={() => setDeclineOpen(true)}>Tôi không muốn tham gia</Button>
              <div className="flex items-center gap-3">
                {tried && missing.length > 0 && <span className="text-xs text-rose-600 dark:text-rose-400">Còn {missing.length} câu bắt buộc chưa trả lời</span>}
                <Button onClick={onSubmit} isLoading={submit.isPending}>{item.status === 'Submitted' ? 'Cập nhật câu trả lời' : 'Gửi phiếu'}</Button>
              </div>
            </div>
          )}
        </div>
      )}

      <Modal isOpen={declineOpen} onClose={() => setDeclineOpen(false)} title="Không tham gia phỏng vấn nghỉ việc" size="md"
        isDirty={Boolean(declineReason.trim())}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeclineOpen(false)}>Đóng</Button>
            <Button variant="danger" isLoading={decline.isPending}
              onClick={() => decline.mutate(undefined, { onSuccess: () => setDeclineOpen(false) })}>Xác nhận không tham gia</Button>
          </div>
        }>
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
          Sau khi xác nhận, phiếu sẽ đóng và bạn không điền lại được. Nếu muốn, hãy cho Phòng Nhân sự biết lý do.
        </p>
        <Textarea label="Lý do (không bắt buộc)" rows={3} maxLength={1000} value={declineReason} onChange={(e) => setDeclineReason(e.target.value)} />
      </Modal>
    </div>
  );
};

const Notice: React.FC<{ text: string; icon?: React.ReactNode }> = ({ text, icon }) => (
  <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200">
    {icon ?? <MessageSquareQuote className="h-5 w-5 text-slate-400" />}{text}
  </div>
);
