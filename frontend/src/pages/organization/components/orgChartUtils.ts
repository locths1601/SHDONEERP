import type { OrgUnitStatus, OrgUnitTreeItem, OrgUnitType } from '@/types/organization';

export type OrgChartLayoutMode = 'vertical' | 'horizontal' | 'hybrid';
export type OrgChartDensityMode = 'standard' | 'compact';

export interface OrgUnitTypeMeta {
  label: string;
  shortLabel: string;
  badgeClass: string;
  avatarBgClass: string;
  dotClass: string;
  barClass: string;
  ringClass: string;
  hexColor: string;
  hexSoftBg: string;
}

export const ORG_UNIT_TYPE_META: Record<OrgUnitType, OrgUnitTypeMeta> = {
  Division: {
    label: 'Khối chức năng',
    shortLabel: 'Khối',
    badgeClass:
      'bg-indigo-50/90 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
    avatarBgClass: 'bg-indigo-600 text-white dark:bg-indigo-500',
    dotClass: 'bg-indigo-500',
    barClass: 'bg-indigo-500 dark:bg-indigo-400',
    ringClass: 'ring-indigo-500/30',
    hexColor: '#4f46e5',
    hexSoftBg: '#eef2ff',
  },
  Department: {
    label: 'Phòng ban',
    shortLabel: 'Phòng',
    badgeClass:
      'bg-blue-50/90 text-blue-700 border-blue-200/80 dark:bg-blue-950/60 dark:text-sky-300 dark:border-blue-800/70',
    avatarBgClass: 'bg-blue-600 text-white dark:bg-sky-600',
    dotClass: 'bg-blue-500',
    barClass: 'bg-blue-500 dark:bg-sky-400',
    ringClass: 'ring-blue-500/30',
    hexColor: '#2563eb',
    hexSoftBg: '#eff6ff',
  },
  Section: {
    label: 'Bộ phận',
    shortLabel: 'Bộ phận',
    badgeClass:
      'bg-teal-50/90 text-teal-700 border-teal-200/80 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/70',
    avatarBgClass: 'bg-teal-600 text-white dark:bg-teal-500',
    dotClass: 'bg-teal-500',
    barClass: 'bg-teal-500 dark:bg-teal-400',
    ringClass: 'ring-teal-500/30',
    hexColor: '#0d9488',
    hexSoftBg: '#f0fdfa',
  },
  Team: {
    label: 'Đội / Nhóm',
    shortLabel: 'Team',
    badgeClass:
      'bg-amber-50/90 text-amber-800 border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
    avatarBgClass: 'bg-amber-600 text-white dark:bg-amber-500',
    dotClass: 'bg-amber-500',
    barClass: 'bg-amber-500 dark:bg-amber-400',
    ringClass: 'ring-amber-500/30',
    hexColor: '#d97706',
    hexSoftBg: '#fffbeb',
  },
  Unit: {
    label: 'Đơn vị cơ sở',
    shortLabel: 'Đơn vị',
    badgeClass:
      'bg-slate-100/90 text-slate-700 border-slate-200/90 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700',
    avatarBgClass: 'bg-slate-600 text-white dark:bg-slate-500',
    dotClass: 'bg-slate-500',
    barClass: 'bg-slate-500 dark:bg-slate-400',
    ringClass: 'ring-slate-500/30',
    hexColor: '#64748b',
    hexSoftBg: '#f1f5f9',
  },
};

export const ORG_UNIT_STATUS_LABELS: Record<OrgUnitStatus, string> = {
  Active: 'Hoạt động',
  Inactive: 'Ngừng hoạt động',
  Archived: 'Lưu trữ',
};

export type BodHighlightFilter = 'all' | 'missing_leader' | 'empty_unit' | OrgUnitType;

export interface EnrichedOrgUnitNode extends OrgUnitTreeItem {
  directEmployeeCount: number;
  subtreeEmployeeCount: number;
  subtreeUnitCount: number;
  directChildCount: number;
  maxSubtreeDepth: number;
  parentName: string | null;
  isMissingLeader: boolean;
  isEmptySubtree: boolean;
  isLeaf: boolean;
  allChildrenAreLeaves: boolean;
  children: EnrichedOrgUnitNode[];
}

export interface RootBranchShare {
  id: string;
  code: string;
  name: string;
  shortName: string | null;
  orgUnitType: OrgUnitType;
  subtreeEmployeeCount: number;
  subtreeUnitCount: number;
  sharePct: number;
}

