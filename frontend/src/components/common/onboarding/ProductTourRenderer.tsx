import type { CSSProperties } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { cn } from '@/lib/utils';
import { useProductTourStore } from './productTourStore';
import type { ProductTourDefinition, ProductTourStep as ProductTourStepDefinition } from './types';
import { ProductTourNavigation } from './ProductTourNavigation';
import { ProductTourStep } from './ProductTourStep';

interface ProductTourRendererProps {
  tour: ProductTourDefinition;
}

const VIEWPORT_MARGIN = 12;
const TARGET_GAP = 12;
const DEFAULT_DIALOG_WIDTH = 352;
const DEFAULT_DIALOG_HEIGHT = 220;

function isElementVisible(element: HTMLElement): boolean {
  if (!element.isConnected) return false;
  if (element.closest('[inert], [aria-hidden="true"], [hidden]')) return false;

  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    let cur: HTMLElement | null = element;
    while (cur && cur !== document.body) {
      const style = window.getComputedStyle(cur);
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
        return false;
      }
      cur = cur.parentElement;
    }
  }

  const rect = element.getBoundingClientRect();
  // Trong trình duyệt thực (rect có kích thước), bỏ qua phần tử đang trượt hẳn ra ngoài viewport ngang (vd. sidebar mobile đóng).
  if (rect.width > 0 || rect.height > 0) {
    const vw = window.innerWidth || document.documentElement.clientWidth;
    if (rect.right <= 0 || rect.left >= vw) return false;
  }

  return true;
}

function findVisibleTarget(selector?: string): HTMLElement | null {
  if (!selector) return null;
  const parts = selector
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const part of parts) {
    try {
      const matches = document.querySelectorAll<HTMLElement>(part);
      for (const el of Array.from(matches)) {
        if (isElementVisible(el)) return el;
      }
    } catch {
      // Bỏ qua selector không hợp lệ
    }
  }
  return null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function getTargetPosition(
  rect: DOMRect,
  placement: ProductTourStepDefinition['placement'],
  dialogWidth: number,
  dialogHeight: number
): CSSProperties {
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 768;
  const width = Math.min(dialogWidth || DEFAULT_DIALOG_WIDTH, vw - VIEWPORT_MARGIN * 2);
  const height = Math.min(dialogHeight || DEFAULT_DIALOG_HEIGHT, vh - VIEWPORT_MARGIN * 2);

  const spaceBottom = vh - rect.bottom - TARGET_GAP - VIEWPORT_MARGIN;
  const spaceTop = rect.top - TARGET_GAP - VIEWPORT_MARGIN;
  const spaceRight = vw - rect.right - TARGET_GAP - VIEWPORT_MARGIN;
  const spaceLeft = rect.left - TARGET_GAP - VIEWPORT_MARGIN;

  let resolved = placement ?? 'bottom';
  if (resolved === 'bottom' && spaceBottom < height && spaceTop > spaceBottom) {
    resolved = 'top';
  } else if (resolved === 'top' && spaceTop < height && spaceBottom >= spaceTop) {
    resolved = 'bottom';
  } else if (resolved === 'right' && spaceRight < width) {
    resolved = spaceLeft >= width ? 'left' : spaceBottom >= spaceTop ? 'bottom' : 'top';
  } else if (resolved === 'left' && spaceLeft < width) {
    resolved = spaceRight >= width ? 'right' : spaceBottom >= spaceTop ? 'bottom' : 'top';
  }

  const maxLeft = vw - width - VIEWPORT_MARGIN;
  const maxTop = vh - height - VIEWPORT_MARGIN;
  const alignedLeft = clamp(rect.left, VIEWPORT_MARGIN, maxLeft);
  const alignedTop = clamp(rect.top, VIEWPORT_MARGIN, maxTop);

  switch (resolved) {
    case 'top':
      return {
        left: alignedLeft,
        top: clamp(rect.top - height - TARGET_GAP, VIEWPORT_MARGIN, maxTop),
      };
    case 'left':
      return {
        left: clamp(rect.left - width - TARGET_GAP, VIEWPORT_MARGIN, maxLeft),
        top: alignedTop,
      };
    case 'right':
      return {
        left: clamp(rect.right + TARGET_GAP, VIEWPORT_MARGIN, maxLeft),
        top: alignedTop,
      };
    case 'center':
      return {
        left: clamp((vw - width) / 2, VIEWPORT_MARGIN, maxLeft),
        top: clamp((vh - height) / 2, VIEWPORT_MARGIN, maxTop),
      };
    default:
      return {
        left: alignedLeft,
        top: clamp(rect.bottom + TARGET_GAP, VIEWPORT_MARGIN, maxTop),
      };
  }
}

