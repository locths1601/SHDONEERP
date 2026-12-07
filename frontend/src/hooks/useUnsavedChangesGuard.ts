import { useEffect, useRef } from 'react';

/**
 * Bảo vệ thay đổi chưa lưu khi rời trang (app dùng BrowserRouter nên không có useBlocker):
 * - đóng tab / tải lại → hộp thoại beforeunload của trình duyệt;
 * - bấm link nội bộ (menu, breadcrumb) → chặn ở pha capture và gọi `onBlockedNavigation(href)` để trang hỏi xác nhận.
 * Giới hạn: nút Back của trình duyệt không chặn được.
 */
export const useUnsavedChangesGuard = (isDirty: boolean, onBlockedNavigation: (href: string) => void) => {
  const cb = useRef(onBlockedNavigation);
  cb.current = onBlockedNavigation;

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const href = `${url.pathname}${url.search}${url.hash}`;
      if (href === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
      e.preventDefault();
      e.stopPropagation();
      cb.current(href);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [isDirty]);
};
