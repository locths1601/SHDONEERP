import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { taSetupService } from '../services/taSetupService';
import type { TaCatalogKey, TaShift, TaShiftSimulationResult, TaSimDay } from '../types';
import { TaSetupPage } from '../pages/TaSetupPage';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const nightShift = (over: Partial<TaShift> = {}): TaShift => ({
  id: 's1',
  legalEntityId: null,
  legalEntityName: null,
  code: 'CA_DEM',
  name: 'Ca đêm',
  isActive: true,
  createdAtUtc: '2026-12-01T00:00:00Z',
  rowVersionBase64: 'rv-1',
  description: null,
  shiftCardCount: 1,
  theoryNonOtMinutes: 480,
  isAttendanceExempt: false,
  startOffsetMinutes: 1320,
  endOffsetMinutes: 1800,
  periods: [
    { seq: 1, startOffsetMinutes: 1320, endOffsetMinutes: 1800, isWorking: true, useForCardCount: true, isRequired: true, otIndex: 0, autoApproveOt: false },
  ],
  ...over,
});

const zeroDay: TaSimDay = {
  workDate: '2026-01-05T00:00:00',
  shiftId: 's1',
  shiftName: 'Ca đêm',
  dayType: 'Workday',
  firstIn: null,
  lastOut: null,
  requiredMinutes: 480,
  rawLogMinutes: 0,
  workingMinutes: 0,
  nonOtMinutes: 0,
  leaveMinutes: 0,
  paidLeaveMinutes: 0,
  unpaidLeaveMinutes: 0,
  socialInsuranceLeaveMinutes: 0,
  missionMinutes: 0,
  absentMinutes: 0,
  nightMinutes: 0,
  realLateMinutes: 0,
  calculatedLateMinutes: 0,
  realEarlyMinutes: 0,
  calculatedEarlyMinutes: 0,
  otRealMinutes: 0,
  otApprovedMinutes: 0,
  otCompOffMinutes: 0,
  shiftCardCount: 1,
  workingCardCount: 0,
  leavePaidCardCount: 0,
  leaveUnpaidCardCount: 0,
  leaveSocialInsuranceCardCount: 0,
  missionCardCount: 0,
  absentCardCount: 0,
  holidayCardCount: 0,
  recognizedCardCount: 0,
  calculationStatus: null,
  debugNote: null,
  hasOverlapConflict: false,
  hasOutOfZoneLog: false,
};

const result = (day: Partial<TaSimDay> = {}, over: Partial<TaShiftSimulationResult> = {}): TaShiftSimulationResult => ({
  day: { ...zeroDay, ...day },
  otRows: [],
  compOffCreditMinutes: 0,
  periods: [],
  segments: [],
  ...over,
});

/** Nửa ngày làm + nửa ngày phép có lương, trễ 12', OT 150% 2h trả tiền + 90' nghỉ bù (ghi sổ +135'). */
const busyDay = () =>
  result(
    {
      firstIn: '2026-01-05T22:12:00',
      lastOut: '2026-01-06T02:00:00',
      workingMinutes: 228,
      paidLeaveMinutes: 240,
      leaveMinutes: 240,
      calculatedLateMinutes: 12,
      realLateMinutes: 12,
      nightMinutes: 228,
      workingCardCount: 0.5,
      leavePaidCardCount: 0.5,
      recognizedCardCount: 1,
      debugNote: 'LeaveHalfDay',
    },
    {
      otRows: [
        { otRequestId: 'x1', compensation: 'Pay', periodSeq: 2, otIndex: 1, ratePercent: 150, rawMinutes: 120, realMinutes: 120, approvedMinutes: 120 },
        { otRequestId: 'x2', compensation: 'CompOff', periodSeq: 2, otIndex: 2, ratePercent: 200, rawMinutes: 90, realMinutes: 90, approvedMinutes: 90 },
      ],
      compOffCreditMinutes: 135,
      periods: [
        {
          periodSeq: 1,
          pStart: '2026-01-05T22:00:00',
          pEnd: '2026-01-06T06:00:00',
          isWorking: true,
          isRequired: true,
          useForCardCount: true,
          otIndex: 0,
          periodMinutes: 480,
          workMinutes: 228,
          paidMinutes: 240,
          siMinutes: 0,
          unpaidMinutes: 0,
          missionMinutes: 0,
          absentMinutes: 0,
          nightMinutes: 228,
          lateMinutes: 12,
          earlyMinutes: 0,
        },
      ],
      segments: [
        { periodSeq: 1, segStart: '2026-01-05T22:12:00', segEnd: '2026-01-06T02:00:00', segMinutes: 228, segType: 'Working', leavePay: null, hasOt: false, nightMinutes: 228 },
      ],
    }
  );

