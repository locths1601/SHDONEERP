import { ApiResponse } from '../types/api';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3110/api/v1';
/** Gốc API — dùng cho điều hướng trình duyệt trực tiếp (vd bắt đầu đăng nhập SSO). */
export const API_BASE_URL = BASE_URL;

const ACCESS_TOKEN_KEY = 'shd_access_token';
const REFRESH_TOKEN_KEY = 'shd_refresh_token';

/** Người dùng của phiên, đúng hình dạng `UserDto` mà các endpoint `/auth/*` trả về. */
export interface SessionUser {
  id: string;
  username: string;
  email: string;
  fullName: string;
  mustChangePassword: boolean;
  isAdmin: boolean;
  permissions: string[];
}

interface RefreshedSession {
  accessToken: string;
  refreshToken: string;
  user?: SessionUser;
}

/** Thay đổi của phiên đăng nhập do `apiClient` phát hiện (làm mới token / phiên hết hạn). */
export type AuthSessionEvent = ({ type: 'refreshed' } & RefreshedSession) | { type: 'expired' };

type AuthSessionListener = (event: AuthSessionEvent) => void;

const sessionListeners = new Set<AuthSessionListener>();

/** Đăng ký nhận thay đổi phiên (vd `authStore` đồng bộ token / người dùng). Trả hàm huỷ đăng ký. */
export function onAuthSessionChange(listener: AuthSessionListener): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

function notifySession(event: AuthSessionEvent) {
  sessionListeners.forEach((listener) => listener(event));
}

/** Thông điệp khi máy chủ trả lỗi không kèm thân (401 / 403 do tầng xác thực của ASP.NET sinh ra). */
const DEFAULT_STATUS_MESSAGES: Record<number, string> = {
  401: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  403: 'Bạn không có quyền thực hiện thao tác này.',
};

/**
 * Endpoint tự mở / đóng phiên: 401 ở đây là câu trả lời cuối cùng, không được thử làm mới
 * (nếu không sẽ lặp: làm mới → 401 → làm mới …) và không được tự đăng xuất người dùng.
 */
const SESSION_ENDPOINTS = ['/auth/login', '/auth/refresh-token', '/auth/logout'];

