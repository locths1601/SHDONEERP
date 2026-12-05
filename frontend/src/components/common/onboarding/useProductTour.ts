import { useCallback, useMemo } from 'react';
import { productTourRegistry } from './ProductTourRegistry';
import { useProductTourStore } from './productTourStore';
import type { ProductTourStartResult } from './types';

export function useProductTour() {
  const activeTourKey = useProductTourStore((state) => state.activeTourKey);
  const start = useProductTourStore((state) => state.start);
  const close = useProductTourStore((state) => state.close);

  const startTour = useCallback((tourKey: string): ProductTourStartResult => {
    if (activeTourKey) return { ok: false, tourKey, error: 'already-active' };
    if (!productTourRegistry.getTour(tourKey)) return { ok: false, tourKey, error: 'not-found' };
    start(tourKey);
    return { ok: true, tourKey };
  }, [activeTourKey, start]);

  const restartTour = useCallback((tourKey: string): ProductTourStartResult => {
    if (!productTourRegistry.getTour(tourKey)) return { ok: false, tourKey, error: 'not-found' };
    start(tourKey);
    return { ok: true, tourKey };
  }, [start]);

  return useMemo(() => ({
    startTour,
    closeTour: close,
    restartTour,
    isTourActive: activeTourKey !== null,
    activeTourKey,
  }), [activeTourKey, close, restartTour, startTour]);
}
