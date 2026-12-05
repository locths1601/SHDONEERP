import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

/*
 * Hiệu ứng (class `btn-fx*` trong index.css): ánh sáng lướt khi hover, mực loang từ điểm bấm, nhấn có độ nảy.
 * Chuyển thể từ Lucian UX/UI Prompt #001 & #006 — MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/
 */
export const buttonVariants = cva(
  'btn-fx inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md text-[13px] font-medium ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        default:
          'bg-btn-primary text-btn-primary-foreground shadow-2xs hover:bg-btn-primary-hover active:bg-btn-primary-active',
        destructive: 'bg-destructive text-destructive-foreground shadow-2xs hover:bg-destructive/90',
        outline:
          'btn-fx-soft border border-border bg-card text-foreground shadow-2xs hover:bg-muted/80 hover:border-foreground/20',
        secondary: 'btn-fx-soft bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ghost: 'btn-fx-soft text-muted-foreground hover:bg-muted hover:text-foreground',
        link: 'btn-fx-none text-primary underline-offset-4 hover:underline active:!scale-100',
      },
      size: {
        // Thang chung với ô nhập (lib/controlSize.ts): xs 23 · sm 26 · md(default) 30 · lg 33
        default: 'h-[30px] rounded-md px-3 text-[13px]',
        xs: 'h-[23px] rounded-md px-2 text-xs',
        sm: 'h-[26px] rounded-md px-2.5 text-xs',
        lg: 'h-[33px] rounded-md px-4 text-[13px]',
        icon: 'h-[30px] w-[30px] rounded-md',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

/** Thả một vòng mực loang ra từ điểm bấm (bỏ qua khi người dùng bật giảm chuyển động). */
export function spawnButtonRipple(el: HTMLElement, clientX: number, clientY: number) {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const r = el.getBoundingClientRect();
  const x = clientX - r.left;
  const y = clientY - r.top;
  const d = 2 * Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y));
  const ink = document.createElement('span');
  ink.className = 'btn-fx-ink';
  ink.setAttribute('aria-hidden', 'true');
  ink.style.width = ink.style.height = `${d}px`;
  ink.style.left = `${x - d / 2}px`;
  ink.style.top = `${y - d / 2}px`;
  el.appendChild(ink);
  const remove = () => ink.remove();
  ink.addEventListener('animationend', remove, { once: true });
  window.setTimeout(remove, 900);
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Render trực tiếp vào element con thay vì tạo <button>. */
  asChild?: boolean;
  /** Hiển thị trạng thái đang tải + vô hiệu hoá nút. */
  loading?: boolean;
  /** Tương thích ngược với API cũ dùng `isLoading`. */
  isLoading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, asChild = false, loading, isLoading, disabled, children, onPointerDown, ...props },
    ref,
  ) => {
    const Comp = asChild ? Slot : 'button';
    const isBusy = loading ?? isLoading ?? false;

    const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
      onPointerDown?.(e);
      if (e.defaultPrevented || e.button !== 0 || e.currentTarget.classList.contains('btn-fx-none')) return;
      spawnButtonRipple(e.currentTarget, e.clientX, e.clientY);
    };

    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || isBusy}
        aria-busy={isBusy || undefined}
        onPointerDown={handlePointerDown}
        {...props}
      >
        {children}
      </Comp>
    );
  },
);
Button.displayName = 'Button';

export { Button };
