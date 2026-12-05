import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { orgUnitService } from '@/services/orgUnitService';
import { taTimecardService } from '../services/taTimecardService';
import type { TaCalcRun, TaCalcRunListItem } from '../types';
import { TaCalcRunsPage } from '../pages/TaCalcRunsPage';
import { TaTimecardPage } from '../pages/TaTimecardPage';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** "Hôm nay" cố định: 05/12/2026 → khoảng mặc định của form là tháng 12/2026. */
const TODAY = new Date(2026, 11, 5, 10, 0, 0);

const runRow = (over: Partial<TaCalcRunListItem> = {}): TaCalcRunListItem => ({
  id: 'r1',
  trigger: 'Manual',
  status: 'Succeeded',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  fromDate: '2026-12-01T00:00:00',
  toDate: '2026-12-31T00:00:00',
  scopeKind: 'LegalEntity',
  scopeEmployeeCount: null,
  scopeOrgUnitId: null,
  scopeOrgUnitName: null,
  employeeCount: 500,
  dayRowCount: 15500,
  createdAtUtc: '2026-12-05T01:00:00Z',
  startedAtUtc: '2026-12-05T01:00:05Z',
  finishedAtUtc: '2026-12-05T01:00:27Z',
  durationMs: 22029,
  requestedByUserId: 'u1',
  requestedByName: 'Trần HR',
  errorCode: null,
  errorMessage: null,
  failedBatch: null,
  batchCount: null,
  ...over,
});

const RUNS: TaCalcRunListItem[] = [
  runRow({ id: 'r3', status: 'Queued', trigger: 'Nightly', requestedByUserId: null, requestedByName: null, employeeCount: 0, dayRowCount: 0, startedAtUtc: null, finishedAtUtc: null, durationMs: null }),
  runRow({
    id: 'r2',
    status: 'Failed',
    scopeKind: 'OrgUnit',
    scopeOrgUnitId: 'ou1',
    scopeOrgUnitName: 'Phòng Kế toán',
    employeeCount: 200,
    dayRowCount: 6200,
    errorCode: 'TA_CALC_BATCH_FAILED',
    errorMessage: 'Tính công lỗi ở lô 2/3.',
    failedBatch: 2,
    batchCount: 3,
  }),
  runRow(),
];

const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 25, totalItems: items.length, totalPages: 1 });

const queued = (over: Partial<TaCalcRun> = {}): TaCalcRun => ({
  id: 'new',
  trigger: 'Manual',
  legalEntityId: 'le1',
  fromDate: '2026-12-01T00:00:00',
  toDate: '2026-12-31T00:00:00',
  employeeCount: 0,
  dayRowCount: 0,
  status: 'Queued',
  startedAtUtc: null,
  finishedAtUtc: null,
  durationMs: null,
  ...over,
});

const signIn = (permissions: string[]) =>
  useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions, roles: [] } as never });

const wrap = (ui: React.ReactElement, url = '/ta/timecards/runs') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );

describe('TaCalcRunsPage — danh sách lần tính công', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    signIn(['ta.timecard.view', 'ta.timecard.manage']);
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as never);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as never);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('tải trang 1, 25 dòng, không lọc; hiện trạng thái, phạm vi, tiến độ và lỗi kèm lô lỗi', async () => {
    const getRuns = vi.spyOn(taTimecardService, 'getRuns').mockResolvedValue(paged(RUNS));
    wrap(<TaCalcRunsPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Lần tính công' })).toBeInTheDocument();
    await waitFor(() =>
      expect(getRuns).toHaveBeenCalledWith({ legalEntityId: undefined, status: undefined, trigger: undefined, pageNumber: 1, pageSize: 25 })
    );
    expect(await screen.findByTestId('ta-calc-run-status-r3')).toHaveTextContent('Đang chờ');
    expect(screen.getByTestId('ta-calc-run-status-r2')).toHaveTextContent('Thất bại');
    expect(screen.getByTestId('ta-calc-run-status-r1')).toHaveTextContent('Thành công');
    expect(screen.getByTestId('ta-calc-run-progress-r1')).toHaveTextContent('500 NV · 15.500 ngày');
    expect(screen.queryByTestId('ta-calc-run-progress-r3')).toBeNull();
    expect(screen.getByText('Phòng Kế toán (kèm đơn vị con)')).toBeInTheDocument();
    const error = screen.getByTestId('ta-calc-run-error-r2');
    expect(error).toHaveTextContent('Tính công lỗi ở lô 2/3.');
    expect(error).toHaveTextContent('Lô lỗi 2/3 — các lô trước đã được lưu');
    expect(screen.getByText('Hệ thống')).toBeInTheDocument();   // lần chạy đêm không có người yêu cầu
  });

  it('lọc theo trạng thái nằm trên URL và gửi lên máy chủ', async () => {
    const getRuns = vi.spyOn(taTimecardService, 'getRuns').mockResolvedValue(paged([RUNS[1]]));
    wrap(<TaCalcRunsPage />, '/ta/timecards/runs?st=Failed&le=le1');

    await waitFor(() => expect(getRuns).toHaveBeenCalledWith({ legalEntityId: 'le1', status: 'Failed', trigger: undefined, pageNumber: 1, pageSize: 25 }));
    expect(await screen.findByTestId('ta-calc-run-status-r2')).toHaveTextContent('Thất bại');
  });

  it('trống: thông điệp rõ và nút tính lại', async () => {
    vi.spyOn(taTimecardService, 'getRuns').mockResolvedValue(paged([]));
    wrap(<TaCalcRunsPage />);

    expect(await screen.findByText('Chưa có lần tính công nào')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tính lại bảng công/ })).toBeInTheDocument();
  });

  it('403 khi tải: báo rõ không có quyền', async () => {
    vi.spyOn(taTimecardService, 'getRuns').mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    wrap(<TaCalcRunsPage />);

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
  });

  it('lỗi khác khi tải: có nút thử lại', async () => {
    const getRuns = vi.spyOn(taTimecardService, 'getRuns').mockRejectedValue(Object.assign(new Error('Boom'), { status: 500 }));
    wrap(<TaCalcRunsPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Thử lại/ }));
    await waitFor(() => expect(getRuns).toHaveBeenCalledTimes(2));
  });
});

