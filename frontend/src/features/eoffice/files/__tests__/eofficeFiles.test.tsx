import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { apiClient } from '@/lib/apiClient';
import { TooltipProvider } from '@/components/ui/tooltip';
import { validateFile, kindOf, formatBytes, EOFFICE_DOCUMENT_MAX_BYTES, EOFFICE_VIDEO_MAX_BYTES } from '../fileRules';
import { resolveViewSource } from '../components/AttachmentViewer';
import { useAttachmentUpload } from '../hooks/useAttachmentUpload';
import { AttachmentUploader } from '../components/AttachmentUploader';
import type { EOfficeAttachment, EOfficeMediaToken, EOfficeUploadSession } from '../types';

const attachment = (over: Partial<EOfficeAttachment> = {}): EOfficeAttachment => ({
  id: 'a1',
  ownerType: 'NewsfeedPost',
  ownerId: 'p1',
  fileName: 'bao-cao.docx',
  extension: '.docx',
  contentType: 'application/msword',
  kind: 'Office',
  sizeBytes: 1000,
  previewStatus: 'Pending',
  hasPreview: false,
  hasPoster: false,
  sortOrder: 0,
  uploadedByUserId: 'u1',
  createdAtUtc: '2026-12-06T00:00:00Z',
  ...over,
});

const token = (over: Partial<EOfficeMediaToken> = {}): EOfficeMediaToken => ({
  attachmentId: 'a1',
  token: 'TOKEN',
  expiresAtUtc: '2026-12-06T04:00:00Z',
  previewStatus: 'Ready',
  hasPreview: false,
  hasPoster: false,
  ...over,
});

describe('fileRules — danh sách định dạng (BT-F02)', () => {
  it('nhận đúng nhóm tệp theo đuôi, không phân biệt hoa thường', () => {
    expect(kindOf('Anh.JPG')).toBe('Image');
    expect(kindOf('clip.mov')).toBe('Video');
    expect(kindOf('a.pptx')).toBe('Office');
    expect(kindOf('virus.exe')).toBeNull();
    expect(kindOf('trang.html')).toBeNull();
  });

  it('báo lỗi định dạng và dung lượng trước khi tải; video được tới 500 MB', () => {
    expect(validateFile({ name: 'x.exe', size: 10 })).toMatch(/Không nhận định dạng/);
    expect(validateFile({ name: 'a.pdf', size: EOFFICE_DOCUMENT_MAX_BYTES + 1 })).toMatch(/vượt quá 20 MB/);
    expect(validateFile({ name: 'a.mp4', size: EOFFICE_DOCUMENT_MAX_BYTES + 1 })).toBeNull();
    expect(validateFile({ name: 'a.mp4', size: EOFFICE_VIDEO_MAX_BYTES + 1 })).toMatch(/vượt quá 500 MB/);
    expect(validateFile({ name: 'a.pdf', size: 0 })).toBe('Tệp rỗng.');
  });

  it('hiện dung lượng kiểu Việt Nam', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536 * 1024)).toBe('1,5 MB');
  });
});

describe('resolveViewSource — cách xem trực tiếp (BT-V01..V05)', () => {
  it('ảnh, MP4, PDF mở bản gốc bằng mã xem; không đưa token đăng nhập vào URL', () => {
    const img = resolveViewSource(attachment({ kind: 'Image', extension: '.png', fileName: 'a.png' }), token());
    expect(img.mode).toBe('image');
    expect(img.url).toMatch(/\/eoffice\/media\/TOKEN$/);
    expect(resolveViewSource(attachment({ kind: 'Video', extension: '.mp4' }), token({ hasPoster: true })))
      .toMatchObject({ mode: 'video', poster: expect.stringMatching(/variant=Poster/) });
    expect(resolveViewSource(attachment({ kind: 'Pdf', extension: '.pdf' }), token()).mode).toBe('pdf');
  });

  it('Office xem qua bản PDF; đang chuyển đổi thì "đang xử lý"; lỗi thì "không xem được"', () => {
    const office = attachment();
    expect(resolveViewSource(office, token({ previewStatus: 'Pending' })).mode).toBe('pending');
    expect(resolveViewSource(office, token({ previewStatus: 'Ready', hasPreview: true })))
      .toMatchObject({ mode: 'pdf', url: expect.stringMatching(/variant=Preview/) });
    expect(resolveViewSource(office, token({ previewStatus: 'Failed' })).mode).toBe('failed');
  });

  it('video MOV và ảnh HEIC dùng bản chuyển đổi; ZIP chỉ tải về', () => {
    expect(resolveViewSource(attachment({ kind: 'Video', extension: '.mov' }), token({ hasPreview: true })))
      .toMatchObject({ mode: 'video', url: expect.stringMatching(/variant=Preview/) });
    expect(resolveViewSource(attachment({ kind: 'Image', extension: '.heic' }), token({ previewStatus: 'Processing' })).mode).toBe('pending');
    expect(resolveViewSource(attachment({ kind: 'Other', extension: '.zip' }), token()).mode).toBe('download');
  });
});

