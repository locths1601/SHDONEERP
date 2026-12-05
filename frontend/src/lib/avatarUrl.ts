import { API_BASE_URL } from './apiClient';

/**
 * Ảnh đại diện: URL tuyệt đối / data URI giữ nguyên; đường dẫn tương đối từ API ghép với gốc máy chủ API.
 * Rỗng → `undefined` (component tự hiện chữ cái đầu).
 */
export function resolveAvatarUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  const v = value.trim();
  if (!v) return undefined;
  if (/^(https?:|data:|blob:)/i.test(v)) return v;
  const origin = API_BASE_URL.replace(/\/api\/v\d+\/?$/, '');
  return `${origin}${v.startsWith('/') ? '' : '/'}${v}`;
}
