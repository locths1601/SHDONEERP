import { describe, expect, it } from 'vitest';
import area from '../area';
import { HISTORY_ACTION_LABELS } from '../constants';
import {
  approvalLevelBadge,
  approvalLevelServerFieldErrors,
  buildApprovalLevelPayload,
  conditionsForRequestType,
  describeApprovalCondition,
  validateApprovalLevelForm,
  type ApprovalLevelFormValues,
} from '../utils/approvalLevels';

const values = (over: Partial<ApprovalLevelFormValues> = {}): ApprovalLevelFormValues => ({
  legalEntityId: 'le1',
  requestType: 'Leave',
  conditionType: 'LeaveDaysAbove',
  threshold: 3,
  approverEmployeeId: '',
  sortOrder: 1,
  isActive: true,
  note: '',
  ...over,
});

describe('cấp duyệt bổ sung — hộp "Chờ tôi duyệt" và lịch sử', () => {
  it('đơn một cấp không có nhãn cấp; đơn nhiều cấp hiện "Cấp x/y"', () => {
    expect(approvalLevelBadge({ approvalLevel: 1, approvalLevelCount: 1 })).toBeNull();
    expect(approvalLevelBadge({})).toBeNull();
    expect(approvalLevelBadge({ approvalLevel: 2, approvalLevelCount: 3 })).toBe('Cấp 2/3');
    expect(approvalLevelBadge({ approvalLevel: 1, approvalLevelCount: 2 })).toBe('Cấp 1/2');
  });

  it('lịch sử duyệt có nhãn cho bước "duyệt cấp và chuyển cấp sau"', () => {
    expect(HISTORY_ACTION_LABELS.ApproveLevel).toBe('Duyệt cấp (chuyển cấp sau)');
  });
});

describe('cấp duyệt bổ sung — điều kiện theo loại đơn (cùng luật với backend)', () => {
  it('mỗi loại đơn chỉ chọn được "mọi đơn" và điều kiện của chính nó', () => {
    expect(conditionsForRequestType('Leave')).toEqual(['Always', 'LeaveDaysAbove']);
    expect(conditionsForRequestType('Mission')).toEqual(['Always', 'MissionOverseas']);
    expect(conditionsForRequestType('Ot')).toEqual(['Always', 'OtMonthHoursAbove']);
    expect(conditionsForRequestType('LateEarly')).toEqual(['Always']);
    expect(conditionsForRequestType('Explanation')).toEqual(['Always']);
  });

  it('mô tả điều kiện giống mô tả backend ghi vào chuỗi cấp', () => {
    expect(describeApprovalCondition({ conditionType: 'LeaveDaysAbove', threshold: 3 })).toBe('Nghỉ trên 3 ngày');
    expect(describeApprovalCondition({ conditionType: 'OtMonthHoursAbove', threshold: 40.5 })).toBe('OT trong tháng trên 40,5 giờ');
    expect(describeApprovalCondition({ conditionType: 'MissionOverseas', threshold: null })).toBe('Công tác nước ngoài');
    expect(describeApprovalCondition({ conditionType: 'Always', threshold: null })).toBe('Mọi đơn');
  });
});

describe('cấp duyệt bổ sung — kiểm form', () => {
  it('quy tắc hợp lệ không có lỗi', () => {
    expect(validateApprovalLevelForm(values())).toEqual({});
    expect(validateApprovalLevelForm(values({ requestType: 'Mission', conditionType: 'MissionOverseas', threshold: null }))).toEqual({});
  });

  it('bắt buộc pháp nhân; điều kiện phải thuộc loại đơn', () => {
    expect(validateApprovalLevelForm(values({ legalEntityId: '' }))).toHaveProperty('legalEntityId');
    expect(validateApprovalLevelForm(values({ requestType: 'Ot', conditionType: 'LeaveDaysAbove' }))).toHaveProperty('conditionType');
  });

  it('ngưỡng: bắt buộc khi điều kiện cần ngưỡng, > 0, tối đa 9999, hai chữ số lẻ', () => {
    expect(validateApprovalLevelForm(values({ threshold: null }))).toHaveProperty('threshold');
    expect(validateApprovalLevelForm(values({ threshold: 0 }))).toHaveProperty('threshold');
    expect(validateApprovalLevelForm(values({ threshold: 10000 }))).toHaveProperty('threshold');
    expect(validateApprovalLevelForm(values({ threshold: 1.234 }))).toHaveProperty('threshold');
    expect(validateApprovalLevelForm(values({ threshold: 9999 }))).toEqual({});
    expect(validateApprovalLevelForm(values({ threshold: 1.1 }))).toEqual({});
  });

  it('thứ tự 1..99; ghi chú tối đa 500 ký tự', () => {
    expect(validateApprovalLevelForm(values({ sortOrder: 0 }))).toHaveProperty('sortOrder');
    expect(validateApprovalLevelForm(values({ sortOrder: 100 }))).toHaveProperty('sortOrder');
    expect(validateApprovalLevelForm(values({ note: 'x'.repeat(501) }))).toHaveProperty('note');
  });

  it('payload: bỏ ngưỡng khi điều kiện không cần; người duyệt trống = người có quyền duyệt thay', () => {
    expect(buildApprovalLevelPayload(values({ requestType: 'Mission', conditionType: 'MissionOverseas', threshold: 5, note: '  ' }), 'rv')).toEqual({
      legalEntityId: 'le1',
      requestType: 'Mission',
      conditionType: 'MissionOverseas',
      threshold: null,
      approverEmployeeId: null,
      sortOrder: 1,
      isActive: true,
      note: null,
      rowVersionBase64: 'rv',
    });
    expect(buildApprovalLevelPayload(values({ approverEmployeeId: 'e9' }), null)).toMatchObject({ threshold: 3, approverEmployeeId: 'e9' });
  });

  it('lỗi của backend về đúng ô (kể cả người duyệt chưa có tài khoản)', () => {
    const error = { code: 'APPROVER_NO_ACCOUNT', details: [{ field: 'approverEmployeeId', message: 'Chưa có tài khoản' }] };
    expect(approvalLevelServerFieldErrors(error)).toEqual({ approverEmployeeId: 'Chưa có tài khoản' });
    expect(approvalLevelServerFieldErrors({ details: [{ field: 'Threshold', message: 'Sai' }] })).toEqual({ threshold: 'Sai' });
    expect(approvalLevelServerFieldErrors(new Error('x'))).toEqual({});
  });
});

describe('cấp duyệt bổ sung — màn cấu hình', () => {
  it('màn ta/approval-levels cần quyền xem cấu hình chấm công, đứng ngay sau "Cấu hình chấm công"', () => {
    const screen = area.screens.find((s) => s.path === 'ta/approval-levels');
    expect(screen?.permission).toBe('ta.setup.view');
    expect(screen?.nav).toMatchObject({ group: 'ta', order: 71, label: 'Cấp duyệt bổ sung' });
  });
});
