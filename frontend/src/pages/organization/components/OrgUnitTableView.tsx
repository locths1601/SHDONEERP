import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Building2,
  CornerDownRight,
  Crosshair,
  Edit2,
  Eye,
  History,
  MoreHorizontal,
  MoveRight,
  Plus,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Button,
  DataGrid,
  EmptyState,
  StatusBadge,
  type Column,
  type ConditionalColorRule,
} from '@/components/common';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import type { OrgUnitTreeItem } from '@/types/organization';
import {
  ORG_UNIT_STATUS_LABELS,
  ORG_UNIT_TYPE_META,
  type EnrichedOrgUnitNode,
} from './orgChartUtils';

interface OrgUnitTableViewProps {
  units: EnrichedOrgUnitNode[];
  totalScopeHeadcount: number;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  canManage: boolean;
  selectedUnitId: string | null;
  hasActiveFilter: boolean;
  onClearFilters: () => void;
  onInspect: (unit: EnrichedOrgUnitNode) => void;
  onFocusBranch: (unit: EnrichedOrgUnitNode) => void;
  onAddChild: (unit: OrgUnitTreeItem | null) => void;
  onEdit: (unit: EnrichedOrgUnitNode) => void;
  onMove: (unit: EnrichedOrgUnitNode) => void;
  onViewHistory: (id: string) => void;
  onDelete: (unit: EnrichedOrgUnitNode) => void;
  toolbarExtraLeft?: React.ReactNode;
  toolbarExtraRight?: React.ReactNode;
}

const DEFAULT_ORG_CONDITIONAL_RULES: ConditionalColorRule[] = [
  {
    id: 'org_missing_leader',
    scope: 'leaderName',
    kind: 'condition',
    field: 'leaderName',
    operator: 'is_empty',
    value: '',
    color: '#FEF3C7',
    enabled: true,
    name: 'Chưa bổ nhiệm Trưởng đơn vị',
  },
  {
    id: 'org_inactive_row',
    scope: 'row',
    kind: 'condition',
    field: 'status',
    operator: 'equals',
    value: 'Ngừng hoạt động',
    color: '#F1F5F9',
    enabled: true,
    name: 'Đơn vị ngừng hoạt động',
  },
];

