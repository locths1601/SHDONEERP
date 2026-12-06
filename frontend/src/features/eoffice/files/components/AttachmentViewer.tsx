import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Loader2, Minus, Plus, Scan, X } from 'lucide-react';
import { IconButton } from '@/components/common';
import * as Dialog from '@radix-ui/react-dialog';
import { eofficeMediaUrl } from '../eofficeFileService';
import { formatBytes } from '../fileRules';
import type { EOfficeAttachment, EOfficeMediaToken } from '../types';
import { AttachmentIcon } from './AttachmentIcon';

export type ViewMode = 'image' | 'video' | 'pdf' | 'pending' | 'failed' | 'download';

export interface ViewSource {
  mode: ViewMode;
  url?: string;
  poster?: string;
}

const BROWSER_VIDEO = new Set(['.mp4', '.webm']);
const BROWSER_IMAGE = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

/**
 * Chọn cách xem một tệp (BT-V01..V05): ảnh/video/PDF trình duyệt xem được thì mở bản gốc; Office, video lạ, HEIC
 * thì mở bản xem máy chủ đã chuyển đổi; đang chuyển đổi thì báo "Đang xử lý"; lỗi hoặc định dạng khác thì cho tải về.
 */
export function resolveViewSource(a: EOfficeAttachment, token: EOfficeMediaToken | undefined): ViewSource {
  if (!token) return { mode: 'pending' };
  const ext = a.extension.toLowerCase();
  const original = eofficeMediaUrl(token.token, 'Original');
  const preview = token.hasPreview ? eofficeMediaUrl(token.token, 'Preview') : undefined;
  const poster = token.hasPoster ? eofficeMediaUrl(token.token, 'Poster') : undefined;
  const waiting: ViewSource | null =
    token.previewStatus === 'Pending' || token.previewStatus === 'Processing' ? { mode: 'pending' } : null;

  switch (a.kind) {
    case 'Image':
      if (BROWSER_IMAGE.has(ext)) return { mode: 'image', url: original };
      return preview ? { mode: 'image', url: preview } : waiting ?? { mode: 'failed' };
    case 'Video':
      if (BROWSER_VIDEO.has(ext)) return { mode: 'video', url: original, poster };
      return preview ? { mode: 'video', url: preview, poster } : waiting ?? { mode: 'failed' };
    case 'Pdf':
      return { mode: 'pdf', url: original };
    case 'Office':
      return preview ? { mode: 'pdf', url: preview } : waiting ?? { mode: 'failed' };
    default:
      return { mode: 'download' };
  }
}

const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3];

function ImageView({ url, alt }: { url: string; alt: string }) {
  const [zoom, setZoom] = useState<number | null>(null);
  const index = zoom === null ? -1 : ZOOMS.indexOf(zoom);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 overflow-auto">
        <img
          src={url}
          alt={alt}
          onDoubleClick={() => setZoom(zoom === null ? 2 : null)}
          className={zoom === null ? 'm-auto max-h-full max-w-full object-contain' : 'm-auto max-w-none'}
          style={zoom === null ? undefined : { width: `${zoom * 100}%` }}
        />
      </div>
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-md bg-black/60 p-1 text-white">
        <IconButton icon={Minus} label="Thu nhỏ" size="sm" className="text-white hover:bg-white/20"
          disabled={index === 0} onClick={() => setZoom(ZOOMS[Math.max(0, index < 0 ? 1 : index - 1)])} />
        <IconButton icon={Scan} label="Vừa khung" size="sm" className="text-white hover:bg-white/20" onClick={() => setZoom(null)} />
        <IconButton icon={Plus} label="Phóng to" size="sm" className="text-white hover:bg-white/20"
          disabled={index === ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, index < 0 ? 3 : index + 1)])} />
      </div>
    </div>
  );
}

function Message({ attachment, title, detail, busy }: { attachment: EOfficeAttachment; title: string; detail?: string; busy?: boolean }) {
  return (
    <div className="m-auto flex max-w-sm flex-col items-center gap-3 p-6 text-center text-white">
      {busy ? <Loader2 className="h-10 w-10 animate-spin" aria-hidden /> : <AttachmentIcon kind={attachment.kind} extension={attachment.extension} className="h-12 w-12" />}
      <p className="text-sm font-medium">{title}</p>
      {detail && <p className="text-xs text-white/70">{detail}</p>}
    </div>
  );
}

