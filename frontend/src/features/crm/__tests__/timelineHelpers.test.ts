import { describe, expect, it } from 'vitest';
import { Circle, Inbox, PhoneCall, StickyNote } from 'lucide-react';
import {
  consultationChannelLabel,
  consultationOutcomeMeta,
  followUpPreset,
  formatFollowUp,
  formatTimelineRelative,
  formatTimelineTitle,
  getTimelineBadge,
  getTimelineChannelLabel,
  getTimelineTypeMeta,
  groupTimelineByDay,
  isLongDetail,
  localDateTimeToUtcIso,
  mergeTimelinePages,
  nextTimelineCursor,
  parseTimelineGroup,
  parseTimelineMessageStatus,
  quickLogState,
  statusActionLabel,
  TIMELINE_GROUPS,
  timelineGroupTypesParam,
  timelineMessageStatusMeta,
  timelineTypeGroup,
  validateQuickNote,
} from '../timelineHelpers';
import { CRM_TIMELINE_TYPES, type CrmTimelineItemDto } from '../timelineTypes';

const item = (over: Partial<CrmTimelineItemDto>): CrmTimelineItemDto => ({
  type: 'Note',
  occurredAtUtc: '2026-12-01T03:00:00',
  title: 'Ghi chú',
  ...over,
});

/** Giờ máy → chuỗi UTC không hậu tố như backend trả. */
const utcOf = (d: Date) => d.toISOString().replace('Z', '');

describe('nhóm chip ↔ loại', () => {
  it('mỗi loại backend thuộc đúng một nhóm (không kể "Tất cả")', () => {
    for (const t of CRM_TIMELINE_TYPES) {
      const owners = TIMELINE_GROUPS.filter((g) => g.key !== 'all' && g.types.includes(t));
      expect(owners, t).toHaveLength(1);
    }
  });

  it('ánh xạ loại → nhóm, loại lạ → Khác', () => {
    expect(timelineTypeGroup('Call')).toBe('contact');
    expect(timelineTypeGroup('Zalo')).toBe('contact');
    expect(timelineTypeGroup('MessageIn')).toBe('message');
    expect(timelineTypeGroup('Note')).toBe('note');
    expect(timelineTypeGroup('Status')).toBe('status');
    expect(timelineTypeGroup('Consent')).toBe('consent');
    expect(timelineTypeGroup('Sla')).toBe('sla');
    expect(timelineTypeGroup('Household')).toBe('other');
    expect(timelineTypeGroup('Whatever')).toBe('other');
  });

  it('tham số types gửi backend', () => {
    expect(timelineGroupTypesParam('all')).toBeUndefined();
    expect(timelineGroupTypesParam('contact')).toBe('Call,Meeting,Zalo');
    expect(timelineGroupTypesParam('message')).toBe('MessageOut,MessageIn');
    expect(timelineGroupTypesParam('other')).toBe('Touchpoint,Merge,Household');
    expect(parseTimelineGroup('sla')).toBe('sla');
    expect(parseTimelineGroup('bogus')).toBe('all');
  });
});

describe('biểu tượng / màu / nhãn theo loại', () => {
  it('loại đã biết', () => {
    expect(getTimelineTypeMeta({ type: 'Call' })).toMatchObject({ label: 'Cuộc gọi', icon: PhoneCall, color: 'sky' });
    expect(getTimelineTypeMeta({ type: 'Note' })).toMatchObject({ label: 'Ghi chú', icon: StickyNote, color: 'amber' });
    expect(getTimelineTypeMeta({ type: 'MessageIn' })).toMatchObject({ label: 'Tin đến', icon: Inbox, color: 'violet' });
  });

  it('biến thể theo subType: rút / từ chối đồng ý đỏ, thu hồi SLA hổ phách', () => {
    expect(getTimelineTypeMeta({ type: 'Consent', subType: 'Grant' }).color).toBe('emerald');
    expect(getTimelineTypeMeta({ type: 'Consent', subType: 'Withdraw' }).color).toBe('rose');
    expect(getTimelineTypeMeta({ type: 'Consent', subType: 'Deny' }).color).toBe('rose');
    expect(getTimelineTypeMeta({ type: 'Sla', subType: 'Breached' }).color).toBe('rose');
    expect(getTimelineTypeMeta({ type: 'Sla', subType: 'Reclaimed' }).color).toBe('amber');
  });

  it('loại lạ → biểu tượng mặc định, nhãn là mã', () => {
    expect(getTimelineTypeMeta({ type: 'Task' })).toMatchObject({ label: 'Task', icon: Circle, color: 'slate' });
  });
});

