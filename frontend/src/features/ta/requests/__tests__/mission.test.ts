import { describe, expect, it } from 'vitest';
import {
  buildMissionPayload,
  formatMinutes,
  formatMissionCost,
  formatMissionRange,
  formatMissionTotal,
  missionCrossesMidnight,
  validateMissionForm,
  type MissionFormValues,
} from '../utils/mission';

const values = (over: Partial<MissionFormValues> = {}): MissionFormValues => ({
  employeeId: '',
  missionKind: 'Domestic',
  unit: 'Day',
  fromDate: '2026-12-07',
  toDate: '2026-12-07',
  halfDaySession: 'AM',
  startTime: '',
  endTime: '',
  location: 'Chi nhánh Đà Nẵng',
  countryCode: '',
  purpose: 'Gặp khách hàng',
  estimatedCost: null,
  currencyCode: 'VND',
  contactName: '',
  contactPhone: '',
  ...over,
});

const me = { scope: 'me' as const };

describe('hiển thị đơn công tác', () => {
  it('khoảng thời gian: nhiều ngày hiện hai đầu; cả ngày hiện một ngày; nửa ngày / theo giờ kèm giờ của khoảng', () => {
    expect(formatMissionRange({ fromDate: '2026-12-07T00:00:00', toDate: '2026-12-11T00:00:00', unit: 'MultiDay', startAt: '2026-12-07T08:00:00', endAt: '2026-12-11T17:00:00' })).toBe('07/12/2026 → 11/12/2026');
    expect(formatMissionRange({ fromDate: '2026-12-07T00:00:00', toDate: '2026-12-07T00:00:00', unit: 'Day', startAt: '2026-12-07T08:00:00', endAt: '2026-12-07T17:00:00' })).toBe('07/12/2026');
    expect(formatMissionRange({ fromDate: '2026-12-07T00:00:00', toDate: '2026-12-07T00:00:00', unit: 'HalfDay', startAt: '2026-12-07T13:00:00', endAt: '2026-12-07T17:00:00' })).toBe('07/12/2026 · 13:00–17:00');
    expect(formatMissionRange({ fromDate: '2026-12-12T00:00:00', toDate: '2026-12-12T00:00:00', unit: 'Hour', startAt: '2026-12-12T22:00:00', endAt: '2026-12-13T01:30:00' })).toBe('12/12/2026 · 22:00–01:30 (hôm sau)');
    // Đơn nháp chưa có khoảng: chỉ hiện ngày và đơn vị.
    expect(formatMissionRange({ fromDate: '2026-12-07T00:00:00', toDate: '2026-12-07T00:00:00', unit: 'Hour', startAt: null, endAt: null })).toBe('07/12/2026 · Theo giờ');
  });

  it('tổng thời gian: theo ngày với cả ngày / nhiều ngày, theo giờ-phút với nửa ngày / theo giờ', () => {
    expect(formatMissionTotal('MultiDay', 1920, 4)).toBe('4 ngày');
    expect(formatMissionTotal('Day', 480, 1)).toBe('1 ngày');
    expect(formatMissionTotal('HalfDay', 240, 1)).toBe('4 giờ');
    expect(formatMissionTotal('Hour', 150, 1)).toBe('2 giờ 30 phút');
    expect(formatMinutes(45)).toBe('45 phút');
    expect(formatMinutes(0)).toBe('0 phút');
  });

  it('chi phí kèm loại tiền, phân cách hàng nghìn kiểu Việt Nam; không có chi phí → chuỗi rỗng', () => {
    expect(formatMissionCost(2500000, 'VND')).toBe('2.500.000 VND');
    expect(formatMissionCost(1250.5, 'USD')).toBe('1.250,5 USD');
    expect(formatMissionCost(0, 'VND')).toBe('0 VND');
    expect(formatMissionCost(null, 'VND')).toBe('');
  });

  it('giờ kết thúc không lớn hơn giờ bắt đầu = qua nửa đêm', () => {
    expect(missionCrossesMidnight('22:00', '01:30')).toBe(true);
    expect(missionCrossesMidnight('09:00', '11:00')).toBe(false);
    expect(missionCrossesMidnight('', '11:00')).toBe(false);
  });
});

