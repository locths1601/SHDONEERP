import { validateProductTour, type ProductTourDefinition, type ProductTourRegistry } from './types';

export function createProductTourRegistry(): ProductTourRegistry {
  const tours = new Map<string, ProductTourDefinition>();

  return {
    registerTour(definition) {
      validateProductTour(definition);
      tours.set(definition.tourKey, definition);
    },
    unregisterTour(tourKey) {
      tours.delete(tourKey);
    },
    getTour(tourKey) {
      return tours.get(tourKey);
    },
    listTours() {
      return Array.from(tours.values());
    },
    clear() {
      tours.clear();
    },
  };
}

export const productTourRegistry = createProductTourRegistry();
