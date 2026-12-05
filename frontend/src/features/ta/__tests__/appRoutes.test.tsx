import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { App } from '@/App';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { taSetupService } from '../setup';
import { taScheduleService } from '../schedule';

// jsdom không có ResizeObserver (thanh Tabs / lưới dùng để đo tràn)
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const signIn = (permissions: string[]) =>
  useAuthStore.setState({
    isAuthenticated: true,
    user: { id: 'u1', username: 'ta', email: 'ta@x', fullName: 'TA', mustChangePassword: false, isAdmin: false, permissions },
  });

const openApp = (url: string) => {
  window.history.pushState({}, '', url);
  return render(
    <ThemeProvider>
      <App />
    </ThemeProvider>
  );
};

const pageTitle = (name: string) => screen.findByRole('heading', { level: 1, name }, { timeout: 5000 });

/** Các tuyến chấm công trong khung ứng dụng thật (App.tsx) — phải giữ nguyên URL và quyền xem như trước khi tách. */
describe('App: tuyến chấm công do feature TA khai báo', () => {
  let leftTo: string | null;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    // Khung ứng dụng (header, chuông thông báo…) gọi API nền — không có mạng thật trong test.
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([]);
    vi.spyOn(taSetupService, 'list').mockResolvedValue([]);
    vi.spyOn(taSetupService, 'listLegalEntitySettings').mockResolvedValue([]);
    vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue({ items: [], page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } as never);
    // RequireAuth đưa người không đủ quyền sang /403 bằng window.location.href (jsdom không điều hướng thật).
    leftTo = null;
    const real = window.location;
    vi.stubGlobal(
      'location',
      new Proxy(real, {
        get: (target, prop) => {
          const value = Reflect.get(target, prop);
          return typeof value === 'function' ? value.bind(target) : value;
        },
        set: (target, prop, value) => {
          if (prop === 'href') {
            leftTo = String(value);
            return true;
          }
          return Reflect.set(target, prop, value);
        },
      })
    );
  });

  it('/ta/setup mở "Cấu hình chấm công" cho người có ta.setup.view', async () => {
    signIn(['ta.setup.view']);
    openApp('/ta/setup');
    expect(await pageTitle('Cấu hình chấm công')).toBeInTheDocument();
    expect(leftTo).toBeNull();
  });

  it('/ta/schedule mở "Lịch làm việc" cho người có ta.schedule.view', async () => {
    signIn(['ta.schedule.view']);
    openApp('/ta/schedule');
    expect(await pageTitle('Lịch làm việc')).toBeInTheDocument();
    expect(leftTo).toBeNull();
  });

  it.each([
    ['/ta/setup', 'ta.schedule.view', 'Cấu hình chấm công'],
    ['/ta/schedule', 'ta.setup.view', 'Lịch làm việc'],
  ])('%s: chỉ có %s thì bị đưa sang /403, không dựng trang', async (url, otherPermission, title) => {
    signIn([otherPermission]);
    openApp(url);
    await waitFor(() => expect(leftTo).toBe('/403'));
    expect(screen.queryByRole('heading', { level: 1, name: title })).not.toBeInTheDocument();
  });
});
