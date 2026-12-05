/**
 * Kiểu dữ liệu và thư viện preset giao diện đa dạng cho SHD OneERP.
 * Sử dụng kết hợp `culori` (OKLCH/HSL + kiểm tra tương phản WCAG) và `@radix-ui/colors`.
 */

/** Chế độ sáng/tối thực tế đang hiển thị trên giao diện. */
export type ThemeMode = 'light' | 'dark';

/** Tùy chọn chế độ sáng/tối của người dùng (3 trạng thái: Sáng / Tối / Theo hệ thống). */
export type ThemeModePreference = 'light' | 'dark' | 'system';

/** Kiểu bo góc cho toàn bộ điều khiển và thẻ giao diện. */
export type ThemeRadius = 'sharp' | 'default' | 'rounded' | 'pill';

/** Mật độ hiển thị giao diện. */
export type ThemeDensity = 'compact' | 'comfortable' | 'spacious';

/** Chất liệu bề mặt khung ứng dụng: phẳng (đặc) hoặc kính mờ (glassmorphism). */
export type ThemeMaterial = 'solid' | 'glass';

/** Phân nhóm bộ giao diện trong Theme Studio. */
export type ThemePresetCategory = 'brand' | 'enterprise' | 'modern' | 'dark';

/** Một bộ màu thương hiệu tùy chỉnh (4 lớp màu độc lập). */
export interface CustomBrandColor {
  /** Màu điểm nhấn (active menu, tab, focus ring, liên kết, huy hiệu thương hiệu). */
  accent: string;
  /** Màu nút hành động chính (vd. đỏ cam nhạt `#E86245` mặc định của SHD). */
  button: string;
  /** Màu nền trang chính. */
  background: string;
  /** Màu nền thanh điều hướng (sidebar). */
  sidebar: string;
}

/** Cấu hình hình khối & mật độ bổ sung cho giao diện. */
export interface ThemeAppearanceConfig {
  radius: ThemeRadius;
  density: ThemeDensity;
}

/** Một bộ preset giao diện đầy đủ cả phiên bản Sáng và Tối. */
export interface ThemePreset {
  /** Mã preset, dùng làm khoá lưu trữ. */
  id: string;
  /** Tên hiển thị (tiếng Việt). */
  name: string;
  /** Mô tả ngắn. */
  description: string;
  /** Nhóm phân loại để lọc nhanh trong Theme Studio. */
  category: ThemePresetCategory;
  /** Nhãn nổi bật ngắn gọn (tuỳ chọn, vd. "Mặc định", "TweakCN", "Pastel"). */
  badge?: string;
  /** Bảng màu phiên bản Sáng (Light). */
  colors: CustomBrandColor;
  /** Bảng màu phiên bản Tối (Dark) giữ đồng bộ tinh thần thương hiệu. */
  darkColors: CustomBrandColor;
  /** Chế độ mặc định khi chọn preset. */
  defaultMode: ThemeMode;
  /** Bo góc gợi ý của preset (mặc định `'default'`). */
  defaultRadius?: ThemeRadius;
  /** Chất liệu khung (menu, đầu trang, trang chủ). Mặc định `'solid'`. */
  material?: ThemeMaterial;
}

/** Mã preset mặc định toàn hệ thống (dựa theo logo SHD). */
export const DEFAULT_THEME_PRESET_ID = 'shd-glass';

/** Cấu hình bo góc & mật độ mặc định. */
export const DEFAULT_APPEARANCE: ThemeAppearanceConfig = {
  radius: 'default',
  density: 'comfortable',
};

/** Giá trị CSS `--radius` ứng với từng kiểu bo góc. */
export const RADIUS_VALUES: Record<ThemeRadius, { label: string; rem: string; preview: string }> = {
  sharp: { label: 'Sắc nét', rem: '0.25rem', preview: '4px' },
  default: { label: 'Chuẩn ERP', rem: '0.5rem', preview: '8px' },
  rounded: { label: 'Mềm mại', rem: '0.75rem', preview: '12px' },
  pill: { label: 'Bo tròn', rem: '1rem', preview: '16px' },
};

/** Nhãn tiếng Việt cho mật độ giao diện. */
export const DENSITY_META: Record<ThemeDensity, { label: string; hint: string }> = {
  compact: { label: 'Gọn', hint: 'Ưu tiên nhiều dòng dữ liệu' },
  comfortable: { label: 'Tiêu chuẩn', hint: 'Cân bằng cho ERP' },
  spacious: { label: 'Thoáng', hint: 'Rộng rãi, dễ đọc' },
};

