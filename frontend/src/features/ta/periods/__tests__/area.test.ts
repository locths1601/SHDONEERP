import { describe, expect, it } from 'vitest';
import { CalendarClock } from 'lucide-react';
import area from '../area';
import { TA_PERIOD_MANAGE_PERMISSION, TA_PERIOD_VIEW_PERMISSION, TaPeriodsPage } from '..';

describe('đăng ký khu vực Kỳ công', () => {
  it('khoá khu vực trùng tên thư mục', () => {
    expect(area.key).toBe('periods');
  });

  it('một màn: tuyến ta/periods, xem bằng quyền xem bảng công (Q-PERM-1)', () => {
    expect(area.screens).toHaveLength(1);
    const [screen] = area.screens;
    expect(screen.path).toBe('ta/periods');
    expect(screen.permission).toBe('ta.timecard.view');
    expect(screen.page).toBe(TaPeriodsPage);
  });

  it('mục menu nhóm "Chấm công (TA)", thứ tự 20 (SortOrder của ta.periods trong migration 0099)', () => {
    expect(area.screens[0].nav).toMatchObject({ group: 'ta', order: 20, label: 'Kỳ công', icon: CalendarClock });
  });

  it('mã quyền của khu vực', () => {
    expect(TA_PERIOD_VIEW_PERMISSION).toBe('ta.timecard.view');
    expect(TA_PERIOD_MANAGE_PERMISSION).toBe('ta.period.manage');
  });
});
