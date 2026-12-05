import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { orgUnitService } from '@/services/orgUnitService';
import { orgStructureService, type OrgUnitPosition } from '../orgStructure';
import { OrgUnitPositionsPage } from '../pages/OrgUnitPositionsPage';

const position: OrgUnitPosition = {
  id: 'p1', legalEntityId: 'le1', orgUnitId: 'u1', orgUnitCode: 'TS', orgUnitName: 'Phòng Tuyển sinh',
  positionTypeId: 't1', positionTypeCode: 'STAFF', positionTypeName: 'Nhân viên', authorityLevel: 1, isManagerial: false,
  code: 'TS_STAFF', name: 'Chuyên viên tuyển sinh', sortOrder: 1, isActive: true, isHead: false, reportsToIsDefault: true,
  allowConcurrent: true, occupiedCount: 0, concurrentCount: 0, isOverQuota: false, isFull: false, rowVersionBase64: 'rv-p1',
};

const wrap = (url = '/hrm/setup/positions') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <OrgUnitPositionsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('OrgUnitPositionsPage — FE-6', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', name: 'SHD EDU' }] as any);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([
      { id: 'u1', name: 'Phòng Tuyển sinh', code: 'TS', status: 'Active', sortOrder: 1, orgUnitType: 'Department', legalEntityId: 'le1', children: [] },
    ] as any);
  });

  it('ngừng chức vụ phải qua ConfirmDialog', async () => {
    vi.spyOn(orgStructureService, 'positions').mockResolvedValue([position]);
    const setActive = vi.spyOn(orgStructureService, 'setPositionActive').mockResolvedValue(undefined);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Ngừng Chuyên viên tuyển sinh' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Ngừng sử dụng chức vụ?')).toBeTruthy();
    expect(setActive).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ngừng sử dụng' }));
    await waitFor(() => expect(setActive).toHaveBeenCalledWith('p1', false, 'rv-p1'));
  });

  it('chế độ xem dùng Tabs chung; lỗi tải cây đơn vị có nút Thử lại', async () => {
    vi.spyOn(orgStructureService, 'positions').mockResolvedValue([]);
    const getTree = vi.spyOn(orgUnitService, 'getTree').mockRejectedValue({ status: 500, message: 'Lỗi máy chủ' });
    wrap();
    expect(screen.getByRole('tab', { name: /Bộ chức vụ mẫu/ })).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: /Thử lại/ }));
    await waitFor(() => expect(getTree).toHaveBeenCalledTimes(2));
  });
});