describe('kiểm tra form đơn công tác (backend vẫn kiểm lại)', () => {
  it('đơn trong nước cả ngày hợp lệ không có lỗi', () => {
    expect(validateMissionForm(values(), me)).toEqual({});
  });

  it('có chi phí thì phải có loại tiền; chi phí không được âm', () => {
    expect(validateMissionForm(values({ estimatedCost: 500000, currencyCode: '' }), me)).toEqual({ currencyCode: 'Đã ghi chi phí thì phải chọn loại tiền.' });
    expect(validateMissionForm(values({ estimatedCost: -1 }), me)).toEqual({ estimatedCost: 'Chi phí dự kiến phải từ 0 trở lên.' });
    // Không ghi chi phí: loại tiền không bị đòi.
    expect(validateMissionForm(values({ estimatedCost: null, currencyCode: '' }), me)).toEqual({});
  });

  it('công tác nước ngoài phải có mã quốc gia 2–3 chữ cái', () => {
    expect(validateMissionForm(values({ missionKind: 'Overseas', countryCode: '' }), me)).toEqual({ countryCode: 'Công tác nước ngoài phải ghi quốc gia.' });
    expect(validateMissionForm(values({ missionKind: 'Overseas', countryCode: 'Nhật' }), me)).toEqual({ countryCode: 'Mã quốc gia gồm 2 hoặc 3 chữ cái, vd. JP.' });
    expect(validateMissionForm(values({ missionKind: 'Overseas', countryCode: 'jp' }), me)).toEqual({});
    // Trong nước: không đòi quốc gia.
    expect(validateMissionForm(values({ missionKind: 'Domestic', countryCode: '' }), me)).toEqual({});
  });

  it('công tác phải có địa điểm; làm việc từ xa thì không', () => {
    expect(validateMissionForm(values({ location: '  ' }), me)).toEqual({ location: 'Ghi địa điểm công tác.' });
    expect(validateMissionForm(values({ missionKind: 'Wfh', location: '' }), me)).toEqual({});
  });

  it('nhiều ngày cần ngày kết thúc sau ngày bắt đầu; theo giờ cần hai giờ khác nhau', () => {
    expect(validateMissionForm(values({ unit: 'MultiDay', toDate: '2026-12-07' }), me)).toEqual({ toDate: 'Đơn nhiều ngày phải kết thúc sau ngày bắt đầu; đi một ngày hãy chọn "Cả ngày".' });
    expect(validateMissionForm(values({ unit: 'MultiDay', toDate: '2026-12-09' }), me)).toEqual({});
    expect(validateMissionForm(values({ unit: 'Hour' }), me)).toEqual({ startTime: 'Chọn giờ bắt đầu.', endTime: 'Chọn giờ kết thúc.' });
    expect(validateMissionForm(values({ unit: 'Hour', startTime: '09:00', endTime: '09:00' }), me)).toEqual({ endTime: 'Giờ kết thúc phải khác giờ bắt đầu.' });
  });

  it('HR lập thay phải chọn nhân viên', () => {
    expect(validateMissionForm(values(), { scope: 'hr' })).toEqual({ employeeId: 'Chọn nhân viên.' });
  });
});

describe('nội dung gửi lên API', () => {
  it('tự phục vụ KHÔNG gửi mã nhân viên; ô không áp dụng cho lựa chọn hiện tại thì gửi null', () => {
    const payload = buildMissionPayload(values({ employeeId: 'e-khac', countryCode: 'JP', estimatedCost: null, currencyCode: 'USD', toDate: '2026-12-20' }), {
      scope: 'me',
      attachmentIds: ['d1'],
      submit: true,
    });

    expect(payload).toEqual({
      missionKind: 'Domestic',
      unit: 'Day',
      fromDate: '2026-12-07',
      toDate: '2026-12-07', // chỉ đơn nhiều ngày mới có ngày kết thúc riêng
      halfDaySession: null,
      startTime: null,
      endTime: null,
      location: 'Chi nhánh Đà Nẵng',
      countryCode: null, // không phải công tác nước ngoài
      purpose: 'Gặp khách hàng',
      estimatedCost: null,
      currencyCode: null, // không có chi phí
      contactName: null,
      contactPhone: null,
      attachmentDocumentIds: ['d1'],
      submit: true,
    });
    expect('employeeId' in payload).toBe(false);
  });

  it('HR lập thay: có mã nhân viên; nước ngoài theo giờ có chi phí giữ đủ các ô', () => {
    const payload = buildMissionPayload(
      values({ employeeId: 'e1', missionKind: 'Overseas', unit: 'Hour', startTime: '09:00', endTime: '11:30', countryCode: ' jp ', location: ' Tokyo ', estimatedCost: 1200, currencyCode: 'USD', contactName: ' Chị Lan ', contactPhone: '0905' }),
      { scope: 'hr', attachmentIds: [], submit: false }
    );

    expect(payload).toMatchObject({
      employeeId: 'e1', missionKind: 'Overseas', unit: 'Hour', startTime: '09:00', endTime: '11:30', countryCode: 'JP', location: 'Tokyo',
      estimatedCost: 1200, currencyCode: 'USD', contactName: 'Chị Lan', contactPhone: '0905', submit: false,
    });
  });
});
