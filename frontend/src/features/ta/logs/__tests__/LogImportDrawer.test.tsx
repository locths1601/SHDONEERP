import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { taLogService } from '../services/taLogService';
import { TA_LOGS_QUERY_KEY } from '../hooks/useTaLogs';
import type { TaLogImportPreview, TaLogImportRow } from '../types';
import { LogImportDrawer } from '../components/LogImportDrawer';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const row = (over: Partial<TaLogImportRow> = {}): TaLogImportRow => ({
  rowNumber: 2,
  attendanceCode: '1001',
  timeText: '01/12/2026 08:03',
  logTime: '2026-12-01T08:03:00',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  result: 'Accepted',
  message: null,
  ...over,
});

const previewOf = (rows: TaLogImportRow[], over: Partial<TaLogImportPreview> = {}): TaLogImportPreview => {
  const count = (result: TaLogImportRow['result']) => rows.filter((r) => r.result === result).length;
  return {
    fileName: 'log.xlsx',
    legalEntityId: 'le1',
    legalEntityName: 'SHD Việt Nam',
    totalRows: rows.length,
    acceptedRows: count('Accepted'),
    duplicateRows: count('Duplicate'),
    unknownCodeRows: count('UnknownCode'),
    outsideEmploymentRows: count('OutsideEmployment'),
    invalidRows: count('Invalid'),
    periodLockedRows: count('PeriodLocked'),
    rejectedRows: rows.length - count('Accepted'),
    employeeCount: 1,
    fromDate: '2026-12-01T00:00:00',
    toDate: '2026-12-01T00:00:00',
    canCommit: count('Accepted') > 0,
    rows,
    ...over,
  };
};

const ALL_ACCEPTED = previewOf([row(), row({ rowNumber: 3, timeText: '01/12/2026 17:31', logTime: '2026-12-01T17:31:00' })]);

const UNKNOWN = row({
  rowNumber: 3, attendanceCode: '9999', employeeId: null, employeeCode: null, employeeName: null, result: 'UnknownCode',
  message: 'Mã chấm công 9999 chưa gán cho nhân viên nào của pháp nhân này. Hãy khai báo ở tab Hồ sơ chấm công.',
});
const DUPLICATE = row({ rowNumber: 4, result: 'Duplicate', message: 'Nhân viên đã có log chấm công đúng phút này.' });
const BAD_TIME = row({ rowNumber: 5, timeText: 'không phải giờ', logTime: null, result: 'Invalid', message: 'Thời gian "không phải giờ" không đúng định dạng dd/MM/yyyy HH:mm.' });

const MIXED = previewOf([row(), UNKNOWN, DUPLICATE, BAD_TIME]);
const ALREADY_IMPORTED = previewOf([row({ result: 'Duplicate', message: 'Nhân viên đã có log chấm công đúng phút này.' })]);

const LE1 = { id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' } as unknown as LegalEntityLookupDto;
const LE2 = { id: 'le2', code: 'SHD2', name: 'SHD Edu', status: 'Active' } as unknown as LegalEntityLookupDto;

const apiError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code });

const file = () => new File(['x'], 'log.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

const setup = (props: { legalEntities?: LegalEntityLookupDto[]; defaultLegalEntityId?: string } = {}) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LogImportDrawer isOpen onClose={onClose} legalEntities={props.legalEntities ?? [LE1]} defaultLegalEntityId={props.defaultLegalEntityId} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { onClose, invalidate };
};

const chooseFile = (f: File = file()) => {
  fireEvent.change(screen.getByLabelText('Tệp log chấm công'), { target: { files: [f] } });
  return f;
};

const saveButton = () => screen.getByRole('button', { name: /^Nhập( \d+ log)?$/ });
const result = (rowNumber: number) => screen.getByTestId(`ta-log-import-result-${rowNumber}`);

