import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardCheck } from 'lucide-react';
import { EmptyState, PageContainer, Tabs } from '@/components/common';
import { QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useApprovalInboxTabs, visibleApprovalInboxTabs } from '@/features/approval-inbox';
import { BatchDetailDrawer, PendingHrActionsPanel, usePendingHrActions } from '@/features/hrm-actions';
import { useHasPermission } from '@/hooks/usePermission';
import { Dash, HrmDataTable, type GridColumn } from '@/pages/hrm/components/columns';
import { daysBetween, dmy, todayIso, useOffboardingInbox, type OffboardingListItem } from '../api';
import { OffboardingCaseDrawer } from '../components';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { usePendingHrBatches } from '../hrBatchApprovals';
import { PendingHrBatchesPanel } from '../PendingHrBatchesPanel';

/** Tab có sẵn của trang; tab của module khác (vd. `ta`) đến từ `@/features/approval-inbox` và mang id riêng. */
type BuiltInTab = 'offboarding' | 'hr-actions' | 'hr-batches';

/** Hạn xử lý của bước đang chờ bạn: quá hạn (đỏ) · còn ≤ 2 ngày (vàng) · còn lâu (chữ thường). */
const DueCell: React.FC<{ due?: string | null; today: string }> = ({ due, today }) => {
  if (!due) return <Dash />;
  const left = daysBetween(today, due);
  if (left < 0) return <StatusBadge status="Overdue" label={`Quá hạn ${-left} ngày · ${dmy(due)}`} tone="danger" size="sm" />;
  if (left <= 2) return <StatusBadge status="DueSoon" label={left === 0 ? `Hạn hôm nay` : `Còn ${left} ngày · ${dmy(due)}`} tone="warning" size="sm" />;
  return <span className="whitespace-nowrap tabular-nums">{dmy(due)}</span>;
};

const text = (v?: string | null) => (v ? <span className="whitespace-nowrap">{v}</span> : <Dash />);
const day = (v?: string | null) => (v ? <span className="whitespace-nowrap tabular-nums">{dmy(v)}</span> : <Dash />);

const COLUMNS: GridColumn<OffboardingListItem>[] = [
  { id: 'department', label: 'Đơn vị', defaultVisible: true, sortKey: 'department', sortValue: (i) => i.department, render: (i) => text(i.department) },
  { id: 'caseNumber', label: 'Số hồ sơ', defaultVisible: true, sortKey: 'caseNumber', sortValue: (i) => i.caseNumber,
    render: (i) => <span className="whitespace-nowrap font-mono text-2xs">{i.caseNumber}</span> },
  { id: 'submitted', label: 'Ngày nộp', defaultVisible: true, sortKey: 'submitted', sortValue: (i) => i.submittedDate, render: (i) => day(i.submittedDate) },
  { id: 'lastDay', label: 'Ngày làm việc cuối', defaultVisible: true, sortKey: 'lastDay', sortValue: (i) => i.lastDay, render: (i) => day(i.lastDay) },
  { id: 'reason', label: 'Lý do', defaultVisible: true, sortKey: 'reason', sortValue: (i) => i.reasonName,
    render: (i) => <div className="max-w-[240px] truncate" title={i.reasonName}>{i.reasonName}</div> },
  { id: 'step', label: 'Bước của bạn', defaultVisible: true, sortKey: 'step', sortValue: (i) => i.currentStepName, render: (i) => text(i.currentStepName) },
];

/**
 * "Chờ tôi duyệt" (thiết kế E5 mục 4.3): một hộp cho mọi việc cần duyệt — đơn nghỉ việc và quyết định nhân sự.
 * Rule 25: header 1 dòng (tab nằm ở cụm thao tác của header), lưới cao theo màn hình; đơn quá hạn / sắp đến hạn lên đầu.
 * `?tab=hr-actions` mở thẳng tab quyết định; `?tab=hr-batches` mở tab đợt biến động hàng loạt (spec HRM_BULK_ACTION_P0 §4,
 * chỉ hiện khi có quyền `hrm.action.approve`).
 * Module khác thêm tab của mình qua `@/features/approval-inbox` (file `approvalInboxTab.tsx`) — không sửa trang này;
 * tab mở rộng ẩn khi không có việc nào chờ.
 */
