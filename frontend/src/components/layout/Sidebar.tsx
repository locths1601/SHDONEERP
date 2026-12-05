import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  CircleHelp,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import { useSidebarStore } from '../../stores/sidebarStore';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { useIsDesktopLayout } from '../../hooks/useMediaQuery';
import { useProductTour } from '../common/onboarding';
import { ShdLogo } from '../common/ShdLogo';
import { CRM_TOUR_KEYS } from '@/features/crm/onboarding';
import {
  HOME_ITEM,
  NAV_GROUPS,
  NAV_RAILS,
  NavGroup,
  NavItem,
  NavRail,
  canSeeNavItem,
  normalizeVi,
  resolveActiveNavHref,
} from './navigation';

const COLLAPSED_SECTIONS_KEY = 'shd_sidebar_collapsed_sections_v1';

const readCollapsedSections = (): Record<string, boolean> => {
  try {
    const raw = localStorage.getItem(COLLAPSED_SECTIONS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
};

const writeCollapsedSections = (state: Record<string, boolean>) => {
  try {
    localStorage.setItem(COLLAPSED_SECTIONS_KEY, JSON.stringify(state));
  } catch {
    /* bỏ qua nếu trình duyệt chặn storage */
  }
};

/** Khoá thu gọn cả một nhóm (vd. "Công việc", "Của tôi") — chung kho localStorage với phân mục con. */
const groupCollapseKey = (groupKey: string) => `group:${groupKey}`;

interface ResolvedRail extends NavRail {
  groups: NavGroup[];
  itemCount: number;
}

export const Sidebar: React.FC = () => {
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const isAdmin = useAuthStore((state) => state.user?.isAdmin);
  const storedCollapsed = useSidebarStore((state) => state.isCollapsed);
  const toggleCollapsed = useSidebarStore((state) => state.toggleSidebar);
  const setCollapsed = useSidebarStore((state) => state.setCollapsed);
  const isMobileOpen = useSidebarStore((state) => state.isMobileOpen);
  const setMobileOpen = useSidebarStore((state) => state.setMobileOpen);
  const isDesktop = useIsDesktopLayout();
  const { restartTour } = useProductTour();
  const location = useLocation();
  const searchRef = useRef<HTMLInputElement>(null);

  // Desktop: thu gọn chỉ ẩn cột phải (204px), luôn giữ cột trái 56px.
  // Mobile (< 1024px): ngăn trượt luôn hiển thị đủ 2 cột (56px + cột phải).
  const isPanelCollapsed = isDesktop && storedCollapsed;
  const togglePanel = isDesktop ? toggleCollapsed : () => setMobileOpen(!isMobileOpen);

  const [query, setQuery] = useState('');
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>(readCollapsedSections);

  // Đổi trang hoặc chuyển sang màn hình rộng => đóng ngăn trượt di động.
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, isDesktop, setMobileOpen]);

  // Ctrl/Cmd+B: thu gọn / mở rộng cột phải; Esc: đóng ngăn trượt di động.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        togglePanel();
      } else if (e.key === 'Escape' && !isDesktop && isMobileOpen) {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePanel, isDesktop, isMobileOpen, setMobileOpen]);

  const canSee = (item: NavItem) => canSeeNavItem(item, isAdmin, hasPermission);

  // Lọc các nhóm mà người dùng có quyền xem.
  const visibleGroups = useMemo<NavGroup[]>(
    () => NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter(canSee) })).filter((g) => g.items.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasPermission, isAdmin],
  );

  const groupMap = useMemo(() => {
    const map = new Map<string, NavGroup>();
    visibleGroups.forEach((g) => map.set(g.key, g));
    return map;
  }, [visibleGroups]);

  // Xây danh sách các phân hệ trên Cột trái 56px (ẩn phân hệ nếu người dùng không có quyền xem mục nào).
  const visibleRails = useMemo<ResolvedRail[]>(() => {
    return NAV_RAILS.map((rail) => {
      const groups = rail.groupKeys
        .map((k) => groupMap.get(k))
        .filter((g): g is NavGroup => Boolean(g));
      const itemCount =
        (rail.includeHome ? 1 : 0) + groups.reduce((acc, g) => acc + g.items.length, 0);
      return { ...rail, groups, itemCount };
    }).filter((rail) => rail.itemCount > 0);
  }, [groupMap]);

  const topRails = useMemo(() => visibleRails.filter((r) => !r.pinnedBottom), [visibleRails]);
  const bottomRails = useMemo(() => visibleRails.filter((r) => r.pinnedBottom), [visibleRails]);

  // Chỉ một mục sáng trên toàn bộ ứng dụng: mục khớp cụ thể nhất thắng.
  const activeHref = useMemo(
    () => resolveActiveNavHref([HOME_ITEM, ...visibleGroups.flatMap((g) => g.items)], location.pathname, location.search),
    [visibleGroups, location.pathname, location.search],
  );

  // Xác định phân hệ chứa đường dẫn hiện tại.
  const routeRailKey = useMemo(() => {
    if (activeHref === HOME_ITEM.href) return 'workspace';
    const found = visibleRails.find((r) =>
      r.groups.some((g) => g.items.some((i) => i.href === activeHref)),
    );
    return found?.key ?? visibleRails[0]?.key ?? 'workspace';
  }, [activeHref, visibleRails]);

  const [selectedRailKey, setSelectedRailKey] = useState<string>(routeRailKey);

  // Khi người dùng điều hướng sang route thuộc phân hệ khác (vd. qua Ctrl+K hoặc link trong trang),
  // tự đồng bộ cột trái & cột phải về đúng phân hệ đó.
  useEffect(() => {
    setSelectedRailKey(routeRailKey);
  }, [routeRailKey]);

  const activeRail = useMemo(
    () => visibleRails.find((r) => r.key === selectedRailKey) ?? visibleRails[0],
    [visibleRails, selectedRailKey],
  );

  // Nhóm và phân mục con (vd. "Thiết lập" trong HRM) chứa route hiện tại: tự mở khi điều hướng tới, người dùng vẫn thu gọn lại được.
  const { activeGroupKey, activeSectionKey } = useMemo(() => {
    for (const g of visibleGroups) {
      const hit = g.items.find((i) => i.href === activeHref);
      if (hit) return { activeGroupKey: groupCollapseKey(g.key), activeSectionKey: hit.section ? `${g.key}:${hit.section}` : null };
    }
    return { activeGroupKey: null, activeSectionKey: null };
  }, [visibleGroups, activeHref]);

  useEffect(() => {
    const keys = [activeGroupKey, activeSectionKey].filter((k): k is string => Boolean(k));
    if (keys.length === 0) return;
    setCollapsedSections((prev) => {
      // Phân mục chưa từng bấm vẫn có thể đang thu gọn theo mặc định ("Thiết lập") — ghi rõ "mở" cho mọi khoá.
      if (keys.every((k) => prev[k] === false)) return prev;
      const next = { ...prev };
      keys.forEach((k) => {
        next[k] = false;
      });
      writeCollapsedSections(next);
      return next;
    });
  }, [activeGroupKey, activeSectionKey]);

  // Cuộn mục đang mở vào tầm nhìn trong cột phải.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = navRef.current?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
  }, [activeHref, selectedRailKey, isPanelCollapsed, isMobileOpen]);

  const handleSelectRail = (railKey: string) => {
    setSelectedRailKey(railKey);
    setQuery('');
    // Nếu cột phải đang thu gọn trên desktop, bấm bất kỳ phân hệ nào ở cột trái sẽ tự mở cột phải ngay.
    if (isPanelCollapsed) {
      setCollapsed(false);
    }
  };

  const isSectionCollapsed = (groupKey: string, sectionName: string, isLargeGroup: boolean): boolean => {
    const sk = `${groupKey}:${sectionName}`;
    const saved = collapsedSections[sk];
    if (saved !== undefined) return saved;
    // Nhóm dài (HRM 21 mục): mặc định thu gọn phân mục "Thiết lập" để khung làm việc vừa gọn trong 1 màn hình.
    return isLargeGroup && sectionName === 'Thiết lập';
  };

  const toggleSection = (groupKey: string, sectionName: string, currentlyCollapsed: boolean) => {
    toggleCollapseKey(`${groupKey}:${sectionName}`, currentlyCollapsed);
  };

  const toggleCollapseKey = (sk: string, currentlyCollapsed: boolean) => {
    setCollapsedSections((prev) => {
      const next = { ...prev, [sk]: !currentlyCollapsed };
      writeCollapsedSections(next);
      return next;
    });
  };

  // Khi gõ tìm kiếm trong cột phải: tìm xuyên suốt TẤT CẢ phân hệ để người dùng không bị kẹt ở 1 phân hệ.
  const q = normalizeVi(query.trim());
  const globalSearchGroups = useMemo(() => {
    if (!q) return [];
    return visibleGroups
      .map((g) => ({
        ...g,
        items: g.items.filter((i) =>
          normalizeVi(`${i.label} ${i.section ?? ''} ${i.keywords ?? ''} ${g.label}`).includes(q),
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [q, visibleGroups]);
  const showHomeInSearch = Boolean(q) && normalizeVi(`${HOME_ITEM.label} ${HOME_ITEM.keywords}`).includes(q);

  const tooltipCls =
    'bg-slate-900 text-white border-slate-800 dark:bg-slate-800 dark:border-slate-700 text-xs px-2.5 py-1.5 shadow-lg';

  /** Một mục chức năng trong Cột phải (204px). */
  const renderNavLink = (item: NavItem) => {
    const active = item.href === activeHref;
    return (
      <Link
        key={item.href}
        to={item.href}
        data-tour={item.tourId}
        aria-current={active ? 'page' : undefined}
        className={`group/item relative flex items-center gap-2 min-h-[32px] pl-2.5 pr-2 py-1 rounded-lg text-[12.5px] leading-snug transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          active
            ? 'bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active-fg)] font-semibold shadow-[0_1px_2px_rgb(15_23_42/0.06),0_4px_12px_-6px_rgb(15_23_42/0.12)] ring-1 ring-inset ring-[var(--sidebar-border)]'
            : 'text-[var(--sidebar-fg)] font-normal hover:text-[var(--sidebar-hover-fg)] hover:bg-[var(--sidebar-hover-bg)]'
        }`}
      >
        <span
          className={`flex items-center justify-center shrink-0 [&>svg]:w-[15px] [&>svg]:h-[15px] transition-colors ${
            active
              ? 'text-[var(--sidebar-active-bar)]'
              : 'text-[var(--sidebar-muted)] opacity-85 group-hover/item:opacity-100 group-hover/item:text-[var(--sidebar-heading-fg)]'
          }`}
        >
          {item.icon}
        </span>
        <span className="truncate flex-1">{item.label}</span>
      </Link>
    );
  };

  /** Danh sách mục trong một nhóm (hỗ trợ phân mục con `item.section` gọn gàng). */
  const renderGroupContent = (group: NavGroup, showGroupHeader: boolean, forceExpandSections = false) => {
    const hasSections = group.items.some((i) => Boolean(i.section));
    const isLargeGroup = group.items.length > 12;
    // Nhóm có tiêu đề (phân hệ nhiều nhóm, vd. Làm việc: Công việc + Của tôi) thu gọn được cả nhóm; khi tìm kiếm luôn mở.
    const groupCollapsible = showGroupHeader && !forceExpandSections;
    const groupCollapsed = groupCollapsible && collapsedSections[groupCollapseKey(group.key)] === true;
    const groupBodyId = `rail-grp-${group.key}`;

    // Gom các mục liền kề cùng `section` thành từng khối để có thể thu gọn từng phân mục dài (như Thiết lập HRM).
    const blocks: { section?: string; items: NavItem[] }[] = [];
    group.items.forEach((item) => {
      const last = blocks[blocks.length - 1];
      if (last && last.section === item.section) {
        last.items.push(item);
      } else {
        blocks.push({ section: item.section, items: [item] });
      }
    });

    return (
      <div
        key={group.key}
        data-tour={group.key === 'crm-sales' ? 'crm-nav-group' : undefined}
        className={showGroupHeader ? 'pt-2.5 first:pt-0.5' : 'pt-0.5'}
      >
        {showGroupHeader &&
          (groupCollapsible ? (
            <button
              type="button"
              onClick={() => toggleCollapseKey(groupCollapseKey(group.key), groupCollapsed)}
              aria-expanded={!groupCollapsed}
              aria-controls={groupBodyId}
              title={groupCollapsed ? `Mở rộng nhóm ${group.label}` : `Thu gọn nhóm ${group.label}`}
              className="w-full px-2 pb-1 flex items-center justify-between gap-1.5 rounded-md text-[var(--sidebar-muted)] hover:text-[var(--sidebar-heading-fg)] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] truncate">{group.label}</span>
              <span className="flex items-center gap-1 shrink-0">
                <span className="text-[10px] font-medium tabular-nums opacity-75">{group.items.length}</span>
                <ChevronDown className={`w-3 h-3 transition-transform duration-150 ${groupCollapsed ? '-rotate-90' : ''}`} />
              </span>
            </button>
          ) : (
            <div className="px-2 pb-1 flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--sidebar-muted)] truncate">
                {group.label}
              </span>
              <span className="text-[10px] font-medium tabular-nums text-[var(--sidebar-muted)]/75">
                {group.items.length}
              </span>
            </div>
          ))}

        {!groupCollapsed && (
          <div id={groupBodyId} className="space-y-0.5">
            {blocks.map((block, bIdx) => {
              if (!hasSections || !block.section) {
                return <React.Fragment key={`blk-${bIdx}`}>{block.items.map(renderNavLink)}</React.Fragment>;
              }

              // Mọi phân mục con đều thu gọn được (trừ khi đang tìm kiếm — khi đó mở hết để thấy kết quả).
              const collapsible = !forceExpandSections;
              const collapsed = collapsible && isSectionCollapsed(group.key, block.section, isLargeGroup);
              const hasActiveInBlock = block.items.some((i) => i.href === activeHref);
              const sectionId = `rail-sec-${group.key}-${bIdx}`;

              return (
                <div key={`sec-${block.section}`} className={bIdx > 0 ? 'pt-2' : 'pt-0.5'}>
                  {collapsible ? (
                    <button
                      type="button"
                      onClick={() => toggleSection(group.key, block.section!, collapsed)}
                      aria-expanded={!collapsed}
                      aria-controls={sectionId}
                      className={`w-full flex items-center justify-between gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold uppercase tracking-[0.06em] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer ${
                        hasActiveInBlock
                          ? 'text-[var(--sidebar-active-fg)]'
                          : 'text-[var(--sidebar-muted)] hover:text-[var(--sidebar-heading-fg)] hover:bg-[var(--sidebar-hover-bg)]'
                      }`}
                    >
                      <span className="truncate">{block.section}</span>
                      <span className="flex items-center gap-1 shrink-0">
                        {collapsed && (
                          <span className="text-[9.5px] tabular-nums px-1.5 py-0.2 rounded-full bg-[var(--sidebar-icon-badge-bg)] text-[var(--sidebar-muted)]">
                            {block.items.length}
                          </span>
                        )}
                        <ChevronDown
                          className={`w-3 h-3 transition-transform duration-150 ${collapsed ? '-rotate-90' : ''}`}
                        />
                      </span>
                    </button>
                  ) : (
                    <div
                      role="presentation"
                      className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--sidebar-muted)] truncate"
                    >
                      {block.section}
                    </div>
                  )}

                  {!collapsed && (
                    <div id={sectionId} className="space-y-0.5 mt-0.5">
                      {block.items.map(renderNavLink)}
                    </div>
                  )}
                </div>
              );
            })}

            {group.key === 'crm-sales' && !q && (
              <button
                type="button"
                onClick={() => {
                  if (!isDesktop) setMobileOpen(false);
                  restartTour(CRM_TOUR_KEYS.overview);
                }}
                className="group/item relative flex items-center gap-2 min-h-[32px] w-full pl-2.5 pr-2 py-1 rounded-lg text-[12.5px] leading-snug text-[var(--sidebar-muted)] hover:text-[var(--sidebar-hover-fg)] hover:bg-[var(--sidebar-hover-bg)] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer mt-1"
              >
                <span className="flex items-center justify-center shrink-0 [&>svg]:w-[15px] [&>svg]:h-[15px]">
                  <CircleHelp />
                </span>
                <span className="truncate">Xem lại hướng dẫn CRM</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  /** Một nút biểu tượng phân hệ trên Cột trái siêu gọn (56px). */
  const renderRailButton = (rail: ResolvedRail) => {
    const isSelected = activeRail?.key === rail.key;
    const isRouteOwner = routeRailKey === rail.key;

    return (
      <Tooltip key={rail.key}>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => handleSelectRail(rail.key)}
            aria-label={rail.label}
            aria-pressed={isSelected}
            data-rail-key={rail.key}
            className="group/rail relative w-full flex flex-col items-center justify-center gap-0.5 py-1 short:py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            {/* Vạch pill đỏ bên mép trái cho phân hệ đang chọn */}
            <span
              aria-hidden="true"
              className={`absolute left-0 top-1.5 bottom-1.5 w-[3.5px] rounded-r-full transition-all duration-150 ${
                isSelected
                  ? 'bg-[var(--sidebar-active-bar)] opacity-100 scale-y-100'
                  : 'bg-[var(--sidebar-muted)] opacity-0 scale-y-50 group-hover/rail:opacity-40 group-hover/rail:scale-y-75'
              }`}
            />

            {/* Hộp icon pill 36x36 */}
            <span
              className={`relative w-9 h-9 short:w-8 short:h-8 rounded-xl flex items-center justify-center transition-all duration-150 ${
                isSelected
                  ? 'bg-[var(--sidebar-icon-badge-active-bg)] text-[var(--sidebar-icon-badge-active-fg)] shadow-sm'
                  : isRouteOwner
                    ? 'bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active-bar)] ring-1 ring-inset ring-[var(--sidebar-active-bar)]/25'
                    : 'text-[var(--sidebar-muted)] group-hover/rail:bg-[var(--sidebar-hover-bg)] group-hover/rail:text-[var(--sidebar-heading-fg)]'
              }`}
            >
              {rail.icon}
              {/* Chấm nhỏ báo hiệu trang hiện tại nằm trong phân hệ này khi đang duyệt tạm phân hệ khác */}
              {isRouteOwner && !isSelected && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[var(--sidebar-active-bar)] ring-2 ring-[var(--sidebar-rail-bg)]"
                />
              )}
            </span>

            {/* Nhãn 1 chữ siêu gọn tránh phải đoán icon */}
            <span
              className={`text-[9.5px] leading-tight max-w-[50px] truncate transition-colors ${
                isSelected
                  ? 'font-bold text-[var(--sidebar-active-bar)]'
                  : 'font-medium text-[var(--sidebar-muted)] group-hover/rail:text-[var(--sidebar-heading-fg)]'
              }`}
            >
              {rail.shortLabel}
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={10} className={tooltipCls}>
          <div className="font-semibold">{rail.label}</div>
          <div className="text-[11px] text-slate-300 mt-0.5">{rail.subtitle}</div>
        </TooltipContent>
      </Tooltip>
    );
  };

  const asideCls = isDesktop
    ? `sticky top-0 h-[100dvh] shrink-0 transition-[width] duration-200 ease-out ${
        isPanelCollapsed ? 'w-[56px]' : 'w-[260px]'
      }`
    : `fixed inset-y-0 left-0 z-50 w-[276px] max-w-[88vw] shadow-2xl transition-transform duration-300 ease-in-out ${
        isMobileOpen ? 'translate-x-0' : '-translate-x-full'
      }`;

  return (
    <>
      {!isDesktop && isMobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/45 backdrop-blur-[1px]"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`glass-shell flex flex-row border-r border-[var(--sidebar-border)] text-[var(--sidebar-fg)] select-none overflow-hidden ${asideCls}`}
        aria-label="Menu chức năng"
        aria-hidden={!isDesktop && !isMobileOpen ? true : undefined}
        {...(!isDesktop && !isMobileOpen ? ({ inert: '' } as Record<string, string>) : {})}
      >
        {/* ================= CỘT TRÁI SIÊU GỌN (56px): 5 PHÂN HỆ + CÀI ĐẶT GHIM ĐÁY ================= */}
        <div
          role="toolbar"
          aria-orientation="vertical"
          aria-label="Chọn phân hệ"
          className="w-[56px] shrink-0 flex flex-col items-center bg-[var(--sidebar-rail-bg)] border-r border-[var(--sidebar-border)]"
        >
          {/* Logo SHD vuông gọn đầu cột trái */}
          <div className="h-14 short:h-12 w-full shrink-0 flex items-center justify-center border-b border-[var(--sidebar-border)]/70">
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  to="/"
                  onClick={() => {
                    setSelectedRailKey('workspace');
                    setQuery('');
                  }}
                  aria-label="Trang chủ SHD OneERP"
                  className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring transition-transform active:scale-95"
                >
                  <ShdLogo variant="compact" size="md" />
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right" sideOffset={10} className={tooltipCls}>
                <div className="font-semibold">SHD OneERP</div>
                <div className="text-[11px] text-slate-300">Về Tổng quan điều hành</div>
              </TooltipContent>
            </Tooltip>
          </div>

          {/* 5 icon phân hệ chính */}
          <div className="flex-1 min-h-0 w-full flex flex-col items-center gap-1 short:gap-0.5 py-2 short:py-1.5 overflow-y-auto scrollbar-none">
            {topRails.map(renderRailButton)}
          </div>

          {/* Ghim dưới cùng: nút Cài đặt & Quản trị + nút Thu gọn / Mở rộng cột phải */}
          <div className="w-full shrink-0 border-t border-[var(--sidebar-border)]/80 pt-1.5 pb-2 short:py-1.5 flex flex-col items-center gap-1">
            {bottomRails.map(renderRailButton)}

            {isDesktop && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={togglePanel}
                    aria-label={isPanelCollapsed ? 'Mở rộng danh mục phân hệ' : 'Thu gọn danh mục phân hệ'}
                    className="w-[30px] h-[26px] rounded-md flex items-center justify-center text-[var(--sidebar-muted)] hover:text-[var(--sidebar-heading-fg)] hover:bg-[var(--sidebar-hover-bg)] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    {isPanelCollapsed ? (
                      <PanelLeftOpen className="w-4 h-4" />
                    ) : (
                      <PanelLeftClose className="w-4 h-4" />
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={10} className={tooltipCls}>
                  {isPanelCollapsed ? 'Mở rộng cột chức năng (Ctrl+B)' : 'Thu gọn cột chức năng (Ctrl+B)'}
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>

        {/* ================= CỘT PHẢI (204px): CHỨC NĂNG CỦA PHÂN HỆ ĐANG CHỌN ================= */}
        {!isPanelCollapsed && activeRail && (
          <div className="w-[204px] flex-1 min-w-0 flex flex-col bg-[var(--sidebar-bg)]">
            {/* Tiêu đề phân hệ đang chọn */}
            <div className="h-14 short:h-12 shrink-0 px-3 border-b border-[var(--sidebar-border)]/70 flex items-center justify-between gap-1.5">
              <div className="min-w-0 leading-tight">
                <h2 className="text-[13px] font-bold text-[var(--sidebar-heading-fg)] truncate" title={`${activeRail.label} — ${activeRail.subtitle}`}>
                  {activeRail.label}
                </h2>
              </div>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={togglePanel}
                    aria-label={!isDesktop ? 'Đóng menu' : 'Thu gọn cột chức năng'}
                    className="w-[23px] h-[23px] shrink-0 rounded-md flex items-center justify-center text-[var(--sidebar-muted)] hover:text-[var(--sidebar-heading-fg)] hover:bg-[var(--sidebar-hover-bg)] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    {!isDesktop ? <X className="w-4 h-4" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" sideOffset={6} className={tooltipCls}>
                  {!isDesktop ? 'Đóng menu' : 'Thu gọn để mở rộng không gian (Ctrl+B)'}
                </TooltipContent>
              </Tooltip>
            </div>

            {/* Ô tìm nhanh xuyên phân hệ */}
            <div className="px-2.5 pt-2 pb-1.5 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--sidebar-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setQuery('');
                  }}
                  placeholder="Tìm nhanh…"
                  aria-label="Tìm chức năng trong menu"
                  className="w-full h-7.5 pl-7.5 pr-6 rounded-lg bg-[var(--sidebar-group-bg)] border border-[var(--sidebar-border)] text-[12px] text-[var(--sidebar-heading-fg)] placeholder:text-[var(--sidebar-muted)] hover:border-[var(--sidebar-muted)]/50 focus:outline-none focus:ring-2 focus:ring-[var(--sidebar-active-bar)]/25 focus:border-[var(--sidebar-active-bar)] transition-colors"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Xoá tìm kiếm"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-[var(--sidebar-muted)] hover:text-[var(--sidebar-hover-fg)] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Danh sách chức năng gọn gàng của phân hệ đang chọn */}
            <nav
              ref={navRef}
              aria-label={`Chức năng ${activeRail.label}`}
              className="flex-1 min-h-0 px-2 pb-3 overflow-y-auto overflow-x-hidden overscroll-contain scrollbar-thin [scrollbar-gutter:stable]"
            >
              {q ? (
                <div className="space-y-1">
                  {showHomeInSearch && renderNavLink(HOME_ITEM)}
                  {globalSearchGroups.map((g) => renderGroupContent(g, true, true))}
                  {!showHomeInSearch && globalSearchGroups.length === 0 && (
                    <p className="px-2 py-6 text-center text-xs text-[var(--sidebar-muted)]">
                      Không tìm thấy chức năng phù hợp.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-1 divide-y divide-[var(--sidebar-border)]/50">
                  {activeRail.includeHome && (
                    <div className="pb-1.5">{renderNavLink(HOME_ITEM)}</div>
                  )}
                  {activeRail.groups.map((group) =>
                    renderGroupContent(group, activeRail.groups.length > 1, false),
                  )}
                </div>
              )}
            </nav>

            {/* Chân cột phải tinh gọn */}
            <div className="shrink-0 px-3 py-2 border-t border-[var(--sidebar-border)]/70 flex items-center gap-2">
              <ShdLogo variant="full" size="sm" className="h-5" />
              <span className="min-w-0 truncate text-[10.5px] font-semibold text-[var(--sidebar-heading-fg)]" title="OneERP — Tập đoàn Giáo dục SHD">
                OneERP
              </span>
            </div>
          </div>
        )}
      </aside>
    </>
  );
};

export default Sidebar;