/** Nhãn phân nhóm preset trong Theme Studio. */
export const THEME_CATEGORY_LABELS: Record<ThemePresetCategory | 'all', string> = {
  all: 'Tất cả',
  brand: 'Thương hiệu SHD',
  enterprise: 'Doanh nghiệp',
  modern: 'Hiện đại',
  dark: 'Tối chuyên sâu',
};

/**
 * Thư viện 14 bộ giao diện (lấy cảm hứng từ logo SHD, TweakCN, Radix Colors,
 * Catppuccin, Nord và Tokyo Night).
 * Mặc định: **SHD Kính Mờ** — khung kính mờ trên nền ánh sáng thương hiệu, điểm nhấn đỏ logo
 * `#D92528`, nút hành động đỏ cam nhạt `#E86245`.
 */
export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'shd-glass',
    name: 'SHD Kính Mờ',
    description: 'Menu & trang chủ kính mờ trên nền ánh đỏ SHD, đổi sắc theo giờ trong ngày',
    category: 'brand',
    badge: 'Mặc định',
    colors: {
      accent: '#D92528',
      button: '#E86245',
      background: '#EDEFF4',
      sidebar: '#F6F7FA',
    },
    darkColors: {
      accent: '#EF4447',
      button: '#F27254',
      background: '#0B0C11',
      sidebar: '#14161D',
    },
    defaultMode: 'light',
    defaultRadius: 'default',
    material: 'glass',
  },
  {
    id: 'shd-crimson',
    name: 'SHD Đỏ Chuẩn',
    description: 'Nền trắng tinh khiết, điểm nhấn đỏ logo SHD, nút đỏ cam nhạt',
    category: 'brand',
    badge: 'Phẳng',
    colors: {
      accent: '#D92528',
      button: '#E86245',
      background: '#FFFFFF',
      sidebar: '#FFFFFF',
    },
    darkColors: {
      accent: '#EF4447',
      button: '#F27254',
      background: '#0E1014',
      sidebar: '#14171D',
    },
    defaultMode: 'light',
    defaultRadius: 'default',
  },
  {
    id: 'shd-executive',
    name: 'SHD Đỏ — Menu Đậm',
    description: 'Nền trắng, điểm nhấn đỏ SHD, nút đỏ cam nhạt & menu than sâu',
    category: 'brand',
    badge: 'Tương phản',
    colors: {
      accent: '#D92528',
      button: '#E86245',
      background: '#FFFFFF',
      sidebar: '#18181B',
    },
    darkColors: {
      accent: '#EF4447',
      button: '#F27254',
      background: '#0D0E12',
      sidebar: '#121318',
    },
    defaultMode: 'light',
    defaultRadius: 'default',
  },
  {
    id: 'modern-minimal',
    name: 'Modern Minimal',
    description: 'Tối giản hiện đại kiểu Linear/TweakCN, sắc độ trung tính tinh gọn',
    category: 'enterprise',
    badge: 'Tối giản',
    colors: {
      accent: '#18181B',
      button: '#27272A',
      background: '#FFFFFF',
      sidebar: '#FAFAFA',
    },
    darkColors: {
      accent: '#E4E4E7',
      button: '#F4F4F5',
      background: '#09090B',
      sidebar: '#111114',
    },
    defaultMode: 'light',
    defaultRadius: 'default',
  },
  {
    id: 'shd-navy',
    name: 'SHD Navy Cổ Điển',
    description: 'Xanh navy doanh nghiệp truyền thống, thanh menu xanh đậm',
    category: 'enterprise',
    colors: {
      accent: '#1E3A8A',
      button: '#2563EB',
      background: '#FFFFFF',
      sidebar: '#0F172A',
    },
    darkColors: {
      accent: '#60A5FA',
      button: '#3B82F6',
      background: '#0B1220',
      sidebar: '#070D19',
    },
    defaultMode: 'light',
    defaultRadius: 'default',
  },
  {
    id: 'nord-frost',
    name: 'Nord Frost',
    description: 'Phong cách Bắc Âu dịu mắt, sắc xanh băng thanh lịch và sạch sẽ',
    category: 'enterprise',
    colors: {
      accent: '#3B6EA5',
      button: '#4C82BC',
      background: '#F8FAFC',
      sidebar: '#FFFFFF',
    },
    darkColors: {
      accent: '#88C0D0',
      button: '#5E81AC',
      background: '#2E3440',
      sidebar: '#242933',
    },
    defaultMode: 'light',
    defaultRadius: 'default',
  },
  {
    id: 'emerald-corporate',
    name: 'Emerald Fresh',
    description: 'Xanh ngọc dịu mắt, giảm căng thẳng khi làm việc lâu với bảng số liệu',
    category: 'enterprise',
    colors: {
      accent: '#059669',
      button: '#10B981',
      background: '#FFFFFF',
      sidebar: '#F7FCFA',
    },
    darkColors: {
      accent: '#34D399',
      button: '#10B981',
      background: '#0A1411',
      sidebar: '#0E1C18',
    },
    defaultMode: 'light',
    defaultRadius: 'default',
  },
  {
    id: 'amber-paper',
    name: 'Amber Paper',
    description: 'Nền giấy kem ấm chống chói, điểm nhấn hổ phách & nút cam ấm',
    category: 'modern',
    badge: 'Dịu mắt',
    colors: {
      accent: '#C2590C',
      button: '#EA7334',
      background: '#FFFDF9',
      sidebar: '#FAF6EE',
    },
    darkColors: {
      accent: '#F59E0B',
      button: '#FB923C',
      background: '#14110E',
      sidebar: '#1B1612',
    },
    defaultMode: 'light',
    defaultRadius: 'rounded',
  },
  {
    id: 'rose-quartz',
    name: 'Rose Quartz',
    description: 'Sắc hồng đỏ hiện đại, mềm mại và giàu năng lượng tích cực',
    category: 'modern',
    colors: {
      accent: '#E11D48',
      button: '#F45B69',
      background: '#FFFFFF',
      sidebar: '#FFF9FA',
    },
    darkColors: {
      accent: '#FB7185',
      button: '#F43F5E',
      background: '#140D10',
      sidebar: '#1B1115',
    },
    defaultMode: 'light',
    defaultRadius: 'rounded',
  },
  {
    id: 'royal-amethyst',
    name: 'Royal Amethyst',
    description: 'Tím thạch anh hiện đại kiểu SaaS, nổi bật và tinh tế',
    category: 'modern',
    colors: {
      accent: '#6D28D9',
      button: '#8B5CF6',
      background: '#FFFFFF',
      sidebar: '#FAF8FF',
    },
    darkColors: {
      accent: '#A78BFA',
      button: '#8B5CF6',
      background: '#0F0D18',
      sidebar: '#151221',
    },
    defaultMode: 'light',
    defaultRadius: 'rounded',
  },
  {
    id: 'ocean-teal',
    name: 'Ocean Teal',
    description: 'Xanh đại dương trong trẻo, cân bằng giữa tập trung và thoải mái',
    category: 'modern',
    colors: {
      accent: '#0D9488',
      button: '#14B8A6',
      background: '#FFFFFF',
      sidebar: '#F5FCFB',
    },
    darkColors: {
      accent: '#2DD4BF',
      button: '#14B8A6',
      background: '#091416',
      sidebar: '#0E1D21',
    },
    defaultMode: 'light',
    defaultRadius: 'default',
  },
  {
    id: 'obsidian-crimson',
    name: 'Obsidian SHD',
    description: 'Chế độ tối chuẩn SHD: nền than sâu, điểm nhấn đỏ & nút đỏ cam',
    category: 'dark',
    badge: 'Dark SHD',
    colors: {
      accent: '#D92528',
      button: '#E86245',
      background: '#FFFFFF',
      sidebar: '#18181B',
    },
    darkColors: {
      accent: '#EF4447',
      button: '#F27254',
      background: '#0D0E12',
      sidebar: '#14161D',
    },
    defaultMode: 'dark',
    defaultRadius: 'default',
  },
  {
    id: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    description: 'Bảng màu tối pastel nổi tiếng toàn cầu, cực kỳ êm mắt ban đêm',
    category: 'dark',
    badge: 'Pastel',
    colors: {
      accent: '#D20F39',
      button: '#FE640B',
      background: '#EFF1F5',
      sidebar: '#E6E9EF',
    },
    darkColors: {
      accent: '#F38BA8',
      button: '#FAB387',
      background: '#1E1E2E',
      sidebar: '#181825',
    },
    defaultMode: 'dark',
    defaultRadius: 'rounded',
  },
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    description: 'Nền đêm xanh tím sắc nét, tương phản tối ưu cho màn hình lớn',
    category: 'dark',
    colors: {
      accent: '#34548A',
      button: '#2E7DE9',
      background: '#F5F7FA',
      sidebar: '#EBEEF5',
    },
    darkColors: {
      accent: '#7AA2F7',
      button: '#BB9AF7',
      background: '#1A1B26',
      sidebar: '#16161E',
    },
    defaultMode: 'dark',
    defaultRadius: 'default',
  },
];

export function getPresetById(id: string | null | undefined): ThemePreset {
  return THEME_PRESETS.find((p) => p.id === id) ?? THEME_PRESETS[0];
}
