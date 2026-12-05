import React, { useState, useRef, useEffect, useMemo, useId, useCallback } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  Search,
  X,
  Check,
  Building2,
  FolderTree,
  Users,
  Building,
  Layers,
  Sparkles,
  FolderOpen,
  FolderClosed,
} from 'lucide-react';
import { orgUnitService } from '@/services/orgUnitService';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { OrgUnitTreeItem, OrgUnitType } from '@/types/organization';

export interface OrgUnitTreeSelectProps {
  value?: string | null;
  onChange: (selectedId: string, selectedNode?: OrgUnitTreeItem | null) => void;
  legalEntityId?: string; // Khi đã cố định theo Pháp nhân của nhân viên
  onLegalEntityChange?: (legalEntityId: string) => void;
  treeData?: OrgUnitTreeItem[]; // Dữ liệu cây có sẵn từ component cha (nếu có)
  placeholder?: string;
  label?: string;
  error?: string;
  helperText?: string;
  disabled?: boolean;
  clearable?: boolean;
  isClearable?: boolean;
  className?: string;
  containerClassName?: string;
  size?: 'sm' | 'md' | 'lg';
  required?: boolean;
  id?: string;
  excludeIds?: string[]; // Bỏ qua các node này (vd: khi điều chuyển đơn vị tránh vòng lặp)
  onlySelectableTypes?: OrgUnitType[]; // Chỉ cho phép chọn các loại này (mặc định tất cả OrgUnit)
  showEmployeeCount?: boolean;
  modal?: boolean;
}

function normalizeSearchText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

