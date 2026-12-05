import { describe, expect, it } from 'vitest';
import { myRequestRange, myRequestTitle, myRequestTotal } from '../components/missionColumns';
import { inboxSummary } from '../components/PendingTaRequestsPanel';
import type { MyTaRequestListItem, TaRequestInboxItem } from '../types';
import {
  buildLateEarlyPayload,
  formatLateEarlyMinutes,
  formatLateEarlyRange,
  lateEarlyServerFieldErrors,
  validateLateEarlyForm,
  type LateEarlyFormValues,
} from '../utils/lateEarly';

const values = (over: Partial<LateEarlyFormValues> = {}): LateEarlyFormValues => ({
  employeeId: '',
  fromDate: '2026-12-07',
  toDate: '2026-12-31',
  lateInMinutes: 30,
  earlyOutMinutes: null,
  reasonType: 'ChildCare',
  reason: '',
  ...over,
});

describe('đơn vào trễ / ra sớm — kiểm form (cùng luật với backend)', () => {
  it('đơn hợp lệ: khoảng ngày, một phía có phút, lý do có sẵn không cần ghi chú', () => {
    expect(validateLateEarlyForm(values(), { scope: 'me' })).toEqual({});
  });

  it('HR lập thay phải chọn nhân viên; tự phục vụ thì không hỏi', () => {
    expect(validateLateEarlyForm(values(), { scope: 'hr' }).employeeId).toBe('Chọn nhân viên.');
    expect(validateLateEarlyForm(values({ employeeId: 'e1' }), { scope: 'hr' })).toEqual({});
  });

  it('khoảng ngày: đến ngày không trước từ ngày; tối đa 366 ngày', () => {
    expect(validateLateEarlyForm(values({ toDate: '2026-12-06' }), { scope: 'me' }).toDate).toBe('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
    expect(validateLateEarlyForm(values({ fromDate: '2026-01-01', toDate: '2027-01-01' }), { scope: 'me' })).toEqual({});
    expect(validateLateEarlyForm(values({ fromDate: '2026-01-01', toDate: '2027-01-02' }), { scope: 'me' }).toDate).toBe('Một đơn tối đa 366 ngày.');
  });

  it('số phút: nguyên trong 0..480 mỗi phía, và ít nhất một phía khác 0', () => {
    expect(validateLateEarlyForm(values({ lateInMinutes: 480, earlyOutMinutes: 480 }), { scope: 'me' })).toEqual({});
    expect(validateLateEarlyForm(values({ lateInMinutes: 481 }), { scope: 'me' }).lateInMinutes).toBe('Nhập số phút nguyên từ 0 đến 480.');
    expect(validateLateEarlyForm(values({ earlyOutMinutes: 2.5 }), { scope: 'me' }).earlyOutMinutes).toBe('Nhập số phút nguyên từ 0 đến 480.');
    expect(validateLateEarlyForm(values({ lateInMinutes: 0, earlyOutMinutes: null }), { scope: 'me' }).lateInMinutes).toBe(
      'Nhập số phút vào trễ hoặc ra sớm (ít nhất một phía).'
    );
    expect(validateLateEarlyForm(values({ lateInMinutes: null, earlyOutMinutes: 15 }), { scope: 'me' })).toEqual({});
  });

  it('lý do "Khác" bắt buộc ghi rõ; ghi chú tối đa 1000 ký tự', () => {
    expect(validateLateEarlyForm(values({ reasonType: 'Other', reason: '  ' }), { scope: 'me' }).reason).toBe('Lý do khác: ghi rõ lý do.');
    expect(validateLateEarlyForm(values({ reasonType: 'Other', reason: 'Khám thai định kỳ' }), { scope: 'me' })).toEqual({});
    expect(validateLateEarlyForm(values({ reason: 'x'.repeat(1001) }), { scope: 'me' }).reason).toBe('Lý do tối đa 1000 ký tự.');
  });
});

describe('đơn vào trễ / ra sớm — nội dung gửi lên', () => {
  it('tự phục vụ: KHÔNG kèm mã nhân viên; phía để trống gửi 0; ghi chú trống gửi null', () => {
    const payload = buildLateEarlyPayload(values({ employeeId: 'e-ignored', reason: '  ' }), { scope: 'me', submit: false });
    expect(payload).toEqual({ fromDate: '2026-12-07', toDate: '2026-12-31', lateInMinutes: 30, earlyOutMinutes: 0, reasonType: 'ChildCare', reason: null, submit: false });
    expect('employeeId' in payload).toBe(false);
  });

  it('HR lập thay: kèm mã nhân viên', () => {
    expect(buildLateEarlyPayload(values({ employeeId: 'e1', reason: ' Con dưới 12 tháng ' }), { scope: 'hr', submit: true })).toMatchObject({
      employeeId: 'e1',
      reason: 'Con dưới 12 tháng',
      submit: true,
    });
  });

  it('lỗi theo ô của backend về đúng ô của form; trường lạ bị bỏ qua', () => {
    expect(
      lateEarlyServerFieldErrors({
        details: [
          { field: 'ToDate', message: 'Một đơn tối đa 366 ngày.' },
          { field: 'earlyOutMinutes', message: 'Số phút ra sớm từ 0 đến 480.' },
          { field: 'Something', message: 'x' },
        ],
      })
    ).toEqual({ toDate: 'Một đơn tối đa 366 ngày.', earlyOutMinutes: 'Số phút ra sớm từ 0 đến 480.' });
    expect(lateEarlyServerFieldErrors(new Error('boom'))).toEqual({});
  });
});

describe('đơn vào trễ / ra sớm — hiển thị trong các danh sách chung', () => {
  it('khoảng ngày và số phút', () => {
    expect(formatLateEarlyRange({ fromDate: '2026-12-07T00:00:00', toDate: '2026-12-07T00:00:00' })).toBe('07/12/2026');
    expect(formatLateEarlyRange({ fromDate: '2026-12-07T00:00:00', toDate: '2026-12-31T00:00:00' })).toBe('07/12/2026 → 31/12/2026');
    expect(formatLateEarlyMinutes({ lateInMinutes: 30, earlyOutMinutes: 15 })).toBe('Trễ 30 phút · Sớm 15 phút');
    expect(formatLateEarlyMinutes({ lateInMinutes: 0, earlyOutMinutes: 15 })).toBe('Sớm 15 phút');
  });

  it('"Đơn của tôi" (sp_Ta_Request_GetMine: mã lý do ở title, số phút ở cột riêng)', () => {
    const mine = {
      requestType: 'LateEarly', id: 'q1', title: 'ChildCare', place: null, fromDate: '2026-12-07T00:00:00', toDate: '2026-12-31T00:00:00', unit: null,
      halfDaySession: null, startAt: null, endAt: null, totalMinutes: 0, totalDays: null, dayCount: 25, lateInMinutes: 60, earlyOutMinutes: 0,
      reason: null, status: 'Submitted', submittedAtUtc: null, decidedByUserId: null, decidedByName: null, approverUserId: null, approverName: null,
      createdAtUtc: '2026-12-05T00:00:00Z', rowVersionBase64: null,
    } satisfies MyTaRequestListItem;
    expect(myRequestTitle(mine)).toBe('Vào trễ / ra sớm · Nuôi con nhỏ');
    expect(myRequestRange(mine)).toBe('07/12/2026 → 31/12/2026');
    expect(myRequestTotal(mine)).toBe('Trễ 60 phút');
  });

  it('hộp chờ duyệt: lý do · khoảng ngày · số phút', () => {
    const item = {
      requestType: 'LateEarly', requestId: 'q1', employeeId: 'e1', employeeCode: 'NV001', employeeName: 'A', department: null, legalEntityId: 'le1',
      legalEntityName: null, title: 'Personal', fromDate: '2026-12-07T00:00:00', toDate: '2026-12-08T00:00:00', totalDays: null, totalMinutes: null,
      lateInMinutes: 0, earlyOutMinutes: 20, reason: null, submittedAtUtc: null, assignedToMe: true, rowVersionBase64: 'rv',
    } satisfies TaRequestInboxItem;
    expect(inboxSummary(item)).toBe('Việc cá nhân · 07/12/2026 → 08/12/2026 · Sớm 20 phút');
  });
});
