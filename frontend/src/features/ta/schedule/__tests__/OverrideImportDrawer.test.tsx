import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { taScheduleService } from '../services/taScheduleService';
import { TA_SCHEDULE_QUERY_KEY } from '../hooks/useTaSchedule';
import type { TaOverrideImportPreview, TaOverrideImportRow } from '../types';
import { OverrideImportDrawer } from '../components/OverrideImportDrawer';
import type { GridEntryScope } from '../utils/gridEntry';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const row = (over: Partial<TaOverrideImportRow> = {}): TaOverrideImportRow => ({
  rowNumber: 2,
  employeeCode: 'NV001',
  employeeId: 'e1',
  employeeName: 'Nguyễn Văn A',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  dateText: '07/12/2026',
  workDate: '2026-12-07T00:00:00',
  patternCode: 'D_CD',
  dailyPatternId: 'd2',
  dailyPatternName: 'Ca đêm',
  shiftCode: 'CD',
  reason: 'Hỗ trợ kho',
  action: 'Create',
  currentPatternCode: null,
  currentSource: null,
  errors: [],
  isValid: true,
  ...over,
});

const previewOf = (rows: TaOverrideImportRow[], over: Partial<TaOverrideImportPreview> = {}): TaOverrideImportPreview => {
  const valid = rows.filter((r) => r.isValid);
  return {
    fileName: 'doi-ca.xlsx',
    totalRows: rows.length,
    validRows: valid.length,
    errorRows: rows.length - valid.length,
    toCreate: valid.filter((r) => r.action === 'Create').length,
    toUpdate: valid.filter((r) => r.action === 'Update').length,
    employeeCount: 1,
    fromDate: '2026-12-07T00:00:00',
    toDate: '2026-12-08T00:00:00',
    canCommit: valid.length === rows.length,
    rows,
    ...over,
  };
};

const VALID = previewOf([
  row(),
  row({ rowNumber: 3, dateText: '08/12/2026', workDate: '2026-12-08T00:00:00', action: 'Update', currentPatternCode: 'D_HC', currentSource: 'Manual' }),
]);

const WITH_ERROR = previewOf([
  row(),
  row({
    rowNumber: 3,
    employeeCode: 'NV999',
    employeeId: null,
    employeeName: null,
    dailyPatternId: null,
    dailyPatternName: null,
    shiftCode: null,
    action: null,
    errors: ['Không tìm thấy nhân viên NV999 trong phạm vi bạn được nhập đổi ca.'],
    isValid: false,
  }),
]);

const apiError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code });

