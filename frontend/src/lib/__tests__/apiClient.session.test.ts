import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, onAuthSessionChange, type AuthSessionEvent } from '../apiClient';

/**
 * Phiên đăng nhập sống qua lúc access token hết hạn (ticket E02).
 * Kiểm thử ở ranh giới công khai `apiClient.*`; máy chủ được giả lập ở `fetch`.
 */

const ACCESS_KEY = 'shd_access_token';
const REFRESH_KEY = 'shd_refresh_token';

const USER = { id: 'u-1', username: 'someone', email: 's@example.test', fullName: 'Someone', mustChangePassword: false, isAdmin: false, permissions: [] };

const envelope = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const ok = (data: unknown) => envelope(200, { success: true, data });
/** 401 của JwtBearer: không có thân. */
const challenge = () => new Response(null, { status: 401 });

interface FakeApiOptions {
  /** Access token máy chủ đang chấp nhận. */
  acceptedAccess: string;
  /** Refresh token còn hiệu lực (null = không còn cái nào). */
  activeRefresh: string | null;
  /** Cặp token cấp ra khi làm mới thành công. */
  issue?: { accessToken: string; refreshToken: string };
  /** Trì hoãn phản hồi làm mới để các request khác kịp nhận 401. */
  refreshGate?: Promise<void>;
  /** Mã HTTP khi từ chối làm mới (API thật trả 400 INVALID_REFRESH_TOKEN). */
  refreshRejectStatus?: number;
  /** Đường dẫn luôn trả 401 dù token hợp lệ. */
  alwaysChallenge?: string[];
  /** Thay hẳn phản hồi của endpoint làm mới (mất mạng, lỗi máy chủ). */
  refreshOutcome?: () => Promise<Response>;
}

function installFakeApi(options: FakeApiOptions) {
  const state = { ...options };
  const calls: Array<{ path: string; token: string | null; body: unknown }> = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = new URL(String(input)).pathname.replace(/^.*\/api\/v1/, '');
    const auth = (init.headers as Record<string, string> | undefined)?.Authorization ?? null;
    const token = auth ? auth.replace(/^Bearer /, '') : null;
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ path, token, body });

    if (path === '/auth/refresh-token') {
      if (state.refreshGate) await state.refreshGate;
      if (state.refreshOutcome) return state.refreshOutcome();
      if (state.activeRefresh && body?.refreshToken === state.activeRefresh && state.issue) {
        state.acceptedAccess = state.issue.accessToken;
        state.activeRefresh = state.issue.refreshToken;
        return ok({ ...state.issue, expiresInSeconds: 3600, user: USER });
      }
      return envelope(state.refreshRejectStatus ?? 400, { success: false, error: { code: 'INVALID_REFRESH_TOKEN', message: 'Phiên làm việc không hợp lệ hoặc đã hết hạn.' } });
    }
    if (path === '/auth/login') {
      return envelope(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Sai thông tin.' } });
    }
    if (token !== state.acceptedAccess || state.alwaysChallenge?.includes(path)) return challenge();
    return ok({ path });
  });

  vi.stubGlobal('fetch', fetchMock);
  return {
    calls,
    callsTo: (path: string) => calls.filter((c) => c.path === path),
  };
}

