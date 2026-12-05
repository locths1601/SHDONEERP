import { useEffect } from 'react';

/**
 * Đưa con trỏ vào ô nhập đầu tiên khi ngăn kéo mở (SideDrawer mặc định focus nút ở header).
 * `selector` là CSS selector của ô cần focus; đổi `resetKey` (vd. id bản ghi) để focus lại khi nạp bản ghi khác.
 */
export function useDrawerInitialFocus(isOpen: boolean, selector: string, resetKey?: unknown): void {
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    // Chờ ngăn kéo dựng xong + Radix đặt focus mặc định rồi mới chuyển focus.
    const timer = window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(selector);
      if (el && !el.hasAttribute('disabled')) el.focus({ preventScroll: true });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isOpen, selector, resetKey]);
}