export interface OrgChartExecutiveMetrics {
  totalUnits: number;
  activeUnits: number;
  inactiveUnits: number;
  totalHeadcount: number;
  maxDepth: number;
  avgSpanOfControl: number;
  managersWithDirectReports: number;
  unitsWithLeader: number;
  leaderCoveragePct: number;
  missingLeaderCount: number;
  emptyUnitCount: number;
  byType: Record<OrgUnitType, number>;
  rootShares: RootBranchShare[];
}

export function normalizeViText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();
}

export function getInitials(name: string | null | undefined): string {
  if (!name?.trim()) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function enrichOrgTree(
  nodes: OrgUnitTreeItem[],
  parentName: string | null = null
): EnrichedOrgUnitNode[] {
  return [...nodes]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'vi'))
    .map((node) => {
      const enrichedChildren = enrichOrgTree(node.children || [], node.name);
      const subtreeEmployeeCount =
        (node.activeEmployeeCount || 0) +
        enrichedChildren.reduce((sum, child) => sum + child.subtreeEmployeeCount, 0);
      const subtreeUnitCount =
        enrichedChildren.length +
        enrichedChildren.reduce((sum, child) => sum + child.subtreeUnitCount, 0);
      const maxSubtreeDepth =
        enrichedChildren.length > 0
          ? 1 + Math.max(...enrichedChildren.map((c) => c.maxSubtreeDepth))
          : 0;
      const isMissingLeader = node.status === 'Active' && !node.leaderName?.trim();
      const isEmptySubtree = node.status === 'Active' && subtreeEmployeeCount === 0;
      const isLeaf = enrichedChildren.length === 0;
      const allChildrenAreLeaves =
        enrichedChildren.length > 0 && enrichedChildren.every((c) => c.isLeaf);

      return {
        ...node,
        directEmployeeCount: node.activeEmployeeCount || 0,
        subtreeEmployeeCount,
        subtreeUnitCount,
        directChildCount: enrichedChildren.length,
        maxSubtreeDepth,
        parentName,
        isMissingLeader,
        isEmptySubtree,
        isLeaf,
        allChildrenAreLeaves,
        children: enrichedChildren,
      };
    });
}

export function flattenEnrichedTree(nodes: EnrichedOrgUnitNode[]): EnrichedOrgUnitNode[] {
  const out: EnrichedOrgUnitNode[] = [];
  const walk = (items: EnrichedOrgUnitNode[]) => {
    for (const item of items) {
      out.push(item);
      if (item.children.length > 0) walk(item.children);
    }
  };
  walk(nodes);
  return out;
}

export function findNodeInTree(
  nodes: EnrichedOrgUnitNode[],
  id: string | null
): EnrichedOrgUnitNode | null {
  if (!id) return null;
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findNodeInTree(node.children, id);
    if (found) return found;
  }
  return null;
}

export function getAncestorTrail(
  nodes: EnrichedOrgUnitNode[],
  targetId: string | null
): EnrichedOrgUnitNode[] {
  if (!targetId) return [];
  const walk = (
    items: EnrichedOrgUnitNode[],
    trail: EnrichedOrgUnitNode[]
  ): EnrichedOrgUnitNode[] | null => {
    for (const node of items) {
      const next = [...trail, node];
      if (node.id === targetId) return next;
      const hit = walk(node.children, next);
      if (hit) return hit;
    }
    return null;
  };
  return walk(nodes, []) ?? [];
}

/**
 * Tính tập các node thuộc chuỗi báo cáo (reporting chain) của 1 đơn vị đang được chọn/hover:
 * gồm toàn bộ tổ tiên lên tới gốc, chính đơn vị đó, và các đơn vị con trực tiếp.
 */
export function computeReportingChainIds(
  nodes: EnrichedOrgUnitNode[],
  targetId: string | null
): Set<string> {
  const chain = new Set<string>();
  if (!targetId) return chain;
  const trail = getAncestorTrail(nodes, targetId);
  for (const item of trail) {
    chain.add(item.id);
  }
  const target = trail[trail.length - 1];
  if (target) {
    for (const child of target.children) {
      chain.add(child.id);
    }
  }
  return chain;
}

