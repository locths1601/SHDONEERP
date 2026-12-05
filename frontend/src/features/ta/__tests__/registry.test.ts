import { describe, expect, it } from 'vitest';
import { AlarmClock, CalendarDays, Settings2 } from 'lucide-react';
import { TA_AREAS, TA_ROUTES, collectTaNavEntries, collectTaRoutes, taNavEntries } from '../registry';
import { defineTaArea } from '../shared';
import { TaSchedulePage, TaSetupPage } from '..';

const PageA = () => null;
const PageB = () => null;
const PageC = () => null;

const logs = defineTaArea({
  key: 'logs',
  screens: [
    { path: 'ta/logs', permission: 'ta.log.view', page: PageA, nav: { group: 'ta', order: 40, label: 'Log chấm công', icon: AlarmClock, keywords: 'log' } },
    // Màn chi tiết: có tuyến nhưng không có mục menu.
    { path: 'ta/logs/:id', permission: 'ta.log.view', page: PageB },
  ],
});

const mine = defineTaArea({
  key: 'my-attendance',
  screens: [
    { path: 'me/attendance', permission: null, page: PageC, nav: { group: 'me', order: 10, label: 'Công của tôi', icon: CalendarDays } },
    { path: 'ta/timecards', permission: 'ta.timecard.view', page: PageA, nav: { group: 'ta', order: 10, label: 'Bảng công', icon: CalendarDays } },
  ],
});

describe('gom đăng ký khu vực TA', () => {
  it('mỗi màn là một tuyến, giữ đúng đường dẫn, quyền và trang', () => {
    expect(collectTaRoutes([logs, mine])).toEqual([
      { path: 'ta/logs', permission: 'ta.log.view', page: PageA },
      { path: 'ta/logs/:id', permission: 'ta.log.view', page: PageB },
      { path: 'me/attendance', permission: null, page: PageC },
      { path: 'ta/timecards', permission: 'ta.timecard.view', page: PageA },
    ]);
  });

  it('mục menu: chỉ màn có `nav` của đúng nhóm, xếp theo `order` bất kể thứ tự nạp khu vực; href = "/" + path', () => {
    const expected = [
      { label: 'Bảng công', href: '/ta/timecards', permission: 'ta.timecard.view', icon: CalendarDays, keywords: undefined },
      { label: 'Log chấm công', href: '/ta/logs', permission: 'ta.log.view', icon: AlarmClock, keywords: 'log' },
    ];
    expect(collectTaNavEntries([logs, mine], 'ta')).toEqual(expected);
    expect(collectTaNavEntries([mine, logs], 'ta')).toEqual(expected);
    expect(collectTaNavEntries([logs, mine], 'me')).toEqual([
      { label: 'Công của tôi', href: '/me/attendance', permission: null, icon: CalendarDays, keywords: undefined },
    ]);
  });
});

/**
 * Sổ đăng ký thật. Các kiểm tra dưới đây không liệt kê "toàn bộ" khu vực nên khu vực mới KHÔNG phải sửa file này —
 * mỗi khu vực tự kiểm đăng ký của mình trong `<khu vực>/__tests__/`.
 */
describe('sổ đăng ký TA (tự nạp mọi `<khu vực>/area.ts`)', () => {
  it('nạp được khu vực thiết lập và lịch làm việc của TA-1; khoá khu vực không trùng', () => {
    const keys = TA_AREAS.map((a) => a.key);
    expect(keys).toEqual(expect.arrayContaining(['schedule', 'setup']));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('tuyến TA-1 giữ nguyên: /ta/schedule và /ta/setup với đúng quyền xem và đúng trang', () => {
    expect(TA_ROUTES).toContainEqual({ path: 'ta/schedule', permission: 'ta.schedule.view', page: TaSchedulePage });
    expect(TA_ROUTES).toContainEqual({ path: 'ta/setup', permission: 'ta.setup.view', page: TaSetupPage });
  });

  it('menu nhóm "Chấm công (TA)" giữ nguyên 2 mục TA-1, "Lịch làm việc" đứng trước "Cấu hình chấm công"', () => {
    const entries = taNavEntries('ta');
    expect(entries).toContainEqual({
      label: 'Lịch làm việc',
      href: '/ta/schedule',
      permission: 'ta.schedule.view',
      icon: CalendarDays,
      keywords: 'lich lam viec gan lich mau tuan doi ca theo ngay lich nhan vien schedule shift',
    });
    expect(entries).toContainEqual({
      label: 'Cấu hình chấm công',
      href: '/ta/setup',
      permission: 'ta.setup.view',
      icon: Settings2,
      keywords: 'cau hinh cham cong ca lam viec mau ngay mau tuan quy tac log tre som he so ot loai nghi phap nhan',
    });
    const hrefs = entries.map((e) => e.href);
    expect(hrefs.indexOf('/ta/schedule')).toBeLessThan(hrefs.indexOf('/ta/setup'));
  });

  it('không trùng đường dẫn tuyến, không trùng mục menu giữa các khu vực', () => {
    const paths = TA_ROUTES.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
    const hrefs = [...taNavEntries('ta'), ...taNavEntries('me')].map((e) => e.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});
