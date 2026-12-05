import { describe, expect, it } from 'vitest';
import {
  bellBadge,
  buildEventRequest,
  buildInboxQuery,
  buildPreferencesRequest,
  channelsLabel,
  effectivePref,
  eventToForm,
  extractPlaceholders,
  formatChannels,
  formatDateTimeVi,
  getSeverityMeta,
  groupPrefsByModule,
  isNtfConflict,
  isPrefLocked,
  moduleOptionsFrom,
  notificationErrorMessage,
  parseChannels,
  relativeTimeVi,
  safeDeepLink,
  togglePref,
  validateEventForm,
  validatePreferences,
} from '../helpers';
import type { NotificationEventDefinitionDto, NotificationPreferenceRowDto, NotificationPreferencesDto } from '../types';

const row = (p: Partial<NotificationPreferenceRowDto> = {}): NotificationPreferenceRowDto => ({
  eventCode: 'NTF-CRM-07',
  module: 'CRM',
  name: 'Cơ hội đổi giai đoạn',
  severity: 'Info',
  isMandatory: false,
  defaultChannels: 'InApp',
  inApp: null,
  email: null,
  ...p,
});

const prefs = (p: Partial<NotificationPreferencesDto> = {}): NotificationPreferencesDto => ({
  events: [row()],
  quietHoursStart: null,
  quietHoursEnd: null,
  digestEnabled: true,
  digestTime: '08:00',
  ...p,
});

const eventDef = (p: Partial<NotificationEventDefinitionDto> = {}): NotificationEventDefinitionDto => ({
  id: 'e1',
  code: 'NTF-CRM-04',
  module: 'CRM',
  name: 'Vi phạm SLA',
  severity: 'Critical',
  isMandatory: true,
  defaultChannels: 'InApp,Email',
  titleTemplate: 'Lead {{leadName}} vi phạm SLA',
  bodyTemplate: 'Người phụ trách {{ ownerName }}',
  deepLinkTemplate: '/crm/leads/{{leadId}}',
  escalateAfterMinutes: 60,
  isActive: true,
  sentLast7Days: 3,
  rowVersion: 'AAA=',
  ...p,
});

describe('mức độ & kênh', () => {
  it('nhãn / tông theo mức độ, mã lạ → neutral', () => {
    expect(getSeverityMeta('Critical')).toMatchObject({ label: 'Khẩn', tone: 'danger' });
    expect(getSeverityMeta('Warning').tone).toBe('warning');
    expect(getSeverityMeta('Info').tone).toBe('info');
    expect(getSeverityMeta('X').tone).toBe('neutral');
  });

  it('parse / format kênh: bỏ khoảng trắng, không phân biệt hoa thường, giữ thứ tự chuẩn', () => {
    expect(parseChannels(' email , InApp ,foo')).toEqual(['InApp', 'Email']);
    expect(parseChannels('')).toEqual([]);
    expect(formatChannels(['Digest', 'InApp'])).toBe('InApp,Digest');
    expect(channelsLabel('InApp,Email')).toBe('Trong ứng dụng + Email');
    expect(channelsLabel(null)).toBe('—');
  });

  it('module lấy từ danh sách sự kiện, luôn có CRM, không trùng', () => {
    expect(moduleOptionsFrom(['crm', 'SYSTEM', null]).map((o) => o.value)).toEqual(['CRM', 'SYSTEM']);
    expect(moduleOptionsFrom([])).toEqual([{ value: 'CRM', label: 'CRM' }]);
  });
});

describe('thời gian', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  it('thời gian tương đối tiếng Việt (UTC không hậu tố Z từ .NET)', () => {
    expect(relativeTimeVi('2026-12-01T09:59:40', now)).toBe('vừa xong');
    expect(relativeTimeVi('2026-12-01T09:55:00', now)).toBe('5 phút trước');
    expect(relativeTimeVi('2026-12-01T07:00:00Z', now)).toBe('3 giờ trước');
    expect(relativeTimeVi('2026-11-30T09:00:00Z', now)).toBe('Hôm qua');
    expect(relativeTimeVi('2026-11-27T10:00:00Z', now)).toBe('4 ngày trước');
    expect(relativeTimeVi('2026-11-01T10:00:00Z', now)).toBe(formatDateTimeVi('2026-11-01T10:00:00Z'));
    expect(relativeTimeVi(null, now)).toBe('—');
  });

  it('dd/MM/yyyy HH:mm', () => {
    expect(formatDateTimeVi('2026-12-01T10:05:00Z')).toMatch(/^\d{2}\/\d{2}\/2026 \d{2}:05$/);
    expect(formatDateTimeVi('')).toBe('—');
  });
});

describe('hộp thư & chuông', () => {
  it('truy vấn theo tab', () => {
    expect(buildInboxQuery('unread', {})).toEqual({ unreadOnly: true, archived: false, module: null, severity: null, pageNumber: 1, pageSize: 20 });
    expect(buildInboxQuery('archived', { module: 'CRM', severity: 'Critical', page: 3, pageSize: 50 })).toEqual({
      unreadOnly: false,
      archived: true,
      module: 'CRM',
      severity: 'Critical',
      pageNumber: 3,
      pageSize: 50,
    });
    expect(buildInboxQuery('all', { page: 0 }).pageNumber).toBe(1);
  });

  it('số trên chuông = chưa đọc + việc cần làm; quá 99 → 99+', () => {
    expect(bellBadge(3, 2)).toEqual({ total: 5, label: '5' });
    expect(bellBadge(0, 0).total).toBe(0);
    expect(bellBadge(90, 20).label).toBe('99+');
    expect(bellBadge(-1, 1).total).toBe(1);
  });

  it('chỉ mở link nội bộ', () => {
    expect(safeDeepLink('/crm/leads/1')).toBe('/crm/leads/1');
    expect(safeDeepLink(' /crm ')).toBe('/crm');
    expect(safeDeepLink('https://evil.example')).toBeNull();
    expect(safeDeepLink('//evil.example')).toBeNull();
    expect(safeDeepLink(null)).toBeNull();
  });
});

