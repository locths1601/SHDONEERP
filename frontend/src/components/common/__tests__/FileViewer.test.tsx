import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FileViewer, getFilePreviewKind } from '../FileViewer';

describe('getFilePreviewKind', () => {
  it('nhận PDF và ảnh theo kiểu nội dung máy chủ trả về', () => {
    expect(getFilePreviewKind('application/pdf', 'a.bin')).toBe('pdf');
    expect(getFilePreviewKind('image/jpeg', 'a.bin')).toBe('image');
    expect(getFilePreviewKind('image/png', 'a')).toBe('image');
    expect(getFilePreviewKind('IMAGE/WEBP; charset=x', 'a')).toBe('image');
  });

  it('chỉ đoán theo đuôi file khi máy chủ trả kiểu chung chung', () => {
    expect(getFilePreviewKind('application/octet-stream', '06. Passport_NGUYEN VAN A.PDF')).toBe('pdf');
    expect(getFilePreviewKind('', 'scan.jpg')).toBe('image');
    expect(getFilePreviewKind('application/octet-stream', 'scan.docx')).toBe('unsupported');
  });

  it('không bao giờ hiển thị nội dung có thể chạy mã (HTML, SVG) hay kiểu lệch đuôi file', () => {
    expect(getFilePreviewKind('text/html', 'scan.pdf')).toBe('unsupported');
    expect(getFilePreviewKind('image/svg+xml', 'scan.svg')).toBe('unsupported');
    expect(getFilePreviewKind('application/octet-stream', 'scan.svg')).toBe('unsupported');
    expect(getFilePreviewKind('application/msword', 'scan.doc')).toBe('unsupported');
  });
});

describe('FileViewer', () => {
  const createObjectURL = vi.fn(() => 'blob:preview-1');
  const revokeObjectURL = vi.fn();

  beforeEach(() => {
    Object.assign(URL, { createObjectURL, revokeObjectURL });
  });

  afterEach(() => {
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
  });

  it('hiển thị PDF bằng trình xem của trình duyệt, gắn lại đúng kiểu PDF cho dữ liệu', () => {
    const file = { blob: new Blob(['%PDF-1.7']), fileName: 'Passport.pdf', contentType: 'application/pdf' };
    const { unmount } = render(<FileViewer file={file} onDownload={vi.fn()} />);

    const frame = screen.getAllByTitle('Passport.pdf').find((el) => el.tagName === 'IFRAME');
    if (!frame) throw new Error('Không thấy khung xem PDF');
    expect(frame.getAttribute('src')).toBe('blob:preview-1');
    const passed = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    expect(passed.type).toBe('application/pdf');

    unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
  });

  it('hiển thị ảnh trực tiếp và cho phóng to / xoay', () => {
    const file = { blob: new Blob(['x']), fileName: 'Anh the.jpg', contentType: 'image/jpeg' };
    render(<FileViewer file={file} onDownload={vi.fn()} />);

    const img = screen.getByRole('img', { name: 'Anh the.jpg' });
    expect(img.getAttribute('src')).toBe('blob:preview-1');
    fireEvent.click(screen.getByRole('button', { name: 'Phóng to' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xoay 90°' }));
    expect(img.getAttribute('style')).toContain('rotate(90deg)');
  });

  it('tệp không xem được trên trình duyệt: không tạo bản xem, chỉ mời tải về', () => {
    const onDownload = vi.fn();
    const file = { blob: new Blob(['x']), fileName: 'Ho so.docx', contentType: 'application/octet-stream' };
    render(<FileViewer file={file} onDownload={onDownload} />);

    expect(createObjectURL).not.toHaveBeenCalled();
    expect(screen.getByText(/không xem trực tiếp được/i)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /Tải về/ })[0]);
    expect(onDownload).toHaveBeenCalled();
  });

  it('đang tải và lỗi', () => {
    const onRetry = vi.fn();
    const { rerender } = render(<FileViewer isLoading onDownload={vi.fn()} />);
    expect(screen.getByLabelText('Đang tải tệp')).toBeTruthy();

    rerender(<FileViewer error={new Error('Hạng mục chưa có bản scan')} onRetry={onRetry} onDownload={vi.fn()} />);
    expect(screen.getByText('Hạng mục chưa có bản scan')).toBeTruthy();
  });
});
