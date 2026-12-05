import { describe, expect, it } from 'vitest';
import { parseQuickTitle } from '../components/QuickAddTask';
import { buildStandupText } from '../components/StandupSummaryModal';
import { addDays, endOfMonth, friendlyDate, mondayOf, sundayOf, todayIso, type MyDay } from '../types';

describe('parseQuickTitle', () => {
  const defaults = { date: '2026-11-16', session: 'AllDay' as const };

  it('giữ nguyên tiêu đề không có ký hiệu', () => {
    expect(parseQuickTitle('Gọi học viên', defaults)).toEqual({ title: 'Gọi học viên', priority: 'Normal', session: 'AllDay', date: '2026-11-16' });
  });

  it('nhận ! và !! làm ưu tiên', () => {
    expect(parseQuickTitle('Gửi hồ sơ !', defaults).priority).toBe('High');
    expect(parseQuickTitle('Gửi hồ sơ !!', defaults).priority).toBe('Urgent');
    expect(parseQuickTitle('Gửi hồ sơ !!', defaults).title).toBe('Gửi hồ sơ');
  });

  it('nhận #sáng #chiều có hoặc không dấu', () => {
    expect(parseQuickTitle('Họp #sáng', defaults).session).toBe('Morning');
    expect(parseQuickTitle('Họp #chieu', defaults).session).toBe('Afternoon');
  });

  it('nhận @mai thành ngày mai, giữ ký hiệu lạ trong tiêu đề', () => {
    const r = parseQuickTitle('Nộp báo cáo @mai #abc', defaults);
    expect(r.date).toBe(addDays(todayIso(), 1));
    expect(r.title).toBe('Nộp báo cáo #abc');
  });

  it('không coi dấu ! dính liền chữ là ký hiệu', () => {
    expect(parseQuickTitle('Xong rồi!', defaults)).toMatchObject({ title: 'Xong rồi!', priority: 'Normal' });
  });
});

describe('date helpers', () => {
  it('tuần bắt đầu thứ 2 và kết thúc chủ nhật', () => {
    expect(mondayOf('2026-11-15')).toBe('2026-11-09'); // CN
    expect(mondayOf('2026-11-16')).toBe('2026-11-16'); // T2
    expect(sundayOf('2026-11-18')).toBe('2026-11-22');
  });

  it('cuối tháng', () => {
    expect(endOfMonth('2027-02-10')).toBe('2027-02-28');
  });

  it('nhãn ngày thân thiện', () => {
    expect(friendlyDate(todayIso())).toBe('Hôm nay');
    expect(friendlyDate(addDays(todayIso(), 1))).toBe('Ngày mai');
    expect(friendlyDate(null)).toBe('—');
  });
});

describe('buildStandupText', () => {
  const data: MyDay = {
    summary: {
      date: '2026-11-16',
      previousLogDate: '2026-11-13',
      todayCount: 2,
      todayDoneCount: 0,
      overdueCount: 0,
      blockedCount: 1,
      pendingMyReviewCount: 0,
      pendingMyApprovalCount: 0,
      loggedHoursToday: 0,
    },
    tasks: [
      { id: '1', code: 'A', title: 'Gọi học viên', priority: 'High', status: 'Todo', session: 'Morning', plannedDate: '2026-11-16', progressPercent: 0, source: 'Manual', loggedHoursToday: 0, isOverdue: false, bucket: 'Today', returnCount: 0, rowVersion: 'x' },
      { id: '2', code: 'B', title: 'Nộp hồ sơ trường', priority: 'Normal', status: 'Blocked', session: 'AllDay', plannedDate: '2026-11-12', dueDate: '2026-11-13', progressPercent: 40, source: 'Manual', loggedHoursToday: 0, isOverdue: true, bucket: 'Overdue', blockedReason: 'Chờ bản dịch công chứng', returnCount: 0, rowVersion: 'y' },
    ],
    previousLogs: [
      { id: 'l1', taskId: '2', taskCode: 'B', taskTitle: 'Nộp hồ sơ trường', taskStatus: 'InProgress', logDate: '2026-11-13', hours: 2, progressPercent: 40, content: 'Đã scan\nhộ chiếu', nextPlan: 'Đi công chứng', difficulty: null },
    ],
  };

  it('có đủ 3 phần và nội dung chính', () => {
    const text = buildStandupText(data, 'Nguyễn Văn A');
    expect(text).toContain('Thứ 2, 16/11/2026 — Nguyễn Văn A');
    expect(text).toContain('- Nộp hồ sơ trường: Đã scan hộ chiếu (2h, 40%)');
    expect(text).toContain('- Gọi học viên [Buổi sáng]');
    expect(text).toContain('[quá hạn, gặp khó khăn]');
    expect(text).toContain('- (dự định) Đi công chứng');
    expect(text).toContain('- Nộp hồ sơ trường: Chờ bản dịch công chứng');
  });
});
