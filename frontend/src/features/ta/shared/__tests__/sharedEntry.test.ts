import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { toast } from 'sonner';
import * as shared from '..';
import { createTaErrorToast, excelCellTooltip, excelHeaderTooltip, formatWeekdayDateVi } from '..';

describe('features/ta/shared — điểm vào dùng chung cho mọi khu vực TA', () => {
  it('xuất các phần dùng lại giữa các khu vực', () => {
    const names = [
      // đăng ký khu vực
      'defineTaArea',
      // nhãn phạm vi, chọn nhân viên, banner lỗi lưu / xung đột, phần form
      'TaScopeBadge',
      'YesNoBadge',
      'OffDayBadge',
      'EmployeeSelect',
      'EmployeeMultiSelect',
      'useEmployeeLookup',
      'useEmployeeById',
      'TaMutationBanner',
      'ConfirmConflictNote',
      'FormSection',
      'formGrid',
      // hook
      'useDrawerInitialFocus',
      'useRowConfirm',
      // ngày / giờ offset / số / lỗi / sắp xếp server / tooltip kiểu Excel
      'toIsoDate',
      'formatDateVi',
      'monthRange',
      'formatMonthVi',
      'buildMonthOptions',
      'formatOffset',
      'formatOffsetRange',
      'formatNumberVi',
      'asTaApiError',
      'isTaForbidden',
      'isTaConcurrencyConflict',
      'isTaPeriodLocked',
      'createTaErrorToast',
      'readServerSort',
      'serverSortPatch',
      'excelHeaderTooltip',
      'excelCellTooltip',
    ];
    const missing = names.filter((n) => typeof (shared as Record<string, unknown>)[n] !== 'function');
    expect(missing).toEqual([]);
    expect(shared.ISO_WEEKDAYS).toHaveLength(7);
    expect(shared.TA_REFERENCE_ERROR_CODES).toEqual(['REFERENCE_SCOPE_MISMATCH', 'REFERENCE_INACTIVE', 'REFERENCE_NOT_FOUND']);
  });

  it('tooltip kiểu Excel: tiêu đề cột và ô theo định dạng của DataGrid, bỏ dòng trống', () => {
    expect(excelHeaderTooltip('D', 'Thứ 4, 09/12/2026', ['Ngày lễ', false, null], 'Bấm để sắp xếp')).toBe(
      'D: Thứ 4, 09/12/2026\nNgày lễ\nChỉ xem\nBấm để sắp xếp'
    );
    expect(excelCellTooltip('D3', 'Thứ 4, 09/12/2026', '8 giờ', [undefined, 'Đủ công'], 'Bấm để xem chi tiết')).toBe(
      'D3: Thứ 4, 09/12/2026\nGiá trị: 8 giờ\nĐủ công\nBấm để xem chi tiết'
    );
    expect(excelCellTooltip('A1', 'Nhân viên', null)).toBe('A1: Nhân viên');
  });

  it('formatWeekdayDateVi ghép thứ và ngày', () => {
    expect(formatWeekdayDateVi('2026-12-24', 4)).toBe('Thứ 5, 24/12/2026');
    expect(formatWeekdayDateVi('2026-12-24')).toBe('24/12/2026');
  });
});

describe('createTaErrorToast — mỗi khu vực một bộ mã lỗi form riêng', () => {
  const logErrorToast = createTaErrorToast(new Set(['LOG_DUPLICATE']));
  let error: MockInstance<typeof toast.error>;

  beforeEach(() => {
    vi.restoreAllMocks();
    error = vi.spyOn(toast, 'error').mockImplementation(() => '');
  });

  it('lỗi mà form của khu vực tự hiển thị thì không bật toast', () => {
    logErrorToast('Không thể lưu log.')({ status: 400, code: 'LOG_DUPLICATE', message: 'Log trùng.' });
    expect(error).not.toHaveBeenCalled();
  });

  it('thao tác không có form (xoá, đổi trạng thái) thì luôn báo bằng toast', () => {
    logErrorToast('Không thể xoá log.', false)({ status: 400, code: 'LOG_DUPLICATE', message: 'Log trùng.' });
    expect(error).toHaveBeenCalledWith('Log trùng.');
  });

  it('mã lỗi form của khu vực KHÁC không bị nuốt', () => {
    logErrorToast('Không thể lưu log.')({ status: 409, code: 'SCHEDULE_OVERLAP', message: 'Trùng khoảng hiệu lực.' });
    expect(error).toHaveBeenCalledWith('Trùng khoảng hiệu lực.');
  });

  it('403 báo không có quyền; xung đột phiên bản có thông báo riêng; lỗi không có thông điệp dùng câu mặc định', () => {
    const onError = logErrorToast('Không thể lưu log.');
    onError({ status: 403, code: 'FORBIDDEN', message: 'Forbidden' });
    expect(error).toHaveBeenLastCalledWith('Bạn không có quyền thực hiện thao tác này.');
    onError({ status: 409, code: 'CONCURRENCY_CONFLICT', message: 'x' });
    expect(error).toHaveBeenLastCalledWith('Dữ liệu đã bị người khác thay đổi. Danh sách đã được tải lại, vui lòng kiểm tra và thao tác lại.');
    onError(new Error(''));
    expect(error).toHaveBeenLastCalledWith('Không thể lưu log.');
  });

  it('kỳ công đã khóa (T31): tiêu đề riêng, mô tả là thông điệp nêu kỳ của máy chủ', () => {
    const onError = logErrorToast('Không thể lưu log.');
    onError({ status: 400, code: 'TA_PERIOD_LOCKED', message: 'Kỳ công 2026-11 (01/11/2026 – 30/11/2026) đã khóa.' });
    expect(error).toHaveBeenLastCalledWith('Kỳ công đã khóa', { description: 'Kỳ công 2026-11 (01/11/2026 – 30/11/2026) đã khóa.' });
  });
});
