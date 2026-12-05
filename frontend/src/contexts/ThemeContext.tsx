import * as React from 'react';
import {
  DEFAULT_APPEARANCE,
  DEFAULT_THEME_PRESET_ID,
  THEME_PRESETS,
  getPresetById,
  type CustomBrandColor,
  type ThemeAppearanceConfig,
  type ThemeDensity,
  type ThemeMode,
  type ThemeModePreference,
  type ThemePreset,
  type ThemeRadius,
} from '@/types/theme';
import {
  applyThemeToDocument,
  deriveButtonFromAccent,
  normalizeHex,
} from '@/lib/themeEngine';

interface ThemeContextValue {
  /** Chế độ sáng/tối thực tế đang hiển thị (`'light' | 'dark'`). */
  theme: ThemeMode;
  /** Tuỳ chọn chế độ hiển thị người dùng chọn (`'light' | 'dark' | 'system'`). */
  modePreference: ThemeModePreference;
  /** Chế độ hệ điều hành hiện tại (phục vụ hiển thị "Hệ thống (Sáng/Tối)"). */
  systemMode: ThemeMode;
  /** Đổi nhanh qua lại giữa light / dark. */
  toggleTheme: () => void;
  /** Đặt chế độ cụ thể (`'light' | 'dark'`). */
  setTheme: (mode: ThemeMode) => void;
  /** Đặt chế độ 3 trạng thái (`'light' | 'dark' | 'system'`). */
  setModePreference: (pref: ThemeModePreference) => void;

  /** Id của preset đang xem thử (`null` = chưa đổi xem thử). */
  previewThemeId: string | null;
  /** Bộ màu tùy chỉnh đang xem thử (`null` = không ở chế độ custom xem thử). */
  previewCustomBrand: CustomBrandColor | null;
  /** Đang xem thử màu tùy chỉnh (không phải preset). */
  isPreviewCustom: boolean;
  /** Chế độ xem thử (nếu người dùng đang chọn thử trong Theme Studio). */
  previewModePreference: ThemeModePreference | null;
  /** Hình khối & mật độ đang xem thử. */
  previewAppearance: ThemeAppearanceConfig;
  /** Hình khối & mật độ đang được áp dụng chính thức. */
  appearance: ThemeAppearanceConfig;

  /** Chọn preset để xem thử. */
  setPreviewTheme: (presetId: string) => void;
  /** Đặt màu tùy chỉnh để xem thử. */
  setPreviewCustomBrand: (brand: CustomBrandColor) => void;
  /** Chọn chế độ sáng/tối/hệ thống để xem thử trong Theme Studio. */
  setPreviewModePreference: (pref: ThemeModePreference) => void;
  /** Đổi bo góc / mật độ xem thử trong Theme Studio. */
  setPreviewAppearance: (patch: Partial<ThemeAppearanceConfig>) => void;
  /** Áp dụng lựa chọn xem thử thành chính thức và lưu vào localStorage. */
  applyTheme: () => void;
  /** Huỷ bỏ xem thử, trở về giao diện đang áp dụng. */
  cancelPreview: () => void;
  /** Khôi phục ngay giao diện mặc định thương hiệu SHD (SHD Kính Mờ: khung kính, nhấn đỏ, nút đỏ cam nhạt). */
  resetToDefault: () => void;
  /** Xuất cấu hình giao diện hiện tại sang JSON để sao lưu/chia sẻ. */
  exportThemeConfig: () => string;
  /** Nhập cấu hình giao diện từ JSON và áp dụng vào xem thử. */
  importThemeConfig: (json: string) => boolean;

  /** Danh sách preset có sẵn. */
  presets: ThemePreset[];
  /** Id của preset đang được áp dụng (`null` nếu dùng màu tuỳ chỉnh). */
  appliedPresetId: string | null;
  /** Preset đang kích hoạt (hoặc đang xem thử) nếu không ở chế độ custom. */
  activePreset: ThemePreset | null;
  /** 4 mã màu hiện đang hiển thị (tính cả xem thử). */
  resolvedColors: CustomBrandColor;
}

