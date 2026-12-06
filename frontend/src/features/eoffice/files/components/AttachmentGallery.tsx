import { useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { useMediaTokens } from '../hooks/useMediaTokens';
import { formatBytes } from '../fileRules';
import { eofficeMediaUrl } from '../eofficeFileService';
import type { EOfficeAttachment } from '../types';
import { AttachmentIcon } from './AttachmentIcon';
import { AttachmentViewer, resolveViewSource } from './AttachmentViewer';

export interface AttachmentGalleryProps {
  basePath: string;
  attachments: EOfficeAttachment[];
  allowDownload?: boolean;
}

const MAX_TILES = 4;

/**
 * Tệp đính kèm trong bài (BT-V01..V05): ảnh và video thành lưới ô (tối đa 4, ô cuối "+N"), tài liệu thành danh sách thẻ.
 * Bấm vào mở trình xem toàn màn hình, lướt qua mọi tệp của bài.
 */
export function AttachmentGallery({ basePath, attachments, allowDownload = true }: AttachmentGalleryProps) {
  const sorted = [...attachments].sort((a, b) => a.sortOrder - b.sortOrder);
  const { byId, isLoading } = useMediaTokens(basePath, sorted.map((a) => a.id));
  const [viewing, setViewing] = useState<number | null>(null);

  const media = sorted.filter((a) => a.kind === 'Image' || a.kind === 'Video');
  const files = sorted.filter((a) => a.kind !== 'Image' && a.kind !== 'Video');
  const tiles = media.slice(0, MAX_TILES);
  const hidden = media.length - tiles.length;
  const indexOf = (a: EOfficeAttachment) => sorted.indexOf(a);

  if (sorted.length === 0) return null;

  return (
    <div className="space-y-2">
      {tiles.length > 0 && (
        <div className={`grid gap-1 overflow-hidden rounded-md ${tiles.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {tiles.map((a, i) => {
            const source = resolveViewSource(a, byId.get(a.id));
            const token = byId.get(a.id);
            const thumb = a.kind === 'Image' ? (source.mode === 'image' ? source.url : undefined)
              : token?.hasPoster ? eofficeMediaUrl(token.token, 'Poster') : undefined;
            const last = i === tiles.length - 1 && hidden > 0;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setViewing(indexOf(a))}
                aria-label={`Xem ${a.fileName}`}
                className={`relative flex items-center justify-center overflow-hidden bg-muted ${
                  tiles.length === 1 ? 'max-h-[480px] min-h-[200px] short:max-h-[360px]' : 'aspect-[4/3]'
                } ${tiles.length === 3 && i === 0 ? 'row-span-2 aspect-auto' : ''}`}
              >
                {thumb ? (
                  <img src={thumb} alt="" loading="lazy" className={tiles.length === 1 ? 'max-h-[480px] w-full object-contain short:max-h-[360px]' : 'h-full w-full object-cover'} />
                ) : isLoading || source.mode === 'pending' ? (
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
                ) : (
                  <AttachmentIcon kind={a.kind} extension={a.extension} className="h-10 w-10" />
                )}
                {a.kind === 'Video' && (
                  <span className="absolute inset-0 m-auto flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white">
                    <Play className="h-6 w-6 translate-x-0.5" aria-hidden />
                  </span>
                )}
                {last && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-2xl font-semibold text-white">+{hidden}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {files.length > 0 && (
        <ul className="space-y-1.5">
          {files.map((a) => {
            const status = byId.get(a.id)?.previewStatus ?? a.previewStatus;
            return (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => setViewing(indexOf(a))}
                  className="flex w-full min-w-0 items-center gap-3 rounded-md border bg-card px-3 py-2 text-left hover:bg-muted/60"
                >
                  <AttachmentIcon kind={a.kind} extension={a.extension} className="h-6 w-6 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium" title={a.fileName}>{a.fileName}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatBytes(a.sizeBytes)}
                      {(status === 'Pending' || status === 'Processing') && ' · Đang xử lý bản xem'}
                      {status === 'Failed' && ' · Không xem trực tiếp được'}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <AttachmentViewer attachments={sorted} tokens={byId} index={viewing} onIndexChange={setViewing} allowDownload={allowDownload} />
    </div>
  );
}
