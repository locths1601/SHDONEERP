import { useAuthStore } from '@/stores/authStore';

/**
 * Kiểm tra người dùng hiện tại có mã quyền cụ thể hay không.
 *
 * Quy tắc (Rule 40 - Direct GBAC):
 * - Admin (nhóm `ADMINISTRATORS`) được xem là có mọi quyền.
 * - Người dùng khác chỉ có quyền đã được cấp qua nhóm.
 *
 * Lưu ý: đây chỉ là lớp hỗ trợ UX ở frontend. **Backend vẫn là lớp kiểm soát
 * bắt buộc** — mọi endpoint đều khai báo policy `Permission:{module}.{resource}.{action}`
 * và kiểm tra scope trong service layer.
 *
 * @param permission Mã quyền theo định dạng canonical `{module}.{resource}.{action}`.
 * @returns true nếu người dùng có quyền (hoặc là admin).
 */
export function useHasPermission(permission: string): boolean {
  const user = useAuthStore((state) => state.user);

  if (!user) return false;
  if (user.isAdmin) return true;

  return (user.permissions ?? []).includes(permission);
}

/**
 * Kiểm tra người dùng có **một trong** các mã quyền được truyền vào hay không.
 */
export function useHasAnyPermission(...permissions: string[]): boolean {
  const user = useAuthStore((state) => state.user);

  if (!user) return false;
  if (user.isAdmin) return true;

  const granted = user.permissions ?? [];
  return permissions.some((p) => granted.includes(p));
}

/**
 * Kiểm tra người dùng có **tất cả** các mã quyền được truyền vào hay không.
 */
export function useHasAllPermissions(...permissions: string[]): boolean {
  const user = useAuthStore((state) => state.user);

  if (!user) return false;
  if (user.isAdmin) return true;

  const granted = user.permissions ?? [];
  return permissions.every((p) => granted.includes(p));
}
