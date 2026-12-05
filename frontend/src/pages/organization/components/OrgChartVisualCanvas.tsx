import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FolderClosed,
  FolderOpen,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Map as MapIcon,
  Maximize,
  Maximize2,
  Minimize,
  Minimize2,
  MoveRight,
  PanelLeft,
  Plus,
  Printer,
  Rows3,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, Modal, Textarea } from '@/components/common';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { FIELD_LABEL } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { OrgChartMinimap } from './OrgChartMinimap';
import { OrgChartNavigatorRail } from './OrgChartNavigatorRail';
import { OrgChartTreeNode } from './OrgChartTreeNode';
import {
  ORG_UNIT_TYPE_META,
  buildOrgChartSvg,
  buildOrgUnitsCsv,
  computeReportingChainIds,
  triggerTextFileDownload,
  type EnrichedOrgUnitNode,
  type OrgChartDensityMode,
  type OrgChartLayoutMode,
} from './orgChartUtils';

const LAYOUT_STORAGE_KEY = 'shd_org_chart_layout_v2';
const DENSITY_STORAGE_KEY = 'shd_org_chart_density_v2';
const NAVIGATOR_STORAGE_KEY = 'shd_org_chart_navigator_v2';
const MINIMAP_STORAGE_KEY = 'shd_org_chart_minimap_v2';

const MIN_SCALE = 0.25;
const MAX_SCALE = 1.8;

interface OrgChartVisualCanvasProps {
  treeData: EnrichedOrgUnitNode[];
  totalScopeHeadcount: number;
  legalEntityName?: string;
  collapsedNodeIds: Set<string>;
  canManage: boolean;
  selectedUnitId: string | null;
  matchedIds: Set<string>;
  matchedOrderedIds: string[];
  ancestorIds: Set<string>;
  hasActiveFilter: boolean;
  focusTrail: EnrichedOrgUnitNode[];
  onSelectFocusUnit: (unitId: string | null) => void;
  onClearActiveFilter: () => void;
  onInspect: (node: EnrichedOrgUnitNode) => void;
  onToggleCollapse: (id: string) => void;
  onSetDepthPreset: (depth: number | 'all' | 'none') => void;
  onAddChild: (parent: EnrichedOrgUnitNode | null) => void;
  onEdit: (node: EnrichedOrgUnitNode) => void;
  onMove: (node: EnrichedOrgUnitNode) => void;
  onDelete: (node: EnrichedOrgUnitNode) => void;
  onViewHistory: (id: string) => void;
  onReparentByDragDrop: (
    draggedUnit: EnrichedOrgUnitNode,
    newParentUnit: EnrichedOrgUnitNode | null,
    reason: string
  ) => void;
  isKpiExpanded?: boolean;
}

function readStoredString<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const val = window.localStorage.getItem(key) as T | null;
    if (val && allowed.includes(val)) return val;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function readStoredBool(key: string, fallback: boolean): boolean {
  try {
    const val = window.localStorage.getItem(key);
    if (val === '1') return true;
    if (val === '0') return false;
  } catch {
    // ignore
  }
  return fallback;
}

