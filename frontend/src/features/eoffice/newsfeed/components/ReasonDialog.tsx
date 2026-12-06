import { useEffect, useState } from 'react';
import { Button, Modal, Textarea } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /** Mô tả hậu quả của thao tác (hiện trong thân hộp thoại). */
  description?: React.ReactNode;
  label: string;
  confirmLabel: string;
  /** Bắt buộc nhập lý do (trả lại, từ chối, gỡ, ẩn, báo cáo). */
  required?: boolean;
  destructive?: boolean;
  isLoading?: boolean;
  error?: unknown;
  onReloadLatest?: () => void;
  onConfirm: (reason: string) => void;
}

const MAX = 1000;

/** Hộp thoại nhập lý do cho thao tác duyệt / kiểm duyệt; lỗi 409 hiện nút tải lại. */
export function ReasonDialog({ isOpen, onClose, title, description, label, confirmLabel, required = true, destructive, isLoading, error, onReloadLatest, onConfirm }: Props) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (isOpen) {
      setReason('');
      setTouched(false);
    }
  }, [isOpen]);

  const missing = required && !reason.trim();
  const confirm = () => {
    setTouched(true);
    if (!missing) onConfirm(reason.trim());
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="md"
      isDirty={!!reason.trim()}
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={isLoading}>Hủy</Button>
          <Button variant={destructive ? 'destructive' : 'default'} onClick={confirm} isLoading={isLoading}>{confirmLabel}</Button>
        </div>
      }
    >
      <div className="space-y-3">
        <MutationErrorBanner error={error} onReloadLatest={onReloadLatest} />
        {description && <div className="text-sm text-slate-600 dark:text-slate-300">{description}</div>}
        <Textarea
          label={label}
          required={required}
          rows={4}
          maxLength={MAX}
          showCharCount
          value={reason}
          autoFocus
          onChange={(e) => setReason(e.target.value)}
          error={touched && missing ? 'Nhập lý do.' : undefined}
        />
      </div>
    </Modal>
  );
}
