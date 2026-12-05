import { X } from 'lucide-react';
import { Button } from '@/components/common';
import { TaMutationBanner, isTaConcurrencyConflict } from '../../shared';

interface Props {
  /** Lỗi của lệnh tính lại; trống thì không hiện gì. */
  error: unknown;
  /** Tải lại các dòng đang xem (dùng cho nút "Tải lại mới nhất" khi xung đột phiên bản). */
  onReload: () => void;
  isReloading?: boolean;
  onDismiss: () => void;
}

/**
 * Banner lỗi của lệnh "Tính lại" phía trên lưới — chỉ hiện khi có lỗi và luôn đóng được (Rule 25 mục 4):
 * 403 → báo không có quyền; 409 xung đột phiên bản → cảnh báo + "Tải lại mới nhất"; lỗi khác (kể cả lỗi của
 * bộ tính công) → thông điệp của máy chủ kèm mã tra cứu.
 */
export function RecalculateErrorBanner({ error, onReload, isReloading, onDismiss }: Props) {
  if (!error) return null;
  return (
    <div className="flex min-w-0 items-start gap-1.5">
      <TaMutationBanner
        error={error}
        onReloadLatest={isTaConcurrencyConflict(error) ? onReload : undefined}
        isReloading={isReloading}
        className="min-w-0 flex-1 short:py-2"
      />
      <Button variant="ghost" size="sm" className="w-8 shrink-0 px-0" title="Đóng thông báo" aria-label="Đóng thông báo" onClick={onDismiss}>
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}
