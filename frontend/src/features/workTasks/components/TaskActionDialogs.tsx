import React, { useEffect, useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { DatePicker } from '@/components/common/DatePicker';
import { useAddWorkLog, useTaskAction, useTaskDecision } from '../hooks';
import type { TaskAction } from '../service';
import { addDays, todayIso } from '../types';

export type PendingTaskAction =
  | { kind: 'action'; action: TaskAction; initialNote?: string }
  | { kind: 'review' | 'approve'; accepted: boolean; initialNote?: string }
  | null;

const ACTION_COPY: Record<TaskAction, { title: string; label: string; placeholder?: string; required: boolean; danger?: boolean; confirm: string }> = {
  start: { title: 'Bắt đầu công việc', label: 'Ghi chú', required: false, confirm: 'Bắt đầu' },
  block: { title: 'Báo gặp khó khăn', label: 'Khó khăn / vướng mắc *', placeholder: 'Đang vướng gì, cần ai hỗ trợ…', required: true, confirm: 'Ghi nhận' },
  unblock: { title: 'Gỡ khó khăn', label: 'Đã xử lý thế nào?', required: false, confirm: 'Tiếp tục làm' },
  submit: { title: 'Nộp kết quả công việc', label: 'Tóm tắt kết quả *', placeholder: 'Đã làm được gì, kết quả cụ thể…', required: true, confirm: 'Nộp kết quả' },
  cancel: { title: 'Huỷ công việc', label: 'Lý do huỷ *', required: true, danger: true, confirm: 'Huỷ công việc' },
  reopen: { title: 'Mở lại công việc', label: 'Lý do mở lại *', required: true, confirm: 'Mở lại' },
  delete: { title: 'Xoá công việc', label: 'Ghi chú', required: false, danger: true, confirm: 'Xoá vĩnh viễn khỏi danh sách' },
};

interface TaskActionDialogProps {
  pending: PendingTaskAction;
  taskId: string;
  taskTitle: string;
  rowVersion: string;
  onClose: () => void;
}

/** Hộp thoại chuyển trạng thái / rà soát / phê duyệt (thay window.confirm — Rule 25). */
export const TaskActionDialog: React.FC<TaskActionDialogProps> = ({ pending, taskId, taskTitle, rowVersion, onClose }) => {
  const [note, setNote] = useState('');
  const action = useTaskAction();
  const decision = useTaskDecision();
  useEffect(() => setNote(pending?.initialNote ?? ''), [pending]);
  if (!pending) return null;

  let copy: { title: string; label: string; placeholder?: string; required: boolean; danger?: boolean; confirm: string };
  if (pending.kind === 'action') copy = ACTION_COPY[pending.action];
  else if (pending.kind === 'review')
    copy = pending.accepted
      ? { title: 'Xác nhận rà soát đạt', label: 'Nhận xét', required: false, confirm: 'Rà soát đạt' }
      : { title: 'Trả lại công việc', label: 'Lý do trả lại *', placeholder: 'Cần sửa / bổ sung gì…', required: true, danger: true, confirm: 'Trả lại' };
  else
    copy = pending.accepted
      ? { title: 'Phê duyệt kết quả', label: 'Nhận xét', required: false, confirm: 'Phê duyệt' }
      : { title: 'Từ chối kết quả', label: 'Lý do từ chối *', required: true, danger: true, confirm: 'Từ chối' };

  const busy = action.isPending || decision.isPending;
  const submit = async () => {
    try {
      if (pending.kind === 'action') await action.mutateAsync({ id: taskId, action: pending.action, note: note.trim() || undefined, rowVersion });
      else await decision.mutateAsync({ id: taskId, kind: pending.kind, accepted: pending.accepted, note: note.trim() || undefined, rowVersion });
      onClose();
    } catch {
      // toast trong hook
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={copy.title}
      description={taskTitle}
      size="md"
      zIndex="z-[60]"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Đóng
          </Button>
          <Button variant={copy.danger ? 'danger' : 'primary'} loading={busy} disabled={copy.required && !note.trim()} onClick={submit}>
            {copy.confirm}
          </Button>
        </div>
      }
    >
      {pending.kind === 'action' && pending.action === 'delete' ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Công việc sẽ bị gỡ khỏi mọi danh sách và báo cáo. Chỉ xoá được việc chưa bắt đầu hoặc đã huỷ.
        </p>
      ) : (
        <Textarea
          label={copy.label}
          rows={4}
          value={note}
          maxLength={2000}
          placeholder={copy.placeholder}
          autoFocus
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            // Ctrl/⌘ + Enter để xác nhận nhanh
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && (!copy.required || note.trim())) {
              e.preventDefault();
              void submit();
            }
          }}
          helperText="Ctrl + Enter để xác nhận"
        />
      )}
    </Modal>
  );
};

