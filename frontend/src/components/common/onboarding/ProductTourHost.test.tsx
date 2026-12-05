import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { ProductTourHost } from '@/components/common/onboarding/ProductTourHost';
import { productTourRegistry } from '@/components/common/onboarding/ProductTourRegistry';
import { useProductTour } from '@/components/common/onboarding/useProductTour';
import { useProductTourStore } from '@/components/common/onboarding/productTourStore';
import type { ProductTourDefinition } from '@/components/common/onboarding/types';

const fixture: ProductTourDefinition = {
  tourKey: 'render-fixture', version: '1.0.0', title: 'Fixture',
  steps: [
    { id: 'modal', title: 'Modal step', description: 'Modal content', presentation: 'modal', media: { type: 'image', src: '/demo.png', alt: 'Demo' } },
    { id: 'spotlight', title: 'Spotlight step', description: 'Spotlight content', targetSelector: '#fixture-target', presentation: 'spotlight', missingTarget: 'fallback' },
  ],
};

const skipFixture: ProductTourDefinition = {
  tourKey: 'skip-fixture', version: '1.0.0', title: 'Skip Fixture',
  steps: [
    { id: 'first', title: 'Step 1', description: 'First step', presentation: 'modal' },
    { id: 'missing', title: 'Hidden step', description: 'Should skip when target missing', targetSelector: '#missing-permission-btn', presentation: 'spotlight', missingTarget: 'skip' },
    { id: 'last', title: 'Step 3', description: 'Final step', presentation: 'modal' },
  ],
};

function Trigger({ tourKey = 'render-fixture' }: { tourKey?: string }) {
  const { startTour } = useProductTour();
  return <button type="button" onClick={() => startTour(tourKey)}>Start</button>;
}

function RouteChanger() {
  const navigate = useNavigate();
  return <button type="button" onClick={() => navigate('/other')}>Đổi route</button>;
}

describe('ProductTourHost and renderer', () => {
  beforeEach(() => {
    cleanup();
    productTourRegistry.clear();
    useProductTourStore.getState().close();
  });

  it('registers a fixture and starts only after an explicit trigger', async () => {
    render(<MemoryRouter><ProductTourHost tours={[fixture]}><Trigger /></ProductTourHost></MemoryRouter>);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Modal step');
  });

  it('supports next, back, finish, close, and accurate progress', async () => {
    render(<MemoryRouter><ProductTourHost tours={[fixture]}><Trigger /></ProductTourHost></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByText('Fixture · Bước 1/2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp theo' }));
    expect(screen.getByText('Fixture · Bước 2/2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(screen.getByText('Fixture · Bước 1/2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng hướng dẫn' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('falls back when a target is missing and cleans up media on close', async () => {
    render(<MemoryRouter><ProductTourHost tours={[fixture]}><Trigger /></ProductTourHost></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByRole('img', { name: 'Demo' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp theo' }));
    expect(await screen.findByText('Spotlight content')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Demo' })).not.toBeInTheDocument();
  });

  it('closes on route change and unmount cleanup', async () => {
    const onTourClose = vi.fn();
    render(<MemoryRouter><ProductTourHost tours={[fixture]} onTourClose={onTourClose}><Trigger /><RouteChanger /></ProductTourHost></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đổi route' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(useProductTourStore.getState().activeTourKey).toBeNull();
    expect(onTourClose).toHaveBeenCalledWith({ tourKey: 'render-fixture', version: '1.0.0', reason: 'route-change' });
  });

  it('skips missingTarget="skip" steps forward and backward without hanging, and shows when target exists', async () => {
    render(<MemoryRouter><ProductTourHost tours={[skipFixture]}><Trigger tourKey="skip-fixture" /></ProductTourHost></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Step 1');
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp theo' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Step 3');
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Step 1');

    cleanup();
    productTourRegistry.clear();
    useProductTourStore.getState().close();
    render(
      <MemoryRouter>
        <ProductTourHost tours={[skipFixture]}>
          <Trigger tourKey="skip-fixture" />
          <button type="button" id="missing-permission-btn">Gửi tin</button>
        </ProductTourHost>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Step 1');
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp theo' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Hidden step');
  });

  it('reports completed vs dismissed via onTourClose and supports keyboard navigation', async () => {
    const onTourClose = vi.fn();
    render(<MemoryRouter><ProductTourHost tours={[fixture]} onTourClose={onTourClose}><Trigger /></ProductTourHost></MemoryRouter>);
    const trigger = screen.getByRole('button', { name: 'Start' });
    trigger.focus();
    fireEvent.click(trigger);
    expect(await screen.findByText('Fixture · Bước 1/2')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(await screen.findByText('Fixture · Bước 2/2')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(await screen.findByText('Fixture · Bước 1/2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onTourClose).toHaveBeenCalledWith({ tourKey: 'render-fixture', version: '1.0.0', reason: 'dismissed' });
    expect(document.activeElement).toBe(trigger);

    onTourClose.mockClear();
    fireEvent.click(trigger);
    expect(await screen.findByText('Fixture · Bước 1/2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp theo' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Hoàn tất' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onTourClose).toHaveBeenCalledWith({ tourKey: 'render-fixture', version: '1.0.0', reason: 'completed' });
  });
});
