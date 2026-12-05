import { describe, expect, it } from 'vitest';
import {
  buildOtPayload,
  formatOtHoursBreakdown,
  formatOtRange,
  isOtLateRegistration,
  otFormMinutes,
  otServerFieldErrors,
  validateOtForm,
  type OtFormValues,
} from '../utils/ot';

const values = (over: Partial<OtFormValues> = {}): OtFormValues => ({
  employeeId: '',
  workDate: '2026-12-07',
  mode: 'TimeRange',
  startTime: '17:30',
  endTime: '20:00',
  beforeHours: null,
  centerHours: null,
  afterHours: null,
  compensation: 'Pay',
  reason: '',
  ...over,
});

const ctx = { scope: 'me' as const, compOffEnabled: false, earliestWorkDate: '2026-12-05' };

describe('hiển thị đơn làm thêm giờ', () => {
  it('theo khoảng giờ: ngày · giờ, qua nửa đêm thêm "(hôm sau)"; theo số giờ: ngày · tổng số giờ', () => {
    expect(formatOtRange({ workDate: '2026-12-07T00:00:00', mode: 'TimeRange', startAt: '2026-12-07T17:30:00', endAt: '2026-12-07T20:00:00', requestedMinutes: 150 }))
      .toBe('07/12/2026 · 17:30–20:00');
    expect(formatOtRange({ workDate: '2026-12-07T00:00:00', mode: 'TimeRange', startAt: '2026-12-07T22:00:00', endAt: '2026-12-08T02:00:00', requestedMinutes: 240 }))
      .toBe('07/12/2026 · 22:00–02:00 (hôm sau)');
    expect(formatOtRange({ workDate: '2026-12-07T00:00:00', mode: 'ByHour', startAt: null, endAt: null, requestedMinutes: 210 })).toBe('07/12/2026 · 3 giờ 30 phút');
  });

  it('số giờ trước / giữa / sau giờ làm: chỉ phần có giờ, số kiểu Việt Nam', () => {
    expect(formatOtHoursBreakdown({ beforeNonOtHours: 1, centerNonOtHours: 0.5, afterNonOtHours: 2 })).toBe('Trước 1 giờ · Giữa 0,5 giờ · Sau 2 giờ');
    expect(formatOtHoursBreakdown({ beforeNonOtHours: null, centerNonOtHours: 0, afterNonOtHours: 1.5 })).toBe('Sau 1,5 giờ');
  });

  it('đăng ký bổ sung = ngày làm thêm trước hôm nay', () => {
    expect(isOtLateRegistration('2026-12-04', '2026-12-05')).toBe(true);
    expect(isOtLateRegistration('2026-12-05', '2026-12-05')).toBe(false);
    expect(isOtLateRegistration('', '2026-12-05')).toBe(false);
  });

  it('số phút xin làm thêm trên form: khoảng giờ (qua nửa đêm) hoặc tổng số giờ', () => {
    expect(otFormMinutes(values())).toBe(150);
    expect(otFormMinutes(values({ startTime: '22:00', endTime: '02:00' }))).toBe(240);
    expect(otFormMinutes(values({ mode: 'ByHour', beforeHours: 1, centerHours: null, afterHours: 2.5 }))).toBe(210);
    expect(otFormMinutes(values({ startTime: '' }))).toBe(0);
  });
});

describe('form lập đơn làm thêm giờ (backend vẫn kiểm lại)', () => {
  it('theo khoảng giờ: cần giờ bắt đầu, giờ kết thúc khác giờ bắt đầu', () => {
    expect(validateOtForm(values(), ctx)).toEqual({});
    expect(validateOtForm(values({ startTime: '' }), ctx)).toHaveProperty('startTime');
    expect(validateOtForm(values({ endTime: '' }), ctx)).toHaveProperty('endTime');
    expect(validateOtForm(values({ endTime: '17:30' }), ctx)).toHaveProperty('endTime');
  });

  it('theo số giờ: tổng phải lớn hơn 0 và không quá 24 giờ; mỗi ô từ 0 đến 24, tối đa 2 chữ số thập phân', () => {
    const byHour = (b: number | null, c: number | null, a: number | null) => values({ mode: 'ByHour', beforeHours: b, centerHours: c, afterHours: a });
    expect(validateOtForm(byHour(null, null, 2), ctx)).toEqual({});
    expect(validateOtForm(byHour(null, null, null), ctx)).toHaveProperty('afterHours');
    expect(validateOtForm(byHour(0, 0, 0), ctx)).toHaveProperty('afterHours');
    expect(validateOtForm(byHour(-1, null, 2), ctx)).toHaveProperty('beforeHours');
    expect(validateOtForm(byHour(null, 1.255, null), ctx)).toHaveProperty('centerHours');
    expect(validateOtForm(byHour(12, 12, 1), ctx)).toHaveProperty('afterHours');
  });

  it('nghỉ bù chỉ chọn được khi pháp nhân bật; ngày làm thêm không sớm hơn hạn đăng ký bổ sung', () => {
    expect(validateOtForm(values({ compensation: 'CompOff' }), ctx)).toHaveProperty('compensation');
    expect(validateOtForm(values({ compensation: 'CompOff' }), { ...ctx, compOffEnabled: true })).toEqual({});
    expect(validateOtForm(values({ workDate: '2026-12-05' }), ctx)).toEqual({});
    expect(validateOtForm(values({ workDate: '2026-12-04' }), ctx)).toHaveProperty('workDate');
    expect(validateOtForm(values({ workDate: '' }), ctx)).toHaveProperty('workDate');
  });

  it('HR phải chọn nhân viên', () => {
    expect(validateOtForm(values(), { ...ctx, scope: 'hr' })).toHaveProperty('employeeId');
  });

  it('payload chỉ mang các ô của chế độ đã chọn; tự phục vụ không gửi mã nhân viên', () => {
    const timeRange = buildOtPayload(values({ beforeHours: 1, reason: '  Chốt số liệu ' }), { scope: 'me', submit: true });
    expect(timeRange).toEqual({
      workDate: '2026-12-07', mode: 'TimeRange', startTime: '17:30', endTime: '20:00', beforeNonOtHours: null, centerNonOtHours: null, afterNonOtHours: null,
      compensation: 'Pay', reason: 'Chốt số liệu', submit: true,
    });
    expect(timeRange).not.toHaveProperty('employeeId');

    const byHour = buildOtPayload(values({ mode: 'ByHour', employeeId: 'e1', afterHours: 2 }), { scope: 'hr', submit: false });
    expect(byHour).toMatchObject({ mode: 'ByHour', startTime: null, endTime: null, beforeNonOtHours: null, afterNonOtHours: 2, employeeId: 'e1', submit: false });
  });

  it('lỗi theo ô của backend (camelCase hoặc PascalCase) được gắn vào đúng ô của form', () => {
    const error = Object.assign(new Error('x'), {
      details: [
        { field: 'compensation', message: 'Chưa bật nghỉ bù.' },
        { field: 'AfterNonOtHours', message: 'Phải nhập số giờ.' },
        { field: 'workDate', message: 'Quá hạn.' },
        { field: 'unknown', message: 'Bỏ qua' },
      ],
    });
    expect(otServerFieldErrors(error)).toEqual({ compensation: 'Chưa bật nghỉ bù.', afterHours: 'Phải nhập số giờ.', workDate: 'Quá hạn.' });
    expect(otServerFieldErrors(new Error('x'))).toEqual({});
    expect(otServerFieldErrors(null)).toEqual({});
  });
});
