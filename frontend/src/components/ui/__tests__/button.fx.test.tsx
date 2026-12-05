import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Button } from '../button';

describe('Button effects (sheen + ink ripple)', () => {
  it('applies the effect class, soft tone for light variants and none for link', () => {
    const { rerender } = render(<Button>Lưu</Button>);
    expect(screen.getByRole('button').className).toMatch(/\bbtn-fx\b/);
    rerender(<Button variant="outline">Lưu</Button>);
    expect(screen.getByRole('button').className).toMatch(/\bbtn-fx-soft\b/);
    rerender(<Button variant="link">Lưu</Button>);
    expect(screen.getByRole('button').className).toMatch(/\bbtn-fx-none\b/);
  });

  it('spawns an aria-hidden ripple on primary pointer down and still calls the consumer handler', () => {
    let called = 0;
    render(<Button onPointerDown={() => called++}>Lưu</Button>);
    const btn = screen.getByRole('button');
    fireEvent.pointerDown(btn, { button: 0, clientX: 10, clientY: 10 });
    expect(called).toBe(1);
    const ink = btn.querySelector('.btn-fx-ink');
    expect(ink).not.toBeNull();
    expect(ink?.getAttribute('aria-hidden')).toBe('true');
  });

  it('does not ripple for link variant or secondary mouse button', () => {
    const { rerender } = render(<Button variant="link">Xem</Button>);
    fireEvent.pointerDown(screen.getByRole('button'), { button: 0 });
    expect(screen.getByRole('button').querySelector('.btn-fx-ink')).toBeNull();
    rerender(<Button>Xem</Button>);
    fireEvent.pointerDown(screen.getByRole('button'), { button: 2 });
    expect(screen.getByRole('button').querySelector('.btn-fx-ink')).toBeNull();
  });
});