function isSessionEndpoint(endpoint: string): boolean {
  const path = endpoint.split(/[?#]/)[0];
  return SESSION_ENDPOINTS.some((suffix) => path.endsWith(suffix));
}

/** Đọc envelope JSON; thân rỗng / không phải JSON không được làm mất mã trạng thái HTTP. */
async function readEnvelope<T>(response: Response): Promise<ApiResponse<T>> {
  try {
    return (await response.json()) as ApiResponse<T>;
  } catch {
    return { success: false };
  }
}

function toApiError(response: Response, json: ApiResponse<unknown>): Error {
  const error = new Error(json.error?.message || DEFAULT_STATUS_MESSAGES[response.status] || response.statusText || 'Lỗi kết nối máy chủ');
  (error as any).status = response.status;
  (error as any).code = json.error?.code;
  (error as any).details = json.error?.details;
  (error as any).traceId = json.traceId;
  return error;
}

class ApiClient {
  private getHeaders(): HeadersInit {
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };

    const token = localStorage.getItem(ACCESS_TOKEN_KEY);
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    return headers;
  }

  /**
   * Gửi request kèm access token hiện có; trả cả token đã dùng để biết token nào bị từ chối.
   * `jsonDefaults = false` (tải tệp): chỉ gắn Authorization, không ép header JSON.
   */
  private async send(url: string, options: RequestInit, jsonDefaults = true): Promise<{ response: Response; sentToken: string | null }> {
    const sentToken = localStorage.getItem(ACCESS_TOKEN_KEY);
    const defaultHeaders = this.getHeaders() as Record<string, string>;
    if (options.body instanceof FormData || !jsonDefaults) {
      delete defaultHeaders['Content-Type'];
    }
    if (!jsonDefaults) {
      delete defaultHeaders['Accept'];
    }
    const headers = { ...defaultHeaders, ...options.headers };
    const response = await fetch(url, { ...options, headers });
    return { response, sentToken };
  }

  /** Lần làm mới đang chạy — mọi request nhận 401 cùng lúc dùng chung, không gọi lặp. */
  private refreshInFlight: Promise<boolean> | null = null;

  /**
   * Lấy lại phiên dùng được sau khi `rejectedToken` bị 401. Trả `true` khi đã có access token khác để gọi lại.
   */
  private renewSession(rejectedToken: string | null): Promise<boolean> {
    // Token trong kho đã khác token vừa bị từ chối: một request khác hoặc tab khác đã làm mới xong.
    const storedToken = localStorage.getItem(ACCESS_TOKEN_KEY);
    if (storedToken && storedToken !== rejectedToken) return Promise.resolve(true);

    if (!this.refreshInFlight) {
      this.refreshInFlight = this.exchangeRefreshToken().finally(() => {
        this.refreshInFlight = null;
      });
    }
    return this.refreshInFlight;
  }

  /** Đổi refresh token lấy cặp token mới; trả `true` khi phiên đã được làm mới. */
  private async exchangeRefreshToken(): Promise<boolean> {
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (!refreshToken) {
      this.endSession();
      return false;
    }

    const response = await fetch(`${BASE_URL}/auth/refresh-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const json = await readEnvelope<RefreshedSession>(response);
    // Máy chủ đang lỗi (5xx) chưa nói gì về phiên: giữ token, để lần gọi sau thử lại.
    if (response.status >= 500) throw toApiError(response, json);
    if (!response.ok || !json.success || !json.data) {
      // Refresh token chỉ dùng được một lần. Nếu kho đã có refresh token khác thì tab khác vừa xoay vòng
      // trước ta: phiên vẫn sống, dùng cặp token của tab đó.
      const storedRefreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
      if (storedRefreshToken && storedRefreshToken !== refreshToken && localStorage.getItem(ACCESS_TOKEN_KEY)) {
        return true;
      }
      this.endSession();
      return false;
    }

    localStorage.setItem(ACCESS_TOKEN_KEY, json.data.accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, json.data.refreshToken);
    notifySession({ type: 'refreshed', accessToken: json.data.accessToken, refreshToken: json.data.refreshToken, user: json.data.user });
    return true;
  }

  /** Phiên không còn dùng được: xoá token, báo cho bên nghe, đưa người dùng về trang đăng nhập. */
  private endSession() {
    const hadSession = !!(localStorage.getItem(ACCESS_TOKEN_KEY) || localStorage.getItem(REFRESH_TOKEN_KEY));
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    if (hadSession) notifySession({ type: 'expired' });
    if (!window.location.pathname.includes('/login')) {
      window.location.href = '/login';
    }
  }

  /**
   * Gửi request; access token hết hạn (401) thì làm mới một lần rồi gọi lại đúng request này. Chỉ khi việc
   * làm mới bị từ chối thì phiên mới kết thúc (xem `exchangeRefreshToken`); lần gọi lại không lặp thêm.
   */
  private async sendKeepingSession(endpoint: string, options: RequestInit, jsonDefaults: boolean): Promise<Response> {
    const url = endpoint.startsWith('http') ? endpoint : `${BASE_URL}${endpoint}`;
    const first = await this.send(url, options, jsonDefaults);
    if (first.response.status === 401 && !isSessionEndpoint(endpoint) && (await this.renewSession(first.sentToken))) {
      return (await this.send(url, options, jsonDefaults)).response;
    }
    return first.response;
  }

  /**
   * Gọi API và trả nguyên `Response` — cho nội dung không nằm trong phong bì JSON (tải tệp, blob).
   * Cùng token và cùng cơ chế làm mới phiên với `request`; bên gọi tự kiểm `response.ok` và đọc thân.
   * Mọi lệnh tải tệp phải đi qua đây, không gọi `fetch` trực tiếp (guard: `src/test/guards/ruleGuards.test.ts`).
   */
  fetchRaw(endpoint: string, options: RequestInit = {}): Promise<Response> {
    return this.sendKeepingSession(endpoint, options, false);
  }

  async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    try {
      const response = await this.sendKeepingSession(endpoint, options, true);

      const json = await readEnvelope<T>(response);

      if (response.status === 403 && json.error?.code === 'PASSWORD_CHANGE_REQUIRED' && !window.location.pathname.startsWith('/change-password')) {
        window.location.href = '/change-password';
      }

      if (!response.ok || !json.success) {
        throw toApiError(response, json);
      }

      return json.data as T;
    } catch (err: any) {
      if (err.name === 'TypeError' && err.message.includes('fetch')) {
        const networkError = new Error('Không thể kết nối đến máy chủ Backend API. Vui lòng kiểm tra lại dịch vụ.');
        (networkError as any).code = 'NETWORK_ERROR';
        throw networkError;
      }
      throw err;
    }
  }

  get<T>(endpoint: string, params?: Record<string, any>): Promise<T> {
    let url = endpoint;
    if (params) {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, val]) => {
        if (val !== undefined && val !== null && val !== '') {
          searchParams.append(key, String(val));
        }
      });
      const queryString = searchParams.toString();
      if (queryString) {
        url += (url.includes('?') ? '&' : '?') + queryString;
      }
    }
    return this.request<T>(url, { method: 'GET' });
  }

  post<T>(endpoint: string, data?: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  upload<T>(endpoint: string, formData: FormData): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: formData,
    });
  }

  put<T>(endpoint: string, data: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  delete<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: 'DELETE' });
  }
}

export const apiClient = new ApiClient();
