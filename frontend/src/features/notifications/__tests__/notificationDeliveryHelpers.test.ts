import { describe, expect, it } from 'vitest';
import {
  channelLabel,
  channelsLabel,
  CHANNEL_OPTIONS,
  deliveryRangeLabel,
  getDeliveryStatusMeta,
  isEscalatedTitle,
  parseDeliveryParams,
  skipReasonLabel,
  stripEscalationPrefix,
} from '../helpers';

describe('nhật ký gửi — lý do bỏ qua', () => {
  it('ánh xạ từng mã lý do', () => {
    expect(skipReasonLabel('PreferenceOff')).toBe('Người nhận tắt');
    expect(skipReasonLabel('QuietHours')).toBe('Giờ yên lặng');
    expect(skipReasonLabel('Digest')).toBe('Qua bản tin');
  });
  it('ghép lý do kép, bỏ khoảng trắng / trùng, không phân biệt hoa thường', () => {
    expect(skipReasonLabel('QuietHours;Digest')).toBe('Giờ yên lặng, Qua bản tin');
    expect(skipReasonLabel(' quiethours ; DIGEST ;')).toBe('Giờ yên lặng, Qua bản tin');
    expect(skipReasonLabel('Digest;Digest')).toBe('Qua bản tin');
  });
  it('mã lạ giữ nguyên, rỗng → chuỗi rỗng', () => {
    expect(skipReasonLabel('SmtpDown;QuietHours')).toBe('SmtpDown, Giờ yên lặng');
    expect(skipReasonLabel(null)).toBe('');
    expect(skipReasonLabel('')).toBe('');
  });
});

describe('nhật ký gửi — kênh & trạng thái', () => {
  it('nhãn kênh đơn', () => {
    expect(channelLabel('InApp')).toBe('Trong ứng dụng');
    expect(channelLabel('Email')).toBe('Email');
    expect(channelLabel('Digest')).toBe('Bản tin');
    expect(channelLabel('digest')).toBe('Bản tin');
    expect(channelLabel('Sms')).toBe('Sms');
    expect(channelLabel(null)).toBe('—');
  });
  it('danh sách kênh mặc định có Bản tin', () => {
    expect(CHANNEL_OPTIONS.map((o) => o.value)).toEqual(['InApp', 'Email', 'Digest']);
    expect(channelsLabel('InApp,Digest')).toBe('Trong ứng dụng + Bản tin');
  });
  it('trạng thái gửi → nhãn + tông màu', () => {
    expect(getDeliveryStatusMeta('Sent')).toEqual({
      label: 'Đã gửi',
      tone: 'info',
    });
    expect(getDeliveryStatusMeta('Skipped')).toEqual({
      label: 'Bỏ qua',
      tone: 'neutral',
    });
    expect(getDeliveryStatusMeta('Pending')).toEqual({
      label: 'Chờ',
      tone: 'warning',
    });
    expect(getDeliveryStatusMeta('Failed')).toEqual({
      label: 'Lỗi',
      tone: 'danger',
    });
    expect(getDeliveryStatusMeta('Weird').label).toBe('Weird');
  });
});

describe('leo thang', () => {
  it('nhận diện tiêu đề leo thang theo tiền tố', () => {
    expect(isEscalatedTitle('Leo thang: Lead ABC quá hạn liên hệ')).toBe(true);
    expect(isEscalatedTitle('  Leo thang: X')).toBe(true);
    expect(isEscalatedTitle('Lead ABC — leo thang: không')).toBe(false);
    expect(isEscalatedTitle('Leo thang X')).toBe(false);
    expect(isEscalatedTitle(null)).toBe(false);
  });
  it('bỏ tiền tố khi hiển thị cạnh huy hiệu', () => {
    expect(stripEscalationPrefix('Leo thang: Lead ABC quá hạn')).toBe('Lead ABC quá hạn');
    expect(stripEscalationPrefix('Lead ABC')).toBe('Lead ABC');
  });
});

describe('nhật ký gửi — bộ lọc URL', () => {
  it('đọc bộ lọc hợp lệ, bỏ giá trị sai', () => {
    const q = parseDeliveryParams(
      new URLSearchParams('tab=log&event=NTF-CRM-01&channel=Digest&status=Skipped&q=an&from=2026-11-01&to=2026-11-30&page=3&size=100')
    );
    expect(q).toEqual({
      eventCode: 'NTF-CRM-01',
      channel: 'Digest',
      status: 'Skipped',
      searchTerm: 'an',
      fromDate: '2026-11-01',
      toDate: '2026-11-30',
      pageNumber: 3,
      pageSize: 100,
    });
    const bad = parseDeliveryParams(new URLSearchParams('channel=Sms&status=Nope&from=01/11/2026&page=-2&size=7'));
    expect(bad).toMatchObject({
      channel: null,
      status: null,
      fromDate: null,
      pageNumber: 1,
      pageSize: 50,
    });
  });
  it('nhãn khoảng ngày', () => {
    expect(deliveryRangeLabel(null, null)).toBe('7 ngày qua');
    expect(deliveryRangeLabel('2026-11-01', '2026-11-30')).toBe('01/11/2026 – 30/11/2026');
    expect(deliveryRangeLabel('2026-11-05', '2026-11-05')).toBe('05/11/2026');
    expect(deliveryRangeLabel('2026-11-05', null)).toBe('Từ 05/11/2026');
    expect(deliveryRangeLabel(null, '2026-11-05')).toBe('Đến 05/11/2026');
  });
});
