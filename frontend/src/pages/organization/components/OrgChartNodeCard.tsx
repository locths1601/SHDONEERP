import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Edit2,
  History,
  MoveRight,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { StatusBadge } from '@/components/common';
import { cn } from '@/lib/utils';
import {
  ORG_UNIT_STATUS_LABELS,
  ORG_UNIT_TYPE_META,
  getInitials,
  type EnrichedOrgUnitNode,
  type OrgChartDensityMode,
  type OrgChartLayoutMode,
} from './orgChartUtils';

interface OrgChartNodeCardProps {
  node: EnrichedOrgUnitNode;
  totalScopeHeadcount: number;
  density: OrgChartDensityMode;
  layoutMode: OrgChartLayoutMode;
  isCollapsed: boolean;
  canManage: boolean;
  onInspect: (node: EnrichedOrgUnitNode) => void;
  onFocusBranch: (node: EnrichedOrgUnitNode) => void;
  onToggleCollapse: (id: string) => void;
  onAddChild: (parent: EnrichedOrgUnitNode) => void;
  onEdit: (node: EnrichedOrgUnitNode) => void;
  onMove: (node: EnrichedOrgUnitNode) => void;
  onDelete: (node: EnrichedOrgUnitNode) => void;
  onViewHistory: (id: string) => void;
  onHoverChange?: (nodeId: string | null) => void;
  isDragging?: boolean;
  isDropTarget?: boolean;
  isInvalidDropTarget?: boolean;
  isSelected?: boolean;
  isInReportingChain?: boolean;
  isSearchMatch?: boolean;
  isCurrentSearchMatch?: boolean;
  isDimmed?: boolean;
  onDragStart?: (e: React.DragEvent, node: EnrichedOrgUnitNode) => void;
  onDragOver?: (e: React.DragEvent, node: EnrichedOrgUnitNode) => void;
  onDragLeave?: (e: React.DragEvent, node: EnrichedOrgUnitNode) => void;
  onDrop?: (e: React.DragEvent, node: EnrichedOrgUnitNode) => void;
  onDragEnd?: (e: React.DragEvent) => void;
}

