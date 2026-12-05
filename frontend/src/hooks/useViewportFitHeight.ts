import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

/**
 * Chiều cao bảng dữ liệu lấp đúng phần màn hình còn lại — ĐO, không đoán.
 *
 * Lỗi cũ (Rule 25 mục 4): mỗi màn tự viết `max-h-[calc(100dvh-215px)]` với một hằng số
 * đoán tay cho phần header + toolbar phía trên. Hằng số lớn hơn thực tế → để trống một dải
 * dưới chân bảng; nhỏ hơn → trang bị cuộn hai tầng. Hook này đo vị trí thật của khung lưới
 * so với đầu trang, đệm đáy thật của `<main>` và các khối đứng sau khung, rồi đặt chiều cao cho khớp:
 * vùng chính của trang thì chân bảng dính đáy màn hình (kể cả khi ít dòng).
 *
 * Khi phần phía trên quá cao (màn thấp, khối KPI đang mở) mà chỗ còn lại nhỏ hơn
 * `minHeight`, lưới lấy chiều cao "một màn trừ header dính" để khi cuộn trang tới lưới thì
 * lưới lấp đầy màn hình (tương đương `short:max-h-[calc(100dvh-72px)]` cũ).
 *
 * Khung nằm ngoài `<main>` (trong Modal / SideDrawer) thì không can thiệp: giữ class gốc.
 */

export interface ViewportFitInput {
  /** window.innerHeight */
  viewportHeight: number;
  /** Mép trên của khung, tính từ đầu tài liệu (rect.top + scrollY). */
  documentTop: number;
  /** Khoảng phải chừa dưới khung: đệm đáy của <main> + phần nội dung đặt dưới lưới. */
  bottomGap: number;
  /** Chiều cao header dính của ứng dụng. */
  stickyHeaderHeight: number;
  minHeight: number;
}

export interface ViewportFit {
  /** Chiều cao (px) cho khung lưới. */
  px: number;
  /**
   * true: khung là vùng làm việc chính, bắt đầu ở nửa trên trang và còn đủ chỗ tới đáy màn hình
   * → ở chế độ `auto` khung được kéo cao tới đáy (chân bảng dính đáy, kể cả khi ít dòng).
   * false: khung nằm sâu dưới các khối khác → chỉ giới hạn tối đa một màn, không kéo giãn.
   */
  fillsScreen: boolean;
}

/** Hàm thuần — tách riêng để kiểm thử. */
export function resolveViewportFit({
  viewportHeight,
  documentTop,
  bottomGap,
  stickyHeaderHeight,
  minHeight,
}: ViewportFitInput): ViewportFit {
  const available = Math.floor(viewportHeight - documentTop - bottomGap);
  if (available >= minHeight) return { px: available, fillsScreen: true };
  // Không đủ chỗ ngay dưới phần đầu trang: cho lưới cao tối đa một màn (trừ header dính) để
  // khi cuộn tới, lưới lấp đầy màn hình thay vì bị bóp còn vài dòng.
  const scrolled = Math.floor(viewportHeight - stickyHeaderHeight - bottomGap);
  return { px: Math.max(minHeight, scrolled), fillsScreen: false };
}

/** Chiều cao (px) cho khung lưới — xem `resolveViewportFit`. */
export function computeViewportFitHeight(input: ViewportFitInput): number {
  return resolveViewportFit(input).px;
}

/**
 * Phần phải chừa dưới khung lưới, đo từ DOM: ở mỗi cấp từ khung lên tới `<main>`, cộng
 * đệm + viền đáy của khung bọc (thẻ Card viền 1px…) và chiều cao các khối đứng SAU nó theo
 * chiều dọc (thanh phân trang, chân bảng, khoảng `space-y`). Khối `absolute`/`fixed` (thanh
 * thao tác nổi) không chiếm chỗ nên bỏ qua.
 */
function measureBottomGap(el: HTMLElement, main: Element): number {
  let gap = 0;
  let child: HTMLElement = el;
  for (let p = el.parentElement; p; child = p, p = p.parentElement) {
    const childBottom = child.getBoundingClientRect().bottom;
    let tailBottom = childBottom;
    for (let s = child.nextElementSibling; s; s = s.nextElementSibling) {
      const cs = getComputedStyle(s);
      if (cs.position === 'absolute' || cs.position === 'fixed' || cs.display === 'none') continue;
      const bottom = s.getBoundingClientRect().bottom + (parseFloat(cs.marginBottom) || 0);
      if (bottom > tailBottom) tailBottom = bottom;
    }
    gap += tailBottom - childBottom;
    const pcs = getComputedStyle(p);
    gap += (parseFloat(pcs.paddingBottom) || 0) + (parseFloat(pcs.borderBottomWidth) || 0);
    if (p === main) break;
  }
  return gap;
}

