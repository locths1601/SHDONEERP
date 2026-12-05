import { describe, expect, it } from 'vitest';
import { buildOffboardingStages } from '../OffboardingProgress';
import type { ApprovalTaskItem } from '../api';

const step = (stepNo: number, stepName: string, status: ApprovalTaskItem['status']): ApprovalTaskItem => ({
  id: `t${stepNo}`, stepNo, stepName, approverType: 'DirectManager', status, canAdjustOutcome: false,
});

const base = {
  status: 'InApproval' as const,
  submittedDate: '2026-11-20',
  requestedLastDay: '2026-12-31',
  approvedLastDay: null,
  exitInterviewRequired: true,
  exitInterviewStatus: null,
  exitInterviewDueDate: null,
  steps: [step(1, 'Quản lý trực tiếp', 'Approved'), step(2, 'Phòng Nhân sự', 'Pending')],
};

const states = (c: Parameters<typeof buildOffboardingStages>[0]) => buildOffboardingStages(c).map((s) => `${s.label}:${s.state}`);

describe('buildOffboardingStages', () => {
  it('đơn đang duyệt: bước đã duyệt xong, bước HR đang chờ, phần sau chưa tới', () => {
    expect(states(base)).toEqual([
      'Nộp đơn:done', 'Quản lý trực tiếp:done', 'Phòng Nhân sự:current',
      'Ngày làm việc cuối:upcoming', 'Phỏng vấn nghỉ việc:upcoming', 'Đóng hồ sơ:upcoming',
    ]);
  });

  it('đã duyệt, chờ ngày nghỉ, phiếu phỏng vấn đang chờ nhân viên → hai bước cùng "đang"', () => {
    const s = states({ ...base, status: 'Recorded', approvedLastDay: '2026-12-15', exitInterviewStatus: 'Pending',
      steps: [step(1, 'Quản lý trực tiếp', 'Approved'), step(2, 'Phòng Nhân sự', 'Approved')] });
    expect(s).toContain('Ngày làm việc cuối:current');
    expect(s).toContain('Phỏng vấn nghỉ việc:current');
    expect(buildOffboardingStages({ ...base, status: 'Recorded', approvedLastDay: '2026-12-15' }).find((x) => x.key === 'last-day')?.hint).toBe('15/12/2026');
  });

  it('miễn phỏng vấn → bỏ qua; không yêu cầu phỏng vấn → không có bước đó', () => {
    expect(states({ ...base, status: 'Closed', exitInterviewStatus: 'Waived' })).toContain('Phỏng vấn nghỉ việc:skipped');
    expect(states({ ...base, exitInterviewRequired: false }).some((x) => x.startsWith('Phỏng vấn'))).toBe(false);
  });

  it('bị từ chối: bước từ chối đỏ, các bước chưa tới thành bỏ qua', () => {
    const s = states({ ...base, status: 'Rejected', steps: [step(1, 'Quản lý trực tiếp', 'Rejected'), step(2, 'Phòng Nhân sự', 'Waiting')] });
    expect(s).toEqual([
      'Nộp đơn:done', 'Quản lý trực tiếp:failed', 'Phòng Nhân sự:skipped',
      'Ngày làm việc cuối:skipped', 'Phỏng vấn nghỉ việc:skipped', 'Đóng hồ sơ:skipped',
    ]);
  });

  it('đã đóng hồ sơ: mọi bước xong', () => {
    const s = states({ ...base, status: 'Closed', exitInterviewStatus: 'Completed',
      steps: [step(1, 'Quản lý trực tiếp', 'Approved'), step(2, 'Phòng Nhân sự', 'Approved')] });
    expect(s.every((x) => x.endsWith(':done'))).toBe(true);
  });
});
