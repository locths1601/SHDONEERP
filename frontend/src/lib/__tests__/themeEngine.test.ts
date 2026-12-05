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
  it('mặc định là SHD Kính Mờ: khung kính, điểm nhấn đỏ logo (#D92528), nút đỏ cam nhạt (#E86245)', () => {
    const preset = getPresetById(DEFAULT_THEME_PRESET_ID);
    expect(preset.id).toBe('shd-glass');
    expect(preset.material).toBe('glass');
    expect(preset.defaultMode).toBe('light');
    expect(preset.colors.accent).toBe('#D92528');
    expect(preset.colors.button).toBe('#E86245');

    const tokens = computeThemeTokens(preset.colors, 'light', undefined, 'glass');
    expect(tokens.pageIsDark).toBe(false);
    expect(tokens.cssVars['--brand-accent']).toBe('#D92528');
    expect(tokens.cssVars['--brand-button']).toBe('#E86245');
    // Khung trong suốt để nền ánh sáng hiện qua; menu & thẻ là kính bán trong suốt
    expect(tokens.cssVars['--app-bg']).toBe('transparent');
    expect(tokens.cssVars['--sidebar-bg']).toMatch(/^rgb\(255 255 255 \/ 0\.\d+\)$/);
    expect(tokens.cssVars['--glass-bg']).toBeDefined();
    // Đỏ SHD làm chữ mục menu đang mở trên kính sáng vẫn đạt WCAG AA
    expect(getContrastRatio(tokens.cssVars['--sidebar-active-fg'], '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    // Chữ phụ trên kính sáng (nền hiệu dụng gần #F3F4F8) đạt AA
    expect(getContrastRatio(tokens.cssVars['--sidebar-muted'], '#F3F4F8')).toBeGreaterThanOrEqual(4.5);

    const dark = computeThemeTokens(preset.darkColors, 'dark', undefined, 'glass');
    expect(dark.cssVars['--sidebar-bg']).toMatch(/^rgb\(/);
    expect(getContrastRatio(dark.cssVars['--sidebar-muted'], '#14161D')).toBeGreaterThanOrEqual(4.5);
  });

  it('SHD Đỏ Chuẩn (phẳng) giữ nguyên nền trắng và menu đặc', () => {
    const preset = getPresetById('shd-crimson');
    expect(preset.material ?? 'solid').toBe('solid');
    const tokens = computeThemeTokens(preset.colors, 'light');
    expect(tokens.cssVars['--app-bg']).toBe('#FFFFFF');
    expect(tokens.cssVars['--sidebar-bg']).toBe('#FFFFFF');
    expect(tokens.cssVars['--glass-bg']).toBeUndefined();
    expect(tokens.cssVars['--primary-foreground']).toBe(hexToHslTriplet('#FFFFFF'));
    expect(tokens.cssVars['--btn-primary-foreground']).toBe(hexToHslTriplet('#FFFFFF'));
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

  it('toàn bộ preset đều hợp lệ và sinh đủ biến CSS cho cả chế độ Sáng và Tối', () => {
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
