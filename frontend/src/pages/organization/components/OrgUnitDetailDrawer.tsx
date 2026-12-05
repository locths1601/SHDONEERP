import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Briefcase,
  Building2,
  Calendar,
  ChevronRight,
  Crosshair,
  Crown,
  Edit2,
  ExternalLink,
  GitBranch,
  History,
  Layers,
  MoveRight,
  Plus,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Button,
  Can,
  EmptyState,
  InfoRow,
  SideDrawer,
  StatusBadge,
  Tabs,
} from '@/components/common';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { orgUnitService } from '@/services/orgUnitService';
import { orgStructureService, type OrgUnitPosition } from '@/features/hrm-setup/orgStructure';
import { useAuthStore } from '@/stores/authStore';
import { cn, formatUtcDateOnly } from '@/lib/utils';
import type { OrgUnitDetailItem, OrgUnitTreeItem } from '@/types/organization';
import {
  ORG_UNIT_STATUS_LABELS,
  ORG_UNIT_TYPE_META,
  type EnrichedOrgUnitNode,
} from './orgChartUtils';

interface OrgUnitDetailDrawerProps {
  unitId: string | null;
  enrichedNode: EnrichedOrgUnitNode | null;
  ancestorTrail: EnrichedOrgUnitNode[];
  onClose: () => void;
  onSelectUnit: (id: string) => void;
  onFocusBranch: (id: string) => void;
  onAddChild: (unit: OrgUnitTreeItem) => void;
  onEdit: (detail: OrgUnitDetailItem) => void;
  onMove: (detail: OrgUnitDetailItem) => void;
  onDelete: (unit: OrgUnitTreeItem) => void;
}

