import type { ReactNode } from 'react';

export type ProductTourPresentation = 'modal' | 'spotlight' | 'tooltip';
export type ProductTourPlacement = 'top' | 'right' | 'bottom' | 'left' | 'center';
export type MissingTargetBehavior = 'fallback' | 'skip';
export type ProductTourCloseReason = 'completed' | 'dismissed' | 'route-change';

export interface ProductTourCloseEvent {
  tourKey: string;
  version: string;
  reason: ProductTourCloseReason;
}

export interface ProductTourImageMedia {
  type: 'image';
  src: string;
  alt: string;
}

export interface ProductTourVideoMedia {
  type: 'video';
  src: string;
  poster?: string;
  caption?: string;
}

export type ProductTourMedia = ProductTourImageMedia | ProductTourVideoMedia;

export interface ProductTourStep {
  /** Stable identifier. Keep this unchanged when copy or ordering changes. */
  id: string;
  title: string;
  description: ReactNode;
  media?: ProductTourMedia;
  /** CSS selector for spotlight/tooltip steps. */
  targetSelector?: string;
  presentation?: ProductTourPresentation;
  placement?: ProductTourPlacement;
  missingTarget?: MissingTargetBehavior;
}

export interface ProductTourDefinition {
  tourKey: string;
  version: string;
  title: string;
  steps: ProductTourStep[];
}

export interface ProductTourStartResult {
  ok: boolean;
  tourKey: string;
  error?: 'not-found' | 'already-active' | 'invalid-definition';
}

export interface ProductTourRegistry {
  registerTour: (definition: ProductTourDefinition) => void;
  unregisterTour: (tourKey: string) => void;
  getTour: (tourKey: string) => ProductTourDefinition | undefined;
  listTours: () => ProductTourDefinition[];
  clear: () => void;
}

export function validateProductTour(definition: ProductTourDefinition): void {
  if (!definition.tourKey.trim()) throw new Error('ProductTour.tourKey không được rỗng.');
  if (!definition.version.trim()) throw new Error(`Tour "${definition.tourKey}" thiếu version.`);
  if (!definition.title.trim()) throw new Error(`Tour "${definition.tourKey}" thiếu title.`);
  if (definition.steps.length === 0) throw new Error(`Tour "${definition.tourKey}" phải có step.`);

  const ids = new Set<string>();
  definition.steps.forEach((step) => {
    if (!step.id.trim()) throw new Error(`Tour "${definition.tourKey}" có step thiếu id.`);
    if (ids.has(step.id)) throw new Error(`Tour "${definition.tourKey}" bị trùng step id "${step.id}".`);
    ids.add(step.id);
    if (!step.title.trim()) throw new Error(`Tour "${definition.tourKey}" có step thiếu title.`);
    if (step.presentation !== 'modal' && step.presentation !== 'tooltip' && step.presentation !== 'spotlight' && step.presentation !== undefined) {
      throw new Error(`Tour "${definition.tourKey}" có presentation không hợp lệ.`);
    }
  });
}
