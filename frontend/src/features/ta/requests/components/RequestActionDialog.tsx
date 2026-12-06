import React, { useEffect, useState } from 'react';
import { Button, Modal, Textarea } from '@/components/common';
import { TaMutationBanner } from '../../shared';

export type RequestActionKind = 'approve' | 'reject' | 'cancel';

interface Props {
  kind: RequestActionKind | null;
  onClose: () => void;
  /** Tóm tắt đơn đang thao tác (nhân viên, loại nghỉ, ngày) — để người dùng chắc mình đang xử lý đúng đơn. */
  summary: React.ReactNode;
  /** Hủy: lý do bắt buộc khi HR hủy thay hoặc khi hủy đơn đã duyệt. Từ chối luôn bắt buộc. */
  reasonRequired?: boolean;
  /** Hậu quả của việc hủy (đơn đã duyệt: bảng công được tính lại). */
  consequence?: string;
  isPending: boolean;
  error: unknown;
  onConfirm: (text: string) => void;
  /** Không còn xác nhận được (vd. sau xung đột, dòng mới không còn chờ duyệt): khoá nút xác nhận và hiện lý do. */
  blockedReason?: string;
}

const COPY: Record<RequestActionKind, { title: string; label: string; confirm: string }> = {
  approve: { title: 'Duyệt đơn', label: 'Ý kiến', confirm: 'Duyệt' },
  reject: { title: 'Từ chối đơn', label: 'Lý do từ chối', confirm: 'Từ chối' },
  cancel: { title: 'Hủy đơn', label: 'Lý do hủy', confirm: 'Hủy đơn' },
};

/** Hộp thoại duyệt / từ chối / hủy một đơn TA: ô ý kiến (bắt buộc khi từ chối) và lỗi 403 / 409 hiện ngay trong hộp thoại. */
export function RequestActionDialog({ kind, onClose, summary, reasonRequired, consequence, isPending, error, onConfirm, blockedReason }: Props) {
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (kind) {
      setText('');
      setTouched(false);
    }
  }, [kind]);

  if (!kind) return null;
  const copy = COPY[kind];
  const required = kind === 'reject' || (kind === 'cancel' && Boolean(reasonRequired));
  const missing = required && !text.trim();
  const tooLong = text.trim().length > 1000;

  const confirm = () => {
    setTouched(true);
    if (!missing && !tooLong && !blockedReason) onConfirm(text.trim());
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      isDirty={Boolean(text.trim())}
      title={copy.title}
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Đóng
          </Button>
          <Button variant={kind === 'approve' ? 'primary' : 'danger'} isLoading={isPending} disabled={Boolean(blockedReason)} onClick={confirm}>
            {copy.confirm}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <TaMutationBanner error={error} />
        {blockedReason && (
          <p role="status" className="text-sm font-medium text-amber-700 dark:text-amber-300" data-testid="ta-request-action-blocked">
            {blockedReason}
          </p>
        )}
        <div className="rounded-md bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">{summary}</div>
        {consequence && <p className="text-xs text-slate-600 dark:text-slate-300">{consequence}</p>}
        <Textarea
          id="ta-request-action-text"
          label={copy.label}
          required={required}
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          error={touched && missing ? `${copy.label} không được để trống.` : tooLong ? `${copy.label} tối đa 1000 ký tự.` : undefined}
        />
      </div>
    </Modal>
  );
}
