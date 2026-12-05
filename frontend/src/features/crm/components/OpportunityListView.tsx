import React, { useMemo } from 'react';
import { Target } from 'lucide-react';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import type { DataGridGroupOption } from '@/components/common/datagrid/types';
import { StatusBadge } from '@/components/common/StatusBadge';
import { cn } from '@/lib/utils';
import { formatDateTimeVi, formatDateVi } from '../crmHelpers';
import { formatMoneyVi } from '../opportunityHelpers';
import { getStageCategoryMeta } from '../pipelineHelpers';
import type { PagedResult } from '../types';
import {
  CUSTOM_FIELD_PREFIX,
  OPPORTUNITY_GROUP_BYS,
  OPPORTUNITY_GROUP_LABELS,
  opportunityGroupOf,
  resolveVisibleColumns,
  toggleSort,
} from '../viewHelpers';
import type { CrmListFieldOptionDto, CrmOpportunityRowDto, CrmViewConfig, OpportunityGroupBy, OpportunityViewFilters } from '../viewTypes';
import { PriorityBadge } from './CrmUi';
import { DaysInStageBadge, OverriddenBadge, OwnerAvatar } from './OpportunityBoardCard';

export const OPPORTUNITY_PAGE_SIZE = 50;

/** Cột server sắp xếp được (key cột = giá trị sortBy). */
const SERVER_SORTABLE = new Set(['OpportunityCode', 'StudentName', 'EstimatedValue', 'StageEnteredAt', 'IntakeStart', 'CreatedAt', 'ExpectedClosingDate']);

const GROUP_OPTIONS: DataGridGroupOption[] = OPPORTUNITY_GROUP_BYS.map((g) => ({
  key: g,
  label: OPPORTUNITY_GROUP_LABELS[g],
  getGroupKey: (r: CrmOpportunityRowDto) => opportunityGroupOf(r, g).key,
  getGroupLabel: (r: CrmOpportunityRowDto) => opportunityGroupOf(r, g).label,
}));

const Dash = () => <span className="text-slate-400">—</span>;

