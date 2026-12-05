import { useQuery } from '@tanstack/react-query';
import { API_BASE_URL, apiClient } from '@/lib/apiClient';
import type { LoginResult } from '@/features/identity/services/authService';

/** SSO Microsoft / Google (migration 20261127_0070; thiết kế §5.6 — backend xử lý OIDC). */
export type SsoProvider = 'Microsoft' | 'Google';

export interface SsoProviderInfo { provider: SsoProvider; displayName: string }

export interface UserExternalLogin {
  id: string;
  provider: SsoProvider;
  emailAtLink?: string | null;
  linkedAtUtc: string;
  lastUsedAtUtc?: string | null;
}

const BIND_KEY = 'shd_sso_bind';

/**
 * Giá trị ngẫu nhiên gắn lượt đăng nhập SSO với đúng tab đã bấm nút (sessionStorage theo tab):
 * mã đăng nhập do trình duyệt khác tạo ra sẽ không đổi được (chống login CSRF).
 */
export const ssoBind = {
  create: () => {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const value = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    try { sessionStorage.setItem(BIND_KEY, value); } catch { /* chế độ riêng tư: đổi mã sẽ báo lỗi, người dùng thử lại */ }
    return value;
  },
  take: () => {
    try {
      const value = sessionStorage.getItem(BIND_KEY);
      sessionStorage.removeItem(BIND_KEY);
      return value;
    } catch { return null; }
  },
};

export const ssoService = {
  providers: () => apiClient.get<SsoProviderInfo[]>('/auth/sso/providers'),
  /** Điều hướng toàn trang (không phải fetch): backend chuyển tiếp sang trang đăng nhập của nhà cung cấp. */
  startUrl: (provider: SsoProvider, bind: string) => `${API_BASE_URL}/auth/sso/${provider}/start?bind=${encodeURIComponent(bind)}`,
  exchange: (code: string, bind: string | null) => apiClient.post<LoginResult>('/auth/sso/exchange', { code, bind }),
  startLink: (provider: SsoProvider) => apiClient.post<{ url: string }>(`/auth/sso/${provider}/link`),
  /** Xác nhận liên kết bằng token của người đang đăng nhập — chỉ đúng người đã bắt đầu mới thành công. */
  confirmLink: (code: string) => apiClient.post<{ provider: string }>('/auth/sso/link/confirm', { code }),
  myLinks: () => apiClient.get<UserExternalLogin[]>('/auth/sso/my-links'),
};

export const useSsoProviders = () =>
  useQuery({ queryKey: ['sso', 'providers'], queryFn: ssoService.providers, staleTime: 5 * 60_000, retry: false });

export const useMySsoLinks = () => useQuery({ queryKey: ['sso', 'my-links'], queryFn: ssoService.myLinks });

export const PROVIDER_LABEL: Record<string, string> = { Microsoft: 'Microsoft', Google: 'Google' };