const file = () => new File(['x'], 'doi-ca.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

/** Ngăn kéo mở ở tab lưới (T39): lưới cần bảng phân ca + danh mục mẫu ngày; các test tệp chuyển sang tab "Tải tệp Excel". */
const SCOPE: GridEntryScope = { view: 'week', periodLabel: '07/12 – 13/12/2026', filter: { from: '2026-12-07', to: '2026-12-13' } };
const stubGridTab = () => {
  vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue({ items: [], page: 1, pageSize: 100, totalItems: 0, totalPages: 0 });
  vi.spyOn(taScheduleService, 'listOverrideImportPatterns').mockResolvedValue([]);
};
const openFileTab = () => fireEvent.click(screen.getByRole('radio', { name: 'Tải tệp Excel' }));

const setup = () => {
  stubGridTab();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <OverrideImportDrawer isOpen onClose={onClose} scope={SCOPE} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  openFileTab();
  return { onClose, invalidate };
};

const chooseFile = (f: File = file()) => {
  fireEvent.change(screen.getByLabelText('Tệp nhập đổi ca'), { target: { files: [f] } });
  return f;
};

const saveButton = () => screen.getByRole('button', { name: /^Lưu/ });

describe('OverrideImportDrawer — tab "Tải tệp Excel" (T10, giữ nguyên sau T39)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
  });

  it('chưa chọn tệp: hướng dẫn kèm nút chọn tệp và tải file mẫu; chưa lưu được', async () => {
    const template = vi.spyOn(taScheduleService, 'downloadOverrideImportTemplate').mockResolvedValue(undefined);
    setup();

    expect(screen.getByText('Chưa chọn tệp')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();

    fireEvent.click(screen.getAllByRole('button', { name: 'Tải file mẫu' })[0]);
    await waitFor(() => expect(template).toHaveBeenCalledTimes(1));
  });

  it('chọn tệp → xem trước: tổng kết, từng dòng sẽ thêm mới / ghi đè, và lưu được khi không còn lỗi', async () => {
    const preview = vi.spyOn(taScheduleService, 'previewOverrideImport').mockResolvedValue(VALID);
    setup();

    const chosen = chooseFile();

    await waitFor(() => expect(preview).toHaveBeenCalledWith(chosen));
    expect(await screen.findByText('Thêm mới')).toBeInTheDocument();
    expect(screen.getByText('Ghi đè')).toBeInTheDocument();
    expect(screen.getAllByText('Nguyễn Văn A').length).toBe(2);
    expect(screen.getByText('07/12/2026')).toBeInTheDocument();
    expect(screen.getByText('D_HC')).toBeInTheDocument(); // mẫu ngày đang có của ngày sẽ bị ghi đè
    const summary = screen.getByTestId('ta-override-import-summary');
    expect(summary).toHaveTextContent('2 dòng');
    expect(summary).toHaveTextContent('1 thêm mới');
    expect(summary).toHaveTextContent('1 ghi đè');
    expect(summary).toHaveTextContent('0 lỗi');
    expect(saveButton()).toBeEnabled();
    expect(saveButton()).toHaveTextContent('Lưu 2 ngày đổi ca');
  });

  it('tệp còn dòng lỗi: nêu lý do từng dòng, mặc định chỉ xem dòng lỗi, và KHÔNG lưu được', async () => {
    vi.spyOn(taScheduleService, 'previewOverrideImport').mockResolvedValue(WITH_ERROR);
    const commit = vi.spyOn(taScheduleService, 'commitOverrideImport');
    setup();

    chooseFile();

    expect(await screen.findByText('Không tìm thấy nhân viên NV999 trong phạm vi bạn được nhập đổi ca.')).toBeInTheDocument();
    expect(screen.getByText(/không dòng nào được lưu/i)).toBeInTheDocument();
    // Mặc định lọc dòng lỗi: dòng hợp lệ (NV001) chưa hiện cho tới khi chọn "Tất cả".
    expect(screen.queryByText('Nguyễn Văn A')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Tất cả/ }));
    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();

    expect(saveButton()).toBeDisabled();
    fireEvent.click(saveButton());
    expect(commit).not.toHaveBeenCalled();
  });

  it('lưu: gửi lại đúng tệp đã xem trước, làm mới lịch và đóng ngăn kéo', async () => {
    vi.spyOn(taScheduleService, 'previewOverrideImport').mockResolvedValue(VALID);
    const commit = vi
      .spyOn(taScheduleService, 'commitOverrideImport')
      .mockResolvedValue({ created: 1, updated: 1, employeeCount: 1, fromDate: '2026-12-07T00:00:00', toDate: '2026-12-08T00:00:00' });
    const { onClose, invalidate } = setup();

    const chosen = chooseFile();
    await screen.findByText('Thêm mới');
    fireEvent.click(saveButton());

    await waitFor(() => expect(commit).toHaveBeenCalledWith(chosen));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    // Bảng phân ca, danh sách đổi ca và lịch nhân viên cùng nằm dưới một khoá truy vấn.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: TA_SCHEDULE_QUERY_KEY });
  });

  it('không có quyền nhập (403): báo rõ không có quyền, không hiện lưới', async () => {
    vi.spyOn(taScheduleService, 'previewOverrideImport').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Bạn không có quyền ta.schedule.import.'));
    setup();

    chooseFile();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Bạn không có quyền thực hiện thao tác này');
    expect(alert).toHaveTextContent('ta.schedule.import');
    expect(saveButton()).toBeDisabled();
  });

  it('tệp không đọc được: hiện lý do của máy chủ và cho thử lại với chính tệp đó', async () => {
    const preview = vi
      .spyOn(taScheduleService, 'previewOverrideImport')
      .mockRejectedValueOnce(apiError(400, 'TEMPLATE_MISMATCH', 'Tệp thiếu cột: Mã mẫu ngày. Hãy dùng file mẫu.'))
      .mockResolvedValueOnce(VALID);
    setup();

    const chosen = chooseFile();

    expect(await screen.findByText(/Tệp thiếu cột: Mã mẫu ngày/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(2));
    expect(preview).toHaveBeenLastCalledWith(chosen);
    expect(await screen.findByText('Thêm mới')).toBeInTheDocument();
  });

  it('xung đột khi lưu (409): báo người khác vừa đổi ca và "Tải lại mới nhất" xem trước lại tệp', async () => {
    const preview = vi.spyOn(taScheduleService, 'previewOverrideImport').mockResolvedValue(VALID);
    vi.spyOn(taScheduleService, 'commitOverrideImport').mockRejectedValue(
      apiError(409, 'CONCURRENCY_CONFLICT', 'Có ngày vừa được người khác đổi ca. Không có dòng nào được lưu — vui lòng xem trước lại rồi lưu.')
    );
    const { onClose } = setup();

    chooseFile();
    await screen.findByText('Thêm mới');
    fireEvent.click(saveButton());

    const alert = await screen.findByRole('alert');
    fireEvent.click(within(alert).getByRole('button', { name: /Tải lại mới nhất/ }));
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(2));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('máy chủ từ chối lưu vì tệp vừa phát sinh dòng lỗi: xem trước lại để chỉ ra dòng lỗi', async () => {
    const preview = vi.spyOn(taScheduleService, 'previewOverrideImport').mockResolvedValueOnce(VALID).mockResolvedValueOnce(WITH_ERROR);
    vi.spyOn(taScheduleService, 'commitOverrideImport').mockRejectedValue(
      apiError(400, 'IMPORT_HAS_ERRORS', 'Tệp còn 1 dòng lỗi (dòng 3). Không có dòng nào được lưu — hãy sửa tệp rồi tải lên lại.')
    );
    setup();

    chooseFile();
    await screen.findByText('Thêm mới');
    fireEvent.click(saveButton());

    expect(await screen.findByText('Không tìm thấy nhân viên NV999 trong phạm vi bạn được nhập đổi ca.')).toBeInTheDocument();
    expect(preview).toHaveBeenCalledTimes(2);
    expect(saveButton()).toBeDisabled();
  });
});
