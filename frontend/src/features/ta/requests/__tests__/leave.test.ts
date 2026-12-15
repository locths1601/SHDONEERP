import { describe, expect, it } from 'vitest';
import { allowedLeaveUnits, buildLeavePayload, canEmployeeCancel, formatLeaveRange, formatLeaveTotal, timeOfDay, validateLeaveForm } from '../utils/leave';
import type { LeaveFormValues } from '../utils/leave';
import type { TaLeaveTypeOption } from '../types';

const option = (over: Partial<TaLeaveTypeOption> = {}): TaLeaveTypeOption => ({
  id: 'lt1',
  code: 'PN',
  name: 'Phép năm',
  payType: 'Paid',
  allowDay: true,
  allowHalfDay: true,
  allowHour: false,
  requiresAttachment: false,
  maxDaysPerRequest: null,
  ...over,
});

const form = (over: Partial<LeaveFormValues> = {}): LeaveFormValues => ({
  employeeId: '',
  leaveTypeId: 'lt1',
  unit: 'Day',
  fromDate: '2026-12-07',
  toDate: '2026-12-09',
  halfDaySession: 'AM',
  startTime: '',
  endTime: '',
  reason: '',
  ...over,
});

describe('đơn nghỉ — hiển thị', () => {
  it('khoảng ngày: một ngày, nhiều ngày, nửa ngày và theo giờ', () => {
    expect(formatLeaveRange({ fromDate: '2026-12-07T00:00:00', toDate: '2026-12-07T00:00:00', unit: 'Day', halfDaySession: null })).toBe('07/12/2026');
    expect(formatLeaveRange({ fromDate: '2026-12-07T00:00:00', toDate: '2026-12-11T00:00:00', unit: 'Day', halfDaySession: null })).toBe('07/12/2026 → 11/12/2026');
    expect(formatLeaveRange({ fromDate: '2026-12-07T00:00:00', toDate: '2026-12-07T00:00:00', unit: 'HalfDay', halfDaySession: 'PM' })).toBe('07/12/2026 · Buổi chiều');
    expect(formatLeaveRange({ fromDate: '2026-12-07T00:00:00', toDate: '2026-12-07T00:00:00', unit: 'Hour', halfDaySession: null })).toBe('07/12/2026 · Theo giờ');
  });

  it('tổng thời gian: ngày cho nghỉ ngày / nửa ngày, giờ-phút cho nghỉ theo giờ', () => {
    expect(formatLeaveTotal(4, 1920, 'Day')).toBe('4 ngày');
    expect(formatLeaveTotal(0.5, 270, 'HalfDay')).toBe('0,5 ngày');
    expect(formatLeaveTotal(0.25, 120, 'Hour')).toBe('2 giờ');
    expect(formatLeaveTotal(0.313, 150, 'Hour')).toBe('2 giờ 30 phút');
    expect(formatLeaveTotal(0.063, 30, 'Hour')).toBe('30 phút');
  });

  it('giờ trong ngày lấy từ mốc giờ địa phương của khoảng nghỉ', () => {
    expect(timeOfDay('2026-12-07T08:00:00')).toBe('08:00');
    expect(timeOfDay('2026-12-08T17:30:00')).toBe('17:30');
  });
});

describe('đơn nghỉ — nhân viên tự hủy (Q-LEAVE-1)', () => {
  const today = '2026-12-05';

  it('đơn nháp và đơn chờ duyệt: hủy được', () => {
    expect(canEmployeeCancel({ status: 'Draft', fromDate: '2026-12-01T00:00:00' }, today)).toBe(true);
    expect(canEmployeeCancel({ status: 'Submitted', fromDate: '2026-12-01T00:00:00' }, today)).toBe(true);
  });

  it('đơn đã duyệt: chỉ hủy được khi chưa tới ngày đầu của đơn', () => {
    expect(canEmployeeCancel({ status: 'Approved', fromDate: '2026-12-06T00:00:00' }, today)).toBe(true);
    expect(canEmployeeCancel({ status: 'Approved', fromDate: '2026-12-05T00:00:00' }, today)).toBe(false);
    expect(canEmployeeCancel({ status: 'Approved', fromDate: '2026-12-01T00:00:00' }, today)).toBe(false);
  });

  it('đơn đã từ chối / đã hủy: không còn gì để hủy', () => {
    expect(canEmployeeCancel({ status: 'Rejected', fromDate: '2026-12-10T00:00:00' }, today)).toBe(false);
    expect(canEmployeeCancel({ status: 'Cancelled', fromDate: '2026-12-10T00:00:00' }, today)).toBe(false);
  });
});

