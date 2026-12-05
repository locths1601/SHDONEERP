import { describe, expect, it } from 'vitest';
import {
  allowsFreeText,
  buildQuotaRequest,
  buildSendRequest,
  conversationReplyState,
  conversationTitle,
  countMessageFilters,
  defaultPurposeSelection,
  defaultRecipientKey,
  firstFailedStep,
  getBlockReasonMeta,
  getEventTypeMeta,
  getMessageStatusMeta,
  LEAD_CONTACT_KEY,
  normalizeCheckSteps,
  parseConsentCheck,
  parseInboxView,
  parseMessageQuery,
  quotaUsage,
  recipientAddress,
  resolveMessagesTab,
  summarizeEventPayload,
  unsubscribeView,
  validateQuota,
  validateSendForm,
  windowIndicator,
  type SendForm,
} from '../hubHelpers';
import type { CommRecipientDto } from '../types';

describe('nhãn trạng thái / lý do chặn / sự kiện', () => {
  it('mọi trạng thái tin có nhãn tiếng Việt và tông ngữ nghĩa', () => {
    expect(getMessageStatusMeta('Queued')).toEqual({ label: 'Chờ gửi', tone: 'warning' });
    expect(getMessageStatusMeta('Delivered').tone).toBe('success');
    expect(getMessageStatusMeta('Blocked')).toEqual({ label: 'Bị chặn', tone: 'danger' });
    expect(getMessageStatusMeta('Failed').tone).toBe('danger');
    expect(getMessageStatusMeta('Received').label).toBe('Tin đến');
  });
  it('mã lạ → hiện nguyên mã, tông neutral; rỗng → "—"', () => {
    expect(getMessageStatusMeta('Weird')).toEqual({ label: 'Weird', tone: 'neutral' });
    expect(getMessageStatusMeta(null).label).toBe('—');
  });
  it('lý do chặn có nhãn + mô tả', () => {
    expect(getBlockReasonMeta('NO_CONSENT').label).toBe('Chưa đồng ý');
    expect(getBlockReasonMeta('WINDOW_CLOSED')).toMatchObject({ label: 'Hết cửa sổ OA', tone: 'warning' });
    expect(getBlockReasonMeta('QUOTA').description).toMatch(/hạn mức/);
    expect(getBlockReasonMeta('NEW_REASON')).toMatchObject({ label: 'NEW_REASON', tone: 'danger' });
  });
  it('loại sự kiện', () => {
    expect(getEventTypeMeta('FallbackTriggered').label).toBe('Chuyển SMS dự phòng');
    expect(getEventTypeMeta('Unsubscribed').tone).toBe('danger');
  });
});

describe('normalizeCheckSteps', () => {
  it('nhận camelCase (preview) giữ nguyên nhãn, sắp theo bước', () => {
    const steps = normalizeCheckSteps([
      { step: 2, code: 'TEMPLATE', label: 'Mẫu', result: 'Pass', detail: null },
      { step: 1, code: 'ADDRESS', label: 'Địa chỉ', result: 'Pass', detail: '•••1234' },
    ]);
    expect(steps.map((s) => s.code)).toEqual(['ADDRESS', 'TEMPLATE']);
    expect(steps[0]).toEqual({ step: 1, code: 'ADDRESS', label: 'Địa chỉ', result: 'Pass', detail: '•••1234' });
  });
  it('nhận PascalCase (ConsentCheckJson) và tự gán nhãn theo mã', () => {
    const steps = normalizeCheckSteps([{ Step: 3, Code: 'CONSENT', Result: 'Fail', Detail: 'Chưa đồng ý MARKETING_SAME_BRAND' }]);
    expect(steps[0]).toEqual({ step: 3, code: 'CONSENT', label: 'Đồng ý liên lạc', result: 'Fail', detail: 'Chưa đồng ý MARKETING_SAME_BRAND' });
  });
  it('kết quả lạ → Skip; thiếu số bước → theo vị trí; không phải mảng → []', () => {
    const steps = normalizeCheckSteps([{ code: 'quota', result: 'Unknown' }, null, 'x']);
    expect(steps).toEqual([{ step: 1, code: 'QUOTA', label: 'Hạn mức ngày', result: 'Skip', detail: null }]);
    expect(normalizeCheckSteps(undefined)).toEqual([]);
    expect(normalizeCheckSteps({})).toEqual([]);
  });
  it('firstFailedStep', () => {
    const steps = normalizeCheckSteps([
      { step: 1, code: 'ADDRESS', result: 'Pass' },
      { step: 2, code: 'TEMPLATE', result: 'Fail' },
      { step: 3, code: 'CONSENT', result: 'Fail' },
    ]);
    expect(firstFailedStep(steps)?.code).toBe('TEMPLATE');
    expect(firstFailedStep([])).toBeNull();
  });
});

