import React from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Eye,
  FolderTree,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ORG_UNIT_TYPE_META, type EnrichedOrgUnitNode } from './orgChartUtils';

interface OrgChartNavigatorRailProps {
  treeData: EnrichedOrgUnitNode[];
  collapsedNodeIds: Set<string>;
  selectedUnitId: string | null;
  activeNodeId: string | null;
  matchedIds: Set<string>;
  ancestorIds: Set<string>;
  hasActiveFilter: boolean;
  onLocateNode: (node: EnrichedOrgUnitNode) => void;
  onInspectNode: (node: EnrichedOrgUnitNode) => void;
  onFocusBranch: (nodeId: string) => void;
  onToggleCollapse: (id: string) => void;
  onClose: () => void;
}

interface OutlineRowProps {
  node: EnrichedOrgUnitNode;
  depth: number;
  collapsedNodeIds: Set<string>;
  selectedUnitId: string | null;
  activeNodeId: string | null;
  matchedIds: Set<string>;
  ancestorIds: Set<string>;
  hasActiveFilter: boolean;
  onLocateNode: (node: EnrichedOrgUnitNode) => void;
  onInspectNode: (node: EnrichedOrgUnitNode) => void;
  onFocusBranch: (nodeId: string) => void;
  onToggleCollapse: (id: string) => void;
}