describe('kênh + kết quả nhật ký', () => {
  it('kênh nhật ký kèm Note', () => {
    expect(consultationChannelLabel('PhoneCall')).toBe('Gọi điện');
    expect(consultationChannelLabel('Note')).toBe('Ghi chú nội bộ');
    expect(consultationChannelLabel('Fax')).toBe('Fax');
  });

  it('kết quả: dùng nhãn hiện có, Note không có badge', () => {
    expect(consultationOutcomeMeta('NoAnswer')).toEqual({ label: 'Không nghe máy', tone: 'neutral' });
    expect(consultationOutcomeMeta('Note')).toBeNull();
    expect(consultationOutcomeMeta('')).toBeNull();
  });

  it('dòng phụ kênh: nhật ký dùng nhãn CRM, tin nhắn dùng nhãn hub', () => {
    expect(getTimelineChannelLabel(item({ type: 'Meeting', subType: 'Zoom' }))).toBe('Zoom / họp online');
    expect(getTimelineChannelLabel(item({ type: 'MessageOut', subType: 'ZaloOa' }))).toBe('Zalo OA');
    expect(getTimelineChannelLabel(item({ type: 'Status', subType: 'ASSIGN' }))).toBeNull();
  });
});

describe('trạng thái tin nhắn', () => {
  it('tách Blocked:REASON', () => {
    expect(parseTimelineMessageStatus('Blocked:NO_CONSENT')).toEqual({ status: 'Blocked', blockReason: 'NO_CONSENT' });
    expect(parseTimelineMessageStatus('Blocked:')).toEqual({ status: 'Blocked', blockReason: null });
    expect(parseTimelineMessageStatus('Delivered')).toEqual({ status: 'Delivered', blockReason: null });
    expect(parseTimelineMessageStatus(null)).toEqual({ status: '', blockReason: null });
  });

  it('nhãn dùng lại B5', () => {
    expect(timelineMessageStatusMeta('Delivered')).toEqual({ label: 'Đã tới khách', tone: 'success' });
    expect(timelineMessageStatusMeta('Received')).toEqual({ label: 'Tin đến', tone: 'purple' });
    const b = timelineMessageStatusMeta('Blocked:NO_CONSENT');
    expect(b).toMatchObject({ label: 'Bị chặn · Chưa đồng ý', tone: 'danger' });
    expect(b?.title).toContain('đồng ý');
    expect(timelineMessageStatusMeta('Blocked:')).toEqual({ label: 'Bị chặn', tone: 'danger' });
    expect(timelineMessageStatusMeta('')).toBeNull();
  });
});

describe('badge theo mục', () => {
  it('nhật ký → kết quả; ghi chú → không', () => {
    expect(getTimelineBadge(item({ type: 'Call', status: 'Connected_Interested' }))?.label).toBe('Liên hệ được — quan tâm');
    expect(getTimelineBadge(item({ type: 'Note', status: 'Note' }))).toBeNull();
  });

  it('đồng ý / SLA / gia đình', () => {
    expect(getTimelineBadge(item({ type: 'Consent', subType: 'Withdraw' }))).toEqual({ label: 'Rút đồng ý', tone: 'danger' });
    expect(getTimelineBadge(item({ type: 'Sla', subType: 'Reclaimed' }))).toEqual({ label: 'Thu hồi', tone: 'warning' });
    expect(getTimelineBadge(item({ type: 'Household', subType: 'Added' }))?.label).toBe('Thêm người');
  });

  it('trạng thái: hành động lead / cơ hội / đổi phiên bản', () => {
    expect(statusActionLabel({ subType: 'ASSIGN', refType: 'CrmLead' })).toBe('Giao phụ trách');
    expect(statusActionLabel({ subType: 'WIN_ENROLLED', refType: 'CrmOpportunity' })).toBe('Thành công');
    expect(statusActionLabel({ subType: 'MIGRATE_VERSION', refType: 'CrmOpportunity' })).toBe('Đổi phiên bản pipeline');
    expect(getTimelineBadge(item({ type: 'Status', subType: 'QUALIFY', refType: 'CrmLead' }))).toEqual({ label: 'Đủ điều kiện', tone: 'info' });
  });
});

