import { describe, expect, it } from 'vitest';
import {
  TIMECARD_OVERRIDE_FIELDS,
  buildOverrideRequest,
  formatOverrideInput,
  isOverridableField,
  parseOverrideInput,
  validateOverrideReason,
} from '../utils/timecardOverride';
import { TIMECARD_DETAIL_FIELDS } from '../utils/timecardDetail';

describe('danh sách trường được sửa tay (khớp TaTimecardOverrideFields phía server)', () => {
  it('30 trường: 22 trường phút + 8 trường công', () => {
    const kinds = Object.values(TIMECARD_OVERRIDE_FIELDS);
    expect(kinds).toHaveLength(30);
    expect(kinds.filter((k) => k === 'minutes')).toHaveLength(22);
    expect(kinds.filter((k) => k === 'card')).toHaveLength(8);
  });

  it('mọi dòng của bảng chi tiết sửa tay được, trừ tổng OT (tổng của 10 mức)', () => {
    const notEditable = TIMECARD_DETAIL_FIELDS.map((f) => f.field).filter((f) => !isOverridableField(f));
    expect(notEditable).toEqual(['TotalOtMinutes']);
  });

  it('không nhận trường ngoài danh sách', () => {
    for (const field of ['FirstIn', 'RequiredMinutes', 'ShiftCardCount', 'LeaveMinutes', 'workingCardCount', '']) {
      expect(isOverridableField(field)).toBe(false);
    }
  });
});

describe('parseOverrideInput', () => {
  it('phút: nhận "giờ:phút" hoặc số phút nguyên', () => {
    expect(parseOverrideInput('WorkingMinutes', '7:45')).toEqual({ value: 465 });
    expect(parseOverrideInput('WorkingMinutes', ' 8:00 ')).toEqual({ value: 480 });
    expect(parseOverrideInput('CalculatedLateMinutes', '0')).toEqual({ value: 0 });
    expect(parseOverrideInput('Ot1Minutes', '90')).toEqual({ value: 90 });
    expect(parseOverrideInput('Ot1Minutes', '24:00')).toEqual({ value: 1440 });
  });

  it('phút: từ chối trống, số lẻ, âm, phút ≥ 60 và quá một ngày', () => {
    for (const text of ['', ' ', '7,5', '-5', '7:75', '24:01', '1441', 'abc', '7:5']) {
      expect(parseOverrideInput('WorkingMinutes', text)).toHaveProperty('error');
    }
  });

  it('công: nhận dấu phẩy hoặc chấm, tối đa 3 chữ số thập phân, 0…10', () => {
    expect(parseOverrideInput('WorkingCardCount', '1')).toEqual({ value: 1 });
    expect(parseOverrideInput('WorkingCardCount', '0,5')).toEqual({ value: 0.5 });
    expect(parseOverrideInput('HolidayCardCount', '0.125')).toEqual({ value: 0.125 });
    expect(parseOverrideInput('RecognizedCardCount', '10')).toEqual({ value: 10 });
    for (const text of ['', '0,1234', '-1', '10,001', '1:00', 'x']) {
      expect(parseOverrideInput('WorkingCardCount', text)).toHaveProperty('error');
    }
  });

  it('trường không sửa tay được → lỗi', () => {
    expect(parseOverrideInput('TotalOtMinutes', '10')).toHaveProperty('error');
  });
});

describe('formatOverrideInput — giá trị điền sẵn vào ô nhập', () => {
  it('phút theo "giờ:phút", công theo số Việt', () => {
    expect(formatOverrideInput('WorkingMinutes', 465)).toBe('7:45');
    expect(formatOverrideInput('WorkingCardCount', 0.5)).toBe('0,5');
    expect(formatOverrideInput('WorkingCardCount', 1)).toBe('1');
  });

  it('điền sẵn rồi phân tích lại ra đúng giá trị', () => {
    expect(parseOverrideInput('AbsentMinutes', formatOverrideInput('AbsentMinutes', 265))).toEqual({ value: 265 });
    expect(parseOverrideInput('AbsentCardCount', formatOverrideInput('AbsentCardCount', 0.125))).toEqual({ value: 0.125 });
  });
});

describe('validateOverrideReason', () => {
  it('bắt buộc, tối đa 1000 ký tự', () => {
    expect(validateOverrideReason('')).toBe('Phải nhập lý do sửa tay.');
    expect(validateOverrideReason('   ')).toBe('Phải nhập lý do sửa tay.');
    expect(validateOverrideReason('x'.repeat(1001))).toBe('Lý do tối đa 1000 ký tự.');
    expect(validateOverrideReason('Kẹt xe có xác nhận')).toBeNull();
  });
});

describe('buildOverrideRequest', () => {
  it('gửi đúng tên cột, giá trị số, lý do đã cắt khoảng trắng và phiên bản ngày công đang xem', () => {
    expect(buildOverrideRequest('WorkingCardCount', 1, '  Kẹt xe  ', 'rv')).toEqual({
      fieldName: 'WorkingCardCount',
      value: 1,
      reason: 'Kẹt xe',
      rowVersionBase64: 'rv',
    });
  });
});
