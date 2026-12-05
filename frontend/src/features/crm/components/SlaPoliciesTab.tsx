import React, { useMemo, useState } from 'react';
import { AlarmClock, Plus } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { getPriorityMeta } from '../crmHelpers';
import type { PriorityTier } from '../types';
import { buildPolicyMatrix, effectivePolicy, formatMinutesVi, formatWarnPercents, SLA_TIERS, type SlaPolicyRow } from '../slaHelpers';
import { useSlaPolicies } from '../slaHooks';
import { SlaPolicyDrawer, type SlaPolicyTarget } from './SlaPolicyDrawer';

const TierCell: React.FC<{ row: SlaPolicyRow; tier: PriorityTier; matrix: SlaPolicyRow[] }> = ({ row, tier, matrix }) => {
  const own = row.tiers[tier];
  const inherited = !row.isSystem && (!own || !own.isActive);
  const p = inherited ? effectivePolicy(matrix, null, tier) : own ?? effectivePolicy(matrix, null, tier);
  const reclaim = p.reclaimAfterMinutes != null ? `thu hồi +${formatMinutesVi(p.reclaimAfterMinutes)}` : 'không thu hồi';
  return (
    <div className="relative min-w-0 leading-tight py-0.5" title={`Cảnh báo ${formatWarnPercents(p.warnAtPercents)} · ${reclaim}`}>
      <div className="flex items-center gap-1.5 min-w-0">
        <span className={inherited ? 'text-[13px] tabular-nums text-slate-400 italic' : 'text-[13px] tabular-nums font-medium text-slate-800 dark:text-slate-100'}>
          {formatMinutesVi(p.firstResponseMinutes)}
        </span>
        {inherited && <span className="text-[10px] text-slate-400 whitespace-nowrap">{own && !own.isActive ? '(ghi đè tắt)' : '(mặc định)'}</span>}
      </div>
      {/* Ô kế thừa: cảnh báo / thu hồi lặp lại dòng mặc định hệ thống — chỉ giữ trong title (Rule 25 mục 6). */}
      {inherited ? (
        <span className="sr-only">
          {formatWarnPercents(p.warnAtPercents)} · {reclaim}
        </span>
      ) : (
        <div className="text-[11px] text-slate-500 truncate">
          {formatWarnPercents(p.warnAtPercents)} · {reclaim}
        </div>
      )}
    </div>
  );
};

/** Tab "Chính sách SLA" — lưới khối × Nóng / Ấm / Lạnh; dòng mặc định hệ thống luôn đứng đầu. */
export const SlaPoliciesTab: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const q = useSlaPolicies();
  const matrix = useMemo(() => buildPolicyMatrix(q.data ?? []), [q.data]);
  const [target, setTarget] = useState<SlaPolicyTarget | null>(null);

  const columns: Column<SlaPolicyRow>[] = [
    {
      key: 'bu',
      header: 'Khối',
      stickyLeft: true,
      minWidth: '220px',
      accessorFn: (r) => r.businessUnitName,
      render: (r) => (
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <span className="text-[13px] font-medium truncate" title={r.businessUnitName}>
            {r.businessUnitName}
          </span>
          {r.isSystem && <StatusBadge status="Default" label="Mặc định" tone="info" size="sm" />}
        </span>
      ),
    },
    ...SLA_TIERS.map(
      (t): Column<SlaPolicyRow> => ({
        key: t,
        header: (
          <span className="inline-flex items-center gap-1.5">
            <StatusBadge status={t} label={getPriorityMeta(t).label} tone={getPriorityMeta(t).tone} size="sm" />
          </span>
        ),
        minWidth: '200px',
        sortable: false,
        accessorFn: (r) => effectivePolicy(matrix, r.businessUnitId, t).firstResponseMinutes,
        filterType: 'number',
        render: (r) => <TierCell row={r} tier={t} matrix={matrix} />,
      })
    ),
    {
      key: 'overrides',
      header: 'Ghi đè',
      width: '120px',
      sortable: false,
      accessorFn: (r) => (r.isSystem ? 'Mặc định' : `${SLA_TIERS.filter((t) => r.tiers[t]?.isActive).length}/3`),
      render: (r) =>
        r.isSystem ? (
          <span className="text-[13px] text-slate-400" title="Toàn hệ thống">
            —<span className="sr-only">Toàn hệ thống</span>
          </span>
        ) : (
          <span className="text-[13px] tabular-nums">{SLA_TIERS.filter((t) => r.tiers[t]?.isActive).length}/3 mức</span>
        ),
    },
  ];

  return (
    <>
      <DataGrid<SlaPolicyRow>
        gridStorageKey="crm_sla_policies"
        columns={columns}
        data={matrix}
        rowKey={(r) => r.key}
        isLoading={q.isLoading}
        isError={q.isError}
        error={q.error}
        onRetry={() => void q.refetch()}
        errorTitle="Không tải được chính sách SLA"
        pageSize={50}
        defaultRowHeight="normal"
        onRowClick={(r) => setTarget({ mode: 'edit', businessUnitId: r.businessUnitId })}
        activeRowKey={target?.mode === 'edit' ? target.businessUnitId ?? 'default' : null}
        toolbarExtraRight={
          canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setTarget({ mode: 'new' })} title="Thêm chính sách riêng cho một khối" aria-label="Thêm chính sách riêng cho một khối">
              <span className="hidden sm:inline">Thêm cho khối</span>
            </Button>
          ) : undefined
        }
        emptyIcon={<AlarmClock className="w-6 h-6" />}
        emptyTitle="Chưa có chính sách SLA"
        emptyDescription="Hệ thống dùng mặc định Nóng 15 phút · Ấm 2 giờ · Lạnh 24 giờ làm việc."
      />
      <SlaPolicyDrawer
        target={target}
        canEdit={canManage}
        onClose={() => setTarget(null)}
        onSaved={(bu) => setTarget({ mode: 'edit', businessUnitId: bu })}
      />
    </>
  );
};
