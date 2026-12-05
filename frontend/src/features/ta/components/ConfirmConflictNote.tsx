import { AlertTriangle } from 'lucide-react';

/**
 * Ghi chú xung đột phiên bản (409) hiển thị TRONG hộp thoại xác nhận xoá / ngừng dùng:
 * dữ liệu của dòng đã được tải lại, người dùng xem lại rồi xác nhận lần nữa.
 */
export function ConfirmConflictNote() {
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50/90 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
      <span>
        <strong>Dữ liệu vừa được người khác thay đổi.</strong> Thông tin trong hộp thoại đã được tải lại mới nhất — kiểm tra rồi xác nhận lại.
      </span>
    </p>
  );
}