describe('tiêu đề trạng thái: mã → nhãn', () => {
  it('lead dùng nhãn trạng thái lead', () => {
    expect(formatTimelineTitle({ type: 'Status', title: 'Lead: New → Assigned' })).toBe('Lead: Mới → Đã giao');
    expect(formatTimelineTitle({ type: 'Status', title: 'Lead: — → New' })).toBe('Lead: — → Mới');
  });

  it('cơ hội dùng bảng tên giai đoạn nếu có, không có thì giữ mã', () => {
    const t = { type: 'Status', title: 'Cơ hội OP-202612-0001: QUOTE → CONTRACT_SIGNED' };
    expect(formatTimelineTitle(t, { QUOTE: 'Báo giá', CONTRACT_SIGNED: 'Ký hợp đồng' })).toBe('Cơ hội OP-202612-0001: Báo giá → Ký hợp đồng');
    expect(formatTimelineTitle(t)).toBe(t.title);
  });

  it('loại khác / tiêu đề lạ giữ nguyên', () => {
    expect(formatTimelineTitle({ type: 'Call', title: 'Lead: New → Assigned' })).toBe('Lead: New → Assigned');
    expect(formatTimelineTitle({ type: 'Status', title: 'Đổi gì đó' })).toBe('Đổi gì đó');
  });
});

describe('gom theo ngày', () => {
  const now = new Date(2026, 11, 1, 15, 0);
  it('Hôm nay / Hôm qua / thứ + ngày, giữ thứ tự', () => {
    const items = [
      item({ title: 'a', occurredAtUtc: utcOf(new Date(2026, 11, 1, 14, 0)) }),
      item({ title: 'b', occurredAtUtc: utcOf(new Date(2026, 11, 1, 8, 0)) }),
      item({ title: 'c', occurredAtUtc: utcOf(new Date(2026, 10, 30, 23, 59)) }),
      item({ title: 'd', occurredAtUtc: utcOf(new Date(2026, 10, 27, 9, 0)) }),
      item({ title: 'e', occurredAtUtc: 'not-a-date' }),
    ];
    const g = groupTimelineByDay(items, now);
    expect(g.map((x) => x.label)).toEqual(['Hôm nay', 'Hôm qua', 'Thứ Sáu, 27/11/2026', 'Không rõ thời gian']);
    expect(g[0].items.map((i) => i.title)).toEqual(['a', 'b']);
    expect(g[3].items.map((i) => i.title)).toEqual(['e']);
  });

  it('giờ tương đối trong 24 giờ', () => {
    expect(formatTimelineRelative(utcOf(new Date(now.getTime() - 20_000)), now)).toBe('Vừa xong');
    expect(formatTimelineRelative(utcOf(new Date(now.getTime() - 5 * 60_000)), now)).toBe('5 phút trước');
    expect(formatTimelineRelative(utcOf(new Date(now.getTime() - 3 * 3600_000)), now)).toBe('3 giờ trước');
    expect(formatTimelineRelative(utcOf(new Date(now.getTime() - 30 * 3600_000)), now)).toBe('');
  });

  it('hẹn gọi lại: chỉ ngày giữ nguyên ngày, có giờ theo giờ máy', () => {
    expect(formatFollowUp('2026-12-05T00:00:00')).toBe('05/12/2026');
    expect(formatFollowUp('2026-12-05')).toBe('05/12/2026');
    expect(formatFollowUp(utcOf(new Date(2026, 11, 5, 9, 30)))).toBe('05/12/2026 09:30');
  });

  it('chi tiết dài', () => {
    expect(isLongDetail('ngắn')).toBe(false);
    expect(isLongDetail('x'.repeat(300))).toBe(true);
    expect(isLongDetail('1\n2\n3\n4')).toBe(true);
    expect(isLongDetail(null)).toBe(false);
  });
});

