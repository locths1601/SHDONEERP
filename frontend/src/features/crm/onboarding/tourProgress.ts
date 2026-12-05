export const TOUR_STORAGE_PREFIX = 'shd.tour.v1';

export type TourProgressStatus = 'completed' | 'dismissed';

export interface TourProgressRecord {
  version: string;
  status: TourProgressStatus;
  at: string;
}

function resolveStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getTourStorageKey(userId: string, tourKey: string): string {
  return `${TOUR_STORAGE_PREFIX}:${userId}:${tourKey}`;
}

export function readTourProgress(
  userId: string | null | undefined,
  tourKey: string,
  storage?: Storage | null
): TourProgressRecord | null {
  if (!userId || !tourKey) return null;
  const store = resolveStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(getTourStorageKey(userId, tourKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TourProgressRecord> | null;
    if (
      !parsed ||
      typeof parsed.version !== 'string' ||
      !parsed.version.trim() ||
      (parsed.status !== 'completed' && parsed.status !== 'dismissed') ||
      typeof parsed.at !== 'string'
    ) {
      return null;
    }
    return {
      version: parsed.version,
      status: parsed.status,
      at: parsed.at,
    };
  } catch {
    return null;
  }
}

export function writeTourProgress(
  userId: string | null | undefined,
  tourKey: string,
  record: { version: string; status: TourProgressStatus; at?: string },
  storage?: Storage | null
): boolean {
  if (!userId || !tourKey || !record.version.trim()) return false;
  const store = resolveStorage(storage);
  if (!store) return false;
  const payload: TourProgressRecord = {
    version: record.version,
    status: record.status,
    at: record.at ?? new Date().toISOString(),
  };
  try {
    store.setItem(getTourStorageKey(userId, tourKey), JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearTourProgress(
  userId: string | null | undefined,
  tourKey: string,
  storage?: Storage | null
): void {
  if (!userId || !tourKey) return;
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.removeItem(getTourStorageKey(userId, tourKey));
  } catch {
    // Bỏ qua khi trình duyệt chặn storage (private mode)
  }
}

export function hasSeenTourVersion(
  userId: string | null | undefined,
  tourKey: string,
  version: string,
  storage?: Storage | null
): boolean {
  const saved = readTourProgress(userId, tourKey, storage);
  if (!saved) return false;
  return saved.version === version && (saved.status === 'completed' || saved.status === 'dismissed');
}
