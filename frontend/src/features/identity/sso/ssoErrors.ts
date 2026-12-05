/**
 * Mã lỗi SSO từ backend (callback chỉ mang mã trên URL) → thông điệp tiếng Việt.
 * Thiết kế: docs/superpowers/specs/2026-11-27-account-admin-design.md §5.6.
 */
const MESSAGES: Record<string, string> = {
  SSO_PROVIDER_DISABLED: 'Đăng nhập bằng nhà cung cấp này chưa được bật.',
  SSO_PROVIDER_ERROR: 'Không kết nối được nhà cung cấp đăng nhập. Vui lòng thử lại.',
  SSO_TOKEN_INVALID: 'Phản hồi đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.',
  SSO_TENANT_NOT_ALLOWED: 'Tài khoản Microsoft này không thuộc tổ chức được phép đăng nhập. Hãy dùng tài khoản công ty.',
  SSO_DOMAIN_NOT_ALLOWED: 'Tài khoản Google này không thuộc tên miền công ty. Hãy dùng email công ty.',
  SSO_EMAIL_NOT_VERIFIED: 'Email tài khoản Google chưa được xác minh.',
  SSO_STATE_INVALID: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng bắt đầu lại.',
  SSO_CODE_INVALID: 'Phiên đăng nhập đã hết hạn hoặc đã được dùng. Vui lòng đăng nhập lại.',
  SSO_CANCELLED: 'Bạn đã hủy đăng nhập.',
  SSO_NO_MATCH: 'Email này chưa gắn với hồ sơ nhân sự đang làm việc — liên hệ bộ phận Nhân sự để cập nhật email công việc.',
  SSO_ADMIN_MUST_LINK: 'Tài khoản quản trị không tự liên kết SSO. Hãy đăng nhập bằng mật khẩu rồi liên kết trong Tài khoản của tôi.',
  SSO_LINKED_TO_OTHER: 'Tài khoản Microsoft / Google này đã liên kết với một người dùng khác.',
  SSO_PROVIDER_ALREADY_LINKED: 'Tài khoản của bạn đã liên kết một tài khoản khác của nhà cung cấp này — liên hệ quản trị hệ thống để gỡ liên kết cũ.',
  USER_INACTIVE: 'Tài khoản người dùng đã bị khóa hoặc tạm ngưng.',
};

const FALLBACK = 'Đăng nhập không thành công. Vui lòng thử lại.';

export const ssoErrorMessage = (code?: string | null) => (code && MESSAGES[code]) || FALLBACK;

export type SsoFragment =
  | { kind: 'code'; code: string; linkMode: boolean }
  | { kind: 'linkCode'; code: string; linkMode: boolean }
  | { kind: 'error'; code: string; linkMode: boolean };

/** Đọc phần #… mà backend gắn khi chuyển về trang /login/sso-callback. */
export function parseSsoFragment(hash: string): SsoFragment {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const linkMode = params.get('mode') === 'link';
  const code = params.get('code');
  if (code) return { kind: 'code', code, linkMode };
  const linkCode = params.get('linkCode');
  if (linkCode) return { kind: 'linkCode', code: linkCode, linkMode };
  return { kind: 'error', code: params.get('error') || 'SSO_STATE_INVALID', linkMode };
}
