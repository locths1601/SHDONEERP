import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { eofficeFileService } from '../eofficeFileService';
import { validateFile } from '../fileRules';
import type { EOfficeAttachment } from '../types';

export type UploadItemStatus = 'uploading' | 'paused' | 'error' | 'done';

export interface UploadItem {
  localId: string;
  fileName: string;
  sizeBytes: number;
  status: UploadItemStatus;
  /** 0..1 theo số phần đã nhận. */
  progress: number;
  error?: string;
  attachment?: EOfficeAttachment;
}

interface InternalItem extends UploadItem {
  file: File;
  uploadId?: string;
}

const CHUNK_RETRIES = 3;

function isNetworkError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === 'NETWORK_ERROR' || (err instanceof TypeError);
}

function messageOf(err: unknown): string {
  return err instanceof Error && err.message ? err.message : 'Không tải được tệp.';
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Tải nhiều tệp theo từng phần (BT-F02): báo lỗi định dạng/dung lượng trước khi gửi, hiện tiến độ, mất mạng thì tạm dừng và
 * tự tải tiếp khi có mạng lại (hoặc bấm "Thử lại") — chỉ gửi các phần máy chủ chưa nhận.
 */
export function useAttachmentUpload(basePath: string, legalEntityId: string | null | undefined) {
  const api = useMemo(() => eofficeFileService(basePath), [basePath]);
  const [items, setItems] = useState<InternalItem[]>([]);
  const itemsRef = useRef<InternalItem[]>([]);
  itemsRef.current = items;
  const cancelledRef = useRef(new Set<string>());

  const patch = useCallback((localId: string, change: Partial<InternalItem>) => {
    setItems((prev) => prev.map((it) => (it.localId === localId ? { ...it, ...change } : it)));
  }, []);

  const run = useCallback(
    async (item: InternalItem) => {
      const cancelled = () => cancelledRef.current.has(item.localId);
      try {
        let uploadId = item.uploadId;
        let session = uploadId ? await api.getUpload(uploadId) : null;
        if (!session || session.status !== 'Open') {
          if (!legalEntityId) throw new Error('Chưa xác định pháp nhân để tải tệp.');
          session = await api.createUpload({ legalEntityId, fileName: item.file.name, sizeBytes: item.file.size });
          uploadId = session.uploadId;
          patch(item.localId, { uploadId });
        }

        const received = new Set(session.receivedChunks);
        patch(item.localId, { status: 'uploading', error: undefined, progress: received.size / session.totalChunks });

        for (let index = 0; index < session.totalChunks; index++) {
          if (received.has(index)) continue;
          if (cancelled()) return;
          const start = index * session.chunkSizeBytes;
          const chunk = item.file.slice(start, Math.min(start + session.chunkSizeBytes, item.file.size));
          for (let attempt = 1; ; attempt++) {
            try {
              await api.uploadChunk(uploadId!, index, chunk);
              break;
            } catch (err) {
              if (!isNetworkError(err) || attempt >= CHUNK_RETRIES) throw err;
              await sleep(500 * 2 ** attempt);
            }
          }
          received.add(index);
          patch(item.localId, { progress: received.size / session.totalChunks });
        }

        if (cancelled()) return;
        const attachment = await api.completeUpload(uploadId!);
        patch(item.localId, { status: 'done', progress: 1, attachment });
      } catch (err) {
        if (cancelled()) return;
        patch(item.localId, isNetworkError(err)
          ? { status: 'paused', error: 'Mất kết nối. Sẽ tải tiếp khi có mạng.' }
          : { status: 'error', error: messageOf(err) });
      }
    },
    [api, legalEntityId, patch],
  );

  /** Thêm tệp; trả danh sách lỗi của tệp bị từ chối ngay (định dạng, dung lượng). */
  const addFiles = useCallback(
    (files: FileList | File[]): string[] => {
      const rejected: string[] = [];
      const accepted: InternalItem[] = [];
      Array.from(files).forEach((file) => {
        const error = validateFile(file);
        if (error) {
          rejected.push(error);
          return;
        }
        accepted.push({
          localId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file,
          fileName: file.name,
          sizeBytes: file.size,
          status: 'uploading',
          progress: 0,
        });
      });
      if (accepted.length) {
        setItems((prev) => [...prev, ...accepted]);
        accepted.forEach((it) => void run(it));
      }
      return rejected;
    },
    [run],
  );

  const retry = useCallback(
    (localId: string) => {
      const item = itemsRef.current.find((x) => x.localId === localId);
      if (item && item.status !== 'done' && item.status !== 'uploading') void run(item);
    },
    [run],
  );

  const remove = useCallback(
    (localId: string) => {
      const item = itemsRef.current.find((x) => x.localId === localId);
      if (!item) return;
      if (item.uploadId && item.status !== 'done') void api.cancelUpload(item.uploadId).catch(() => undefined);
      cancelledRef.current.add(localId);
      setItems((prev) => prev.filter((x) => x.localId !== localId));
    },
    [api],
  );

  const reset = useCallback(() => {
    itemsRef.current.forEach((x) => cancelledRef.current.add(x.localId));
    setItems([]);
  }, []);

  // Có mạng lại: tải tiếp các tệp đang tạm dừng.
  useEffect(() => {
    const resume = () => itemsRef.current.filter((x) => x.status === 'paused').forEach((x) => void run(x));
    window.addEventListener('online', resume);
    return () => window.removeEventListener('online', resume);
  }, [run]);

  const publicItems: UploadItem[] = items.map(({ localId, fileName, sizeBytes, status, progress, error, attachment }) => ({
    localId, fileName, sizeBytes, status, progress, error, attachment,
  }));

  return {
    items: publicItems,
    addFiles,
    retry,
    remove,
    reset,
    isUploading: items.some((x) => x.status === 'uploading'),
    hasPending: items.some((x) => x.status !== 'done'),
    attachments: items.filter((x) => x.status === 'done' && x.attachment).map((x) => x.attachment!),
  };
}
