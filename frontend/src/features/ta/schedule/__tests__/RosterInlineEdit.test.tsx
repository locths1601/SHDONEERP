import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { toast } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { employeeService } from '@/services/employeeService';
import { orgUnitService } from '@/services/orgUnitService';
import { taScheduleService } from '../services/taScheduleService';
import { taSetupService } from '../../setup';
import type { TaOverrideImportPreview, TaRosterDay, TaRosterRow } from '../types';
import { isoDayOfWeek } from '../../shared';
import { rosterDates } from '../utils/roster';
import { cellKey } from '../utils/gridEntry';
import { TaSchedulePage } from '../pages/TaSchedulePage';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia;

/**
 * Sửa ca trực tiếp trên Bảng phân ca (spec 2026-12-07-ta-roster-inline-edit): nút "Sửa trên lưới" ở chế độ Phân ca với
 * quyền `ta.schedule.edit`; lưới sửa vẽ tại chỗ (không ngăn kéo), đi qua `daily-overrides/grid/*`; còn ô chưa lưu thì
 * Thoát / đổi kỳ / đổi tab phải xác nhận.
 */

/** "Hôm nay" cố định: Thứ 7, 05/12/2026 → tuần hiện tại là 30/11 – 06/12/2026. */
const TODAY = new Date(2026, 11, 5, 10, 0, 0);
const WEEK = rosterDates('2026-11-30', '2026-12-06');
const D = '2026-12-01';

const day = (workDate: string): TaRosterDay => {
  const weekend = isoDayOfWeek(workDate) >= 6;
  return {
    workDate: `${workDate}T00:00:00`,
    isoDayOfWeek: isoDayOfWeek(workDate),
    hasEmployment: true,
    source: 'OrgUnit',
    requiredOneShift: true,
    dailyPatternCode: weekend ? 'OFF' : 'D_HC',
    shiftCode: weekend ? null : 'HC',
    shiftName: weekend ? null : 'Hành chính',
    shiftCardCount: weekend ? null : 1,
    startOffsetMinutes: weekend ? null : 480,
    endOffsetMinutes: weekend ? null : 1050,
    isCompensatoryWorkingDay: false,
    dayType: weekend ? 'Weekend' : 'Workday',
    requiredMinutes: weekend ? 0 : 480,
  };
};

const row = (employeeId: string, code: string, name: string): TaRosterRow => ({
  employeeId,
  employeeCode: code,
  employeeName: name,
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  orgUnitId: 'ou1',
  orgUnitName: 'Phòng Kế toán',
  days: WEEK.map((d) => day(d)),
});

const rows = (): TaRosterRow[] => [row('e1', 'NV001', 'Nguyễn Văn A'), row('e2', 'NV002', 'Trần Thị B')];
const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 25, totalItems: items.length, totalPages: 1 });

const cleanPreview = (): TaOverrideImportPreview => ({
  fileName: '',
  totalRows: 1,
  validRows: 1,
  errorRows: 0,
  toCreate: 1,
  toUpdate: 0,
  employeeCount: 1,
  canCommit: true,
  rows: [{ rowNumber: 0, employeeCode: 'NV001', dateText: D, patternCode: 'D_CD', action: 'Create', errors: [], isValid: true }],
});

const wrap = (url = '/ta/schedule?mode=shifts') => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route
              path="/ta/schedule"
              element={
                <>
                  {/* Một mục menu của ứng dụng (link nội bộ) để thử rời trang khi còn ô chưa lưu. */}
                  <a href="/home">Trang chủ</a>
                  <TaSchedulePage />
                </>
              }
            />
            <Route path="/home" element={<div>Đã tới trang chủ</div>} />
          </Routes>
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

const signIn = (permissions: string[] | 'admin') =>
  useAuthStore.setState({
    isAuthenticated: true,
    user: (permissions === 'admin' ? { isAdmin: true, permissions: [], roles: [] } : { isAdmin: false, permissions, roles: [] }) as never,
  });

