import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Plus } from 'lucide-react';
import { Button } from '../Button';
import { IconButton } from '../IconButton';
import { TooltipProvider } from '@/components/ui/tooltip';

/**
 * Nút chỉ có icon từng bị lệch tâm vì icon luôn nhận `mr-1.5` dù không có chữ.
 */
describe('Button icon spacing', () => {
  it('icon-only button has no margin on the icon wrapper', () => {
    render(<Button aria-label="Thêm" icon={<Plus data-testid="ic" />} />);
    const wrapper = screen.getByTestId('ic').parentElement as HTMLElement;
    expect(wrapper.className).not.toMatch(/\bm[lr]-1\.5\b/);
  });

  it('icon-only right-position and component icons have no margin', () => {
    render(<Button aria-label="Thêm" icon={Plus} iconPosition="right" />);
    const svg = screen.getByRole('button').querySelector('svg') as SVGElement;
    expect((svg.parentElement as HTMLElement).className).not.toMatch(/\bm[lr]-1\.5\b/);
  });

  it('keeps the gap when the button has a label (backward compatible)', () => {
    render(
      <Button icon={<Plus data-testid="ic" />} rightIcon={<Plus data-testid="ic-r" />}>
        Thêm mới
      </Button>,
    );
    expect((screen.getByTestId('ic').parentElement as HTMLElement).className).toContain('mr-1.5');
    expect((screen.getByTestId('ic-r').parentElement as HTMLElement).className).toContain('ml-1.5');
  });

  it('loading spinner has no margin when icon-only, margin when labelled', () => {
    const { rerender } = render(<Button aria-label="Lưu" icon={<Plus />} loading />);
    let spinner = screen.getByRole('button').querySelector('svg.animate-spin') as SVGElement;
    expect(spinner.getAttribute('class')).not.toContain('mr-1.5');
    rerender(
      <Button icon={<Plus />} loading>
        Lưu
      </Button>,
    );
    spinner = screen.getByRole('button').querySelector('svg.animate-spin') as SVGElement;
    expect(spinner.getAttribute('class')).toContain('mr-1.5');
  });

  it('IconButton renders the icon directly without margin', () => {
    render(
      <TooltipProvider>
        <IconButton label="Đóng" icon={<Plus data-testid="ib" />} />
      </TooltipProvider>,
    );
    const btn = screen.getByRole('button', { name: 'Đóng' });
    expect(screen.getByTestId('ib').parentElement).toBe(btn);
    expect(btn.innerHTML).not.toMatch(/\bm[lr]-1\.5\b/);
  });
});