export interface UseViewportFitHeightOptions {
  /** Tắt hook (giữ nguyên class chiều cao gốc). Mặc định bật. */
  enabled?: boolean;
  /** Chiều cao tối thiểu khi màn cao. Mặc định 360. */
  minHeight?: number;
  /** Chiều cao tối thiểu khi viewport cao ≤ 800px (biến thể `short:`). Mặc định 240. */
  shortMinHeight?: number;
  /** Khoảng cộng thêm dưới khung (nếu trang đặt nội dung khác ngay dưới lưới). Mặc định 0. */
  extraBottom?: number;
  /**
   * `auto` (mặc định): khung là vùng chính của trang → cao tới đáy màn hình, chân bảng dính đáy
   *   kể cả khi ít dòng; khung nằm sâu dưới khối khác → chỉ giới hạn tối đa, co theo số dòng.
   * `height`: luôn đặt chiều cao (lưới sửa trực tiếp, khung flex có vùng cuộn `flex-1`).
   * `maxHeight`: chỉ giới hạn tối đa, co theo số dòng.
   */
  mode?: 'auto' | 'maxHeight' | 'height';
}

const SHORT_VIEWPORT_MAX = 800;

export function useViewportFitHeight<T extends HTMLElement = HTMLDivElement>(
  options: UseViewportFitHeightOptions = {},
) {
  const {
    enabled = true,
    minHeight = 360,
    shortMinHeight = 240,
    extraBottom = 0,
    mode = 'auto',
  } = options;
  const nodeRef = useRef<T | null>(null);
  const [node, setNode] = useState<T | null>(null);
  const [fit, setFit] = useState<ViewportFit | undefined>(undefined);

  const ref = useCallback((el: T | null) => {
    nodeRef.current = el;
    setNode(el);
  }, []);

  useLayoutEffect(() => {
    if (!enabled || !node || typeof window === 'undefined') {
      setFit(undefined);
      return;
    }
    const main = node.closest('main');
    if (!main) {
      setFit(undefined);
      return;
    }

    let frame = 0;
    const measure = () => {
      frame = 0;
      const el = nodeRef.current;
      if (!el) return;
      const viewportHeight = window.innerHeight;
      const documentTop = el.getBoundingClientRect().top + window.scrollY;
      const mainPadding = measureBottomGap(el, main);
      const header = document.querySelector<HTMLElement>('header.sticky, header[data-sticky]');
      const stickyHeaderHeight = header?.offsetHeight ?? 48;
      const next = resolveViewportFit({
        viewportHeight,
        documentTop,
        bottomGap: mainPadding + extraBottom,
        stickyHeaderHeight,
        minHeight: viewportHeight <= SHORT_VIEWPORT_MAX ? shortMinHeight : minHeight,
      });
      setFit((prev) =>
        prev && prev.px === next.px && prev.fillsScreen === next.fillsScreen ? prev : next,
      );
    };
    const schedule = () => {
      // setTimeout thay vì rAF: rAF bị dừng ở tab nền / khung nhúng → lưới không cập nhật.
      if (!frame) frame = window.setTimeout(measure, 16);
    };

    measure();
    window.addEventListener('resize', schedule);
    // Phần phía trên lưới đổi chiều cao (mở khối KPI, chip lọc, banner) → main đổi cỡ.
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    ro?.observe(main);
    if (node.parentElement) ro?.observe(node.parentElement);

    return () => {
      window.removeEventListener('resize', schedule);
      ro?.disconnect();
      if (frame) window.clearTimeout(frame);
    };
  }, [enabled, node, minHeight, shortMinHeight, extraBottom]);

  const fixedHeight = mode === 'height' || (mode === 'auto' && fit?.fillsScreen === true);
  const style: CSSProperties | undefined =
    fit === undefined
      ? undefined
      : fixedHeight
        ? { height: fit.px, maxHeight: 'none' }
        : { maxHeight: fit.px };

  return { ref, style, height: fit?.px };
}
