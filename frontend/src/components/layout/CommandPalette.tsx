import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  CornerDownLeft,
  KeyRound,
  Moon,
  Palette,
  PanelLeft,
  Search,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useSidebarStore } from '@/stores/sidebarStore';
import { useTheme } from '@/contexts/ThemeContext';
import { HOME_ITEM, NAV_GROUPS, canSeeNavItem, normalizeVi } from './navigation';
import { cn } from '@/lib/utils';

export const RECENT_ROUTES_KEY = 'shd_recent_routes_v1';

export function recordRecentRoute(pathname: string) {
  if (!pathname || pathname === '/login' || pathname === '/403') return;
  try {
    const raw = localStorage.getItem(RECENT_ROUTES_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    const next = [pathname, ...list.filter((p) => p !== pathname)].slice(0, 6);
    localStorage.setItem(RECENT_ROUTES_KEY, JSON.stringify(next));
  } catch {
    /* bỏ qua nếu trình duyệt chặn localStorage */
  }
}

function readRecentRoutes(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_ROUTES_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

interface PaletteEntry {
  id: string;
  section: string;
  label: string;
  subtitle?: string;
  icon: React.ReactNode;
  keywords: string;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenThemeCustomizer: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onOpenChange,
  onOpenThemeCustomizer,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const isAdmin = useAuthStore((s) => s.user?.isAdmin);
  const toggleSidebar = useSidebarStore((s) => s.toggleSidebar);
  const { theme, toggleTheme } = useTheme();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Mở bằng Ctrl+K / Cmd+K toàn cục
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const navEntries = useMemo<PaletteEntry[]>(() => {
    const items: PaletteEntry[] = [
      {
        id: `nav:${HOME_ITEM.href}`,
        section: 'Điều hướng phân hệ',
        label: HOME_ITEM.label,
        subtitle: 'Trang chủ điều hành',
        icon: HOME_ITEM.icon,
        keywords: `${HOME_ITEM.label} ${HOME_ITEM.keywords ?? ''} /`,
        onSelect: () => navigate(HOME_ITEM.href),
      },
    ];
    for (const g of NAV_GROUPS) {
      for (const item of g.items) {
        if (!canSeeNavItem(item, isAdmin, hasPermission)) continue;
        items.push({
          id: `nav:${item.href}`,
          section: g.label,
          label: item.label,
          subtitle: g.label,
          icon: item.icon,
          keywords: `${item.label} ${g.label} ${item.keywords ?? ''} ${item.href}`,
          onSelect: () => navigate(item.href),
        });
      }
    }
    return items;
  }, [hasPermission, isAdmin, navigate]);

  const quickActions = useMemo<PaletteEntry[]>(
    () => [
      {
        id: 'act:theme-mode',
        section: 'Thao tác nhanh',
        label: theme === 'dark' ? 'Chuyển sang giao diện Sáng (Light Mode)' : 'Chuyển sang giao diện Tối (Dark Mode)',
        subtitle: 'Hiển thị',
        icon: theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        keywords: 'dark mode light mode sang toi giao dien nen',
        onSelect: () => toggleTheme(),
      },
      {
        id: 'act:theme-customizer',
        section: 'Thao tác nhanh',
        label: 'Tuỳ chỉnh bảng màu thương hiệu',
        subtitle: 'Hiển thị',
        icon: <Palette className="w-4 h-4" />,
        keywords: 'tuy chinh mau sac theme preset brand',
        onSelect: () => onOpenThemeCustomizer(),
      },
      {
        id: 'act:sidebar',
        section: 'Thao tác nhanh',
        label: 'Thu gọn / Mở rộng thanh điều hướng (Ctrl+B)',
        subtitle: 'Không gian làm việc',
        icon: <PanelLeft className="w-4 h-4" />,
        keywords: 'sidebar menu thu gon mo rong ctrl b',
        onSelect: () => toggleSidebar(),
      },
      {
        id: 'act:account',
        section: 'Tài khoản',
        label: 'Tài khoản của tôi & Liên kết SSO',
        subtitle: '/account',
        icon: <User className="w-4 h-4" />,
        keywords: 'tai khoan ca nhan ho so sso microsoft google',
        onSelect: () => navigate('/account'),
      },
      {
        id: 'act:password',
        section: 'Tài khoản',
        label: 'Đổi mật khẩu đăng nhập',
        subtitle: '/change-password',
        icon: <KeyRound className="w-4 h-4" />,
        keywords: 'doi mat khau password bao mat',
        onSelect: () => navigate('/change-password'),
      },
    ],
    [theme, toggleTheme, onOpenThemeCustomizer, toggleSidebar, navigate]
  );

  const filtered = useMemo<PaletteEntry[]>(() => {
    const q = normalizeVi(query.trim());
    if (!q) {
      const recents = readRecentRoutes()
        .filter((r) => r !== location.pathname)
        .map((r) => navEntries.find((e) => e.id === `nav:${r}`))
        .filter((e): e is PaletteEntry => Boolean(e))
        .slice(0, 4)
        .map((e) => ({
          ...e,
          id: `recent:${e.id}`,
          section: 'Truy cập gần đây',
          icon: <Clock className="w-4 h-4" />,
        }));
      return [...recents, ...navEntries, ...quickActions];
    }
    return [...navEntries, ...quickActions].filter((e) =>
      normalizeVi(`${e.label} ${e.subtitle ?? ''} ${e.keywords}`).includes(q)
    );
  }, [query, navEntries, quickActions, location.pathname]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-cmd-idx="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!open) return null;

  const execute = (entry?: PaletteEntry) => {
    if (!entry) return;
    onOpenChange(false);
    entry.onSelect();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center pt-[10vh] short:pt-4 px-3 sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm nhanh chức năng và điều hướng"
    >
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
        onClick={() => onOpenChange(false)}
      />

      <div className="relative z-10 w-full max-w-xl rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl overflow-hidden flex flex-col max-h-[78dvh] short:max-h-[90dvh] animate-in fade-in zoom-in-95 duration-150">
        {/* Thanh tìm kiếm */}
        <div className="flex items-center gap-2.5 px-3.5 h-12 short:h-10 border-b border-border shrink-0">
          <Search className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
              } else if (e.key === 'Enter' && filtered[activeIndex]) {
                e.preventDefault();
                execute(filtered[activeIndex]);
              }
            }}
            placeholder="Tìm màn hình, nghiệp vụ, cấu hình hoặc thao tác nhanh (không dấu cũng được)…"
            autoCorrect="off"
            spellCheck={false}
            className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Xoá từ khoá"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-slate-500 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700">
            Esc
          </kbd>
        </div>

        {/* Kết quả */}
        <div ref={listRef} className="flex-1 overflow-y-auto overscroll-contain p-1.5 scrollbar-thin" role="listbox">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Không tìm thấy chức năng nào khớp với <span className="font-semibold text-slate-700 dark:text-slate-200">“{query}”</span>.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const showHeader = idx === 0 || filtered[idx - 1].section !== item.section;
              const active = idx === activeIndex;
              return (
                <React.Fragment key={item.id}>
                  {showHeader && (
                    <div className="px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none">
                      {item.section}
                    </div>
                  )}
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    data-cmd-idx={idx}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => execute(item)}
                    className={cn(
                      'w-full flex items-center justify-between gap-3 px-2.5 h-[30px] rounded-md text-left text-xs transition-colors cursor-pointer',
                      active
                        ? 'bg-primary-soft text-primary font-semibold'
                        : 'text-foreground hover:bg-muted/70'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className={cn(
                          'w-6 h-6 rounded-md flex items-center justify-center shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5',
                          active
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-muted-foreground'
                        )}
                      >
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                      {item.subtitle && item.subtitle !== item.section && (
                        <span className="hidden sm:inline truncate text-[11px] font-normal text-muted-foreground">
                          · {item.subtitle}
                        </span>
                      )}
                    </div>
                    <ArrowRight
                      className={cn(
                        'w-3.5 h-3.5 shrink-0 transition-transform',
                        active ? 'text-primary translate-x-0.5' : 'text-muted-foreground/40 opacity-0'
                      )}
                    />
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Chân hướng dẫn phím tắt */}
        <div className="px-3.5 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 font-mono text-[10px] bg-white dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700">↑↓</kbd>
              di chuyển
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 font-mono text-[10px] bg-white dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700">
                <CornerDownLeft className="w-2.5 h-2.5 inline" />
              </kbd>
              mở
            </span>
          </div>
          <span className="hidden sm:inline font-mono text-[10px] text-slate-400">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
};