export const OrgChartNodeCard: React.FC<OrgChartNodeCardProps> = ({
  node,
  totalScopeHeadcount,
  density,
  layoutMode,
  isCollapsed,
  canManage,
  onInspect,
  onFocusBranch,
  onToggleCollapse,
  onAddChild,
  onEdit,
  onMove,
  onDelete,
  onViewHistory,
  onHoverChange,
  isDragging = false,
  isDropTarget = false,
  isInvalidDropTarget = false,
  isSelected = false,
  isInReportingChain = false,
  isSearchMatch = false,
  isCurrentSearchMatch = false,
  isDimmed = false,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
}) => {
  const hasChildren = node.children.length > 0;
  const meta = ORG_UNIT_TYPE_META[node.orgUnitType] ?? ORG_UNIT_TYPE_META.Unit;
  const isInactive = node.status !== 'Active';
  const isCompact = density === 'compact';
  const isHorizontal = layoutMode === 'horizontal';

  const headcountSharePct =
    totalScopeHeadcount > 0
      ? Math.min(100, Math.round((node.subtreeEmployeeCount / totalScopeHeadcount) * 100))
      : 0;
  const hiddenChildrenHeadcount = Math.max(0, node.subtreeEmployeeCount - node.directEmployeeCount);

  return (
    <div
      data-org-node-id={node.id}
      data-org-node-type={node.orgUnitType}
      onMouseEnter={() => onHoverChange?.(node.id)}
      onMouseLeave={() => onHoverChange?.(null)}
      className={cn(
        'relative inline-flex items-center group transition-opacity duration-200',
        isHorizontal ? 'flex-row' : 'flex-col',
        isDimmed && !isDropTarget && 'opacity-30 hover:opacity-95'
      )}
    >
      {/* Card Node */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`${node.name} (${node.code})`}
        draggable={canManage}
        onClick={() => onInspect(node)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onInspect(node);
          }
        }}
        onDragStart={(e) => canManage && onDragStart?.(e, node)}
        onDragOver={(e) => canManage && onDragOver?.(e, node)}
        onDragLeave={(e) => canManage && onDragLeave?.(e, node)}
        onDrop={(e) => canManage && onDrop?.(e, node)}
        onDragEnd={canManage ? onDragEnd : undefined}
        className={cn(
          'rounded-xl border bg-card text-card-foreground transition-all duration-150 select-none text-left relative',
          'shadow-[0_1px_2px_rgba(15,23,42,0.05),0_4px_12px_-4px_rgba(15,23,42,0.06)] hover:shadow-[0_6px_20px_-6px_rgba(15,23,42,0.14)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.35)]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70',
          isCompact ? 'w-[214px] p-2.5' : 'w-[264px] p-3',
          canManage ? 'cursor-pointer active:cursor-grabbing' : 'cursor-pointer',
          isInactive && 'opacity-75 bg-muted/60',
          isDragging && 'opacity-35 scale-95 border-dashed border-primary',
          isDropTarget
            ? isInvalidDropTarget
              ? 'ring-2 ring-rose-500 bg-rose-50/80 dark:bg-rose-950/40 border-rose-500 scale-[1.02] shadow-lg'
              : 'ring-2 ring-blue-500 bg-blue-50/80 dark:bg-blue-950/40 border-blue-500 scale-[1.02] shadow-lg'
            : isSelected
            ? 'ring-2 ring-primary/80 border-primary shadow-md'
            : isCurrentSearchMatch
            ? 'ring-2 ring-amber-500 border-amber-500 bg-amber-50/40 dark:bg-amber-950/30 shadow-md'
            : isSearchMatch
            ? 'ring-1.5 ring-amber-400/90 border-amber-400/90 bg-amber-50/20 dark:bg-amber-950/20'
            : isInReportingChain
            ? 'border-blue-400/90 dark:border-sky-500/80 ring-1 ring-blue-400/30 dark:ring-sky-500/25 shadow-sm'
            : 'border-border hover:border-slate-300 dark:hover:border-slate-600'
        )}
      >
        {/* Drag Drop Indicator Pill */}
        {isDropTarget && (
          <div className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap z-30 pointer-events-none">
            {isInvalidDropTarget ? (
              <span className="bg-rose-600 text-white text-[11px] font-semibold flex items-center gap-1 px-2.5 py-0.5 rounded-full shadow-md">
                <AlertCircle className="w-3 h-3" /> Không hợp lệ (vòng lặp)
              </span>
            ) : (
              <span className="bg-blue-600 text-white text-[11px] font-semibold flex items-center gap-1 px-2.5 py-0.5 rounded-full shadow-md">
                <MoveRight className="w-3 h-3" /> Thả để chuyển vào đây
              </span>
            )}
          </div>
        )}

        {/* Floating Quick Action Pill — positioned cleanly ABOVE the card edge so it never overlaps badges */}
        {!isDragging && !isDropTarget && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute -top-3.5 right-2 flex items-center gap-0.5 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-all duration-150 bg-popover/95 text-popover-foreground backdrop-blur-sm px-1 py-0.5 rounded-md border border-border shadow-md z-20"
          >
            <button
              type="button"
              title="Tập trung nhánh này"
              aria-label={`Tập trung nhánh ${node.name}`}
              onClick={() => onFocusBranch(node)}
              className="p-1 text-muted-foreground hover:text-indigo-600 hover:bg-indigo-50 dark:hover:text-indigo-300 dark:hover:bg-indigo-950/60 rounded transition-colors cursor-pointer"
            >
              <Crosshair className="w-3 h-3" />
            </button>
            {canManage && (
              <>
                <button
                  type="button"
                  title="Chỉnh sửa thông tin"
                  aria-label={`Sửa ${node.name}`}
                  onClick={() => onEdit(node)}
                  className="p-1 text-muted-foreground hover:text-blue-600 hover:bg-blue-50 dark:hover:text-sky-300 dark:hover:bg-blue-950/60 rounded transition-colors cursor-pointer"
                >
                  <Edit2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Điều chuyển cấp trên"
                  aria-label={`Điều chuyển ${node.name}`}
                  onClick={() => onMove(node)}
                  className="p-1 text-muted-foreground hover:text-amber-600 hover:bg-amber-50 dark:hover:text-amber-300 dark:hover:bg-amber-950/60 rounded transition-colors cursor-pointer"
                >
                  <MoveRight className="w-3 h-3" />
                </button>
              </>
            )}
            <button
              type="button"
              title="Xem hồ sơ & lịch sử"
              aria-label={`Lịch sử ${node.name}`}
              onClick={() => onViewHistory(node.id)}
              className="p-1 text-muted-foreground hover:text-purple-600 hover:bg-purple-50 dark:hover:text-purple-300 dark:hover:bg-purple-950/60 rounded transition-colors cursor-pointer"
            >
              <History className="w-3 h-3" />
            </button>
            {canManage && (
              <button
                type="button"
                title="Xóa đơn vị"
                aria-label={`Xóa ${node.name}`}
                onClick={() => onDelete(node)}
                className="p-1 text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:text-rose-300 dark:hover:bg-rose-950/60 rounded transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {/* Row 1: Semantic Type Badge + Monospace Code + Level / Status */}
        <div className={cn('flex items-center justify-between gap-1.5', isCompact ? 'mb-1' : 'mb-1.5')}>
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={cn(
                'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-semibold tracking-tight shrink-0',
                meta.badgeClass
              )}
            >
              <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', meta.dotClass)} />
              {meta.shortLabel}
            </span>
            <span className="font-mono text-[10.5px] font-semibold text-muted-foreground truncate">
              {node.code}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isInactive ? (
              <StatusBadge
                status={node.status}
                label={ORG_UNIT_STATUS_LABELS[node.status]}
                size="sm"
              />
            ) : (
              <>
                {node.isMissingLeader && (
                  <span
                    title="Chưa bổ nhiệm Trưởng đơn vị"
                    className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-400"
                  >
                    <AlertTriangle className="w-2.5 h-2.5" />
                  </span>
                )}
                <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-muted text-muted-foreground tabular-nums">
                  L{node.level}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Row 2: Unit Name */}
        <h4
          className={cn(
            'font-semibold text-foreground leading-snug',
            isCompact ? 'text-[12.5px] truncate' : 'text-[13.5px] line-clamp-2 min-h-[2.25em]'
          )}
          title={node.name}
        >
          {node.name}
        </h4>

        {/* Optional BU / ShortName (Standard Mode only) */}
        {!isCompact && (node.businessUnitName || node.shortName) && (
          <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-muted-foreground truncate">
            {node.shortName && <span className="truncate font-medium">{node.shortName}</span>}
            {node.businessUnitName && (
              <span
                title={`Đơn vị kinh doanh: ${node.businessUnitName}`}
                className="px-1.5 py-0.2 rounded bg-muted text-foreground/80 font-medium truncate max-w-[148px]"
              >
                BU: {node.businessUnitName}
              </span>
            )}
          </div>
        )}

        {/* Row 3: Compact Mode Inline Footer vs Standard Mode Leader + Headcount Bar */}
        {isCompact ? (
          <div className="mt-2 pt-1.5 border-t border-border/70 flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span
                className={cn(
                  'w-4.5 h-4.5 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0',
                  node.leaderName
                    ? meta.avatarBgClass
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-400'
                )}
              >
                {node.leaderName ? getInitials(node.leaderName) : '!'}
              </span>
              <span
                className={cn(
                  'truncate text-[11px]',
                  node.leaderName
                    ? 'text-foreground/85 font-medium'
                    : 'text-amber-600 dark:text-amber-400 italic'
                )}
                title={node.leaderName || 'Chưa bổ nhiệm trưởng đơn vị'}
              >
                {node.leaderName || 'Trống trưởng'}
              </span>
            </div>

            <span
              className="inline-flex items-center gap-1 font-bold text-foreground tabular-nums shrink-0"
              title={`Tổng toàn nhánh: ${node.subtreeEmployeeCount} NS (${node.directEmployeeCount} trực tiếp)`}
            >
              <Users className="w-3 h-3 text-muted-foreground" />
              {node.subtreeEmployeeCount.toLocaleString('vi-VN')}
            </span>
          </div>
        ) : (
          <>
            {/* Leader Strip */}
            <div className="mt-2 flex items-center gap-2 rounded-lg bg-muted/60 px-2 py-1.5 border border-border/60">
              <div
                className={cn(
                  'w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 shadow-2xs',
                  node.leaderName
                    ? meta.avatarBgClass
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-400'
                )}
              >
                {node.leaderName ? getInitials(node.leaderName) : '!'}
              </div>
              <div className="min-w-0 flex-1">
                <div
                  className={cn(
                    'text-xs font-medium truncate',
                    node.leaderName
                      ? 'text-foreground'
                      : 'text-amber-700 dark:text-amber-400 italic'
                  )}
                  title={node.leaderName || 'Chưa bổ nhiệm trưởng đơn vị'}
                >
                  {node.leaderName || 'Chưa bổ nhiệm trưởng ĐV'}
                </div>
              </div>
            </div>

            {/* Proportional Headcount Share Bar + Metrics */}
            <div className="mt-2.5 space-y-1.5">
              <div
                className="h-1 w-full rounded-full bg-muted overflow-hidden"
                title={
                  totalScopeHeadcount > 0
                    ? `Chiếm ${headcountSharePct}% tổng nhân sự phạm vi đang xem (${node.subtreeEmployeeCount}/${totalScopeHeadcount} NS)`
                    : 'Chưa có nhân sự'
                }
              >
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-300',
                    node.subtreeEmployeeCount > 0 ? meta.barClass : 'bg-transparent'
                  )}
                  style={{ width: `${node.subtreeEmployeeCount > 0 ? Math.max(4, headcountSharePct) : 0}%` }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                <span
                  title={
                    node.directChildCount > 0
                      ? `Tổng toàn nhánh: ${node.subtreeEmployeeCount} NS (${node.directEmployeeCount} trực tiếp tại cấp này)`
                      : `Nhân sự trực thuộc: ${node.directEmployeeCount}`
                  }
                  className={cn(
                    'inline-flex items-center gap-1 font-semibold',
                    node.subtreeEmployeeCount > 0 ? 'text-foreground' : 'text-muted-foreground'
                  )}
                >
                  <Users className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  <span>{node.subtreeEmployeeCount.toLocaleString('vi-VN')} NS</span>
                  {node.directChildCount > 0 && node.directEmployeeCount > 0 && (
                    <span className="text-[10px] font-normal text-muted-foreground">
                      ({node.directEmployeeCount} TT)
                    </span>
                  )}
                </span>

                <span className="text-muted-foreground font-medium shrink-0">
                  {node.directChildCount > 0
                    ? `${node.directChildCount} trực thuộc`
                    : headcountSharePct > 0
                    ? `${headcountSharePct}%`
                    : 'Đầu cuối'}
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Connector Controls Pill (Bottom for Vertical/Hybrid, Right for Horizontal) */}
      {(hasChildren || canManage) && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'relative z-10 flex items-center gap-0.5 shadow-sm rounded-full bg-card border border-border p-0.5 hover:shadow-md transition-all',
            isHorizontal ? '-ml-2.5 flex-col' : '-mt-2.5 flex-row'
          )}
        >
          {hasChildren && (
            <button
              type="button"
              onClick={() => onToggleCollapse(node.id)}
              title={
                isCollapsed
                  ? `Mở rộng ${node.subtreeUnitCount} đơn vị con (${hiddenChildrenHeadcount} NS)`
                  : 'Thu gọn nhánh con'
              }
              aria-label={isCollapsed ? `Mở rộng ${node.name}` : `Thu gọn ${node.name}`}
              className={cn(
                'flex items-center gap-0.5 px-2 py-0.5 text-[10.5px] font-semibold rounded-full transition-colors tabular-nums cursor-pointer whitespace-nowrap',
                isCollapsed
                  ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              )}
            >
              {isHorizontal ? (
                isCollapsed ? (
                  <>
                    <span>{node.directChildCount}</span>
                    <ChevronRight className="w-3 h-3" />
                  </>
                ) : (
                  <ChevronLeft className="w-3 h-3" />
                )
              ) : isCollapsed ? (
                <>
                  <ChevronDown className="w-3 h-3" />
                  <span>
                    {node.subtreeUnitCount} ĐV
                    {hiddenChildrenHeadcount > 0 ? ` · ${hiddenChildrenHeadcount} NS` : ''}
                  </span>
                </>
              ) : (
                <>
                  <ChevronUp className="w-3 h-3" />
                  <span>{node.directChildCount}</span>
                </>
              )}
            </button>
          )}

          {canManage && (
            <button
              type="button"
              onClick={() => onAddChild(node)}
              title={`Thêm đơn vị con trực thuộc ${node.name}`}
              aria-label={`Thêm đơn vị con trực thuộc ${node.name}`}
              className="w-5 h-5 rounded-full flex items-center justify-center text-muted-foreground hover:text-primary-foreground hover:bg-primary transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
