import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { StudentKpiOverview } from '../components/StudentKpiOverview';
import type { StudentDirectoryStats } from '../types/studentDirectory';
import type { DossierFunnelBucket, DossierFunnelSummary } from '../../studentChecklist/types';

const mockStats: StudentDirectoryStats = {
  totalStudents: 70,
  activeCount: 70,
  inactiveCount: 0,
  newLast30DaysCount: 70,
  maleCount: 26,
  femaleCount: 44,
  otherGenderCount: 0,
  unspecifiedGenderCount: 0,
  malePercentage: 37.1,
  femalePercentage: 62.9,
  averageAge: 22.7,
  validDobCount: 70,
  missingOrInvalidDobCount: 0,
  referenceDate: '2026-11-29',
  topSalesmen: [
    {
      rank: 1,
      employeeId: 'emp-1',
      employeeCode: 'SHD260002',
      fullName: 'Trần Thị Mai',
      studentCount: 70,
      sharePercentage: 100,
    },
  ],
  dataQuality: {
    completeCount: 70,
    needsAttentionCount: 0,
    incompleteCount: 0,
    missingInfoCount: 0,
    missingContactCount: 0,
    unassignedSalesCount: 0,
    suspectedDuplicateCount: 0,
    confirmedDuplicateCount: 0,
    invalidDataCount: 0,
  },
};

const mockSummary: DossierFunnelSummary = {
  totalStudents: 70,
  overdueCount: 6,
  dueSoonCount: 0,
  expiringSoonCount: 3,
  noChecklistCount: 65,
  noProcessingStaffCount: 0,
  visaGrantedCount: 22,
  departedCount: 13,
  referenceDate: '2026-11-29',
};

const mockMilestones: DossierFunnelBucket[] = [
  { itemId: null, code: 'UNSTARTED', name: 'Chưa bắt đầu', displayOrder: 0, studentCount: 59 },
  { itemId: 'm1', code: 'M1', name: 'Thu hồ sơ', displayOrder: 1, studentCount: 0 },
  { itemId: 'm12', code: 'M12', name: 'Đào tạo trước bay', displayOrder: 12, studentCount: 5 },
];

describe('StudentKpiOverview Rules of Hooks regression', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('transitions cleanly from loading and error states into loaded KPI and 13-stage funnel views', () => {
    const { rerender } = render(
      <StudentKpiOverview isLoading={true} stats={null} milestones={[]} />
    );

    expect(screen.getByLabelText('Đang tải chỉ số tổng quan')).toBeTruthy();

    rerender(
      <StudentKpiOverview
        isLoading={false}
        isError={true}
        stats={null}
        milestones={[]}
      />
    );

    expect(screen.getByText(/Không thể tải chỉ số tổng quan/)).toBeTruthy();

    rerender(
      <StudentKpiOverview
        isLoading={false}
        isError={false}
        stats={mockStats}
        dossierSummary={mockSummary}
        milestones={mockMilestones}
      />
    );

    expect(screen.getAllByText('70').length).toBeGreaterThanOrEqual(1);

    const funnelTab = screen.getByRole('tab', { name: /13 mốc/i });
    fireEvent.click(funnelTab);

    expect(screen.getByText(/Đào tạo trước bay/)).toBeTruthy();
    expect(screen.getByText(/Thu hồ sơ/)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /KPI/i }));
    expect(screen.getByText('Tổng HV')).toBeTruthy();
  });

  it('exposes KPI filter tiles as toggle buttons (aria-pressed) and keeps filter callbacks identical', () => {
    const onSelectVisa = vi.fn();
    const onSelectGender = vi.fn();
    const onClose = vi.fn();
    render(
      <StudentKpiOverview
        stats={mockStats}
        dossierSummary={mockSummary}
        milestones={mockMilestones}
        activeVisaFilter="Granted"
        onSelectVisa={onSelectVisa}
        onSelectGender={onSelectGender}
        onClose={onClose}
      />
    );

    const visaTile = screen.getByRole('button', { name: /Đã có visa/i });
    expect(visaTile.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(visaTile);
    expect(onSelectVisa).toHaveBeenCalledWith(undefined);

    const male = screen.getByRole('button', { name: /Lọc học viên Nam/ });
    expect(male.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(male);
    expect(onSelectGender).toHaveBeenCalledWith('Male');

    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn dải Tổng quan' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports arrow-key navigation between overview mode tabs', () => {
    render(<StudentKpiOverview stats={mockStats} dossierSummary={mockSummary} milestones={mockMilestones} />);
    const kpiTab = screen.getByRole('tab', { name: /KPI/i });
    fireEvent.keyDown(kpiTab, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: /13 mốc/i }).getAttribute('aria-selected')).toBe('true');
  });

  it('renders an empty KPI state with reset CTA when scope has no students', () => {
    const onReset = vi.fn();
    render(
      <StudentKpiOverview
        stats={{ ...mockStats, totalStudents: 0 }}
        milestones={[]}
        onResetKpiFilters={onReset}
      />
    );
    expect(screen.getByText(/Chưa có học viên nào/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại bộ lọc KPI' }));
    expect(onReset).toHaveBeenCalled();
  });
});
