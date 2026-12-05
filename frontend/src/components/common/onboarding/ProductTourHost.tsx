import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { useProductTourStore } from './productTourStore';
import { productTourRegistry } from './ProductTourRegistry';
import type { ProductTourCloseEvent, ProductTourDefinition, ProductTourStep } from './types';
import { ProductTourRenderer } from './ProductTourRenderer';

const EMPTY_TOURS: ProductTourDefinition[] = [];

export interface ProductTourHostProps {
  children?: ReactNode;
  tours?: ProductTourDefinition[];
  onTourClose?: (event: ProductTourCloseEvent) => void;
}

export function ProductTourHost({ children, tours = EMPTY_TOURS, onTourClose }: ProductTourHostProps) {
  const close = useProductTourStore((state) => state.close);
  const activeTourKey = useProductTourStore((state) => state.activeTourKey);
  const lastClosed = useProductTourStore((state) => state.lastClosed);
  const location = useLocation();
  const previousLocationRef = useRef(location.pathname + location.search + location.hash);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onTourCloseRef = useRef(onTourClose);
  const lastNotifiedClosedAtRef = useRef<number | null>(null);
  const activeTourMetaRef = useRef<{ tourKey: string; version: string } | null>(null);

  useEffect(() => {
    onTourCloseRef.current = onTourClose;
  }, [onTourClose]);

  useEffect(() => {
    tours.forEach((tour) => productTourRegistry.registerTour(tour));
    return () => tours.forEach((tour) => productTourRegistry.unregisterTour(tour.tourKey));
  }, [tours]);

  const activeTour = useMemo(
    () => (activeTourKey ? productTourRegistry.getTour(activeTourKey) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTourKey, tours]
  );

  useEffect(() => {
    if (activeTour) {
      activeTourMetaRef.current = { tourKey: activeTour.tourKey, version: activeTour.version };
    }
  }, [activeTour]);

  useEffect(() => {
    if (!lastClosed || lastClosed.at === lastNotifiedClosedAtRef.current) return;
    lastNotifiedClosedAtRef.current = lastClosed.at;
    const version =
      (activeTourMetaRef.current?.tourKey === lastClosed.tourKey ? activeTourMetaRef.current.version : undefined) ??
      productTourRegistry.getTour(lastClosed.tourKey)?.version ??
      '';
    onTourCloseRef.current?.({
      tourKey: lastClosed.tourKey,
      version,
      reason: lastClosed.reason,
    });
  }, [lastClosed]);

  if (activeTourKey && !previousFocusRef.current && typeof document !== 'undefined') {
    const active = document.activeElement;
    if (active instanceof HTMLElement && !active.closest('[data-product-tour-dialog="true"]')) {
      previousFocusRef.current = active;
    }
  }

  useEffect(() => {
    if (!activeTourKey && previousFocusRef.current) {
      if (previousFocusRef.current.isConnected) {
        previousFocusRef.current.focus({ preventScroll: true });
      }
      previousFocusRef.current = null;
    }
  }, [activeTourKey]);

  useEffect(() => {
    const nextLocation = location.pathname + location.search + location.hash;
    if (previousLocationRef.current !== nextLocation && activeTourKey) close('route-change');
    previousLocationRef.current = nextLocation;
  }, [activeTourKey, close, location.hash, location.pathname, location.search]);

  useEffect(() => {
    const handleUnload = () => close('route-change');
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [close]);

  return (
    <>
      {children}
      {activeTour ? createPortal(<ProductTourRenderer tour={activeTour} />, document.body) : null}
    </>
  );
}

export function ProductTourProvider(props: ProductTourHostProps) {
  return <ProductTourHost {...props} />;
}

export type { ProductTourStep };
