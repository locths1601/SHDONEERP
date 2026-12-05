import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { HOME_ITEM, NAV_GROUPS, NAV_RAILS, canSeeNavItem } from '@/components/layout/navigation';

interface Shortcut {
  key: string;
  label: string;
  shortLabel: string;
  subtitle: string;
  icon: React.ReactNode;
  href: string;
  count: number;
}

/**
 * Lối tắt phân hệ trên trang chủ: mỗi phân hệ người dùng có quyền xem là một ô kính,
 * bấm vào mở chức năng đầu tiên của phân hệ (menu trái tự đồng bộ theo đường dẫn).
 */
export const ModuleShortcuts: React.FC = () => {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const isAdmin = useAuthStore((s) => s.user?.isAdmin);

  const shortcuts = useMemo<Shortcut[]>(() => {
    const groups = new Map(
      NAV_GROUPS.map((g) => [g.key, g.items.filter((i) => canSeeNavItem(i, isAdmin, hasPermission))]),
    );
    return NAV_RAILS.flatMap((rail) => {
      const items = rail.groupKeys.flatMap((k) => groups.get(k) ?? []).filter((i) => i.href !== HOME_ITEM.href);
      if (items.length === 0) return [];
      return [{ key: rail.key, label: rail.label, shortLabel: rail.shortLabel, subtitle: rail.subtitle, icon: rail.icon, href: items[0].href, count: items.length }];
    });
  }, [hasPermission, isAdmin]);

  if (shortcuts.length === 0) return null;

  return (
    <nav
      aria-label="Lối tắt phân hệ"
      className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-0.5 scrollbar-none sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-6 short:gap-1.5"
    >
      {shortcuts.map((s) => (
        <Link
          key={s.key}
          to={s.href}
          title={`${s.label} — ${s.subtitle} (${s.count} chức năng)`}
          aria-label={`${s.label}: ${s.count} chức năng`}
          className="glass-tile group flex min-w-0 shrink-0 snap-start items-center gap-2 rounded-xl px-2.5 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-2.5 sm:px-3 sm:py-2.5 short:py-2"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary [&>svg]:h-4 [&>svg]:w-4 sm:h-9 sm:w-9 sm:[&>svg]:h-[18px] sm:[&>svg]:w-[18px] short:h-8 short:w-8">
            {s.icon}
          </span>
          <span className="flex min-w-0 items-center gap-1 sm:flex-1">
            <span className="truncate text-[13px] font-semibold text-foreground">{s.shortLabel}</span>
            <ArrowUpRight
              className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              aria-hidden="true"
            />
          </span>
        </Link>
      ))}
    </nav>
  );
};