interface WorkLogModalProps {
  isOpen: boolean;
  onClose: () => void;
  taskId: string;
  taskTitle: string;
  currentProgress: number;
}

/** Nhật ký tiến độ: đã làm gì, mấy giờ, tiến độ, khó khăn, kế hoạch tiếp. */
export const WorkLogModal: React.FC<WorkLogModalProps> = ({ isOpen, onClose, taskId, taskTitle, currentProgress }) => {
  const [logDate, setLogDate] = useState(todayIso());
  const [hours, setHours] = useState('1');
  const [progress, setProgress] = useState(String(currentProgress));
  const [content, setContent] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [nextPlan, setNextPlan] = useState('');
  const add = useAddWorkLog();

  useEffect(() => {
    if (isOpen) {
      setLogDate(todayIso());
      setHours('1');
      setProgress(String(currentProgress));
      setContent('');
      setDifficulty('');
      setNextPlan('');
    }
  }, [isOpen, currentProgress]);

  const h = Number(hours);
  const p = Number(progress);
  const valid = content.trim().length > 0 && h >= 0 && h <= 24 && p >= 0 && p <= 100;

  const submit = async () => {
    try {
      await add.mutateAsync({
        id: taskId,
        payload: {
          logDate,
          hours: h,
          progressPercent: Number.isFinite(p) ? p : null,
          content: content.trim(),
          difficulty: difficulty.trim() || undefined,
          nextPlan: nextPlan.trim() || undefined,
        },
      });
      onClose();
    } catch {
      // toast trong hook
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Cập nhật tiến độ"
      description={taskTitle}
      size="lg"
      zIndex="z-[60]"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Đóng
          </Button>
          <Button loading={add.isPending} disabled={!valid} onClick={submit}>
            Ghi nhật ký
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <DatePicker label="Ngày làm việc" value={logDate} onChange={(v) => setLogDate(v || todayIso())} minDate={addDays(todayIso(), -7)} maxDate={todayIso()} />
          <Input label="Số giờ" type="number" min="0" max="24" step="0.25" value={hours} onChange={(e) => setHours(e.target.value)} />
          <Input label="Tiến độ (%)" type="number" min="0" max="100" step="5" value={progress} onChange={(e) => setProgress(e.target.value)} helperText="100% đạt khi nộp kết quả" />
        </div>
        <Textarea label="Đã làm gì *" rows={3} maxLength={4000} value={content} onChange={(e) => setContent(e.target.value)} />
        <Textarea label="Khó khăn / vướng mắc" rows={2} maxLength={2000} value={difficulty} onChange={(e) => setDifficulty(e.target.value)} placeholder="Để trống nếu không có" />
        <Textarea label="Kế hoạch tiếp theo" rows={2} maxLength={2000} value={nextPlan} onChange={(e) => setNextPlan(e.target.value)} placeholder="Ngày mai / buổi sau sẽ làm gì" />
      </div>
    </Modal>
  );
};
