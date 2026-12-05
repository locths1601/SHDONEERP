import React from 'react';
import { cn } from '@/lib/utils';
import { OrgChartNodeCard } from './OrgChartNodeCard';
import type {
  EnrichedOrgUnitNode,
  OrgChartDensityMode,
  OrgChartLayoutMode,
} from './orgChartUtils';

interface OrgChartTreeNodeProps {
  node: EnrichedOrgUnitNode;
  totalScopeHeadcount: number;
  density: OrgChartDensityMode;
  layoutMode: OrgChartLayoutMode;
  collapsedNodeIds: Set<string>;
  canManage: boolean;
  selectedUnitId: string | null;
  reportingChainIds: Set<string>;
  hasActiveChain: boolean;
  matchedIds: Set<string>;
  currentMatchId: string | null;
  ancestorIds: Set<string>;
  hasActiveFilter: boolean;
  onInspect: (node: EnrichedOrgUnitNode) => void;
  onFocusBranch: (node: EnrichedOrgUnitNode) => void;
  onToggleCollapse: (id: string) => void;
  onAddChild: (parent: EnrichedOrgUnitNode) => void;
  onEdit: (node: EnrichedOrgUnitNode) => void;
  onMove: (node: EnrichedOrgUnitNode) => void;
  onDelete: (node: EnrichedOrgUnitNode) => void;
  onViewHistory: (id: string) => void;
  onHoverChange: (nodeId: string | null) => void;
  draggedNode: EnrichedOrgUnitNode | null;
  dragOverTargetId: string | null;
  invalidTargetIds: Set<string>;
  onDragStart: (e: React.DragEvent, node: EnrichedOrgUnitNode) => void;
  onDragOver: (e: React.DragEvent, node: EnrichedOrgUnitNode) => void;
  onDragLeave: (e: React.DragEvent, node: EnrichedOrgUnitNode) => void;
  onDrop: (e: React.DragEvent, node: EnrichedOrgUnitNode) => void;
  onDragEnd: (e: React.DragEvent) => void;
}

