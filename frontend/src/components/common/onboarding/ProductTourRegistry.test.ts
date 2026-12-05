import { describe, expect, it, beforeEach } from 'vitest';
import { createProductTourRegistry } from '@/components/common/onboarding/ProductTourRegistry';
import { validateProductTour, type ProductTourDefinition } from '@/components/common/onboarding/types';

const fixture: ProductTourDefinition = {
  tourKey: 'fixture-tour',
  version: '1.0.0',
  title: 'Fixture tour',
  steps: [
    { id: 'intro', title: 'Intro', description: 'Intro step', presentation: 'modal' },
    { id: 'target', title: 'Target', description: 'Target step', targetSelector: '#fixture-target', presentation: 'spotlight' },
  ],
};

describe('ProductTourRegistry', () => {
  const registry = createProductTourRegistry();

  beforeEach(() => registry.clear());

  it('starts empty and does not create tours implicitly', () => {
    expect(registry.listTours()).toEqual([]);
    expect(registry.getTour('missing')).toBeUndefined();
  });

  it('registers, replaces by key, and unregisters definitions', () => {
    registry.registerTour(fixture);
    expect(registry.getTour(fixture.tourKey)).toEqual(fixture);
    registry.registerTour({ ...fixture, version: '2.0.0' });
    expect(registry.getTour(fixture.tourKey)?.version).toBe('2.0.0');
    registry.unregisterTour(fixture.tourKey);
    expect(registry.listTours()).toHaveLength(0);
  });

  it('rejects invalid and duplicate step definitions', () => {
    expect(() => validateProductTour({ ...fixture, steps: [] })).toThrow();
    expect(() => validateProductTour({ ...fixture, steps: [fixture.steps[0], fixture.steps[0]] })).toThrow('trùng step id');
  });
});
