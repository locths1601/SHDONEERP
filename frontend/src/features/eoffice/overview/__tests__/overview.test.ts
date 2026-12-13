import { describe, expect, it } from 'vitest';
import { overviewTiles, timeLabel } from '../pages/EOfficeOverviewPage';
import type { EOfficeOverviewCounts } from '../types';

const none: EOfficeOverviewCounts = {
  canMeeting: false, canNewsfeed: false, canReviewNewsfeed: false, canStationery: false, canIssueStationery: false, canManageStationery: false,
  meetingsToday: 0, pendingInvitations: 0, unconfirmedPosts: 0, newsfeedReviewPending: 0, stationeryMyPending: 0, stationeryToIssue: 0,
  stationeryLowStock: 0, today: '2026-12-13',
};

describe('Tổng quan Văn phòng số (EO-15)', () => {
  it('không có quyền nào thì không có ô', () => {
    expect(overviewTiles(none)).toEqual([]);
  });

  it('chỉ hiện ô theo cờ quyền, mỗi ô dẫn tới đúng danh sách nó đếm', () => {
    const tiles = overviewTiles({ ...none, canMeeting: true, canStationery: true, meetingsToday: 2 });
    expect(tiles.map((t) => [t.key, t.href])).toEqual([
      ['meetings', '/eoffice/calendar?mode=day&date=2026-12-13'],
      ['invitations', '/eoffice/calendar'],
      ['vpp-mine', '/eoffice/stationery?status=Submitted'],
    ]);
    expect(tiles[0].value).toBe(2);
  });

  it('người duyệt và thủ kho thấy ô xử lý; ô cảnh báo chỉ tô khi khác 0', () => {
    const tiles = overviewTiles({ ...none, canNewsfeed: true, canReviewNewsfeed: true, canIssueStationery: true, canManageStationery: true, stationeryLowStock: 3 });
    expect(tiles.map((t) => t.href)).toEqual([
      '/eoffice/newsfeed?unconfirmed=1',
      '/eoffice/newsfeed/review',
      '/approvals?tab=eoffice-stationery',
      '/eoffice/stationery?tab=stock&low=1',
    ]);
    expect(tiles.find((t) => t.key === 'vpp-low')?.warning).toBe(true);
    expect(tiles.find((t) => t.key === 'unconfirmed')?.warning).toBe(false);
  });

  it('nhãn giờ theo giờ Việt Nam, sự kiện vắt qua ngày hiện "…"', () => {
    // 01:00Z = 08:00 VN; 03:30Z = 10:30 VN
    expect(timeLabel('2026-12-13T01:00:00Z', '2026-12-13T03:30:00Z', false, '2026-12-13')).toBe('08:00–10:30');
    expect(timeLabel('2026-12-12T15:00:00Z', '2026-12-13T02:00:00Z', false, '2026-12-13')).toBe('…–09:00');
    expect(timeLabel('2026-12-13T14:00:00Z', '2026-12-13T18:00:00Z', false, '2026-12-13')).toBe('21:00–…');
    expect(timeLabel('2026-12-12T17:00:00Z', '2026-12-13T17:00:00Z', true, '2026-12-13')).toBe('Cả ngày');
  });
});