const ThemeContext = React.createContext<ThemeContextValue | undefined>(undefined);

const STORAGE_KEY = 'shd-oneerp-theme';
const MODE_PREF_STORAGE_KEY = 'shd-oneerp-theme-mode-pref';
const BRAND_STORAGE_KEY = 'shd-oneerp-theme-brand';
const PRESET_STORAGE_KEY = 'shd-oneerp-theme-preset';
const APPEARANCE_STORAGE_KEY = 'shd-oneerp-theme-appearance';
const THEME_SCHEMA_VERSION_KEY = 'shd-oneerp-theme-v';
const CURRENT_SCHEMA_VERSION = '2';

function readSystemMode(): ThemeMode {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredModePreference(): ThemeModePreference {
  if (typeof window === 'undefined') return 'light';
  try {
    const pref = window.localStorage.getItem(MODE_PREF_STORAGE_KEY);
    if (pref === 'light' || pref === 'dark' || pref === 'system') return pref;

    const legacy = window.localStorage.getItem(STORAGE_KEY);
    if (legacy === 'dark' || legacy === 'light') return legacy;
  } catch {
    /* trình duyệt chặn storage */
  }
  // Mặc định theo nhận diện SHD: nền trắng (Light Mode).
  return 'light';
}

function readStoredPresetId(): string | null {
  if (typeof window === 'undefined') return DEFAULT_THEME_PRESET_ID;
  try {
    const version = window.localStorage.getItem(THEME_SCHEMA_VERSION_KEY);
    const savedPreset = window.localStorage.getItem(PRESET_STORAGE_KEY);
    const savedBrand = window.localStorage.getItem(BRAND_STORAGE_KEY);

    // Người dùng lần đầu (hoặc nâng cấp từ bản cũ chưa chọn preset riêng) -> mặc định SHD Đỏ Chuẩn.
    if (!savedPreset && !savedBrand) return DEFAULT_THEME_PRESET_ID;
    if (savedPreset && THEME_PRESETS.some((p) => p.id === savedPreset)) {
      return savedPreset;
    }
    if (!version && !savedPreset) return DEFAULT_THEME_PRESET_ID;
    return null;
  } catch {
    return DEFAULT_THEME_PRESET_ID;
  }
}

function readStoredBrand(): CustomBrandColor | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(BRAND_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CustomBrandColor>;
    if (!parsed.accent || !parsed.background || !parsed.sidebar) return null;
    const accent = normalizeHex(parsed.accent, '#D92528');
    return {
      accent,
      button: normalizeHex(parsed.button, deriveButtonFromAccent(accent)),
      background: normalizeHex(parsed.background, '#FFFFFF'),
      sidebar: normalizeHex(parsed.sidebar, '#FFFFFF'),
    };
  } catch {
    return null;
  }
}