export interface AttachmentViewerProps {
  attachments: EOfficeAttachment[];
  tokens: Map<string, EOfficeMediaToken>;
  index: number | null;
  onIndexChange: (index: number | null) => void;
  /** BT-V06: tắt nút tải về theo bài. Không chặn được 100% việc lưu tệp. */
  allowDownload?: boolean;
}

/**
 * Xem tệp đính kèm toàn màn hình, lướt qua lại bằng nút hoặc phím ←/→ (BT-V01..V05). Video phát dần theo HTTP Range,
 * PDF và tệp Office (qua bản PDF) mở bằng trình xem PDF của trình duyệt: lật trang, phóng to, tìm chữ.
 */
export function AttachmentViewer({ attachments, tokens, index, onIndexChange, allowDownload = true }: AttachmentViewerProps) {
  const open = index !== null && index >= 0 && index < attachments.length;
  const current = open ? attachments[index] : null;
  const token = current ? tokens.get(current.id) : undefined;
  const source = current ? resolveViewSource(current, token) : null;

  const go = useCallback(
    (delta: number) => {
      if (index === null || attachments.length < 2) return;
      onIndexChange((index + delta + attachments.length) % attachments.length);
    },
    [attachments.length, index, onIndexChange],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, open]);

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onIndexChange(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/85" />
        <Dialog.Content
          className="fixed inset-0 z-[61] flex flex-col outline-none"
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          {current && source && (
            <>
              <div className="flex h-12 shrink-0 items-center gap-2 px-3 text-white short:h-10">
                <AttachmentIcon kind={current.kind} extension={current.extension} />
                <Dialog.Title className="min-w-0 flex-1 truncate text-sm font-medium" title={current.fileName}>
                  {current.fileName}
                  <span className="ml-2 text-xs font-normal text-white/60">
                    {formatBytes(current.sizeBytes)}
                    {attachments.length > 1 && ` · ${index! + 1}/${attachments.length}`}
                  </span>
                </Dialog.Title>
                {allowDownload && token && (
                  <a
                    href={eofficeMediaUrl(token.token, 'Original', true)}
                    className="inline-flex h-[30px] items-center gap-1.5 rounded-md px-2 text-[13px] text-white hover:bg-white/15"
                    aria-label={`Tải về ${current.fileName}`}
                  >
                    <Download className="h-4 w-4" aria-hidden />
                    <span className="hidden sm:inline">Tải về</span>
                  </a>
                )}
                <Dialog.Close asChild>
                  <IconButton icon={X} label="Đóng" className="text-white hover:bg-white/15" />
                </Dialog.Close>
              </div>

              <div className="relative flex min-h-0 flex-1">
                {source.mode === 'image' && <ImageView key={source.url} url={source.url!} alt={current.fileName} />}
                {source.mode === 'video' && (
                  <video
                    key={source.url}
                    src={source.url}
                    poster={source.poster}
                    controls
                    preload="metadata"
                    controlsList={allowDownload ? undefined : 'nodownload'}
                    className="m-auto max-h-full max-w-full bg-black"
                  />
                )}
                {source.mode === 'pdf' && (
                  <iframe key={source.url} src={source.url} title={current.fileName} className="h-full w-full border-0 bg-white" />
                )}
                {source.mode === 'pending' && (
                  <Message attachment={current} busy title="Đang xử lý bản xem trực tiếp…" detail="Tệp sẽ tự hiện khi xử lý xong." />
                )}
                {source.mode === 'failed' && (
                  <Message attachment={current} title="Không xem trực tiếp được tệp này."
                    detail={allowDownload ? 'Bạn vẫn có thể tải tệp về để xem.' : undefined} />
                )}
                {source.mode === 'download' && (
                  <Message attachment={current} title="Định dạng này không xem trực tiếp được."
                    detail={allowDownload ? 'Bấm "Tải về" để mở bằng ứng dụng trên máy.' : undefined} />
                )}

                {attachments.length > 1 && (
                  <>
                    <IconButton icon={ChevronLeft} label="Tệp trước" onClick={() => go(-1)}
                      className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/40 text-white hover:bg-black/60" />
                    <IconButton icon={ChevronRight} label="Tệp sau" onClick={() => go(1)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/40 text-white hover:bg-black/60" />
                  </>
                )}
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