const wrap = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={['/ta/setup?tab=shifts']}>
        <TaSetupPage />
      </MemoryRouter>
    </QueryClientProvider>
  );

const setUser = (permissions: string[], isAdmin = false) =>
  useAuthStore.setState({ isAuthenticated: true, user: { isAdmin, permissions, roles: [] } as any });

const openSimulation = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Giả lập Ca đêm' }));
};

const apiError = (status: number, extra: Record<string, unknown> = {}) =>
  Object.assign(new Error(String(extra.message ?? 'Lỗi')), { status, ...extra });

describe('Giả lập ca', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setUser([], true);
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(taSetupService, 'list').mockImplementation(async (catalog: TaCatalogKey) => (catalog === 'shifts' ? [nightShift()] : []) as any);
  });

  it('opens_from_row_and_auto_calculates_once', async () => {
    const simulate = vi.spyOn(taSetupService, 'simulateShift').mockResolvedValue(busyDay());
    wrap();
    await openSimulation();

    expect(await screen.findByText('Giả lập ca CA_DEM — Ca đêm')).toBeInTheDocument();
    await waitFor(() => expect(simulate).toHaveBeenCalledTimes(1));
    expect(simulate).toHaveBeenCalledWith('s1', {
      legalEntityId: 'le1',
      dayKind: 'Required',
      punches: [
        { minute: 1320, outOfZone: false },
        { minute: 1800, outOfZone: false },
      ],
      leaves: [],
      missions: [],
      ots: [],
      lateEarly: null,
    });
    expect(await screen.findByTestId('sim-result')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(simulate).toHaveBeenCalledTimes(1);
  });

  it('shows_card_breakdown_hours_late_early_ot_by_rate_compoff_credit', async () => {
    vi.spyOn(taSetupService, 'simulateShift').mockResolvedValue(busyDay());
    wrap();
    await openSimulation();

    const card = await screen.findByTestId('sim-metric-card');
    expect(card).toHaveTextContent('1,0');
    expect(within(card).getByTestId('sim-metric-sub')).toHaveTextContent('làm việc 0,5 · phép có lương 0,5');
    expect(screen.getByTestId('sim-metric-working')).toHaveTextContent('3h48');
    expect(screen.getByTestId('sim-metric-late')).toHaveTextContent("12'");
    expect(screen.getByTestId('sim-metric-paid-leave')).toHaveTextContent('4h');
    expect(screen.getByText('OT 150 %: 2h')).toBeInTheDocument();
    expect(screen.getByText("OT 200 %: 1h30")).toBeInTheDocument();
    expect(screen.getByTestId('sim-metric-compoff')).toHaveTextContent(/Nghỉ bù\s*\+2h15/);
    // Giờ vào / ra trên ngày công danh nghĩa, giờ qua đêm có "(+1)".
    expect(screen.getByTestId('sim-in-out')).toHaveTextContent('22:12 → 02:00 (+1)');
    // Diễn giải thu gọn mặc định; mở ra thấy khung giờ, đoạn thời gian và ghi chú tính.
    expect(screen.queryByTestId('sim-periods')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Diễn giải/ }));
    expect(await screen.findByTestId('sim-periods')).toHaveTextContent('22:00 – 06:00 (+1)');
    expect(screen.getByTestId('sim-segments')).toHaveTextContent('Làm việc');
    expect(screen.getByText('LeaveHalfDay')).toBeInTheDocument();
  });

  it('zero_values_are_muted_not_explained', async () => {
    vi.spyOn(taSetupService, 'simulateShift').mockResolvedValue(result());
    wrap();
    await openSimulation();

    const early = await screen.findByTestId('sim-metric-early');
    expect(early).toHaveAttribute('data-zero', 'true');
    expect(within(early).queryByTestId('sim-metric-sub')).toBeNull();
    expect(early.textContent).toBe('Về sớm0');
    const card = screen.getByTestId('sim-metric-card');
    expect(card).toHaveAttribute('data-zero', 'true');
    expect(within(card).queryByTestId('sim-metric-sub')).toBeNull();
    // Không có OT / nghỉ bù: số 0 làm mờ, không có câu "không có OT".
    expect(screen.getByTestId('sim-metric-ot')).toHaveAttribute('data-zero', 'true');
    expect(screen.getByTestId('sim-metric-ot').textContent).toBe('OT0');
    expect(screen.getByTestId('sim-metric-compoff').textContent).toBe('Nghỉ bù0');
    // Giải thích nằm ở tooltip của nhãn.
    expect(within(early).getByText('Về sớm')).toHaveAttribute('title');
  });

  it('recalculate_sends_minutes_body', async () => {
    const simulate = vi.spyOn(taSetupService, 'simulateShift').mockResolvedValue(busyDay());
    wrap();
    await openSimulation();
    await waitFor(() => expect(simulate).toHaveBeenCalledTimes(1));

    const firstIn = document.getElementById('ta-sim-punches-0-time') as HTMLInputElement;
    fireEvent.change(firstIn, { target: { value: '22:12' } });
    fireEvent.blur(firstIn);
    fireEvent.click(screen.getByRole('button', { name: 'Lần chấm 2 thuộc ngày hôm sau' }));
    fireEvent.change(document.getElementById('ta-sim-late') as HTMLInputElement, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tính lại' }));

    await waitFor(() => expect(simulate).toHaveBeenCalledTimes(2));
    const [shiftId, body] = simulate.mock.calls[1];
    expect(shiftId).toBe('s1');
    // 22:12 = 1332; lần chấm 2 bỏ "hôm sau" → 06:00 = 360.
    expect(body.punches).toEqual([
      { minute: 1332, outOfZone: false },
      { minute: 360, outOfZone: false },
    ]);
    expect(body.lateEarly).toEqual({ lateInMinutes: 12, earlyOutMinutes: 0 });
  });

  it('error_shows_traceId_and_retry', async () => {
    const simulate = vi
      .spyOn(taSetupService, 'simulateShift')
      .mockRejectedValueOnce(apiError(500, { message: 'Lỗi máy chủ', traceId: 'trace-500' }))
      .mockResolvedValueOnce(busyDay());
    wrap();
    await openSimulation();

    expect(await screen.findByText('trace-500')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    await waitFor(() => expect(simulate).toHaveBeenCalledTimes(2));
    expect(simulate.mock.calls[1]).toEqual(simulate.mock.calls[0]);
    expect(await screen.findByTestId('sim-result')).toBeInTheDocument();
    expect(screen.queryByText('trace-500')).toBeNull();
  });

  it('403_shows_forbidden_state', async () => {
    vi.spyOn(taSetupService, 'simulateShift').mockRejectedValue(apiError(403, { message: 'Forbidden', traceId: 't-403' }));
    wrap();
    await openSimulation();

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thử lại/ })).toBeNull();
    expect(screen.queryByTestId('sim-result')).toBeNull();
  });

  it('404_shows_friendly_message', async () => {
    vi.spyOn(taSetupService, 'simulateShift').mockRejectedValue(
      apiError(404, { code: 'TA_SIMULATION_NOT_FOUND', message: 'Not found', traceId: 't-404' })
    );
    wrap();
    await openSimulation();

    expect(await screen.findByText(/Không giả lập được với pháp nhân này/)).toBeInTheDocument();
    expect(screen.queryByText('Not found')).toBeNull();
  });

  it('400_maps_field_errors_under_inputs', async () => {
    const simulate = vi.spyOn(taSetupService, 'simulateShift').mockRejectedValue(
      apiError(400, {
        code: 'TA_SIMULATION_INVALID_INPUT',
        message: 'Dữ liệu giả lập không hợp lệ.',
        details: [{ field: 'punches[1].minute', message: 'Giờ chấm phải trong 0–2880.' }],
      })
    );
    wrap();
    await openSimulation();
    await waitFor(() => expect(simulate).toHaveBeenCalledTimes(1));

    const row = await screen.findByTestId('sim-punch-row-1');
    expect(await within(row).findByText('Giờ chấm phải trong 0–2880.')).toBeInTheDocument();
    expect(within(screen.getByTestId('sim-punch-row-0')).queryByText('Giờ chấm phải trong 0–2880.')).toBeNull();
  });

  it('client_validation_blocks_request', async () => {
    const simulate = vi.spyOn(taSetupService, 'simulateShift').mockResolvedValue(busyDay());
    wrap();
    await openSimulation();
    await waitFor(() => expect(simulate).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Thêm OT' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tính lại' }));
    expect(await screen.findByText('Nhập giờ bắt đầu.')).toBeInTheDocument();
    expect(simulate).toHaveBeenCalledTimes(1);
  });

  it('button_hidden_without_setup_view', async () => {
    setUser([]);
    const view = wrap();
    expect(await screen.findByText('CA_DEM')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Giả lập / })).toBeNull();
    view.unmount();

    setUser(['ta.setup.view']);
    wrap();
    expect(await screen.findByRole('button', { name: 'Giả lập Ca đêm' })).toBeInTheDocument();
    // Chỉ có quyền xem: không có Sao chép / Sửa.
    expect(screen.queryByRole('button', { name: /^Sao chép / })).toBeNull();
  });
});
