import { describe, expect, it } from 'vitest';
import { CalendarCheck } from 'lucide-react';
import area from '../area';
import { TA_TIMECARD_MANAGE_PERMISSION, TA_TIMECARD_VIEW_PERMISSION, TaTimecardPage } from '..';

describe('đăng ký khu vực Bảng công', () => {
  it('khoá khu vực trùng tên thư mục', () => {
    expect(area.key).toBe('timecard');
  });

  it('một màn: tuyến ta/timecards với quyền ta.timecard.view và trang TaTimecardPage', () => {
    expect(area.screens).toHaveLength(1);
    const [screen] = area.screens;
    expect(screen.path).toBe('ta/timecards');
    expect(screen.permission).toBe('ta.timecard.view');
    expect(screen.page).toBe(TaTimecardPage);
  });

  it('mục menu nhóm "Chấm công (TA)", thứ tự 10 (SortOrder của migration 0099)', () => {
    expect(area.screens[0].nav).toEqual({
      group: 'ta',
      order: 10,
      label: 'Bảng công',
      icon: CalendarCheck,
      keywords: 'bang cong tinh cong tinh lai cham cong timecard',
    });
  });

  it('mã quyền của khu vực', () => {
    expect(TA_TIMECARD_VIEW_PERMISSION).toBe('ta.timecard.view');
    expect(TA_TIMECARD_MANAGE_PERMISSION).toBe('ta.timecard.manage');
  });
});
