import {
  clampChroma,
  converter,
  formatHex,
  interpolate,
  parse,
  wcagContrast,
} from 'culori';
import {
  amber,
  blue,
  crimson,
  gray,
  indigo,
  jade,
  orange,
  red,
  slate,
  teal,
  tomato,
  violet,
} from '@radix-ui/colors';
import {
  DEFAULT_APPEARANCE,
  RADIUS_VALUES,
  type CustomBrandColor,
  type ThemeAppearanceConfig,
  type ThemeMaterial,
  type ThemeMode,
} from '@/types/theme';

const toHsl = converter('hsl');
const toOklch = converter('oklch');
const toRgb = converter('rgb');

/**
 * Bảng màu gợi ý chuẩn WCAG được trích trực tiếp từ `@radix-ui/colors`
 * kết hợp sắc nhận diện SHD (`#D92528`, `#E86245`) cho Theme Studio.
 */
export const RADIX_ACCENT_SWATCHES: { name: string; hex: string }[] = [
  { name: 'SHD Đỏ Logo', hex: '#D92528' },
  { name: 'SHD Đỏ Cam Nhạt', hex: '#E86245' },
  { name: 'Tomato (Radix)', hex: tomato.tomato9 },
  { name: 'Red (Radix)', hex: red.red9 },
  { name: 'Crimson (Radix)', hex: crimson.crimson9 },
  { name: 'Orange (Radix)', hex: orange.orange9 },
  { name: 'Amber (Radix)', hex: amber.amber9 },
  { name: 'Jade (Radix)', hex: jade.jade9 },
  { name: 'Teal (Radix)', hex: teal.teal9 },
  { name: 'Blue (Radix)', hex: blue.blue9 },
  { name: 'Indigo (Radix)', hex: indigo.indigo9 },
  { name: 'Violet (Radix)', hex: violet.violet9 },
];

export const RADIX_SURFACE_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Trắng tinh khiết', hex: '#FFFFFF' },
  { name: 'Trắng ấm', hex: '#FFFDF9' },
  { name: 'Xám sương', hex: '#FAFAFA' },
  { name: 'Slate rất nhạt', hex: slate.slate2 },
  { name: 'Đỏ phấn nhạt', hex: '#FFF7F7' },
  { name: 'Xanh băng nhạt', hex: '#F5F9FC' },
  { name: 'Ngọc nhạt', hex: '#F5FCFA' },
  { name: 'Zinc đậm', hex: '#18181B' },
  { name: 'Slate 900', hex: '#0F172A' },
  { name: 'Obsidian', hex: '#0E1014' },
  { name: 'Catppuccin', hex: '#1E1E2E' },
  { name: 'Tokyo Night', hex: '#1A1B26' },
];

/** Kiểm tra và chuẩn hoá mã hex 6 ký tự; rơi về `fallback` nếu không hợp lệ. */
export function normalizeHex(input: string | undefined | null, fallback: string): string {
  if (!input) return fallback;
  const parsed = parse(input.trim());
  if (!parsed) return fallback;
  return (formatHex(parsed) ?? fallback).toUpperCase();
}

/** Chuyển màu hex sang chuỗi `H S% L%` tương thích Tailwind `hsl(var(--token) / <alpha-value>)`. */
export function hexToHslTriplet(hex: string, fallback = '359 71% 50%'): string {
  const parsed = parse(hex);
  if (!parsed) return fallback;
  const hsl = toHsl(parsed);
  if (!hsl) return fallback;
  const h = Number.isFinite(hsl.h) ? Math.round((hsl.h ?? 0) * 10) / 10 : 0;
  const s = Math.round((hsl.s ?? 0) * 1000) / 10;
  const l = Math.round((hsl.l ?? 0) * 1000) / 10;
  return `${h} ${s}% ${l}%`;
}

/** Trộn hai màu trong không gian OKLab (tránh lỗi ám màu magenta của oklch khi chroma thấp). */
export function mixHex(baseHex: string, targetHex: string, ratio: number): string {
  const clamped = Math.max(0, Math.min(1, ratio));
  const mixer = interpolate([baseHex, targetHex], 'oklab');
  const mixed = mixer(clamped);
  const safe = clampChroma(mixed, 'oklch');
  return (formatHex(safe) ?? baseHex).toUpperCase();
}

