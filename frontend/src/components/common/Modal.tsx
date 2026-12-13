import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { IconButton } from '@/components/common/IconButton';
import { ConfirmDialog } from './ConfirmDialog';

type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | 'full';

/** Bộ đếm khóa cuộn nền cho các Modal lồng nhau (đóng modal con không mở khóa cuộn của modal cha). */
let openModalLockCount = 0;

/** Ngăn xếp các khung dialog của Modal đang mở — chỉ lớp trên cùng giữ focus (Tab) và nhận Esc. */
const openModalStack: HTMLElement[] = [];

/**
 * Esc mà một lớp Radix bên ngoài (SideDrawer) đã chặn để nhường cho Modal nằm bên trong nó: Modal vẫn xử lý dù
 * `defaultPrevented`. Radix nghe Esc ở pha capture nên chạy trước Modal; chặn là cách duy nhất để nó không tự đóng.
 */
const escapeDeferredToModal = new WeakSet<Event>();

/**
 * Gọi từ `onEscapeKeyDown` của lớp Radix chứa Modal (SideDrawer): nếu Modal trên cùng nằm trong `container`, chặn lớp
 * đó đóng và để Modal nhận Esc. Trả `true` khi đã nhường.
 */
export function deferEscapeToModal(event: KeyboardEvent, container: HTMLElement | null): boolean {
  const top = getTopModal();
  if (!top || !container || !container.contains(top)) return false;
  event.preventDefault();
  escapeDeferredToModal.add(event);
  return true;
}

/** Modal trên cùng: mở sau cùng; nếu một Modal nằm lồng trong DOM của Modal khác thì Modal con ở trên. */
function getTopModal(): HTMLElement | undefined {
  let top = openModalStack[openModalStack.length - 1];
  if (!top) return undefined;
  let changed = true;
  while (changed) {
    changed = false;
    for (const el of openModalStack) {
      if (el !== top && top.contains(el)) {
        top = el;
        changed = true;
      }
    }
  }
  return top;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'audio[controls]',
  'video[controls]',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(',');

function getTabbable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.tabIndex < 0) return false;
    if (el.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
    const withVisibility = el as HTMLElement & { checkVisibility?: (opts?: object) => boolean };
    if (typeof withVisibility.checkVisibility === 'function') {
      return withVisibility.checkVisibility({ visibilityProperty: true });
    }
    return true;
  });
}

