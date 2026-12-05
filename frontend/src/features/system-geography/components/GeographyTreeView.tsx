import React, { useMemo, useState } from 'react';
import { ChevronRight, ChevronDown, FolderTree, Search, Globe, MapPin, Plus } from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { Skeleton } from '../../../components/common/Skeleton';
import { EmptyState } from '../../../components/common/EmptyState';
import { Can } from '../../../components/common/AuthGuards';
import { GEOGRAPHY_PERMISSIONS, GeographyUnitTreeNode } from '../types/geography';
import { useGeographyUnitTree } from '../hooks/useGeography';

interface GeographyTreeViewProps {
  countryId?: string;
  asOf?: string;
  onSelectUnit?: (node: GeographyUnitTreeNode) => void;
  onCreateChild?: (parent: GeographyUnitTreeNode) => void;
  onCreateRoot?: () => void;
}

/** Node dựng sẵn từ danh sách phẳng của backend (có `parentUnitId` + `level`). */
interface TreeNode extends GeographyUnitTreeNode {
  children: TreeNode[];
}

const buildTree = (flat: GeographyUnitTreeNode[]): TreeNode[] => {
  const map = new Map<string, TreeNode>();
  flat.forEach((item) => map.set(item.id, { ...item, children: [] }));

  const roots: TreeNode[] = [];
  map.forEach((node) => {
    const parent = node.parentUnitId ? map.get(node.parentUnitId) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  });

  const sortRecursive = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => a.code.localeCompare(b.code));
    nodes.forEach((n) => sortRecursive(n.children));
  };
  sortRecursive(roots);

  return roots;
};

const filterTree = (nodes: TreeNode[], term: string): TreeNode[] => {
  if (!term.trim()) return nodes;
  const lower = term.toLowerCase();

  return nodes
    .map((node) => {
      const matchesSelf =
        node.code.toLowerCase().includes(lower) || node.name.toLowerCase().includes(lower);
      const children = filterTree(node.children, term);
      if (matchesSelf || children.length > 0) {
        return { ...node, children };
      }
      return null;
    })
    .filter((n): n is TreeNode => n !== null);
};

