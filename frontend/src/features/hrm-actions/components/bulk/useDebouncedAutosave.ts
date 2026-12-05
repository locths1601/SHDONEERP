import { useCallback, useEffect, useRef, useState } from 'react';

export type AutosaveStatus = 'idle' | 'scheduled' | 'saving' | 'saved' | 'error';

interface Options {
  /** Ảnh chụp dữ liệu đã tuần tự hoá — đổi chuỗi = có thay đổi. */
  snapshot: string;
  /** Chỉ tự lưu khi bật (vd. bước 1 hợp lệ và API nháp có sẵn). */
  enabled: boolean;
  delayMs?: number;
  save: (snapshot: string) => Promise<void>;
}

/**
 * Tự lưu có debounce: mỗi lần `snapshot` đổi thì hẹn lưu sau `delayMs`; đổi tiếp thì hẹn lại.
 * Đang lưu mà có thay đổi mới → lưu tiếp ngay sau khi xong. Lỗi không tự thử lại (chờ thay đổi kế tiếp / lưu tay).
 */
export function useDebouncedAutosave({ snapshot, enabled, delayMs = 2000, save }: Options) {
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot);

  const savedRef = useRef(snapshot);
  const latestRef = useRef(snapshot);
  const saveRef = useRef(save);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef<Promise<void> | null>(null);
  latestRef.current = snapshot;
  saveRef.current = save;

  const run = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current);
    if (inFlight.current) {
      await inFlight.current;
    }
    const snap = latestRef.current;
    if (snap === savedRef.current) {
      setStatus((s) => (s === 'scheduled' ? 'saved' : s));
      return;
    }
    setStatus('saving');
    const p = (async () => {
      try {
        await saveRef.current(snap);
        savedRef.current = snap;
        setSavedSnapshot(snap);
        setLastSavedAt(new Date());
        setError(null);
        setStatus('saved');
      } catch (err) {
        setError(err);
        setStatus('error');
        throw err;
      }
    })();
    inFlight.current = p;
    try {
      await p;
    } finally {
      inFlight.current = null;
    }
  }, []);

  useEffect(() => {
    if (!enabled || snapshot === savedRef.current) return undefined;
    setStatus((s) => (s === 'saving' ? s : 'scheduled'));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      run().catch(() => undefined);
    }, delayMs);
    return () => clearTimeout(timer.current);
  }, [snapshot, enabled, delayMs, run]);

  useEffect(() => () => clearTimeout(timer.current), []);

  /** Lưu ngay (nút "Lưu nháp", đóng drawer). Ném lỗi nếu lưu hỏng. */
  const flush = useCallback(() => run(), [run]);

  /** Đặt mốc "đã lưu" (mở drawer mới / khôi phục nháp) mà không gọi API. */
  const markSaved = useCallback((snap: string, at: Date | null = null) => {
    clearTimeout(timer.current);
    savedRef.current = snap;
    setSavedSnapshot(snap);
    setLastSavedAt(at);
    setError(null);
    setStatus(at ? 'saved' : 'idle');
  }, []);

  return {
    status,
    error,
    lastSavedAt,
    /** Có thay đổi chưa lưu so với mốc đã lưu gần nhất. */
    isDirty: snapshot !== savedSnapshot,
    flush,
    markSaved,
  };
}