describe('parseConsentCheck', () => {
  const json = JSON.stringify({
    checkedAtUtc: '2026-12-01T03:00:00Z',
    result: 'Blocked',
    blockReason: 'NO_CONSENT',
    consent: { channel: 'Zns', purpose: 'MARKETING_SAME_BRAND', status: 'NotGranted', eventId: 'abc', extra: 'x', empty: null },
    steps: [
      { Step: 1, Code: 'ADDRESS', Result: 'Pass', Detail: null },
      { Step: 3, Code: 'CONSENT', Result: 'Fail', Detail: 'Không có đồng ý' },
    ],
  });
  it('đọc kết quả, lý do, bằng chứng (thứ tự khoá đã biết, bỏ giá trị rỗng) và các bước', () => {
    const r = parseConsentCheck(json)!;
    expect(r.result).toBe('Blocked');
    expect(r.blockReason).toBe('NO_CONSENT');
    expect(r.checkedAtUtc).toBe('2026-12-01T03:00:00Z');
    expect(r.consent.map((c) => c.key)).toEqual(['purpose', 'status', 'eventId', 'channel', 'extra']);
    expect(r.consent[0]).toEqual({ key: 'purpose', label: 'Mục đích', value: 'MARKETING_SAME_BRAND' });
    expect(r.steps.map((s) => [s.code, s.result])).toEqual([
      ['ADDRESS', 'Pass'],
      ['CONSENT', 'Fail'],
    ]);
  });
  it('khoá PascalCase toàn bộ cũng đọc được', () => {
    const r = parseConsentCheck(JSON.stringify({ CheckedAtUtc: 'x', Result: 'Passed', Consent: { Purpose: 'CONSULT_ON_REQUEST' }, Steps: [] }))!;
    expect(r.result).toBe('Passed');
    expect(r.consent).toEqual([{ key: 'purpose', label: 'Mục đích', value: 'CONSULT_ON_REQUEST' }]);
  });
  it('rỗng / hỏng / không phải object → null', () => {
    expect(parseConsentCheck(null)).toBeNull();
    expect(parseConsentCheck('  ')).toBeNull();
    expect(parseConsentCheck('{oops')).toBeNull();
    expect(parseConsentCheck('[1,2]')).toBeNull();
  });
});

describe('summarizeEventPayload', () => {
  it('lý do chặn + chi tiết', () => {
    expect(summarizeEventPayload('{"reason":"QUOTA","detail":"SMS 100/100"}')).toBe('Vượt hạn mức — SMS 100/100');
  });
  it('danh tính gửi', () => {
    expect(summarizeEventPayload('{"sender":"tuyensinh@shd.vn","provider":"SmtpQueue"}')).toBe('tuyensinh@shd.vn · SmtpQueue');
  });
  it('không phải JSON → cắt ngắn; rỗng → null', () => {
    expect(summarizeEventPayload('plain text')).toBe('plain text');
    expect(summarizeEventPayload('')).toBeNull();
    expect(summarizeEventPayload('{}')).toBeNull();
  });
});

describe('windowIndicator', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  it('mở: còn giờ theo tin đến gần nhất + 48h (chuỗi không hậu tố = UTC)', () => {
    const w = windowIndicator(true, '2026-11-30T12:00:00', now);
    expect(w.open).toBe(true);
    expect(w.label).toBe('Còn 26 giờ');
    expect(w.tone).toBe('success');
  });
  it('mở, còn < 4 giờ → cảnh báo; < 1 giờ → phút', () => {
    expect(windowIndicator(true, '2026-11-29T12:30:00Z', now)).toMatchObject({ label: 'Còn 2 giờ', tone: 'warning' });
    expect(windowIndicator(true, '2026-11-29T10:20:00Z', now).label).toBe('Còn 20 phút');
  });
  it('backend nói mở nhưng ước tính đã quá hạn → "Sắp đóng"; không có tin đến → "Đang mở"', () => {
    expect(windowIndicator(true, '2026-11-20T00:00:00Z', now).label).toBe('Sắp đóng');
    expect(windowIndicator(true, null, now).label).toBe('Đang mở');
  });
  it('đóng: phân biệt đã đóng / chưa có tin đến', () => {
    expect(windowIndicator(false, '2026-11-20T00:00:00Z', now)).toMatchObject({ open: false, label: 'Đã đóng' });
    expect(windowIndicator(false, null, now).label).toBe('Chưa có tin đến');
  });
});