describe('đơn nghỉ — form lập đơn', () => {
  it('chỉ đưa ra đơn vị mà loại nghỉ cho phép', () => {
    expect(allowedLeaveUnits(option())).toEqual(['Day', 'HalfDay']);
    expect(allowedLeaveUnits(option({ allowDay: false, allowHalfDay: false, allowHour: true }))).toEqual(['Hour']);
    expect(allowedLeaveUnits(undefined)).toEqual(['Day', 'HalfDay', 'Hour']);
  });

  it('báo lỗi theo trường: thiếu loại nghỉ, ngày ngược, thiếu giờ, thiếu tệp bắt buộc, HR chưa chọn nhân viên', () => {
    expect(validateLeaveForm(form(), option(), { scope: 'me', attachmentCount: 0, submit: true })).toEqual({});
    expect(validateLeaveForm(form({ leaveTypeId: '' }), undefined, { scope: 'me', attachmentCount: 0, submit: true })).toEqual({ leaveTypeId: 'Chọn loại nghỉ.' });
    expect(validateLeaveForm(form({ toDate: '2026-12-01' }), option(), { scope: 'me', attachmentCount: 0, submit: true })).toEqual({
      toDate: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.',
    });
    expect(validateLeaveForm(form({ unit: 'Hour', startTime: '09:00', endTime: '' }), option({ allowHour: true }), { scope: 'me', attachmentCount: 0, submit: true })).toEqual({
      endTime: 'Chọn giờ kết thúc.',
    });
    expect(validateLeaveForm(form(), option({ requiresAttachment: true }), { scope: 'me', attachmentCount: 0, submit: true })).toEqual({
      attachments: 'Loại nghỉ Phép năm bắt buộc có tệp đính kèm.',
    });
    // Lưu nháp thì chưa cần tệp đính kèm.
    expect(validateLeaveForm(form(), option({ requiresAttachment: true }), { scope: 'me', attachmentCount: 0, submit: false })).toEqual({});
    expect(validateLeaveForm(form(), option(), { scope: 'hr', attachmentCount: 0, submit: true })).toEqual({ employeeId: 'Chọn nhân viên.' });
  });

  it('nội dung gửi đi: nửa ngày / theo giờ chỉ một ngày; tự phục vụ không bao giờ có mã nhân viên', () => {
    expect(buildLeavePayload(form({ employeeId: 'e9', reason: '  Về quê  ' }), { scope: 'me', attachmentIds: ['d1'], submit: true })).toEqual({
      leaveTypeId: 'lt1',
      fromDate: '2026-12-07',
      toDate: '2026-12-09',
      unit: 'Day',
      halfDaySession: null,
      startTime: null,
      endTime: null,
      reason: 'Về quê',
      attachmentDocumentIds: ['d1'],
      submit: true,
    });

    expect(buildLeavePayload(form({ unit: 'HalfDay', halfDaySession: 'PM' }), { scope: 'me', attachmentIds: [], submit: false })).toMatchObject({
      fromDate: '2026-12-07',
      toDate: '2026-12-07',
      unit: 'HalfDay',
      halfDaySession: 'PM',
      submit: false,
    });

    expect(buildLeavePayload(form({ employeeId: 'e9', unit: 'Hour', startTime: '09:00', endTime: '11:00' }), { scope: 'hr', attachmentIds: [], submit: true })).toMatchObject({
      employeeId: 'e9',
      toDate: '2026-12-07',
      startTime: '09:00',
      endTime: '11:00',
      halfDaySession: null,
    });
  });

  it('gán phép nhanh (roster §9): chỉ đường HR gửi approveNow, và chỉ khi được yêu cầu', () => {
    const hr = buildLeavePayload(form({ employeeId: 'e9' }), { scope: 'hr', attachmentIds: [], submit: true, approveNow: true });
    expect(hr).toMatchObject({ employeeId: 'e9', submit: true, approveNow: true });
    // Không yêu cầu → nội dung gửi đi như cũ (không có trường approveNow).
    expect(buildLeavePayload(form({ employeeId: 'e9' }), { scope: 'hr', attachmentIds: [], submit: true })).not.toHaveProperty('approveNow');
    // Tự phục vụ không có trường này; lưu nháp không bao giờ duyệt luôn.
    expect(buildLeavePayload(form(), { scope: 'me', attachmentIds: [], submit: true, approveNow: true })).not.toHaveProperty('approveNow');
    expect(buildLeavePayload(form({ employeeId: 'e9' }), { scope: 'hr', attachmentIds: [], submit: false, approveNow: true })).not.toHaveProperty('approveNow');
  });
});
