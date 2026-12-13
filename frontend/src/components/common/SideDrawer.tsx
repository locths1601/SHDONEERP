import React, { useRef, useState } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Maximize2, Minimize2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDrawerScaleStore } from '@/stores/drawerScaleStore';
import { ConfirmDialog } from './ConfirmDialog';
import { deferEscapeToModal } from './Modal';

export interface SideDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  /** @deprecated Bỏ qua — mọi drawer dùng chung tỷ lệ 70% / 100% (Rule 20). */
  width?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | 'half' | '3/4' | 'wide' | '4xl' | '5xl' | 'full' | 'reading';
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  headerClassName?: string;
  headerActions?: React.ReactNode;
  customHeader?: React.ReactNode;
  hideDefaultHeader?: boolean;
  hideDefaultClose?: boolean;
  /** Cảnh báo xác nhận trước khi đóng nếu biểu mẫu có thay đổi chưa lưu. */
  isDirty?: boolean;
  dirtyConfirmMessage?: string;
}

/** Rule 20: < md luôn full màn hình; từ md theo lựa chọn chung của người dùng (70% | 100%). */
/** Chữ thuần của một ReactNode (để làm tooltip cho phụ đề truyền vào dạng JSX). */
function nodeText(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) return nodeText(node.props.children);
  return '';
}

const SCALE_CLASSES = {
  '70': 'w-full max-w-none sm:max-w-none md:w-[70vw] md:max-w-[70vw]',
  '100': 'w-full max-w-none sm:max-w-none md:w-screen md:max-w-none',
} as const;

/** Nút "Scale 70% | Scale 100%" — đặt trong `customHeader` nếu tự dựng header. */
export function DrawerScaleToggle({ className }: { className?: string }) {
  const scale = useDrawerScaleStore((st) => st.scale);
  const setScale = useDrawerScaleStore((st) => st.setScale);
  const next = scale === '70' ? '100' : '70';
  return (
    <button
      type="button"
      onClick={() => setScale(next)}
      className={cn(
        'hidden md:inline-flex h-[26px] items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer',
        className
      )}
      title={scale === '70' ? 'Mở rộng toàn màn hình (Scale 100%)' : 'Thu về 70% màn hình (Scale 70%)'}
      aria-label={scale === '70' ? 'Scale 100%' : 'Scale 70%'}
    >
      {scale === '70' ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
      <span>{scale === '70' ? '100%' : '70%'}</span>
    </button>
  );
}

export function SideDrawer({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  footer,
  children,
  className = '',
  bodyClassName,
  headerClassName,
  headerActions,
  customHeader,
  hideDefaultHeader = false,
  hideDefaultClose = false,
  isDirty = false,
  dirtyConfirmMessage = 'Bạn có thay đổi chưa lưu. Nếu đóng ngăn kéo ngay bây giờ, dữ liệu đang nhập dở sẽ bị mất.',
}: SideDrawerProps) {
  const scale = useDrawerScaleStore((st) => st.scale);
  const widthCls = SCALE_CLASSES[scale] ?? SCALE_CLASSES['70'];
  const shouldHideClose = hideDefaultClose || Boolean(customHeader);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  const requestClose = () => {
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  };

  return (
    <>
      <Sheet open={isOpen} onOpenChange={(open) => !open && requestClose()}>
        <SheetContent
          ref={contentRef}
          // Modal mở bên trong ngăn kéo nhận Esc trước: Esc chỉ đóng lớp trên cùng (Modal), ngăn kéo giữ nguyên.
          onEscapeKeyDown={(e) => { deferEscapeToModal(e, contentRef.current); }}
          side="right"
          className={cn(
            'w-full h-[100dvh] max-h-[100dvh] overflow-hidden p-0 flex flex-col bg-background border-l border-border shadow-2xl z-50 transition-[width,max-width] duration-200 ease-out',
            widthCls,
            shouldHideClose && '[&>button:last-child]:hidden',
            className
          )}
        >
          {/* Header */}
          {!hideDefaultHeader && (
            customHeader ? (
              customHeader
            ) : (title || icon || subtitle) ? (
              <SheetHeader className={cn('border-b border-border/80 px-5 sm:px-6 py-3.5 short:px-4 short:py-2.5 bg-muted/40 shrink-0', headerClassName)}>
                <div className="flex items-start justify-between gap-3 pr-7">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {icon && (
                      <div className="w-8 h-8 short:w-7 short:h-7 rounded-md bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
                        {icon}
                      </div>
                    )}
                    {/* Rule 25 mục 6: phụ đề không thành dòng chữ — tooltip khi trỏ vào tiêu đề, trình đọc màn hình vẫn đọc (sr-only). */}
                    <div className="relative min-w-0 text-left" title={subtitle ? nodeText(subtitle) || undefined : undefined}>
                      {typeof title === 'string' ? (
                        <SheetTitle className="text-base short:text-sm font-bold text-foreground truncate">
                          {title}
                        </SheetTitle>
                      ) : (
                        title
                      )}
                      {subtitle && (
                        <SheetDescription asChild className="sr-only">
                          <div>{subtitle}</div>
                        </SheetDescription>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {headerActions}
                    <DrawerScaleToggle />
                  </div>
                </div>
              </SheetHeader>
            ) : null
          )}

          {/* Content Body */}
          <div className={bodyClassName ?? 'flex-1 overflow-y-auto overscroll-contain scrollbar-thin p-5 sm:p-6 short:p-4 space-y-4 short:space-y-3'}>
            {children}
          </div>

          {/* Footer */}
          {footer && (
            <div className="border-t border-border/80 px-5 sm:px-6 py-3 short:px-4 short:py-2 bg-muted/30 shrink-0 flex items-center justify-end gap-2.5">
              {footer}
            </div>
          )}
        </SheetContent>
      </Sheet>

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
}

export default SideDrawer;
