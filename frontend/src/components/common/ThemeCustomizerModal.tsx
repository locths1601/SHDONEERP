import { useEffect, useMemo, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/contexts/ThemeContext';
import {
  DEFAULT_THEME_PRESET_ID,
  DENSITY_META,
  RADIUS_VALUES,
  THEME_CATEGORY_LABELS,
  THEME_PRESETS,
  type CustomBrandColor,
  type ThemeDensity,
  type ThemeModePreference,
  type ThemePreset,
  type ThemePresetCategory,
  type ThemeRadius,
} from '@/types/theme';
import {
  RADIX_ACCENT_SWATCHES,
  RADIX_SURFACE_SWATCHES,
  computeThemeTokens,
  isDarkColor,
  normalizeHex,
} from '@/lib/themeEngine';
import { toast } from '@/lib/notify';
import { cn } from '@/lib/utils';

interface ColorPickerFieldProps {
  label: string;
  hint: string;
  color: string;
  onChange: (hex: string) => void;
  swatches: { name: string; hex: string }[];
  align?: 'start' | 'center' | 'end';
}

function ColorPickerField({
  label,
  hint,
  color,
  onChange,
  swatches,
  align = 'start',
}: ColorPickerFieldProps) {
  const [hexInput, setHexInput] = useState(color.replace(/^#/, '').toUpperCase());

  useEffect(() => {
    setHexInput(color.replace(/^#/, '').toUpperCase());
  }, [color]);

  const handlePickerChange = (nextHex: string) => {
    const clean = nextHex.toUpperCase();
    setHexInput(clean.replace(/^#/, ''));
    onChange(clean);
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[11px] font-semibold text-foreground truncate">{label}</span>
        <span className="text-[10px] font-mono text-muted-foreground uppercase">{color}</span>
      </div>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            title={`${label}: ${hint}`}
            className="w-full h-[26px] px-2 rounded-md border border-border bg-card hover:border-foreground/30 transition-colors flex items-center gap-2 text-xs shadow-2xs cursor-pointer"
          >
            <span
              className="h-4 w-4 rounded-sm border border-black/15 dark:border-white/20 shrink-0 shadow-2xs"
              style={{ backgroundColor: color }}
            />
            <span className="text-[11px] text-muted-foreground truncate flex-1 text-left">
              {hint}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align={align}
          className="w-64 p-3 rounded-xl border border-border bg-popover text-popover-foreground shadow-xl z-[70] space-y-3"
        >
          <div className="shd-color-picker">
            <HexColorPicker color={color} onChange={handlePickerChange} />
          </div>

          <div className="flex items-center gap-2">
            <span
              className="w-7 h-7 rounded-md border border-border shrink-0"
              style={{ backgroundColor: color }}
            />
            <div className="flex-1 flex items-center h-[23px] border border-border rounded-md px-2 bg-muted/40 focus-within:ring-1 focus-within:ring-ring">
              <span className="text-muted-foreground text-xs font-mono mr-1">#</span>
              <input
                type="text"
                value={hexInput}
                maxLength={6}
                aria-label={`Mã màu HEX cho ${label}`}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
                  setHexInput(raw);
                  if (raw.length === 6 || raw.length === 3) {
                    onChange(normalizeHex(`#${raw}`, color));
                  }
                }}
                className="w-full text-xs font-mono bg-transparent outline-none uppercase text-foreground"
              />
            </div>
          </div>

          <div>
            <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block mb-1.5">
              Bảng màu Radix gợi ý
            </span>
            <div className="grid grid-cols-6 gap-1.5">
              {swatches.map((s) => {
                const selected = color.toLowerCase() === s.hex.toLowerCase();
                return (
                  <button
                    key={`${s.name}-${s.hex}`}
                    type="button"
                    title={`${s.name} (${s.hex})`}
                    onClick={() => handlePickerChange(s.hex)}
                    className={cn(
                      'h-6 w-full rounded-md border transition-transform hover:scale-110 active:scale-95 flex items-center justify-center cursor-pointer',
                      selected
                        ? 'ring-2 ring-primary ring-offset-1 border-primary/50'
                        : 'border-black/15 dark:border-white/15',
                    )}
                    style={{ backgroundColor: s.hex }}
                  >
                    {selected && (
                      <Check
                        className={cn(
                          'w-3 h-3 stroke-[3]',
                          isDarkColor(s.hex) ? 'text-white' : 'text-slate-900',
                        )}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** Bản xem trước trực tiếp thu nhỏ của SHD OneERP ngay bên trong Theme Studio. */
function LiveThemePreview({
  colors,
  mode,
  radius,
  presetName,
}: {
  colors: CustomBrandColor;
  mode: 'light' | 'dark';
  radius: ThemeRadius;
  presetName: string;
}) {
  const computed = useMemo(
    () => computeThemeTokens(colors, mode, { radius, density: 'comfortable' }),
    [colors, mode, radius],
  );
  const v = computed.cssVars;
  const r = RADIUS_VALUES[radius]?.preview ?? '8px';

  return (
    <div className="rounded-xl border border-border overflow-hidden shadow-xs">
      <div
        className="flex h-[130px] short:h-[96px] text-[10px] select-none"
        style={{ backgroundColor: colors.background }}
      >
        {/* Mini Dual-Rail Sidebar (Cột trái 22px + Cột phải 90px) */}
        <div className="flex shrink-0 border-r" style={{ borderColor: v['--sidebar-border'] }}>
          <div
            className="w-[24px] shrink-0 py-2 flex flex-col items-center justify-between border-r"
            style={{
              backgroundColor: v['--sidebar-rail-bg'],
              borderColor: v['--sidebar-border'],
            }}
          >
            <div className="flex flex-col items-center gap-1.5">
              <span
                className="w-4 h-4 rounded-[4px] flex items-center justify-center font-black text-[6px] text-white"
                style={{ backgroundColor: '#D92528' }}
              >
                S
              </span>
              <span className="w-3.5 h-3.5 rounded-[4px] opacity-30" style={{ backgroundColor: v['--sidebar-muted'] }} />
              <span
                className="relative w-3.5 h-3.5 rounded-[4px]"
                style={{ backgroundColor: v['--sidebar-icon-badge-active-bg'] }}
              />
              <span className="w-3.5 h-3.5 rounded-[4px] opacity-30" style={{ backgroundColor: v['--sidebar-muted'] }} />
            </div>
            <span className="w-3.5 h-3.5 rounded-[4px] opacity-30" style={{ backgroundColor: v['--sidebar-muted'] }} />
          </div>

          <div
            className="w-[92px] shrink-0 p-2 flex flex-col gap-1"
            style={{
              backgroundColor: v['--sidebar-bg'],
              color: v['--sidebar-fg'],
            }}
          >
            <div className="font-bold text-[9.5px] truncate pb-1 border-b" style={{ color: v['--sidebar-heading-fg'], borderColor: v['--sidebar-border'] }}>
              Nhân sự (HRM)
            </div>
            <div
              className="relative px-1.5 py-0.5 font-semibold truncate"
              style={{
                backgroundColor: v['--sidebar-active-bg'],
                color: v['--sidebar-active-fg'],
                borderRadius: r,
              }}
            >
              <span
                className="absolute left-0 top-0.5 bottom-0.5 w-[2.5px] rounded-r-full"
                style={{ backgroundColor: v['--sidebar-active-bar'] }}
              />
              Danh sách NV
            </div>
            <div className="px-1.5 py-0.5 opacity-75 truncate">Hợp đồng</div>
            <div className="px-1.5 py-0.5 opacity-75 truncate">Lương & phụ cấp</div>
          </div>
        </div>

        {/* Mini Workspace */}
        <div className="flex-1 min-w-0 flex flex-col">
          <div
            className="h-7 px-3 border-b flex items-center justify-between gap-2"
            style={{
              backgroundColor: v['--app-header-bg'],
              borderColor: v['--app-header-border'],
            }}
          >
            <span
              className="font-semibold text-[10px] truncate"
              style={{ color: computed.pageIsDark ? '#F4F4F6' : '#18181B' }}
            >
              {presetName}
            </span>
            <span
              className="px-1.5 py-0.5 rounded-full text-[9px] font-semibold"
              style={{
                backgroundColor: `hsl(${v['--primary-soft']})`,
                color: colors.accent,
              }}
            >
              Đang xem thử
            </span>
          </div>

          <div className="flex-1 p-2.5 flex flex-col justify-between gap-2">
            <div className="flex items-center gap-2">
              <div
                className="h-2 w-16 rounded-full"
                style={{ backgroundColor: colors.accent }}
              />
              <div
                className="h-2 w-24 rounded-full opacity-20"
                style={{ backgroundColor: computed.pageIsDark ? '#FFFFFF' : '#0F172A' }}
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="px-2.5 py-1 text-[10px] font-semibold shadow-2xs"
                style={{
                  backgroundColor: colors.button,
                  color: `hsl(${v['--btn-primary-foreground']})`,
                  borderRadius: r,
                }}
              >
                + Thêm mới
              </span>
              <span
                className="px-2 py-1 text-[10px] font-medium border"
                style={{
                  borderColor: `hsl(${v['--border']})`,
                  color: computed.pageIsDark ? '#E4E4E7' : '#334155',
                  borderRadius: r,
                }}
              >
                Xuất Excel
              </span>
              <span
                className="ml-auto text-[9px] font-mono tabular-nums px-1.5 py-0.5 rounded border"
                style={{
                  borderColor: `hsl(${v['--border']})`,
                  color: computed.pageIsDark ? '#A1A1AA' : '#64748B',
                }}
                title="Độ tương phản WCAG của màu nhấn trên nền trang"
              >
                WCAG {computed.accentContrastOnPage.toFixed(1)}:1
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ThemeCustomizerModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const {
    theme,
    modePreference,
    systemMode,
    previewModePreference,
    previewThemeId,
    previewCustomBrand,
    previewAppearance,
    isPreviewCustom,
    activePreset,
    resolvedColors,
    setPreviewTheme,
    setPreviewCustomBrand,
    setPreviewModePreference,
    setPreviewAppearance,
    applyTheme,
    cancelPreview,
    resetToDefault,
    exportThemeConfig,
    importThemeConfig,
  } = useTheme();

  const [activeTab, setActiveTab] = useState<'presets' | 'custom'>('presets');
  const [category, setCategory] = useState<ThemePresetCategory | 'all'>('all');
  const [showImportBox, setShowImportBox] = useState(false);
  const [importText, setImportText] = useState('');

  const effectiveModePref: ThemeModePreference = previewModePreference ?? modePreference;

  const [brandAccent, setBrandAccent] = useState(resolvedColors.accent);
  const [brandButton, setBrandButton] = useState(resolvedColors.button);
  const [brandBg, setBrandBg] = useState(resolvedColors.background);
  const [brandSidebar, setBrandSidebar] = useState(resolvedColors.sidebar);

  // Đồng bộ 4 ô chọn màu mỗi khi người dùng mở modal hoặc đổi preset.
  useEffect(() => {
    setBrandAccent(resolvedColors.accent);
    setBrandButton(resolvedColors.button);
    setBrandBg(resolvedColors.background);
    setBrandSidebar(resolvedColors.sidebar);
  }, [resolvedColors.accent, resolvedColors.button, resolvedColors.background, resolvedColors.sidebar]);

  const filteredPresets = useMemo(
    () =>
      category === 'all'
        ? THEME_PRESETS
        : THEME_PRESETS.filter((p) => p.category === category),
    [category],
  );

  const pushCustomBrand = (patch: Partial<CustomBrandColor>) => {
    const next: CustomBrandColor = {
      accent: patch.accent ?? brandAccent,
      button: patch.button ?? brandButton,
      background: patch.background ?? brandBg,
      sidebar: patch.sidebar ?? brandSidebar,
    };
    setBrandAccent(next.accent);
    setBrandButton(next.button);
    setBrandBg(next.background);
    setBrandSidebar(next.sidebar);
    setPreviewCustomBrand(next);
  };

  const handleSelectPreset = (preset: ThemePreset) => {
    setPreviewTheme(preset.id);
  };

  const handleApply = () => {
    applyTheme();
    onOpenChange(false);
    toast.success('Đã áp dụng và lưu giao diện thành công');
  };

  const handleCancel = () => {
    cancelPreview();
    setShowImportBox(false);
    onOpenChange(false);
  };

  const handleResetDefault = () => {
    resetToDefault();
    toast.success('Đã khôi phục giao diện mặc định SHD (nền trắng, nhấn đỏ, nút đỏ cam nhạt)');
  };

  const handleCopyConfig = async () => {
    const json = exportThemeConfig();
    try {
      await navigator.clipboard.writeText(json);
      toast.success('Đã sao chép cấu hình giao diện JSON');
    } catch {
      toast.error('Không thể truy cập clipboard trình duyệt');
    }
  };

  const handleImportConfig = () => {
    if (!importText.trim()) return;
    const ok = importThemeConfig(importText);
    if (ok) {
      toast.success('Đã nạp cấu hình xem thử — nhấn Áp dụng để lưu');
      setShowImportBox(false);
      setImportText('');
    } else {
      toast.error('JSON giao diện không hợp lệ');
    }
  };

  const modeOptions: { value: ThemeModePreference; label: string; icon: React.ReactNode }[] = [
    { value: 'light', label: 'Sáng', icon: <Sun className="w-3.5 h-3.5" /> },
    { value: 'dark', label: 'Tối', icon: <Moon className="w-3.5 h-3.5" /> },
    {
      value: 'system',
      label: `Hệ thống (${systemMode === 'dark' ? 'Tối' : 'Sáng'})`,
      icon: <Monitor className="w-3.5 h-3.5" />,
    },
  ];

  const selectedPresetId = !isPreviewCustom ? (previewThemeId ?? activePreset?.id ?? null) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          handleCancel();
        } else {
          onOpenChange(true);
        }
      }}
    >
      <DialogContent className="max-w-[720px] w-[calc(100vw-24px)] p-0 sm:p-0 short:p-0 gap-0 rounded-2xl overflow-hidden shadow-2xl border-border bg-card text-card-foreground max-h-[90dvh] short:max-h-[96dvh] flex flex-col">
        {/* Header */}
        <div className="pl-5 pr-11 py-3.5 short:py-2.5 border-b border-border flex items-center justify-between gap-3 bg-muted/30 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-primary text-primary-foreground flex items-center justify-center shrink-0 shadow-xs">
              <Palette className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-sm sm:text-base font-bold text-foreground truncate">
                Theme Studio — Tuỳ biến giao diện
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5 truncate short:hidden">
                {THEME_PRESETS.length} bộ giao diện (SHD Kính Mờ, TweakCN, Radix, Catppuccin, Nord) & tuỳ chỉnh 4 lớp màu trực tiếp.
              </p>
            </div>
          </div>

          {/* 3-State Mode Switcher (Light / Dark / System) */}
          <div
            role="radiogroup"
            aria-label="Chế độ sáng tối"
            className="hidden sm:inline-flex items-center p-0.5 rounded-lg bg-muted border border-border shrink-0"
          >
            {modeOptions.map((opt) => {
              const active = effectiveModePref === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setPreviewModePreference(opt.value)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 h-[23px] rounded-md text-xs font-medium transition-all cursor-pointer whitespace-nowrap',
                    active
                      ? 'bg-card text-foreground shadow-2xs ring-1 ring-border'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mobile Mode Switcher + Live Preview + Studio Tabs */}
        <div className="px-5 pt-3 pb-2 space-y-2.5 border-b border-border/70 bg-card shrink-0">
          {/* Mobile 3-state mode switcher */}
          <div className="flex sm:hidden items-center p-0.5 rounded-lg bg-muted border border-border">
            {modeOptions.map((opt) => {
              const active = effectiveModePref === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPreviewModePreference(opt.value)}
                  className={cn(
                    'flex-1 inline-flex items-center justify-center gap-1 h-[23px] rounded-md text-xs font-medium transition-all cursor-pointer',
                    active
                      ? 'bg-card text-foreground shadow-2xs ring-1 ring-border'
                      : 'text-muted-foreground',
                  )}
                >
                  {opt.icon}
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Live Mini Preview */}
          <LiveThemePreview
            colors={resolvedColors}
            mode={theme}
            radius={previewAppearance.radius}
            presetName={
              previewCustomBrand
                ? 'Bảng màu tuỳ chỉnh riêng'
                : activePreset?.name ?? 'SHD Đỏ Chuẩn'
            }
          />

          {/* Main Studio Switcher Tabs */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-muted border border-border">
              <button
                type="button"
                onClick={() => setActiveTab('presets')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 h-[23px] rounded-md text-xs font-semibold transition-all cursor-pointer',
                  activeTab === 'presets'
                    ? 'bg-card text-primary shadow-2xs ring-1 ring-border'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Thư viện Theme ({THEME_PRESETS.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('custom')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 h-[23px] rounded-md text-xs font-semibold transition-all cursor-pointer',
                  activeTab === 'custom'
                    ? 'bg-card text-primary shadow-2xs ring-1 ring-border'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Tuỳ chỉnh màu & hình khối</span>
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyConfig}
                className="inline-flex items-center gap-1 h-[23px] px-2 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                title="Sao chép cấu hình JSON hiện tại"
              >
                <Copy className="w-3 h-3" />
                <span>Xuất JSON</span>
              </button>
              <button
                type="button"
                onClick={() => setShowImportBox((v) => !v)}
                className="inline-flex items-center gap-1 h-[23px] px-2 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                title="Nhập cấu hình JSON từ đồng nghiệp"
              >
                <Upload className="w-3 h-3" />
                <span>Nhập</span>
              </button>
            </div>
          </div>

          {showImportBox && (
            <div className="p-2.5 rounded-lg border border-border bg-muted/40 space-y-2">
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                rows={3}
                placeholder='Dán chuỗi JSON giao diện (vd. {"presetId":"shd-glass",...})'
                className="w-full rounded-md border border-border bg-card p-2 text-xs font-mono text-foreground outline-none focus:ring-1 focus:ring-ring"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="xs" onClick={() => setShowImportBox(false)}>
                  Đóng
                </Button>
                <Button type="button" size="xs" onClick={handleImportConfig} className="gap-1">
                  <Download className="w-3 h-3" /> Nạp xem thử
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3.5 scrollbar-thin">
          {activeTab === 'presets' ? (
            <div className="space-y-3">
              {/* Category Filter Chips */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {(['all', 'brand', 'enterprise', 'modern', 'dark'] as const).map((cat) => {
                  const active = category === cat;
                  const count =
                    cat === 'all'
                      ? THEME_PRESETS.length
                      : THEME_PRESETS.filter((p) => p.category === cat).length;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={cn(
                        'px-2.5 h-[23px] rounded-full text-xs font-medium border transition-colors shrink-0 cursor-pointer',
                        active
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted/60',
                      )}
                    >
                      {THEME_CATEGORY_LABELS[cat]} <span className="opacity-75">({count})</span>
                    </button>
                  );
                })}
              </div>

              {/* Presets Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredPresets.map((preset) => {
                  const isSelected = selectedPresetId === preset.id;
                  const swatchSet = preset.defaultMode === 'dark' ? preset.darkColors : preset.colors;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={cn(
                        'text-left p-2.5 rounded-xl border transition-all flex items-center gap-3 cursor-pointer group',
                        isSelected
                          ? 'border-primary bg-primary-soft/70 ring-1 ring-primary/30 shadow-2xs'
                          : 'border-border bg-card hover:border-foreground/25 hover:bg-muted/30',
                      )}
                    >
                      {/* 4-Color Swatch Strip: Accent | Button | Sidebar | Bg */}
                      <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg border border-border/80 bg-muted/40 shrink-0">
                        <span
                          className="w-4 h-4 rounded-[3px] border border-black/10"
                          title={`Điểm nhấn: ${swatchSet.accent}`}
                          style={{ backgroundColor: swatchSet.accent }}
                        />
                        <span
                          className="w-4 h-4 rounded-[3px] border border-black/10"
                          title={`Nút chính: ${swatchSet.button}`}
                          style={{ backgroundColor: swatchSet.button }}
                        />
                        <span
                          className="w-4 h-4 rounded-[3px] border border-black/10"
                          title={`Menu: ${swatchSet.sidebar}`}
                          style={{ backgroundColor: swatchSet.sidebar }}
                        />
                        <span
                          className="w-4 h-4 rounded-[3px] border border-black/10"
                          title={`Nền trang: ${swatchSet.background}`}
                          style={{ backgroundColor: swatchSet.background }}
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-xs text-foreground truncate">
                            {preset.name}
                          </span>
                          {preset.badge && (
                            <span
                              className={cn(
                                'px-1.5 py-0.5 rounded text-[9.5px] font-semibold leading-none shrink-0',
                                preset.id === DEFAULT_THEME_PRESET_ID
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-muted text-muted-foreground',
                              )}
                            >
                              {preset.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                          {preset.description}
                        </p>
                      </div>

                      <div className="shrink-0">
                        {isSelected ? (
                          <span className="h-5 w-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-2xs">
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                        ) : (
                          <span className="h-5 w-5 rounded-full border border-border block group-hover:border-foreground/40" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* 4-Layer Brand Color Studio */}
              <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-foreground uppercase tracking-wide">
                      Tuỳ chỉnh 4 lớp màu (react-colorful + Radix Colors)
                    </h4>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Tự động tính màu chữ tương phản WCAG và dải màu menu bằng không gian màu OKLCH.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <ColorPickerField
                    label="1. Điểm nhấn (Accent)"
                    hint="Menu đang mở, tab, focus"
                    color={brandAccent}
                    onChange={(hex) => pushCustomBrand({ accent: hex })}
                    swatches={RADIX_ACCENT_SWATCHES}
                    align="start"
                  />
                  <ColorPickerField
                    label="2. Nút hành động (Button)"
                    hint="Nút Lưu, Thêm mới, CTA"
                    color={brandButton}
                    onChange={(hex) => pushCustomBrand({ button: hex })}
                    swatches={RADIX_ACCENT_SWATCHES}
                    align="end"
                  />
                  <ColorPickerField
                    label="3. Nền trang chính"
                    hint="Vùng làm việc"
                    color={brandBg}
                    onChange={(hex) => pushCustomBrand({ background: hex })}
                    swatches={RADIX_SURFACE_SWATCHES}
                    align="start"
                  />
                  <ColorPickerField
                    label="4. Nền cây Menu (Sidebar)"
                    hint="Thanh điều hướng trái"
                    color={brandSidebar}
                    onChange={(hex) => pushCustomBrand({ sidebar: hex })}
                    swatches={RADIX_SURFACE_SWATCHES}
                    align="end"
                  />
                </div>

                {/* Quick Sidebar Style Presets */}
                <div className="flex items-center flex-wrap gap-1.5 pt-2 border-t border-border/60">
                  <span className="text-[11px] font-medium text-muted-foreground mr-1">
                    Kiểu nền Menu nhanh:
                  </span>
                  {[
                    { label: 'Trắng sạch', hex: '#FFFFFF' },
                    { label: 'Ánh đỏ nhẹ', hex: '#FFF8F8' },
                    { label: 'Cùng nền trang', hex: brandBg },
                    { label: 'Than đậm', hex: '#18181B' },
                    { label: 'Navy đậm', hex: '#0F172A' },
                  ].map((opt) => {
                    const active = brandSidebar.toLowerCase() === opt.hex.toLowerCase();
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => pushCustomBrand({ sidebar: opt.hex })}
                        className={cn(
                          'px-2.5 h-6 rounded-md text-[11px] border transition-colors cursor-pointer',
                          active
                            ? 'border-primary bg-primary-soft text-primary font-semibold'
                            : 'border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted/50',
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Border Radius & UI Density */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-border bg-card space-y-2">
                  <div className="text-xs font-bold text-foreground">Bo góc điều khiển</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(Object.keys(RADIUS_VALUES) as ThemeRadius[]).map((key) => {
                      const meta = RADIUS_VALUES[key];
                      const active = previewAppearance.radius === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setPreviewAppearance({ radius: key })}
                          className={cn(
                            'py-1.5 px-1 rounded-lg border text-center transition-all cursor-pointer flex flex-col items-center gap-1',
                            active
                              ? 'border-primary bg-primary-soft text-primary font-semibold'
                              : 'border-border text-muted-foreground hover:text-foreground hover:bg-muted/40',
                          )}
                        >
                          <span
                            className="w-5 h-3 border-2 border-current block"
                            style={{ borderRadius: meta.preview }}
                          />
                          <span className="text-[10.5px] leading-tight">{meta.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-border bg-card space-y-2">
                  <div className="text-xs font-bold text-foreground">Mật độ hiển thị</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(Object.keys(DENSITY_META) as ThemeDensity[]).map((key) => {
                      const meta = DENSITY_META[key];
                      const active = previewAppearance.density === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          title={meta.hint}
                          onClick={() => setPreviewAppearance({ density: key })}
                          className={cn(
                            'py-2 px-2 rounded-lg border text-center transition-all cursor-pointer',
                            active
                              ? 'border-primary bg-primary-soft text-primary font-semibold'
                              : 'border-border text-muted-foreground hover:text-foreground hover:bg-muted/40',
                          )}
                        >
                          <div className="text-xs leading-tight">{meta.label}</div>
                          <div className="text-[9.5px] opacity-75 mt-0.5 truncate">{meta.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 short:py-2 border-t border-border bg-muted/30 flex items-center justify-between gap-2 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleResetDefault}
            className="gap-1.5 text-xs text-muted-foreground hover:text-primary"
            title="Khôi phục SHD Đỏ Chuẩn (nền trắng, điểm nhấn đỏ, nút đỏ cam nhạt)"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Mặc định SHD</span>
            <span className="sm:hidden">Mặc định</span>
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCancel}
              className="gap-1.5 text-xs"
            >
              <X className="h-3.5 w-3.5" /> Huỷ bỏ
            </Button>

            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={handleApply}
              className="gap-1.5 text-xs font-semibold"
            >
              <Check className="h-3.5 w-3.5 stroke-[2.5]" /> Áp dụng & Lưu
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
