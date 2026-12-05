import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../../lib/apiClient';
import { useAuthStore, type AuthUser } from '../authStore';

/**
 * `authStore` phải đi cùng phiên mà `apiClient` vừa làm mới / vừa kết thúc (ticket E02):
 * các nơi đọc `useAuthStore.getState().accessToken` không được cầm token cũ.
 */

const user = (permissions: string[]): AuthUser => ({
  id: 'u-1', username: 'someone', email: 's@example.test', fullName: 'Someone',
  mustChangePassword: false, isAdmin: false, permissions,
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Máy chủ giả: chỉ chấp nhận `access-new`; làm mới thành công khi `refreshWorks`. */
function installFakeApi(refreshWorks: boolean) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith('/auth/refresh-token')) {
      return refreshWorks
        ? json(200, { success: true, data: { accessToken: 'access-new', refreshToken: 'refresh-2', expiresInSeconds: 3600, user: user(['ta.shift.view']) } })
        : json(400, { success: false, error: { code: 'INVALID_REFRESH_TOKEN', message: 'Hết hạn.' } });
    }
    const auth = (init.headers as Record<string, string> | undefined)?.Authorization;
    return auth === 'Bearer access-new' ? json(200, { success: true, data: 'ok' }) : new Response(null, { status: 401 });
  }));
}

describe('authStore — đồng bộ với phiên do apiClient quản lý', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('location', { pathname: '/ta/shifts', href: 'http://localhost/ta/shifts' });
    useAuthStore.getState().setAuth(user([]), 'access-old', 'refresh-1');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sau khi làm mới token: store cầm token mới và quyền mới nhất của người dùng', async () => {
    installFakeApi(true);

    await apiClient.get('/ta/shifts');

    const state = useAuthStore.getState();
    expect(state.accessToken).toBe('access-new');
    expect(state.token).toBe('access-new');
    expect(state.isAuthenticated).toBe(true);
    expect(state.hasPermission('ta.shift.view')).toBe(true);
    expect(JSON.parse(localStorage.getItem('shd_user')!).permissions).toEqual(['ta.shift.view']);
  });

  it('khi phiên hết hạn hẳn: store về trạng thái chưa đăng nhập và xoá người dùng đã lưu', async () => {
    installFakeApi(false);

    await apiClient.get('/ta/shifts').catch(() => undefined);

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.user).toBeNull();
    expect(state.accessToken).toBeNull();
    expect(localStorage.getItem('shd_user')).toBeNull();
    expect(localStorage.getItem('shd_refresh_token')).toBeNull();
  });

  it('tab khác làm mới token: store của tab này cầm theo token và người dùng mới', () => {
    // Tab kia ghi vào localStorage dùng chung; trình duyệt báo cho tab này bằng sự kiện `storage`.
    localStorage.setItem('shd_access_token', 'access-from-other-tab');
    localStorage.setItem('shd_user', JSON.stringify(user(['ta.shift.view'])));
    window.dispatchEvent(new StorageEvent('storage', { key: 'shd_access_token', newValue: 'access-from-other-tab', storageArea: localStorage }));

    const state = useAuthStore.getState();
    expect(state.accessToken).toBe('access-from-other-tab');
    expect(state.isAuthenticated).toBe(true);
    expect(state.hasPermission('ta.shift.view')).toBe(true);
  });

  it('tab khác đăng xuất: store của tab này cũng về trạng thái chưa đăng nhập', () => {
    localStorage.removeItem('shd_access_token');
    localStorage.removeItem('shd_user');
    window.dispatchEvent(new StorageEvent('storage', { key: 'shd_access_token', newValue: null, storageArea: localStorage }));

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.user).toBeNull();
    expect(state.accessToken).toBeNull();
  });
});