describe('LogImportDrawer — nhập log chấm công từ tệp', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
  });

  it('chưa chọn tệp: hướng dẫn kèm nút chọn tệp và tải file mẫu; chưa nhập được', async () => {
    const template = vi.spyOn(taLogService, 'downloadImportTemplate').mockResolvedValue(undefined);
    setup();

    expect(screen.getByText('Chưa chọn tệp')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();

    fireEvent.click(screen.getAllByRole('button', { name: 'Tải file mẫu' })[0]);
    await waitFor(() => expect(template).toHaveBeenCalledTimes(1));
  });

  it('chọn tệp → xem trước theo pháp nhân đã chọn: thẻ tên chuẩn, giờ dd/MM/yyyy HH:mm, tổng kết, và nhập được', async () => {
    const preview = vi.spyOn(taLogService, 'previewImport').mockResolvedValue(ALL_ACCEPTED);
    setup();

    const chosen = chooseFile();

    await waitFor(() => expect(preview).toHaveBeenCalledWith(chosen, 'le1'));
    expect(await screen.findByText('01/12/2026 08:03')).toBeInTheDocument();
    expect(screen.getByText('01/12/2026 17:31')).toBeInTheDocument();
    expect(screen.getAllByText('Nguyễn Văn A').length).toBe(2);
    expect(screen.getAllByText('NV001').length).toBe(2);
    expect(result(2)).toHaveTextContent('Nhận');
    const summary = screen.getByTestId('ta-log-import-summary');
    expect(summary).toHaveTextContent('2 dòng');
    expect(summary).toHaveTextContent('2 nhận');
    expect(summary).toHaveTextContent('0 bỏ qua');
    expect(saveButton()).toBeEnabled();
    expect(saveButton()).toHaveTextContent('Nhập 2 log');
  });

  it('dòng không nhận được: nêu kết quả và lý do từng dòng, mặc định chỉ xem dòng bị bỏ qua, và VẪN nhập được các dòng còn lại', async () => {
    vi.spyOn(taLogService, 'previewImport').mockResolvedValue(MIXED);
    setup();

    chooseFile();

    expect(await screen.findByText(/Mã chấm công 9999 chưa gán/)).toBeInTheDocument();
    expect(result(3)).toHaveTextContent('Mã lạ');
    expect(result(4)).toHaveTextContent('Trùng log');
    expect(result(5)).toHaveTextContent('Sai dữ liệu');
    expect(screen.getByText('không phải giờ')).toBeInTheDocument(); // nội dung ô thời gian sai được giữ nguyên để đối chiếu
    expect(screen.getByRole('status')).toHaveTextContent('3 dòng sẽ bị bỏ qua');
    expect(screen.getByRole('status')).toHaveTextContent('1 dòng còn lại vẫn được nhập');
    // Mặc định lọc dòng bị bỏ qua: dòng được nhận chưa hiện cho tới khi chọn "Tất cả".
    expect(screen.queryByTestId('ta-log-import-result-2')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Tất cả/ }));
    expect(await screen.findByTestId('ta-log-import-result-2')).toHaveTextContent('Nhận');

    expect(screen.getByTestId('ta-log-import-summary')).toHaveTextContent('3 bỏ qua');
    expect(saveButton()).toBeEnabled();
    expect(saveButton()).toHaveTextContent('Nhập 1 log');
  });

  it('tệp đã nhập rồi (mọi dòng trùng): báo không có log mới và KHÔNG nhập được', async () => {
    vi.spyOn(taLogService, 'previewImport').mockResolvedValue(ALREADY_IMPORTED);
    const commit = vi.spyOn(taLogService, 'commitImport');
    setup();

    chooseFile();

    expect(await screen.findByText(/tệp này đã được nhập/)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    fireEvent.click(saveButton());
    expect(commit).not.toHaveBeenCalled();
  });

  it('nhiều pháp nhân: phải chọn pháp nhân rồi mới xem trước; đổi pháp nhân thì xét lại cả tệp', async () => {
    const preview = vi.spyOn(taLogService, 'previewImport').mockResolvedValue(ALL_ACCEPTED);
    setup({ legalEntities: [LE1, LE2] });

    const chosen = chooseFile();

    expect(await screen.findByText('Chưa chọn pháp nhân')).toBeInTheDocument();
    expect(preview).not.toHaveBeenCalled();
    expect(saveButton()).toBeDisabled();

    // CustomSelect: nút mở danh sách; chọn mục bằng mouseUp (như các test khác của TA).
    fireEvent.click(screen.getByRole('button', { name: 'Pháp nhân của tệp log' }));
    fireEvent.mouseUp(await screen.findByRole('option', { name: 'SHD Edu' }));
    await waitFor(() => expect(preview).toHaveBeenCalledWith(chosen, 'le2'));
  });

  it('pháp nhân đang lọc ở màn gọi được chọn sẵn', async () => {
    const preview = vi.spyOn(taLogService, 'previewImport').mockResolvedValue(ALL_ACCEPTED);
    setup({ legalEntities: [LE1, LE2], defaultLegalEntityId: 'le2' });

    const chosen = chooseFile();

    await waitFor(() => expect(preview).toHaveBeenCalledWith(chosen, 'le2'));
  });

  it('nhập: gửi lại đúng tệp và pháp nhân đã xem trước, làm mới log + lịch sử nhập và đóng ngăn kéo', async () => {
    vi.spyOn(taLogService, 'previewImport').mockResolvedValue(MIXED);
    const commit = vi.spyOn(taLogService, 'commitImport').mockResolvedValue({
      batchId: 'b1', totalRows: 4, acceptedRows: 1, duplicateRows: 1, unknownCodeRows: 1, outsideEmploymentRows: 0, invalidRows: 1, periodLockedRows: 0, rejectedRows: 3,
      employeeCount: 1, fromDate: '2026-12-01T00:00:00', toDate: '2026-12-01T00:00:00',
    });
    const { onClose, invalidate } = setup();

    const chosen = chooseFile();
    await screen.findByText(/Mã chấm công 9999 chưa gán/);
    fireEvent.click(saveButton());

    await waitFor(() => expect(commit).toHaveBeenCalledWith(chosen, 'le1'));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    // Danh sách log và lịch sử nhập cùng nằm dưới một khoá truy vấn.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: TA_LOGS_QUERY_KEY });
  });

  it('không có quyền nhập (403): báo rõ không có quyền, không hiện lưới', async () => {
    vi.spyOn(taLogService, 'previewImport').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Bạn không có quyền ta.log.import tại pháp nhân này.'));
    setup();

    chooseFile();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Bạn không có quyền thực hiện thao tác này');
    expect(alert).toHaveTextContent('ta.log.import');
    expect(saveButton()).toBeDisabled();
  });

  it('tệp không đọc được / vượt giới hạn: hiện lý do của máy chủ và cho thử lại với chính tệp đó', async () => {
    const preview = vi
      .spyOn(taLogService, 'previewImport')
      .mockRejectedValueOnce(apiError(400, 'TOO_MANY_ROWS', 'Tối đa 10,000 dòng mỗi lần nhập. Hãy tách tệp theo khoảng ngày.'))
      .mockResolvedValueOnce(ALL_ACCEPTED);
    setup();

    const chosen = chooseFile();

    expect(await screen.findByText(/Tối đa 10,000 dòng mỗi lần nhập/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(2));
    expect(preview).toHaveBeenLastCalledWith(chosen, 'le1');
    expect(await screen.findByText('01/12/2026 08:03')).toBeInTheDocument();
  });

  it('xung đột khi nhập (409): giữ ngăn kéo và "Tải lại mới nhất" xem trước lại tệp', async () => {
    const preview = vi.spyOn(taLogService, 'previewImport').mockResolvedValue(ALL_ACCEPTED);
    vi.spyOn(taLogService, 'commitImport').mockRejectedValue(apiError(409, 'CONCURRENCY_CONFLICT', 'Dữ liệu vừa được người khác thay đổi.'));
    const { onClose } = setup();

    chooseFile();
    await screen.findByText('01/12/2026 08:03');
    fireEvent.click(saveButton());

    const alert = await screen.findByRole('alert');
    fireEvent.click(within(alert).getByRole('button', { name: /Tải lại mới nhất/ }));
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(2));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('máy chủ báo không còn gì để nhập (log vừa được ghi từ nguồn khác): báo lỗi và xem trước lại để chỉ ra dòng trùng', async () => {
    const preview = vi.spyOn(taLogService, 'previewImport').mockResolvedValueOnce(previewOf([row()])).mockResolvedValueOnce(ALREADY_IMPORTED);
    vi.spyOn(taLogService, 'commitImport').mockRejectedValue(
      apiError(400, 'NOTHING_TO_IMPORT', 'Mọi dòng của tệp đã có log đúng phút đó — tệp này đã được nhập. Không có log mới nào được tạo.')
    );
    const { onClose } = setup();

    chooseFile();
    await screen.findByText('01/12/2026 08:03');
    fireEvent.click(saveButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Không có log mới nào được tạo');
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId('ta-log-import-result-2')).toHaveTextContent('Trùng log');
    expect(saveButton()).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