/** Focus đang nằm trong một lớp dialog khác không phải Modal (vd. ConfirmDialog của Radix) — không can thiệp. */
function isInForeignDialog(el: Element | null): boolean {
  if (!el) return false;
  const layer = el.closest('[role="dialog"],[role="alertdialog"]');
  return !!layer && !openModalStack.includes(layer as HTMLElement);
}

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string | React.ReactNode;
  description?: string;
  size?: ModalSize;
  /** Tên cũ của `size` (`'sm' | 'md' | 'lg' | 'xl' | '2xl'`) hoặc lớp `max-w-*` tuỳ ý. */
  maxWidth?: ModalSize | string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  zIndex?: string;
  contentClassName?: string;
  headerActions?: React.ReactNode;
  /** Cảnh báo xác nhận trước khi đóng nếu biểu mẫu có dữ liệu đang nhập dở. */
  isDirty?: boolean;
  dirtyConfirmMessage?: string;
  /**
   * Render vào document.body. Bật khi modal mở từ trong vùng có transform/filter (vd. tab trang chi tiết
   * dự án) — nếu không, `fixed` bị giới hạn trong vùng đó. Không bật cho modal mở từ bên trong một
   * Radix Dialog/Sheet (khóa focus của nó sẽ chặn ô nhập trong modal nằm ngoài).
   */
  portal?: boolean;
}

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  size = 'md',
  maxWidth,
  children,
  footer,
  zIndex = 'z-50',
  contentClassName = 'p-4 sm:p-6 short:p-4',
  headerActions,
  isDirty = false,
  dirtyConfirmMessage = 'Bạn có thay đổi chưa lưu. Nếu đóng ngay, các thông tin vừa nhập sẽ bị mất.',
  portal = false,
}: ModalProps) {
  const titleId = useId();
  const descId = useId();
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  /** Phần tử đang focus trước khi mở — trả focus về khi đóng. Lấy lúc render để đi trước autoFocus của con. */
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  if (isOpen && restoreFocusRef.current === null && typeof document !== 'undefined') {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      !(dialogRef.current && dialogRef.current.contains(active))
    ) {
      restoreFocusRef.current = active;
    }
  }

  // Focus vào dialog khi mở, giữ Tab/Shift+Tab trong Modal trên cùng, trả focus khi đóng.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    openModalStack.push(dialog);

    if (!dialog.contains(document.activeElement)) {
      dialog.focus({ preventScroll: true });
    }

    const handleTab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.defaultPrevented || getTopModal() !== dialog) return;
      const active = document.activeElement;
      const focusIsOutside = !active || active === document.body || !dialog.contains(active);
      // Focus ở lớp khác chồng lên (ConfirmDialog, popover Radix…) — để lớp đó tự xử lý.
      if (focusIsOutside && active && active !== document.body) return;

      const tabbable = getTabbable(dialog);
      if (tabbable.length === 0) {
        e.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
      }
      const first = tabbable[0];
      const last = tabbable[tabbable.length - 1];
      if (focusIsOutside) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && (active === first || active === dialog)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleTab);

    return () => {
      document.removeEventListener('keydown', handleTab);
      const idx = openModalStack.lastIndexOf(dialog);
      if (idx !== -1) openModalStack.splice(idx, 1);

      const target = restoreFocusRef.current;
      restoreFocusRef.current = null;
      const active = document.activeElement;
      // Chỉ trả focus khi focus còn trong modal này / đã rơi về body / nằm ở lớp xác nhận đang đóng cùng;
      // nếu onClose đã chủ động chuyển focus sang chỗ khác thì giữ nguyên.
      const shouldRestore =
        !active || active === document.body || dialog.contains(active) || isInForeignDialog(active);
      if (target && target.isConnected && shouldRestore) {
        target.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  const requestClose = React.useCallback(() => {
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  }, [isDirty, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setConfirmDiscardOpen(false);
      return;
    }
    openModalLockCount += 1;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      // Esc already handled by a nested layer (popover, confirm dialog, editor menu) must not also close the modal
      // Modal chồng nhau: chỉ Modal trên cùng đóng theo Esc.
      if (e.key === 'Escape' && (!e.defaultPrevented || escapeDeferredToModal.has(e)) && !confirmDiscardOpen) {
        if (dialogRef.current && getTopModal() !== dialogRef.current) return;
        e.preventDefault();
        requestClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      openModalLockCount = Math.max(0, openModalLockCount - 1);
      if (openModalLockCount === 0) {
        document.body.style.overflow = '';
      }
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, requestClose, confirmDiscardOpen]);

  if (!isOpen) return null;

  const sizeClasses: Record<ModalSize, string> = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    '2xl': 'max-w-6xl',
    '3xl': 'max-w-7xl',
    '4xl': 'max-w-[92vw]',
    full: 'max-w-[96vw]',
  };

  const content = (
    <>
      <div className={`fixed inset-0 ${zIndex} flex items-center justify-center p-2 sm:p-4`}>
        {/* Backdrop */}
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
          onClick={requestClose}
          aria-hidden="true"
        />

        {/* Modal Dialog */}
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descId : undefined}
          tabIndex={-1}
          className={`
            relative w-full outline-none ${maxWidth ? (sizeClasses as Record<string, string>)[maxWidth] ?? maxWidth : sizeClasses[size]}
            bg-white dark:bg-slate-900
            border border-slate-200 dark:border-slate-800
            rounded-xl shadow-2xl overflow-hidden
            flex flex-col max-h-[92dvh] sm:max-h-[90dvh] short:max-h-[96dvh] z-10
            animate-in fade-in zoom-in-95 duration-150 overscroll-contain
          `}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 short:py-2.5 border-b border-slate-100 dark:border-slate-800 shrink-0">
            {/* Rule 25 mục 6: mô tả không thành dòng chữ — tooltip khi trỏ vào tiêu đề, trình đọc màn hình vẫn đọc (sr-only). */}
            <div className="relative min-w-0 pr-3" title={description || undefined}>
              {typeof title === 'string' ? (
                <h2 id={titleId} className="text-base sm:text-lg short:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {title}
                </h2>
              ) : (
                <div id={titleId}>{title}</div>
              )}
              {description && (
                <p id={descId} className="sr-only">
                  {description}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {headerActions}
              <IconButton
                icon={<X className="w-4 h-4 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200" />}
                label="Đóng (Esc)"
                variant="ghost"
                size="sm"
                onClick={requestClose}
              />
            </div>
          </div>

          {/* Body */}
          <div className={`flex-1 overflow-y-auto overscroll-contain scrollbar-thin text-slate-700 dark:text-slate-200 ${contentClassName}`}>
            {children}
          </div>

          {/* Footer */}
          {footer && (
            <div className="px-5 sm:px-6 py-3 short:py-2 bg-slate-50/80 dark:bg-slate-950/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5 shrink-0">
              {footer}
            </div>
          )}
        </div>
      </div>

      {confirmDiscardOpen && (
        <ConfirmDialog
          isOpen={confirmDiscardOpen}
          title="Bỏ thay đổi chưa lưu?"
          message={dirtyConfirmMessage}
          confirmLabel="Bỏ thay đổi"
          cancelLabel="Tiếp tục chỉnh sửa"
          variant="danger"
          onConfirm={() => {
            setConfirmDiscardOpen(false);
            onClose();
          }}
          onClose={() => setConfirmDiscardOpen(false)}
        />
      )}
    </>
  );

  return portal && typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}

// Tương thích: trước đây Modal.tsx xuất kèm SideDrawer / ConfirmDialog.
export { SideDrawer } from './SideDrawer';
export type { SideDrawerProps } from './SideDrawer';
export { ConfirmDialog } from './ConfirmDialog';
