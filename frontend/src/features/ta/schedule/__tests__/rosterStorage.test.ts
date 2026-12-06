import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROSTER_MODE_STORAGE_KEY, ROSTER_SUMMARY_COLLAPSED_KEY } from '../utils/rosterOverlay';
import { readRosterSummaryCollapsed, readStoredRosterMode, storeRosterMode, storeRosterSummaryCollapsed } from '../utils/rosterStorage';

describe('rosterStorage — bộ nhớ trình duyệt của bảng phân ca', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('đọc / ghi chế độ và trạng thái thu gọn', () => {
    expect(readStoredRosterMode()).toBeNull();
    storeRosterMode('ot');
    expect(window.localStorage.getItem(ROSTER_MODE_STORAGE_KEY)).toBe('ot');
    expect(readStoredRosterMode()).toBe('ot');

    expect(readRosterSummaryCollapsed()).toBe(false);
    storeRosterSummaryCollapsed(true);
    expect(window.localStorage.getItem(ROSTER_SUMMARY_COLLAPSED_KEY)).toBe('1');
    expect(readRosterSummaryCollapsed()).toBe(true);
  });

  it('trình duyệt chặn bộ nhớ: đọc trả null / mở, ghi không ném lỗi (QA #8)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(readStoredRosterMode()).toBeNull();
    expect(readRosterSummaryCollapsed()).toBe(false);
    expect(() => storeRosterMode('hours')).not.toThrow();
    expect(() => storeRosterSummaryCollapsed(true)).not.toThrow();
  });
});