export const OrgChartTreeNode: React.FC<OrgChartTreeNodeProps> = ({
  node,
  totalScopeHeadcount,
  density,
  layoutMode,
  collapsedNodeIds,
  canManage,
  selectedUnitId,
  reportingChainIds,
  hasActiveChain,
  matchedIds,
  currentMatchId,
  ancestorIds,
  hasActiveFilter,
  onInspect,
  onFocusBranch,
  onToggleCollapse,
  onAddChild,
  onEdit,
  onMove,
  onDelete,
  onViewHistory,
  onHoverChange,
  draggedNode,
  dragOverTargetId,
  invalidTargetIds,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
}) => {
  // Khi đang lọc / tìm kiếm, tự động mở nhánh tổ tiên để hiển thị mọi kết quả ẩn bên trong.
  const isCollapsed =
    collapsedNodeIds.has(node.id) && !(hasActiveFilter && ancestorIds.has(node.id));
  const children = node.children || [];
  const hasChildren = children.length > 0;

  const isDragging = draggedNode?.id === node.id;
  const isDropTarget = dragOverTargetId === node.id;
  const isInvalidDropTarget = invalidTargetIds.has(node.id);
  const isSearchMatch = hasActiveFilter && matchedIds.has(node.id);
  const isCurrentSearchMatch = Boolean(currentMatchId && currentMatchId === node.id);
  const isInReportingChain = hasActiveChain && reportingChainIds.has(node.id);

  const isDimmedByFilter =
    hasActiveFilter && !matchedIds.has(node.id) && !ancestorIds.has(node.id);
  const isDimmedByChain = !hasActiveFilter && hasActiveChain && !isInReportingChain;
  const isDimmed = isDimmedByFilter || isDimmedByChain;

  const isHorizontal = layoutMode === 'horizontal';
  // Chế độ Kết hợp (Hybrid): khi một đơn vị có >= 3 đơn vị con và tất cả đều là đơn vị đầu cuối (leaf),
  // xếp dọc gọn gàng theo trục đứng để tránh làm sơ đồ phình ngang hàng nghìn pixel.
  const shouldStackLeaves =
    layoutMode === 'hybrid' && children.length >= 3 && node.allChildrenAreLeaves;

  const cardElement = (
    <OrgChartNodeCard
      node={node}
      totalScopeHeadcount={totalScopeHeadcount}
      density={density}
      layoutMode={layoutMode}
      isCollapsed={isCollapsed}
      canManage={canManage}
      isSelected={selectedUnitId === node.id}
      isInReportingChain={isInReportingChain}
      isSearchMatch={isSearchMatch}
      isCurrentSearchMatch={isCurrentSearchMatch}
      isDimmed={isDimmed}
      onInspect={onInspect}
      onFocusBranch={onFocusBranch}
      onToggleCollapse={onToggleCollapse}
      onAddChild={onAddChild}
      onEdit={onEdit}
      onMove={onMove}
      onDelete={onDelete}
      onViewHistory={onViewHistory}
      onHoverChange={onHoverChange}
      isDragging={isDragging}
      isDropTarget={isDropTarget}
      isInvalidDropTarget={isInvalidDropTarget}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    />
  );

  // ================= LAYOUT 1: HORIZONTAL (LEFT -> RIGHT) =================
  if (isHorizontal) {
    const anyChildInChain =
      hasActiveChain &&
      isInReportingChain &&
      children.some((c) => reportingChainIds.has(c.id));

    return (
      <div className="flex flex-row items-center">
        {cardElement}

        {hasChildren && !isCollapsed && (
          <div className="flex flex-row items-center">
            {/* Đường ngang từ cha ra trục dọc */}
            <div
              className={cn(
                'h-[1.5px] w-6 transition-colors duration-150',
                anyChildInChain
                  ? 'bg-blue-500 dark:bg-sky-400'
                  : 'bg-slate-300 dark:bg-slate-700'
              )}
            />

            {/* Cột các đơn vị con */}
            <div className="flex flex-col justify-center">
              {children.map((child, index) => {
                const isFirst = index === 0;
                const isLast = index === children.length - 1;
                const isOnlyOne = children.length === 1;
                const isEdgeActive =
                  hasActiveChain && isInReportingChain && reportingChainIds.has(child.id);

                return (
                  <div key={child.id} className="relative flex flex-row items-center py-2">
                    {!isOnlyOne && (
                      <div
                        className={cn(
                          'absolute left-0 w-[1.5px] transition-colors duration-150',
                          isEdgeActive
                            ? 'bg-blue-500 dark:bg-sky-400 z-10'
                            : 'bg-slate-300 dark:bg-slate-700',
                          isFirst ? 'top-1/2 bottom-0' : isLast ? 'top-0 bottom-1/2' : 'top-0 bottom-0'
                        )}
                      />
                    )}

                    {/* Đường ngang vào thẻ con */}
                    <div
                      className={cn(
                        'h-[1.5px] w-6 shrink-0 transition-colors duration-150',
                        isEdgeActive
                          ? 'bg-blue-500 dark:bg-sky-400'
                          : 'bg-slate-300 dark:bg-slate-700'
                      )}
                    />

                    <OrgChartTreeNode
                      node={child}
                      totalScopeHeadcount={totalScopeHeadcount}
                      density={density}
                      layoutMode={layoutMode}
                      collapsedNodeIds={collapsedNodeIds}
                      canManage={canManage}
                      selectedUnitId={selectedUnitId}
                      reportingChainIds={reportingChainIds}
                      hasActiveChain={hasActiveChain}
                      matchedIds={matchedIds}
                      currentMatchId={currentMatchId}
                      ancestorIds={ancestorIds}
                      hasActiveFilter={hasActiveFilter}
                      onInspect={onInspect}
                      onFocusBranch={onFocusBranch}
                      onToggleCollapse={onToggleCollapse}
                      onAddChild={onAddChild}
                      onEdit={onEdit}
                      onMove={onMove}
                      onDelete={onDelete}
                      onViewHistory={onViewHistory}
                      onHoverChange={onHoverChange}
                      draggedNode={draggedNode}
                      dragOverTargetId={dragOverTargetId}
                      invalidTargetIds={invalidTargetIds}
                      onDragStart={onDragStart}
                      onDragOver={onDragOver}
                      onDragLeave={onDragLeave}
                      onDrop={onDrop}
                      onDragEnd={onDragEnd}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================= LAYOUT 2: HYBRID STACKED LEAVES =================
  if (hasChildren && !isCollapsed && shouldStackLeaves) {
    const anyChildInChain =
      hasActiveChain &&
      isInReportingChain &&
      children.some((c) => reportingChainIds.has(c.id));

    return (
      <div className="flex flex-col items-center">
        {cardElement}

        <div className="flex flex-col items-start pl-6">
          {/* Trục dọc ngắn nối xuống cụm lá */}
          <div
            className={cn(
              'w-[1.5px] h-4 ml-4 transition-colors duration-150',
              anyChildInChain
                ? 'bg-blue-500 dark:bg-sky-400'
                : 'bg-slate-300 dark:bg-slate-700'
            )}
          />
          <div className="flex flex-col ml-4">
            {children.map((child, index) => {
              const isLast = index === children.length - 1;
              const isEdgeActive =
                hasActiveChain && isInReportingChain && reportingChainIds.has(child.id);

              return (
                <div key={child.id} className="relative flex flex-row items-center py-1.5 pl-5">
                  {/* Trục dọc bên trái danh sách lá */}
                  <div
                    className={cn(
                      'absolute left-0 w-[1.5px] transition-colors duration-150',
                      isEdgeActive
                        ? 'bg-blue-500 dark:bg-sky-400 z-10'
                        : 'bg-slate-300 dark:bg-slate-700',
                      isLast ? 'top-0 bottom-1/2' : 'top-0 bottom-0'
                    )}
                  />
                  {/* Nhánh ngang nối vào thẻ lá */}
                  <div
                    className={cn(
                      'absolute left-0 top-1/2 w-5 h-[1.5px] transition-colors duration-150',
                      isEdgeActive
                        ? 'bg-blue-500 dark:bg-sky-400 z-10'
                        : 'bg-slate-300 dark:bg-slate-700'
                    )}
                  />
                  <OrgChartTreeNode
                    node={child}
                    totalScopeHeadcount={totalScopeHeadcount}
                    density={density}
                    layoutMode={layoutMode}
                    collapsedNodeIds={collapsedNodeIds}
                    canManage={canManage}
                    selectedUnitId={selectedUnitId}
                    reportingChainIds={reportingChainIds}
                    hasActiveChain={hasActiveChain}
                    matchedIds={matchedIds}
                    currentMatchId={currentMatchId}
                    ancestorIds={ancestorIds}
                    hasActiveFilter={hasActiveFilter}
                    onInspect={onInspect}
                    onFocusBranch={onFocusBranch}
                    onToggleCollapse={onToggleCollapse}
                    onAddChild={onAddChild}
                    onEdit={onEdit}
                    onMove={onMove}
                    onDelete={onDelete}
                    onViewHistory={onViewHistory}
                    onHoverChange={onHoverChange}
                    draggedNode={draggedNode}
                    dragOverTargetId={dragOverTargetId}
                    invalidTargetIds={invalidTargetIds}
                    onDragStart={onDragStart}
                    onDragOver={onDragOver}
                    onDragLeave={onDragLeave}
                    onDrop={onDrop}
                    onDragEnd={onDragEnd}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ================= LAYOUT 3: CLASSIC TOP-DOWN VERTICAL =================
  const anyChildInChain =
    hasActiveChain &&
    isInReportingChain &&
    children.some((c) => reportingChainIds.has(c.id));

  return (
    <div className="flex flex-col items-center">
      {cardElement}

      {hasChildren && !isCollapsed && (
        <div className="flex flex-col items-center w-full">
          {/* Đường dọc từ thẻ cha xuống đường nhánh ngang */}
          <div
            className={cn(
              'w-[1.5px] h-5 transition-colors duration-150',
              anyChildInChain
                ? 'bg-blue-500 dark:bg-sky-400'
                : 'bg-slate-300 dark:bg-slate-700'
            )}
          />

          {/* Hàng các đơn vị con */}
          <div className="flex justify-center items-start">
            {children.map((child, index) => {
              const isFirst = index === 0;
              const isLast = index === children.length - 1;
              const isOnlyOne = children.length === 1;
              const isEdgeActive =
                hasActiveChain && isInReportingChain && reportingChainIds.has(child.id);

              return (
                <div
                  key={child.id}
                  className={cn(
                    'relative flex flex-col items-center',
                    density === 'compact' ? 'px-2' : 'px-3'
                  )}
                >
                  {!isOnlyOne && (
                    <div
                      className={cn(
                        'absolute top-0 h-[1.5px] transition-colors duration-150',
                        anyChildInChain
                          ? 'bg-slate-300 dark:bg-slate-700'
                          : 'bg-slate-300 dark:bg-slate-700',
                        isFirst
                          ? 'left-1/2 right-0'
                          : isLast
                          ? 'left-0 right-1/2'
                          : 'left-0 right-0'
                      )}
                    />
                  )}

                  {/* Đường dọc xuống đỉnh thẻ con */}
                  <div
                    className={cn(
                      'w-[1.5px] h-5 transition-colors duration-150',
                      isEdgeActive
                        ? 'bg-blue-500 dark:bg-sky-400'
                        : 'bg-slate-300 dark:bg-slate-700'
                    )}
                  />

                  <OrgChartTreeNode
                    node={child}
                    totalScopeHeadcount={totalScopeHeadcount}
                    density={density}
                    layoutMode={layoutMode}
                    collapsedNodeIds={collapsedNodeIds}
                    canManage={canManage}
                    selectedUnitId={selectedUnitId}
                    reportingChainIds={reportingChainIds}
                    hasActiveChain={hasActiveChain}
                    matchedIds={matchedIds}
                    currentMatchId={currentMatchId}
                    ancestorIds={ancestorIds}
                    hasActiveFilter={hasActiveFilter}
                    onInspect={onInspect}
                    onFocusBranch={onFocusBranch}
                    onToggleCollapse={onToggleCollapse}
                    onAddChild={onAddChild}
                    onEdit={onEdit}
                    onMove={onMove}
                    onDelete={onDelete}
                    onViewHistory={onViewHistory}
                    onHoverChange={onHoverChange}
                    draggedNode={draggedNode}
                    dragOverTargetId={dragOverTargetId}
                    invalidTargetIds={invalidTargetIds}
                    onDragStart={onDragStart}
                    onDragOver={onDragOver}
                    onDragLeave={onDragLeave}
                    onDrop={onDrop}
                    onDragEnd={onDragEnd}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