describe('tùy chọn nhận', () => {
  it('null = theo mặc định; giá trị tường minh ghi đè', () => {
    expect(effectivePref(row(), 'InApp')).toBe(true);
    expect(effectivePref(row(), 'Email')).toBe(false);
    expect(effectivePref(row({ email: true }), 'Email')).toBe(true);
    expect(effectivePref(row({ inApp: false }), 'InApp')).toBe(false);
  });

  it('sự kiện bắt buộc: in-app luôn khoá; email khoá chỉ khi là kênh mặc định', () => {
    const m = row({ isMandatory: true, defaultChannels: 'InApp,Email', inApp: false, email: false });
    expect(isPrefLocked(m, 'InApp')).toBe(true);
    expect(isPrefLocked(m, 'Email')).toBe(true);
    expect(effectivePref(m, 'InApp')).toBe(true);
    expect(effectivePref(m, 'Email')).toBe(true);
    const m2 = row({ isMandatory: true, defaultChannels: 'InApp' });
    expect(isPrefLocked(m2, 'Email')).toBe(false);
    expect(togglePref(m, 'InApp', false)).toBe(m);
  });

  it('bật / tắt: trùng mặc định → null, khác mặc định → tường minh', () => {
    const r = row();
    expect(togglePref(r, 'Email', true).email).toBe(true);
    expect(togglePref(row({ email: true }), 'Email', false).email).toBeNull();
    expect(togglePref(r, 'InApp', false).inApp).toBe(false);
    expect(togglePref(row({ inApp: false }), 'InApp', true).inApp).toBeNull();
  });

  it('kiểm giờ yên lặng / bản tin', () => {
    expect(validatePreferences(prefs())).toEqual({});
    expect(validatePreferences(prefs({ quietHoursStart: '22:00' }))).toHaveProperty('quietHoursEnd');
    expect(validatePreferences(prefs({ quietHoursStart: '22:00', quietHoursEnd: '22:00' })).quietHoursEnd).toMatch(/khác/);
    expect(validatePreferences(prefs({ quietHoursStart: '22:00', quietHoursEnd: '07:00' }))).toEqual({});
    expect(validatePreferences(prefs({ digestTime: '25:00' }))).toHaveProperty('digestTime');
  });

  it('payload: giờ yên lặng trống → null', () => {
    const req = buildPreferencesRequest(prefs({ quietHoursStart: '', quietHoursEnd: '07:00' }));
    expect(req.quietHoursStart).toBeNull();
    expect(req.quietHoursEnd).toBeNull();
    expect(buildPreferencesRequest(prefs({ digestTime: '' })).digestTime).toBe('08:00');
  });

  it('nhóm theo module rồi mã', () => {
    const g = groupPrefsByModule([row({ eventCode: 'B', module: 'SYSTEM' }), row({ eventCode: 'NTF-CRM-02' }), row({ eventCode: 'NTF-CRM-01' })]);
    expect(g.map((x) => x.module)).toEqual(['CRM', 'SYSTEM']);
    expect(g[0].items.map((x) => x.eventCode)).toEqual(['NTF-CRM-01', 'NTF-CRM-02']);
  });
});

describe('danh mục sự kiện', () => {
  it('trích trường trộn không trùng', () => {
    expect(extractPlaceholders('{{a}} {{ b }}', '{{a}}{{c.d}}', null)).toEqual(['a', 'b', 'c.d']);
    expect(extractPlaceholders('không có')).toEqual([]);
  });

  it('form ↔ payload giữ id / mã / rowVersion; leo thang trống → null', () => {
    const e = eventDef();
    const f = eventToForm(e);
    expect(f.channels).toEqual(['InApp', 'Email']);
    expect(f.escalateAfterMinutes).toBe('60');
    const req = buildEventRequest(e, { ...f, channels: ['Digest', 'InApp'], escalateAfterMinutes: '', deepLinkTemplate: '  ' });
    expect(req).toMatchObject({ id: 'e1', code: 'NTF-CRM-04', rowVersion: 'AAA=', defaultChannels: 'InApp,Digest', escalateAfterMinutes: null, deepLinkTemplate: null });
  });

  it('kiểm form sự kiện', () => {
    const f = eventToForm(eventDef());
    expect(validateEventForm(f)).toEqual({});
    const bad = validateEventForm({ ...f, name: ' ', channels: [], deepLinkTemplate: 'crm/leads', escalateAfterMinutes: '0', titleTemplate: '' });
    expect(Object.keys(bad).sort()).toEqual(['channels', 'deepLinkTemplate', 'escalateAfterMinutes', 'name', 'titleTemplate']);
  });
});

describe('lỗi', () => {
  it('thông điệp theo mã', () => {
    expect(notificationErrorMessage({ code: 'NTF_MANDATORY', message: '"X" là bắt buộc' })).toBe('"X" là bắt buộc');
    expect(notificationErrorMessage({ code: 'NTF_MANDATORY' })).toMatch(/bắt buộc/);
    expect(notificationErrorMessage({ status: 403 })).toMatch(/quyền/);
    expect(notificationErrorMessage({}, 'fb')).toBe('fb');
    expect(isNtfConflict({ code: 'CONCURRENCY_CONFLICT' })).toBe(true);
    expect(isNtfConflict({ status: 422, code: 'NTF_MANDATORY' })).toBe(false);
  });
});
