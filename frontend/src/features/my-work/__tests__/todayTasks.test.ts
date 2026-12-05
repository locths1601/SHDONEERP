import { describe, expect, it } from 'vitest';
import { LEAVING_SOON_DAYS, TODAY_TASKS, visibleTasks, type TodayTask } from '../TodayTasksPanel';
import { isResendable } from '@/features/system-email/api';

describe('Việc cần làm hôm nay', () => {
  it('chỉ hiện việc có số > 0, theo thứ tự cố định, bỏ mã lạ', () => {
    const items = [
      { code: 'EMAIL_FAILED', count: 2, urgentCount: 2 },
      { code: 'OFFBOARDING_APPROVAL', count: 0, urgentCount: 0 },
      { code: 'MY_EXIT_INTERVIEW', count: 1, urgentCount: 0 },
      { code: 'SOMETHING_NEW', count: 5, urgentCount: 0 },
    ] as unknown as TodayTask[];
    expect(visibleTasks(items).map((t) => t.code)).toEqual(['MY_EXIT_INTERVIEW', 'EMAIL_FAILED']);
  });

  it('liên kết "sắp nghỉ" lọc đúng khoảng ngày làm việc cuối', () => {
    expect(TODAY_TASKS.OFFBOARDING_LEAVING_SOON.href('2026-11-27'))
      .toBe('/hrm/offboarding?status=Recorded&lastDayFrom=2026-11-27&lastDayTo=2026-12-04');
    expect(LEAVING_SOON_DAYS).toBe(7);
    expect(TODAY_TASKS.HR_ACTION_APPROVAL.href('2026-11-27')).toBe('/approvals?tab=hr-actions');
  });
});

describe('Hàng đợi email — gửi lại', () => {
  it('chỉ mail lỗi / ghi ra thư mục thử và có địa chỉ', () => {
    expect(isResendable({ status: 'Failed', toAddress: 'a@x.vn' })).toBe(true);
    expect(isResendable({ status: 'Dropped', toAddress: 'a@x.vn' })).toBe(true);
    expect(isResendable({ status: 'Sent', toAddress: 'a@x.vn' })).toBe(false);
    expect(isResendable({ status: 'Pending', toAddress: 'a@x.vn' })).toBe(false);
    expect(isResendable({ status: 'Failed', toAddress: ' ' })).toBe(false);
  });
});
