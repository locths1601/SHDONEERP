import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { taLogService } from '../services/taLogService';
import { ProfileDrawer } from '../components/ProfileDrawer';
import type { TaEmployeeTimeProfileRow } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const row = (over: Partial<TaEmployeeTimeProfileRow> = {}): TaEmployeeTimeProfileRow => ({
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  employeeStatus: 'Active',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  orgUnitId: 'ou1',
  orgUnitName: 'Phòng Kế toán',
  jobTitle: 'Kế toán viên',
  profileId: null,
  attendanceCode: null,
  mobileCheckInAllowed: false,
  webCheckInAllowed: false,
  isAttendanceExempt: false,
  updatedAtUtc: null,
  rowVersionBase64: null,
  ...over,
});

const existing = (over: Partial<TaEmployeeTimeProfileRow> = {}) =>
  row({ profileId: 'p1', attendanceCode: '1001', webCheckInAllowed: true, rowVersionBase64: 'rv-1', ...over });

const apiError = (status: number, code: string | undefined, message: string, traceId?: string) =>
  Object.assign(new Error(message), { status, code, traceId });

const open = (item: TaEmployeeTimeProfileRow | null, onClose = vi.fn()) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (current: TaEmployeeTimeProfileRow | null) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ProfileDrawer isOpen onClose={onClose} row={current} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const utils = render(view(item));
  return { onClose, rerenderWith: (next: TaEmployeeTimeProfileRow) => utils.rerender(view(next)) };
};

const codeInput = () => screen.getByLabelText(/Mã chấm công/) as HTMLInputElement;
const toggle = (name: string) => screen.getByRole('switch', { name });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Lưu hồ sơ' }));

describe('ProfileDrawer — sửa hồ sơ chấm công của một nhân viên', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
  });

  it('nhân viên chưa có hồ sơ: báo rõ lần lưu đầu sẽ tạo hồ sơ, lưu không kèm phiên bản rồi đóng ngăn kéo', async () => {
    const saveProfile = vi.spyOn(taLogService, 'saveProfile').mockResolvedValue(undefined);
    const { onClose } = open(row());

    // Tên nhân viên dùng EmployeeNameTag: tên + mã + nút liên hệ nhanh.
    expect(screen.getByRole('button', { name: 'Liên hệ nhanh với Nguyễn Văn A' })).toBeInTheDocument();
    expect(screen.getAllByText('NV001').length).toBeGreaterThan(0);
    expect(screen.getByText(/chưa có hồ sơ chấm công/)).toBeInTheDocument();
    expect(codeInput().value).toBe('');
    expect(toggle('Cho phép check-in trên web')).toHaveAttribute('aria-checked', 'false');
    expect(toggle('Cho phép check-in trên điện thoại')).toHaveAttribute('aria-checked', 'false');
    expect(toggle('Miễn chấm công')).toHaveAttribute('aria-checked', 'false');

    fireEvent.change(codeInput(), { target: { value: '  1001 ' } });
    fireEvent.click(toggle('Cho phép check-in trên web'));
    save();

    await waitFor(() =>
      expect(saveProfile).toHaveBeenCalledWith('e1', {
        attendanceCode: '1001',
        webCheckInAllowed: true,
        mobileCheckInAllowed: false,
        isAttendanceExempt: false,
        rowVersionBase64: null,
      })
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('hồ sơ đã có: điền sẵn giá trị, gửi kèm phiên bản; xoá trắng mã = gỡ mã (null)', async () => {
    const saveProfile = vi.spyOn(taLogService, 'saveProfile').mockResolvedValue(undefined);
    open(existing({ isAttendanceExempt: true }));

    expect(codeInput().value).toBe('1001');
    expect(toggle('Cho phép check-in trên web')).toHaveAttribute('aria-checked', 'true');
    expect(toggle('Miễn chấm công')).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText(/chưa có hồ sơ chấm công/)).toBeNull();

    fireEvent.change(codeInput(), { target: { value: '   ' } });
    fireEvent.click(toggle('Cho phép check-in trên điện thoại'));
    fireEvent.click(toggle('Miễn chấm công'));
    save();

    await waitFor(() =>
      expect(saveProfile).toHaveBeenCalledWith('e1', {
        attendanceCode: null,
        webCheckInAllowed: true,
        mobileCheckInAllowed: true,
        isAttendanceExempt: false,
        rowVersionBase64: 'rv-1',
      })
    );
  });

  it('mã dài quá 50 ký tự: báo lỗi tại ô nhập, không gọi API', async () => {
    const saveProfile = vi.spyOn(taLogService, 'saveProfile').mockResolvedValue(undefined);
    open(row());

    fireEvent.change(codeInput(), { target: { value: '9'.repeat(51) } });
    save();

    expect(await screen.findByText('Mã chấm công tối đa 50 ký tự.')).toBeInTheDocument();
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it('trùng mã chấm công (409 DUPLICATE_CODE): hiện thông điệp của máy chủ ngay tại ô mã, không coi là xung đột phiên bản', async () => {
    const message = "Mã chấm công '1001' đang được dùng cho nhân viên NV002 trong cùng pháp nhân.";
    vi.spyOn(taLogService, 'saveProfile').mockRejectedValue(apiError(409, 'DUPLICATE_CODE', message));
    const { onClose } = open(row());

    fireEvent.change(codeInput(), { target: { value: '1001' } });
    save();

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(codeInput()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/Xung đột phiên bản/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Tải lại mới nhất/ })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    // Sửa mã thì lỗi cũ biến mất.
    fireEvent.change(codeInput(), { target: { value: '1002' } });
    await waitFor(() => expect(screen.queryByText(message)).toBeNull());
  });

  it('phiên bản cũ (409 CONCURRENCY_CONFLICT): cảnh báo xung đột, "Tải lại mới nhất" nạp giá trị mới và lưu lại bằng phiên bản mới', async () => {
    const saveProfile = vi
      .spyOn(taLogService, 'saveProfile')
      .mockRejectedValueOnce(apiError(409, 'CONCURRENCY_CONFLICT', 'Dữ liệu đã bị người khác thay đổi. Vui lòng tải lại trang.'))
      .mockResolvedValueOnce(undefined);
    const { onClose, rerenderWith } = open(existing());

    fireEvent.change(codeInput(), { target: { value: '2002' } });
    save();

    expect(await screen.findByText(/Xung đột phiên bản/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // Danh sách đã tải lại: người khác vừa đổi mã thành 3003 (phiên bản rv-2).
    rerenderWith(existing({ attendanceCode: '3003', rowVersionBase64: 'rv-2' }));
    expect(codeInput().value).toBe('2002'); // chưa bấm tải lại thì giữ nguyên nội dung đang nhập
    fireEvent.click(screen.getByRole('button', { name: /Tải lại mới nhất/ }));
    await waitFor(() => expect(codeInput().value).toBe('3003'));
    expect(screen.queryByText(/Xung đột phiên bản/)).toBeNull();

    save();
    await waitFor(() => expect(saveProfile).toHaveBeenLastCalledWith('e1', expect.objectContaining({ attendanceCode: '3003', rowVersionBase64: 'rv-2' })));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('403: ngăn kéo báo rõ không có quyền kèm mã tra cứu', async () => {
    vi.spyOn(taLogService, 'saveProfile').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Bạn không có quyền ta.log.create tại pháp nhân của nhân viên này.', 'trace-403'));
    const { onClose } = open(existing());

    save();

    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
    expect(screen.getByText('trace-403')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
