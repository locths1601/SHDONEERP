import React from 'react';
import {
  AlertTriangle,
  Building2,
  GitBranch,
  Layers,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { StatCard } from '@/components/common';
import { cn } from '@/lib/utils';
import type { OrgUnitType } from '@/types/organization';
import {
  ORG_UNIT_TYPE_META,
  type BodHighlightFilter,
  type OrgChartExecutiveMetrics,
} from './orgChartUtils';

interface OrgChartExecutiveKpisProps {
  metrics: OrgChartExecutiveMetrics;
  activeFilter: BodHighlightFilter;
  onFilterChange: (next: BodHighlightFilter) => void;
  focusedRootId: string | null;
  onFocusBranch: (rootId: string) => void;
}

const BRANCH_BAR_PALETTE = [
  'bg-indigo-500 dark:bg-indigo-400',
  'bg-blue-500 dark:bg-sky-400',
  'bg-teal-500 dark:bg-teal-400',
  'bg-amber-500 dark:bg-amber-400',
  'bg-violet-500 dark:bg-violet-400',
  'bg-emerald-500 dark:bg-emerald-400',
  'bg-rose-500 dark:bg-rose-400',
];

const TYPE_FILTER_KEYS: OrgUnitType[] = ['Division', 'Department', 'Section', 'Team', 'Unit'];

export const OrgChartExecutiveKpis: React.FC<OrgChartExecutiveKpisProps> = ({
  metrics,
  activeFilter,
  onFilterChange,
  focusedRootId,
  onFocusBranch,
}) => {
  const toggleFilter = (target: BodHighlightFilter) => {
    onFilterChange(activeFilter === target ? 'all' : target);
  };

  const hasMissingLeader = metrics.missingLeaderCount > 0;
  const hasEmptyUnits = metrics.emptyUnitCount > 0;
  const activeTypes = TYPE_FILTER_KEYS.filter((t) => (metrics.byType[t] ?? 0) > 0);

  return (
    <div className="rounded-xl border border-border bg-card p-3 shadow-2xs space-y-2.5 short:p-2.5">
      {/* Row 1: 5 BOD StatCards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2.5">
        <StatCard
          label="Đơn vị đang hoạt động"
          value={`${metrics.activeUnits}`}
          icon={<Building2 className="w-4 h-4" />}
          color="blue"
          badgeText={metrics.inactiveUnits > 0 ? `+${metrics.inactiveUnits} ngừng` : undefined}
          title={`Khối: ${metrics.byType.Division} · Phòng: ${metrics.byType.Department} · Bộ phận: ${metrics.byType.Section} · Team: ${metrics.byType.Team}`}
          onClick={() => onFilterChange('all')}
          className={cn(
            activeFilter === 'all' && 'ring-1 ring-blue-500/30 border-blue-400/70'
          )}
        />

        <StatCard
          label="Tổng nhân sự biên chế"
          value={`${metrics.totalHeadcount.toLocaleString('vi-VN')} NS`}
          icon={<Users className="w-4 h-4" />}
          color="green"
          title="Tổng nhân sự đang công tác chính trên toàn cây đơn vị đang hiển thị"
        />

        <StatCard
          label="Tầng quản lý & Span TB"
          value={`${metrics.maxDepth} tầng · ${metrics.avgSpanOfControl}`}
          icon={<GitBranch className="w-4 h-4" />}
          color="purple"
          title={`Chiều sâu tối đa ${metrics.maxDepth} cấp; trung bình mỗi đơn vị quản lý ${metrics.avgSpanOfControl} đơn vị trực thuộc (${metrics.managersWithDirectReports} đơn vị có cấp con)`}
        />

        <StatCard
          label="Lấp đầy Trưởng đơn vị"
          value={`${metrics.leaderCoveragePct}%`}
          icon={
            hasMissingLeader ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <UserCheck className="w-4 h-4" />
            )
          }
          color={hasMissingLeader ? 'orange' : 'green'}
          badgeText={hasMissingLeader ? `${metrics.missingLeaderCount} thiếu` : 'Đủ 100%'}
          isWarning={false}
          title="Nhấn để lọc / tô sáng các đơn vị đang hoạt động nhưng chưa bổ nhiệm Trưởng đơn vị"
          onClick={() => toggleFilter('missing_leader')}
          className={cn(
            activeFilter === 'missing_leader' &&
              'ring-2 ring-amber-500/50 border-amber-500 bg-amber-50/40 dark:bg-amber-950/30'
          )}
        />

        <StatCard
          label="Đơn vị chưa có nhân sự"
          value={`${metrics.emptyUnitCount}`}
          icon={<UserX className="w-4 h-4" />}
          color={hasEmptyUnits ? 'red' : 'gray'}
          isZeroMuted={!hasEmptyUnits}
          badgeText={hasEmptyUnits ? 'Cần rà soát' : undefined}
          title="Nhấn để lọc các đơn vị đang hoạt động có tổng nhân sự toàn nhánh bằng 0"
          onClick={() => toggleFilter('empty_unit')}
          className={cn(
            'col-span-2 md:col-span-1',
            activeFilter === 'empty_unit' &&
              'ring-2 ring-rose-500/50 border-rose-500 bg-rose-50/40 dark:bg-rose-950/30'
          )}
        />
      </div>

      {/* Row 2: Visual Proportional Distribution Bar + Quick Branch Focus + Type Breakdown */}
      {(metrics.rootShares.length > 0 || activeTypes.length > 0) && (
        <div className="pt-2 border-t border-border/80 space-y-2">
          {/* Proportional Headcount Bar across Root Branches */}
          {metrics.rootShares.length > 1 && metrics.totalHeadcount > 0 && (
            <div className="flex h-2 w-full rounded-full overflow-hidden bg-muted gap-0.5">
              {metrics.rootShares.map((root, idx) => {
                if (root.subtreeEmployeeCount <= 0) return null;
                const widthPct = Math.max(
                  2,
                  (root.subtreeEmployeeCount / metrics.totalHeadcount) * 100
                );
                const barColor = BRANCH_BAR_PALETTE[idx % BRANCH_BAR_PALETTE.length];
                const isFocused = focusedRootId === root.id;
                return (
                  <button
                    key={root.id}
                    type="button"
                    onClick={() => onFocusBranch(root.id)}
                    style={{ width: `${widthPct}%` }}
                    title={`${root.name}: ${root.subtreeEmployeeCount} NS (${root.sharePct}%) — nhấn để tập trung nhánh`}
                    aria-label={`Tập trung nhánh ${root.name} (${root.sharePct}%)`}
                    className={cn(
                      'h-full transition-opacity cursor-pointer',
                      barColor,
                      focusedRootId && !isFocused ? 'opacity-35 hover:opacity-80' : 'hover:opacity-90'
                    )}
                  />
                );
              })}
            </div>
          )}

          {/* Branch chips (left) + Quick Type Breakdown Filter Pills (right) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {metrics.rootShares.length > 0 && (
              <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto py-0.5">
                <div className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground shrink-0 pr-1">
                  <Layers className="w-3.5 h-3.5" />
                  <span>Nhánh gốc:</span>
                </div>
                {metrics.rootShares.map((root, idx) => {
                  const dotColor = BRANCH_BAR_PALETTE[idx % BRANCH_BAR_PALETTE.length];
                  const isFocused = focusedRootId === root.id;
                  return (
                    <button
                      key={root.id}
                      type="button"
                      onClick={() => onFocusBranch(root.id)}
                      title={`Nhấn để tập trung xem riêng nhánh ${root.name} (${root.subtreeEmployeeCount} NS, ${root.subtreeUnitCount} đơn vị)`}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs shrink-0 transition-colors cursor-pointer',
                        isFocused
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-muted/50 hover:bg-muted border-border text-foreground'
                      )}
                    >
                      <span
                        className={cn(
                          'w-2 h-2 rounded-full shrink-0',
                          isFocused ? 'bg-white' : dotColor
                        )}
                        aria-hidden="true"
                      />
                      <span className="font-medium max-w-[150px] truncate">
                        {root.shortName || root.name}
                      </span>
                      <span
                        className={cn(
                          'font-bold tabular-nums text-[11px]',
                          isFocused ? 'text-primary-foreground/95' : 'text-foreground'
                        )}
                      >
                        {root.subtreeEmployeeCount}
                      </span>
                      <span
                        className={cn(
                          'tabular-nums text-[10px]',
                          isFocused ? 'text-primary-foreground/80' : 'text-muted-foreground'
                        )}
                      >
                        ({root.sharePct}%)
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Quick 1-click Type Filter Chips */}
            {activeTypes.length > 0 && (
              <div className="hidden xl:flex items-center gap-1 shrink-0 pl-2 border-l border-border">
                {activeTypes.map((type) => {
                  const meta = ORG_UNIT_TYPE_META[type];
                  const isSelected = activeFilter === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => toggleFilter(type)}
                      title={`Lọc theo loại hình: ${meta.label}`}
                      className={cn(
                        'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer tabular-nums',
                        isSelected
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                          : 'bg-card hover:bg-muted border-border text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <span
                        className={cn(
                          'w-1.5 h-1.5 rounded-full',
                          isSelected ? 'bg-current' : meta.dotClass
                        )}
                      />
                      <span>{meta.shortLabel}</span>
                      <span className="font-bold">{metrics.byType[type]}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
