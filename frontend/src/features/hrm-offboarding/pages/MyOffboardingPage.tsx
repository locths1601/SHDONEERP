import React, { useEffect, useMemo, useState } from 'react';
import { DoorOpen, Info, Paperclip } from 'lucide-react';
import { Button, ConfirmDialog, DatePicker, EmptyState, Input, PageContainer, Textarea } from '@/components/common';
import { FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import {
  dmy, daysBetween, offboardingService, todayIso, useMyOffboarding, useOffboardingMutation, type OffboardingCase,
} from '../api';
import { ApprovalPreview, ApprovalSteps, CaseFacts, CaseStatusPill, ReasonSelect } from '../components';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { OffboardingProgress } from '../OffboardingProgress';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';

/**
 * Của tôi → Đơn nghỉ việc (E5): nhân viên tự tạo đơn, xem trước ai duyệt, gửi, theo dõi từng bước, rút đơn khi chưa duyệt xong.
 */
export const MyOffboardingPage: React.FC = () => {
  const { data, isLoading, isError, error, refetch } = useMyOffboarding();
  const open = data?.openCase ?? null;
  const editing = !open || open.status === 'Draft';

  const [lastDay, setLastDay] = useState('');
  const [reasonId, setReasonId] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState('');

  useEffect(() => {
    if (open?.status === 'Draft') {
      setLastDay(open.requestedLastDay.slice(0, 10));
      setReasonId(open.terminationReasonId);
      setNote(open.reasonNote ?? '');
    }
  }, [open?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const reason = useMemo(() => data?.reasons.find((r) => r.id === reasonId), [data?.reasons, reasonId]);
  const notice = lastDay ? daysBetween(todayIso(), lastDay) : null;
  const errors: Record<string, string> = {};
  if (!lastDay) errors.lastDay = 'Chọn ngày làm việc cuối.';
  else if (lastDay < todayIso()) errors.lastDay = 'Ngày làm việc cuối không thể trước hôm nay.';
  if (!reasonId) errors.reason = 'Chọn lý do nghỉ việc.';

  const save = useOffboardingMutation(
    async (submit: boolean) => {
      const saved = await offboardingService.saveMine(open?.status === 'Draft' ? open.id : null, {
        requestedLastDay: lastDay, terminationReasonId: reasonId, reasonNote: note.trim() || undefined, submit,
        rowVersionBase64: open?.rowVersionBase64,
      });
      if (file) await offboardingService.uploadLetter(saved.id, file);
      return saved;
    },
    (r: OffboardingCase) => (r.status === 'InApproval' ? 'Đã gửi đơn nghỉ việc.' : 'Đã lưu nháp.'),
  );
  const withdraw = useOffboardingMutation(() => offboardingService.withdrawMine(open!.id, withdrawReason.trim() || undefined), 'Đã rút đơn nghỉ việc.');

  const onSave = (submit: boolean) => {
    setShowErrors(true);
    if (Object.keys(errors).length) return;
    save.mutate(submit, { onSuccess: () => { setFile(null); setShowErrors(false); } });
  };

  return (
    <PageContainer compact title="Đơn nghỉ việc của tôi" subtitle="Tạo đơn, xem ai sẽ duyệt và theo dõi tiến độ"
      breadcrumbs={[{ label: 'Của tôi' }, { label: 'Đơn nghỉ việc' }]}>
      {isLoading ? (
        <BlockSkeleton />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được đơn nghỉ việc" />
      ) : !data?.hasEmployeeProfile ? (
        <EmptyState icon={<Info className="h-6 w-6" />} title="Tài khoản chưa gắn với hồ sơ nhân sự"
          description="Hãy liên hệ Phòng Nhân sự để gắn tài khoản đăng nhập với hồ sơ của bạn." />
      ) : (
        <div className="grid gap-x-4 gap-y-3 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {/* ---------------------------------------------------------------- đơn đang mở */}
            {open && open.status !== 'Draft' ? (
              <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Đơn nghỉ việc đang xử lý</h2>
                  <CaseStatusPill status={open.status} />
                </div>
                <OffboardingProgress c={open} className="mb-4 rounded-xl bg-slate-50 px-2 py-3 dark:bg-slate-800/40" />
                <CaseFacts c={open} />
                {open.steps.length > 0 && (
                  <div className="mt-4">
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Tiến độ duyệt</h3>
                    <ApprovalSteps steps={open.steps} />
                  </div>
                )}
                {open.canWithdraw && (
                  <div className="mt-4 flex justify-end">
                    <Button variant="outline" size="sm" onClick={() => setWithdrawOpen(true)}>Rút đơn</Button>
                  </div>
                )}
                {open.status === 'Recorded' && (
                  <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
                    Đơn đã được duyệt. Muốn thay đổi, hãy liên hệ Phòng Nhân sự.
                  </p>
                )}
              </section>
            ) : !data.isEmployed ? (
              <EmptyState icon={<DoorOpen className="h-6 w-6" />} title="Bạn không còn quan hệ lao động đang hiệu lực" description="" />
            ) : (
              <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{open?.status === 'Draft' ? 'Đơn nháp' : 'Tạo đơn nghỉ việc'}</h2>
                <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                  <Input label="Ngày nộp đơn" value={dmy(todayIso())} readOnly disabled className="tabular-nums" />
                  <DatePicker label="Ngày làm việc cuối" required value={lastDay} onChange={(v) => setLastDay(v || '')}
                    error={showErrors ? errors.lastDay : undefined}
                    helperText={notice != null && notice >= 0 ? `Báo trước ${notice} ngày` : undefined} />
                </div>
                <ReasonSelect reasons={data.reasons} value={reasonId} onChange={setReasonId} error={showErrors ? errors.reason : undefined} />
                {reason?.requiresExitInterview && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Với lý do này, Phòng Nhân sự sẽ gửi phiếu phỏng vấn nghỉ việc để bạn điền trên hệ thống.</p>
                )}
                <Textarea label="Ghi chú" rows={3} value={note} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setNote(e.target.value)}
                  placeholder="Thông tin thêm cho quản lý / Phòng Nhân sự (không bắt buộc)" />
                <div>
                  <span className={FIELD_LABEL}>Đơn có chữ ký</span>
                  <div className="flex min-w-0 items-center gap-2">
                    <Button asChild variant="outline" className="relative shrink-0 cursor-pointer gap-1.5 focus-within:ring-2 focus-within:ring-blue-500/40">
                      <label>
                        <Paperclip className="h-4 w-4" />
                        {file || open?.letterFileName ? 'Chọn tệp khác' : 'Chọn tệp'}
                        <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="sr-only" aria-label="Đính kèm đơn có chữ ký"
                          onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                      </label>
                    </Button>
                    <span className="min-w-0 truncate text-sm text-slate-700 dark:text-slate-200" title={file?.name ?? open?.letterFileName ?? undefined}>
                      {file ? file.name : open?.letterFileName ? `Đã đính kèm: ${open.letterFileName}` : <span className="text-slate-500 dark:text-slate-400">Chưa chọn tệp</span>}
                    </span>
                  </div>
                  <p className={FIELD_HELP}>PDF hoặc ảnh (JPG, PNG) — không bắt buộc.</p>
                </div>
                {(lastDay || reason) && (
                  <div
                    aria-live="polite"
                    className="rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200"
                  >
                    <span className="font-semibold">Tóm tắt đơn: </span>
                    Đơn xin nghỉ việc với ngày làm việc cuối{' '}
                    <b>{lastDay ? dmy(lastDay) : 'chưa chọn'}</b>
                    {notice != null && notice >= 0 ? ` (báo trước ${notice} ngày)` : ''}
                    {reason ? ` — lý do: ${reason.name}` : ' — chưa chọn lý do'}.
                  </div>
                )}
                <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <Button variant="outline" size="sm" isLoading={save.isPending && save.variables === false} onClick={() => onSave(false)}>Lưu nháp</Button>
                  <Button size="sm" isLoading={save.isPending && save.variables === true} onClick={() => onSave(true)}>Gửi đơn</Button>
                </div>
              </section>
            )}

            {data.history.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-100">Đơn trước đây</h2>
                <ul className="divide-y divide-slate-100 text-sm text-slate-700 dark:divide-slate-800 dark:text-slate-200">
                  {data.history.map((h) => (
                    <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{h.caseNumber}</span>
                      <span>Ngày cuối {dmy(h.lastDay)} · {h.reasonName}</span>
                      <CaseStatusPill status={h.status} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {/* ---------------------------------------------------------------- bên phải */}
          <aside className="space-y-4">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-2 font-semibold text-slate-900 dark:text-slate-100">Thông tin của tôi</h2>
              <dl className="space-y-1">
                {[
                  ['Họ tên', data.employeeName], ['Mã NV', data.employeeCode], ['Vị trí', data.positionName], ['Đơn vị', data.department],
                  ['Pháp nhân', data.legalEntityName],
                  ['Quản lý trực tiếp', data.managerName && data.managerEmployeeId
                    ? <EmployeeNameTag employeeId={data.managerEmployeeId} name={data.managerName} code={data.managerEmployeeCode} className="justify-end" />
                    : data.managerName],
                  ['Ngày vào làm', dmy(data.joinedDate)],
                  ['Hợp đồng hiện tại', data.currentContractTypeName], ['Hợp đồng hết hạn', data.currentContractTo ? dmy(data.currentContractTo) : null],
                ].filter(([, v]) => v).map(([k, v]) => (
                  <div key={k as string} className="flex justify-between gap-3">
                    <dt className="shrink-0 whitespace-nowrap text-slate-500 dark:text-slate-400">{k}</dt><dd className="min-w-0 text-right font-medium text-slate-900 dark:text-slate-100">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
            {editing && data.isEmployed && data.approvalPreview.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-100">Đơn sẽ được duyệt bởi</h2>
                <ApprovalPreview steps={data.approvalPreview} />
              </section>
            )}
          </aside>
        </div>
      )}

      <ConfirmDialog open={withdrawOpen} onClose={() => { if (!withdraw.isPending) setWithdrawOpen(false); }}
        variant="danger" title="Rút đơn nghỉ việc?" confirmLabel="Rút đơn" cancelLabel="Đóng" isLoading={withdraw.isPending}
        onConfirm={() => withdraw.mutate(undefined, { onSuccess: () => setWithdrawOpen(false) })}
        description={
          <div className="space-y-3">
            <p>Đơn <span className="font-mono">{open?.caseNumber}</span> sẽ dừng ở mọi bước duyệt đang chờ. Muốn nghỉ việc sau này, bạn cần tạo đơn mới.</p>
            <Textarea label="Lý do (không bắt buộc)" rows={2} value={withdrawReason}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setWithdrawReason(e.target.value)} />
          </div>
        } />
    </PageContainer>
  );
};