export function computeOrgChartMetrics(nodes: EnrichedOrgUnitNode[]): OrgChartExecutiveMetrics {
  const flat = flattenEnrichedTree(nodes);
  const byType: Record<OrgUnitType, number> = {
    Division: 0,
    Department: 0,
    Section: 0,
    Team: 0,
    Unit: 0,
  };

  let activeUnits = 0;
  let inactiveUnits = 0;
  let totalHeadcount = 0;
  let maxLevel = -1;
  let managersWithDirectReports = 0;
  let totalDirectReports = 0;
  let unitsWithLeader = 0;
  let missingLeaderCount = 0;
  let emptyUnitCount = 0;

  for (const unit of flat) {
    byType[unit.orgUnitType] = (byType[unit.orgUnitType] ?? 0) + 1;
    totalHeadcount += unit.directEmployeeCount;
    if (unit.level > maxLevel) maxLevel = unit.level;

    if (unit.status === 'Active') {
      activeUnits += 1;
      if (unit.leaderName?.trim()) unitsWithLeader += 1;
      else missingLeaderCount += 1;
      if (unit.isEmptySubtree) emptyUnitCount += 1;
    } else {
      inactiveUnits += 1;
    }

    if (unit.children.length > 0) {
      managersWithDirectReports += 1;
      totalDirectReports += unit.children.length;
    }
  }

  const rootShares: RootBranchShare[] = nodes.map((root) => ({
    id: root.id,
    code: root.code,
    name: root.name,
    shortName: root.shortName,
    orgUnitType: root.orgUnitType,
    subtreeEmployeeCount: root.subtreeEmployeeCount,
    subtreeUnitCount: root.subtreeUnitCount + 1,
    sharePct:
      totalHeadcount > 0 ? Math.round((root.subtreeEmployeeCount / totalHeadcount) * 100) : 0,
  }));

  return {
    totalUnits: flat.length,
    activeUnits,
    inactiveUnits,
    totalHeadcount,
    maxDepth: flat.length === 0 ? 0 : maxLevel + 1,
    avgSpanOfControl:
      managersWithDirectReports > 0
        ? Math.round((totalDirectReports / managersWithDirectReports) * 10) / 10
        : 0,
    managersWithDirectReports,
    unitsWithLeader,
    leaderCoveragePct: activeUnits > 0 ? Math.round((unitsWithLeader / activeUnits) * 100) : 0,
    missingLeaderCount,
    emptyUnitCount,
    byType,
    rootShares,
  };
}

export function matchesSearchAndBodFilter(
  unit: EnrichedOrgUnitNode,
  searchTerm: string,
  bodFilter: BodHighlightFilter
): boolean {
  const normSearch = normalizeViText(searchTerm);
  const matchesSearch =
    !normSearch ||
    normalizeViText(unit.name).includes(normSearch) ||
    normalizeViText(unit.code).includes(normSearch) ||
    normalizeViText(unit.shortName).includes(normSearch) ||
    normalizeViText(unit.leaderName).includes(normSearch) ||
    normalizeViText(unit.businessUnitName).includes(normSearch);

  if (!matchesSearch) return false;

  if (bodFilter === 'all') return true;
  if (bodFilter === 'missing_leader') return unit.isMissingLeader;
  if (bodFilter === 'empty_unit') return unit.isEmptySubtree;
  return unit.orgUnitType === bodFilter;
}

export function computeMatchedAndAncestorSets(
  nodes: EnrichedOrgUnitNode[],
  searchTerm: string,
  bodFilter: BodHighlightFilter
): {
  matchedIds: Set<string>;
  matchedOrderedIds: string[];
  ancestorIds: Set<string>;
  hasActiveFilter: boolean;
} {
  const hasActiveFilter = Boolean(searchTerm.trim()) || bodFilter !== 'all';
  const matchedIds = new Set<string>();
  const matchedOrderedIds: string[] = [];
  const ancestorIds = new Set<string>();

  if (!hasActiveFilter) {
    return { matchedIds, matchedOrderedIds, ancestorIds, hasActiveFilter: false };
  }

  const walk = (items: EnrichedOrgUnitNode[], trail: string[]): boolean => {
    let anyMatchInBranch = false;
    for (const item of items) {
      const selfMatches = matchesSearchAndBodFilter(item, searchTerm, bodFilter);
      if (selfMatches) {
        matchedIds.add(item.id);
        matchedOrderedIds.push(item.id);
        trail.forEach((id) => ancestorIds.add(id));
      }
      const childMatches = walk(item.children, [...trail, item.id]);
      if (selfMatches || childMatches) {
        anyMatchInBranch = true;
      }
    }
    return anyMatchInBranch;
  };

  walk(nodes, []);
  return { matchedIds, matchedOrderedIds, ancestorIds, hasActiveFilter: true };
}

