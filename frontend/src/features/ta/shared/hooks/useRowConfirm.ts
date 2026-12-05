import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { isTaConcurrencyConflict } from '../utils/errors';

interface Options<T> {
  /** Thực hiện thao tác (xoá / đổi trạng thái) với đúng phiên bản dòng người dùng đang thấy trong hộp thoại. */
  run: (row: T) => Promise<unknown>;
  /** Tải lại danh sách và trả về các dòng mới nhất (dùng khi gặp 409). */
  reload: () => Promise<T[]>;
  /**
   * Sau khi tải lại, thao tác còn ý nghĩa với dòng mới không (vd. định ngừng dùng nhưng người khác đã ngừng rồi → false).
   * Mặc định luôn còn.
   */
  stillApplies?: (fresh: T, previous: T) => boolean;
}

/**
 * Luồng xác nhận thao tác nguy hiểm trên một dòng (xoá gán lịch / xoá đổi ca / ngừng dùng) có xử lý 409:
 * - Thành công hoặc lỗi thường (toast ở hook mutation) → đóng hộp thoại.
 * - Xung đột phiên bản → tải lại, GIỮ hộp thoại mở với dữ liệu mới nhất của dòng và cờ `conflict`
 *   để người dùng xem lại rồi xác nhận lần nữa (không âm thầm dùng phiên bản mới).
 * - Dòng không còn trong danh sách sau khi tải lại → báo và đóng.
 */
export function useRowConfirm<T extends { id: string }>({ run, reload, stillApplies }: Options<T>) {
  const [target, setTarget] = useState<T | null>(null);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);

  const open = useCallback((row: T) => {
    setConflict(false);
    setTarget(row);
  }, []);

  const close = useCallback(() => {
    setTarget(null);
    setConflict(false);
  }, []);

  const confirm = async () => {
    if (!target || busy) return;
    setBusy(true);
    try {
      await run(target);
      close();
    } catch (err) {
      if (!isTaConcurrencyConflict(err)) {
        close();
        return;
      }
      const rows = await reload().catch(() => [] as T[]);
      const fresh = rows.find((r) => r.id === target.id);
      if (fresh && (stillApplies?.(fresh, target) ?? true)) {
        setTarget(fresh);
        setConflict(true);
      } else if (fresh) {
        toast.info('Bản ghi vừa được người khác cập nhật — thao tác không còn cần thiết.');
        close();
      } else {
        toast.info('Bản ghi đã thay đổi hoặc không còn trong danh sách — vui lòng kiểm tra lại.');
        close();
      }
    } finally {
      setBusy(false);
    }
  };

  return { target, conflict, busy, open, close, confirm };
}
