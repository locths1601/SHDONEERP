import { describe, expect, it } from 'vitest';
import { isValidWorkPhone } from '../components/EmployeeAccountInfo';

// Cùng bộ ví dụ với test backend Employee.SetWorkPhone — hai phía phải cho cùng kết quả.
describe('isValidWorkPhone', () => {
  it.each(['0912 345 678', '+84 912.345.678', '(028) 3823-4567', '', '   '])('hợp lệ: %s', (v) => expect(isValidWorkPhone(v)).toBe(true));
  it.each(['khong-phai-so', '12345', '0912345678901234567', '0912-345-67x', '09+12345678'])('không hợp lệ: %s', (v) =>
    expect(isValidWorkPhone(v)).toBe(false));
});
