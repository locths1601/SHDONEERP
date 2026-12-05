import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, useTheme } from '@/contexts/ThemeContext';
import { ThemeCustomizerModal } from '../ThemeCustomizerModal';

function ThemeProbe() {
  const { theme, modePreference, activePreset, resolvedColors } = useTheme();
  return (
    <div data-testid="probe">
      <span data-testid="mode">{theme}</span>
      <span data-testid="pref">{modePreference}</span>
      <span data-testid="preset">{activePreset?.id ?? 'custom'}</span>
      <span data-testid="accent">{resolvedColors.accent}</span>
      <span data-testid="button">{resolvedColors.button}</span>
      <span data-testid="bg">{resolvedColors.background}</span>
    </div>
  );
}

describe('ThemeProvider & ThemeCustomizerModal', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.removeAttribute('style');
  });

  it('khởi động với giao diện mặc định SHD Kính Mờ (khung kính, điểm nhấn đỏ, nút đỏ cam nhạt)', () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('mode')).toHaveTextContent('light');
    expect(screen.getByTestId('preset')).toHaveTextContent('shd-glass');
    expect(screen.getByTestId('bg')).toHaveTextContent('#EDEFF4');
    expect(screen.getByTestId('accent')).toHaveTextContent('#D92528');
    expect(screen.getByTestId('button')).toHaveTextContent('#E86245');
    expect(document.documentElement.style.getPropertyValue('--brand-accent')).toBe('#D92528');
    expect(document.documentElement.style.getPropertyValue('--brand-button')).toBe('#E86245');
    expect(document.documentElement.dataset.material).toBe('glass');
    expect(document.documentElement.style.getPropertyValue('--app-bg')).toBe('transparent');
  });

  it('cho phép chọn preset mới, xem thử trực tiếp, áp dụng và khôi phục mặc định SHD', () => {
    const onOpenChange = vi.fn();
    render(
      <ThemeProvider>
        <ThemeProbe />
        <ThemeCustomizerModal open onOpenChange={onOpenChange} />
      </ThemeProvider>,
    );

    // Chọn preset Catppuccin Mocha -> tự xem thử chế độ tối & màu pastel
    fireEvent.click(screen.getByRole('button', { name: /Catppuccin Mocha/i }));
    expect(screen.getByTestId('mode')).toHaveTextContent('dark');
    expect(screen.getByTestId('preset')).toHaveTextContent('catppuccin-mocha');

    // Nhấn Áp dụng & Lưu
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng & Lưu/i }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(localStorage.getItem('shd-oneerp-theme-preset')).toBe('catppuccin-mocha');
    // Preset phẳng: tắt chất liệu kính và gỡ biến kính khỏi document
    expect(document.documentElement.dataset.material).toBe('solid');
    expect(document.documentElement.style.getPropertyValue('--glass-bg')).toBe('');

    // Khôi phục mặc định SHD
    fireEvent.click(screen.getByRole('button', { name: /Mặc định SHD/i }));
    expect(screen.getByTestId('mode')).toHaveTextContent('light');
    expect(screen.getByTestId('preset')).toHaveTextContent('shd-glass');
    expect(document.documentElement.dataset.material).toBe('glass');
    expect(screen.getByTestId('accent')).toHaveTextContent('#D92528');
    expect(screen.getByTestId('button')).toHaveTextContent('#E86245');
  });
});