export function OrgUnitTreeSelect({
  value,
  onChange,
  legalEntityId,
  onLegalEntityChange,
  treeData,
  placeholder = '— Chọn Phòng ban / Đơn vị tổ chức —',
  label,
  error,
  helperText,
  disabled = false,
  clearable,
  isClearable: isClearableProp,
  className = '',
  containerClassName = 'w-full',
  size = 'md',
  required = false,
  id,
  excludeIds = [],
  onlySelectableTypes,
  showEmployeeCount = true,
  modal = true,
}: OrgUnitTreeSelectProps) {
  const isClearable = clearable ?? isClearableProp ?? true;
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedNodeIds, setExpandedNodeIds] = useState<Set<string>>(new Set());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const autoId = useId();
  const selectId = id || autoId;

  // 1. Fetch danh sách Pháp nhân (Công ty)
  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => {
      const res = await legalEntityService.getLookup();
      return res || [];
    },
    staleTime: 5 * 60 * 1000,
  });

  // 2. Fetch Cây đơn vị tổ chức (nếu chưa truyền qua props)
  const { data: fetchedTree = [], isLoading: isLoadingTree } = useQuery<OrgUnitTreeItem[]>({
    queryKey: ['org-units-tree', legalEntityId || 'all'],
    queryFn: async () => {
      const res = await orgUnitService.getTree(legalEntityId || undefined, false);
      return res || [];
    },
    enabled: !treeData,
    staleTime: 2 * 60 * 1000,
  });

  const orgTree = treeData || fetchedTree;

  // Tìm node đang chọn và tính đường dẫn Breadcrumb Path
  const { selectedNode, selectedBreadcrumbPath } = useMemo<{
    selectedNode: OrgUnitTreeItem | null;
    selectedBreadcrumbPath: string;
  }>(() => {
    if (!value) return { selectedNode: null, selectedBreadcrumbPath: '' };

    const findNodeAndPath = (
      nodes: OrgUnitTreeItem[],
      targetId: string,
      currentPath: string[]
    ): { node: OrgUnitTreeItem; path: string[] } | null => {
      for (const node of nodes) {
        const nextPath = [...currentPath, node.name];
        if (node.id === targetId) {
          return { node, path: nextPath };
        }
        if (node.children && node.children.length > 0) {
          const res = findNodeAndPath(node.children, targetId, nextPath);
          if (res) return res;
        }
      }
      return null;
    };

    const match = findNodeAndPath(orgTree, value, []);
    if (!match) {
      return { selectedNode: null, selectedBreadcrumbPath: '' };
    }

    const { node: resolvedNode, path: pathItems } = match;

    // Prefix with Company Name if available
    let companyName = resolvedNode.legalEntityName;
    if (!companyName && resolvedNode.legalEntityId) {
      const le = legalEntities.find((e) => e.id === resolvedNode.legalEntityId);
      if (le) companyName = le.name;
    }

    const fullBreadcrumb = companyName
      ? [companyName, ...pathItems].join(' › ')
      : pathItems.join(' › ');

    return { selectedNode: resolvedNode, selectedBreadcrumbPath: fullBreadcrumb };
  }, [value, orgTree, legalEntities]);

  // Set các node tự động mở khi có tìm kiếm
  useEffect(() => {
    if (!searchQuery.trim()) return;
    const qNorm = normalizeSearchText(searchQuery);
    const toExpand = new Set<string>();

    const checkNode = (node: OrgUnitTreeItem): boolean => {
      const match =
        normalizeSearchText(node.name).includes(qNorm) ||
        normalizeSearchText(node.code).includes(qNorm) ||
        (node.shortName && normalizeSearchText(node.shortName).includes(qNorm));

      let childMatched = false;
      if (node.children && node.children.length > 0) {
        for (const child of node.children) {
          if (checkNode(child)) {
            childMatched = true;
          }
        }
      }

      if (match || childMatched) {
        toExpand.add(node.id);
        return true;
      }
      return false;
    };

    orgTree.forEach(checkNode);
    setExpandedNodeIds((prev) => new Set([...prev, ...toExpand]));
  }, [searchQuery, orgTree]);

  // Khi mở popover, tự động mở nhánh dẫn tới node đang chọn
  useEffect(() => {
    if (isOpen && value && selectedNode) {
      const parentIds = new Set<string>();
      const collectParents = (nodes: OrgUnitTreeItem[], targetId: string): boolean => {
        for (const n of nodes) {
          if (n.id === targetId) return true;
          if (n.children && n.children.length > 0) {
            if (collectParents(n.children, targetId)) {
              parentIds.add(n.id);
              return true;
            }
          }
        }
        return false;
      };
      collectParents(orgTree, value);
      setExpandedNodeIds((prev) => new Set([...prev, ...parentIds]));
    }
    if (isOpen && searchInputRef.current) {
      setTimeout(() => searchInputRef.current?.focus(), 50);
    }
  }, [isOpen, value, selectedNode, orgTree]);

  const toggleExpand = useCallback((id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedNodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const expandAll = useCallback(() => {
    const allIds = new Set<string>();
    const traverse = (nodes: OrgUnitTreeItem[]) => {
      nodes.forEach((n) => {
        allIds.add(n.id);
        if (n.children?.length) traverse(n.children);
      });
    };
    traverse(orgTree);
    setExpandedNodeIds(allIds);
  }, [orgTree]);

  const collapseAll = useCallback(() => {
    setExpandedNodeIds(new Set());
  }, []);

  const handleSelect = (node: OrgUnitTreeItem) => {
    if (excludeIds.includes(node.id)) return;
    if (onlySelectableTypes && !onlySelectableTypes.includes(node.orgUnitType)) return;

    onChange(node.id, node);
    if (onLegalEntityChange && node.legalEntityId) {
      onLegalEntityChange(node.legalEntityId);
    }
    setIsOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onChange('', null);
    setIsOpen(false);
  };

  // Nhãn phân loại và màu sắc
  const getTypeBadge = (type: OrgUnitType) => {
    switch (type) {
      case 'Division':
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap shrink-0">
            Khối
          </span>
        );
      case 'Department':
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800 whitespace-nowrap shrink-0">
            Phòng
          </span>
        );
      case 'Section':
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800 whitespace-nowrap shrink-0">
            Bộ phận
          </span>
        );
      case 'Team':
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 border border-purple-200 dark:border-purple-800 whitespace-nowrap shrink-0">
            Team
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 whitespace-nowrap shrink-0">
            Đơn vị
          </span>
        );
    }
  };

  const getNodeIcon = (type: OrgUnitType) => {
    switch (type) {
      case 'Division':
        return <Building2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
      case 'Department':
        return <FolderTree className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />;
      case 'Section':
      case 'Team':
        return <Users className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />;
      default:
        return <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />;
    }
  };

  // Group cây theo từng Công ty (Pháp nhân) nếu không filter cố định legalEntityId
  const groupedTreesByCompany = useMemo(() => {
    if (legalEntityId) {
      const company = legalEntities.find((c) => c.id === legalEntityId);
      return [
        {
          companyId: legalEntityId,
          companyName: company?.name || 'Pháp nhân hiện tại',
          companyCode: company?.code || '',
          roots: orgTree,
        },
      ];
    }

    // Nhóm các root theo LegalEntityId
    const map = new Map<string, { companyName: string; companyCode: string; roots: OrgUnitTreeItem[] }>();

    legalEntities.forEach((c) => {
      map.set(c.id, {
        companyName: c.name,
        companyCode: c.code,
        roots: [],
      });
    });

    orgTree.forEach((root) => {
      const cId = root.legalEntityId;
      if (cId && map.has(cId)) {
        map.get(cId)!.roots.push(root);
      } else if (cId) {
        map.set(cId, {
          companyName: root.legalEntityName || 'Pháp nhân',
          companyCode: '',
          roots: [root],
        });
      }
    });

    return Array.from(map.entries())
      .filter(([_, data]) => data.roots.length > 0)
      .map(([companyId, data]) => ({
        companyId,
        companyName: data.companyName,
        companyCode: data.companyCode,
        roots: data.roots,
      }));
  }, [legalEntityId, legalEntities, orgTree]);

  // Lọc cây theo Search Query
  const filterNodeRecursive = (
    node: OrgUnitTreeItem,
    queryNorm: string
  ): { matches: boolean; node: OrgUnitTreeItem | null } => {
    const isDirectMatch =
      normalizeSearchText(node.name).includes(queryNorm) ||
      normalizeSearchText(node.code).includes(queryNorm) ||
      (node.shortName && normalizeSearchText(node.shortName).includes(queryNorm));

    const filteredChildren: OrgUnitTreeItem[] = [];
    if (node.children && node.children.length > 0) {
      for (const child of node.children) {
        const { matches, node: filteredChild } = filterNodeRecursive(child, queryNorm);
        if (matches && filteredChild) {
          filteredChildren.push(filteredChild);
        }
      }
    }

    if (isDirectMatch || filteredChildren.length > 0) {
      return {
        matches: true,
        node: {
          ...node,
          children: filteredChildren,
        },
      };
    }

    return { matches: false, node: null };
  };

  const showBreadcrumbLine = Boolean(selectedNode && selectedBreadcrumbPath && size !== 'sm');

  // Kích thước ô select (tự nới min-h khi hiển thị 2 dòng breadcrumb ở size md/lg để không chạm/tràn viền dưới)
  const sizeClasses = {
    sm: 'h-[26px] px-2 text-xs rounded-md',
    md: showBreadcrumbLine ? 'min-h-[30px] py-1 px-2.5 text-[13px] rounded-md' : 'h-[30px] px-2.5 text-[13px] rounded-md',
    lg: showBreadcrumbLine ? 'min-h-[33px] py-1 px-2.5 text-[13px] rounded-md' : 'h-[33px] px-2.5 text-[13px] rounded-md',
  }[size];

  // Render một nhánh cây đệ quy
  const renderTreeNode = (node: OrgUnitTreeItem, depth = 0) => {
    const hasChildren = node.children && node.children.length > 0;
    const isExpanded = expandedNodeIds.has(node.id) || Boolean(searchQuery.trim());
    const isSelected = value === node.id;
    const isExcluded = excludeIds.includes(node.id);
    const isSelectable = !isExcluded && (!onlySelectableTypes || onlySelectableTypes.includes(node.orgUnitType));

    return (
      <div key={node.id} className="relative select-none">
        <div
          onClick={() => {
            if (isSelectable) {
              handleSelect(node);
            } else if (hasChildren) {
              setExpandedNodeIds((prev) => {
                const next = new Set(prev);
                if (next.has(node.id)) next.delete(node.id);
                else next.add(node.id);
                return next;
              });
            }
          }}
          style={{ paddingLeft: `${depth * 18 + 8}px` }}
          className={`
            group flex items-center justify-between py-1.5 pr-2.5 my-0.5 rounded-lg text-xs transition-colors
            ${
              isSelected
                ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-100 font-semibold'
                : isExcluded
                ? 'opacity-40 cursor-not-allowed bg-slate-50 dark:bg-slate-900/50 text-slate-400'
                : isSelectable
                ? 'hover:bg-slate-100 dark:hover:bg-slate-800/80 cursor-pointer text-slate-700 dark:text-slate-200'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-default text-slate-500'
            }
          `}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {/* Nút thu gọn / mở rộng */}
            {hasChildren ? (
              <button
                type="button"
                onClick={(e) => toggleExpand(node.id, e)}
                className="w-4 h-4 flex items-center justify-center rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 shrink-0 transition-transform"
              >
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <span className="w-4 shrink-0" />
            )}

            {/* Icon loại hình */}
            {getNodeIcon(node.orgUnitType)}

            {/* Tên & Mã đơn vị */}
            <div className="flex items-center gap-1.5 truncate min-w-0 flex-1">
              <span className="truncate" title={node.name}>{node.name}</span>
              <span className="font-mono text-[10px] text-slate-400 shrink-0">
                ({node.code})
              </span>
            </div>

            {/* Badge loại hình */}
            <div className="shrink-0 ml-1">{getTypeBadge(node.orgUnitType)}</div>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-2">
            {/* Nhân sự */}
            {showEmployeeCount && node.activeEmployeeCount > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                <Users className="w-2.5 h-2.5" />
                {node.activeEmployeeCount}
              </span>
            )}

            {/* Icon đã chọn */}
            {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />}
          </div>
        </div>

        {/* Các cấp con */}
        {hasChildren && isExpanded && (
          <div className="relative border-l border-slate-200 dark:border-slate-700/80 ml-3.5">
            {node.children.map((child) => renderTreeNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <PopoverPrimitive.Root open={isOpen} onOpenChange={setIsOpen} modal={modal}>
      <div className={`relative ${containerClassName}`}>
        {label && (
          <label
            htmlFor={selectId}
            className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5"
          >
            {label} {required && <span className="text-red-500">*</span>}
          </label>
        )}

        {/* Trigger Button */}
        <PopoverPrimitive.Trigger asChild>
          <button
            id={selectId}
            type="button"
            disabled={disabled}
            className={`
              w-full flex items-center justify-between gap-2 text-left font-medium
              bg-white dark:bg-slate-800/90 text-slate-800 dark:text-slate-100
              border transition-all duration-150 outline-none shadow-xs
              ${
                error
                  ? 'border-red-500 focus:ring-2 focus:ring-red-500/20'
                  : isOpen
                  ? 'border-blue-500 dark:border-blue-400 ring-2 ring-blue-500/20 dark:ring-blue-400/20'
                  : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
              }
              ${disabled ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/40' : 'cursor-pointer'}
              ${sizeClasses}
              ${className}
            `}
          >
            <div className="flex flex-col truncate flex-1 min-w-0">
              {selectedNode ? (
                <>
                  <div
                    title={`${selectedNode.name} (${selectedNode.code})`}
                    className="flex items-center gap-1.5 truncate leading-tight"
                  >
                    {getNodeIcon(selectedNode.orgUnitType)}
                    <span className="truncate text-slate-900 dark:text-slate-100 font-semibold">
                      {selectedNode.name}
                    </span>
                    {size !== 'sm' && (
                      <>
                        <span className="font-mono text-[10px] text-slate-400 shrink-0">
                          ({selectedNode.code})
                        </span>
                        <span className="shrink-0">{getTypeBadge(selectedNode.orgUnitType)}</span>
                      </>
                    )}
                  </div>
                  {showBreadcrumbLine && (
                    <span
                      title={selectedBreadcrumbPath}
                      className="text-[10px] leading-tight text-slate-400 dark:text-slate-500 truncate mt-1 flex items-center gap-1 font-normal"
                    >
                      <Building className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                      <span className="truncate">{selectedBreadcrumbPath}</span>
                    </span>
                  )}
                </>
              ) : (
                <span className="text-slate-400 dark:text-slate-500 font-normal">
                  {placeholder}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0 text-slate-400">
              {isClearable && value && !disabled && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={handleClear}
                  className="p-1 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 rounded transition-colors"
                  title="Xóa lựa chọn"
                >
                  <X className="w-3.5 h-3.5" />
                </span>
              )}
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-180 text-blue-600' : ''}`}
              />
            </div>
          </button>
        </PopoverPrimitive.Trigger>

        {/* Popover Content */}
        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content
            align="start"
            sideOffset={4}
            className="
              z-50 w-[var(--radix-popover-trigger-width)] min-w-[380px] sm:min-w-[480px] max-w-[640px]
              bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800
              shadow-xl overflow-hidden animate-in fade-in-0 zoom-in-95
            "
          >
            {/* Search & Action Bar */}
            <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Tìm theo tên, mã phòng ban, khối..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="
                    w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700
                    rounded-lg text-slate-800 dark:text-slate-200 placeholder:text-slate-400
                    focus:outline-none focus:ring-1 focus:ring-blue-500
                  "
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Hierarchy path helper & Expand / Collapse buttons */}
              <div className="flex items-center justify-between text-[11px] text-slate-500 px-1 pt-0.5">
                <div className="flex items-center gap-1 font-medium text-slate-600 dark:text-slate-400">
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  <span>Cơ cấu: Công ty › Khối › Phòng › Team</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={expandAll}
                    title="Mở rộng tất cả"
                    className="hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-0.5 text-[10px]"
                  >
                    <FolderOpen className="w-3 h-3" />
                    <span>Mở hết</span>
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={collapseAll}
                    title="Thu gọn tất cả"
                    className="hover:text-amber-600 dark:hover:text-amber-400 flex items-center gap-0.5 text-[10px]"
                  >
                    <FolderClosed className="w-3 h-3" />
                    <span>Gọn lại</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Tree Nodes List */}
            <div className="max-h-64 overflow-y-auto p-1.5 space-y-2">
              {isLoadingTree ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  <div className="inline-block animate-spin rounded-full h-5 w-5 border-2 border-blue-600 border-r-transparent mb-1.5" />
                  <div>Đang tải cơ cấu tổ chức...</div>
                </div>
              ) : groupedTreesByCompany.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  Không có dữ liệu đơn vị tổ chức
                </div>
              ) : (
                groupedTreesByCompany.map((group) => {
                  // Lọc các root trong công ty này
                  let visibleRoots = group.roots;
                  if (searchQuery.trim()) {
                    const qNorm = normalizeSearchText(searchQuery);
                    visibleRoots = group.roots
                      .map((root) => filterNodeRecursive(root, qNorm).node)
                      .filter((n): n is OrgUnitTreeItem => n !== null);
                  }

                  if (visibleRoots.length === 0 && searchQuery.trim()) {
                    return null;
                  }

                  return (
                    <div key={group.companyId} className="space-y-1">
                      {/* Company Header (Cấp 0: Công ty / Pháp nhân) */}
                      <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-slate-200 bg-slate-100/70 dark:bg-slate-800/60 rounded-md">
                        <Building className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                        <span className="truncate">{group.companyName}</span>
                        {group.companyCode && (
                          <span className="font-mono text-[10px] text-slate-400 font-normal">
                            ({group.companyCode})
                          </span>
                        )}
                        <span className="ml-auto text-[9px] font-semibold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-300 whitespace-nowrap shrink-0">
                          Công ty
                        </span>
                      </div>

                      {/* Các Khối / Phòng ban trực thuộc công ty */}
                      <div className="pl-1">
                        {visibleRoots.map((root) => renderTreeNode(root, 0))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="p-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-between text-[10px] text-slate-400">
              <span>Hỗ trợ chọn cấp Khối / Phòng / Bộ phận</span>
              {selectedNode && (
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Đã chọn: {selectedNode.name}
                </span>
              )}
            </div>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>

        {error && <p className="text-[11px] text-red-500 mt-1">{error}</p>}
        {helperText && !error && <p className="text-[11px] text-slate-400 mt-1">{helperText}</p>}
      </div>
    </PopoverPrimitive.Root>
  );
}