const OutlineRow: React.FC<OutlineRowProps> = ({
  node,
  depth,
  collapsedNodeIds,
  selectedUnitId,
  activeNodeId,
  matchedIds,
  ancestorIds,
  hasActiveFilter,
  onLocateNode,
  onInspectNode,
  onFocusBranch,
  onToggleCollapse,
}) => {
  const hasChildren = node.children.length > 0;
  const isCollapsed =
    collapsedNodeIds.has(node.id) && !(hasActiveFilter && ancestorIds.has(node.id));
  const isSelected = selectedUnitId === node.id || activeNodeId === node.id;
  const isMatch = hasActiveFilter && matchedIds.has(node.id);
  const isDimmed = hasActiveFilter && !matchedIds.has(node.id) && !ancestorIds.has(node.id);
  const meta = ORG_UNIT_TYPE_META[node.orgUnitType] ?? ORG_UNIT_TYPE_META.Unit;

  return (
    <div>
      <div
        className={cn(
          'group flex items-center gap-1 pr-1.5 py-1 rounded-md text-xs transition-colors cursor-pointer select-none',
          isSelected
            ? 'bg-primary-soft text-primary font-semibold'
            : isMatch
            ? 'bg-amber-50/90 text-amber-950 dark:bg-amber-950/50 dark:text-amber-200 font-medium'
            : 'text-foreground/85 hover:bg-muted/80',
          isDimmed && 'opacity-40 hover:opacity-90'
        )}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
        onClick={() => onLocateNode(node)}
        onDoubleClick={() => onInspectNode(node)}
      >
        {/* Expand/Collapse Caret */}
        {hasChildren ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse(node.id);
            }}
            aria-label={isCollapsed ? `Mở rộng ${node.name}` : `Thu gọn ${node.name}`}
            className="w-4 h-4 flex items-center justify-center rounded hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground shrink-0 cursor-pointer"
          >
            {isCollapsed ? (
              <ChevronRight className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>
        ) : (
          <span className="w-4 h-4 shrink-0 inline-flex items-center justify-center">
            <span className="w-1 h-1 rounded-full bg-border" />
          </span>
        )}

        {/* Type color dot */}
        <span
          className={cn('w-2 h-2 rounded-full shrink-0', meta.dotClass)}
          title={meta.label}
        />

        {/* Unit Name */}
        <span className="truncate flex-1 min-w-0" title={`${node.name} (${node.code})`}>
          {node.shortName || node.name}
        </span>

        {/* Missing leader subtle indicator */}
        {node.isMissingLeader && (
          <span
            title="Chưa bổ nhiệm Trưởng đơn vị"
            className="text-amber-500 shrink-0 group-hover:hidden"
          >
            <AlertTriangle className="w-3 h-3" />
          </span>
        )}

        {/* Headcount badge (hidden on row hover to reveal quick actions cleanly) */}
        <span
          className={cn(
            'text-[10.5px] font-semibold tabular-nums px-1.5 py-0.2 rounded shrink-0 group-hover:hidden',
            isSelected
              ? 'bg-primary/15 text-primary'
              : 'bg-muted text-muted-foreground'
          )}
        >
          {node.subtreeEmployeeCount}
        </span>

        {/* Quick hover actions */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="hidden group-hover:flex items-center gap-0.5 shrink-0"
        >
          <button
            type="button"
            onClick={() => onFocusBranch(node.id)}
            title="Tập trung nhánh này"
            aria-label={`Tập trung nhánh ${node.name}`}
            className="p-0.5 rounded text-muted-foreground hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 cursor-pointer"
          >
            <Crosshair className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onInspectNode(node)}
            title="Mở hồ sơ đơn vị"
            aria-label={`Xem hồ sơ ${node.name}`}
            className="p-0.5 rounded text-muted-foreground hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/60 cursor-pointer"
          >
            <Eye className="w-3 h-3" />
          </button>
        </div>
      </div>

      {hasChildren && !isCollapsed && (
        <div className="relative">
          {/* Vertical hierarchy guide line */}
          <div
            className="absolute top-0 bottom-1 w-px bg-border/70 pointer-events-none"
            style={{ left: `${depth * 14 + 13}px` }}
          />
          {node.children.map((child) => (
            <OutlineRow
              key={child.id}
              node={child}
              depth={depth + 1}
              collapsedNodeIds={collapsedNodeIds}
              selectedUnitId={selectedUnitId}
              activeNodeId={activeNodeId}
              matchedIds={matchedIds}
              ancestorIds={ancestorIds}
              hasActiveFilter={hasActiveFilter}
              onLocateNode={onLocateNode}
              onInspectNode={onInspectNode}
              onFocusBranch={onFocusBranch}
              onToggleCollapse={onToggleCollapse}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const OrgChartNavigatorRail: React.FC<OrgChartNavigatorRailProps> = ({
  treeData,
  collapsedNodeIds,
  selectedUnitId,
  activeNodeId,
  matchedIds,
  ancestorIds,
  hasActiveFilter,
  onLocateNode,
  onInspectNode,
  onFocusBranch,
  onToggleCollapse,
  onClose,
}) => {
  return (
    <aside
      aria-label="Cây điều hướng đơn vị tổ chức"
      className="w-[256px] max-w-[82vw] shrink-0 h-full bg-card/95 backdrop-blur-sm border-r border-border flex flex-col z-20"
    >
      <div className="h-9 px-2.5 border-b border-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <FolderTree className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <span
            className="text-xs font-semibold text-foreground truncate"
            title="Mục lục Cơ cấu — bấm để định vị trên sơ đồ · nhấn đúp để xem hồ sơ"
          >
            Mục lục Cơ cấu
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Ẩn mục lục (phím [)"
          aria-label="Ẩn mục lục cơ cấu"
          className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5">
        {treeData.map((root) => (
          <OutlineRow
            key={root.id}
            node={root}
            depth={0}
            collapsedNodeIds={collapsedNodeIds}
            selectedUnitId={selectedUnitId}
            activeNodeId={activeNodeId}
            matchedIds={matchedIds}
            ancestorIds={ancestorIds}
            hasActiveFilter={hasActiveFilter}
            onLocateNode={onLocateNode}
            onInspectNode={onInspectNode}
            onFocusBranch={onFocusBranch}
            onToggleCollapse={onToggleCollapse}
          />
        ))}
      </div>

      <p className="sr-only">Bấm để định vị trên sơ đồ · Nhấn đúp để xem hồ sơ</p>
    </aside>
  );
};