/** Xác định một màu nền thuộc tông tối hay sáng theo cảm nhận OKLCH. */
export function isDarkColor(hex: string): boolean {
  const parsed = parse(hex);
  if (!parsed) return false;
  const ok = toOklch(parsed);
  return (ok?.l ?? 0.5) < 0.54;
}

/**
 * Chọn màu chữ tương phản tối ưu trên nền `bgHex`.
 * Ưu tiên chữ trắng sắc nét trên các nút màu bão hoà (đỏ, đỏ cam, xanh, tím…),
 * tự chuyển chữ tối khi màu nền sáng/pastel (`oklch.l > 0.74`).
 */
export function pickContrastingForeground(bgHex: string): string {
  const parsed = parse(bgHex);
  if (!parsed) return '#FFFFFF';
  const ok = toOklch(parsed);
  const l = ok?.l ?? 0.5;
  const c = ok?.c ?? 0;

  // Màu sáng hoặc pastel có độ sáng cao -> dùng chữ tối để đạt WCAG AA.
  if (l > 0.74 || (l > 0.68 && c < 0.08)) {
    return '#111827';
  }
  const cWhite = wcagContrast(bgHex, '#FFFFFF');
  const cDark = wcagContrast(bgHex, '#0F172A');
  // Các nút thương hiệu bão hoà (vd. đỏ cam nhạt #E86245: contrast 3.35 với trắng)
  // giữ chữ trắng đậm để sạch, nổi bật và không bị xỉn như chữ đen trên nền đỏ cam.
  if (c >= 0.12 && cWhite >= 3.0) {
    return '#FFFFFF';
  }
  return cWhite >= cDark ? '#FFFFFF' : '#0F172A';
}

/** Tính tỷ lệ tương phản WCAG (1.0 – 21.0) giữa 2 mã màu. */
export function getContrastRatio(hexA: string, hexB: string): number {
  try {
    return Math.round(wcagContrast(hexA, hexB) * 100) / 100;
  } catch {
    return 1;
  }
}

/** Chuyển hex sang chuỗi `R G B` cho hiệu ứng `rgb(r g b / alpha)`. */
function hexToRgbTriplet(hex: string): string {
  const rgb = toRgb(parse(hex) ?? '#D92528');
  if (!rgb) return '217 37 40';
  return `${Math.round((rgb.r ?? 0) * 255)} ${Math.round((rgb.g ?? 0) * 255)} ${Math.round((rgb.b ?? 0) * 255)}`;
}

/** Tính sắc thái hover cho nút/accent: tối hơn chút trên nền sáng, sáng/rực hơn nhẹ trên nền tối. */
function computeHoverHex(hex: string, onDarkSurface: boolean): string {
  const dark = isDarkColor(hex);
  if (onDarkSurface && dark) {
    return mixHex(hex, '#FFFFFF', 0.14);
  }
  return mixHex(hex, '#000000', 0.13);
}

/** Đảm bảo màu nút có sẵn dù dữ liệu cũ chưa lưu trường `button`. */
export function deriveButtonFromAccent(accentHex: string): string {
  const normalized = normalizeHex(accentHex, '#D92528');
  if (normalized === '#D92528') return '#E86245';
  const ok = toOklch(parse(normalized));
  if (!ok) return normalized;
  // Nâng nhẹ độ sáng và dịch nhẹ hue ấm hơn một chút nếu là tông đỏ
  const isRedFamily = (ok.h ?? 0) >= 345 || (ok.h ?? 0) <= 22;
  if (isRedFamily) {
    return mixHex(normalized, '#F5845B', 0.28);
  }
  return mixHex(normalized, '#FFFFFF', 0.08);
}

/**
 * Bộ token CSS hoàn chỉnh sinh ra từ 4 màu thương hiệu + chế độ sáng/tối + bo góc/mật độ.
 */
export interface ComputedThemeTokens {
  cssVars: Record<string, string>;
  sidebarIsDark: boolean;
  pageIsDark: boolean;
  accentContrastOnPage: number;
  buttonContrastWithFg: number;
}