export const OrgUnitDetailDrawer: React.FC<OrgUnitDetailDrawerProps> = ({
  unitId,
  enrichedNode,
  ancestorTrail,
  onClose,
  onSelectUnit,
  onFocusBranch,
  onAddChild,
  onEdit,
  onMove,
  onDelete,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'history'>('overview');
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const canViewPositions =
    hasPermission('hrm.setup_catalog.view') ||
    hasPermission('hrm.setup.position') ||
    hasPermission('hrm.employee.create') ||
    hasPermission('hrm.employee.edit');
  const canViewEmployees = hasPermission('hrm.employee.view');

  const {
    data: detail,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<OrgUnitDetailItem | null>({
    queryKey: ['org-unit-detail', unitId],
    queryFn: async () => {
      if (!unitId) return null;
      return (await orgUnitService.getById(unitId)) || null;
    },
    enabled: Boolean(unitId),
  });

  const {
    data: positions = [],
    isLoading: isLoadingPositions,
    isError: isPositionsError,
  } = useQuery<OrgUnitPosition[]>({
    queryKey: ['hrm-org-structure', 'positions', { orgUnitId: unitId }],
    queryFn: () =>
      orgStructureService.positions({
        orgUnitId: unitId || undefined,
        legalEntityId: detail?.legalEntityId || enrichedNode?.legalEntityId,
        includeInactive: false,
      }),
    enabled: Boolean(unitId && canViewPositions),
  });

  const positionSummary = useMemo(() => {
    let totalQuota = 0;
    let hasUnlimited = false;
    let totalOccupied = 0;
    let overQuotaCount = 0;
    for (const p of positions) {
      totalOccupied += p.occupiedCount;
      if (p.headcountQuota == null) hasUnlimited = true;
      else totalQuota += p.headcountQuota;
      if (p.isOverQuota) overQuotaCount += 1;
    }
    const fillPct =
      !hasUnlimited && totalQuota > 0
        ? Math.min(100, Math.round((totalOccupied / totalQuota) * 100))
        : null;
    return { totalQuota, hasUnlimited, totalOccupied, overQuotaCount, fillPct };
  }, [positions]);

  const effectiveName = detail?.name ?? enrichedNode?.name ?? 'Chi tiết Đơn vị';
  const effectiveCode = detail?.code ?? enrichedNode?.code ?? '';
  const effectiveType = detail?.orgUnitType ?? enrichedNode?.orgUnitType ?? 'Department';
  const effectiveStatus = detail?.status ?? enrichedNode?.status ?? 'Active';
  const typeMeta = ORG_UNIT_TYPE_META[effectiveType] ?? ORG_UNIT_TYPE_META.Unit;
  const directChildren = enrichedNode?.children ?? [];
  const totalBranchHeadcount =
    enrichedNode?.subtreeEmployeeCount ?? detail?.activeEmployeeCount ?? 0;
  const directHeadcount = detail?.activeEmployeeCount ?? enrichedNode?.directEmployeeCount ?? 0;

  const employeesLink = useMemo(() => {
    const targetName = detail?.name ?? enrichedNode?.name;
    const targetLe = detail?.legalEntityId ?? enrichedNode?.legalEntityId;
    if (!unitId || !targetName) return '/hrm/employees';
    const params = new URLSearchParams();
    params.set('ou', unitId);
    params.set('department', targetName);
    if (targetLe) params.set('legalEntityId', targetLe);
    return `/hrm/employees?${params.toString()}`;
  }, [detail, enrichedNode, unitId]);

  const positionsLink = useMemo(() => {
    const targetLe = detail?.legalEntityId ?? enrichedNode?.legalEntityId;
    if (!unitId) return '/hrm/setup/positions';
    const params = new URLSearchParams();
    if (targetLe) params.set('le', targetLe);
    params.set('unit', unitId);
    return `/hrm/setup/positions?${params.toString()}`;
  }, [detail, enrichedNode, unitId]);

  return (
    <SideDrawer
      isOpen={Boolean(unitId)}
      onClose={onClose}
      icon={<Building2 className="w-4 h-4" />}
      title={
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base short:text-sm font-bold text-foreground truncate">
            {effectiveName}
          </span>
          {effectiveCode && (
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-muted text-foreground/80 shrink-0">
              {effectiveCode}
            </span>
          )}
          <StatusBadge
            status={effectiveStatus}
            label={ORG_UNIT_STATUS_LABELS[effectiveStatus]}
            size="sm"
          />
        </div>
      }
      subtitle={
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
          <span
            className={cn(
              'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-semibold',
              typeMeta.badgeClass
            )}
          >
            <span className={cn('w-1.5 h-1.5 rounded-full', typeMeta.dotClass)} />
            {typeMeta.label}
          </span>
          {(detail?.legalEntityName ?? enrichedNode?.legalEntityName) && (
            <>
              <span>·</span>
              <span className="truncate">
                {detail?.legalEntityName ?? enrichedNode?.legalEntityName}
              </span>
            </>
          )}
        </div>
      }
      headerActions={
        detail ? (
          <div className="flex items-center gap-1.5">
            <Can permission="org.unit.manage">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onEdit(detail)}
                title="Chỉnh sửa thông tin đơn vị"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Sửa</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onMove(detail)}
                title="Điều chuyển cấp trên"
              >
                <MoveRight className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Điều chuyển</span>
              </Button>
            </Can>
          </div>
        ) : undefined
      }
      footer={
        detail ? (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="flex items-center gap-2">
              {enrichedNode && (
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={() => {
                    onFocusBranch(enrichedNode.id);
                    onClose();
                  }}
                >
                  <Crosshair className="w-4 h-4" />
                  <span>Tập trung nhánh này</span>
                </Button>
              )}
              {canViewEmployees && (
                <Button type="button" variant="outline" size="md" asChild>
                  <Link to={employeesLink}>
                    <Users className="w-4 h-4" />
                    <span>Nhân sự ({directHeadcount})</span>
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </Link>
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Can permission="org.unit.manage">
                {enrichedNode && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      onClick={() => onDelete(enrichedNode)}
                    >
                      <Trash2 className="w-4 h-4" />
                      <span className="hidden sm:inline">Xóa</span>
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      onClick={() => onAddChild(enrichedNode)}
                    >
                      <Plus className="w-4 h-4" />
                      <span>Thêm đơn vị con</span>
                    </Button>
                  </>
                )}
              </Can>
            </div>
          </div>
        ) : undefined
      }
    >
      <div className="p-4 sm:p-5 space-y-4">
        {/* Interactive Hierarchy Ancestor Trail for rapid upward navigation */}
        {ancestorTrail.length > 1 && (
          <nav
            aria-label="Đường dẫn phân cấp"
            className="flex items-center flex-wrap gap-1 px-3 py-2 rounded-lg bg-muted/50 border border-border/80 text-xs"
          >
            <GitBranch className="w-3.5 h-3.5 text-muted-foreground mr-1 shrink-0" />
            {ancestorTrail.map((item, idx) => {
              const isCurrent = idx === ancestorTrail.length - 1;
              return (
                <React.Fragment key={item.id}>
                  {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/60 shrink-0" />}
                  {isCurrent ? (
                    <span className="font-semibold text-foreground truncate max-w-[200px]">
                      {item.name}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectUnit(item.id)}
                      className="text-muted-foreground hover:text-primary hover:underline truncate max-w-[160px] cursor-pointer"
                    >
                      {item.shortName || item.name}
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        )}

        {isLoading ? (
          <BlockSkeleton blocks={4} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={refetch} />
        ) : !detail ? (
          <EmptyState
            title="Không tìm thấy đơn vị"
            description="Đơn vị tổ chức này có thể đã bị xóa hoặc bạn không còn quyền truy cập."
          />
        ) : (
          <>
            <Tabs
              activeTab={activeTab}
              onChange={(val) => setActiveTab(val as 'overview' | 'history')}
              tabs={[
                {
                  id: 'overview',
                  label: 'Tổng quan & Định biên',
                  icon: <Layers className="w-3.5 h-3.5" />,
                },
                {
                  id: 'history',
                  label: 'Lịch sử Cơ cấu',
                  icon: <History className="w-3.5 h-3.5" />,
                  count: detail.histories?.length || 0,
                },
              ]}
            />

            {activeTab === 'overview' ? (
              <div className="space-y-4">
                {/* BOD Mini Executive Snapshot */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-xl border border-border bg-muted/40 p-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Tổng NS nhánh
                    </div>
                    <div className="mt-1 text-xl font-black text-foreground tabular-nums">
                      {totalBranchHeadcount.toLocaleString('vi-VN')}
                    </div>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      Trực tiếp: {directHeadcount}
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-muted/40 p-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Đơn vị trực thuộc
                    </div>
                    <div className="mt-1 text-xl font-black text-foreground tabular-nums">
                      {detail.childCount}
                    </div>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      Tổng cấp dưới: {enrichedNode?.subtreeUnitCount ?? detail.childCount}
                    </div>
                  </div>

                  <div
                    className="rounded-xl border border-border bg-muted/40 p-3"
                    title={canViewPositions ? undefined : 'Định biên chức danh — theo phân quyền HRM'}
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Định biên chức danh
                    </div>
                    <div className="mt-1 text-xl font-black text-foreground tabular-nums">
                      {canViewPositions
                        ? `${positionSummary.totalOccupied}/${positionSummary.hasUnlimited ? '∞' : positionSummary.totalQuota || 0}`
                        : '—'}
                    </div>
                    {canViewPositions ? (
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        {positionSummary.fillPct != null
                          ? `Lấp đầy ${positionSummary.fillPct}% · ${positions.length} chức vụ`
                          : `${positions.length} chức vụ`}
                      </div>
                    ) : (
                      <span className="sr-only">Theo phân quyền HRM</span>
                    )}
                  </div>

                  <div
                    className="rounded-xl border border-border bg-muted/40 p-3"
                    title={`Cấp L${enrichedNode ? enrichedNode.level : 0}`}
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Trưởng đơn vị
                    </div>
                    <div className="mt-1 text-sm font-bold text-foreground truncate">
                      {detail.leaderName ? (
                        detail.leaderName
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          Chưa bổ nhiệm
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Thông tin định danh & quản trị */}
                <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className="text-xs font-bold uppercase tracking-wider text-muted-foreground"
                      title={`Thứ tự hiển thị: ${detail.sortOrder}`}
                    >
                      Hồ sơ Đơn vị tổ chức
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
                    <InfoRow label="Đơn vị cấp trên">
                      {detail.parentOrgUnitId && detail.parentOrgUnitName ? (
                        <button
                          type="button"
                          onClick={() => onSelectUnit(detail.parentOrgUnitId!)}
                          className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline dark:text-sky-400 cursor-pointer"
                        >
                          <GitBranch className="w-3.5 h-3.5" />
                          <span>{detail.parentOrgUnitName}</span>
                        </button>
                      ) : (
                        'Cấp cao nhất (Trực thuộc Pháp nhân)'
                      )}
                    </InfoRow>
                    <InfoRow label="Người phụ trách">
                      {detail.leaderName ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                          <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          {detail.leaderName}
                        </span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400 italic">
                          Chưa có trưởng đơn vị
                        </span>
                      )}
                    </InfoRow>
                    <InfoRow label="Đơn vị kinh doanh">
                      {detail.businessUnitName || 'Không gắn BU'}
                    </InfoRow>
                    <InfoRow label="Tên viết tắt">{detail.shortName || '—'}</InfoRow>
                    <InfoRow label="Hiệu lực từ">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                        {new Date(detail.effectiveFrom).toLocaleDateString('vi-VN')}
                        {detail.effectiveTo
                          ? ` → ${new Date(detail.effectiveTo).toLocaleDateString('vi-VN')}`
                          : ' (Hiện tại)'}
                      </span>
                    </InfoRow>
                    <InfoRow label="Ngày khởi tạo">
                      <span className="tabular-nums">
                        {formatUtcDateOnly(detail.createdAtUtc)}
                      </span>
                    </InfoRow>
                  </div>

                  {detail.description && (
                    <div className="pt-2.5 border-t border-border/80">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                        Chức năng & Nhiệm vụ
                      </div>
                      <p className="text-xs text-foreground/85 leading-relaxed whitespace-pre-line">
                        {detail.description}
                      </p>
                    </div>
                  )}
                </div>

                {/* Chức vụ & Định biên tại đơn vị */}
                {canViewPositions && (
                  <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Briefcase className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                        <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                          Chức vụ & Định biên tại đơn vị
                        </h3>
                        {positionSummary.overQuotaCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800">
                            <AlertTriangle className="w-3 h-3" />
                            {positionSummary.overQuotaCount} vượt định biên
                          </span>
                        )}
                      </div>
                      <Button variant="ghost" size="xs" asChild>
                        <Link to={positionsLink}>
                          <span>Thiết lập định biên</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </Button>
                    </div>

                    {isLoadingPositions ? (
                      <BlockSkeleton blocks={2} />
                    ) : isPositionsError ? (
                      <div className="text-xs text-muted-foreground">
                        Không tải được danh sách chức vụ tại đơn vị này.
                      </div>
                    ) : positions.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                        Chưa thiết lập danh mục chức vụ & định biên riêng cho đơn vị này.
                      </div>
                    ) : (
                      <div className="divide-y divide-border/80 rounded-lg border border-border overflow-hidden">
                        {positions.map((pos) => {
                          const quotaPct =
                            pos.headcountQuota && pos.headcountQuota > 0
                              ? Math.min(100, Math.round((pos.occupiedCount / pos.headcountQuota) * 100))
                              : null;

                          return (
                            <div
                              key={pos.id}
                              className="px-3 py-2.5 text-xs hover:bg-muted/40 transition-colors space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    {pos.isHead && (
                                      <span
                                        title="Chức vụ Trưởng đơn vị"
                                        className="shrink-0 inline-flex"
                                      >
                                        <Crown
                                          className="w-3.5 h-3.5 text-amber-500"
                                          aria-hidden="true"
                                        />
                                      </span>
                                    )}
                                    <span className="font-semibold text-foreground truncate">
                                      {pos.name}
                                    </span>
                                    <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                                      {pos.code}
                                    </span>
                                  </div>
                                  {pos.holderNames && (
                                    <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                                      Đang giữ: {pos.holderNames}
                                    </div>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                                  <span
                                    className={cn(
                                      'px-2 py-0.5 rounded font-semibold text-[11px] border',
                                      pos.isOverQuota
                                        ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                                        : pos.isFull
                                        ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                                    )}
                                  >
                                    {pos.occupiedCount}
                                    {pos.headcountQuota != null ? ` / ${pos.headcountQuota}` : ' / ∞'}
                                  </span>
                                </div>
                              </div>

                              {quotaPct !== null && (
                                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                  <div
                                    className={cn(
                                      'h-full rounded-full transition-all',
                                      pos.isOverQuota
                                        ? 'bg-rose-500'
                                        : pos.isFull
                                        ? 'bg-amber-500'
                                        : 'bg-emerald-500'
                                    )}
                                    style={{ width: `${Math.max(quotaPct > 0 ? 6 : 0, quotaPct)}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Các đơn vị trực thuộc cấp dưới */}
                <div className="rounded-xl border border-border bg-card p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Đơn vị trực thuộc cấp dưới ({directChildren.length})
                    </h3>
                    <Can permission="org.unit.manage">
                      {enrichedNode && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => onAddChild(enrichedNode)}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Thêm cấp con</span>
                        </Button>
                      )}
                    </Can>
                  </div>

                  {directChildren.length === 0 ? (
                    <div className="text-xs text-muted-foreground py-2">
                      Đơn vị đầu cuối (không có đơn vị con trực thuộc).
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {directChildren.map((child) => {
                        const childMeta =
                          ORG_UNIT_TYPE_META[child.orgUnitType] ?? ORG_UNIT_TYPE_META.Unit;
                        const childShare =
                          totalBranchHeadcount > 0
                            ? Math.round((child.subtreeEmployeeCount / totalBranchHeadcount) * 100)
                            : 0;

                        return (
                          <button
                            key={child.id}
                            type="button"
                            onClick={() => onSelectUnit(child.id)}
                            className="group flex flex-col gap-1.5 p-2.5 rounded-lg border border-border bg-muted/30 hover:border-primary/50 hover:bg-muted/60 text-left transition-all cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2 w-full">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-1 px-1.5 py-0.2 rounded border text-[10px] font-semibold shrink-0',
                                    childMeta.badgeClass
                                  )}
                                >
                                  <span
                                    className={cn('w-1.5 h-1.5 rounded-full', childMeta.dotClass)}
                                  />
                                  {childMeta.shortLabel}
                                </span>
                                <span className="font-mono text-[10px] font-semibold text-muted-foreground truncate">
                                  {child.code}
                                </span>
                              </div>
                              <ChevronRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-primary shrink-0 transition-colors" />
                            </div>

                            <div className="text-xs font-semibold text-foreground truncate w-full">
                              {child.name}
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground w-full">
                              <span className="truncate">
                                {child.leaderName || 'Chưa bổ nhiệm trưởng'}
                              </span>
                              <span className="font-semibold text-foreground tabular-nums shrink-0">
                                {child.subtreeEmployeeCount} NS
                              </span>
                            </div>

                            {totalBranchHeadcount > 0 && (
                              <div className="h-1 w-full rounded-full bg-muted overflow-hidden">
                                <div
                                  className={cn('h-full rounded-full', childMeta.barClass)}
                                  style={{
                                    width: `${child.subtreeEmployeeCount > 0 ? Math.max(5, childShare) : 0}%`,
                                  }}
                                />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : !detail.histories || detail.histories.length === 0 ? (
              <EmptyState
                icon={<History className="w-8 h-8" />}
                title="Chưa có lịch sử điều chuyển phân cấp"
                description="Mọi thay đổi đơn vị cấp trên, sáp nhập hoặc tái cơ cấu sẽ được lưu tự động tại đây."
              />
            ) : (
              <div className="relative border-l-2 border-border ml-3 space-y-3.5 py-1">
                {detail.histories.map((hist, idx) => {
                  const isLatest = idx === 0 && !hist.effectiveTo;
                  return (
                    <div key={hist.id} className="relative pl-5">
                      <span
                        className={cn(
                          'absolute -left-[7px] top-2 w-3 h-3 rounded-full border-2 border-card',
                          isLatest
                            ? 'bg-primary ring-2 ring-primary/25'
                            : 'bg-slate-400 dark:bg-slate-600'
                        )}
                      />
                      <div className="bg-muted/40 p-3 rounded-xl border border-border space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-foreground truncate">
                              {hist.parentOrgUnitName
                                ? `Trực thuộc: ${hist.parentOrgUnitName}`
                                : 'Cấp cao nhất (Trực thuộc Pháp nhân)'}
                            </span>
                            {isLatest && (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 text-[10px] font-semibold shrink-0">
                                Hiện tại
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-muted-foreground font-mono tabular-nums shrink-0">
                            {formatUtcDateOnly(hist.createdAtUtc)}
                          </span>
                        </div>

                        {hist.changeReason && (
                          <div className="text-muted-foreground">
                            Lý do:{' '}
                            <span className="font-medium text-foreground">{hist.changeReason}</span>
                          </div>
                        )}

                        <div className="text-[11px] text-muted-foreground pt-1.5 border-t border-border/70 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                          <span>Người thực hiện: {hist.actorUsername || 'Hệ thống'}</span>
                          <span>
                            Hiệu lực: {new Date(hist.effectiveFrom).toLocaleDateString('vi-VN')}
                            {hist.effectiveTo
                              ? ` → ${new Date(hist.effectiveTo).toLocaleDateString('vi-VN')}`
                              : ' (Hiện tại)'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </SideDrawer>
  );
};