export const GeographyTreeView: React.FC<GeographyTreeViewProps> = ({
  countryId,
  asOf,
  onSelectUnit,
  onCreateChild,
  onCreateRoot,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});

  const { data: treeNodes, isLoading, isError, error, refetch } = useGeographyUnitTree(countryId, asOf);

  const roots = useMemo(() => buildTree(treeNodes ?? []), [treeNodes]);
  const filteredTree = useMemo(() => filterTree(roots, searchTerm), [roots, searchTerm]);

  const toggleExpand = (id: string) => {
    setExpandedNodes((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const collectIds = (nodes: TreeNode[]): string[] => {
    const ids: string[] = [];
    const walk = (list: TreeNode[]) => {
      list.forEach((n) => {
        ids.push(n.id);
        if (n.children.length) walk(n.children);
      });
    };
    walk(nodes);
    return ids;
  };

  const expandAll = () => {
    const allIds: Record<string, boolean> = {};
    collectIds(filteredTree).forEach((id) => {
      allIds[id] = true;
    });
    setExpandedNodes(allIds);
  };

  const collapseAll = () => setExpandedNodes({});

  const renderNode = (node: TreeNode, depth = 0) => {
    const hasChildren = node.children.length > 0;
    const isExpanded = expandedNodes[node.id] ?? depth < 1;

    return (
      <div key={node.id} className="relative">
        <div
          className={`group flex items-center justify-between p-2 rounded-xl transition border text-sm ${
            depth === 0
              ? 'bg-white hover:bg-slate-50/80 border-slate-200/80 shadow-xs'
              : 'bg-slate-50/60 hover:bg-white border-slate-200/60'
          }`}
          style={{ marginLeft: `${depth * 24}px` }}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {hasChildren ? (
              <button
                type="button"
                onClick={() => toggleExpand(node.id)}
                className="p-1 rounded hover:bg-slate-200 text-slate-500 transition"
                aria-label={isExpanded ? 'Thu gọn' : 'Mở rộng'}
                aria-expanded={isExpanded}
              >
                {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>
            ) : (
              <div className="w-6 shrink-0" />
            )}

            <div className="p-1 bg-slate-100 rounded border border-slate-200 shrink-0">
              {depth === 0 ? (
                <Globe className="w-3.5 h-3.5 text-blue-600" />
              ) : (
                <MapPin className="w-3.5 h-3.5 text-emerald-600" />
              )}
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-xs font-bold text-slate-800 bg-slate-100/80 px-1.5 py-0.5 rounded">
                {node.code}
              </span>
              <button
                type="button"
                onClick={() => onSelectUnit?.(node)}
                className="font-semibold text-slate-900 truncate hover:text-blue-700 transition text-left"
                title="Xem chi tiết đơn vị"
              >
                {node.name}
              </button>
              {node.unitTypeCode && (
                <span className="hidden md:inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                  {node.unitTypeCode}
                </span>
              )}
              {!node.isActive && (
                <span className="inline-block w-2 h-2 rounded-full bg-rose-500" title="Ngừng sử dụng" />
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-2">
            {(node.versionNo ?? 1) > 1 && (
              <span className="font-mono text-[11px] text-slate-400" title="Phiên bản hiệu lực">v{node.versionNo}</span>
            )}
            <Can permission={GEOGRAPHY_PERMISSIONS.manage}>
              <button
                type="button"
                onClick={() => onCreateChild?.(node)}
                className="p-1 rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition"
                title="Thêm đơn vị con"
                aria-label="Thêm đơn vị con"
              >
                <Plus className="w-4 h-4" />
              </button>
            </Can>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="mt-1 space-y-1 relative">
            <div
              className="absolute left-[11px] top-0 bottom-2 w-px bg-slate-200"
              style={{ left: `${depth * 24 + 11}px` }}
            />
            {node.children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Tìm kiếm đơn vị trong cây..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-8 pr-3 py-1 border border-slate-300 rounded-md text-xs w-full h-[26px] focus:outline-none focus:ring-1 focus:ring-blue-500"
            aria-label="Tìm kiếm đơn vị trong cây địa lý"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={expandAll}>
            Mở rộng tất cả
          </Button>
          <Button variant="outline" size="sm" onClick={collapseAll}>
            Thu gọn tất cả
          </Button>
          <Can permission={GEOGRAPHY_PERMISSIONS.manage}>
            <Button variant="primary" size="sm" onClick={() => onCreateRoot?.()}>
              Thêm đơn vị gốc
            </Button>
          </Can>
        </div>
      </div>

      {isLoading ? (
        <div className="bg-white p-6 rounded-xl border border-slate-200/80 space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-5/6 ml-6" />
          <Skeleton className="h-10 w-4/6 ml-12" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : isError ? (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-red-800 text-sm">
          <div className="flex-1">
            <div className="font-semibold">Lỗi tải cây địa lý</div>
            <div className="text-xs mt-0.5 text-red-700">
              {(error as any)?.message || 'Không thể kết nối đến máy chủ API.'}
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Thử lại
          </Button>
        </div>
      ) : filteredTree.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200/80">
          <EmptyState
            icon={<FolderTree className="w-6 h-6" />}
            title="Chưa có cây địa lý phân cấp"
            description="Chưa tồn tại đơn vị địa lý nào trong phạm vi đang xem. Hãy tạo quốc gia hoặc đơn vị gốc để bắt đầu."
            action={
              <Can permission={GEOGRAPHY_PERMISSIONS.manage}>
                <Button variant="primary" size="sm" onClick={() => onCreateRoot?.()}>
                  Thêm đơn vị gốc
                </Button>
              </Can>
            }
          />
        </div>
      ) : (
        <div className="space-y-2">{filteredTree.map((node) => renderNode(node, 0))}</div>
      )}
    </div>
  );
};
