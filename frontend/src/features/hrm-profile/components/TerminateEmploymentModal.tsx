import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, ChoiceButtons, DatePicker, Modal, Textarea } from '@/components/common';
import { invalidateEmployeeViews } from '@/features/hrm-actions/api';
import {
  LOCK_MODE_LABELS, daysBetween, dmy, offboardingService, todayIso, useOffboardingMutation, type AccountLockMode,
} from '@/features/hrm-offboarding/api';
import { LockModeChoice, ReasonSelect } from '@/features/hrm-offboarding/components';
import { useQueryClient } from '@tanstack/react-query';

/**
 * HR ghi nhận nghỉ việc trực tiếp (E5 — không qua duyệt): lý do theo danh mục, được tái tuyển, phỏng vấn nghỉ việc,
 * thời điểm khóa tài khoản (HR chọn mỗi lần). Tạo hồ sơ nghỉ việc kênh "HR tạo trực tiếp".
 */
export const TerminateEmploymentModal: React.FC<{
  employeeId: string;
  employmentId?: string | null;
  fullName: string;
  isOpen: boolean;
  onClose: () => void;
  /** Nhân sự có tài khoản đăng nhập (để hỏi thời điểm khóa). Không truyền = coi như có. */
  hasUserAccount?: boolean;
}> = ({ employeeId, employmentId, fullName, isOpen, onClose, hasUserAccount = true }) => {
  const queryClient = useQueryClient();
  const { data: reasons = [] } = useQuery({
    queryKey: ['offboarding', 'reasons', employeeId],
    queryFn: () => offboardingService.reasonsForEmployee(employeeId),
    enabled: isOpen,
  });
  const [submitted, setSubmitted] = useState(todayIso());
  const [lastDay, setLastDay] = useState('');
  const [reasonId, setReasonId] = useState('');
  const [note, setNote] = useState('');
  const [rehire, setRehire] = useState<'yes' | 'no'>('yes');
  const [exitRequired, setExitRequired] = useState<'yes' | 'no'>('no');
  const [waiver, setWaiver] = useState('');
  const [lockMode, setLockMode] = useState<AccountLockMode | ''>('');
  const [showErrors, setShowErrors] = useState(false);
  const reason = useMemo(() => reasons.find((r) => r.id === reasonId), [reasons, reasonId]);

  // Đổi lý do → điền sẵn tái tuyển / phỏng vấn theo danh mục (HR vẫn sửa được)
  useEffect(() => {
    if (!reason) return;
    setRehire(reason.defaultRehireEligible ? 'yes' : 'no');
    setExitRequired(reason.requiresExitInterview ? 'yes' : 'no');
  }, [reason?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const errors: Record<string, string> = {};
  if (!lastDay) errors.lastDay = 'Chọn ngày làm việc cuối.';
  else if (lastDay < submitted) errors.lastDay = 'Ngày làm việc cuối không thể trước ngày nộp đơn.';
  if (!reasonId) errors.reason = 'Chọn lý do nghỉ việc.';
  if (hasUserAccount && !lockMode) errors.lockMode = 'Chọn thời điểm khóa tài khoản.';
  if (reason?.requiresExitInterview && exitRequired === 'no' && !waiver.trim()) errors.waiver = 'Lý do này bắt buộc phỏng vấn — ghi lý do miễn.';

  const create = useOffboardingMutation(
    () => offboardingService.createDirect({
      employeeId, employmentId, submittedDate: submitted, lastDay, terminationReasonId: reasonId, reasonNote: note.trim() || undefined,
      rehireEligible: rehire === 'yes', exitInterviewRequired: exitRequired === 'yes',
      exitInterviewWaiverReason: exitRequired === 'no' ? waiver.trim() || undefined : undefined,
      accountLockMode: hasUserAccount ? (lockMode || undefined) : undefined,
    }),
    (r) => `Đã ghi nhận nghỉ việc cho ${fullName} (hồ sơ ${r.caseNumber}).`,
  );

  const summary = useMemo(() => {
    if (!lastDay || !reason) return '';
    const parts = [
      `lý do "${reason.name}"`,
      rehire === 'yes' ? 'được tái tuyển dụng' : 'không tái tuyển',
      exitRequired === 'yes' ? 'phát phiếu phỏng vấn nghỉ việc' : 'miễn phỏng vấn',
    ];
    if (hasUserAccount && lockMode) parts.push(`tài khoản: ${LOCK_MODE_LABELS[lockMode].toLowerCase()}`);
    return `Ghi nhận ${fullName} nghỉ việc sau ngày làm việc cuối ${dmy(lastDay)} (${parts.join('; ')}).`;
  }, [fullName, lastDay, reason, rehire, exitRequired, hasUserAccount, lockMode]);

  const isDirty = Boolean(lastDay || reasonId || note.trim() || waiver.trim() || lockMode);

  const onConfirm = () => {
    setShowErrors(true);
    if (Object.keys(errors).length) return;
    create.mutate(undefined, {
      onSuccess: () => {
        invalidateEmployeeViews(queryClient, employeeId);
        onClose();
      },
    });
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} isDirty={isDirty} title={`Nghỉ việc — ${fullName}`} size="lg"
      footer={
        <div className="w-full space-y-2.5">
          {summary && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs sm:text-sm text-rose-900 ring-1 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-100 dark:ring-rose-900/70" aria-live="polite">
              {summary}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={create.isPending}>Hủy</Button>
            <Button variant="danger" isLoading={create.isPending} onClick={onConfirm}>
              Ghi nhận nghỉ việc
            </Button>
          </div>
        </div>
      }>
      <div className="space-y-4 text-sm">
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          HR ghi nhận trực tiếp, không qua duyệt. Đến hết ngày làm việc cuối: kết thúc quan hệ lao động, phân công, hợp đồng và lương; ngừng chia lead.
          Quyết định nhân sự có hiệu lực sau ngày đó sẽ tự hủy.
        </p>
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <DatePicker label="Ngày nộp đơn" required value={submitted} onChange={(v) => setSubmitted(v || todayIso())} isClearable={false} />
          <DatePicker label="Ngày làm việc cuối" required value={lastDay} onChange={(v) => setLastDay(v || '')}
            error={showErrors ? errors.lastDay : undefined}
            helperText={lastDay && lastDay >= submitted ? `Báo trước ${daysBetween(submitted, lastDay)} ngày` : undefined} />
        </div>
        <ReasonSelect reasons={reasons} value={reasonId} onChange={setReasonId} error={showErrors ? errors.reason : undefined} />
        <Textarea label="Ghi chú" rows={2} value={note} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setNote(e.target.value)} />
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <ChoiceButtons<'yes' | 'no'> label="Được tái tuyển dụng" value={rehire} onChange={setRehire}
            options={[{ value: 'yes', label: 'Có' }, { value: 'no', label: 'Không' }]} />
          <ChoiceButtons<'yes' | 'no'> label="Phỏng vấn nghỉ việc" value={exitRequired} onChange={setExitRequired}
            options={[{ value: 'yes', label: 'Cần' }, { value: 'no', label: 'Không / miễn' }]} />
        </div>
        {reason?.requiresExitInterview && exitRequired === 'no' && (
          <Textarea label="Lý do miễn phỏng vấn" required rows={2} value={waiver}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setWaiver(e.target.value)} error={showErrors ? errors.waiver : undefined} />
        )}
        {hasUserAccount && (
          <LockModeChoice value={lockMode} onChange={setLockMode} exitInterviewRequired={exitRequired === 'yes'}
            error={showErrors ? errors.lockMode : undefined} />
        )}
      </div>
    </Modal>
  );
};
