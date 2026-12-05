import React, { useEffect, useMemo, useState } from 'react';
import { Cpu, ListRestart, RefreshCw } from 'lucide-react';
import { Button, Can, CustomSelect, FilterChip, InlineFilterChips } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { StatusBadge } from '@/components/common/StatusBadge';
import type { LegalEntityLookupDto } from '@/features/organization/types';
import { ALL_SCOPES, formatDateVi, formatNumberVi } from '../../shared';
import { CALC_RUN_STATUS_LABELS, CALC_RUN_STATUS_TONE, CALC_TRIGGER_LABELS, TA_TIMECARD_MANAGE_PERMISSION } from '../constants';
import { useCalcRuns } from '../hooks/useTaTimecard';
import type { TaCalcRunListItem, TaCalcRunQuery, TaCalcRunStatus, TaCalcTrigger } from '../types';
import { describeRunError, describeRunScope, formatRunDuration } from '../utils/calcRuns';
import { formatUtcDateTimeVi } from '../utils/timecardDetail';
import { StartCalcRunDrawer } from './StartCalcRunDrawer';

const PAGE_SIZES = [25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;
const STATUSES = Object.keys(CALC_RUN_STATUS_LABELS) as TaCalcRunStatus[];
const TRIGGERS = Object.keys(CALC_TRIGGER_LABELS) as TaCalcTrigger[];
const STATUS_OPTIONS = [{ value: ALL_SCOPES, label: 'Mọi trạng thái' }, ...STATUSES.map((s) => ({ value: s, label: CALC_RUN_STATUS_LABELS[s] }))];
const TRIGGER_OPTIONS = [{ value: ALL_SCOPES, label: 'Mọi nguồn' }, ...TRIGGERS.map((t) => ({ value: t, label: CALC_TRIGGER_LABELS[t] }))];

const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-xs text-slate-400 dark:text-slate-500">{children}</span>;

export function CalcRunStatusBadge({ status }: { status: TaCalcRunStatus }) {
  return <StatusBadge status={status} label={CALC_RUN_STATUS_LABELS[status] ?? status} tone={CALC_RUN_STATUS_TONE[status] ?? 'neutral'} size="sm" />;
}

interface Props {
  params: URLSearchParams;
  updateParams: (patch: Record<string, string | null>) => void;
  legalEntities: LegalEntityLookupDto[];
}

/**
 * Danh sách lần tính công (T17): đang chờ / đang chạy / thành công / thất bại, phạm vi, số nhân viên và ngày công đã lưu, thời gian
 * và lỗi. Còn lần chạy chưa xong thì tự làm mới mỗi 3 giây. Bộ lọc trên URL: `le`, `st`, `tr`, `page`, `size`.
 */
export const CalcRunsView: React.FC<Props> = ({ params, updateParams, legalEntities }) => {
  const legalEntityId = params.get('le') || undefined;
  const rawStatus = params.get('st') as TaCalcRunStatus | null;
  const status = rawStatus && STATUSES.includes(rawStatus) ? rawStatus : undefined;
  const rawTrigger = params.get('tr') as TaCalcTrigger | null;
  const trigger = rawTrigger && TRIGGERS.includes(rawTrigger) ? rawTrigger : undefined;
  const pageNumber = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const rawSize = Number(params.get('size'));
  const pageSize = PAGE_SIZES.includes(rawSize) ? rawSize : DEFAULT_PAGE_SIZE;

  const query = useMemo<TaCalcRunQuery>(
    () => ({ legalEntityId, status, trigger, pageNumber, pageSize }),
    [legalEntityId, status, trigger, pageNumber, pageSize]
  );
  const { data, isLoading, isFetching, isError, error, refetch, isPlaceholderData } = useCalcRuns(query);
  const items = data?.items ?? [];

  useEffect(() => {
    if (data && !isPlaceholderData && data.items.length === 0 && data.totalItems > 0 && pageNumber > 1) updateParams({ page: null });
  }, [data, isPlaceholderData, pageNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  const legalEntityName = legalEntityId ? legalEntities.find((le) => le.id === legalEntityId)?.name ?? 'đã chọn' : null;
  const hasFilter = Boolean(legalEntityId || status || trigger);
  const clearAll = () => updateParams({ le: null, st: null, tr: null, page: null });
  const legalEntityOptions = useMemo(
    () => [{ value: ALL_SCOPES, label: 'Mọi pháp nhân' }, ...legalEntities.map((le) => ({ value: le.id, label: le.name }))],
    [legalEntities]
  );
  const [starting, setStarting] = useState(false);
  const openStart = () => setStarting(true);

  const columns: Column<TaCalcRunListItem>[] = [
    {
      key: 'createdAt',
      header: 'Yêu cầu lúc',
      width: '140px',
      sortable: false,
      accessorFn: (r) => formatUtcDateTimeVi(r.createdAtUtc),
      render: (r) => <span className="whitespace-nowrap text-xs tabular-nums text-slate-700 dark:text-slate-200">{formatUtcDateTimeVi(r.createdAtUtc)}</span>,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '120px',
      sortable: false,
      accessorFn: (r) => CALC_RUN_STATUS_LABELS[r.status] ?? r.status,
      render: (r) => (
        <span data-testid={`ta-calc-run-status-${r.id}`}>
          <CalcRunStatusBadge status={r.status} />
        </span>
      ),
    },
    {
      key: 'scope',
      header: 'Phạm vi',
      minWidth: '220px',
      sortable: false,
      accessorFn: (r) => `${r.legalEntityName ?? ''} ${describeRunScope(r)}`,
      render: (r) => (
        <span className="block min-w-0" title={`${r.legalEntityName ?? ''} · ${describeRunScope(r)}`}>
          <span className="block truncate text-sm text-slate-800 dark:text-slate-100">{describeRunScope(r)}</span>
          <span className="block truncate text-2xs text-slate-500 dark:text-slate-400">{r.legalEntityName}</span>
        </span>
      ),
    },
    {
      key: 'range',
      header: 'Khoảng ngày',
      width: '170px',
      sortable: false,
      accessorFn: (r) => `${formatDateVi(r.fromDate)} – ${formatDateVi(r.toDate)}`,
      render: (r) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-slate-700 dark:text-slate-200">
          {formatDateVi(r.fromDate)} – {formatDateVi(r.toDate)}
        </span>
      ),
    },
    {
      key: 'progress',
      header: 'Đã tính',
      width: '150px',
      sortable: false,
      accessorFn: (r) => `${r.employeeCount} ${r.dayRowCount}`,
      render: (r) =>
        r.status === 'Queued' ? (
          <Muted>—</Muted>
        ) : (
          <span data-testid={`ta-calc-run-progress-${r.id}`} className="block text-xs tabular-nums text-slate-700 dark:text-slate-200">
            {formatNumberVi(r.employeeCount)} NV · {formatNumberVi(r.dayRowCount)} ngày
          </span>
        ),
    },
    {
      key: 'duration',
      header: 'Thời gian',
      width: '110px',
      sortable: false,
      accessorFn: (r) => formatRunDuration(r.durationMs),
      render: (r) => (r.durationMs === null ? <Muted>—</Muted> : <span className="whitespace-nowrap text-xs tabular-nums">{formatRunDuration(r.durationMs)}</span>),
    },
    {
      key: 'trigger',
      header: 'Nguồn',
      width: '170px',
      sortable: false,
      accessorFn: (r) => CALC_TRIGGER_LABELS[r.trigger] ?? r.trigger,
      render: (r) => (
        <span className="block min-w-0" title={r.requestedByName ?? 'Tài khoản dịch vụ tính công'}>
          <span className="block truncate text-xs text-slate-700 dark:text-slate-200">{CALC_TRIGGER_LABELS[r.trigger] ?? r.trigger}</span>
          <span className="block truncate text-2xs text-slate-500 dark:text-slate-400">{r.requestedByName ?? 'Hệ thống'}</span>
        </span>
      ),
    },
    {
      key: 'error',
      header: 'Lỗi',
      minWidth: '240px',
      sortable: false,
      accessorFn: (r) => describeRunError(r)?.message ?? '',
      render: (r) => {
        const e = describeRunError(r);
        if (!e) return <Muted>—</Muted>;
        return (
          <span data-testid={`ta-calc-run-error-${r.id}`} className="block min-w-0" title={[e.message, e.batch].filter(Boolean).join('\n')}>
            <span className="block truncate text-xs text-rose-700 dark:text-rose-300">{e.message}</span>
            {e.batch && <span className="block truncate text-2xs text-slate-500 dark:text-slate-400">{e.batch}</span>}
          </span>
        );
      },
    },
  ];

  return (
    <>
      <DataGrid
        columns={columns}
        data={items}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={() => refetch()}
        errorTitle="Không tải được danh sách lần tính công"
        density="compact"
        stickyHeader
        gridStorageKey="ta-calc-run-list"
        page={pageNumber}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZES}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages}
        onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : null })}
        onPageSizeChange={(s) => updateParams({ size: s === DEFAULT_PAGE_SIZE ? null : String(s), page: null })}
        toolbarExtraLeft={
          <>
            <div className="w-36 shrink-0 xl:w-56">
              <CustomSelect
                options={legalEntityOptions}
                value={legalEntityId ?? ALL_SCOPES}
                onChange={(next) => updateParams({ le: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                searchable={legalEntities.length > 8}
                size="sm"
                ariaLabel="Lọc theo pháp nhân"
                title="Lọc theo pháp nhân"
              />
            </div>
            <div className="w-36 shrink-0">
              <CustomSelect
                options={STATUS_OPTIONS}
                value={status ?? ALL_SCOPES}
                onChange={(next) => updateParams({ st: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo trạng thái lần chạy"
                title="Lọc theo trạng thái lần chạy"
              />
            </div>
            <div className="w-36 shrink-0">
              <CustomSelect
                options={TRIGGER_OPTIONS}
                value={trigger ?? ALL_SCOPES}
                onChange={(next) => updateParams({ tr: next && next !== ALL_SCOPES ? next : null, page: null })}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo nguồn kích hoạt"
                title="Lọc theo nguồn kích hoạt"
              />
            </div>
            {hasFilter && (
              <InlineFilterChips onClearAll={clearAll} className="min-w-[96px]">
                {legalEntityName && <FilterChip label={`Pháp nhân: ${legalEntityName}`} onRemove={() => updateParams({ le: null, page: null })} />}
                {status && <FilterChip label={`Trạng thái: ${CALC_RUN_STATUS_LABELS[status]}`} onRemove={() => updateParams({ st: null, page: null })} />}
                {trigger && <FilterChip label={`Nguồn: ${CALC_TRIGGER_LABELS[trigger]}`} onRemove={() => updateParams({ tr: null, page: null })} />}
              </InlineFilterChips>
            )}
          </>
        }
        toolbarExtraRight={
          <>
            <Button variant="outline" size="sm" className="w-8 shrink-0 px-0" title="Làm mới danh sách lần tính" aria-label="Làm mới danh sách lần tính" onClick={() => refetch()}>
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
            <Can permission={TA_TIMECARD_MANAGE_PERMISSION}>
              <Button size="sm" className="shrink-0" title="Tính lại bảng công nền" aria-label="Tính lại" onClick={openStart}>
                <ListRestart className="h-3.5 w-3.5 sm:mr-1.5" />
                <span className="hidden sm:inline">Tính lại</span>
              </Button>
            </Can>
          </>
        }
        emptyIcon={<Cpu className="h-6 w-6" />}
        emptyTitle={hasFilter ? 'Không có lần tính nào khớp bộ lọc' : 'Chưa có lần tính công nào'}
        emptyDescription={
          hasFilter
            ? 'Thử bỏ bớt bộ lọc.'
            : 'Mỗi lần HR tính lại, chạy đêm hoặc log / đơn thay đổi đều được ghi ở đây — trong các pháp nhân bạn được tính lại bảng công.'
        }
        emptyAction={
          hasFilter ? (
            <Button size="sm" variant="outline" onClick={clearAll}>
              Xoá bộ lọc
            </Button>
          ) : (
            <Button size="sm" onClick={openStart}>
              <ListRestart className="mr-1.5 h-4 w-4" /> Tính lại bảng công
            </Button>
          )
        }
      />

      <StartCalcRunDrawer
        isOpen={starting}
        onClose={() => setStarting(false)}
        legalEntities={legalEntities}
        defaultLegalEntityId={legalEntityId}
      />
    </>
  );
};
