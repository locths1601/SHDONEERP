import { create } from 'zustand';
import type { ProductTourCloseReason } from './types';

export interface ProductTourClosedRecord {
  tourKey: string;
  reason: ProductTourCloseReason;
  at: number;
}

interface ProductTourState {
  activeTourKey: string | null;
  currentStepIndex: number;
  lastClosed: ProductTourClosedRecord | null;
  start: (tourKey: string) => void;
  close: (reason?: ProductTourCloseReason) => void;
  goTo: (index: number) => void;
}

export const useProductTourStore = create<ProductTourState>((set, get) => ({
  activeTourKey: null,
  currentStepIndex: 0,
  lastClosed: null,
  start: (activeTourKey) => set({ activeTourKey, currentStepIndex: 0 }),
  close: (reason = 'dismissed') => {
    const prevKey = get().activeTourKey;
    set({
      activeTourKey: null,
      currentStepIndex: 0,
      lastClosed: prevKey ? { tourKey: prevKey, reason, at: Date.now() } : get().lastClosed,
    });
  },
  goTo: (currentStepIndex) => set({ currentStepIndex }),
}));
