import { toast } from 'sonner';

/**
 * Lớp thông báo dùng chung cho components/common (bộ common chép từ dự án khác gọi `@/lib/notify`).
 * SHDONEERP dùng thẳng Sonner, nên ở đây chỉ chuyển tiếp.
 */
export { toast };

type SavedListener = (message: string) => void;
const savedListeners = new Set<SavedListener>();

/** Đăng ký vùng hiển thị "Đã lưu" (SaveStatusIndicator). Trả hàm huỷ đăng ký. */
export function registerSavedSurface(listener: SavedListener): () => void {
  savedListeners.add(listener);
  return () => { savedListeners.delete(listener); };
}

/** Báo "đã lưu" cho các vùng đã đăng ký; không có vùng nào thì hiện toast. */
export function notifySaved(message = 'Đã lưu'): void {
  if (savedListeners.size === 0) { toast.success(message); return; }
  savedListeners.forEach((l) => l(message));
}
