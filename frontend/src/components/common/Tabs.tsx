import React, { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, Check, Layers } from 'lucide-react';

export interface TabItem {
  id: string;
  label: string;
  shortLabel?: string;
  icon?: React.ReactNode;
  count?: number;
}

export interface TabsProps {
  tabs: TabItem[];
  activeTab: string;
  onChange: (tabId: string) => void;
  className?: string;
  showDropdown?: boolean;
  size?: 'default' | 'sm';
}

export function Tabs({
  tabs,
  activeTab,
  onChange,
  className = '',
  showDropdown = true,
  size = 'default',
}: TabsProps) {
  const navRef = useRef<HTMLElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const activeTabRef = useRef(activeTab);

  // Check whether the tabs container can scroll in either direction
  const checkScroll = useCallback(() => {
    if (!navRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = navRef.current;
    // Allow 2px tolerance for fractional subpixel scaling
    setCanScrollLeft(scrollLeft > 2);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 2);
  }, []);

  // Auto-scroll the active tab into view *inside the tab bar only*.
  // Không dùng scrollIntoView: nó cuộn cả trang khi thanh tab nằm ngoài màn hình (vd. card ở cuối trang chủ).
  const ensureActiveVisible = useCallback(() => {
    const nav = navRef.current;
    if (!nav || typeof nav.scrollTo !== 'function') return;
    const activeEl = nav.querySelector<HTMLElement>(`[data-tab-id="${activeTabRef.current}"]`);
    if (!activeEl) return;
    // Chừa chỗ cho lớp mờ + nút mũi tên ở 2 mép (~48px), nếu không tab đang chọn bị che mất phần cuối.
    const EDGE = 56;
    const navBox = nav.getBoundingClientRect();
    const tabBox = activeEl.getBoundingClientRect();
    const left = tabBox.left - navBox.left + nav.scrollLeft;
    const right = left + tabBox.width;
    if (left - EDGE < nav.scrollLeft) nav.scrollTo({ left: Math.max(0, left - EDGE), behavior: 'smooth' });
    else if (right + EDGE > nav.scrollLeft + nav.clientWidth)
      nav.scrollTo({ left: right + EDGE - nav.clientWidth, behavior: 'smooth' });
  }, []);

  // Listen to resize and tab changes
  useEffect(() => {
    checkScroll();
    const nav = navRef.current;
    if (!nav) return;

    const handleResize = () => checkScroll();
    window.addEventListener('resize', handleResize);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        checkScroll();
        ensureActiveVisible();
      });
      observer.observe(nav);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      observer?.disconnect();
    };
  }, [checkScroll, ensureActiveVisible, tabs]);

  useEffect(() => {
    activeTabRef.current = activeTab;
    ensureActiveVisible();
    const timer = setTimeout(checkScroll, 200);
    return () => clearTimeout(timer);
  }, [activeTab, checkScroll, ensureActiveVisible]);

  // Click outside listener for dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    if (isDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isDropdownOpen]);

  // Scroll handler for arrow buttons
  const scroll = (direction: 'left' | 'right') => {
    if (!navRef.current) return;
    const scrollAmount = direction === 'left' ? -220 : 220;
    navRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    setTimeout(checkScroll, 250);
  };

  // Allow standard mouse wheel to horizontally scroll tabs smoothly
  const handleWheel = (e: React.WheelEvent) => {
    if (navRef.current && (canScrollLeft || canScrollRight)) {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        navRef.current.scrollLeft += e.deltaY;
        checkScroll();
      }
    }
  };

  return (
    <div className={`relative flex items-center border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 select-none ${className}`}>
      {/* Scrollable Tabs Wrapper */}
      <div className="relative flex-1 min-w-0 overflow-hidden">
        {/* Left Scroll Button & Soft Fade */}
        {canScrollLeft && (
          <div className="absolute left-0 top-0 bottom-0 z-10 flex items-center pl-1 pr-4 bg-gradient-to-r from-white via-white/90 to-transparent dark:from-slate-900 dark:via-slate-900/90 pointer-events-none">
            <button
              type="button"
              onClick={() => scroll('left')}
              className="pointer-events-auto w-[23px] h-[23px] rounded-full bg-white dark:bg-slate-800 shadow-sm border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-sky-400 hover:border-blue-400 dark:hover:border-sky-500 hover:shadow transition-all cursor-pointer"
              title="Cuộn sang trái"
              aria-label="Cuộn sang trái"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Tab Items Container */}
        <div
          ref={navRef as React.RefObject<HTMLDivElement>}
          role="tablist"
          onScroll={checkScroll}
          onWheel={handleWheel}
          className="flex items-center gap-1 sm:gap-2 px-3 sm:px-5 -mb-px overflow-x-auto scroll-smooth no-scrollbar"
          aria-label="Tabs"
        >
          {tabs.map((tab, idx) => {
            const isActive = tab.id === activeTab;

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                data-tab-id={tab.id}
                onClick={() => onChange(tab.id)}
                onKeyDown={(e) => {
                  if (tabs.length < 2) return;
                  let nextIdx: number | null = null;
                  if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
                  else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
                  else if (e.key === 'Home') nextIdx = 0;
                  else if (e.key === 'End') nextIdx = tabs.length - 1;
                  if (nextIdx !== null) {
                    e.preventDefault();
                    const nextTab = tabs[nextIdx];
                    onChange(nextTab.id);
                    navRef.current?.querySelector<HTMLElement>(`[data-tab-id="${nextTab.id}"]`)?.focus();
                  }
                }}
                className={`
                  ${size === 'sm' ? 'h-9 short:h-8 px-3 sm:px-3.5 text-xs' : 'h-10 sm:h-11 short:h-9 px-2.5 sm:px-3 text-xs sm:text-sm'} flex items-center font-medium border-b-2 whitespace-nowrap transition-all cursor-pointer shrink-0 rounded-t-md group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40
                  ${
                    isActive
                      ? 'border-primary text-primary font-semibold bg-primary-soft/60'
                      : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border hover:bg-muted/50'
                  }
                `}
              >
                {tab.icon && (
                  <span
                    className={`mr-1.5 shrink-0 transition-colors ${size === 'sm' ? '[&>svg]:w-3.5 [&>svg]:h-3.5' : ''} ${
                      isActive
                        ? 'text-primary'
                        : 'text-muted-foreground group-hover:text-foreground'
                    }`}
                  >
                    {tab.icon}
                  </span>
                )}
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`
                      ml-1.5 px-2 py-0.5 tabular-nums ${size === 'sm' ? 'text-[11px] font-bold' : 'text-[10px] sm:text-xs font-medium'} rounded-full shrink-0 transition-colors
                      ${
                        isActive
                          ? 'bg-primary-soft text-primary font-semibold'
                          : 'bg-muted text-muted-foreground group-hover:bg-muted/80'
                      }
                    `}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right Scroll Button & Soft Fade */}
        {canScrollRight && (
          <div className="absolute right-0 top-0 bottom-0 z-10 flex items-center pr-1 pl-4 bg-gradient-to-l from-white via-white/90 to-transparent dark:from-slate-900 dark:via-slate-900/90 pointer-events-none">
            <button
              type="button"
              onClick={() => scroll('right')}
              className="pointer-events-auto w-[23px] h-[23px] rounded-full bg-white dark:bg-slate-800 shadow-sm border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-sky-400 hover:border-blue-400 dark:hover:border-sky-500 hover:shadow transition-all cursor-pointer"
              title="Cuộn sang phải"
              aria-label="Cuộn sang phải"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Quick Tab Switcher Dropdown */}
      {showDropdown && (
        <div ref={dropdownRef} className="relative shrink-0 px-2 py-1.5 border-l border-slate-200 dark:border-slate-800 flex items-center">
          <button
            type="button"
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              isDropdownOpen
                ? 'bg-primary-soft text-primary ring-1 ring-primary/30'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
            }`}
            title="Danh sách tất cả tab"
            aria-expanded={isDropdownOpen}
          >
            <Layers className="w-3.5 h-3.5 text-primary" />
            <span className="hidden sm:inline text-xs font-semibold">Tất cả tab</span>
            <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded font-mono text-muted-foreground font-medium tabular-nums">
              {tabs.findIndex((t) => t.id === activeTab) + 1}/{tabs.length}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-muted-foreground transition-transform duration-200 ${
                isDropdownOpen ? 'rotate-180 text-primary' : ''
              }`}
            />
          </button>

          {/* Dropdown Menu Popup */}
          {isDropdownOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-64 rounded-xl bg-popover text-popover-foreground border border-border shadow-xl z-50 py-1 animate-in fade-in zoom-in-95 duration-100">
              <div className="px-3 py-1.5 text-[10px] font-bold text-muted-foreground uppercase tracking-wider border-b border-border flex items-center justify-between">
                <span>Chuyển nhanh tab</span>
                <span className="font-mono text-[10px] text-muted-foreground tabular-nums">{tabs.length} tabs</span>
              </div>
              <div className="max-h-72 overflow-y-auto py-1 divide-y divide-border/50">
                {tabs.map((tab) => {
                  const isActive = tab.id === activeTab;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        onChange(tab.id);
                        setIsDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 flex items-center justify-between text-xs transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-primary-soft text-primary font-semibold'
                          : 'text-foreground hover:bg-muted/60'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {tab.icon && (
                          <span
                            className={`shrink-0 ${
                              isActive ? 'text-primary' : 'text-muted-foreground'
                            }`}
                          >
                            {tab.icon}
                          </span>
                        )}
                        <span className="truncate">{tab.label}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        {tab.count !== undefined && (
                          <span
                            className={`px-1.5 py-0.5 text-[10px] rounded-full font-mono font-medium tabular-nums ${
                              isActive
                                ? 'bg-primary/15 text-primary'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {tab.count}
                          </span>
                        )}
                        {isActive && <Check className="w-3.5 h-3.5 text-primary" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
