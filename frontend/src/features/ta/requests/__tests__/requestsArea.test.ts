import { describe, expect, it } from 'vitest';
import area from '../area';
import { leaveRequestActions } from '../components/LeaveRequestDetailDrawer';
import type { TaLeaveRequestDetail } from '../types';

const detail = (over: Partial<TaLeaveRequestDetail> = {}): TaLeaveRequestDetail => ({
  id: 'r1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  department: null,
  legalEntityId: 'le1',
  legalEntityName: null,
  leaveTypeId: 'lt1',
  leaveTypeCode: 'PN',
  leaveTypeName: 'Phép năm',
  payType: 'Paid',
  fromDate: '2026-12-10T00:00:00',
  toDate: '2026-12-10T00:00:00',
  unit: 'Day',
  halfDaySession: null,
  totalMinutes: 480,
  totalDays: 1,
  reason: null,
  status: 'Submitted',
  submittedAtUtc: null,
  decidedAtUtc: null,
  decidedByUserId: null,
  decidedByName: null,
  decisionNote: null,
  approverUserId: null,
  approverName: null,
  createdAtUtc: '2026-12-05T00:00:00Z',
  rowVersionBase64: 'rv',
  createdByUserId: null,
  createdByName: null,
  attachmentCount: 0,
  isMine: false,
  canDecide: false,
  canHrCancel: false,
  canHrSubmit: false,
  intervals: [],
  history: [],
  ...over,
});

describe('khu vực đơn từ TA — đăng ký', () => {
  const screen = (path: string) => area.screens.find((s) => s.path === path);

  it('mỗi màn HR cần quyền xem của ĐÚNG loại đơn; màn tự phục vụ chỉ cần đăng nhập', () => {
    expect(area.key).toBe('requests');
    expect(screen('ta/requests')?.permission).toBe('ta.leave_request.view');
    expect(screen('ta/mission-requests')?.permission).toBe('ta.mission_request.view');
    expect(screen('ta/ot-requests')?.permission).toBe('ta.ot_request.view');
    expect(screen('me/leave-requests')?.permission).toBeNull();
  });

  it('mục menu: "Đơn từ" (30, migration 0099) rồi "Đơn công tác" trong nhóm chấm công; "Đơn công, phép & OT" trong nhóm Của tôi', () => {
    expect(screen('ta/requests')?.nav).toMatchObject({ group: 'ta', order: 30, label: 'Đơn từ' });
    expect(screen('ta/mission-requests')?.nav).toMatchObject({ group: 'ta', order: 31, label: 'Đơn công tác' });
    expect(screen('ta/ot-requests')?.nav).toMatchObject({ group: 'ta', order: 32, label: 'Đơn làm thêm giờ' });
    expect(screen('me/leave-requests')?.nav).toMatchObject({ group: 'me', label: 'Đơn công, phép & OT' });
  });
});

describe('thao tác trên một đơn công tác dùng chung quy tắc với đơn nghỉ', () => {
  const mission = (over: Partial<{ status: TaLeaveRequestDetail['status']; isMine: boolean; canDecide: boolean; canHrCancel: boolean; canHrSubmit: boolean }> = {}) => ({
    status: 'Approved' as TaLeaveRequestDetail['status'], fromDate: '2026-12-10T00:00:00', isMine: true, canDecide: false, canHrCancel: false, canHrSubmit: false, ...over,
  });

  it('chủ đơn hủy đơn công tác đã duyệt chỉ trước ngày đầu của đơn; từ ngày đó HR hủy', () => {
    expect(leaveRequestActions(mission(), 'me', '2026-12-09')).toMatchObject({ cancel: true, reasonRequired: true });
    expect(leaveRequestActions(mission(), 'me', '2026-12-10').cancel).toBe(false);
    expect(leaveRequestActions(mission({ isMine: false, canHrCancel: true }), 'hr', '2026-12-10')).toMatchObject({ cancel: true, reasonRequired: true });
  });
});

describe('thao tác trên một đơn làm thêm giờ dùng chung quy tắc với đơn nghỉ (ngày đầu = ngày làm thêm)', () => {
  const ot = { status: 'Approved' as TaLeaveRequestDetail['status'], fromDate: '2026-12-10T00:00:00', isMine: true, canDecide: false, canHrCancel: false, canHrSubmit: false };

  it('chủ đơn hủy đơn OT đã duyệt chỉ trước ngày làm thêm; từ ngày đó HR hủy', () => {
    expect(leaveRequestActions(ot, 'me', '2026-12-09')).toMatchObject({ cancel: true, reasonRequired: true });
    expect(leaveRequestActions(ot, 'me', '2026-12-10').cancel).toBe(false);
  });
});

describe('thao tác trên một đơn nghỉ theo vai người xem', () => {
  const today = '2026-12-05';

  it('chủ đơn: gửi đơn nháp, hủy đơn chờ duyệt, không tự duyệt', () => {
    expect(leaveRequestActions(detail({ isMine: true, status: 'Draft' }), 'me', today)).toMatchObject({ submit: true, cancel: true, decide: false });
    expect(leaveRequestActions(detail({ isMine: true, status: 'Submitted' }), 'me', today)).toMatchObject({ submit: false, cancel: true, decide: false, reasonRequired: false });
  });

  it('chủ đơn hủy đơn đã duyệt: chỉ trước ngày đầu của đơn, và phải ghi lý do', () => {
    expect(leaveRequestActions(detail({ isMine: true, status: 'Approved' }), 'me', today)).toMatchObject({ cancel: true, reasonRequired: true });
    expect(leaveRequestActions(detail({ isMine: true, status: 'Approved' }), 'me', '2026-12-10').cancel).toBe(false);
  });

  it('người duyệt được giao (không phải chủ đơn): duyệt / từ chối, không hủy, không gửi', () => {
    expect(leaveRequestActions(detail({ canDecide: true }), 'me', today)).toMatchObject({ decide: true, cancel: false, submit: false });
  });

  it('đường HR: duyệt và hủy thay cần quyền duyệt thay; gửi đơn nháp cần quyền lập thay; hủy luôn phải có lý do', () => {
    expect(leaveRequestActions(detail({ canDecide: true, canHrCancel: true }), 'hr', today)).toMatchObject({ decide: true, cancel: true, reasonRequired: true });
    // Chỉ có quyền xem: không thao tác gì.
    expect(leaveRequestActions(detail(), 'hr', today)).toMatchObject({ decide: false, cancel: false, submit: false });
    // Người được giao nhưng không có quyền HR: duyệt ở hộp "Chờ tôi duyệt", không phải ở đường HR.
    expect(leaveRequestActions(detail({ canDecide: true }), 'hr', today).decide).toBe(false);
    expect(leaveRequestActions(detail({ status: 'Draft', canHrSubmit: true }), 'hr', today)).toMatchObject({ submit: true, cancel: false });
    expect(leaveRequestActions(detail({ status: 'Rejected', canHrCancel: true }), 'hr', today).cancel).toBe(false);
  });
});
