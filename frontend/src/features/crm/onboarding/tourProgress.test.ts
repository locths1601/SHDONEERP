import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearTourProgress,
  getTourStorageKey,
  hasSeenTourVersion,
  readTourProgress,
  writeTourProgress,
} from './tourProgress';

describe('tourProgress', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('uses the shd.tour.v1:{userId}:{tourKey} storage key format', () => {
    expect(getTourStorageKey('u-42', 'crm.overview')).toBe('shd.tour.v1:u-42:crm.overview');
  });

  it('persists completed and dismissed records per user and checks version', () => {
    expect(hasSeenTourVersion('u-1', 'crm.overview', '1.0.0')).toBe(false);

    const ok = writeTourProgress('u-1', 'crm.overview', {
      version: '1.0.0',
      status: 'completed',
      at: '2026-12-01T10:00:00.000Z',
    });
    expect(ok).toBe(true);

    expect(readTourProgress('u-1', 'crm.overview')).toEqual({
      version: '1.0.0',
      status: 'completed',
      at: '2026-12-01T10:00:00.000Z',
    });
    expect(hasSeenTourVersion('u-1', 'crm.overview', '1.0.0')).toBe(true);
    // Tăng version → tour hiện lại cho mọi người
    expect(hasSeenTourVersion('u-1', 'crm.overview', '1.1.0')).toBe(false);
    // Người dùng khác không bị ảnh hưởng
    expect(hasSeenTourVersion('u-2', 'crm.overview', '1.0.0')).toBe(false);

    writeTourProgress('u-2', 'crm.overview', { version: '1.0.0', status: 'dismissed' });
    expect(hasSeenTourVersion('u-2', 'crm.overview', '1.0.0')).toBe(true);

    clearTourProgress('u-1', 'crm.overview');
    expect(hasSeenTourVersion('u-1', 'crm.overview', '1.0.0')).toBe(false);
  });

  it('handles corrupted JSON and private-mode storage exceptions safely', () => {
    window.localStorage.setItem(getTourStorageKey('u-1', 'crm.overview'), '{broken-json');
    expect(readTourProgress('u-1', 'crm.overview')).toBeNull();
    expect(hasSeenTourVersion('u-1', 'crm.overview', '1.0.0')).toBe(false);

    window.localStorage.setItem(
      getTourStorageKey('u-1', 'crm.leads.list'),
      JSON.stringify({ version: '1.0.0', status: 'unknown', at: '2026-12-01' })
    );
    expect(readTourProgress('u-1', 'crm.leads.list')).toBeNull();

    const blockedStorage = {
      length: 0,
      clear: () => {
        throw new Error('SecurityError');
      },
      getItem: () => {
        throw new Error('SecurityError');
      },
      key: () => null,
      removeItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    } satisfies Storage;

    expect(readTourProgress('u-1', 'crm.overview', blockedStorage)).toBeNull();
    expect(writeTourProgress('u-1', 'crm.overview', { version: '1.0.0', status: 'dismissed' }, blockedStorage)).toBe(false);
    expect(() => clearTourProgress('u-1', 'crm.overview', blockedStorage)).not.toThrow();
  });
});
