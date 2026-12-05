import { describe, expect, it } from 'vitest';
import {
  buildExplanationPayload,
  explanationServerFieldErrors,
  formatExplanationTimes,
  hrExplanationHref,
  missingTypeForCalculationStatus,
  myExplanationHref,
  readHrExplanationPrefill,
  readMyExplanationPrefill,
  validateExplanationForm,
  type ExplanationFormValues,
} from '../utils/explanation';

const values = (over: Partial<ExplanationFormValues> = {}): ExplanationFormValues => ({
  employeeId: '',
  workDate: '2026-12-03',
  missingType: 'Both',
  inTime: '08:00',
  outTime: '17:30',
  outNextDay: false,
  reason: 'Quên chấm công',
  ...over,
});

const me = { scope: 'me' as const, today: '2026-12-05' };

describe('giải trình công — kiểm tra form (backend vẫn kiểm lại)', () => {
  it('form đủ thông tin: không lỗi', () => {
    expect(validateExplanationForm(values(), me)).toEqual({});
  });

  it('chỉ đòi giờ của phía bị thiếu: thiếu giờ vào thì không cần giờ ra và ngược lại', () => {
    expect(validateExplanationForm(values({ missingType: 'In', outTime: '' }), me)).toEqual({});
    expect(validateExplanationForm(values({ missingType: 'Out', inTime: '' }), me)).toEqual({});
    expect(validateExplanationForm(values({ missingType: 'In', inTime: '' }), me)).toEqual({ inTime: 'Chọn giờ vào đề xuất.' });
    expect(validateExplanationForm(values({ missingType: 'Out', outTime: '' }), me)).toEqual({ outTime: 'Chọn giờ ra đề xuất.' });
  });

  it('giờ ra không sau giờ vào trong cùng ngày là lỗi; ca qua đêm thì chọn giờ ra thuộc hôm sau', () => {
    expect(validateExplanationForm(values({ inTime: '22:00', outTime: '06:00' }), me).outTime).toMatch(/Giờ ra phải sau giờ vào/);
    expect(validateExplanationForm(values({ inTime: '08:00', outTime: '08:00' }), me).outTime).toMatch(/Giờ ra phải sau giờ vào/);
    expect(validateExplanationForm(values({ inTime: '22:00', outTime: '06:00', outNextDay: true }), me)).toEqual({});
  });

  it('không giải trình cho ngày chưa tới; lý do bắt buộc và tối đa 1000 ký tự; HR phải chọn nhân viên', () => {
    expect(validateExplanationForm(values({ workDate: '2026-12-06' }), me).workDate).toBe('Không giải trình cho ngày chưa tới.');
    expect(validateExplanationForm(values({ workDate: '2026-12-05' }), me)).toEqual({});
    expect(validateExplanationForm(values({ workDate: '' }), me).workDate).toBe('Chọn ngày cần giải trình.');
    expect(validateExplanationForm(values({ reason: '   ' }), me).reason).toBe('Ghi lý do giải trình.');
    expect(validateExplanationForm(values({ reason: 'x'.repeat(1001) }), me).reason).toBe('Lý do tối đa 1000 ký tự.');
    expect(validateExplanationForm(values(), { scope: 'hr', today: '2026-12-05' }).employeeId).toBe('Chọn nhân viên.');
  });
});

describe('giải trình công — nội dung gửi lên', () => {
  it('tự phục vụ: KHÔNG gửi mã nhân viên; chỉ gửi giờ của phía bị thiếu', () => {
    const payload = buildExplanationPayload(values({ missingType: 'In', employeeId: 'e9' }), { scope: 'me', submit: true });
    expect(payload).toEqual({ workDate: '2026-12-03', missingType: 'In', proposedInTime: '08:00', proposedOutTime: null, outNextDay: false, reason: 'Quên chấm công', submit: true });
    expect('employeeId' in payload).toBe(false);
  });

  it('HR lập thay: gửi mã nhân viên; giờ ra hôm sau chỉ khi có giờ ra', () => {
    expect(buildExplanationPayload(values({ employeeId: 'e1', missingType: 'Out', outTime: '02:00', outNextDay: true }), { scope: 'hr', submit: false })).toEqual({
      employeeId: 'e1', workDate: '2026-12-03', missingType: 'Out', proposedInTime: null, proposedOutTime: '02:00', outNextDay: true, reason: 'Quên chấm công', submit: false,
    });
    expect(buildExplanationPayload(values({ missingType: 'In', outNextDay: true }), { scope: 'me', submit: true }).outNextDay).toBe(false);
  });

  it('lỗi theo ô của backend về đúng ô của form', () => {
    const error = Object.assign(new Error('x'), {
      details: [
        { field: 'proposedOutTime', message: 'Giờ ra phải sau giờ vào.' },
        { field: 'WorkDate', message: 'Ngày chưa tới.' },
        { field: 'unknown', message: 'bỏ qua' },
      ],
    });
    expect(explanationServerFieldErrors(error)).toEqual({ outTime: 'Giờ ra phải sau giờ vào.', workDate: 'Ngày chưa tới.' });
    expect(explanationServerFieldErrors(undefined)).toEqual({});
  });
});

