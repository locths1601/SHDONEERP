import React, { useMemo } from 'react';
import { Info, Layers } from 'lucide-react';
import { EmptyState } from '@/components/common';
import { QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Dash, HrmDataTable, type GridColumn } from '@/pages/hrm/components/columns';
import { hrmCount, hrmDate, hrmDateTime, hrmMoney } from '@/lib/hrmFormat';
import type { PendingBatchRow } from './hrBatchApprovals';

const STATUS: Record<string, { label: string; tone: 'warning' | 'success' | 'info' | 'neutral' | 'danger' }> = {
  Submitted: { label: 'Chờ duyệt', tone: 'warning' },
  PendingApproval: { label: 'Chờ duyệt', tone: 'warning' },
  Applied: { label: 'Đã áp dụng', tone: 'success' },
  PartiallyApplied: { label: 'Áp dụng một phần', tone: 'info' },
  Cancelled: { label: 'Đã rút lại', tone: 'neutral' },
  Rejected: { label: 'Bị trả lại', tone: 'danger' },
};

const nowrap = (v?: string | null) => (v ? <span className="whitespace-nowrap">{v}</span> : <Dash />);

/** Cột lưới "Đợt biến động chờ tôi duyệt"; cột "Biến động quỹ lương" chỉ thêm khi có ít nhất một đợt có số liệu. */
export const buildBatchColumns = (withPayroll: boolean): GridColumn<PendingBatchRow>[] => [
  { id: 'title', label: 'Tên đợt', defaultVisible: true, sortKey: 'title', sortValue: (b) => b.title,
    render: (b) => <div className="max-w-[260px] truncate" title={b.title}>{b.title}</div> },
  { id: 'decisionType', label: 'Loại QĐ (kịch bản)', defaultVisible: true, sortKey: 'decisionType', sortValue: (b) => b.decisionTypeName,
    render: (b) => nowrap(b.decisionTypeName) },
  { id: 'legalEntity', label: 'Pháp nhân', defaultVisible: true, sortKey: 'legalEntity', sortValue: (b) => b.legalEntityName,
    render: (b) => nowrap(b.legalEntityName) },
  { id: 'count', label: 'Số người', defaultVisible: true, align: 'right', sortKey: 'count', sortValue: (b) => b.totalRequested,
    render: (b) => <span className="tabular-nums">{hrmCount(b.totalRequested)}</span> },
  { id: 'effective', label: 'Ngày hiệu lực', defaultVisible: true, sortKey: 'effective', sortValue: (b) => b.effectiveDate,
    render: (b) => <span className="whitespace-nowrap tabular-nums">{hrmDate(b.effectiveDate)}</span> },
  { id: 'createdBy', label: 'Người lập', defaultVisible: true, sortKey: 'createdBy', sortValue: (b) => b.createdByName ?? '',
    render: (b) => nowrap(b.createdByName) },
  { id: 'createdAt', label: 'Lập lúc', defaultVisible: true, sortKey: 'createdAt', sortValue: (b) => b.createdAtUtc,
    render: (b) => <span className="whitespace-nowrap tabular-nums">{hrmDateTime(b.createdAtUtc)}</span> },
  ...(withPayroll
    ? [{ id: 'payroll', label: 'Biến động quỹ lương', defaultVisible: true, align: 'right' as const, sortKey: 'payroll',
        sortValue: (b: PendingBatchRow) => b.estimatedPayrollDelta ?? null,
        render: (b: PendingBatchRow) => b.estimatedPayrollDelta == null ? <Dash /> : (
          <span className={`whitespace-nowrap tabular-nums ${b.estimatedPayrollDelta > 0 ? 'text-rose-600' : b.estimatedPayrollDelta < 0 ? 'text-emerald-600' : ''}`}>
            {b.estimatedPayrollDelta > 0 ? '+' : ''}{hrmMoney(b.estimatedPayrollDelta)}
          </span>
        ) }]
    : []),
];

interface Props {
  rows: PendingBatchRow[];
  scopeUnknown: boolean;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  onOpen: (id: string) => void;
}

/** Lưới đợt biến động chờ tôi duyệt (spec HRM_BULK_ACTION_P0 §4). Bấm dòng → `BatchDetailDrawer` để duyệt / trả lại. */
export const PendingHrBatchesPanel: React.FC<Props> = ({ rows, scopeUnknown, isLoading, isError, error, onRetry, onOpen }) => {
  const withPayroll = rows.some((r) => r.estimatedPayrollDelta != null);
  const columns = useMemo(() => buildBatchColumns(withPayroll), [withPayroll]);
  // Ngày hiệu lực gần nhất trước — đợt sắp có hiệu lực cần duyệt sớm
  const sorted = useMemo(() => [...rows].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate)), [rows]);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      {isLoading ? (
        <TableSkeleton rows={6} cols={8} />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={onRetry} title="Không tải được đợt biến động chờ duyệt" />
      ) : sorted.length === 0 ? (
        <EmptyState icon={<Layers className="h-6 w-6" />} className="border-0"
          title="Không có đợt nào chờ bạn duyệt"
          description="Khi có đợt biến động hàng loạt tới lượt bạn duyệt, đợt sẽ hiện ở đây." />
      ) : (
        <HrmDataTable fit rows={sorted} rowKey={(b) => b.id} columns={columns} onRowClick={(b) => onOpen(b.id)}
          gridStorageKey="approvals-hr-batches"
          toolbarExtraLeft={scopeUnknown ? (
            <span className="inline-flex min-w-0 items-center gap-1 truncate text-2xs text-slate-500"
              title="Máy chủ chưa hỗ trợ lọc theo người duyệt: đang hiện mọi đợt chờ duyệt trong phạm vi bạn xem được. Nút Duyệt trong chi tiết đợt vẫn do máy chủ kiểm tra quyền.">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Hiện mọi đợt chờ duyệt bạn xem được</span>
            </span>
          ) : undefined}
          first={{ label: 'Mã đợt', sortKey: 'code', sortValue: (b) => b.batchCode,
            render: (b) => <span className="whitespace-nowrap font-mono text-2xs">{b.batchCode}</span> }}
          last={[{ label: 'Trạng thái', sortKey: 'status', sortValue: (b) => b.status,
            render: (b) => {
              const s = STATUS[b.status] ?? { label: b.status, tone: 'neutral' as const };
              return <StatusBadge status={b.status} label={s.label} tone={s.tone} size="sm" />;
            } }]} />
      )}
    </section>
  );
};