describe('useAttachmentUpload — tải theo phần, tải tiếp khi mất mạng', () => {
  afterEach(() => vi.restoreAllMocks());

  const session = (over: Partial<EOfficeUploadSession> = {}): EOfficeUploadSession => ({
    uploadId: 'up1',
    fileName: 'clip.mp4',
    kind: 'Video',
    totalBytes: 10,
    chunkSizeBytes: 4,
    totalChunks: 3,
    status: 'Open',
    receivedChunks: [],
    expiresAtUtc: '2026-12-07T00:00:00Z',
    ...over,
  });

  it('gửi đủ các phần rồi hoàn tất; mất mạng ở phần 2 thì tạm dừng, thử lại chỉ gửi phần còn thiếu', async () => {
    const sentChunks: number[] = [];
    let failChunk1 = true;
    vi.spyOn(apiClient, 'post').mockImplementation(async (url: string) => {
      if (url.endsWith('/uploads')) return session();
      if (url.endsWith('/complete')) return attachment({ id: 'att1', fileName: 'clip.mp4', kind: 'Video' });
      throw new Error(`unexpected ${url}`);
    });
    vi.spyOn(apiClient, 'get').mockResolvedValue(session({ receivedChunks: [0] }));
    vi.spyOn(apiClient, 'request').mockImplementation(async (url: string) => {
      const index = Number(url.split('/').pop());
      if (index === 1 && failChunk1) {
        const err = new Error('Không thể kết nối');
        (err as Error & { code: string }).code = 'NETWORK_ERROR';
        throw err;
      }
      sentChunks.push(index);
      return session();
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const { result } = renderHook(() => useAttachmentUpload('/eoffice/newsfeed', 'le1'));
    act(() => {
      result.current.addFiles([new File(['0123456789'], 'clip.mp4', { type: 'video/mp4' })]);
    });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    await waitFor(() => expect(result.current.items[0].status).toBe('paused'));
    expect(result.current.items[0].error).toMatch(/Mất kết nối/);
    expect(sentChunks).toEqual([0]);

    failChunk1 = false;
    act(() => result.current.retry(result.current.items[0].localId));
    await waitFor(() => expect(result.current.items[0].status).toBe('done'));
    expect(sentChunks).toEqual([0, 1, 2]);
    expect(result.current.attachments.map((a) => a.id)).toEqual(['att1']);
    vi.useRealTimers();
  });

  it('tệp sai định dạng bị từ chối ngay, không gọi máy chủ', () => {
    const post = vi.spyOn(apiClient, 'post');
    const { result } = renderHook(() => useAttachmentUpload('/eoffice/newsfeed', 'le1'));
    let rejected: string[] = [];
    act(() => {
      rejected = result.current.addFiles([new File(['x'], 'virus.exe')]);
    });
    expect(rejected).toHaveLength(1);
    expect(result.current.items).toHaveLength(0);
    expect(post).not.toHaveBeenCalled();
  });
});

describe('AttachmentUploader', () => {
  it('hiện tiến độ, lỗi tạm dừng có nút Thử lại, và gỡ tệp', () => {
    const retry = vi.fn();
    const remove = vi.fn();
    render(
      <TooltipProvider>
      <AttachmentUploader
        addFiles={() => []}
        retry={retry}
        remove={remove}
        items={[
          { localId: '1', fileName: 'a.pdf', sizeBytes: 2048, status: 'uploading', progress: 0.5 },
          { localId: '2', fileName: 'clip.mp4', sizeBytes: 4096, status: 'paused', progress: 0.3, error: 'Mất kết nối. Sẽ tải tiếp khi có mạng.' },
        ]}
      />
      </TooltipProvider>,
    );
    expect(screen.getByRole('progressbar', { name: 'Đang tải a.pdf' })).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByText(/Mất kết nối/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(retry).toHaveBeenCalledWith('2');
    fireEvent.click(screen.getByRole('button', { name: 'Gỡ a.pdf' }));
    expect(remove).toHaveBeenCalledWith('1');
  });
});