describe('gộp trang theo con trỏ', () => {
  it('nối trang, bỏ mục trùng ở ranh giới', () => {
    const a = item({ title: 'a', refId: '1', occurredAtUtc: '2026-12-01T05:00:00' });
    const b = item({ title: 'b', refId: '2', occurredAtUtc: '2026-12-01T04:00:00' });
    const c = item({ title: 'c', refId: '3', occurredAtUtc: '2026-12-01T03:00:00' });
    const merged = mergeTimelinePages([{ items: [a, b] }, { items: [b, c] }]);
    expect(merged.map((i) => i.title)).toEqual(['a', 'b', 'c']);
  });

  it('hai mục trạng thái cùng refId khác thời điểm vẫn giữ cả hai', () => {
    const s1 = item({ type: 'Status', refId: 'L', title: 'Lead: New → Assigned', occurredAtUtc: '2026-12-01T01:00:00' });
    const s2 = item({ type: 'Status', refId: 'L', title: 'Lead: Assigned → Contacted', occurredAtUtc: '2026-12-01T02:00:00' });
    expect(mergeTimelinePages([{ items: [s2, s1] }])).toHaveLength(2);
    expect(mergeTimelinePages(undefined)).toEqual([]);
  });

  it('con trỏ trang kế truyền nguyên văn', () => {
    expect(nextTimelineCursor({ hasMore: true, nextBefore: '2026-12-01T03:00:00.1234567' })).toBe('2026-12-01T03:00:00.1234567');
    expect(nextTimelineCursor({ hasMore: false, nextBefore: '2026-12-01T03:00:00' })).toBeUndefined();
    expect(nextTimelineCursor({ hasMore: true, nextBefore: null })).toBeUndefined();
    expect(nextTimelineCursor(undefined)).toBeUndefined();
  });
});

describe('thao tác nhanh', () => {
  it('điều kiện ghi nhật ký theo backend', () => {
    expect(quickLogState(null)).toEqual({ visible: false, enabled: false, reason: null });
    expect(quickLogState({ canLogConsultation: false, status: 'Assigned', assignedToUserId: 'u' }).visible).toBe(false);
    expect(quickLogState({ canLogConsultation: true, status: 'New', assignedToUserId: null })).toMatchObject({ visible: true, enabled: false });
    expect(quickLogState({ canLogConsultation: true, status: 'Converted', assignedToUserId: 'u' }).enabled).toBe(false);
    expect(quickLogState({ canLogConsultation: true, status: 'Contacted', assignedToUserId: 'u' })).toEqual({ visible: true, enabled: true, reason: null });
  });

  it('ngày giờ máy → ISO UTC', () => {
    expect(localDateTimeToUtcIso('2026-12-05T09:30')).toBe(new Date(2026, 11, 5, 9, 30).toISOString());
    expect(localDateTimeToUtcIso('')).toBeNull();
    expect(localDateTimeToUtcIso('05/12/2026')).toBeNull();
  });

  it('kiểm tra form ghi chú / hẹn gọi lại', () => {
    const now = new Date(2026, 11, 1, 10, 0);
    expect(validateQuickNote({ notes: '  ', requireFollowUp: false }, now)).toEqual({ notes: 'Nhập nội dung ghi chú' });
    expect(validateQuickNote({ notes: 'ok', requireFollowUp: false }, now)).toEqual({});
    expect(validateQuickNote({ notes: 'ok', followUpLocal: '', requireFollowUp: true }, now).followUp).toBeTruthy();
    expect(validateQuickNote({ notes: 'ok', followUpLocal: '2026-12-01T09:00', requireFollowUp: true }, now).followUp).toBe('Thời điểm hẹn phải sau hiện tại');
    expect(validateQuickNote({ notes: 'ok', followUpLocal: '2026-12-01T11:00', requireFollowUp: true }, now)).toEqual({});
  });

  it('mốc hẹn nhanh', () => {
    const now = new Date(2026, 11, 1, 10, 7); // Thứ Ba
    expect(followUpPreset('in2h', now)).toBe('2026-12-01T12:15');
    expect(followUpPreset('tomorrow9', now)).toBe('2026-12-02T09:00');
    expect(followUpPreset('nextMonday9', now)).toBe('2026-12-07T09:00');
    expect(followUpPreset('nextMonday9', new Date(2026, 11, 7, 8, 0))).toBe('2026-12-14T09:00');
  });
});
