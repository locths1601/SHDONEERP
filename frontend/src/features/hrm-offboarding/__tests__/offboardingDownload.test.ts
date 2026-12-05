import { afterEach, describe, expect, it, vi } from 'vitest';

const toastError = vi.fn();
vi.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn() } }));

import { fetchApiBlob, fileNameFromDisposition, openOffboardingLetter } from '../api';

describe('fileNameFromDisposition', () => {
  it('ưu tiên filename* UTF-8 và giải mã', () => {
    expect(fileNameFromDisposition(`attachment; filename="a.pdf"; filename*=UTF-8''%C4%90%C6%A1n%20ngh%E1%BB%89.pdf`)).toBe('Đơn nghỉ.pdf');
  });
  it('đọc filename thường', () => {
    expect(fileNameFromDisposition('attachment; filename="Mau_nhap.xlsx"')).toBe('Mau_nhap.xlsx');
  });
  it('trả null khi không có header', () => {
    expect(fileNameFromDisposition(null)).toBeNull();
  });
});

describe('tải đơn đính kèm (UI-01: không im lặng khi lỗi)', () => {
  afterEach(() => { vi.unstubAllGlobals(); toastError.mockReset(); });

  it('fetchApiBlob ném lỗi kèm thông điệp từ phong bì API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: false, error: { message: 'Không có quyền xem đơn.' } }), { status: 403 })));
    await expect(fetchApiBlob('/hrm/offboarding/x/letter')).rejects.toThrow('Không có quyền xem đơn.');
  });

  it('openOffboardingLetter báo toast khi tải lỗi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })));
    await openOffboardingLetter({ id: 'x', letterFileName: 'don.pdf' });
    expect(toastError).toHaveBeenCalledWith('Không tìm thấy tệp.');
  });
});