export function ProductTourRenderer({ tour }: ProductTourRendererProps) {
  const close = useProductTourStore((state) => state.close);
  const goTo = useProductTourStore((state) => state.goTo);
  const currentStepIndex = useProductTourStore((state) => state.currentStepIndex);
  const step = tour.steps[currentStepIndex];
  const dialogRef = useRef<HTMLDivElement>(null);
  const navDirectionRef = useRef<1 | -1>(1);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [dialogSize, setDialogSize] = useState({ width: DEFAULT_DIALOG_WIDTH, height: DEFAULT_DIALOG_HEIGHT });
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!step) {
      close('completed');
      return;
    }
    if (!step.targetSelector) {
      setTarget(null);
      setTargetRect(null);
      return;
    }

    const element = findVisibleTarget(step.targetSelector);
    if (!element && step.missingTarget === 'skip') {
      const dir = navDirectionRef.current;
      const nextIndex = currentStepIndex + dir;
      if (nextIndex < 0) {
        navDirectionRef.current = 1;
        if (currentStepIndex >= tour.steps.length - 1) close('completed');
        else goTo(currentStepIndex + 1);
      } else if (nextIndex >= tour.steps.length) {
        close('completed');
      } else {
        goTo(nextIndex);
      }
      return;
    }

    setTarget(element);
    if (element) {
      if (typeof element.scrollIntoView === 'function') {
        element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
      }
      setTargetRect(element.getBoundingClientRect());
    } else {
      setTargetRect(null);
    }
  }, [close, currentStepIndex, goTo, step, tour.steps.length]);

  useEffect(() => {
    if (!target) return;
    const updateRect = () => {
      if (!isElementVisible(target)) {
        setTargetRect(null);
        return;
      }
      setTargetRect(target.getBoundingClientRect());
    };
    const rafId = window.requestAnimationFrame(updateRect);
    window.addEventListener('scroll', updateRect, true);
    window.addEventListener('resize', updateRect);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', updateRect, true);
      window.removeEventListener('resize', updateRect);
    };
  }, [target]);

  useLayoutEffect(() => {
    if (!dialogRef.current) return;
    const rect = dialogRef.current.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setDialogSize((prev) =>
        Math.abs(prev.width - rect.width) > 1 || Math.abs(prev.height - rect.height) > 1
          ? { width: rect.width, height: rect.height }
          : prev
      );
    }
  }, [currentStepIndex, target, step?.id]);

  const isSpotlight = step?.presentation === 'spotlight' || step?.presentation === 'tooltip';
  const dismiss = useCallback(() => close('dismissed'), [close]);
  const complete = useCallback(() => close('completed'), [close]);
  const next = useCallback(() => {
    navDirectionRef.current = 1;
    if (currentStepIndex >= tour.steps.length - 1) complete();
    else goTo(currentStepIndex + 1);
  }, [complete, currentStepIndex, goTo, tour.steps.length]);
  const previous = useCallback(() => {
    navDirectionRef.current = -1;
    goTo(Math.max(0, currentStepIndex - 1));
  }, [currentStepIndex, goTo]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dismiss();
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        next();
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        previous();
        return;
      }
      if (event.key === 'Enter') {
        const activeEl = event.target instanceof HTMLElement ? event.target : null;
        if (activeEl && activeEl.closest('button, a, input, textarea, select')) return;
        event.preventDefault();
        next();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], video[controls]'));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dismiss, next, previous]);

  useEffect(() => {
    const primary = dialogRef.current?.querySelector<HTMLElement>('[data-tour-primary="true"]:not([disabled])');
    const fallback = dialogRef.current?.querySelector<HTMLElement>('button:not([disabled])');
    (primary ?? fallback)?.focus();
  }, [currentStepIndex, target]);

  if (!step) return null;
  if (step.targetSelector && !target && step.missingTarget === 'skip') return null;

  const hasVisibleRect = Boolean(isSpotlight && target && targetRect);
  const positionClass = hasVisibleRect
    ? 'fixed z-[121] w-[min(22rem,calc(100vw-1.5rem))]'
    : 'fixed inset-0 z-[121] flex items-center justify-center p-3 sm:p-4';
  const positionStyle =
    hasVisibleRect && targetRect
      ? getTargetPosition(targetRect, step.placement, dialogSize.width, dialogSize.height)
      : undefined;

  const titleId = `product-tour-${tour.tourKey}-${step.id}-title`;
  return (
    <div className="fixed inset-0 z-[120] overflow-hidden" data-testid="product-tour-overlay">
      <div
        className={cn('absolute inset-0', hasVisibleRect ? 'bg-slate-950/45' : 'bg-slate-950/60')}
        onClick={dismiss}
        aria-hidden="true"
      />
      {hasVisibleRect && targetRect ? (
        <div
          className="pointer-events-none absolute rounded-lg ring-4 ring-blue-500 ring-offset-2 ring-offset-transparent transition-all duration-150"
          style={{
            top: Math.max(0, targetRect.top),
            left: Math.max(0, targetRect.left),
            width: Math.max(0, Math.min(targetRect.width, (window.innerWidth || targetRect.width) - Math.max(0, targetRect.left))),
            height: Math.max(0, Math.min(targetRect.height, (window.innerHeight || targetRect.height) - Math.max(0, targetRect.top))),
          }}
          aria-hidden="true"
        />
      ) : null}
      <div
        ref={dialogRef}
        style={positionStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-product-tour-dialog="true"
        className={cn(positionClass, !reducedMotion && 'animate-in fade-in zoom-in-95 duration-150')}
      >
        <div className="relative flex max-h-[calc(100dvh-24px)] w-full max-w-md flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 short:py-2 dark:border-slate-800">
            <div className="min-w-0">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tour.title} · Bước {currentStepIndex + 1}/{tour.steps.length}
              </p>
              <h2 id={titleId} className="font-semibold text-slate-900 dark:text-slate-100">
                {step.title}
              </h2>
            </div>
            <Button variant="ghost" size="icon" onClick={dismiss} aria-label="Đóng hướng dẫn">
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ProductTourStep step={step} />
          </div>
          <ProductTourNavigation
            currentStepIndex={currentStepIndex}
            totalSteps={tour.steps.length}
            onBack={previous}
            onNext={next}
            onSkip={dismiss}
          />
        </div>
      </div>
    </div>
  );
}
