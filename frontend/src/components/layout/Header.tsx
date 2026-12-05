import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CircleHelp,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { useIsDesktopLayout } from '../../hooks/useMediaQuery';
import { useAuthStore } from '../../stores/authStore';
import { useSidebarStore } from '../../stores/sidebarStore';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { ThemeCustomizerModal } from '../common/ThemeCustomizerModal';
import { ShdLogo } from '../common/ShdLogo';
import { CommandPalette } from './CommandPalette';
import { useOffboardingInbox } from '@/features/hrm-offboarding/api';
import { usePendingHrActions } from '@/features/hrm-actions';
import { useMyDay } from '@/features/workTasks/hooks';
import { todayIso } from '@/features/workTasks/types';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import { useProductTour } from '../common/onboarding';
import { canSeeAnyCrmNav, CRM_TOUR_KEYS } from '@/features/crm/onboarding';

export const Header: React.FC = () => {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const logout = useAuthStore((state) => state.logout);
  const isCollapsed = useSidebarStore((state) => state.isCollapsed);
  const toggleSidebar = useSidebarStore((state) => state.toggleSidebar);
  const setMobileOpen = useSidebarStore((state) => state.setMobileOpen);
  const isDesktop = useIsDesktopLayout();
  const { restartTour } = useProductTour();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const canSeeCrm = canSeeAnyCrmNav(user?.isAdmin, hasPermission);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);

  const canViewTasks = Boolean(user && (user.isAdmin || hasPermission('task.item.view')));
  const { data: offboardingInbox = [] } = useOffboardingInbox();
  const { data: pendingHrActions = [] } = usePendingHrActions();
  const { data: myDay } = useMyDay(canViewTasks ? todayIso() : '');

  const approvalCount =
    offboardingInbox.length + pendingHrActions.filter((a) => a.canApprove).length;
  const overdueTaskCount = canViewTasks ? (myDay?.summary.overdueCount ?? 0) : 0;
  const taskReviewCount = canViewTasks
    ? (myDay?.summary.pendingMyReviewCount ?? 0) + (myDay?.summary.pendingMyApprovalCount ?? 0)
    : 0;

  const initials = (user?.fullName || user?.username || 'U')
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <>
      <header className="glass-shell h-14 short:h-12 bg-[var(--app-header-bg)] backdrop-blur border-b border-[var(--app-header-border)] px-3 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-30 shadow-2xs">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {isDesktop ? (
            <button
              type="button"
              onClick={toggleSidebar}
              className="h-[26px] w-[26px] -ml-1 inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors cursor-pointer shrink-0"
              title={isCollapsed ? 'Mở rộng thanh menu (Ctrl+B)' : 'Thu gọn thanh menu (Ctrl+B)'}
              aria-label={isCollapsed ? 'Mở rộng thanh menu' : 'Thu gọn thanh menu'}
            >
              {isCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="h-[26px] w-[26px] -ml-1 inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors cursor-pointer shrink-0"
                aria-label="Mở menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <Link to="/" aria-label="Trang chủ SHD OneERP" className="shrink-0">
                <ShdLogo variant="compact" size="sm" />
              </Link>
            </>
          )}

          {/* Nút mở Command Palette (Ctrl+K) — điều hướng nhanh toàn bộ 40+ màn hình ERP */}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Tìm nhanh chức năng (Ctrl+K)"
            title="Tìm nhanh chức năng và chuyển màn hình (Ctrl+K)"
            className="group flex items-center justify-between gap-2 h-[26px] px-2.5 sm:px-3 w-full max-w-[140px] sm:w-64 sm:max-w-none md:w-72 lg:w-80 min-w-0 flex-1 sm:flex-none rounded-md border border-border bg-muted/50 hover:bg-card hover:border-primary/40 text-xs text-muted-foreground transition-all cursor-pointer shadow-2xs"
          >
            <span className="flex items-center gap-2 min-w-0 truncate">
              <Search className="w-3.5 h-3.5 text-muted-foreground group-hover:text-primary shrink-0 transition-colors" />
              <span className="truncate">Tìm nhanh chức năng…</span>
            </span>
            <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono font-medium text-muted-foreground bg-card rounded border border-border shrink-0">
              Ctrl K
            </kbd>
          </button>

          {import.meta.env.DEV && (
            <span
              className="hidden xl:inline-flex text-[11px] font-semibold px-2 py-0.5 rounded-md bg-primary-soft text-primary border border-primary/25 whitespace-nowrap shrink-0 short:hidden"
              title="Môi trường: Development"
            >
              DEV
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Mở nhanh Theme Studio (bộ giao diện & tuỳ biến màu) */}
          <button
            type="button"
            onClick={() => setThemeModalOpen(true)}
            aria-label="Mở Theme Studio — Tuỳ biến giao diện"
            title="Theme Studio — Đổi giao diện & màu sắc"
            className="h-[26px] w-[26px] inline-flex items-center justify-center text-primary hover:bg-primary-soft rounded-md transition-colors cursor-pointer"
          >
            <Palette className="w-4 h-4" />
          </button>

          {/* Đổi nhanh Sáng / Tối */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối'}
            title={isDark ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối'}
            className="h-[26px] w-[26px] inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted dark:hover:text-amber-300 rounded-md transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Chuông thông báo (FEAT-16) + nhóm "Việc cần làm" (chờ duyệt, công việc chờ rà soát, công việc quá hạn) */}
          <NotificationBell attention={{ approvalCount, taskReviewCount, overdueTaskCount, canViewTasks }} />

          <div className="hidden sm:block h-5 w-px bg-border mx-0.5" />

          {/* Menu Tài khoản & Giao diện */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Menu tài khoản của tôi"
                className="flex items-center gap-2.5 rounded-md px-1.5 py-1 hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 sm:w-8 sm:h-8 short:w-7 short:h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
                  {initials || <UserIcon className="w-3.5 h-3.5" />}
                </div>
                <div className="hidden md:block text-left min-w-0 max-w-[180px]">
                  <div className="text-xs sm:text-sm font-semibold text-foreground leading-tight truncate">
                    {user?.fullName || 'Người dùng'}
                  </div>
                  <div className="text-[11px] text-muted-foreground leading-tight truncate short:hidden">
                    {user?.email || user?.username || 'SHD OneERP'}
                  </div>
                </div>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 rounded-xl p-1.5">
              <DropdownMenuLabel className="px-2.5 py-1.5">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{user?.fullName || 'Người dùng'}</p>
                <p className="text-[11px] font-normal text-slate-500 dark:text-slate-400 truncate mt-0.5">{user?.email || user?.username}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => navigate('/account')} className="gap-2 text-xs py-2 rounded-md cursor-pointer">
                <UserIcon className="w-3.5 h-3.5 text-slate-500" />
                <span>Tài khoản & Liên kết SSO</span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate('/change-password')} className="gap-2 text-xs py-2 rounded-md cursor-pointer">
                <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                <span>Đổi mật khẩu</span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setThemeModalOpen(true)} className="gap-2 text-xs py-2 rounded-md cursor-pointer">
                <Palette className="w-3.5 h-3.5 text-slate-500" />
                <span>Tuỳ chỉnh giao diện</span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => toggleTheme()} className="gap-2 text-xs py-2 rounded-md cursor-pointer">
                {isDark ? <Sun className="w-3.5 h-3.5 text-amber-500" /> : <Moon className="w-3.5 h-3.5 text-slate-500" />}
                <span>{isDark ? 'Chuyển sang nền Sáng' : 'Chuyển sang nền Tối'}</span>
              </DropdownMenuItem>
              {canSeeCrm && (
                <DropdownMenuItem
                  onSelect={() => restartTour(CRM_TOUR_KEYS.overview)}
                  className="gap-2 text-xs py-2 rounded-md cursor-pointer"
                >
                  <CircleHelp className="w-3.5 h-3.5 text-slate-500" />
                  <span>Xem lại hướng dẫn CRM</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => logout()}
                className="gap-2 text-xs py-2 rounded-md cursor-pointer text-rose-600 dark:text-rose-400 focus:text-rose-700 dark:focus:text-rose-300 focus:bg-rose-50 dark:focus:bg-rose-950/40"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Đăng xuất</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onOpenThemeCustomizer={() => setThemeModalOpen(true)}
      />
      <ThemeCustomizerModal open={themeModalOpen} onOpenChange={setThemeModalOpen} />
    </>
  );
};
