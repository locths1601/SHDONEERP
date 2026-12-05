import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { StudentCardProfileGrid } from '../components/StudentCardProfileGrid';
import type { StudentDirectoryListItem } from '../types/studentDirectory';

const sampleStudents: StudentDirectoryListItem[] = [
  {
    partyId: 'p-1',
    code: 'STU-20261122-0041',
    fullName: 'Dương Hữu Đạt',
    gender: 'MALE',
    age: 21,
    primaryPhone: '0378863641',
    primaryEmail: 'dat.duong@gmail.com',
    educationLevelName: 'THPT',
    permanentProvinceName: 'Hà Nội',
    status: 'Active',
    legalEntityId: 'le-1',
    legalEntityName: 'Công ty Cổ phần Giáo dục SHD',
    branchName: 'Cơ sở Hà Nội',
    salesOwnerFullName: 'Trần Thị Mai',
    processingStaffFullName: 'Nguyễn Văn Tuấn',
    dossierProgressLevel: 'OnTrack',
    dossierProgressPercent: 81,
    dossierPassedItems: 21,
    dossierTotalItems: 26,
    dossierCurrentStage: 'GĐ5 - Hồ sơ lãnh sự',
    dossierMilestoneOrder: 12,
    dossierMilestoneName: 'Đào tạo trước bay',
    targetSchoolName: 'Dong-A University',
    intakeTermName: '12/2026',
    visaResult: 'Granted',
  },
  {
    partyId: 'p-2',
    code: 'STU-20261121-0004',
    fullName: 'Dương Thành Mạnh',
    gender: 'MALE',
    age: 25,
    primaryPhone: '0830378707',
    status: 'Active',
    legalEntityId: 'le-1',
    legalEntityName: 'Công ty Cổ phần Giáo dục SHD',
    dossierProgressLevel: 'Overdue',
    dossierProgressPercent: 0,
    dossierPassedItems: 0,
    dossierTotalItems: 23,
    dossierOverdueItems: 23,
    dossierMilestoneOrder: 8,
    dossierMilestoneName: 'Nhận COA',
  },
];

describe('StudentCardProfileGrid', () => {
  it('renders student profile cards with milestone progress, contact info, and interactions', () => {
    const onOpenQuickView = vi.fn();
    const onEdit = vi.fn();
    const onToggleSelect = vi.fn();
    const onToggleSelectAllPage = vi.fn();
    const onSortChange = vi.fn();

    render(
      <TooltipProvider>
        <StudentCardProfileGrid
          data={sampleStudents}
          totalItems={2}
          currentPage={1}
          pageSize={20}
          isLoading={false}
          isError={false}
          selectedKeys={new Set(['p-1'])}
          sortBy="FullName"
          sortOrder="ASC"
          canManage={true}
          onPageChange={vi.fn()}
          onPageSizeChange={vi.fn()}
          onSortChange={onSortChange}
          onToggleSelect={onToggleSelect}
          onToggleSelectAllPage={onToggleSelectAllPage}
          onOpenQuickView={onOpenQuickView}
          onEdit={onEdit}
          onClearFilters={vi.fn()}
        />
      </TooltipProvider>
    );

    expect(screen.getByText('Dương Hữu Đạt')).toBeTruthy();
    expect(screen.getByText('STU-20261122-0041')).toBeTruthy();
    expect(screen.getByText('Mốc 12 · Đào tạo trước bay')).toBeTruthy();
    expect(screen.getByText('Dong-A University')).toBeTruthy();
    expect(screen.getByText('Có visa')).toBeTruthy();
    expect(screen.getByText('23 mục quá hạn')).toBeTruthy();

    fireEvent.click(screen.getByText('Dương Hữu Đạt'));
    expect(onOpenQuickView).toHaveBeenCalledWith('p-1');

    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa Dương Hữu Đạt' }));
    expect(onEdit).toHaveBeenCalledWith(sampleStudents[0]);

    fireEvent.change(screen.getByRole('combobox', { name: 'Sắp xếp thẻ học viên theo' }), {
      target: { value: 'DossierProgress' },
    });
    expect(onSortChange).toHaveBeenCalledWith('DossierProgress', 'ASC');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn tất cả học viên trên trang này' }));
    expect(onToggleSelectAllPage).toHaveBeenCalledTimes(1);
  });
});