export function computeThemeTokens(
  rawBrand: CustomBrandColor,
  mode: ThemeMode,
  appearance: ThemeAppearanceConfig = DEFAULT_APPEARANCE,
  material: ThemeMaterial = 'solid',
): ComputedThemeTokens {
  const isDarkMode = mode === 'dark';

  const accent = normalizeHex(rawBrand.accent, isDarkMode ? '#EF4447' : '#D92528');
  const button = normalizeHex(rawBrand.button, deriveButtonFromAccent(accent));
  const background = normalizeHex(rawBrand.background, isDarkMode ? '#0E1014' : '#FFFFFF');
  const sidebar = normalizeHex(rawBrand.sidebar, isDarkMode ? '#14171D' : '#FFFFFF');

  const pageIsDark = isDarkColor(background);
  const sidebarIsDark = isDarkColor(sidebar);

  // Bề mặt trang & thẻ (card/popover/muted/border) tự tính hài hoà với màu nền người dùng chọn.
  const foreground = pageIsDark ? '#F4F4F6' : '#18181B';
  const mutedFg = pageIsDark ? '#A1A1AA' : '#64748B';
  const cardBg = pageIsDark ? mixHex(background, '#FFFFFF', 0.045) : '#FFFFFF';
  const popoverBg = pageIsDark ? mixHex(background, '#FFFFFF', 0.065) : '#FFFFFF';
  const mutedBg = pageIsDark ? mixHex(background, '#FFFFFF', 0.08) : mixHex(background, '#0F172A', 0.035);
  const secondaryBg = pageIsDark ? mixHex(background, '#FFFFFF', 0.1) : mixHex(background, '#0F172A', 0.045);
  const borderHex = pageIsDark ? mixHex(background, '#FFFFFF', 0.13) : mixHex(background, '#0F172A', 0.1);
  const inputHex = pageIsDark ? mixHex(background, '#FFFFFF', 0.16) : mixHex(background, '#0F172A', 0.13);

  // Nền vùng nội dung chính: nền trắng tinh khiết nếu background là #FFFFFF, hoặc theo màu trang tùy chỉnh.
  const mainSurfaceBg =
    !pageIsDark && background === '#FFFFFF'
      ? '#FFFFFF'
      : pageIsDark
        ? background
        : background;

  // Điểm nhấn & nút hành động chính
  const primaryFg = pickContrastingForeground(accent);
  const primaryHover = computeHoverHex(accent, pageIsDark);
  const primarySoftHex = pageIsDark ? mixHex(background, accent, 0.18) : mixHex('#FFFFFF', accent, 0.08);
  const primarySoftBorderHex = pageIsDark ? mixHex(background, accent, 0.34) : mixHex('#FFFFFF', accent, 0.22);

  const btnPrimaryFg = pickContrastingForeground(button);
  const btnPrimaryHover = computeHoverHex(button, pageIsDark);
  const btnPrimaryActive = mixHex(btnPrimaryHover, '#000000', 0.1);

  // Header & đường viền đầu trang
  const headerBg = pageIsDark ? mixHex(background, '#FFFFFF', 0.03) : '#FFFFFF';
  const headerBorder = borderHex;

  // Token chuyên biệt cho Cây Menu Dual-Rail (Cột trái 56px + Cột phải 204px)
  const sidebarRailBg = sidebarIsDark
    ? mixHex(sidebar, '#000000', 0.22)
    : sidebar === '#FFFFFF'
      ? '#F8F7F7'
      : mixHex(sidebar, '#0F172A', 0.045);
  const sidebarFg = sidebarIsDark ? '#E4E4E7' : '#334155';
  const sidebarHeadingFg = sidebarIsDark ? '#FAFAFA' : '#0F172A';
  const sidebarMuted = sidebarIsDark ? '#94A3B8' : '#64748B';
  const sidebarBorder = sidebarIsDark ? mixHex(sidebar, '#FFFFFF', 0.1) : mixHex(sidebar, '#0F172A', 0.09);
  const sidebarHoverBg = sidebarIsDark ? mixHex(sidebar, '#FFFFFF', 0.07) : mixHex(sidebar, '#0F172A', 0.04);
  const sidebarGroupBg = sidebarIsDark ? mixHex(sidebar, '#FFFFFF', 0.045) : mixHex(sidebar, '#0F172A', 0.028);
  const sidebarGroupHoverBg = sidebarIsDark ? mixHex(sidebar, '#FFFFFF', 0.09) : mixHex(sidebar, '#0F172A', 0.055);
  const sidebarGroupActiveBg = sidebarIsDark
    ? mixHex(sidebar, accent, 0.18)
    : mixHex(sidebar, accent, 0.07);
  const sidebarActiveAccent = sidebarIsDark ? mixHex(accent, '#FFFFFF', 0.18) : accent;
  const sidebarActiveBg = sidebarIsDark
    ? mixHex(sidebar, accent, 0.2)
    : mixHex(sidebar, accent, 0.095);
  const sidebarActiveFg = sidebarIsDark
    ? mixHex(accent, '#FFFFFF', 0.42)
    : wcagContrast(accent, sidebarActiveBg) >= 4.2
      ? accent
      : mixHex(accent, '#000000', 0.18);
  const sidebarTreeLine = sidebarIsDark ? mixHex(sidebar, '#FFFFFF', 0.14) : mixHex(sidebar, '#0F172A', 0.12);
  const sidebarTreeLineActive = sidebarIsDark ? mixHex(accent, '#FFFFFF', 0.15) : mixHex(accent, '#FFFFFF', 0.2);

  // Thanh cuộn thích ứng độ tương phản
  const scrollbarThumb = pageIsDark ? 'rgb(148 163 184 / 0.35)' : 'rgb(100 116 139 / 0.38)';
  const accentRgb = hexToRgbTriplet(accent);

  const radiusMeta = RADIUS_VALUES[appearance.radius] ?? RADIUS_VALUES.default;

  const cssVars: Record<string, string> = {
    // Tailwind / shadcn HSL triplets
    '--background': hexToHslTriplet(background, '0 0% 100%'),
    '--foreground': hexToHslTriplet(foreground, '240 10% 10%'),
    '--card': hexToHslTriplet(cardBg, '0 0% 100%'),
    '--card-foreground': hexToHslTriplet(foreground, '240 10% 10%'),
    '--popover': hexToHslTriplet(popoverBg, '0 0% 100%'),
    '--popover-foreground': hexToHslTriplet(foreground, '240 10% 10%'),
    '--primary': hexToHslTriplet(accent, '359 71% 50%'),
    '--primary-foreground': hexToHslTriplet(primaryFg, '0 0% 100%'),
    '--primary-hover': hexToHslTriplet(primaryHover, '359 73% 43%'),
    '--primary-soft': hexToHslTriplet(primarySoftHex, '0 85% 97%'),
    '--primary-soft-border': hexToHslTriplet(primarySoftBorderHex, '0 78% 90%'),
    '--btn-primary': hexToHslTriplet(button, '11 78% 59%'),
    '--btn-primary-hover': hexToHslTriplet(btnPrimaryHover, '11 72% 51%'),
    '--btn-primary-active': hexToHslTriplet(btnPrimaryActive, '11 72% 45%'),
    '--btn-primary-foreground': hexToHslTriplet(btnPrimaryFg, '0 0% 100%'),
    '--secondary': hexToHslTriplet(secondaryBg, '240 5% 96%'),
    '--secondary-foreground': hexToHslTriplet(foreground, '240 10% 10%'),
    '--muted': hexToHslTriplet(mutedBg, '240 5% 96%'),
    '--muted-foreground': hexToHslTriplet(mutedFg, '215 16% 47%'),
    '--accent': hexToHslTriplet(primarySoftHex, '0 85% 97%'),
    '--accent-foreground': hexToHslTriplet(pageIsDark ? '#FAFAFA' : accent, '359 71% 50%'),
    '--destructive': isDarkMode ? '0 72.2% 50.6%' : '0 76% 46%',
    '--destructive-foreground': '0 0% 100%',
    '--border': hexToHslTriplet(borderHex, '240 6% 90%'),
    '--input': hexToHslTriplet(inputHex, '240 6% 87%'),
    '--ring': hexToHslTriplet(accent, '359 71% 50%'),

    // Raw brand & semantic surface hex tokens
    '--brand-accent': accent,
    '--brand-button': button,
    '--brand-button-hover': btnPrimaryHover,
    '--brand-background': background,
    '--brand-sidebar': sidebar,
    '--app-bg': mainSurfaceBg,
    '--app-header-bg': headerBg,
    '--app-header-border': headerBorder,
    '--selection-bg': `rgb(${accentRgb} / ${pageIsDark ? '0.28' : '0.16'})`,
    '--scrollbar-thumb': scrollbarThumb,
    '--scrollbar-track': 'transparent',

    // Sidebar semantic tokens (Dual-Rail)
    '--sidebar-rail-bg': sidebarRailBg,
    '--sidebar-bg': sidebar,
    '--sidebar-fg': sidebarFg,
    '--sidebar-heading-fg': sidebarHeadingFg,
    '--sidebar-muted': sidebarMuted,
    '--sidebar-border': sidebarBorder,
    '--sidebar-hover-bg': sidebarHoverBg,
    '--sidebar-hover-fg': sidebarHeadingFg,
    '--sidebar-group-bg': sidebarGroupBg,
    '--sidebar-group-hover-bg': sidebarGroupHoverBg,
    '--sidebar-group-active-bg': sidebarGroupActiveBg,
    '--sidebar-active-bg': sidebarActiveBg,
    '--sidebar-active-fg': sidebarActiveFg,
    '--sidebar-active-bar': sidebarActiveAccent,
    '--sidebar-tree-line': sidebarTreeLine,
    '--sidebar-tree-line-active': sidebarTreeLineActive,
    '--sidebar-icon-badge-bg': sidebarIsDark ? mixHex(sidebar, '#FFFFFF', 0.08) : mixHex(sidebar, gray.gray12, 0.055),
    '--sidebar-icon-badge-active-bg': accent,
    '--sidebar-icon-badge-active-fg': primaryFg,

    // Shape token
    '--radius': radiusMeta.rem,
  };

  if (material === 'glass') Object.assign(cssVars, glassTokens(accent, isDarkMode));

  return {
    cssVars,
    sidebarIsDark,
    pageIsDark,
    accentContrastOnPage: getContrastRatio(accent, background),
    buttonContrastWithFg: getContrastRatio(button, btnPrimaryFg),
  };
}

