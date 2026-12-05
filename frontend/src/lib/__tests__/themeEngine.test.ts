import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME_PRESET_ID,
  THEME_PRESETS,
  getPresetById,
} from '@/types/theme';
import {
  computeThemeTokens,
  deriveButtonFromAccent,
  getContrastRatio,
  hexToHslTriplet,
  isDarkColor,
  pickContrastingForeground,
} from '../themeEngine';

describe('themeEngine & SHD default brand theme', () => {
  it('mặc định là SHD Đỏ Chuẩn: nền trắng, điểm nhấn đỏ logo (#D92528), nút đỏ cam nhạt (#E86245)', () => {
    const preset = getPresetById(DEFAULT_THEME_PRESET_ID);
    expect(preset.id).toBe('shd-crimson');
    expect(preset.defaultMode).toBe('light');
    expect(preset.colors.background).toBe('#FFFFFF');
    expect(preset.colors.accent).toBe('#D92528');
    expect(preset.colors.button).toBe('#E86245');
    expect(preset.colors.sidebar).toBe('#FFFFFF');

    const tokens = computeThemeTokens(preset.colors, 'light');
    expect(tokens.pageIsDark).toBe(false);
    expect(tokens.sidebarIsDark).toBe(false);
    expect(tokens.cssVars['--brand-accent']).toBe('#D92528');
    expect(tokens.cssVars['--brand-button']).toBe('#E86245');
    expect(tokens.cssVars['--app-bg']).toBe('#FFFFFF');
    expect(tokens.cssVars['--sidebar-bg']).toBe('#FFFFFF');
    expect(tokens.cssVars['--primary-foreground']).toBe(hexToHslTriplet('#FFFFFF'));
    expect(tokens.cssVars['--btn-primary-foreground']).toBe(hexToHslTriplet('#FFFFFF'));
    // SHD Red #D92528 trên nền trắng đạt chuẩn WCAG AA (>= 4.5:1)
    expect(tokens.accentContrastOnPage).toBeGreaterThanOrEqual(4.5);
  });

  it('tự động chọn chữ tương phản: chữ trắng cho nút đỏ cam nhạt, chữ tối cho nút pastel sáng', () => {
    expect(pickContrastingForeground('#D92528')).toBe('#FFFFFF');
    expect(pickContrastingForeground('#E86245')).toBe('#FFFFFF');
    expect(pickContrastingForeground('#FAB387')).toBe('#111827');
    expect(pickContrastingForeground('#FFFFFF')).toBe('#111827');
  });

  it('tự nhận diện đúng bề mặt sáng/tối cho sidebar (vd. SHD Executive có nền trắng + sidebar than đậm)', () => {
    const exec = getPresetById('shd-executive');
    const tokens = computeThemeTokens(exec.colors, 'light');
    expect(tokens.pageIsDark).toBe(false);
    expect(tokens.sidebarIsDark).toBe(true);
    expect(isDarkColor(tokens.cssVars['--sidebar-heading-fg'])).toBe(false);
  });

  it('toàn bộ 13 preset đều hợp lệ và sinh đủ biến CSS cho cả chế độ Sáng và Tối', () => {
    expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(12);
    const ids = THEME_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const preset of THEME_PRESETS) {
      const light = computeThemeTokens(preset.colors, 'light');
      const dark = computeThemeTokens(preset.darkColors, 'dark');
      for (const computed of [light, dark]) {
        expect(computed.cssVars['--primary']).toMatch(/^\d+(\.\d+)? \d+(\.\d+)?% \d+(\.\d+)?%$/);
        expect(computed.cssVars['--btn-primary']).toMatch(/^\d+(\.\d+)? \d+(\.\d+)?% \d+(\.\d+)?%$/);
        expect(computed.cssVars['--sidebar-bg']).toMatch(/^#[0-9A-F]{6}$/);
      }
    }
  });

  it('tính độ tương phản WCAG chính xác và suy dẫn nút mặc định cho dữ liệu cũ thiếu trường button', () => {
    expect(getContrastRatio('#000000', '#FFFFFF')).toBe(21);
    expect(deriveButtonFromAccent('#D92528')).toBe('#E86245');
  });
});
