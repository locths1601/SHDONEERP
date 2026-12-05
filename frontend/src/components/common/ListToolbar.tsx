import React, { ReactNode } from 'react';
import {
  SlidersHorizontal,
  ChevronDown,
  MoreHorizontal,
  RotateCcw,
  LayoutGrid,
  KanbanSquare,
  Table2,
  Maximize2,
  Minimize2,
  RefreshCw,
} from 'lucide-react';
import { SearchInput } from '@/components/common/Input';
import { FilterChip, InlineFilterChips } from '@/components/common/InlineFilterChips';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export interface FilterChipItem {
  key: string;
  label: string;
  onRemove: () => void;
}

export interface ViewModeItem {
  key: string;
  label: string;
  icon?: ReactNode;
}

export interface SecondaryActionItem {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  iconOnly?: boolean;
  tooltip?: string;
}

export interface PrimaryActionItem {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  className?: string;
}

export interface ListToolbarProps {
  // Search
  searchQuery?: string;
  /** Bí danh của `searchQuery` (code SHDONEERP dùng tên này). */
  searchTerm?: string;
  /** Nút "Làm mới" ở cụm bên phải. */
  onRefresh?: () => void;
  isRefreshing?: boolean;
  /** Bộ lọc đặt thẳng trên hàng toolbar (vd. QuickFilterPopover). */
  filters?: ReactNode;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  searchRef?: React.RefObject<HTMLDivElement | null>;
  searchWidthClass?: string;

  // Primary filter (rendered directly on row 1)
  primaryFilter?: ReactNode;

  // Secondary filters (rendered inside popover)
  secondaryFilters?: ReactNode;
  activeFilterCount?: number;
  onResetFilters?: () => void;
  popoverTitle?: string;

  // Active filter chips (rendered inline on the single toolbar row)
  filterChips?: FilterChipItem[];

  // View modes (Grid / Kanban / Table)
  viewModes?: ViewModeItem[];
  activeViewMode?: string;
  onViewModeChange?: (mode: string) => void;

  // Density (compact / normal)
  density?: 'compact' | 'normal';
  onDensityChange?: (density: 'compact' | 'normal') => void;

  // Actions
  /** Nút chính: cấu hình {label,onClick} hoặc phần tử tự dựng (vd. bọc trong <Can>). */
  primaryAction?: PrimaryActionItem | React.ReactElement;
  secondaryActions?: SecondaryActionItem[];
  extraActions?: ReactNode;

  className?: string;
}