/**
 * Lớp kính mờ cho khung ứng dụng: menu, đầu trang và thẻ trang chủ trở thành bề mặt trong suốt
 * nổi trên nền ánh sáng (vẽ ở `index.css`, `html[data-material='glass']`).
 * Chữ phụ được đẩy đậm hơn bản phẳng để vẫn đạt WCAG AA khi nền phía sau sáng tối thay đổi.
 */
const GLASS_ONLY_VARS = [
  '--glass-bg', '--glass-bg-focal', '--glass-bg-strong', '--glass-rim', '--glass-edge', '--glass-divider',
  '--glass-fill', '--glass-fill-hover', '--glass-shadow',
];

function glassTokens(accent: string, isDarkMode: boolean): Record<string, string> {
  if (isDarkMode) {
    const activeFg = mixHex(accent, '#FFFFFF', 0.42);
    return {
      '--app-bg': 'transparent',
      '--app-header-bg': 'rgb(17 19 27 / 0.5)',
      '--muted-foreground': hexToHslTriplet('#AEB5C4'),
      '--app-header-border': 'rgb(255 255 255 / 0.07)',
      '--sidebar-rail-bg': 'rgb(8 9 14 / 0.3)',
      '--sidebar-bg': 'rgb(20 22 31 / 0.44)',
      '--sidebar-fg': '#D9DCE5',
      '--sidebar-heading-fg': '#F7F8FB',
      '--sidebar-muted': '#9AA3B5',
      '--sidebar-border': 'rgb(255 255 255 / 0.07)',
      '--sidebar-hover-bg': 'rgb(255 255 255 / 0.06)',
      '--sidebar-group-bg': 'rgb(255 255 255 / 0.05)',
      '--sidebar-active-bg': 'rgb(255 255 255 / 0.1)',
      '--sidebar-active-fg': activeFg,
      '--sidebar-active-bar': activeFg,
      '--sidebar-icon-badge-bg': 'rgb(255 255 255 / 0.08)',
      '--glass-bg': 'rgb(22 24 33 / 0.46)',
      '--glass-bg-focal': 'rgb(26 28 38 / 0.42)',
      '--glass-bg-strong': 'rgb(26 28 38 / 0.72)',
      '--glass-rim': 'rgb(255 255 255 / 0.1)',
      '--glass-edge': 'rgb(255 255 255 / 0.12)',
      '--glass-divider': 'rgb(255 255 255 / 0.07)',
      '--glass-fill': 'rgb(255 255 255 / 0.05)',
      '--glass-fill-hover': 'rgb(255 255 255 / 0.09)',
      '--glass-shadow': '0 18px 40px -24px rgb(0 0 0 / 0.7), 0 2px 6px -2px rgb(0 0 0 / 0.35)',
    };
  }
  return {
    '--app-bg': 'transparent',
    '--app-header-bg': 'rgb(255 255 255 / 0.42)',
    '--muted-foreground': hexToHslTriplet('#4C576A'),
    '--app-header-border': 'rgb(30 35 60 / 0.07)',
    '--sidebar-rail-bg': 'rgb(255 255 255 / 0.28)',
    '--sidebar-bg': 'rgb(255 255 255 / 0.5)',
    '--sidebar-fg': '#2B3445',
    '--sidebar-heading-fg': '#0F172A',
    '--sidebar-muted': '#556074',
    '--sidebar-border': 'rgb(30 35 60 / 0.07)',
    '--sidebar-hover-bg': 'rgb(255 255 255 / 0.62)',
    '--sidebar-group-bg': 'rgb(255 255 255 / 0.6)',
    '--sidebar-active-bg': 'rgb(255 255 255 / 0.92)',
    '--sidebar-active-fg': accent,
    '--sidebar-active-bar': accent,
    '--sidebar-icon-badge-bg': 'rgb(255 255 255 / 0.7)',
    '--glass-bg': 'rgb(255 255 255 / 0.55)',
    '--glass-bg-focal': 'rgb(255 255 255 / 0.46)',
    '--glass-bg-strong': 'rgb(255 255 255 / 0.76)',
    '--glass-rim': 'rgb(255 255 255 / 0.75)',
    '--glass-edge': 'rgb(255 255 255 / 0.95)',
    '--glass-divider': 'rgb(30 35 60 / 0.07)',
    '--glass-fill': 'rgb(255 255 255 / 0.5)',
    '--glass-fill-hover': 'rgb(255 255 255 / 0.85)',
    '--glass-shadow': '0 18px 40px -26px rgb(40 30 60 / 0.35), 0 2px 6px -3px rgb(40 30 60 / 0.12)',
  };
}

