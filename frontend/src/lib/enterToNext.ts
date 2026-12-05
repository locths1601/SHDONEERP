import type React from 'react';

/**
 * HRM-EMP-001 UX-06 — "Enter sang ô kế tiếp".
 * Gắn vào khung chứa form: `<div onKeyDown={enterToNext}>`. Enter trong một ô nhập (không phải ô nhiều dòng)
 * thì chuyển sang ô / nút chọn kế tiếp trong khung. Không đụng tới:
 * - ô nhiều dòng (Enter = xuống dòng), checkbox / radio / nút bấm;
 * - ô tìm trong danh sách xổ xuống đang mở (Enter = chọn dòng) — ô đó nằm ngoài khung (portal);
 * - vùng có `data-enter-stop` (vd. ô cuối của form muốn Enter = Lưu).
 * Shift/Ctrl/Alt + Enter giữ nguyên hành vi mặc định.
 */
const FOCUSABLE =
  'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([disabled]):not([readonly]),' +
  'select:not([disabled]), textarea:not([disabled]), button[aria-haspopup]:not([disabled])';

function isVisible(el: HTMLElement): boolean {
  if (el.tabIndex < 0) return false;
  if (el.closest('[aria-hidden="true"], [inert]')) return false;
  // jsdom không tính layout — chỉ loại phần tử bị ẩn bằng style
  const style = typeof window !== 'undefined' ? window.getComputedStyle(el) : null;
  return !style || (style.display !== 'none' && style.visibility !== 'hidden');
}

export function enterToNext(e: React.KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
  if ((e.nativeEvent as KeyboardEvent).isComposing) return;
  const target = e.target as HTMLElement;
  const root = e.currentTarget as HTMLElement;
  if (!root.contains(target)) return; // ô tìm của danh sách xổ xuống (portal)
  if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLSelectElement)) return;
  if (target instanceof HTMLInputElement && ['checkbox', 'radio', 'submit', 'button', 'file'].includes(target.type)) return;
  if (target.getAttribute('aria-expanded') === 'true' || target.closest('[data-enter-stop]')) return;

  const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isVisible);
  const index = items.indexOf(target);
  if (index < 0) return;
  e.preventDefault();
  const next = items[index + 1];
  if (!next) return;
  next.focus();
  if (next instanceof HTMLInputElement && typeof next.select === 'function' && next.type !== 'date') next.select();
}