describe('giải trình công — hiển thị', () => {
  it('giờ đề xuất theo phía bị thiếu; giờ ra qua ngày ghi "(hôm sau)"', () => {
    expect(formatExplanationTimes({ workDate: '2026-12-03T00:00:00', missingType: 'Both', proposedIn: '2026-12-03T08:00:00', proposedOut: '2026-12-03T17:30:00' })).toBe('Vào 08:00 · Ra 17:30');
    expect(formatExplanationTimes({ workDate: '2026-12-03T00:00:00', missingType: 'Out', proposedIn: null, proposedOut: '2026-12-04T02:00:00' })).toBe('Ra 02:00 (hôm sau)');
    expect(formatExplanationTimes({ workDate: '2026-12-03T00:00:00', missingType: 'In', proposedIn: '2026-12-03T08:05:00', proposedOut: null })).toBe('Vào 08:05');
  });
});

describe('giải trình công — mở đơn điền sẵn từ ngày cần giải trình', () => {
  it('trạng thái tính công → phía bị thiếu; trạng thái không cần giải trình → không có liên kết', () => {
    expect(missingTypeForCalculationStatus('MissingIn')).toBe('In');
    expect(missingTypeForCalculationStatus('MissingOut')).toBe('Out');
    expect(missingTypeForCalculationStatus('NeedsExplanation')).toBe('Both');
    expect(missingTypeForCalculationStatus('NoSchedule')).toBeNull();
    expect(missingTypeForCalculationStatus(null)).toBeNull();
  });

  it('liên kết trang cá nhân: tab "Đơn từ" của "Công của tôi", ngày và phía thiếu trên URL', () => {
    expect(myExplanationHref({ workDate: '2026-12-03T00:00:00', missingType: 'In' })).toBe('/me/attendance?tab=requests&lrExplain=2026-12-03&lrMissing=In');
    expect(myExplanationHref({ workDate: '2026-12-03' })).toBe('/me/attendance?tab=requests&lrExplain=2026-12-03');
  });

  it('liên kết HR: màn giải trình công, nhân viên + ngày + phía thiếu', () => {
    expect(hrExplanationHref({ employeeId: 'e1', workDate: '2026-12-03', missingType: 'Out' })).toBe('/ta/explanations?new=1&newEmp=e1&newDate=2026-12-03&newMissing=Out');
  });

  it('đọc điền sẵn từ URL: bỏ ngày sai định dạng và phía thiếu lạ', () => {
    expect(readMyExplanationPrefill(new URLSearchParams('lrExplain=2026-12-03&lrMissing=Out'))).toEqual({ workDate: '2026-12-03', missingType: 'Out' });
    expect(readMyExplanationPrefill(new URLSearchParams('lrExplain=2026-12-03&lrMissing=Bad'))).toEqual({ workDate: '2026-12-03', missingType: undefined });
    expect(readMyExplanationPrefill(new URLSearchParams('lrExplain=03/12/2026'))).toBeNull();
    expect(readMyExplanationPrefill(new URLSearchParams(''))).toBeNull();
    expect(readHrExplanationPrefill(new URLSearchParams('new=1&newEmp=e1&newDate=2026-12-03&newMissing=In'))).toEqual({ employeeId: 'e1', workDate: '2026-12-03', missingType: 'In' });
    expect(readHrExplanationPrefill(new URLSearchParams('new=1'))).toEqual({ employeeId: undefined, workDate: undefined, missingType: undefined });
    expect(readHrExplanationPrefill(new URLSearchParams('newEmp=e1'))).toBeNull();
  });
});