describe('conversationReplyState', () => {
  it('cần quyền gửi, lead, cửa sổ mở', () => {
    expect(conversationReplyState({ leadId: 'l', windowOpen: true }, true)).toEqual({ canReply: true, reason: null });
    expect(conversationReplyState({ leadId: 'l', windowOpen: true }, false).canReply).toBe(false);
    expect(conversationReplyState({ leadId: null, windowOpen: true }, true).reason).toMatch(/gán/);
    expect(conversationReplyState({ leadId: 'l', windowOpen: false }, true).reason).toMatch(/cửa sổ/i);
  });
  it('tiêu đề hội thoại', () => {
    expect(conversationTitle({ leadName: 'An', displayName: 'Zalo An', externalUserId: '123456789' })).toBe('An');
    expect(conversationTitle({ leadName: null, displayName: null, externalUserId: '123456789' })).toBe('Zalo 456789');
  });
});

describe('parseMessageQuery / countMessageFilters', () => {
  it('đọc bộ lọc hợp lệ, bỏ giá trị lạ', () => {
    const q = parseMessageQuery(
      new URLSearchParams('q= ld-01 &ch=Zns&st=Blocked&br=NO_CONSENT&brand=shd_korea&bu=3fa85f64-5717-4562-b3fc-2c963f66afa6&dir=Out&from=2026-11-01&to=2026-11-30&page=3&size=100')
    );
    expect(q).toEqual({
      searchTerm: 'ld-01',
      channel: 'Zns',
      status: 'Blocked',
      blockReason: 'NO_CONSENT',
      brandCode: 'SHD_KOREA',
      businessUnitId: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
      direction: 'Out',
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
      pageNumber: 3,
      pageSize: 100,
    });
    expect(countMessageFilters(q)).toBe(7);
  });
  it('giá trị lạ → bỏ; trang / size mặc định; ngày đảo ngược → đổi chỗ', () => {
    const q = parseMessageQuery(new URLSearchParams('ch=Fax&st=Nope&br=x&bu=not-a-guid&dir=Up&from=2026-12-01&to=2026-11-01&page=-1&size=7'));
    expect(q).toMatchObject({ channel: undefined, status: undefined, blockReason: undefined, businessUnitId: undefined, direction: undefined, pageNumber: 1, pageSize: 50 });
    expect([q.fromDate, q.toDate]).toEqual(['2026-11-01', '2026-12-01']);
    expect(parseMessageQuery(new URLSearchParams('from=01/11/2026')).fromDate).toBeUndefined();
    expect(countMessageFilters(parseMessageQuery(new URLSearchParams('')))).toBe(0);
    expect(countMessageFilters(parseMessageQuery(new URLSearchParams('to=2026-11-30')))).toBe(1);
  });
  it('tab trang và chế độ hộp thư', () => {
    expect(resolveMessagesTab('quotas')).toBe('quotas');
    expect(resolveMessagesTab('x')).toBe('log');
    expect(resolveMessagesTab(null)).toBe('log');
    expect(parseInboxView('Unassigned')).toBe('Unassigned');
    expect(parseInboxView('all')).toBe('Mine');
    expect(parseInboxView(null)).toBe('Mine');
  });
});

