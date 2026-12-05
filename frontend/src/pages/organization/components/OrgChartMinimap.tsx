import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Map as MapIcon, X } from 'lucide-react';
import { ORG_UNIT_TYPE_META } from './orgChartUtils';
import type { OrgUnitType } from '@/types/organization';

interface MinimapNodeBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

interface OrgChartMinimapProps {
  containerRef: React.RefObject<HTMLDivElement>;
  contentRef: React.RefObject<HTMLDivElement>;
  scale: number;
  position: { x: number; y: number };
  layoutSignature: string;
  selectedUnitId: string | null;
  matchedIds: Set<string>;
  onNavigate: (nextPos: { x: number; y: number }) => void;
  onClose: () => void;
}

const MAP_W = 196;
const MAP_H = 124;
const MAP_PAD = 8;

export const OrgChartMinimap: React.FC<OrgChartMinimapProps> = ({
  containerRef,
  contentRef,
  scale,
  position,
  layoutSignature,
  selectedUnitId,
  matchedIds,
  onNavigate,
  onClose,
}) => {
  const [nodes, setNodes] = useState<MinimapNodeBox[]>([]);
  const [contentSize, setContentSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [isDraggingMap, setIsDraggingMap] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const measureNodes = useCallback(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;

    const cw = container.clientWidth || 1;
    const ch = container.clientHeight || 1;
    const contentW = content.offsetWidth || 1;
    const contentH = content.offsetHeight || 1;
    const contentRect = content.getBoundingClientRect();

    const els = content.querySelectorAll<HTMLElement>('[data-org-node-id]');
    const boxes: MinimapNodeBox[] = [];
    const safeScale = scale || 1;

    els.forEach((el) => {
      const id = el.dataset.orgNodeId || '';
      const type = (el.dataset.orgNodeType as OrgUnitType) || 'Unit';
      const rect = el.getBoundingClientRect();
      boxes.push({
        id,
        x: (rect.left - contentRect.left) / safeScale,
        y: (rect.top - contentRect.top) / safeScale,
        w: rect.width / safeScale,
        h: rect.height / safeScale,
        color: ORG_UNIT_TYPE_META[type]?.hexColor ?? '#64748b',
      });
    });

    setViewportSize({ w: cw, h: ch });
    setContentSize({ w: Math.max(contentW, 1), h: Math.max(contentH, 1) });
    setNodes(boxes);
  }, [containerRef, contentRef, scale]);

  useEffect(() => {
    const raf = window.requestAnimationFrame(measureNodes);
    return () => window.cancelAnimationFrame(raf);
  }, [measureNodes, layoutSignature]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureNodes());
    ro.observe(container);
    return () => ro.disconnect();
  }, [containerRef, measureNodes]);

  const usableW = MAP_W - MAP_PAD * 2;
  const usableH = MAP_H - MAP_PAD * 2;
  const mapScale = Math.min(usableW / contentSize.w, usableH / contentSize.h);
  const offsetX = MAP_PAD + (usableW - contentSize.w * mapScale) / 2;
  const offsetY = MAP_PAD + (usableH - contentSize.h * mapScale) / 2;

  // Viewport rectangle in content space
  const viewX = -position.x / scale;
  const viewY = -position.y / scale;
  const viewW = viewportSize.w / scale;
  const viewH = viewportSize.h / scale;

  const rectX = offsetX + viewX * mapScale;
  const rectY = offsetY + viewY * mapScale;
  const rectW = Math.max(12, viewW * mapScale);
  const rectH = Math.max(10, viewH * mapScale);

  const jumpToClientPoint = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return;
      const bounds = svg.getBoundingClientRect();
      const mx = clientX - bounds.left;
      const my = clientY - bounds.top;

      // Convert minimap click point -> content space center -> canvas translation
      const contentX = (mx - offsetX) / mapScale;
      const contentY = (my - offsetY) / mapScale;

      onNavigate({
        x: viewportSize.w / 2 - contentX * scale,
        y: viewportSize.h / 2 - contentY * scale,
      });
    },
    [mapScale, offsetX, offsetY, onNavigate, scale, viewportSize.h, viewportSize.w]
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingMap(true);
    jumpToClientPoint(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDraggingMap) return;
    e.stopPropagation();
    jumpToClientPoint(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDraggingMap) return;
    e.stopPropagation();
    setIsDraggingMap(false);
  };

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      className="hidden md:flex flex-col rounded-xl border border-border bg-card/95 backdrop-blur-md shadow-lg overflow-hidden select-none w-[204px]"
    >
      <div className="h-6 px-2 border-b border-border/80 flex items-center justify-between text-[10px] font-semibold text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <MapIcon className="w-3 h-3" />
          Bản đồ thu nhỏ
        </span>
        <button
          type="button"
          onClick={onClose}
          title="Ẩn bản đồ thu nhỏ (phím M)"
          aria-label="Ẩn bản đồ thu nhỏ"
          className="p-0.5 rounded hover:text-foreground hover:bg-muted cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      <svg
        ref={svgRef}
        width={MAP_W}
        height={MAP_H}
        viewBox={`0 0 ${MAP_W} ${MAP_H}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="mx-auto my-1 cursor-crosshair touch-none"
      >
        {/* Subtle content bounds */}
        <rect
          x={offsetX}
          y={offsetY}
          width={Math.max(1, contentSize.w * mapScale)}
          height={Math.max(1, contentSize.h * mapScale)}
          rx={3}
          className="fill-muted/50"
        />

        {/* Org nodes */}
        {nodes.map((n) => {
          const isSelected = selectedUnitId === n.id;
          const isMatched = matchedIds.has(n.id);
          return (
            <rect
              key={n.id}
              x={offsetX + n.x * mapScale}
              y={offsetY + n.y * mapScale}
              width={Math.max(3, n.w * mapScale)}
              height={Math.max(2.5, n.h * mapScale)}
              rx={1.5}
              fill={isSelected ? '#d92528' : isMatched ? '#f59e0b' : n.color}
              fillOpacity={isSelected || isMatched ? 1 : 0.72}
            />
          );
        })}

        {/* Active viewport frame */}
        <rect
          x={rectX}
          y={rectY}
          width={rectW}
          height={rectH}
          rx={3}
          fill="rgba(37, 99, 235, 0.12)"
          stroke="#2563eb"
          strokeWidth={1.5}
        />
      </svg>
    </div>
  );
};