export function ListToolbar({
  searchQuery,
  searchTerm,
  onRefresh,
  isRefreshing = false,
  filters,
  onSearchChange,
  searchPlaceholder = 'Tìm kiếm...',
  searchRef,
  searchWidthClass = 'w-44 sm:w-56 md:w-64',
  primaryFilter,
  secondaryFilters,
  activeFilterCount = 0,
  onResetFilters,
  popoverTitle = 'Bộ lọc nâng cao',
  filterChips = [],
  viewModes,
  activeViewMode,
  onViewModeChange,
  density,
  onDensityChange,
  primaryAction,
  secondaryActions = [],
  extraActions,
  className = '',
}: ListToolbarProps) {
  const hasFilterChips = filterChips.length > 0;
  const searchValue = searchQuery ?? searchTerm ?? '';

  return (
    <TooltipProvider delayDuration={150}>
      <div
        role="toolbar"
        aria-label="Thanh công cụ danh sách"
        className={cn(
          'flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs',
          className
        )}
      >
        {/* Đúng 1 hàng duy nhất (Rule 25 mục 4–5): mọi điều khiển trên thanh dùng cỡ `sm` (26px / h-[26px]) và bo góc `rounded-md`. */}
        <div
          className={cn(
            density === 'compact' ? 'h-8 px-2' : 'h-9 short:h-8 px-2 sm:px-2.5',
            'flex items-center justify-between gap-2 text-xs relative flex-nowrap'
          )}
        >
          {/* Left Group: Search + Primary Filter + Filter Popover + Inline Filter Chips */}
          <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto scrollbar-none py-0.5 flex-nowrap">
            {onSearchChange && (
              <div ref={searchRef as any} className={cn('shrink-0', searchWidthClass)}>
                <SearchInput
                  value={searchValue}
                  onChange={onSearchChange}
                  placeholder={searchPlaceholder}
                  size="sm"
                />
              </div>
            )}

            {primaryFilter && <div className="shrink-0">{primaryFilter}</div>}
            {filters && <div className="shrink-0">{filters}</div>}

            {secondaryFilters && (
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className={cn(
                      'h-[26px] px-2 text-xs font-medium gap-1 shrink-0 rounded-md',
                      activeFilterCount > 0 &&
                        'border-primary/60 text-primary bg-primary-soft/70'
                    )}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Bộ lọc</span>
                    {activeFilterCount > 0 && (
                      <span className="min-w-[16px] h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold tabular-nums inline-flex items-center justify-center">
                        {activeFilterCount}
                      </span>
                    )}
                    <ChevronDown className="w-3 h-3 text-muted-foreground" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  sideOffset={6}
                  className="w-80 sm:w-96 p-3.5 bg-popover text-popover-foreground border border-border shadow-xl rounded-xl z-50"
                >
                  <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-border">
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="w-4 h-4 text-primary" />
                      <h4 className="text-xs font-bold text-foreground">
                        {popoverTitle}
                      </h4>
                      {activeFilterCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums bg-primary-soft text-primary">
                          {activeFilterCount} đang áp dụng
                        </span>
                      )}
                    </div>
                    {onResetFilters && activeFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={onResetFilters}
                        className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Đặt lại
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">{secondaryFilters}</div>
                </PopoverContent>
              </Popover>
            )}

            {/* Chip đang lọc: cùng hàng, chip không vừa gom vào "+N" (Rule 25 mục 4) */}
            {hasFilterChips && (
              <InlineFilterChips onClearAll={onResetFilters}>
                {filterChips.map((chip) => (
                  <FilterChip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
                ))}
              </InlineFilterChips>
            )}
          </div>

          {/* Right Group: CỐ ĐỊNH (PINNED) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 z-10 pl-2 sm:pl-2.5 bg-white dark:bg-slate-900 border-l border-slate-100 dark:border-slate-800">
            {viewModes && viewModes.length > 0 && (
              <div
                role="group"
                aria-label="Chế độ hiển thị"
                className="inline-flex items-center p-0.5 h-[26px] rounded-md border border-slate-200/90 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90"
              >
                {viewModes.map((vm) => {
                  const isActive = activeViewMode === vm.key;
                  return (
                    <Tooltip key={vm.key}>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-pressed={isActive}
                          aria-label={vm.label}
                          onClick={() => onViewModeChange?.(vm.key)}
                          className={cn(
                            'inline-flex items-center gap-1 h-[22px] px-2 text-xs rounded-md font-medium transition-all cursor-pointer',
                            isActive
                              ? 'bg-card text-primary shadow-2xs font-semibold'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {vm.icon ? (
                            vm.icon
                          ) : vm.key === 'grid' ? (
                            <LayoutGrid className="w-3.5 h-3.5" />
                          ) : vm.key === 'kanban' ? (
                            <KanbanSquare className="w-3.5 h-3.5" />
                          ) : (
                            <Table2 className="w-3.5 h-3.5" />
                          )}
                          <span className="hidden xl:inline">{vm.label}</span>
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="bottom" className="text-xs">
                        {vm.label}
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
              </div>
            )}

            {density && onDensityChange && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={density === 'compact' ? 'Chuyển sang mật độ tiêu chuẩn' : 'Chuyển sang mật độ thu gọn'}
                    onClick={() => onDensityChange(density === 'compact' ? 'normal' : 'compact')}
                    className="h-[26px] w-[26px] inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shadow-2xs transition-colors cursor-pointer"
                  >
                    {density === 'compact' ? (
                      <Minimize2 className="w-3.5 h-3.5 text-primary" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs">
                  {density === 'compact'
                    ? 'Đang ở chế độ Thu gọn (Compact) — bấm để đổi sang Tiêu chuẩn'
                    : 'Đang ở chế độ Tiêu chuẩn (Normal) — bấm để đổi sang Thu gọn'}
                </TooltipContent>
              </Tooltip>
            )}

            {extraActions}

            {onRefresh && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRefresh}
                disabled={isRefreshing}
                title="Làm mới dữ liệu"
                aria-label="Làm mới dữ liệu"
                className="h-[26px] w-[26px] p-0 shrink-0"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', isRefreshing && 'animate-spin')} />
              </Button>
            )}

            {secondaryActions.length > 0 && (
              <>
                <div className="flex items-center gap-1.5">
                  {secondaryActions
                    .filter((act) => act.iconOnly)
                    .map((act, idx) => (
                      <Tooltip key={idx}>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={act.onClick}
                            disabled={act.disabled}
                            aria-label={act.tooltip || act.label}
                            className="h-[26px] w-[26px] p-0 shrink-0"
                          >
                            {act.icon}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom" className="text-xs">
                          {act.tooltip || act.label}
                        </TooltipContent>
                      </Tooltip>
                    ))}
                </div>

                {secondaryActions.some((act) => !act.iconOnly) && (
                  <>
                    <div className="hidden 2xl:flex items-center gap-1.5 shrink-0">
                      {secondaryActions
                        .filter((act) => !act.iconOnly)
                        .map((act, idx) => (
                          <Button
                            key={idx}
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={act.onClick}
                            disabled={act.disabled}
                            className="h-[26px] px-2.5 text-xs font-medium gap-1 shrink-0 whitespace-nowrap"
                          >
                            {act.icon}
                            <span>{act.label}</span>
                          </Button>
                        ))}
                    </div>

                    <div className="2xl:hidden">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-[26px] w-[26px] p-0 shrink-0"
                            title="Thao tác khác"
                            aria-label="Thao tác khác"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48 text-xs">
                          {secondaryActions
                            .filter((act) => !act.iconOnly)
                            .map((act, idx) => (
                              <DropdownMenuItem
                                key={idx}
                                onClick={act.onClick}
                                disabled={act.disabled}
                                className="gap-2 cursor-pointer py-2"
                              >
                                {act.icon}
                                <span>{act.label}</span>
                              </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </>
                )}
              </>
            )}

            {primaryAction && React.isValidElement(primaryAction) && primaryAction}
            {primaryAction && !React.isValidElement(primaryAction) && (
              <Button
                type="button"
                size="sm"
                onClick={(primaryAction as PrimaryActionItem).onClick}
                className={cn(
                  'h-[26px] px-3 text-xs font-semibold gap-1 rounded-md shrink-0 whitespace-nowrap',
                  (primaryAction as PrimaryActionItem).className
                )}
              >
                {(primaryAction as PrimaryActionItem).icon}
                <span>{(primaryAction as PrimaryActionItem).label}</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}

export default ListToolbar;