export const OrgChartVisualCanvas: React.FC<OrgChartVisualCanvasProps> = ({
  treeData,
  totalScopeHeadcount,
  legalEntityName,
  collapsedNodeIds,
  canManage,
  selectedUnitId,
  matchedIds,
  matchedOrderedIds,
  ancestorIds,
  hasActiveFilter,
  focusTrail,
  onSelectFocusUnit,
  onClearActiveFilter,
  onInspect,
  onToggleCollapse,
  onSetDepthPreset,
  onAddChild,
  onEdit,
  onMove,
  onDelete,
  onViewHistory,
  onReparentByDragDrop,
  isKpiExpanded = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Persisted workspace preferences
  const [layoutMode, setLayoutMode] = useState<OrgChartLayoutMode>(() =>
    readStoredString(LAYOUT_STORAGE_KEY, ['vertical', 'horizontal', 'hybrid'] as const, 'hybrid')
  );
  const [density, setDensity] = useState<OrgChartDensityMode>(() =>
    readStoredString(DENSITY_STORAGE_KEY, ['standard', 'compact'] as const, 'standard')
  );
  const [isNavigatorOpen, setIsNavigatorOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1280) return false;
    return readStoredBool(NAVIGATOR_STORAGE_KEY, true);
  });
  const [isMinimapOpen, setIsMinimapOpen] = useState<boolean>(() =>
    readStoredBool(MINIMAP_STORAGE_KEY, true)
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Viewport transform states
  const [scale, setScale] = useState<number>(1);
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [isAnimatingTransform, setIsAnimatingTransform] = useState<boolean>(false);
  const panOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const scaleRef = useRef<number>(1);
  const positionRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  scaleRef.current = scale;
  positionRef.current = position;

  // Reporting-chain hover & located node state
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [locatedNodeId, setLocatedNodeId] = useState<string | null>(null);
  const [currentMatchIndex, setCurrentMatchIndex] = useState<number>(0);

  // Drag and drop states
  const [draggedNode, setDraggedNode] = useState<EnrichedOrgUnitNode | null>(null);
  const [dragOverTargetId, setDragOverTargetId] = useState<string | null>(null);
  const [isOverRootDropZone, setIsOverRootDropZone] = useState<boolean>(false);
  const [pendingMove, setPendingMove] = useState<{
    dragged: EnrichedOrgUnitNode;
    target: EnrichedOrgUnitNode | null;
  } | null>(null);
  const [moveReason, setMoveReason] = useState<string>('');

  // Persist user preferences
  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, layoutMode);
    } catch {
      // ignore
    }
  }, [layoutMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DENSITY_STORAGE_KEY, density);
    } catch {
      // ignore
    }
  }, [density]);

  useEffect(() => {
    try {
      window.localStorage.setItem(NAVIGATOR_STORAGE_KEY, isNavigatorOpen ? '1' : '0');
    } catch {
      // ignore
    }
  }, [isNavigatorOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem(MINIMAP_STORAGE_KEY, isMinimapOpen ? '1' : '0');
    } catch {
      // ignore
    }
  }, [isMinimapOpen]);

  // Reporting chain highlight (on hover or selection)
  const activeChainTargetId = hoveredNodeId || locatedNodeId || selectedUnitId;
  const reportingChainIds = useMemo(
    () => computeReportingChainIds(treeData, activeChainTargetId),
    [treeData, activeChainTargetId]
  );
  const hasActiveChain = Boolean(activeChainTargetId && reportingChainIds.size > 0);

  // Invalid drag targets (self + descendants + existing parent)
  const getDescendantIds = useCallback((root: EnrichedOrgUnitNode): Set<string> => {
    const ids = new Set<string>();
    const traverse = (node: EnrichedOrgUnitNode) => {
      for (const child of node.children) {
        ids.add(child.id);
        traverse(child);
      }
    };
    traverse(root);
    return ids;
  }, []);

  const invalidTargetIds = useMemo(() => {
    if (!draggedNode) return new Set<string>();
    const descendants = getDescendantIds(draggedNode);
    descendants.add(draggedNode.id);
    if (draggedNode.parentOrgUnitId) {
      descendants.add(draggedNode.parentOrgUnitId);
    }
    return descendants;
  }, [draggedNode, getDescendantIds]);

  const animateTransformBriefly = useCallback(() => {
    setIsAnimatingTransform(true);
    window.setTimeout(() => setIsAnimatingTransform(false), 260);
  }, []);

  const handleFitToScreen = useCallback(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;

    const cw = container.clientWidth;
    const ch = container.clientHeight;
    const naturalW = content.offsetWidth || 1;
    const naturalH = content.offsetHeight || 1;
    if (cw <= 0 || ch <= 0 || naturalW <= 0 || naturalH <= 0) return;

    const padX = 56;
    const padY = 88;
    const ratio = Math.min((cw - padX) / naturalW, (ch - padY) / naturalH, 1.02);
    const nextScale = Math.max(0.28, Math.min(1.02, Math.round(ratio * 100) / 100));
    const offsetX = Math.max(24, (cw - naturalW * nextScale) / 2);
    const offsetY =
      layoutMode === 'horizontal'
        ? Math.max(56, (ch - naturalH * nextScale) / 2)
        : 58;

    animateTransformBriefly();
    setScale(nextScale);
    setPosition({ x: offsetX, y: offsetY });
  }, [animateTransformBriefly, layoutMode]);

  const handleResetView = useCallback(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    animateTransformBriefly();
    if (container && content) {
      const cw = container.clientWidth;
      const naturalW = content.offsetWidth;
      const offsetX = cw > naturalW ? (cw - naturalW) / 2 : 32;
      setScale(1);
      setPosition({ x: offsetX, y: 58 });
      return;
    }
    setScale(1);
    setPosition({ x: 32, y: 58 });
  }, [animateTransformBriefly]);

  /**
   * Zoom-to-point (chuẩn Figma/Miro): giữ nguyên điểm dưới con trỏ chuột (hoặc tâm khung hình).
   */
  const zoomAtPoint = useCallback((nextScaleRaw: number, focalX: number, focalY: number) => {
    const prevScale = scaleRef.current;
    const prevPos = positionRef.current;
    const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Math.round(nextScaleRaw * 100) / 100));
    if (nextScale === prevScale) return;

    const ratio = nextScale / prevScale;
    const nextX = focalX - (focalX - prevPos.x) * ratio;
    const nextY = focalY - (focalY - prevPos.y) * ratio;

    setScale(nextScale);
    setPosition({ x: nextX, y: nextY });
  }, []);

  const zoomCenterBy = useCallback(
    (delta: number) => {
      const container = containerRef.current;
      const cx = container ? container.clientWidth / 2 : 400;
      const cy = container ? container.clientHeight / 2 : 260;
      animateTransformBriefly();
      zoomAtPoint(scaleRef.current + delta, cx, cy);
    },
    [animateTransformBriefly, zoomAtPoint]
  );

  /**
   * Smoothly pan and center a specific org unit card inside the viewport.
   */
  const panToNodeId = useCallback(
    (nodeId: string, preferredScale?: number) => {
      const container = containerRef.current;
      const content = contentRef.current;
      if (!container || !content) return;

      const nodeEl = content.querySelector<HTMLElement>(
        `[data-org-node-id="${CSS.escape(nodeId)}"]`
      );
      if (!nodeEl) return;

      const curScale = scaleRef.current || 1;
      const targetScale =
        preferredScale != null
          ? Math.max(MIN_SCALE, Math.min(MAX_SCALE, preferredScale))
          : Math.max(curScale, 0.85);

      const contentRect = content.getBoundingClientRect();
      const nodeRect = nodeEl.getBoundingClientRect();
      // Center of the target node in unscaled content coordinates
      const nodeCenterX = (nodeRect.left - contentRect.left + nodeRect.width / 2) / curScale;
      const nodeCenterY = (nodeRect.top - contentRect.top + nodeRect.height / 2) / curScale;

      const cw = container.clientWidth;
      const ch = container.clientHeight;

      animateTransformBriefly();
      setScale(targetScale);
      setPosition({
        x: cw / 2 - nodeCenterX * targetScale,
        y: ch / 2 - nodeCenterY * targetScale,
      });
      setLocatedNodeId(nodeId);
    },
    [animateTransformBriefly]
  );

  // Auto fit when root tree, layout mode, density, or fullscreen changes
  const layoutSignature = useMemo(
    () =>
      `${treeData.map((r) => `${r.id}:${r.subtreeUnitCount}`).join('|')}__${layoutMode}__${density}__${collapsedNodeIds.size}__${isFullscreen}`,
    [treeData, layoutMode, density, collapsedNodeIds.size, isFullscreen]
  );

  const rootOrModeSignature = useMemo(
    () => `${treeData.map((r) => `${r.id}:${r.subtreeUnitCount}`).join('|')}__${layoutMode}__${density}`,
    [treeData, layoutMode, density]
  );

  useEffect(() => {
    if (treeData.length === 0) return;
    const raf = window.requestAnimationFrame(() => {
      handleFitToScreen();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [rootOrModeSignature, handleFitToScreen, treeData.length]);

  // Search match stepper sync
  useEffect(() => {
    setCurrentMatchIndex(0);
    if (hasActiveFilter && matchedOrderedIds.length > 0) {
      const firstId = matchedOrderedIds[0];
      const timer = window.setTimeout(() => {
        panToNodeId(firstId);
      }, 120);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [hasActiveFilter, matchedOrderedIds, panToNodeId]);

  const currentMatchId =
    hasActiveFilter && matchedOrderedIds.length > 0
      ? matchedOrderedIds[currentMatchIndex % matchedOrderedIds.length]
      : null;

  const stepSearchMatch = useCallback(
    (direction: 1 | -1) => {
      if (matchedOrderedIds.length === 0) return;
      const nextIdx =
        (currentMatchIndex + direction + matchedOrderedIds.length) % matchedOrderedIds.length;
      setCurrentMatchIndex(nextIdx);
      panToNodeId(matchedOrderedIds[nextIdx]);
    },
    [currentMatchIndex, matchedOrderedIds, panToNodeId]
  );

  // Native non-passive wheel handler for smooth zoom-to-pointer (Ctrl/Meta) & wheel panning
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        const focalX = e.clientX - rect.left;
        const focalY = e.clientY - rect.top;
        const factor = e.deltaY < 0 ? 1.1 : 0.9;
        zoomAtPoint(scaleRef.current * factor, focalX, focalY);
      } else {
        // Trackpad 2-finger pan or mouse wheel pan (Shift flips vertical to horizontal)
        const dx = e.shiftKey && e.deltaX === 0 ? -e.deltaY : -e.deltaX;
        const dy = e.shiftKey && e.deltaX === 0 ? 0 : -e.deltaY;
        setPosition((prev) => ({
          x: prev.x + dx,
          y: prev.y + dy,
        }));
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAtPoint]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (isFullscreen) {
          setIsFullscreen(false);
          return;
        }
        if (locatedNodeId) {
          setLocatedNodeId(null);
        }
        return;
      }

      if (isEditing || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        handleFitToScreen();
      } else if (e.key === '0') {
        e.preventDefault();
        handleResetView();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomCenterBy(0.14);
      } else if (e.key === '-') {
        e.preventDefault();
        zoomCenterBy(-0.14);
      } else if (e.key === '[') {
        e.preventDefault();
        setIsNavigatorOpen((prev) => !prev);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setIsMinimapOpen((prev) => !prev);
      } else if (e.key === 'n' && hasActiveFilter && matchedOrderedIds.length > 1) {
        e.preventDefault();
        stepSearchMatch(1);
      } else if (e.key === 'p' && hasActiveFilter && matchedOrderedIds.length > 1) {
        e.preventDefault();
        stepSearchMatch(-1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleFitToScreen,
    handleResetView,
    hasActiveFilter,
    isFullscreen,
    locatedNodeId,
    matchedOrderedIds.length,
    stepSearchMatch,
    zoomCenterBy,
  ]);

  // Pointer pan handlers (mouse + touch)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('[draggable], button, input, select, [role="button"]')) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPanning(true);
    setLocatedNodeId(null);
    panOriginRef.current = {
      x: e.clientX - positionRef.current.x,
      y: e.clientY - positionRef.current.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning) return;
    setPosition({
      x: e.clientX - panOriginRef.current.x,
      y: e.clientY - panOriginRef.current.y,
    });
  };

  const handlePointerUp = () => {
    if (isPanning) setIsPanning(false);
  };

  // Drag & drop reparenting
  const handleDragStart = (e: React.DragEvent, node: EnrichedOrgUnitNode) => {
    if (!canManage) return;
    e.stopPropagation();
    setDraggedNode(node);
    e.dataTransfer.setData('text/plain', node.id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, node: EnrichedOrgUnitNode) => {
    if (!canManage) return;
    e.preventDefault();
    e.stopPropagation();
    if (!draggedNode || draggedNode.id === node.id) return;
    setDragOverTargetId(node.id);
    e.dataTransfer.dropEffect = invalidTargetIds.has(node.id) ? 'none' : 'move';
  };

  const handleDragLeave = (e: React.DragEvent, node: EnrichedOrgUnitNode) => {
    e.preventDefault();
    e.stopPropagation();
    if (dragOverTargetId === node.id) setDragOverTargetId(null);
  };

  const handleDrop = (e: React.DragEvent, targetNode: EnrichedOrgUnitNode) => {
    if (!canManage) return;
    e.preventDefault();
    e.stopPropagation();
    setDragOverTargetId(null);
    if (!draggedNode || draggedNode.id === targetNode.id) return;

    if (invalidTargetIds.has(targetNode.id)) {
      toast.error(
        `Không thể chuyển '${draggedNode.name}' vào '${targetNode.name}' vì sẽ tạo vòng lặp cha-con (ORG-BR-002).`
      );
      setDraggedNode(null);
      return;
    }

    if (draggedNode.parentOrgUnitId === targetNode.id) {
      toast.info(`Đơn vị '${draggedNode.name}' hiện đã trực thuộc '${targetNode.name}'.`);
      setDraggedNode(null);
      return;
    }

    setPendingMove({ dragged: draggedNode, target: targetNode });
    setMoveReason(`Điều chuyển '${draggedNode.name}' sang trực thuộc '${targetNode.name}'`);
    setDraggedNode(null);
  };

  const handleDragEnd = () => {
    setDraggedNode(null);
    setDragOverTargetId(null);
    setIsOverRootDropZone(false);
  };

  const handleRootZoneDragOver = (e: React.DragEvent) => {
    if (!canManage) return;
    e.preventDefault();
    if (draggedNode && draggedNode.parentOrgUnitId !== null) {
      setIsOverRootDropZone(true);
      e.dataTransfer.dropEffect = 'move';
    }
  };

  const handleRootZoneDrop = (e: React.DragEvent) => {
    if (!canManage) return;
    e.preventDefault();
    setIsOverRootDropZone(false);
    if (!draggedNode) return;

    if (draggedNode.parentOrgUnitId === null) {
      toast.info(`Đơn vị '${draggedNode.name}' vốn đã là đơn vị gốc cấp cao nhất.`);
      setDraggedNode(null);
      return;
    }

    setPendingMove({ dragged: draggedNode, target: null });
    setMoveReason(`Đưa '${draggedNode.name}' lên làm Đơn vị gốc (trực thuộc Pháp nhân)`);
    setDraggedNode(null);
  };

  const handleConfirmMove = () => {
    if (!pendingMove) return;
    if (!moveReason.trim()) {
      toast.error('Vui lòng nhập lý do điều chuyển cơ cấu');
      return;
    }
    onReparentByDragDrop(pendingMove.dragged, pendingMove.target, moveReason.trim());
    setPendingMove(null);
  };

  const applyDepthPreset = (depth: number | 'all' | 'none') => {
    onSetDepthPreset(depth);
    window.requestAnimationFrame(() => handleFitToScreen());
  };

  // Export handlers
  const handleExportSvg = () => {
    const title = legalEntityName ? `Sơ đồ Tổ chức — ${legalEntityName}` : 'Sơ đồ Tổ chức';
    const svg = buildOrgChartSvg(treeData, collapsedNodeIds, title);
    const slug = new Date().toISOString().slice(0, 10);
    triggerTextFileDownload(svg, `so-do-to-chuc-${slug}.svg`, 'image/svg+xml;charset=utf-8');
    toast.success('Đã xuất file sơ đồ vector (.svg)');
  };

  const handleExportCsv = () => {
    const csv = buildOrgUnitsCsv(treeData);
    const slug = new Date().toISOString().slice(0, 10);
    triggerTextFileDownload(csv, `co-cau-to-chuc-${slug}.csv`, 'text/csv;charset=utf-8');
    toast.success('Đã xuất danh sách cơ cấu (.csv)');
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className={cn(
        'relative w-full border border-border bg-slate-50/85 dark:bg-slate-950/80 overflow-hidden flex select-none transition-all',
        isFullscreen
          ? 'fixed inset-0 z-50 rounded-none h-dvh w-dvw'
          : cn(
              'rounded-xl shadow-inner',
              isKpiExpanded
                ? 'h-[calc(100dvh-316px)] min-h-[360px] short:h-[calc(100dvh-160px)] short:min-h-[260px]'
                : 'h-[calc(100dvh-172px)] min-h-[420px] short:h-[calc(100dvh-124px)] short:min-h-[290px]'
            )
      )}
    >
      {/* Collapsible Left Tree Navigator Rail */}
      {isNavigatorOpen && treeData.length > 0 && (
        <OrgChartNavigatorRail
          treeData={treeData}
          collapsedNodeIds={collapsedNodeIds}
          selectedUnitId={selectedUnitId}
          activeNodeId={locatedNodeId}
          matchedIds={matchedIds}
          ancestorIds={ancestorIds}
          hasActiveFilter={hasActiveFilter}
          onLocateNode={(node) => panToNodeId(node.id)}
          onInspectNode={onInspect}
          onFocusBranch={(id) => onSelectFocusUnit(id)}
          onToggleCollapse={onToggleCollapse}
          onClose={() => setIsNavigatorOpen(false)}
        />
      )}

      {/* Main Interactive Canvas Surface */}
      <div className="relative flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Top Left HUD: Navigator Toggle + Branch Focus Trail + Match Stepper */}
        <div className="absolute top-2.5 left-2.5 z-20 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-360px)]">
          {treeData.length > 0 && (
            <button
              type="button"
              onClick={() => setIsNavigatorOpen((prev) => !prev)}
              title={isNavigatorOpen ? 'Ẩn mục lục cơ cấu ([)' : 'Mở mục lục cơ cấu ([)'}
              aria-label="Bật/tắt mục lục cơ cấu"
              aria-pressed={isNavigatorOpen}
              className={cn(
                'h-[26px] px-2 flex items-center gap-1.5 rounded-md border text-xs font-medium shadow-sm backdrop-blur-md transition-colors cursor-pointer',
                isNavigatorOpen
                  ? 'bg-primary-soft text-primary border-primary/30'
                  : 'bg-card/95 text-muted-foreground border-border hover:text-foreground hover:bg-muted'
              )}
            >
              <PanelLeft className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">Mục lục</span>
            </button>
          )}

          {focusTrail.length > 0 && (
            <div className="flex items-center gap-1 h-[26px] bg-card/95 backdrop-blur-md px-2.5 rounded-md border border-blue-200 dark:border-sky-800 shadow-sm text-xs max-w-full overflow-x-auto">
              <button
                type="button"
                onClick={() => onSelectFocusUnit(null)}
                className="font-semibold text-blue-600 dark:text-sky-400 hover:underline shrink-0 cursor-pointer"
              >
                Toàn sơ đồ
              </button>
              {focusTrail.map((item, idx) => {
                const isLast = idx === focusTrail.length - 1;
                return (
                  <React.Fragment key={item.id}>
                    <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    {isLast ? (
                      <span className="font-bold text-foreground truncate max-w-[160px]">
                        {item.name}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectFocusUnit(item.id)}
                        className="font-medium text-muted-foreground hover:text-blue-600 dark:hover:text-sky-400 truncate max-w-[130px] cursor-pointer"
                      >
                        {item.shortName || item.name}
                      </button>
                    )}
                  </React.Fragment>
                );
              })}
              <button
                type="button"
                onClick={() => onSelectFocusUnit(null)}
                title="Thoát chế độ tập trung nhánh"
                aria-label="Thoát chế độ tập trung nhánh"
                className="ml-1 p-0.5 rounded text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Search / Filter Match Stepper */}
          {hasActiveFilter && (
            <div className="flex items-center gap-1 h-[26px] bg-amber-50/95 dark:bg-amber-950/90 backdrop-blur-md px-2 rounded-md border border-amber-300/90 dark:border-amber-700 shadow-sm text-xs text-amber-900 dark:text-amber-200">
              <span className="font-semibold tabular-nums px-0.5">
                {matchedOrderedIds.length > 0
                  ? `Khớp ${currentMatchIndex + 1}/${matchedOrderedIds.length}`
                  : 'Không có đơn vị khớp'}
              </span>
              {matchedOrderedIds.length > 1 && (
                <div className="flex items-center border-l border-amber-300/70 dark:border-amber-700 pl-1 gap-0.5">
                  <button
                    type="button"
                    onClick={() => stepSearchMatch(-1)}
                    title="Kết quả trước (P)"
                    aria-label="Kết quả khớp trước"
                    className="p-0.5 rounded hover:bg-amber-200/70 dark:hover:bg-amber-900 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepSearchMatch(1)}
                    title="Kết quả tiếp theo (N)"
                    aria-label="Kết quả khớp tiếp theo"
                    className="p-0.5 rounded hover:bg-amber-200/70 dark:hover:bg-amber-900 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={onClearActiveFilter}
                className="p-0.5 rounded hover:bg-amber-200/70 dark:hover:bg-amber-900 cursor-pointer"
                title="Xóa tìm kiếm / bộ lọc"
                aria-label="Xóa tìm kiếm / bộ lọc"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Top Right HUD: Layout + Density + Depth + Zoom + Utilities */}
        <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1 bg-card/95 backdrop-blur-md p-1 rounded-lg border border-border shadow-md">
          {/* 3-Mode Layout Switcher */}
          <div
            role="group"
            aria-label="Kiểu bố cục sơ đồ"
            className="hidden sm:flex items-center gap-0.5 pr-1 border-r border-border"
          >
            <button
              type="button"
              onClick={() => setLayoutMode('hybrid')}
              title="Bố cục Kết hợp (Tự động xếp gọn cụm đơn vị đầu cuối)"
              aria-pressed={layoutMode === 'hybrid'}
              className={cn(
                'h-[23px] px-1.5 flex items-center gap-1 rounded text-xs font-semibold transition-colors cursor-pointer',
                layoutMode === 'hybrid'
                  ? 'bg-primary-soft text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Gọn</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('vertical')}
              title="Bố cục Dọc truyền thống (Trên xuống dưới)"
              aria-pressed={layoutMode === 'vertical'}
              className={cn(
                'h-[23px] px-1.5 flex items-center gap-1 rounded text-xs font-semibold transition-colors cursor-pointer',
                layoutMode === 'vertical'
                  ? 'bg-primary-soft text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Dọc</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('horizontal')}
              title="Bố cục Ngang (Trái sang phải — tối ưu cho cây nhiều tầng)"
              aria-pressed={layoutMode === 'horizontal'}
              className={cn(
                'h-[23px] px-1.5 flex items-center gap-1 rounded text-xs font-semibold transition-colors cursor-pointer',
                layoutMode === 'horizontal'
                  ? 'bg-primary-soft text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <ArrowRightToLine className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Ngang</span>
            </button>
          </div>

          {/* Card Density Toggle */}
          <button
            type="button"
            onClick={() => setDensity((prev) => (prev === 'standard' ? 'compact' : 'standard'))}
            title={
              density === 'compact'
                ? 'Đang ở thẻ Thu gọn — nhấn để chuyển sang thẻ Chi tiết'
                : 'Đang ở thẻ Chi tiết — nhấn để chuyển sang thẻ Thu gọn'
            }
            aria-label="Chuyển đổi mật độ thẻ"
            aria-pressed={density === 'compact'}
            className={cn(
              'hidden md:flex h-[23px] w-[23px] items-center justify-center rounded transition-colors cursor-pointer',
              density === 'compact'
                ? 'bg-primary-soft text-primary'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            <Rows3 className="w-3.5 h-3.5" />
          </button>

          {/* Depth presets */}
          <div className="hidden lg:flex items-center gap-0.5 px-1 border-x border-border">
            <button
              type="button"
              onClick={() => applyDepthPreset(1)}
              title="Chỉ mở đến cấp 1 (Khối / Đầu mối)"
              className="h-[23px] px-1.5 text-xs font-semibold rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
            >
              C1
            </button>
            <button
              type="button"
              onClick={() => applyDepthPreset(2)}
              title="Mở đến cấp 2 (Phòng ban)"
              className="h-[23px] px-1.5 text-xs font-semibold rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
            >
              C2
            </button>
            <button
              type="button"
              onClick={() => applyDepthPreset('all')}
              title="Mở rộng toàn bộ cây"
              aria-label="Mở rộng toàn bộ cây"
              className="h-[23px] w-[23px] flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-emerald-600 transition-colors cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyDepthPreset('none')}
              title="Thu gọn toàn bộ nhánh"
              aria-label="Thu gọn toàn bộ nhánh"
              className="h-[23px] w-[23px] flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-amber-600 transition-colors cursor-pointer"
            >
              <FolderClosed className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Zoom & Fit */}
          <button
            type="button"
            onClick={() => zoomCenterBy(-0.14)}
            title="Thu nhỏ (-)"
            aria-label="Thu nhỏ"
            className="h-[23px] w-[23px] flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            title="Đặt lại tỷ lệ 100% (phím 0)"
            className="h-[23px] px-1.5 text-xs font-bold text-foreground min-w-[42px] text-center tabular-nums rounded hover:bg-muted transition-colors cursor-pointer"
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            type="button"
            onClick={() => zoomCenterBy(0.14)}
            title="Phóng to (+)"
            aria-label="Phóng to"
            className="h-[23px] w-[23px] flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFitToScreen}
            title="Thu phóng vừa màn hình (phím F)"
            aria-label="Thu phóng vừa màn hình"
            className="h-[23px] px-2 flex items-center gap-1 rounded text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Vừa khung</span>
          </button>

          {/* Minimap + Export + Fullscreen + Help */}
          <div className="flex items-center gap-0.5 pl-1 border-l border-border">
            <button
              type="button"
              onClick={() => setIsMinimapOpen((prev) => !prev)}
              title="Bật/tắt bản đồ thu nhỏ (phím M)"
              aria-label="Bật/tắt bản đồ thu nhỏ"
              aria-pressed={isMinimapOpen}
              className={cn(
                'hidden md:flex h-[23px] w-[23px] items-center justify-center rounded transition-colors cursor-pointer',
                isMinimapOpen
                  ? 'bg-primary-soft text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <MapIcon className="w-3.5 h-3.5" />
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  title="Xuất sơ đồ / In ấn"
                  aria-label="Xuất sơ đồ hoặc in ấn"
                  className="h-[23px] w-[23px] flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52 text-xs">
                <DropdownMenuItem onClick={handleExportSvg} className="gap-2 cursor-pointer py-2">
                  <ImageIcon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Xuất sơ đồ Vector (.svg)</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleExportCsv} className="gap-2 cursor-pointer py-2">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Xuất danh sách (.csv)</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handlePrint} className="gap-2 cursor-pointer py-2">
                  <Printer className="w-3.5 h-3.5 text-slate-500" />
                  <span>In sơ đồ hiện tại</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <button
              type="button"
              onClick={() => setIsFullscreen((prev) => !prev)}
              title={isFullscreen ? 'Thoát toàn màn hình (Esc)' : 'Chế độ trình chiếu toàn màn hình'}
              aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
              className={cn(
                'h-[23px] w-[23px] flex items-center justify-center rounded transition-colors cursor-pointer',
                isFullscreen
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
            </button>

            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  title="Phím tắt & hướng dẫn thao tác"
                  aria-label="Phím tắt và hướng dẫn"
                  className="hidden sm:flex h-[23px] w-[23px] items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-3 text-xs space-y-2.5">
                <div className="font-semibold text-foreground border-b border-border pb-1.5">
                  Thao tác nhanh trên Sơ đồ
                </div>
                <div className="space-y-1.5 text-[11.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Thu phóng tại con trỏ</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">Ctrl + Cuộn</kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Di chuyển khung nhìn</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">Kéo / Cuộn</kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Vừa khung / Đặt 100%</span>
                    <div className="flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">F</kbd>
                      <kbd className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">0</kbd>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Bật/tắt Mục lục / Minimap</span>
                    <div className="flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">[</kbd>
                      <kbd className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">M</kbd>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Duyệt kết quả tìm kiếm</span>
                    <div className="flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">P</kbd>
                      <kbd className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px]">N</kbd>
                    </div>
                  </div>
                  {canManage && (
                    <div className="pt-1.5 border-t border-border text-muted-foreground">
                      Kéo thả thẻ đơn vị vào đơn vị khác để điều chuyển cơ cấu (có kiểm tra vòng lặp ORG-BR-002).
                    </div>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>

          {canManage && (
            <>
              <div className="w-px h-4 bg-border mx-0.5" />
              <Button
                variant="primary"
                size="xs"
                onClick={() => onAddChild(null)}
                title="Thêm đơn vị gốc trực thuộc Pháp nhân"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Thêm gốc</span>
              </Button>
            </>
          )}
        </div>

        {/* Drop zone để đưa lên làm Root Unit */}
        {canManage && draggedNode && draggedNode.parentOrgUnitId !== null && (
          <div
            onDragOver={handleRootZoneDragOver}
            onDragLeave={() => setIsOverRootDropZone(false)}
            onDrop={handleRootZoneDrop}
            className={cn(
              'absolute top-14 left-1/2 -translate-x-1/2 z-30 px-5 py-2 rounded-lg border-2 border-dashed transition-all flex items-center gap-2 text-xs font-bold shadow-lg',
              isOverRootDropZone
                ? 'bg-blue-600 text-white border-white scale-105'
                : 'bg-card/95 text-blue-700 dark:text-sky-300 border-blue-400'
            )}
          >
            <ArrowUpToLine className="w-4 h-4" />
            <span>
              Thả vào đây để đưa &lsquo;{draggedNode.name}&rsquo; lên làm Đơn vị gốc (Cấp 0)
            </span>
          </div>
        )}

        {/* Interactive Pan & Zoom Viewport */}
        <div
          ref={containerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={cn(
            'w-full h-full overflow-hidden relative cursor-grab touch-none bg-[radial-gradient(circle,#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(circle,#334155_1px,transparent_1px)] [background-size:22px_22px]',
            isPanning && 'cursor-grabbing'
          )}
        >
          <div
            ref={contentRef}
            className={cn(
              'inline-flex origin-top-left px-10 pb-28 pt-4',
              isAnimatingTransform && 'transition-transform duration-200 ease-out'
            )}
            style={{
              transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
            }}
          >
            {treeData.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-10 bg-card/95 rounded-2xl border border-border shadow-lg max-w-md text-center mt-12">
                <Layers className="w-10 h-10 text-muted-foreground/40 mb-3" />
                <h3 className="text-sm font-bold text-foreground">Chưa có cơ cấu tổ chức</h3>
                <p className="text-xs text-muted-foreground mt-1 mb-4">
                  Pháp nhân này chưa có đơn vị tổ chức nào được khởi tạo.
                </p>
                {canManage && (
                  <Button variant="primary" size="sm" onClick={() => onAddChild(null)}>
                    <Plus className="w-4 h-4" />
                    <span>Thêm đơn vị gốc đầu tiên</span>
                  </Button>
                )}
              </div>
            ) : (
              <div
                className={cn(
                  'flex items-start justify-center',
                  layoutMode === 'horizontal' ? 'flex-col gap-10' : 'flex-row gap-10'
                )}
              >
                {treeData.map((rootNode) => (
                  <OrgChartTreeNode
                    key={rootNode.id}
                    node={rootNode}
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
                    onFocusBranch={(n) => onSelectFocusUnit(n.id)}
                    onToggleCollapse={onToggleCollapse}
                    onAddChild={onAddChild}
                    onEdit={onEdit}
                    onMove={onMove}
                    onDelete={onDelete}
                    onViewHistory={onViewHistory}
                    onHoverChange={setHoveredNodeId}
                    draggedNode={draggedNode}
                    dragOverTargetId={dragOverTargetId}
                    invalidTargetIds={invalidTargetIds}
                    onDragStart={handleDragStart}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onDragEnd={handleDragEnd}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Legend (Left) & Interactive Minimap (Right) */}
        <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 pointer-events-none flex items-end justify-between gap-2 short:hidden">
          <div className="pointer-events-auto hidden sm:inline-flex items-center gap-3 bg-card/90 backdrop-blur-md px-2.5 py-1 rounded-lg border border-border text-[11px] text-muted-foreground shadow-xs">
            {(['Division', 'Department', 'Section', 'Team'] as const).map((type) => (
              <span key={type} className="inline-flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${ORG_UNIT_TYPE_META[type].dotClass}`} />
                <span>{ORG_UNIT_TYPE_META[type].shortLabel}</span>
              </span>
            ))}
            {isFullscreen && (
              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                className="ml-2 pl-2 border-l border-border text-foreground font-semibold hover:text-primary inline-flex items-center gap-1 cursor-pointer"
              >
                <Minimize2 className="w-3 h-3" />
                Thoát trình chiếu
              </button>
            )}
          </div>

          <div className="pointer-events-auto flex items-end gap-2">
            {isMinimapOpen && treeData.length > 0 && (
              <OrgChartMinimap
                containerRef={containerRef}
                contentRef={contentRef}
                scale={scale}
                position={position}
                layoutSignature={layoutSignature}
                selectedUnitId={selectedUnitId || locatedNodeId}
                matchedIds={matchedIds}
                onNavigate={(nextPos) => setPosition(nextPos)}
                onClose={() => setIsMinimapOpen(false)}
              />
            )}
          </div>
        </div>
      </div>

      {/* Drag & Drop Reparent Confirmation Modal (Shared Modal) */}
      <Modal
        isOpen={Boolean(pendingMove)}
        onClose={() => setPendingMove(null)}
        title={
          <div className="flex items-center gap-2">
            <MoveRight className="w-4 h-4 text-blue-600 dark:text-sky-400" />
            <span>Xác nhận điều chuyển cơ cấu</span>
          </div>
        }
        description="Thực hiện sắp xếp lại nhánh cây tổ chức và ghi nhận Audit Trail"
        size="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setPendingMove(null)}
            >
              Hủy bỏ
            </Button>
            <Button type="button" variant="primary" size="md" onClick={handleConfirmMove}>
              <Check className="w-4 h-4" />
              <span>Xác nhận điều chuyển</span>
            </Button>
          </div>
        }
      >
        {pendingMove && (
          <div className="space-y-4">
            <div className="p-3.5 bg-muted/60 rounded-lg border border-border text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Đơn vị di chuyển:</span>
                <span className="font-bold text-foreground text-right">
                  {pendingMove.dragged.name} ({pendingMove.dragged.code})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Cấp trên mới:</span>
                <span className="font-bold text-blue-700 dark:text-sky-400 text-right">
                  {pendingMove.target
                    ? `${pendingMove.target.name} (${pendingMove.target.code})`
                    : 'Đơn vị gốc cấp cao nhất (Cấp 0)'}
                </span>
              </div>
            </div>

            <div>
              <label className={FIELD_LABEL}>
                Lý do điều chuyển cơ cấu <span className="text-rose-500">*</span>
              </label>
              <Textarea
                rows={2}
                value={moveReason}
                onChange={(e) => setMoveReason(e.target.value)}
                placeholder="Nhập căn cứ quyết định hoặc lý do điều chuyển..."
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