describe('TaCalcRunsPage — tính lại nền', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    signIn(['ta.timecard.view', 'ta.timecard.manage']);
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as never);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as never);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const openForm = async () => {
    await screen.findByTestId('ta-calc-run-status-r1');
    fireEvent.click(screen.getByRole('button', { name: 'Tính lại' }));
    return screen.findByTestId('ta-calc-run-submit');
  };

  it('mặc định cả pháp nhân duy nhất, tháng này; bấm "Tính lại" xếp hàng rồi đóng form và làm mới danh sách', async () => {
    const getRuns = vi.spyOn(taTimecardService, 'getRuns').mockResolvedValue(paged([RUNS[2]]));
    const startRun = vi.spyOn(taTimecardService, 'startRun').mockResolvedValue(queued());
    wrap(<TaCalcRunsPage />);

    const submit = await openForm();
    await waitFor(() => expect(screen.getByLabelText(/Pháp nhân/, { selector: 'input,button,[role=combobox]' })).toBeInTheDocument());
    const calls = getRuns.mock.calls.length;
    fireEvent.click(submit);

    await waitFor(() =>
      expect(startRun).toHaveBeenCalledWith({ legalEntityId: 'le1', employeeIds: null, orgUnitId: null, fromDate: '2026-12-01', toDate: '2026-12-31' })
    );
    await waitFor(() => expect(screen.queryByTestId('ta-calc-run-submit')).toBeNull());
    await waitFor(() => expect(getRuns.mock.calls.length).toBeGreaterThan(calls));
  });

  it('chọn "Một đơn vị" mà chưa chọn đơn vị: báo lỗi tại ô, không gửi', async () => {
    vi.spyOn(taTimecardService, 'getRuns').mockResolvedValue(paged([RUNS[2]]));
    const startRun = vi.spyOn(taTimecardService, 'startRun').mockResolvedValue(queued());
    wrap(<TaCalcRunsPage />);

    const submit = await openForm();
    fireEvent.click(screen.getByRole('radio', { name: 'Một đơn vị' }));
    fireEvent.click(submit);

    expect(await screen.findByText('Phải chọn đơn vị.')).toBeInTheDocument();
    expect(startRun).not.toHaveBeenCalled();
  });

  it('máy chủ từ chối (403): form giữ nguyên và báo không có quyền', async () => {
    vi.spyOn(taTimecardService, 'getRuns').mockResolvedValue(paged([RUNS[2]]));
    vi.spyOn(taTimecardService, 'startRun').mockRejectedValue(
      Object.assign(new Error('Forbidden'), { status: 403, code: 'FORBIDDEN', message: 'Bạn không có quyền ta.timecard.manage tại pháp nhân này.' })
    );
    wrap(<TaCalcRunsPage />);

    const submit = await openForm();
    fireEvent.click(submit);

    const drawer = submit.closest('[role="dialog"]') as HTMLElement;
    expect((await within(drawer).findAllByText(/không có quyền/i)).length).toBeGreaterThan(0);
    expect(screen.getByTestId('ta-calc-run-submit')).toBeInTheDocument();
  });

  it('không có quyền tính lại: không có nút "Tính lại"', async () => {
    signIn(['ta.timecard.view']);
    vi.spyOn(taTimecardService, 'getRuns').mockResolvedValue(paged([RUNS[2]]));
    wrap(<TaCalcRunsPage />);

    await screen.findByTestId('ta-calc-run-status-r1');
    expect(screen.queryByRole('button', { name: 'Tính lại' })).toBeNull();
  });
});

describe('TaTimecardPage — lối vào "Lần tính công"', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([] as never);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as never);
    vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged([]));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('chỉ người có quyền tính lại thấy liên kết tới danh sách lần tính', async () => {
    signIn(['ta.timecard.view', 'ta.timecard.manage']);
    const { unmount } = wrap(<TaTimecardPage />, '/ta/timecards');
    expect(await screen.findByRole('link', { name: 'Lần tính công' })).toHaveAttribute('href', '/ta/timecards/runs');
    unmount();

    signIn(['ta.timecard.view']);
    wrap(<TaTimecardPage />, '/ta/timecards');
    await screen.findByRole('heading', { level: 1, name: 'Bảng công' });
    expect(screen.queryByRole('link', { name: 'Lần tính công' })).toBeNull();
  });
});