const staticColumns = (): Column<CrmOpportunityRowDto>[] => [
  {
    key: 'OpportunityCode',
    header: 'Mã',
    stickyLeft: true,
    width: '130px',
    hideable: false,
    accessorFn: (r) => r.opportunityCode,
    render: (r) => (
      <div className="min-w-0 leading-tight">
        <div className="text-[13px] font-medium tabular-nums text-blue-700 dark:text-sky-300 truncate">{r.opportunityCode}</div>
        {r.gateOverridden && <div className="mt-0.5"><OverriddenBadge /></div>}
      </div>
    ),
  },
  {
    key: 'StudentName',
    header: 'Học sinh',
    minWidth: '200px',
    accessorFn: (r) => r.studentName,
    render: (r) => (
      <div className="min-w-0 leading-tight">
        <div className="text-[13px] font-medium text-slate-800 dark:text-slate-100 truncate" title={r.studentName}>
          {r.studentName}
        </div>
        {r.leadCode && <div className="text-[11px] text-slate-500 tabular-nums">{r.leadCode}</div>}
      </div>
    ),
  },
  {
    key: 'Pipeline',
    header: 'Pipeline',
    minWidth: '160px',
    sortable: false,
    accessorFn: (r) => r.pipelineName ?? r.pipelineCode ?? '',
    render: (r) => (
      <span className="text-[13px] truncate" title={r.pipelineName ?? ''}>
        {r.pipelineName ?? r.pipelineCode ?? '—'} <span className="text-[11px] text-slate-500 tabular-nums">v{r.pipelineVersionNo}</span>
      </span>
    ),
  },
  {
    key: 'Stage',
    header: 'Giai đoạn',
    minWidth: '160px',
    sortable: false,
    accessorFn: (r) => r.stageName ?? r.stageCode,
    render: (r) => <StatusBadge status={r.stageCode} label={r.stageName ?? r.stageCode} tone={getStageCategoryMeta(r.stageCategory).tone} size="sm" />,
  },
  {
    key: 'Priority',
    header: 'Ưu tiên',
    width: '96px',
    sortable: false,
    hidden: true,
    accessorFn: (r) => r.priorityTier ?? '',
    render: (r) => (r.priorityTier ? <PriorityBadge tier={r.priorityTier} /> : <Dash />),
  },
  {
    key: 'AssignedTo',
    header: 'Người phụ trách',
    minWidth: '170px',
    sortable: false,
    accessorFn: (r) => r.assignedToName ?? 'Chưa giao',
    render: (r) => (
      <span className="inline-flex items-center gap-1.5 min-w-0 text-[13px]">
        <OwnerAvatar name={r.assignedToName} />
        <span className="truncate" title={r.assignedToName ?? ''}>
          {r.assignedToName ?? 'Chưa giao'}
        </span>
      </span>
    ),
  },
  {
    key: 'Program',
    header: 'Chương trình',
    minWidth: '160px',
    sortable: false,
    hidden: true,
    accessorFn: (r) => r.programName ?? '',
    render: (r) => (r.programName ? <span className="text-[13px] truncate">{r.programName}</span> : <Dash />),
  },
  {
    key: 'Intake',
    header: 'Kỳ nhập học',
    minWidth: '160px',
    sortable: false,
    accessorFn: (r) => r.intakeName ?? '',
    render: (r) =>
      r.intakeName ? (
        <div className="min-w-0 leading-tight">
          <div className="text-[13px] truncate" title={r.intakeName}>
            {r.intakeName}
          </div>
          {r.intakeStartDate && <div className="text-[11px] text-slate-500 tabular-nums">Khai giảng {formatDateVi(r.intakeStartDate)}</div>}
        </div>
      ) : (
        <Dash />
      ),
  },
  {
    key: 'IntakeStart',
    header: 'Khai giảng',
    width: '110px',
    hidden: true,
    accessorFn: (r) => formatDateVi(r.intakeStartDate, ''),
    render: (r) => <span className="tabular-nums text-[13px]">{formatDateVi(r.intakeStartDate)}</span>,
  },
  {
    key: 'EstimatedValue',
    header: 'Giá trị',
    width: '140px',
    align: 'right',
    filterType: 'currency',
    accessorFn: (r) => r.estimatedValue,
    render: (r) => <span className="tabular-nums text-[13px]">{formatMoneyVi(r.estimatedValue)}</span>,
  },
  {
    key: 'Probability',
    header: 'Xác suất',
    width: '90px',
    align: 'right',
    sortable: false,
    filterType: 'number',
    accessorFn: (r) => r.probabilityPercent,
    render: (r) => <span className="tabular-nums text-[13px]">{r.probabilityPercent}%</span>,
  },
  {
    key: 'StageEnteredAt',
    header: 'Ở giai đoạn',
    width: '110px',
    align: 'right',
    filterType: 'number',
    accessorFn: (r) => r.daysInStage,
    render: (r) => <DaysInStageBadge days={r.daysInStage} />,
  },
  {
    key: 'ExpectedClosingDate',
    header: 'Dự kiến chốt',
    width: '120px',
    hidden: true,
    accessorFn: (r) => formatDateVi(r.expectedClosingDate, ''),
    render: (r) => <span className="tabular-nums text-[13px]">{formatDateVi(r.expectedClosingDate)}</span>,
  },
  {
    key: 'Branch',
    header: 'Cơ sở',
    minWidth: '150px',
    sortable: false,
    accessorFn: (r) => [r.owningBusinessUnitName, r.owningBranchName].filter(Boolean).join(' · '),
    render: (r) => (
      <div className="min-w-0 leading-tight">
        <div className="text-[13px] truncate">{r.owningBranchName ?? '—'}</div>
        {r.owningBusinessUnitName && <div className="text-[11px] text-slate-500 truncate">{r.owningBusinessUnitName}</div>}
      </div>
    ),
  },
  {
    key: 'CreatedAt',
    header: 'Ngày tạo',
    width: '140px',
    accessorFn: (r) => formatDateTimeVi(r.createdAtUtc, ''),
    render: (r) => <span className="tabular-nums text-[13px]">{formatDateTimeVi(r.createdAtUtc)}</span>,
  },
];

interface Props {
  data?: PagedResult<CrmOpportunityRowDto>;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  config: CrmViewConfig<OpportunityViewFilters>;
  allPipelines: boolean;
  listFields: CrmListFieldOptionDto[];
  onConfigChange: (patch: Partial<CrmViewConfig<OpportunityViewFilters>>) => void;
  page: number;
  onPageChange: (page: number) => void;
  onOpen: (row: CrmOpportunityRowDto) => void;
  toolbar: React.ReactNode;
  hasFilters: boolean;
  onClearFilters: () => void;
}

