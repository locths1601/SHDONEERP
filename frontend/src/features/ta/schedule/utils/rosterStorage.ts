import { ROSTER_MODE_STORAGE_KEY, ROSTER_SUMMARY_COLLAPSED_KEY, type RosterMode } from './rosterOverlay';

/**
 * Bộ nhớ trình duyệt của bảng phân ca (chế độ xem, dòng tổng thu gọn). Mọi hàm nuốt lỗi khi trình duyệt chặn
 * localStorage (chế độ riêng tư, chính sách): đọc coi như chưa nhớ gì, ghi bỏ qua — màn vẫn chạy trong phiên này.
 */

/** Chế độ đã nhớ (chưa kiểm hợp lệ — `resolveRosterMode` kiểm); bị chặn → null. */
export function readStoredRosterMode(): string | null {
  try {
    return window.localStorage.getItem(ROSTER_MODE_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Chế độ vẫn nằm trên URL khi không ghi được, chỉ không được nhớ cho lần sau. */
export function storeRosterMode(mode: RosterMode): void {
  try {
    window.localStorage.setItem(ROSTER_MODE_STORAGE_KEY, mode);
  } catch {
    // Trình duyệt chặn bộ nhớ.
  }
}

/** R9: dòng tổng mở mặc định; bộ nhớ bị chặn → mở. */
export function readRosterSummaryCollapsed(): boolean {
  try {
    return window.localStorage.getItem(ROSTER_SUMMARY_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Không ghi được thì vẫn thu gọn / mở trong phiên này. */
export function storeRosterSummaryCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(ROSTER_SUMMARY_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // Trình duyệt chặn bộ nhớ.
  }
}