/** Ghi toàn bộ biến CSS, thuộc tính dữ liệu và `<meta name="color-scheme">` lên document. */
export function applyThemeToDocument(
  brand: CustomBrandColor,
  resolvedMode: ThemeMode,
  modePreference: 'light' | 'dark' | 'system',
  appearance: ThemeAppearanceConfig = DEFAULT_APPEARANCE,
  material: ThemeMaterial = 'solid',
): ComputedThemeTokens {
  const computed = computeThemeTokens(brand, resolvedMode, appearance, material);
  if (typeof document === 'undefined') return computed;

  const root = document.documentElement;
  for (const [key, val] of Object.entries(computed.cssVars)) {
    root.style.setProperty(key, val);
  }

  root.classList.toggle('dark', resolvedMode === 'dark');
  root.style.colorScheme = resolvedMode;
  root.style.accentColor = brand.accent;
  root.dataset.themeMode = resolvedMode;
  root.dataset.sidebarTone = computed.sidebarIsDark ? 'dark' : 'light';
  root.dataset.density = appearance.density;
  root.dataset.radius = appearance.radius;
  root.dataset.material = material;
  if (material !== 'glass') {
    for (const key of GLASS_ONLY_VARS) root.style.removeProperty(key);
  }

  // Đồng bộ <meta name="color-scheme"> theo chuẩn modern-web-guidance (dark-mode-toggle)
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = modePreference === 'system' ? 'light dark' : modePreference;
  }

  return computed;
}
