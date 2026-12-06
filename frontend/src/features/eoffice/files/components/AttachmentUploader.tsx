import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { RotateCw, Upload, X } from 'lucide-react';
import { IconButton } from '@/components/common';
import { EOFFICE_ACCEPT, formatBytes, kindOf } from '../fileRules';
import type { UploadItem } from '../hooks/useAttachmentUpload';
import { AttachmentIcon } from './AttachmentIcon';

export interface AttachmentUploaderProps {
  items: UploadItem[];
  addFiles: (files: FileList | File[]) => string[];
  retry: (localId: string) => void;
  remove: (localId: string) => void;
  disabled?: boolean;
}

/**
 * Khung tải tệp (BT-F02): kéo thả hoặc chọn nhiều tệp, báo ngay tệp sai định dạng / quá dung lượng, thanh tiến độ từng tệp,
 * mất mạng thì tạm dừng và tải tiếp, nút thử lại và gỡ tệp.
 */
export function AttachmentUploader({ items, addFiles, retry, remove, disabled }: AttachmentUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const add = (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    addFiles(files).forEach((message) => toast.error(message));
  };

  return (
    <div className="space-y-2">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) add(e.dataTransfer.files);
        }}
        title="Ảnh, video (tối đa 500 MB), PDF, Word, Excel, PowerPoint, ZIP (tối đa 20 MB)"
        className={`flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed px-3 py-3 text-[13px] text-muted-foreground transition-colors short:py-2 ${
          dragging ? 'border-primary bg-primary/5 text-primary' : 'hover:border-primary/60 hover:bg-muted/50'
        } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
      >
        <Upload className="h-4 w-4" aria-hidden />
        <span>Kéo thả tệp vào đây hoặc <span className="font-medium text-primary">chọn tệp</span></span>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={EOFFICE_ACCEPT}
          className="hidden"
          aria-label="Chọn tệp đính kèm"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {items.length > 0 && (
        <ul className="space-y-1.5">
          {items.map((item) => {
            const kind = kindOf(item.fileName) ?? 'Other';
            const ext = item.fileName.slice(item.fileName.lastIndexOf('.'));
            const pct = Math.round(item.progress * 100);
            return (
              <li key={item.localId} className="flex min-w-0 items-center gap-2.5 rounded-md border bg-card px-2.5 py-1.5">
                <AttachmentIcon kind={kind} extension={ext} className="h-5 w-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <span className="truncate text-[13px]" title={item.fileName}>{item.fileName}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(item.sizeBytes)}</span>
                  </div>
                  {item.status === 'done' ? null : item.error ? (
                    <p className={`text-xs ${item.status === 'paused' ? 'text-amber-600' : 'text-destructive'}`}>{item.error}</p>
                  ) : (
                    <div
                      className="mt-1 h-1 overflow-hidden rounded-full bg-muted"
                      role="progressbar"
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Đang tải ${item.fileName}`}
                    >
                      <div className="h-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
                    </div>
                  )}
                </div>
                {(item.status === 'error' || item.status === 'paused') && (
                  <IconButton icon={RotateCw} label="Thử lại" size="xs" onClick={() => retry(item.localId)} />
                )}
                <IconButton icon={X} label={`Gỡ ${item.fileName}`} size="xs" onClick={() => remove(item.localId)} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
