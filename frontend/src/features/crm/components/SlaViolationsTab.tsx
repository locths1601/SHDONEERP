import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShieldAlert, X } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { Button } from '@/components/common/Button';
import { DatePicker } from '@/components/common/DatePicker';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { cn } from '@/lib/utils';
import { breachRateTone, buildViolationRows, defaultViolationRange, formatMinutesVi, violationTotals, type ViolationRowView } from '../slaHelpers';
import { useSlaViolations } from '../slaHooks';
import { BusinessUnitSelect } from './CrmUi';

const BAR: Record<string, string> = { danger: 'bg-rose-500', warning: 'bg-amber-500', success: 'bg-emerald-500', neutral: 'bg-slate-300' };
const fmtRate = (r: number | null) => (r == null ? '—' : `${r.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`);

/** Tab "Báo cáo vi phạm" — theo tư vấn viên trong khoảng ngày (mặc định 7 ngày gần nhất); bộ lọc giữ trên URL (?vbu, ?vf, ?vt). */
export const SlaViolationsTab: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const def = useMemo(() => defaultViolationRange(), []);
  const query = {
    businessUnitId: params.get('vbu') || null,
    fromDate: params.get('vf') ?? def.fromDate,
    toDate: params.get('vt') ?? def.toDate,
  };
  const rangeError = query.fromDate && query.toDate && query.fromDate > query.toDate ? 'Từ ngày phải trước đến ngày' : null;
  const q = useSlaViolations(query, !rangeError);
  const rows = useMemo(() => buildViolationRows(q.data ?? []), [q.data]);
  const totals = useMemo(() => violationTotals(q.data ?? []), [q.data]);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v !== null ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };
  const isDefault = !query.businessUnitId && query.fromDate === def.fromDate && query.toDate === def.toDate;
  const reset = () => update({ vbu: null, vf: null, vt: null });

  const columns: Column<ViolationRowView>[] = [
    {
      key: 'name',
      header: 'Tư vấn viên',
      stickyLeft: true,
      minWidth: '220px',
      accessorFn: (r) => r.fullName ?? '',
      render: (r) => <EmployeeNameTag name={r.fullName || 'Người dùng'} userId={r.userId} />,
    },
    {
      key: 'assigned',
      header: 'Được giao',
      width: '110px',
      align: 'right',
      filterType: 'number',
      accessorFn: (r) => r.assignedCount,
      render: (r) => <span className="tabular-nums text-[13px]">{r.assignedCount.toLocaleString('vi-VN')}</span>,
    },
    {
      key: 'breached',
      header: 'Vi phạm',
      width: '100px',
      align: 'right',
      filterType: 'number',
      accessorFn: (r) => r.breachedCount,
      render: (r) => (
        <span className={cn('tabular-nums text-[13px]', r.breachedCount > 0 && 'font-semibold text-rose-700 dark:text-rose-300')}>{r.breachedCount.toLocaleString('vi-VN')}</span>
      ),
    },
    {
      key: 'rate',
      header: 'Tỷ lệ vi phạm',
      minWidth: '180px',
      align: 'right',
      filterType: 'number',
      accessorFn: (r) => r.breachRate ?? 0,
      render: (r) => {
        const tone = breachRateTone(r.breachRate);
        return (
          <span className="flex items-center justify-end gap-2 min-w-0">
            <span className="h-1.5 w-16 shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" aria-hidden>
              <span className={cn('block h-full rounded-full', BAR[tone])} style={{ width: `${Math.min(100, r.breachRate ?? 0)}%` }} />
            </span>
            <StatusBadge status={tone} label={fmtRate(r.breachRate)} tone={tone} size="sm" />
          </span>
        );
      },
    },
    {
      key: 'reclaimed',
      header: 'Bị thu hồi',
      width: '110px',
      align: 'right',
      filterType: 'number',
      accessorFn: (r) => r.reclaimedCount,
      render: (r) => <span className="tabular-nums text-[13px]">{r.reclaimedCount.toLocaleString('vi-VN')}</span>,
    },
    {
      key: 'avg',
      header: 'TB phản hồi đầu',
      width: '150px',
      align: 'right',
      filterType: 'number',
      accessorFn: (r) => r.avgFirstResponseMinutes ?? null,
      render: (r) => (
        <span className="tabular-nums text-[13px]" title="Trung bình phút làm việc từ lúc giao tới lần liên hệ đầu">
          {formatMinutesVi(r.avgFirstResponseMinutes)}
        </span>
      ),
    },
  ];

  const filters = (
    <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
      <BusinessUnitSelect
        ariaLabel="Lọc theo khối"
        size="sm"
        value={query.businessUnitId}
        onChange={(v) => update({ vbu: v || null })}
        isClearable
        placeholder="Mọi khối"
        containerClassName="w-40 lg:w-52 shrink-0"
      />
      <DatePicker size="sm" value={query.fromDate} onChange={(v) => update({ vf: v || '' })} placeholder="Từ ngày" containerClassName="w-32 sm:w-36 shrink-0" />
      <DatePicker size="sm" value={query.toDate} onChange={(v) => update({ vt: v || '' })} placeholder="Đến ngày" containerClassName="w-32 sm:w-36 shrink-0" />
      {rangeError && <span className="text-xs text-rose-600 dark:text-rose-400 whitespace-nowrap shrink-0">{rangeError}</span>}
      {!isDefault && (
        <Button size="sm" variant="ghost" icon={X} onClick={reset} className="shrink-0" title="Về 7 ngày gần nhất, mọi khối" aria-label="Đặt lại bộ lọc">
          <span className="hidden xl:inline">Đặt lại</span>
        </Button>
      )}
    </div>
  );

  const summary = q.data ? (
    <span className="hidden md:inline text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0" aria-live="polite">
      {totals.breached.toLocaleString('vi-VN')}/{totals.assigned.toLocaleString('vi-VN')} vi phạm · {fmtRate(totals.rate)}
    </span>
  ) : undefined;

  return (
    <DataGrid<ViolationRowView>
      gridStorageKey="crm_sla_violations"
      columns={columns}
      data={rows}
      rowKey={(r) => r.userId}
      isLoading={q.isLoading && !rangeError}
      isError={q.isError}
      error={q.error}
      onRetry={() => void q.refetch()}
      errorTitle="Không tải được báo cáo vi phạm"
      pageSize={50}
      defaultRowHeight="normal"
      toolbarExtraLeft={filters}
      toolbarExtraRight={summary}
      emptyIcon={<ShieldAlert className="w-6 h-6" />}
      emptyTitle={rangeError ? 'Khoảng ngày không hợp lệ' : 'Không có lead được giao trong khoảng này'}
      emptyDescription={rangeError ? 'Chọn lại từ ngày / đến ngày.' : 'Báo cáo đếm lead được giao, số vi phạm SLA và số lần bị thu hồi theo từng tư vấn viên.'}
      emptyAction={
        !isDefault ? (
          <Button size="sm" variant="outline" onClick={reset}>
            Về 7 ngày gần nhất
          </Button>
        ) : undefined
      }
    />
  );
};