export function collectCollapsedIdsForDepth(
  nodes: EnrichedOrgUnitNode[],
  maxExpandedDepth: number | 'all' | 'none'
): Set<string> {
  const collapsed = new Set<string>();
  if (maxExpandedDepth === 'all') return collapsed;

  const walk = (items: EnrichedOrgUnitNode[], depth: number) => {
    for (const item of items) {
      if (item.children.length > 0) {
        if (maxExpandedDepth === 'none' || depth >= maxExpandedDepth) {
          collapsed.add(item.id);
        }
        walk(item.children, depth + 1);
      }
    }
  };

  walk(nodes, 0);
  return collapsed;
}

/* ========================================================================= */
/* EXPORT HELPERS (CSV + CLEAN VECTOR SVG)                                   */
/* ========================================================================= */

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value == null ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function buildOrgUnitsCsv(nodes: EnrichedOrgUnitNode[]): string {
  const flat = flattenEnrichedTree(nodes);
  const headers = [
    'Mã đơn vị',
    'Tên đơn vị',
    'Tên viết tắt',
    'Loại hình',
    'Cấp',
    'Đơn vị cấp trên',
    'Trưởng đơn vị',
    'Đơn vị KD (BU)',
    'NS trực tiếp',
    'Tổng NS nhánh',
    'Số đơn vị con trực thuộc',
    'Trạng thái',
    'Đường dẫn phân cấp',
  ];

  const rows = flat.map((u) => [
    u.code,
    u.name,
    u.shortName || '',
    ORG_UNIT_TYPE_META[u.orgUnitType]?.label ?? u.orgUnitType,
    u.level,
    u.parentName || 'Cấp gốc',
    u.leaderName || '',
    u.businessUnitName || '',
    u.directEmployeeCount,
    u.subtreeEmployeeCount,
    u.directChildCount,
    ORG_UNIT_STATUS_LABELS[u.status] ?? u.status,
    u.hierarchyPath || '',
  ]);

  const lines = [headers, ...rows].map((cols) => cols.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

interface SvgLayoutBox {
  node: EnrichedOrgUnitNode;
  x: number;
  y: number;
  children: SvgLayoutBox[];
}

/**
 * Tạo sơ đồ SVG vector sắc nét từ cây đang hiển thị (tôn trọng nhánh đang thu gọn).
 * Không phụ thuộc thư viện ngoài — mở trực tiếp bằng trình duyệt hoặc dán vào PowerPoint/Figma.
 */
export function buildOrgChartSvg(
  roots: EnrichedOrgUnitNode[],
  collapsedNodeIds: Set<string>,
  title = 'Sơ đồ Tổ chức'
): string {
  const CARD_W = 228;
  const CARD_H = 104;
  const GAP_X = 24;
  const GAP_Y = 56;
  const PADDING = 40;
  const HEADER_H = 54;

  const measureWidth = (node: EnrichedOrgUnitNode): number => {
    const visibleChildren = collapsedNodeIds.has(node.id) ? [] : node.children;
    if (visibleChildren.length === 0) return CARD_W;
    const totalChildrenW =
      visibleChildren.reduce((sum, c) => sum + measureWidth(c), 0) +
      GAP_X * (visibleChildren.length - 1);
    return Math.max(CARD_W, totalChildrenW);
  };

  let maxX = 0;
  let maxY = 0;

  const layoutNode = (node: EnrichedOrgUnitNode, startX: number, depth: number): SvgLayoutBox => {
    const subtreeW = measureWidth(node);
    const x = startX + (subtreeW - CARD_W) / 2;
    const y = PADDING + HEADER_H + depth * (CARD_H + GAP_Y);
    maxX = Math.max(maxX, x + CARD_W);
    maxY = Math.max(maxY, y + CARD_H);

    const visibleChildren = collapsedNodeIds.has(node.id) ? [] : node.children;
    const childBoxes: SvgLayoutBox[] = [];
    if (visibleChildren.length > 0) {
      const totalChildrenW =
        visibleChildren.reduce((sum, c) => sum + measureWidth(c), 0) +
        GAP_X * (visibleChildren.length - 1);
      let cursorX = startX + (subtreeW - totalChildrenW) / 2;
      for (const child of visibleChildren) {
        const w = measureWidth(child);
        childBoxes.push(layoutNode(child, cursorX, depth + 1));
        cursorX += w + GAP_X;
      }
    }

    return { node, x, y, children: childBoxes };
  };

  let cursorX = PADDING;
  const rootBoxes: SvgLayoutBox[] = [];
  for (const root of roots) {
    const w = measureWidth(root);
    rootBoxes.push(layoutNode(root, cursorX, 0));
    cursorX += w + GAP_X * 1.5;
  }

  const svgWidth = Math.max(640, Math.ceil(maxX + PADDING));
  const svgHeight = Math.max(320, Math.ceil(maxY + PADDING));

  const edgeParts: string[] = [];
  const cardParts: string[] = [];

  const renderBox = (box: SvgLayoutBox) => {
    const { node, x, y, children } = box;
    const meta = ORG_UNIT_TYPE_META[node.orgUnitType] ?? ORG_UNIT_TYPE_META.Unit;
    const isCollapsed = collapsedNodeIds.has(node.id) && node.children.length > 0;

    if (children.length > 0) {
      const parentCx = x + CARD_W / 2;
      const parentBottom = y + CARD_H;
      const midY = parentBottom + GAP_Y / 2;
      edgeParts.push(
        `<line x1="${parentCx}" y1="${parentBottom}" x2="${parentCx}" y2="${midY}" stroke="#cbd5e1" stroke-width="1.5" />`
      );
      if (children.length > 1) {
        const firstCx = children[0].x + CARD_W / 2;
        const lastCx = children[children.length - 1].x + CARD_W / 2;
        edgeParts.push(
          `<line x1="${firstCx}" y1="${midY}" x2="${lastCx}" y2="${midY}" stroke="#cbd5e1" stroke-width="1.5" />`
        );
      }
      for (const child of children) {
        const childCx = child.x + CARD_W / 2;
        edgeParts.push(
          `<line x1="${childCx}" y1="${midY}" x2="${childCx}" y2="${child.y}" stroke="#cbd5e1" stroke-width="1.5" />`
        );
        renderBox(child);
      }
    }

    const nameText = escapeXml(truncateText(node.name, 28));
    const codeText = escapeXml(truncateText(node.code, 18));
    const leaderText = escapeXml(truncateText(node.leaderName || 'Chưa bổ nhiệm', 26));
    const leaderFill = node.leaderName ? '#334155' : '#b45309';
    const typeLabel = escapeXml(meta.shortLabel);
    const statsText = `${node.subtreeEmployeeCount} NS · ${
      node.directChildCount > 0 ? `${node.directChildCount} trực thuộc` : 'Đầu cuối'
    }`;

    cardParts.push(`
      <g transform="translate(${x}, ${y})">
        <rect width="${CARD_W}" height="${CARD_H}" rx="10" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.25" />
        <rect x="12" y="10" width="56" height="18" rx="5" fill="${meta.hexSoftBg}" />
        <circle cx="21" cy="19" r="3" fill="${meta.hexColor}" />
        <text x="29" y="22.5" font-size="10" font-weight="700" fill="${meta.hexColor}">${typeLabel}</text>
        <text x="76" y="22.5" font-size="10" font-family="ui-monospace, monospace" font-weight="600" fill="#64748b">${codeText}</text>
        <text x="${CARD_W - 12}" y="22.5" text-anchor="end" font-size="10" font-weight="600" fill="#94a3b8">L${node.level}</text>
        <text x="12" y="45" font-size="13" font-weight="700" fill="#0f172a">${nameText}</text>
        <text x="12" y="67" font-size="11" font-weight="500" fill="${leaderFill}">${leaderText}</text>
        <line x1="12" y1="78" x2="${CARD_W - 12}" y2="78" stroke="#f1f5f9" stroke-width="1" />
        <text x="12" y="94" font-size="10.5" font-weight="700" fill="#1e293b">${escapeXml(statsText)}</text>
        ${
          isCollapsed
            ? `<rect x="${CARD_W / 2 - 28}" y="${CARD_H - 9}" width="56" height="18" rx="9" fill="#0f172a" />
               <text x="${CARD_W / 2}" y="${CARD_H + 3}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#ffffff">+${node.subtreeUnitCount} ĐV</text>`
            : ''
        }
      </g>
    `);
  };

  for (const box of rootBoxes) {
    renderBox(box);
  }

  const exportedAt = new Date().toLocaleDateString('vi-VN');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}" style="font-family: 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif; background: #f8fafc;">
  <rect width="100%" height="100%" fill="#f8fafc" />
  <text x="${PADDING}" y="${PADDING + 14}" font-size="18" font-weight="800" fill="#0f172a">${escapeXml(title)}</text>
  <text x="${PADDING}" y="${PADDING + 32}" font-size="11" fill="#64748b">SHD OneERP · Xuất ngày ${escapeXml(exportedAt)}</text>
  <g>${edgeParts.join('\n')}</g>
  <g>${cardParts.join('\n')}</g>
</svg>`;
}

export function triggerTextFileDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
