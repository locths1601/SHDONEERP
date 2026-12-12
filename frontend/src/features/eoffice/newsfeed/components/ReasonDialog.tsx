import { useEffect, useState } from 'react';
import { Button, Textarea } from '@/components/common';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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
    // Radix Dialog (không dùng Modal): hộp thoại này hay mở trên ngăn kéo (chi tiết lịch, duyệt bài) — cũng là Radix Dialog đưa ra
    // <body>. Radix xếp hộp thoại lồng lên trên và trả khoá focus cho nó; Modal thì nằm dưới ngăn kéo, hoặc (khi portal) bị khoá focus chặn.
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !isLoading) onClose(); }}>
      <DialogContent
        className="max-w-md"
        // Đã gõ lý do thì bấm ra ngoài không đóng (tránh mất chữ); nút Hủy / Esc vẫn đóng.
        onInteractOutside={(e) => { if (reason.trim()) e.preventDefault(); }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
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
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isLoading}>Hủy</Button>
          <Button variant={destructive ? 'destructive' : 'default'} onClick={confirm} isLoading={isLoading}>{confirmLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