const EDIT_BUTTON = 'Sửa ca trực tiếp trên lưới';
const editButton = () => screen.queryByRole('button', { name: EDIT_BUTTON });

const gridCell = (employeeId: string, date: string) => {
  const el = document.querySelector<HTMLElement>(`[data-grid-entry-cell="${cellKey(employeeId, date)}"]`);
  if (!el) throw new Error(`Không thấy ô ${employeeId} ${date}`);
  return el;
};

const pasteInto = (employeeId: string, date: string, text: string) => {
  const target = gridCell(employeeId, date);
  fireEvent.mouseDown(target, { button: 0 });
  fireEvent.mouseUp(window);
  fireEvent.paste(target, { clipboardData: { getData: () => text } });
};

/** Bấm "Sửa trên lưới", đợi lưới sửa nạp xong rồi sửa một ô. */
const enterEditAndChangeOneCell = async () => {
  await screen.findByTestId('ta-roster-table');
  fireEvent.click(editButton()!);
  await waitFor(() => expect(gridCell('e1', D)).toHaveTextContent('D_HC'));
  pasteInto('e1', D, 'D_CD');
  await waitFor(() => expect(screen.getByTestId('ta-override-grid-changed')).toHaveTextContent('1 ô đã sửa'));
};

describe('Bảng phân ca — sửa ca trực tiếp trên lưới', () => {
  let getRoster: MockInstance<typeof taScheduleService.getRoster>;
  let gridPatterns: MockInstance<typeof taScheduleService.listOverrideGridPatterns>;

  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    signIn('admin');
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue([] as any);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as any);
    vi.spyOn(taSetupService, 'list').mockResolvedValue([] as any);
    getRoster = vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged(rows()));
    vi.spyOn(taScheduleService, 'getRosterRequests').mockResolvedValue([]);
    vi.spyOn(taScheduleService, 'getRosterSummary').mockResolvedValue({ employeeCount: 2, tooLarge: false, maxEmployees: 500, days: [], shiftCounts: [] });
    gridPatterns = vi.spyOn(taScheduleService, 'listOverrideGridPatterns').mockResolvedValue([
      { id: 'p1', code: 'D_HC', name: 'Hành chính', shiftCode: 'HC' },
      { id: 'p2', code: 'D_CD', name: 'Ca đêm', shiftCode: 'CD' },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it('edit_button_only_in_shifts_mode_with_edit_permission', async () => {
    signIn(['ta.schedule.view', 'ta.schedule.edit']);
    const first = wrap('/ta/schedule?mode=shifts');
    await screen.findByTestId('ta-roster-table');
    expect(editButton()).toBeInTheDocument();
    expect(editButton()).toHaveTextContent('Sửa trên lưới');
    first.unmount();

    const leave = wrap('/ta/schedule?mode=leave');
    await screen.findByTestId('ta-roster-table');
    expect(editButton()).toBeNull();
    leave.unmount();

    signIn(['ta.schedule.view', 'ta.schedule.import']);
    wrap('/ta/schedule?mode=shifts');
    await screen.findByTestId('ta-roster-table');
    expect(screen.getByRole('button', { name: 'Nhập đổi ca từ Excel' })).toBeInTheDocument();
    expect(editButton()).toBeNull();
  });

  it('clicking_edit_shows_inline_grid_without_drawer', async () => {
    const importPatterns = vi.spyOn(taScheduleService, 'listOverrideImportPatterns');
    wrap();
    await screen.findByTestId('ta-roster-table');
    fireEvent.click(editButton()!);

    expect(await screen.findByTestId('ta-roster-inline-edit')).toBeInTheDocument();
    await waitFor(() => expect(gridCell('e1', D)).toHaveTextContent('D_HC'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByTestId('ta-roster-table')).toBeNull();
    expect(gridPatterns).toHaveBeenCalled();
    expect(importPatterns).not.toHaveBeenCalled();
    // Đang sửa: nút đã ẩn; thanh công cụ của Bảng phân ca nhường chỗ cho thanh công cụ của lưới sửa (quy tắc 2 hàng);
    // "Nhập từ Excel" / "Đổi ca hàng loạt" ẩn (lưu từ đó sẽ nạp lại lịch dưới các ô đang sửa).
    expect(editButton()).toBeNull();
    expect(screen.queryByRole('toolbar', { name: 'Điều khiển bảng phân ca' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nhập đổi ca từ Excel' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Đổi ca hàng loạt' })).toBeNull();
    // Chân một hàng: bộ đếm + Hoàn tác tất cả + Thoát / Kiểm tra / Lưu; không có dòng hướng dẫn tĩnh (ở tooltip).
    const counter = screen.getByTestId('ta-override-grid-changed');
    expect(counter).toHaveTextContent('0 ô đã sửa');
    expect(counter).toHaveAttribute('title', expect.stringContaining('Ctrl+Z'));
    expect(screen.getByRole('button', { name: 'Hoàn tác tất cả' })).toBeDisabled();
    expect(screen.queryByText(/Sửa ô trên lưới \(gõ/)).toBeNull();
  });

  it('exit_with_unsaved_cells_asks_and_keeps_cells_on_cancel', async () => {
    wrap();
    await enterEditAndChangeOneCell();

    fireEvent.click(screen.getByRole('button', { name: 'Thoát' }));
    expect(await screen.findByText('Bỏ các ô đã sửa?')).toBeInTheDocument();
    expect(screen.getByText('Còn 1 ô đã sửa nhưng chưa lưu. Tiếp tục sẽ bỏ các thay đổi này.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục sửa' }));

    await waitFor(() => expect(screen.queryByText('Bỏ các ô đã sửa?')).toBeNull());
    expect(screen.getByTestId('ta-roster-inline-edit')).toBeInTheDocument();
    expect(gridCell('e1', D)).toHaveAttribute('data-changed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Thoát' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Bỏ thay đổi' }));

    expect(await screen.findByTestId('ta-roster-table')).toBeInTheDocument();
    expect(screen.queryByTestId('ta-roster-inline-edit')).toBeNull();
    expect(editButton()).toBeInTheDocument();
  });

  it('exit_without_changes_leaves_at_once', async () => {
    wrap();
    await screen.findByTestId('ta-roster-table');
    fireEvent.click(editButton()!);
    await waitFor(() => expect(gridCell('e1', D)).toHaveTextContent('D_HC'));

    fireEvent.click(screen.getByRole('button', { name: 'Thoát' }));

    expect(await screen.findByTestId('ta-roster-table')).toBeInTheDocument();
    expect(screen.queryByText('Bỏ các ô đã sửa?')).toBeNull();
  });

  it('leaving_via_in_app_link_while_dirty_asks_first', async () => {
    wrap();
    await enterEditAndChangeOneCell();

    fireEvent.click(screen.getByRole('link', { name: 'Trang chủ' }));
    expect(await screen.findByText('Bỏ các ô đã sửa?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục sửa' }));
    await waitFor(() => expect(screen.queryByText('Bỏ các ô đã sửa?')).toBeNull());
    expect(gridCell('e1', D)).toHaveAttribute('data-changed', 'true');

    fireEvent.click(screen.getByRole('link', { name: 'Trang chủ' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Bỏ thay đổi' }));
    expect(await screen.findByText('Đã tới trang chủ')).toBeInTheDocument();
  });

  it('undo_all_in_footer_returns_grid_to_loaded_table', async () => {
    wrap();
    await enterEditAndChangeOneCell();

    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác tất cả' }));

    await waitFor(() => expect(screen.getByTestId('ta-override-grid-changed')).toHaveTextContent('0 ô đã sửa'));
    expect(gridCell('e1', D)).toHaveTextContent('D_HC');
    expect(gridCell('e1', D)).not.toHaveAttribute('data-changed');
    // Không còn ô chưa lưu: Thoát đi ngay.
    fireEvent.click(screen.getByRole('button', { name: 'Thoát' }));
    expect(await screen.findByTestId('ta-roster-table')).toBeInTheDocument();
  });

  it('page_tab_change_waits_while_saving', async () => {
    const info = vi.spyOn(toast, 'info');
    vi.spyOn(taScheduleService, 'previewOverrideGrid').mockResolvedValue(cleanPreview());
    let finish: (v: Awaited<ReturnType<typeof taScheduleService.commitOverrideGrid>>) => void = () => {};
    vi.spyOn(taScheduleService, 'commitOverrideGrid').mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    wrap();
    await enterEditAndChangeOneCell();
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra/ }));
    const save = screen.getByRole('button', { name: /^Lưu/ });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Thoát' })).toBeDisabled());

    // Đang ghi: không hỏi "bỏ" (các ô đang được lưu), không đổi tab — đợi lưu xong.
    fireEvent.click(screen.getByRole('tab', { name: /Gán lịch/ }));
    expect(info).toHaveBeenCalledWith('Đang lưu các ô đã sửa — đợi lưu xong rồi chuyển.');
    expect(screen.queryByText('Bỏ các ô đã sửa?')).toBeNull();
    expect(screen.getByTestId('ta-roster-inline-edit')).toBeInTheDocument();

    finish({ created: 1, updated: 0, failed: 0, chunks: [], employeeCount: 1, fromDate: D, toDate: D });
    expect(await screen.findByTestId('ta-roster-table')).toBeInTheDocument();
  });

  it('changing_page_tab_while_dirty_asks_first', async () => {
    vi.spyOn(taScheduleService, 'listAssignments').mockResolvedValue(paged([]) as any);
    wrap();
    await enterEditAndChangeOneCell();

    fireEvent.click(screen.getByRole('tab', { name: /Gán lịch/ }));
    expect(await screen.findByText('Bỏ các ô đã sửa?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục sửa' }));
    await waitFor(() => expect(screen.queryByText('Bỏ các ô đã sửa?')).toBeNull());
    expect(screen.getByTestId('ta-roster-inline-edit')).toBeInTheDocument();
    expect(gridCell('e1', D)).toHaveAttribute('data-changed', 'true');

    fireEvent.click(screen.getByRole('tab', { name: /Gán lịch/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Bỏ thay đổi' }));
    expect(await screen.findByRole('button', { name: 'Gán lịch' })).toBeInTheDocument();
    expect(screen.queryByTestId('ta-roster-inline-edit')).toBeNull();
  });

  it('save_commits_via_grid_endpoint_then_refreshes_and_exits', async () => {
    const success = vi.spyOn(toast, 'success');
    const preview = vi.spyOn(taScheduleService, 'previewOverrideGrid').mockResolvedValue(cleanPreview());
    const commit = vi
      .spyOn(taScheduleService, 'commitOverrideGrid')
      .mockResolvedValue({ created: 1, updated: 0, failed: 0, chunks: [], employeeCount: 1, fromDate: D, toDate: D });
    const importCommit = vi.spyOn(taScheduleService, 'commitOverrideImportRows');
    wrap();
    await enterEditAndChangeOneCell();

    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra/ }));
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(1));
    const save = screen.getByRole('button', { name: /^Lưu/ });
    await waitFor(() => expect(save).toBeEnabled());
    const rosterCalls = getRoster.mock.calls.length;
    fireEvent.click(save);

    await waitFor(() => expect(commit).toHaveBeenCalledWith({ rows: [{ employeeCode: 'NV001', workDate: D, patternCode: 'D_CD' }] }));
    expect(importCommit).not.toHaveBeenCalled();
    await waitFor(() => expect(success).toHaveBeenCalledWith('Đã lưu 1 ô đổi ca'));
    expect(await screen.findByTestId('ta-roster-table')).toBeInTheDocument();
    expect(screen.queryByTestId('ta-roster-inline-edit')).toBeNull();
    expect(screen.queryByText('Bỏ các ô đã sửa?')).toBeNull();
    await waitFor(() => expect(getRoster.mock.calls.length).toBeGreaterThan(rosterCalls));
  });
});
