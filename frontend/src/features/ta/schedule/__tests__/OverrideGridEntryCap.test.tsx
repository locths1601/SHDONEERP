import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { orgUnitService } from '@/services/orgUnitService';
import { useAuthStore } from '@/stores/authStore';
import { taScheduleService } from '../services/taScheduleService';
import type { TaRosterQuery, TaRosterRow } from '../types';
import { OverrideImportDrawer } from '../components/OverrideImportDrawer';
import { cellKey, type GridEntryScope } from '../utils/gridEntry';

/** T40 — trần nhân viên của lưới (thật là 200 = trần một lần nhập; ở đây hạ xuống 3 để thử). */
vi.mock('../constants', async (importOriginal) => ({ ...(await importOriginal<typeof import('../constants')>()), MAX_BULK_EMPLOYEES: 3 }));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const D1 = '2026-12-07';
const SCOPE: GridEntryScope = { view: 'week', periodLabel: '07/12/2026', filter: { legalEntityId: 'le1', from: D1, to: D1 } };

const row = (employeeId: string): TaRosterRow => ({
  employeeId,
  employeeCode: employeeId.toUpperCase(),
  employeeName: `Nhân viên ${employeeId}`,
  legalEntityId: 'le1',
  days: [{ workDate: `${D1}T00:00:00`, isoDayOfWeek: 1, hasEmployment: true, source: 'OrgUnit', requiredOneShift: true, requiredMinutes: 0, dailyPatternCode: 'D_HC', isCompensatoryWorkingDay: false }],
});

describe('OverrideGridEntry — trần nhân viên trên lưới (T40)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
  });

  it('thêm cả đơn vị dừng ở trần, báo số không thêm được; đủ trần thì nút thêm bị khoá và nói rõ vì sao', async () => {
    vi.spyOn(taScheduleService, 'getRoster').mockImplementation(async (q: TaRosterQuery) => {
      const items = (q.orgUnitId ? ['e3', 'e4'] : ['e1', 'e2']).map(row);
      return { items, page: 1, pageSize: 100, totalItems: items.length, totalPages: 1 };
    });
    vi.spyOn(taScheduleService, 'listOverrideImportPatterns').mockResolvedValue([{ id: 'p1', code: 'D_HC', name: 'Hành chính', shiftCode: 'HC' }]);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([
      { id: 'ou1', legalEntityId: 'le1', legalEntityName: 'SHD', parentOrgUnitId: null, code: 'KHO', name: 'Phòng Kho', orgUnitType: 'Department', status: 'Active', children: [] },
    ] as any);
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([] as any);
    const warning = vi.spyOn(toast, 'warning');
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
        <MemoryRouter>
          <TooltipProvider>
            <OverrideImportDrawer isOpen onClose={vi.fn()} scope={SCOPE} />
          </TooltipProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
    await waitFor(() => expect(document.querySelector(`[data-grid-entry-cell="${cellKey('e2', D1)}"]`)).not.toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Thêm nhân viên' }));
    const popover = await screen.findByRole('dialog', { name: 'Thêm nhân viên vào lưới' });
    fireEvent.click(within(popover).getByRole('radio', { name: 'Cả đơn vị' }));
    expect(within(popover).getByText(/còn thêm được 1\/3/)).toBeInTheDocument();
    fireEvent.click(within(popover).getByLabelText('Đơn vị'));
    fireEvent.click(await screen.findByText('Phòng Kho'));
    fireEvent.click(within(popover).getByRole('button', { name: 'Thêm vào lưới' }));

    await waitFor(() => expect(screen.getByTestId('ta-override-grid-members')).toHaveTextContent('3/3'));
    expect(document.querySelector(`[data-grid-entry-cell="${cellKey('e4', D1)}"]`)).toBeNull();
    expect(warning).toHaveBeenCalledWith('Đã thêm 1 nhân viên vào lưới. 1 nhân viên không thêm được vì lưới tối đa 3 nhân viên.');
    const add = screen.getByRole('button', { name: 'Thêm nhân viên' });
    expect(add).toBeDisabled();
    expect(add).toHaveAttribute('title', expect.stringContaining('Lưới đã đủ 3 nhân viên'));
  });
});
