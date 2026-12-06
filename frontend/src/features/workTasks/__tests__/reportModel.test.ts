import { describe, expect, it } from 'vitest';
import type { PeriodTrendPoint, PeriodUserSummary } from '../types';
import {
  attentionList, byOrgUnit, improvingList, matchesFocus, matchesSearch, rate, totalsOf, trendLabel,
} from '../components/report/reportModel';

const user = (over: Partial<PeriodUserSummary>): PeriodUserSummary => ({
  userId: 'u', fullName: 'Người', employeeCode: null, orgUnitId: null, orgUnitName: null,
  prevPlanned: 0, prevPlanDone: 0, prevDone: 0, prevDueDone: 0, prevOnTime: 0, prevOverdue: 0, prevNewOverdue: 0, prevRework: 0,
  prevHours: 0, prevLogs: 0, prevDifficulties: 0,
  curPlanned: 0, curPlanDone: 0, curDone: 0, curDueDone: 0, curOnTime: 0, curOverdue: 0, curNewOverdue: 0, curRework: 0,
  curHours: 0, curLogs: 0, curDifficulties: 0,
  prevCompletionRate: null, curCompletionRate: null, prevOnTimeRate: null, curOnTimeRate: null,
  blockedNow: null, trend: 'Stable', trendReason: 'Steady',
  ...over,
});

describe('reportModel', () => {
  it('rate trả null khi mẫu số bằng 0, không phải 0%', () => {
    expect(rate(0, 0)).toBeNull();
    expect(rate(2, 3)).toBe(67);
  });

  it('tỷ lệ cả nhóm tính trên tổng tử/mẫu, không lấy trung bình tỷ lệ từng người', () => {
    const t = totalsOf([
      user({ userId: 'a', curPlanned: 1, curPlanDone: 1, curDueDone: 1, curOnTime: 1 }),
      user({ userId: 'b', curPlanned: 9, curPlanDone: 0, curDueDone: 3, curOnTime: 0 }),
    ]);
    expect(t.curCompletionRate).toBe(10); // 1/10, không phải (100 + 0) / 2
    expect(t.curOnTimeRate).toBe(25);
  });

  it('"đang vướng" là null khi không ai có số (kỳ không chứa hôm nay)', () => {
    expect(totalsOf([user({ blockedNow: null })]).blockedNow).toBeNull();
    expect(totalsOf([user({ blockedNow: 0 }), user({ userId: 'b', blockedNow: 2 })]).blockedNow).toBe(2);
  });

  it('gom theo đơn vị: nhiều quá hạn lên đầu, người chưa gán đơn vị có nhóm riêng', () => {
    const rows = byOrgUnit([
      user({ userId: 'a', orgUnitId: 'x', orgUnitName: 'Phòng X', curOverdue: 0, curDone: 5 }),
      user({ userId: 'b', orgUnitId: 'y', orgUnitName: 'Phòng Y', curOverdue: 2, curPlanned: 4, curPlanDone: 1 }),
      user({ userId: 'c' }),
    ]);
    expect(rows.map((r) => r.name)).toEqual(['Phòng Y', 'Phòng X', 'Chưa gán đơn vị']);
    expect(rows[0].completionRate).toBe(25);
  });

  it('cần chú ý: quá hạn tăng trước, rồi đứng yên có quá hạn, rồi đúng hạn giảm', () => {
    const list = attentionList([
      user({ userId: 'drop', fullName: 'C', trend: 'NeedsAttention', trendReason: 'OnTimeDrop' }),
      user({ userId: 'stall', fullName: 'B', trend: 'NeedsAttention', trendReason: 'StalledOverdue', curOverdue: 1 }),
      user({ userId: 'up', fullName: 'A', trend: 'NeedsAttention', trendReason: 'OverdueUp', curOverdue: 3 }),
      user({ userId: 'ok', trend: 'Stable' }),
    ]);
    expect(list.map((u) => u.userId)).toEqual(['up', 'stall', 'drop']);
  });

  it('tiến bộ: tăng hoàn thành nhiều nhất lên đầu', () => {
    const list = improvingList([
      user({ userId: 'a', trend: 'Improving', prevDone: 1, curDone: 2 }),
      user({ userId: 'b', trend: 'Improving', prevDone: 0, curDone: 5 }),
    ]);
    expect(list.map((u) => u.userId)).toEqual(['b', 'a']);
  });

  it('lọc nhanh mặc định ẩn người không có hoạt động', () => {
    expect(matchesFocus(user({ trend: 'NoData' }), 'active')).toBe(false);
    expect(matchesFocus(user({ trend: 'NoData' }), 'idle')).toBe(true);
    expect(matchesFocus(user({ trend: 'Stable' }), 'active')).toBe(true);
  });

  it('tìm theo tên không dấu hoặc mã NV', () => {
    const u = user({ fullName: 'Đặng Thanh Giang', employeeCode: 'NV0012' });
    expect(matchesSearch(u, 'dang thanh')).toBe(true);
    expect(matchesSearch(u, 'nv0012')).toBe(true);
    expect(matchesSearch(u, 'minh')).toBe(false);
  });

  it('nhãn trục xu hướng theo loại kỳ', () => {
    const p = { fromDate: '2026-11-02T00:00:00', effectiveTo: '2026-11-08' } as PeriodTrendPoint;
    expect(trendLabel(p, 'Week')).toBe('02/11');
    expect(trendLabel(p, 'Month')).toBe('T11/26');
  });
});
