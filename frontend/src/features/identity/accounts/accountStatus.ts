import type { StatusTone } from '@/components/common/StatusBadge';

export type AccountStatus = 'Active' | 'Locked' | 'MustChangePassword';

export const ACCOUNT_STATUS: Record<AccountStatus, { label: string; tone: StatusTone }> = {
  Active: { label: 'Hoạt động', tone: 'success' },
  MustChangePassword: { label: 'Chờ đổi mật khẩu', tone: 'warning' },
  Locked: { label: 'Đã khóa', tone: 'danger' },
};

/** Trạng thái hiển thị của tài khoản: khóa ưu tiên hơn "chờ đổi mật khẩu". */
export function deriveAccountStatus(u: { isActive: boolean; mustChangePassword: boolean }): AccountStatus {
  if (!u.isActive) return 'Locked';
  if (u.mustChangePassword) return 'MustChangePassword';
  return 'Active';
}

export const LOCK_SOURCE_LABEL: Record<string, string> = {
  Admin: 'Quản trị viên khóa',
  Hrm: 'Khóa do nghỉ việc (Nhân sự)',
};

export const lockSourceLabel = (source?: string | null) => (source ? LOCK_SOURCE_LABEL[source] ?? source : null);

/** Phương thức đăng nhập hiển thị trong danh sách (đợt 1 chỉ có mật khẩu; SSO ở đợt 3). */
export const loginMethodLabel = (hasPassword: boolean, hasSso = false) =>
  hasPassword ? (hasSso ? 'Mật khẩu + SSO' : 'Mật khẩu') : hasSso ? 'SSO (Microsoft / Google)' : 'Chưa có mật khẩu (SSO)';