/** List cơ hội (FEAT-26): phân trang server 50 dòng, chọn cột (gồm trường tuỳ biến của pipeline), sắp xếp server, gom nhóm trên trang. */
export const OpportunityListView: React.FC<Props> = ({
  data,
  isLoading,
  isFetching,
  isError,
  error,
  onRetry,
  config,
  allPipelines,
  listFields,
  onConfigChange,
  page,
  onPageChange,
  onOpen,
  toolbar,
  hasFilters,
  onClearFilters,
}) => {
  const columns = useMemo<Column<CrmOpportunityRowDto>[]>(() => {
    const custom: Column<CrmOpportunityRowDto>[] = allPipelines
      ? []
      : listFields.map((f) => ({
          key: `${CUSTOM_FIELD_PREFIX}${f.fieldCode}`,
          header: f.label,
          minWidth: '140px',
          sortable: false,
          hidden: true,
          accessorFn: (r: CrmOpportunityRowDto) => r.customFields.find((c) => c.fieldCode === f.fieldCode)?.value ?? '',
          render: (r: CrmOpportunityRowDto) => {
            const v = r.customFields.find((c) => c.fieldCode === f.fieldCode)?.value;
            return v ? (
              <span className="text-[13px] truncate" title={v}>
                {v}
              </span>
            ) : (
              <Dash />
            );
          },
        }));
    return [...staticColumns(), ...custom].map((c) => ({ ...c, sortable: c.sortable === false ? false : SERVER_SORTABLE.has(c.key) }));
  }, [allPipelines, listFields]);

  const available = useMemo(() => new Set(columns.map((c) => c.key)), [columns]);
  const visible = useMemo(() => resolveVisibleColumns(config.columns, allPipelines).filter((k) => available.has(k)), [config.columns, allPipelines, available]);
  const sortBy = config.sort?.by ?? 'CreatedAt';
  const sortOrder = config.sort?.order ?? 'DESC';
  const groupBy = config.groupBy && (OPPORTUNITY_GROUP_BYS as readonly string[]).includes(config.groupBy) ? config.groupBy : 'none';

  return (
    <div className={cn('min-w-0', isFetching && !isLoading && 'opacity-90')}>
      <DataGrid<CrmOpportunityRowDto>
        gridStorageKey={allPipelines ? 'crm_opportunities_list_all' : 'crm_opportunities_list'}
        columns={columns}
        data={data?.items ?? []}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={onRetry}
        errorTitle="Không tải được danh sách cơ hội"
        page={data?.page ?? page}
        pageSize={OPPORTUNITY_PAGE_SIZE}
        pageSizeOptions={[OPPORTUNITY_PAGE_SIZE]}
        totalItems={data?.totalItems ?? 0}
        totalPages={data?.totalPages ?? 0}
        onPageChange={onPageChange}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSort={(k) => SERVER_SORTABLE.has(k) && onConfigChange({ sort: toggleSort(config.sort, k) })}
        onRowClick={onOpen}
        groupOptions={GROUP_OPTIONS}
        groupBy={groupBy}
        onGroupByChange={(g) => onConfigChange({ groupBy: (OPPORTUNITY_GROUP_BYS as readonly string[]).includes(g) ? (g as OpportunityGroupBy) : null })}
        visibleColumnIds={visible}
        onVisibleColumnIdsChange={(ids) => onConfigChange({ columns: ids.filter((k) => available.has(k)) })}
        toolbarExtraLeft={toolbar}
        emptyIcon={<Target className="w-6 h-6" />}
        emptyTitle={hasFilters ? 'Không có cơ hội phù hợp bộ lọc' : 'Chưa có cơ hội nào'}
        emptyDescription={hasFilters ? 'Thử bỏ bớt bộ lọc hoặc chọn view khác.' : 'Cơ hội được tạo khi chuyển đổi lead đủ điều kiện (trang chi tiết lead → Chuyển thành cơ hội).'}
        emptyAction={
          hasFilters ? (
            <button type="button" onClick={onClearFilters} className="h-[26px] px-3 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">
              Xoá bộ lọc
            </button>
          ) : undefined
        }
      />
    </div>
  );
};