export const ApprovalInboxPage: React.FC = () => {
  const { data = [], isLoading, isError, error, refetch } = useOffboardingInbox();
  const { data: actions = [] } = usePendingHrActions();
  const [params, setParams] = useSearchParams();
  const canApproveBatches = useHasPermission('hrm.action.approve');
  const batches = usePendingHrBatches(canApproveBatches);
  const batchRows = batches.data?.rows ?? [];
  const rawTab = params.get('tab');
  const extensionTabs = visibleApprovalInboxTabs(useApprovalInboxTabs(), rawTab);
  const extension = extensionTabs.find((t) => t.id === rawTab);
  const tab: BuiltInTab | string = extension
    ? extension.id
    : rawTab === 'hr-actions' ? 'hr-actions' : rawTab === 'hr-batches' && canApproveBatches ? 'hr-batches' : 'offboarding';
  const setTab = (t: string) => setParams((p) => { const n = new URLSearchParams(p); if (t === 'offboarding') n.delete('tab'); else n.set('tab', t); return n; }, { replace: true });
  const [openId, setOpenId] = useState<string | null>(null);
  const [openBatchId, setOpenBatchId] = useState<string | null>(null);
  const today = todayIso();

  // Mặc định: hạn gần nhất trước (quá hạn ở trên cùng), đơn không có hạn xuống cuối
  const rows = useMemo(() => [...data].sort((a, b) => (a.dueAtUtc ?? '9999').localeCompare(b.dueAtUtc ?? '9999')), [data]);
  const overdue = data.filter((i) => i.dueAtUtc && i.dueAtUtc.slice(0, 10) < today).length;
  const actionCount = actions.filter((a) => a.canApprove).length;
  const extensionCount = extensionTabs.reduce((sum, t) => sum + t.count, 0);

  return (
    <PageContainer compact title="Chờ tôi duyệt" subtitle="Đơn và quyết định đang chờ bạn cho ý kiến"
      breadcrumbs={[{ label: 'Của tôi' }, { label: 'Chờ tôi duyệt' }]}
      headerMeta={
        <span className="whitespace-nowrap text-xs text-slate-500">
          {data.length + actionCount + batchRows.length + extensionCount} việc{overdue > 0 && <span className="font-semibold text-rose-600"> · {overdue} quá hạn</span>}
        </span>
      }
      actions={
        // Bọc min-w-0: 3 tab trên mobile cuộn ngang trong dải tab thay vì đẩy tràn cả trang
        <div className="min-w-0 max-w-full">
          <Tabs size="sm" showDropdown={false} activeTab={tab} onChange={setTab} tabs={[
            { id: 'offboarding', label: 'Đơn nghỉ việc', count: data.length },
            { id: 'hr-actions', label: 'Quyết định nhân sự', count: actionCount },
            ...(canApproveBatches ? [{ id: 'hr-batches', label: 'Đợt biến động', count: batchRows.length }] : []),
            ...extensionTabs.map((t) => ({ id: t.id, label: t.label, count: t.count })),
          ]} />
        </div>
      }>
      {extension ? <extension.Panel /> : tab === 'hr-actions' ? <PendingHrActionsPanel /> : tab === 'hr-batches' ? (
        <PendingHrBatchesPanel rows={batchRows} scopeUnknown={batches.data?.scopeUnknown ?? false}
          isLoading={batches.isLoading} isError={batches.isError} error={batches.error}
          onRetry={() => batches.refetch()} onOpen={setOpenBatchId} />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          {isLoading ? (
            <TableSkeleton rows={6} cols={6} />
          ) : isError ? (
            <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được đơn chờ duyệt" />
          ) : rows.length === 0 ? (
            <EmptyState icon={<ClipboardCheck className="h-6 w-6" />} className="border-0"
              title="Không có đơn nào chờ bạn duyệt"
              description="Khi có đơn nghỉ việc tới lượt bạn cho ý kiến, đơn sẽ hiện ở đây." />
          ) : (
            <HrmDataTable fit rows={rows} rowKey={(i) => i.id} columns={COLUMNS} today={today} onRowClick={(i) => setOpenId(i.id)}
              first={{ label: 'Họ tên', sortKey: 'name', sortValue: (i) => i.employeeName,
                render: (i) => <EmployeeNameTag employeeId={i.employeeId} name={i.employeeName} code={i.employeeCode} layout="stacked" className="min-w-[180px]" /> }}
              last={[{ label: 'Hạn xử lý', sortKey: 'due', sortValue: (i) => i.dueAtUtc ?? '9999', render: (i) => <DueCell due={i.dueAtUtc} today={today} /> }]} />
          )}
        </section>
      )}
      <OffboardingCaseDrawer caseId={openId} onClose={() => setOpenId(null)} />
      <BatchDetailDrawer batchId={openBatchId} onClose={() => setOpenBatchId(null)} />
    </PageContainer>
  );
};