describe('form gửi tin', () => {
  const base: SendForm = { channel: 'Zns', mode: 'template', templateId: 't1', participantId: 'p1', subject: '', body: '' };
  const target = { leadId: 'lead-1' };

  it('soạn tự do chỉ cho Zalo OA / Email', () => {
    expect(allowsFreeText('ZaloOa')).toBe(true);
    expect(allowsFreeText('Email')).toBe(true);
    expect(allowsFreeText('Zns')).toBe(false);
    expect(allowsFreeText('Sms')).toBe(false);
  });
  it('validateSendForm', () => {
    expect(validateSendForm(base)).toEqual([]);
    expect(validateSendForm({ ...base, templateId: '' })).toEqual(['Chọn mẫu tin đã duyệt.']);
    // ZNS ở chế độ tự do vẫn bắt buộc mẫu
    expect(validateSendForm({ ...base, mode: 'free', templateId: '' })).toEqual(['Chọn mẫu tin đã duyệt.']);
    expect(validateSendForm({ ...base, channel: 'Email', mode: 'free', templateId: '' })).toEqual(['Email cần tiêu đề.', 'Nhập nội dung tin.']);
    expect(validateSendForm({ ...base, channel: 'ZaloOa', mode: 'free', templateId: '', body: 'Chào anh' })).toEqual([]);
  });
  it('buildSendRequest theo mẫu: không gửi subject/body; người nhận "__lead" → null', () => {
    expect(buildSendRequest({ ...base, participantId: LEAD_CONTACT_KEY, body: 'bỏ qua' }, target)).toEqual({
      leadId: 'lead-1',
      opportunityId: null,
      channel: 'Zns',
      templateId: 't1',
      subject: null,
      body: null,
      participantId: null,
    });
  });
  it('buildSendRequest tự do: Email giữ tiêu đề; Zalo OA không tiêu đề; từ cơ hội chỉ gửi opportunityId', () => {
    expect(buildSendRequest({ ...base, channel: 'Email', mode: 'free', templateId: 't1', subject: ' Hẹn tư vấn ', body: 'Nội dung' }, target)).toMatchObject({
      templateId: null,
      subject: 'Hẹn tư vấn',
      body: 'Nội dung',
      participantId: 'p1',
    });
    expect(buildSendRequest({ ...base, channel: 'ZaloOa', mode: 'free', subject: 'x', body: 'Hi' }, { leadId: 'lead-1', opportunityId: 'opp-1' })).toMatchObject({
      leadId: null,
      opportunityId: 'opp-1',
      subject: null,
      body: 'Hi',
    });
  });
  it('địa chỉ người nhận theo kênh và người nhận mặc định', () => {
    const rs: CommRecipientDto[] = [
      { participantId: 'a', fullName: 'Học sinh', isPrimaryContact: false, isStudent: true, phone: '•••111', email: null, hasZalo: false },
      { participantId: 'b', fullName: 'Mẹ', relation: 'Mẹ', isPrimaryContact: true, isStudent: false, phone: null, email: 'm•••@x.vn', hasZalo: false },
      { participantId: null, fullName: 'Lead', isPrimaryContact: false, isStudent: false, phone: '•••999', email: null, hasZalo: true },
    ];
    expect(recipientAddress(rs[0], 'Sms')).toBe('•••111');
    expect(recipientAddress(rs[0], 'ZaloOa')).toBeNull();
    expect(recipientAddress(rs[1], 'Email')).toBe('m•••@x.vn');
    expect(defaultRecipientKey(rs, 'Email')).toBe('b');
    expect(defaultRecipientKey(rs, 'Zns')).toBe('a');
    expect(defaultRecipientKey(rs, 'ZaloOa')).toBe(LEAD_CONTACT_KEY);
    expect(defaultRecipientKey([], 'Sms')).toBe('');
  });
});

describe('hạn mức', () => {
  it('quotaUsage theo ngưỡng', () => {
    expect(quotaUsage({ dailyLimit: 100, usedToday: 50, warnPercent: 80 })).toMatchObject({ percent: 50, tone: 'success', unlimited: false });
    expect(quotaUsage({ dailyLimit: 100, usedToday: 80, warnPercent: 80 }).tone).toBe('warning');
    expect(quotaUsage({ dailyLimit: 100, usedToday: 120, warnPercent: 80 })).toMatchObject({ percent: 120, tone: 'danger' });
    expect(quotaUsage({ dailyLimit: 0, usedToday: 5, warnPercent: 80 })).toMatchObject({ unlimited: true, tone: 'neutral' });
  });
  it('validateQuota / buildQuotaRequest', () => {
    expect(validateQuota({ businessUnitId: '', channel: 'Sms', dailyLimit: '0', warnPercent: '80' })).toEqual({});
    const e = validateQuota({ businessUnitId: '', channel: 'Fax', dailyLimit: '-1', warnPercent: '0' });
    expect(Object.keys(e).sort()).toEqual(['channel', 'dailyLimit', 'warnPercent']);
    expect(validateQuota({ businessUnitId: '', channel: 'Sms', dailyLimit: '1.5', warnPercent: '101' })).toHaveProperty('dailyLimit');
    expect(buildQuotaRequest({ businessUnitId: '', channel: 'Sms', dailyLimit: '500', warnPercent: '80' })).toEqual({ businessUnitId: null, channel: 'Sms', dailyLimit: 500, warnPercent: 80 });
  });
});

describe('hủy đăng ký công khai', () => {
  it('mục đích mặc định; không có mặc định → chọn tất cả', () => {
    expect(defaultPurposeSelection([{ code: 'A', name: 'A', default: true }, { code: 'B', name: 'B', default: false }])).toEqual(['A']);
    expect(defaultPurposeSelection([{ code: 'A', name: 'A', default: false }, { code: 'B', name: 'B', default: false }])).toEqual(['A', 'B']);
    expect(defaultPurposeSelection([])).toEqual([]);
  });
  it('trạng thái → màn hình', () => {
    expect(unsubscribeView('Valid')).toBe('form');
    expect(unsubscribeView('Used')).toBe('used');
    expect(unsubscribeView('Expired')).toBe('expired');
    expect(unsubscribeView('NotFound')).toBe('notFound');
    expect(unsubscribeView(undefined)).toBe('notFound');
  });
});