function readStoredAppearance(): ThemeAppearanceConfig {
  if (typeof window === 'undefined') return DEFAULT_APPEARANCE;
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<ThemeAppearanceConfig>;
    const validRadius: ThemeRadius[] = ['sharp', 'default', 'rounded', 'pill'];
    const validDensity: ThemeDensity[] = ['compact', 'comfortable', 'spacious'];
    return {
      radius: parsed.radius && validRadius.includes(parsed.radius) ? parsed.radius : DEFAULT_APPEARANCE.radius,
      density: parsed.density && validDensity.includes(parsed.density) ? parsed.density : DEFAULT_APPEARANCE.density,
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

function resolveMode(pref: ThemeModePreference, sys: ThemeMode): ThemeMode {
  return pref === 'system' ? sys : pref;
}

function resolveBrandForState(
  presetId: string | null,
  customBrand: CustomBrandColor | null,
  mode: ThemeMode,
): CustomBrandColor {
  if (customBrand) return customBrand;
  const preset = getPresetById(presetId ?? DEFAULT_THEME_PRESET_ID);
  return mode === 'dark' ? preset.darkColors : preset.colors;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [systemMode, setSystemMode] = React.useState<ThemeMode>(readSystemMode);
  const [modePreference, setModePreferenceState] = React.useState<ThemeModePreference>(readStoredModePreference);
  const [appliedPresetId, setAppliedPresetId] = React.useState<string | null>(readStoredPresetId);
  const [appliedBrand, setAppliedBrand] = React.useState<CustomBrandColor | null>(() => {
    const presetId = readStoredPresetId();
    return presetId ? null : readStoredBrand();
  });
  const [appearance, setAppearanceState] = React.useState<ThemeAppearanceConfig>(readStoredAppearance);

  // Trạng thái xem thử (chưa áp dụng chính thức).
  const [previewThemeId, setPreviewThemeId] = React.useState<string | null>(null);
  const [previewCustomBrand, setPreviewCustomBrandState] = React.useState<CustomBrandColor | null>(null);
  const [previewModePreference, setPreviewModePreferenceState] = React.useState<ThemeModePreference | null>(null);
  const [previewAppearancePatch, setPreviewAppearancePatch] = React.useState<Partial<ThemeAppearanceConfig> | null>(null);

  const effectiveModePreference = previewModePreference ?? modePreference;
  const theme = resolveMode(effectiveModePreference, systemMode);

  const effectiveAppearance = React.useMemo<ThemeAppearanceConfig>(
    () => ({ ...appearance, ...(previewAppearancePatch ?? {}) }),
    [appearance, previewAppearancePatch],
  );

  const isPreviewCustom =
    previewCustomBrand !== null || (previewThemeId === null && appliedPresetId === null && appliedBrand !== null);

  const activePresetId = previewCustomBrand
    ? null
    : previewThemeId ?? appliedPresetId;

  const activePreset = React.useMemo(
    () => (activePresetId ? THEME_PRESETS.find((p) => p.id === activePresetId) ?? null : null),
    [activePresetId],
  );

  const resolvedColors = React.useMemo<CustomBrandColor>(() => {
    if (previewCustomBrand) return previewCustomBrand;
    if (previewThemeId) {
      return resolveBrandForState(previewThemeId, null, theme);
    }
    return resolveBrandForState(appliedPresetId, appliedBrand, theme);
  }, [previewCustomBrand, previewThemeId, appliedPresetId, appliedBrand, theme]);

  // Đồng bộ toàn bộ biến CSS, class `.dark` và `<meta name="color-scheme">` mỗi khi giao diện thay đổi.
  const material = activePreset?.material ?? 'solid';

  React.useEffect(() => {
    applyThemeToDocument(resolvedColors, theme, effectiveModePreference, effectiveAppearance, material);
  }, [resolvedColors, theme, effectiveModePreference, effectiveAppearance, material]);

  // Theo dõi thay đổi sáng/tối của hệ điều hành (theo chuẩn modern-web-guidance).
  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (ev: MediaQueryListEvent) => {
      setSystemMode(ev.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Đồng bộ khi người dùng đổi giao diện ở một tab trình duyệt khác.
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorage = (ev: StorageEvent) => {
      if (
        ev.key === STORAGE_KEY ||
        ev.key === MODE_PREF_STORAGE_KEY ||
        ev.key === PRESET_STORAGE_KEY ||
        ev.key === BRAND_STORAGE_KEY ||
        ev.key === APPEARANCE_STORAGE_KEY
      ) {
        setModePreferenceState(readStoredModePreference());
        const nextPreset = readStoredPresetId();
        setAppliedPresetId(nextPreset);
        setAppliedBrand(nextPreset ? null : readStoredBrand());
        setAppearanceState(readStoredAppearance());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const persistModePreference = React.useCallback(
    (pref: ThemeModePreference) => {
      setModePreferenceState(pref);
      setPreviewModePreferenceState(null);
      try {
        window.localStorage.setItem(MODE_PREF_STORAGE_KEY, pref);
        window.localStorage.setItem(THEME_SCHEMA_VERSION_KEY, CURRENT_SCHEMA_VERSION);
        if (pref === 'system') {
          window.localStorage.removeItem(STORAGE_KEY);
        } else {
          window.localStorage.setItem(STORAGE_KEY, pref);
        }
      } catch {
        /* bỏ qua nếu storage bị chặn */
      }
    },
    [],
  );

  const setTheme = React.useCallback(
    (mode: ThemeMode) => {
      persistModePreference(mode);
    },
    [persistModePreference],
  );

  const toggleTheme = React.useCallback(() => {
    const next: ThemeMode = theme === 'light' ? 'dark' : 'light';
    persistModePreference(next);
  }, [theme, persistModePreference]);

  const setPreviewTheme = React.useCallback((presetId: string) => {
    const preset = THEME_PRESETS.find((p) => p.id === presetId);
    setPreviewCustomBrandState(null);
    setPreviewThemeId(presetId);
    if (preset) {
      setPreviewModePreferenceState(preset.defaultMode);
      if (preset.defaultRadius) {
        setPreviewAppearancePatch((prev) => ({ ...(prev ?? {}), radius: preset.defaultRadius }));
      }
    }
  }, []);

  const setPreviewCustomBrand = React.useCallback((brand: CustomBrandColor) => {
    setPreviewThemeId(null);
    setPreviewCustomBrandState(brand);
  }, []);

  const setPreviewModePreference = React.useCallback((pref: ThemeModePreference) => {
    setPreviewModePreferenceState(pref);
  }, []);

  const setPreviewAppearance = React.useCallback((patch: Partial<ThemeAppearanceConfig>) => {
    setPreviewAppearancePatch((prev) => ({ ...(prev ?? {}), ...patch }));
  }, []);

  const applyTheme = React.useCallback(() => {
    const nextModePref = previewModePreference ?? modePreference;
    const nextAppearance = { ...appearance, ...(previewAppearancePatch ?? {}) };

    if (previewThemeId) {
      const preset = THEME_PRESETS.find((p) => p.id === previewThemeId);
      if (preset) {
        setAppliedPresetId(preset.id);
        setAppliedBrand(null);
        try {
          window.localStorage.setItem(PRESET_STORAGE_KEY, preset.id);
          window.localStorage.removeItem(BRAND_STORAGE_KEY);
        } catch {
          /* bỏ qua */
        }
      }
    } else if (previewCustomBrand) {
      setAppliedPresetId(null);
      setAppliedBrand(previewCustomBrand);
      try {
        window.localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify(previewCustomBrand));
        window.localStorage.removeItem(PRESET_STORAGE_KEY);
      } catch {
        /* bỏ qua */
      }
    }

    setAppearanceState(nextAppearance);
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(nextAppearance));
      window.localStorage.setItem(THEME_SCHEMA_VERSION_KEY, CURRENT_SCHEMA_VERSION);
    } catch {
      /* bỏ qua */
    }
    persistModePreference(nextModePref);

    setPreviewCustomBrandState(null);
    setPreviewThemeId(null);
    setPreviewModePreferenceState(null);
    setPreviewAppearancePatch(null);
  }, [
    appearance,
    modePreference,
    persistModePreference,
    previewAppearancePatch,
    previewCustomBrand,
    previewModePreference,
    previewThemeId,
  ]);

  const cancelPreview = React.useCallback(() => {
    setPreviewCustomBrandState(null);
    setPreviewThemeId(null);
    setPreviewModePreferenceState(null);
    setPreviewAppearancePatch(null);
  }, []);

  const resetToDefault = React.useCallback(() => {
    setAppliedPresetId(DEFAULT_THEME_PRESET_ID);
    setAppliedBrand(null);
    setAppearanceState(DEFAULT_APPEARANCE);
    setPreviewCustomBrandState(null);
    setPreviewThemeId(null);
    setPreviewModePreferenceState(null);
    setPreviewAppearancePatch(null);
    persistModePreference('light');
    try {
      window.localStorage.setItem(PRESET_STORAGE_KEY, DEFAULT_THEME_PRESET_ID);
      window.localStorage.removeItem(BRAND_STORAGE_KEY);
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(DEFAULT_APPEARANCE));
      window.localStorage.setItem(THEME_SCHEMA_VERSION_KEY, CURRENT_SCHEMA_VERSION);
    } catch {
      /* bỏ qua */
    }
  }, [persistModePreference]);

  const exportThemeConfig = React.useCallback(() => {
    return JSON.stringify(
      {
        version: CURRENT_SCHEMA_VERSION,
        modePreference: effectiveModePreference,
        presetId: activePresetId,
        customBrand: activePresetId ? null : resolvedColors,
        appearance: effectiveAppearance,
      },
      null,
      2,
    );
  }, [effectiveModePreference, activePresetId, resolvedColors, effectiveAppearance]);

  const importThemeConfig = React.useCallback((json: string): boolean => {
    try {
      const parsed = JSON.parse(json) as {
        modePreference?: ThemeModePreference;
        presetId?: string | null;
        customBrand?: Partial<CustomBrandColor> | null;
        appearance?: Partial<ThemeAppearanceConfig>;
      };
      if (parsed.modePreference && ['light', 'dark', 'system'].includes(parsed.modePreference)) {
        setPreviewModePreferenceState(parsed.modePreference);
      }
      if (parsed.presetId && THEME_PRESETS.some((p) => p.id === parsed.presetId)) {
        setPreviewThemeId(parsed.presetId);
        setPreviewCustomBrandState(null);
      } else if (parsed.customBrand?.accent && parsed.customBrand?.background && parsed.customBrand?.sidebar) {
        const accent = normalizeHex(parsed.customBrand.accent, '#D92528');
        setPreviewThemeId(null);
        setPreviewCustomBrandState({
          accent,
          button: normalizeHex(parsed.customBrand.button, deriveButtonFromAccent(accent)),
          background: normalizeHex(parsed.customBrand.background, '#FFFFFF'),
          sidebar: normalizeHex(parsed.customBrand.sidebar, '#FFFFFF'),
        });
      } else {
        return false;
      }
      if (parsed.appearance) {
        setPreviewAppearancePatch(parsed.appearance);
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  const value = React.useMemo<ThemeContextValue>(
    () => ({
      theme,
      modePreference,
      systemMode,
      toggleTheme,
      setTheme,
      setModePreference: persistModePreference,
      previewThemeId,
      previewCustomBrand,
      isPreviewCustom,
      previewModePreference,
      previewAppearance: effectiveAppearance,
      appearance,
      setPreviewTheme,
      setPreviewCustomBrand,
      setPreviewModePreference,
      setPreviewAppearance,
      applyTheme,
      cancelPreview,
      resetToDefault,
      exportThemeConfig,
      importThemeConfig,
      presets: THEME_PRESETS,
      appliedPresetId,
      activePreset,
      resolvedColors,
    }),
    [
      theme,
      modePreference,
      systemMode,
      toggleTheme,
      setTheme,
      persistModePreference,
      previewThemeId,
      previewCustomBrand,
      isPreviewCustom,
      previewModePreference,
      effectiveAppearance,
      appearance,
      setPreviewTheme,
      setPreviewCustomBrand,
      setPreviewModePreference,
      setPreviewAppearance,
      applyTheme,
      cancelPreview,
      resetToDefault,
      exportThemeConfig,
      importThemeConfig,
      appliedPresetId,
      activePreset,
      resolvedColors,
    ],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Hook truy cập ThemeContext.
 * @throws Nếu dùng ngoài `ThemeProvider`.
 */
export function useTheme(): ThemeContextValue {
  const context = React.useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme phải được dùng bên trong <ThemeProvider>.');
  }
  return context;
}

export { ThemeContext };
export type { ThemeContextValue };
