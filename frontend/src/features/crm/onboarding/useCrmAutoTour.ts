import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { productTourRegistry, useProductTour } from '@/components/common/onboarding';
import { useAuthStore } from '@/stores/authStore';
import {
  CRM_TOUR_KEYS,
  hasOpenBlockingOverlay,
  shouldAutoStartCrmTour,
  type CrmTourKey,
} from './crmTours';
import { hasSeenTourVersion } from './tourProgress';

interface AutoStartSessionMeta {
  tourKey: CrmTourKey;
  pathname: string;
}

let lastAutoStartedMeta: AutoStartSessionMeta | null = null;

export function getLastAutoStartedTourMeta(): AutoStartSessionMeta | null {
  return lastAutoStartedMeta;
}

export function clearLastAutoStartedTourMeta(tourKey?: string): void {
  if (!tourKey || lastAutoStartedMeta?.tourKey === tourKey) {
    lastAutoStartedMeta = null;
  }
}

export interface UseCrmAutoTourOptions {
  /** Đặt `false` khi trang đang tải dữ liệu ban đầu để đợi DOM mục tiêu render xong. */
  ready?: boolean;
  /** Độ trễ ngắn (ms) sau `requestAnimationFrame` để DOM ổn định trước khi đo spotlight. */
  delayMs?: number;
}

/**
 * Tự kích hoạt tour CRM một lần duy nhất cho mỗi người dùng × phiên bản tour.
 * Không chạy trên route công khai (`/login`, `/p/*`), không chạy khi đang có modal/drawer hoặc tour khác mở.
 */
export function useCrmAutoTour(tourKey: CrmTourKey, options: UseCrmAutoTourOptions = {}): void {
  const { ready = true, delayMs } = options;
  const location = useLocation();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { startTour, isTourActive } = useProductTour();

  // Tour tổng quan chạy trước (delay ngắn hơn) để đảm bảo ưu tiên trên lần vào đầu tiên.
  const effectiveDelay = delayMs ?? (tourKey === CRM_TOUR_KEYS.overview ? 160 : 280);

  useEffect(() => {
    const canStart = (checkRegistry: boolean) =>
      shouldAutoStartCrmTour({
        tourKey,
        pathname: location.pathname,
        userId,
        isAuthenticated,
        isTourActive,
        hasBlockingOverlay: hasOpenBlockingOverlay(),
        ready,
        isRegistered: checkRegistry ? Boolean(productTourRegistry.getTour(tourKey)) : true,
        isSeen: (key, version) => hasSeenTourVersion(userId, key, version),
      });

    // Kiểm tra sớm các điều kiện tĩnh; riêng registry kiểm tra sau rAF + timeout
    // vì useEffect của component con chạy trước useEffect đăng ký tour của ProductTourProvider.
    if (!canStart(false)) return;

    let rafId: number | null = null;
    let timerId: number | null = null;
    let cancelled = false;

    rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      timerId = window.setTimeout(() => {
        if (cancelled) return;
        if (!canStart(true)) return;
        const result = startTour(tourKey);
        if (result.ok) {
          lastAutoStartedMeta = { tourKey, pathname: location.pathname };
        }
      }, effectiveDelay);
    });

    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [effectiveDelay, isAuthenticated, isTourActive, location.pathname, ready, startTour, tourKey, userId]);
}