export const OrgUnitTableView: React.FC<OrgUnitTableViewProps> = ({
  units,
  totalScopeHeadcount,
  isLoading,
  isError,
  error,
  onRetry,
  canManage,
  selectedUnitId,
  hasActiveFilter,
  onClearFilters,
  onInspect,
  onFocusBranch,
  onAddChild,
  onEdit,
  onMove,
  onViewHistory,
  onDelete,
  toolbarExtraLeft,
  toolbarExtraRight,
}) => {
  const columns = useMemo<Column<EnrichedOrgUnitNode>[]>(
    () => [
      {
        key: 'name',
        header: 'Cơ cấu & Tên đơn vị',
        width: '340px',
        minWidth: '250px',
        stickyLeft: true,
        hideable: false,
        accessorFn: (u) => u.name,
        filterType: 'text',
        render: (u) => {
          const meta = ORG_UNIT_TYPE_META[u.orgUnitType] ?? ORG_UNIT_TYPE_META.Unit;
          const indentLevel = Math.min(u.level, 5);
          return (
            <div
              className="flex items-center gap-1.5 min-w-0"
              style={{ paddingLeft: `${indentLevel * 18}px` }}
            >
              {indentLevel > 0 && (
                <CornerDownRight className="w-3.5 h-3.5 text-muted-foreground/50 shrink-0 -ml-1" />
              )}
              <span className={cn('w-2 h-2 rounded-full shrink-0', meta.dotClass)} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="font-semibold text-foreground truncate"
                    title={u.name}
                  >
                    {u.name}
                  </span>
                  {u.shortName && (
                    <span className="text-[11px] text-muted-foreground shrink-0">
                      ({u.shortName})
                    </span>
                  )}
                </div>
                {u.parentName && (
                  <div className="text-[11px] text-muted-foreground truncate">
                    Trực thuộc: {u.parentName}
                  </div>
                )}
              </div>
            </div>
          );
        },
      },
      {
        key: 'code',
        header: 'Mã đơn vị',
        width: '130px',
        accessorKey: 'code',
        filterType: 'text',
        render: (u) => (
          <span className="font-mono text-xs font-semibold text-foreground/80">
            {u.code}
          </span>
        ),
      },
      {
        key: 'orgUnitType',
        header: 'Loại hình',
        width: '135px',
        groupable: true,
        accessorFn: (u) => ORG_UNIT_TYPE_META[u.orgUnitType]?.label ?? u.orgUnitType,
        filterType: 'enum',
        filterOptions: [
          { value: 'Khối chức năng', label: 'Khối chức năng' },
          { value: 'Phòng ban', label: 'Phòng ban' },
          { value: 'Bộ phận', label: 'Bộ phận' },
          { value: 'Đội / Nhóm', label: 'Đội / Nhóm' },
          { value: 'Đơn vị cơ sở', label: 'Đơn vị cơ sở' },
        ],
        render: (u) => {
          const meta = ORG_UNIT_TYPE_META[u.orgUnitType] ?? ORG_UNIT_TYPE_META.Unit;
          return (
            <span
              className={cn(
                'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold',
                meta.badgeClass
              )}
            >
              <span className={cn('w-1.5 h-1.5 rounded-full', meta.dotClass)} />
              {meta.shortLabel}
            </span>
          );
        },
      },
      {
        key: 'level',
        header: 'Cấp',
        width: '76px',
        align: 'center',
        groupable: true,
        accessorFn: (u) => u.level,
        filterType: 'number',
        render: (u) => (
          <span className="inline-flex items-center px-2 py-0.5 rounded bg-muted text-muted-foreground text-[11px] font-semibold tabular-nums">
            L{u.level}
          </span>
        ),
      },
      {
        key: 'leaderName',
        header: 'Trưởng đơn vị',
        width: '205px',
        accessorFn: (u) => u.leaderName || '',
        filterType: 'text',
        render: (u) =>
          u.leaderName ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground truncate">
              <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{u.leaderName}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Chưa bổ nhiệm
            </span>
          ),
      },
      {
        key: 'subtreeEmployeeCount',
        header: 'Tổng NS nhánh',
        width: '145px',
        align: 'right',
        accessorFn: (u) => u.subtreeEmployeeCount,
        filterType: 'number',
        render: (u) => {
          const meta = ORG_UNIT_TYPE_META[u.orgUnitType] ?? ORG_UNIT_TYPE_META.Unit;
          const pct =
            totalScopeHeadcount > 0
              ? Math.min(100, Math.round((u.subtreeEmployeeCount / totalScopeHeadcount) * 100))
              : 0;
          return (
            <div className="flex flex-col items-end gap-1 w-full">
              <span className="inline-flex items-center justify-end gap-1 font-bold text-foreground tabular-nums">
                <Users className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                {u.subtreeEmployeeCount.toLocaleString('vi-VN')}
              </span>
              {totalScopeHeadcount > 0 && u.subtreeEmployeeCount > 0 && (
                <div className="w-16 h-1 rounded-full bg-muted overflow-hidden">
                  <div
                    className={cn('h-full rounded-full', meta.barClass)}
                    style={{ width: `${Math.max(8, pct)}%` }}
                  />
                </div>
              )}
            </div>
          );
        },
      },
      {
        key: 'directEmployeeCount',
        header: 'NS trực tiếp',
        width: '110px',
        align: 'right',
        accessorFn: (u) => u.directEmployeeCount,
        filterType: 'number',
        render: (u) => (
          <span className="font-semibold text-foreground/80 tabular-nums">
            {u.directEmployeeCount.toLocaleString('vi-VN')}
          </span>
        ),
      },
      {
        key: 'directChildCount',
        header: 'Cấp con',
        width: '90px',
        align: 'right',
        accessorFn: (u) => u.directChildCount,
        filterType: 'number',
        render: (u) =>
          u.directChildCount > 0 ? (
            <span className="inline-flex px-2 py-0.5 rounded bg-muted text-foreground/85 text-[11px] font-semibold tabular-nums">
              {u.directChildCount}
            </span>
          ) : (
            <span className="text-muted-foreground/50">—</span>
          ),
      },
      {
        key: 'businessUnitName',
        header: 'Đơn vị KD (BU)',
        width: '165px',
        groupable: true,
        accessorFn: (u) => u.businessUnitName || 'Không gắn BU',
        filterType: 'text',
        render: (u) =>
          u.businessUnitName ? (
            <span className="text-foreground/85 truncate block">{u.businessUnitName}</span>
          ) : (
            <span className="text-muted-foreground/50">—</span>
          ),
      },
      {
        key: 'status',
        header: 'Trạng thái',
        width: '140px',
        groupable: true,
        accessorFn: (u) => ORG_UNIT_STATUS_LABELS[u.status] ?? u.status,
        filterType: 'enum',
        filterOptions: [
          { value: 'Hoạt động', label: 'Hoạt động' },
          { value: 'Ngừng hoạt động', label: 'Ngừng hoạt động' },
          { value: 'Lưu trữ', label: 'Lưu trữ' },
        ],
        render: (u) => (
          <StatusBadge
            status={u.status}
            label={ORG_UNIT_STATUS_LABELS[u.status]}
            size="sm"
          />
        ),
      },
      {
        key: 'actions',
        header: 'Thao tác',
        width: canManage ? '148px' : '108px',
        align: 'right',
        stickyRight: true,
        hideable: false,
        sortable: false,
        render: (u) => (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-end gap-0.5"
          >
            <Button
              variant="ghost"
              size="xs"
              className="w-7 px-0 text-muted-foreground hover:text-blue-600 dark:hover:text-sky-400"
              title="Xem hồ sơ & định biên"
              aria-label={`Xem chi tiết ${u.name}`}
              onClick={() => onInspect(u)}
            >
              <Eye className="w-3.5 h-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="xs"
              className="w-7 px-0 text-muted-foreground hover:text-indigo-600 dark:hover:text-indigo-400"
              title="Tập trung nhánh trên Sơ đồ"
              aria-label={`Tập trung nhánh ${u.name}`}
              onClick={() => onFocusBranch(u)}
            >
              <Crosshair className="w-3.5 h-3.5" />
            </Button>
            {canManage && (
              <Button
                variant="ghost"
                size="xs"
                className="w-7 px-0 text-muted-foreground hover:text-blue-600 dark:hover:text-sky-400"
                title="Chỉnh sửa"
                aria-label={`Chỉnh sửa ${u.name}`}
                onClick={() => onEdit(u)}
              >
                <Edit2 className="w-3.5 h-3.5" />
              </Button>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="xs"
                  className="w-7 px-0 text-muted-foreground hover:text-foreground"
                  title="Thao tác khác"
                  aria-label={`Thao tác khác cho ${u.name}`}
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48 text-xs">
                {canManage && (
                  <DropdownMenuItem
                    onClick={() => onAddChild(u)}
                    className="gap-2 cursor-pointer py-2"
                  >
                    <Plus className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                    <span>Thêm đơn vị cấp con</span>
                  </DropdownMenuItem>
                )}
                {canManage && (
                  <DropdownMenuItem
                    onClick={() => onMove(u)}
                    className="gap-2 cursor-pointer py-2"
                  >
                    <MoveRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Điều chuyển cấp trên</span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onClick={() => onViewHistory(u.id)}
                  className="gap-2 cursor-pointer py-2"
                >
                  <History className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                  <span>Xem lịch sử phân cấp</span>
                </DropdownMenuItem>
                {canManage && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => onDelete(u)}
                      className="gap-2 cursor-pointer py-2 text-rose-600 dark:text-rose-400 focus:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa đơn vị</span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ],
    [
      canManage,
      onAddChild,
      onDelete,
      onEdit,
      onFocusBranch,
      onInspect,
      onMove,
      onViewHistory,
      totalScopeHeadcount,
    ]
  );

  const groupOptions = useMemo(
    () => [
      { key: 'orgUnitType', label: 'Theo Loại hình' },
      { key: 'level', label: 'Theo Cấp phân tầng' },
      { key: 'businessUnitName', label: 'Theo Đơn vị KD (BU)' },
      { key: 'status', label: 'Theo Trạng thái' },
    ],
    []
  );

  if (!isLoading && !isError && units.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {(toolbarExtraLeft || toolbarExtraRight) && (
          <div className="h-10 px-3 border-b border-border flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto">
              {toolbarExtraLeft}
            </div>
            {toolbarExtraRight && (
              <div className="flex items-center gap-1 shrink-0">{toolbarExtraRight}</div>
            )}
          </div>
        )}
        <EmptyState
          icon={<Building2 className="w-10 h-10" />}
          title={
            hasActiveFilter
              ? 'Không có đơn vị nào khớp bộ lọc hiện tại'
              : 'Chưa có cơ cấu đơn vị tổ chức'
          }
          description={
            hasActiveFilter
              ? 'Thử xóa từ khóa tìm kiếm hoặc chuyển bộ lọc BOD để xem lại toàn bộ danh sách.'
              : 'Pháp nhân này chưa có đơn vị tổ chức nào được khởi tạo.'
          }
          action={
            hasActiveFilter ? (
              <Button variant="outline" size="sm" onClick={onClearFilters}>
                Xóa bộ lọc
              </Button>
            ) : canManage ? (
              <Button variant="primary" size="sm" onClick={() => onAddChild(null)}>
                <Plus className="w-4 h-4" />
                <span>Thêm đơn vị gốc đầu tiên</span>
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <DataGrid<EnrichedOrgUnitNode>
      gridStorageKey="org_units_hierarchy_grid"
      data={units}
      columns={columns}
      rowKey={(u) => u.id}
      isLoading={isLoading}
      isError={isError}
      error={error}
      onRetry={onRetry}
      defaultRowHeight="normal"
      showColumnLetters={true}
      enableToolbar={true}
      hideToolbarSearch={true}
      toolbarExtraLeft={toolbarExtraLeft}
      toolbarExtraRight={toolbarExtraRight}
      groupOptions={groupOptions}
      defaultConditionalRules={DEFAULT_ORG_CONDITIONAL_RULES}
      activeRowKey={selectedUnitId}
      onRowClick={(u) => onInspect(u)}
      pageSize={50}
      pageSizeOptions={[25, 50, 100, 200]}
    />
  );
};
