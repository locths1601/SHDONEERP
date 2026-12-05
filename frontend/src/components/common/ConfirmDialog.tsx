import React from 'react';
import { AlertTriangle, Info, Loader2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function ConfirmDialog({
  open,
  isOpen,
  onOpenChange,
  onClose,
  title,
  description,
  onConfirm,
  destructive = false,
  variant,
  confirmLabel,
  confirmText,
  cancelLabel,
  cancelText,
  secondaryLabel,
  onSecondary,
  message,
  isLoading,
  loading,
}: {
  open?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  title: string;
  description?: React.ReactNode;
  /** Bí danh của `description` (code SHDONEERP dùng tên này). */
  message?: React.ReactNode;
  /** Đang xử lý: khoá nút xác nhận, hiện "Đang xử lý…". */
  isLoading?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  destructive?: boolean;
  variant?: 'danger' | 'default' | 'warning' | 'primary' | 'info';
  confirmLabel?: string;
  confirmText?: string;
  cancelLabel?: string;
  cancelText?: string;
  /**
   * Optional middle action (e.g. "Chọn ngày khác"). When set, three buttons
   * render in the footer: [Cancel] [Secondary] [Confirm]. When absent, the
   * original 2-button layout is used.
   */
  secondaryLabel?: string;
  onSecondary?: () => void;
}) {
  const isActualOpen = open ?? isOpen ?? false;
  const confirmedRef = React.useRef(false);
  const cancelRef = React.useRef<HTMLButtonElement>(null);

  const busy = Boolean(isLoading || loading);
  const content = description ?? message;

  const handleConfirm = (e: React.MouseEvent<HTMLButtonElement>) => {
    // Thao tác bất đồng bộ (busy): giữ hộp thoại mở tới khi màn gọi tự đóng.
    if (busy) {
      e.preventDefault();
      return;
    }
    confirmedRef.current = true;
    onConfirm();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    onOpenChange?.(nextOpen);
    if (!nextOpen) {
      if (!confirmedRef.current && onClose) {
        onClose();
      }
      confirmedRef.current = false;
    }
  };

  const isDestructive = destructive || variant === 'danger';
  const isWarning = variant === 'warning';
  const finalConfirmLabel = confirmLabel || confirmText || 'Xác nhận';
  const finalCancelLabel = cancelLabel || cancelText || 'Hủy bỏ';
  const hasSecondary = !!secondaryLabel && !!onSecondary;

  return (
    <AlertDialog open={isActualOpen} onOpenChange={handleOpenChange}>
      <AlertDialogContent
        onOpenAutoFocus={(e) => {
          // Với thao tác nguy hiểm/huỷ/xoá: đặt focus mặc định vào nút Hủy an toàn (modern-web-guidance dialog).
          if (isDestructive && cancelRef.current) {
            e.preventDefault();
            cancelRef.current.focus();
          }
        }}
      >
        <AlertDialogHeader>
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={cn(
                'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
                isDestructive
                  ? 'bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/50 dark:text-rose-400 dark:border-rose-900'
                  : isWarning
                  ? 'bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/50 dark:text-amber-400 dark:border-amber-900'
                  : 'bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-950/50 dark:text-sky-400 dark:border-blue-900'
              )}
            >
              {isDestructive || isWarning ? <AlertTriangle className="h-4 w-4" /> : <Info className="h-4 w-4" />}
            </span>
            <div className="min-w-0 flex-1 space-y-1.5 text-left">
              <AlertDialogTitle className="text-base font-bold text-foreground">{title}</AlertDialogTitle>
              {content && (
                <AlertDialogDescription asChild={typeof content !== 'string'} className="text-xs sm:text-sm leading-relaxed text-muted-foreground">
                  {typeof content === 'string' ? (
                    <span className="whitespace-pre-line">{content}</span>
                  ) : (
                    <div>{content}</div>
                  )}
                </AlertDialogDescription>
              )}
            </div>
          </div>
        </AlertDialogHeader>
        {hasSecondary ? (
          <AlertDialogFooter className="flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2 gap-2 pt-1">
            <AlertDialogCancel
              ref={cancelRef}
              disabled={busy}
              onClick={() => {
                confirmedRef.current = false;
              }}
            >
              {finalCancelLabel}
            </AlertDialogCancel>
            <Button variant="outline" disabled={busy} onClick={onSecondary}>
              {secondaryLabel}
            </Button>
            <AlertDialogAction
              disabled={busy}
              onClick={handleConfirm}
              className={cn(
                isDestructive && 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
                isWarning && 'bg-amber-600 text-white hover:bg-amber-700'
              )}
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
              {busy ? 'Đang xử lý…' : finalConfirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        ) : (
          <AlertDialogFooter className="pt-1">
            <AlertDialogCancel
              ref={cancelRef}
              disabled={busy}
              onClick={() => {
                confirmedRef.current = false;
              }}
            >
              {finalCancelLabel}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={handleConfirm}
              className={cn(
                isDestructive && 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
                isWarning && 'bg-amber-600 text-white hover:bg-amber-700'
              )}
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
              {busy ? 'Đang xử lý…' : finalConfirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
