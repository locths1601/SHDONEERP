import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OFFBOARDING_COLUMNS } from '../pages/OffboardingListPage';
import { RowAlerts } from '@/pages/hrm/components/employeeListColumns';
import type { OffboardingListItem } from '../api';

const row: OffboardingListItem = {
  id: '1', caseNumber: 'SHD/2026/NV-0001', employeeId: 'e1', employeeCode: 'NV01', employeeName: 'Nguyễn Văn An', department: 'Tuyển sinh',
  legalEntityName: 'SHD', channel: 'QuickGrid', status: 'Recorded', submittedDate: '2026-11-26', lastDay: '2026-12-01', reasonName: 'Hết hạn HĐ',
  createdAtUtc: '2026-11-26T03:00:00Z', rehireEligible: true, exitInterviewRequired: false, accountLockMode: 'AtLastDay',
};

describe('E5.2 — lưới hồ sơ nghỉ việc', () => {
  it('mỗi cột một trường, id không trùng', () => {
    expect(new Set(OFFBOARDING_COLUMNS.map((c) => c.id)).size).toBe(OFFBOARDING_COLUMNS.length);
    expect(OFFBOARDING_COLUMNS.filter((c) => c.label.includes('·'))).toEqual([]);
  });

  it('"Còn lại" tính theo ngày làm việc cuối, đỏ khi ≤ 7 ngày; hồ sơ đã đóng không hiện', () => {
    const col = OFFBOARDING_COLUMNS.find((c) => c.id === 'daysLeft')!;
    const { container, rerender } = render(<>{col.render(row, '2026-11-26')}</>);
    expect(container.textContent).toBe('5 ngày');
    expect(container.querySelector('.text-rose-600')).not.toBeNull();
    rerender(<>{col.render({ ...row, status: 'Cancelled' }, '2026-11-26')}</>);
    expect(container.textContent).toBe('—');
  });

  it('kênh tạo hiện nhãn tiếng Việt', () => {
    const col = OFFBOARDING_COLUMNS.find((c) => c.id === 'channel')!;
    render(<>{col.render(row, '2026-11-26')}</>);
    expect(screen.getByText('Tạo nhanh trên lưới')).toBeTruthy();
  });

  it('danh sách nhân sự: chip "Sắp nghỉ dd/MM"', () => {
    render(<RowAlerts e={{ scheduledLastDay: '2026-12-01T00:00:00' } as never} />);
    expect(screen.getByText('Sắp nghỉ 01/12')).toBeTruthy();
  });
});