describe('apiClient — giữ phiên đăng nhập khi access token hết hạn', () => {
  let events: AuthSessionEvent[];
  let unsubscribe: () => void;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('location', { pathname: '/ta/shifts', href: 'http://localhost/ta/shifts' });
    events = [];
    unsubscribe = onAuthSessionChange((e) => events.push(e));
  });

  afterEach(() => {
    unsubscribe();
    vi.unstubAllGlobals();
  });

  it('token hết hạn → làm mới một lần → gọi lại request gốc thành công', async () => {
    localStorage.setItem(ACCESS_KEY, 'access-old');
    localStorage.setItem(REFRESH_KEY, 'refresh-1');
    const api = installFakeApi({
      acceptedAccess: 'access-new',
      activeRefresh: 'refresh-1',
      issue: { accessToken: 'access-new', refreshToken: 'refresh-2' },
    });

    const data = await apiClient.get<{ path: string }>('/ta/shifts');

    expect(data).toEqual({ path: '/ta/shifts' });
    expect(api.callsTo('/auth/refresh-token')).toHaveLength(1);
    expect(api.callsTo('/auth/refresh-token')[0].body).toEqual({ refreshToken: 'refresh-1' });
    expect(api.callsTo('/ta/shifts').map((c) => c.token)).toEqual(['access-old', 'access-new']);
    expect(localStorage.getItem(ACCESS_KEY)).toBe('access-new');
    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-2');
    expect(events).toEqual([{ type: 'refreshed', accessToken: 'access-new', refreshToken: 'refresh-2', user: USER }]);
    expect(window.location.href).toBe('http://localhost/ta/shifts');
  });

  it('nhiều request cùng nhận 401 → chỉ một lần gọi làm mới, tất cả được gọi lại', async () => {
    localStorage.setItem(ACCESS_KEY, 'access-old');
    localStorage.setItem(REFRESH_KEY, 'refresh-1');
    let openGate!: () => void;
    const api = installFakeApi({
      acceptedAccess: 'access-new',
      activeRefresh: 'refresh-1',
      issue: { accessToken: 'access-new', refreshToken: 'refresh-2' },
      refreshGate: new Promise<void>((resolve) => { openGate = resolve; }),
    });

    const pending = Promise.all([
      apiClient.get<{ path: string }>('/ta/shifts'),
      apiClient.get<{ path: string }>('/notifications/unread-count'),
      apiClient.post<{ path: string }>('/ta/shifts/search', { page: 1 }),
    ]);
    // Cả ba đã nhận 401 và đang chờ chung một lần làm mới.
    await vi.waitFor(() => expect(api.callsTo('/auth/refresh-token').length).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    openGate();

    const results = await pending;

    expect(results.map((r) => r.path)).toEqual(['/ta/shifts', '/notifications/unread-count', '/ta/shifts/search']);
    expect(api.callsTo('/auth/refresh-token')).toHaveLength(1);
    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-2');
    expect(events.filter((e) => e.type === 'refreshed')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'expired')).toHaveLength(0);
  });

  it('làm mới thất bại → đăng xuất đúng một lần và về trang đăng nhập', async () => {
    localStorage.setItem(ACCESS_KEY, 'access-old');
    localStorage.setItem(REFRESH_KEY, 'refresh-revoked');
    localStorage.setItem('shd_user', JSON.stringify(USER));
    const api = installFakeApi({ acceptedAccess: 'access-new', activeRefresh: null });

    const results = await Promise.allSettled([
      apiClient.get('/ta/shifts'),
      apiClient.get('/notifications/unread-count'),
    ]);

    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(results.map((r) => (r as PromiseRejectedResult).reason.status)).toEqual([401, 401]);
    expect(api.callsTo('/auth/refresh-token')).toHaveLength(1);
    expect(events).toEqual([{ type: 'expired' }]);
    expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull();
    expect(window.location.href).toBe('/login');
    // Request gốc không được gọi lại khi phiên đã hết.
    expect(api.callsTo('/ta/shifts')).toHaveLength(1);
  });

  it('401 từ chính endpoint đăng nhập / làm mới không kích hoạt làm mới, không đăng xuất, không lặp', async () => {
    localStorage.setItem(ACCESS_KEY, 'access-old');
    localStorage.setItem(REFRESH_KEY, 'refresh-revoked');
    vi.stubGlobal('location', { pathname: '/some/page', href: 'http://localhost/some/page' });
    const api = installFakeApi({ acceptedAccess: 'access-new', activeRefresh: null, refreshRejectStatus: 401 });

    const login = await apiClient.post('/auth/login', { usernameOrEmail: 'x', password: 'y' }).catch((e) => e);
    const refresh = await apiClient.post('/auth/refresh-token', { refreshToken: 'refresh-revoked' }).catch((e) => e);

    expect(login).toMatchObject({ status: 401, message: 'Sai thông tin.' });
    expect(refresh).toMatchObject({ status: 401, code: 'INVALID_REFRESH_TOKEN' });
    expect(api.callsTo('/auth/login')).toHaveLength(1);
    expect(api.callsTo('/auth/refresh-token')).toHaveLength(1);
    expect(events).toEqual([]);
    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-revoked');
    expect(window.location.href).toBe('http://localhost/some/page');
  });

  it('endpoint làm mới trả 401 khi đang làm mới ngầm → đăng xuất một lần, không gọi lặp', async () => {
    localStorage.setItem(ACCESS_KEY, 'access-old');
    localStorage.setItem(REFRESH_KEY, 'refresh-revoked');
    const api = installFakeApi({ acceptedAccess: 'access-new', activeRefresh: null, refreshRejectStatus: 401 });

    const error = await apiClient.get('/ta/shifts').catch((e) => e);

    expect(error).toMatchObject({ status: 401 });
    expect(api.callsTo('/auth/refresh-token')).toHaveLength(1);
    expect(api.callsTo('/ta/shifts')).toHaveLength(1);
    expect(events).toEqual([{ type: 'expired' }]);
  });

  it('request gọi lại vẫn 401 sau khi làm mới thành công → báo lỗi 401, không làm mới lần hai, không đăng xuất', async () => {
    localStorage.setItem(ACCESS_KEY, 'access-old');
    localStorage.setItem(REFRESH_KEY, 'refresh-1');
    const api = installFakeApi({
      acceptedAccess: 'access-new',
      activeRefresh: 'refresh-1',
      issue: { accessToken: 'access-new', refreshToken: 'refresh-2' },
      alwaysChallenge: ['/ta/shifts'],
    });

    const error = await apiClient.get('/ta/shifts').catch((e) => e);

    expect(error).toMatchObject({ status: 401 });
    expect(api.callsTo('/auth/refresh-token')).toHaveLength(1);
    expect(api.callsTo('/ta/shifts')).toHaveLength(2);
    // Chỉ khi chính việc làm mới thất bại mới đưa người dùng về trang đăng nhập.
    expect(events.map((e) => e.type)).toEqual(['refreshed']);
    expect(localStorage.getItem(ACCESS_KEY)).toBe('access-new');
    expect(window.location.href).toBe('http://localhost/ta/shifts');
  });

  it.each([
    ['mất kết nối', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['máy chủ lỗi 503', () => Promise.resolve(new Response(null, { status: 503 }))],
  ])('làm mới không có câu trả lời dứt khoát (%s) → giữ phiên, không đăng xuất', async (_label, refreshOutcome) => {
    localStorage.setItem(ACCESS_KEY, 'access-old');
    localStorage.setItem(REFRESH_KEY, 'refresh-1');
    const api = installFakeApi({ acceptedAccess: 'access-new', activeRefresh: 'refresh-1', refreshOutcome });

    const error = await apiClient.get('/ta/shifts').catch((e) => e);

    expect(error).toBeInstanceOf(Error);
    expect(api.callsTo('/auth/refresh-token')).toHaveLength(1);
    expect(events).toEqual([]);
    expect(localStorage.getItem(ACCESS_KEY)).toBe('access-old');
    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-1');
    expect(window.location.href).toBe('http://localhost/ta/shifts');
  });

  it('tab khác đã làm mới trước (token trong kho đã đổi) → gọi lại bằng token mới, không làm mới thêm', async () => {
    localStorage.setItem(ACCESS_KEY, 'access-old');
    localStorage.setItem(REFRESH_KEY, 'refresh-1');
    const api = installFakeApi({ acceptedAccess: 'access-new', activeRefresh: 'refresh-2' });
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await realFetch(input, init);
      // Trong lúc request này đang bay, tab khác đã xoay vòng xong cặp token.
      if (response.status === 401 && localStorage.getItem(ACCESS_KEY) === 'access-old') {
        localStorage.setItem(ACCESS_KEY, 'access-new');
        localStorage.setItem(REFRESH_KEY, 'refresh-2');
      }
      return response;
    }));

    const data = await apiClient.get<{ path: string }>('/ta/shifts');

    expect(data).toEqual({ path: '/ta/shifts' });
    expect(api.callsTo('/auth/refresh-token')).toHaveLength(0);
    expect(api.callsTo('/ta/shifts').map((c) => c.token)).toEqual(['access-old', 'access-new']);
    expect(events.filter((e) => e.type === 'expired')).toHaveLength(0);
    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-2');
  });

  it('làm mới bị từ chối vì tab khác vừa xoay vòng refresh token → dùng cặp token của tab kia, không đăng xuất', async () => {
    localStorage.setItem(ACCESS_KEY, 'access-old');
    localStorage.setItem(REFRESH_KEY, 'refresh-1');
    const api = installFakeApi({
      acceptedAccess: 'access-new',
      activeRefresh: 'refresh-2',
      // refresh-1 đã bị tab kia dùng mất; tab kia ghi cặp mới vào kho ngay trước khi ta nhận lời từ chối.
      refreshOutcome: async () => {
        localStorage.setItem(ACCESS_KEY, 'access-new');
        localStorage.setItem(REFRESH_KEY, 'refresh-2');
        return envelope(400, { success: false, error: { code: 'INVALID_REFRESH_TOKEN', message: 'Hết hạn.' } });
      },
    });

    const data = await apiClient.get<{ path: string }>('/ta/shifts');

    expect(data).toEqual({ path: '/ta/shifts' });
    expect(api.callsTo('/auth/refresh-token')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'expired')).toHaveLength(0);
    expect(localStorage.getItem(ACCESS_KEY)).toBe('access-new');
    expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-2');
    expect(window.location.href).toBe('http://localhost/ta/shifts');
  });

  it('403 không kèm thân (thiếu quyền ở tầng endpoint) → lỗi mang status 403, phiên giữ nguyên', async () => {
    localStorage.setItem(ACCESS_KEY, 'access-new');
    localStorage.setItem(REFRESH_KEY, 'refresh-1');
    const api = installFakeApi({ acceptedAccess: 'access-new', activeRefresh: 'refresh-1' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 403 })));

    const error = await apiClient.get('/ta/shifts').catch((e) => e);

    expect(error).toMatchObject({ status: 403, message: 'Bạn không có quyền thực hiện thao tác này.' });
    expect(api.callsTo('/auth/refresh-token')).toHaveLength(0);
    expect(events).toEqual([]);
    expect(localStorage.getItem(ACCESS_KEY)).toBe('access-new');
    expect(window.location.href).toBe('http://localhost/ta/shifts');
  });

  // Tải tệp (blob) đi qua `fetchRaw` thay vì `fetch` trần, nên cũng sống qua lúc access token hết hạn (ticket E03).
  describe('fetchRaw — tải tệp nhị phân', () => {
    it('token hết hạn → làm mới một lần → gọi lại và trả Response của tệp', async () => {
      localStorage.setItem(ACCESS_KEY, 'access-old');
      localStorage.setItem(REFRESH_KEY, 'refresh-1');
      const api = installFakeApi({
        acceptedAccess: 'access-new',
        activeRefresh: 'refresh-1',
        issue: { accessToken: 'access-new', refreshToken: 'refresh-2' },
      });

      const response = await apiClient.fetchRaw('/documents/7/download');

      expect(response.ok).toBe(true);
      expect(await response.json()).toEqual({ success: true, data: { path: '/documents/7/download' } });
      expect(api.callsTo('/auth/refresh-token')).toHaveLength(1);
      expect(api.callsTo('/documents/7/download').map((c) => c.token)).toEqual(['access-old', 'access-new']);
      expect(localStorage.getItem(ACCESS_KEY)).toBe('access-new');
      expect(window.location.href).toBe('http://localhost/ta/shifts');
    });

    it('phản hồi lỗi (403, 404…) được trả nguyên cho bên gọi tự đọc thông điệp, không ném lỗi, không làm mới', async () => {
      localStorage.setItem(ACCESS_KEY, 'access-new');
      localStorage.setItem(REFRESH_KEY, 'refresh-1');
      const api = installFakeApi({ acceptedAccess: 'access-new', activeRefresh: 'refresh-1' });
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: false, error: { message: 'Không tìm thấy tệp.' } }), { status: 404 })));

      const response = await apiClient.fetchRaw('/documents/7/download');

      expect(response.status).toBe(404);
      expect((await response.json()).error.message).toBe('Không tìm thấy tệp.');
      expect(api.callsTo('/auth/refresh-token')).toHaveLength(0);
      expect(events).toEqual([]);
    });

    it('chỉ gắn Authorization và header của bên gọi — không ép Content-Type JSON lên yêu cầu tải tệp', async () => {
      localStorage.setItem(ACCESS_KEY, 'access-new');
      const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('file', { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      await apiClient.fetchRaw('/students/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      await apiClient.fetchRaw('/students/import/template');

      expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', body: '{}', headers: { Authorization: 'Bearer access-new', 'Content-Type': 'application/json' } });
      expect(fetchMock.mock.calls[1][1]?.headers).toEqual({ Authorization: 'Bearer access-new' });
    });

    it('làm mới thất bại → trả 401 cho bên gọi và phiên kết thúc như mọi request khác', async () => {
      localStorage.setItem(ACCESS_KEY, 'access-old');
      localStorage.setItem(REFRESH_KEY, 'refresh-dead');
      installFakeApi({ acceptedAccess: 'access-new', activeRefresh: null });

      const response = await apiClient.fetchRaw('/documents/7/download');

      expect(response.status).toBe(401);
      expect(events).toEqual([{ type: 'expired' }]);
      expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
      expect(window.location.href).toBe('/login');
    });
  });
});
