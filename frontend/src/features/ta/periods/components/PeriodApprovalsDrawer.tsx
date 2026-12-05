import { useState } from 'react';
import { Eye, RefreshCw, RotateCcw, Users } from 'lucide-react';
import { BlockSkeleton, Button, Can, ConfirmDialog, EmptyState, QueryErrorState, SideDrawer, StatusBadge } from '@/components/common';
import { ConfirmConflictNote, formatNumberVi, isTaForbidden, useRowConfirm } from '../../shared';
import { TA_PERIOD_MANAGE_PERMISSION } from '../constants';
import { useResubmitTimecardApproval, useSyncTimecardApprovals, useTaPeriodApprovals } from '../hooks/useTaPeriodApprovals';
import type { TaPeriod, TaPeriodApproval, TaUnitApprovalStatus } from '../types';
import { formatPeriodRange } from '../utils/periods';
import { PeriodStatusBadge } from './PeriodStatusBadge';
import { UnitApprovalDetailDrawer } from './UnitApprovalDetailDrawer';
import { UnitApprovalStatusBadge } from './UnitApprovalStatusBadge';

interface Props {
  period: TaPeriod | null;
  onClose: () => void;
}

const STATUS_ORDER: readonly TaUnitApprovalStatus[] = ['Rejected', 'Pending', 'InProgress', 'Approved'];

/** "3/5 đã duyệt · 1 bị từ chối" — tóm tắt tiến độ duyệt của kỳ. */
export function approvalProgress(items: readonly Pick<TaPeriodApproval, 'status'>[]): string {
  if (items.length === 0) return '';
  const count = (s: TaUnitApprovalStatus) => items.filter((i) => i.status === s).length;
  const parts = [`${count('Approved')}/${items.length} đã duyệt`];
  if (count('Rejected') > 0) parts.push(`${count('Rejected')} bị từ chối`);
  return parts.join(' · ');
}

/**
 * Bảng công đơn vị của một kỳ (HR, T35): mỗi đơn vị một dòng — trạng thái duyệt, người duyệt, số nhân viên, số lần quay về chờ
 * duyệt. Kỳ chỉ khóa được khi mọi đơn vị đã duyệt. HR (`ta.period.manage`) cập nhật đơn vị duyệt khi có nhân viên mới có ngày
 * công trong kỳ và gửi duyệt lại đơn vị bị từ chối.
 */
export function PeriodApprovalsDrawer({ period, onClose }: Props) {
  const { data = [], isLoading, isError, error, refetch, isFetching } = useTaPeriodApprovals(period?.id);
  const items = [...data].sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || a.orgUnitName.localeCompare(b.orgUnitName, 'vi'));
  const sync = useSyncTimecardApprovals();
  const resubmit = useResubmitTimecardApproval();
  const [detailId, setDetailId] = useState<string | null>(null);
  const detail = detailId ? (items.find((i) => i.id === detailId) ?? null) : null;
  const confirmResubmit = useRowConfirm<TaPeriodApproval>({
    run: (a) => resubmit.mutateAsync(a),
    reload: async () => (await refetch()).data ?? [],
    stillApplies: (fresh) => fresh.status === 'Rejected',
  });

  const approving = period?.status === 'ManagerApproving';

  const body = () => {
    if (isLoading) return <BlockSkeleton />;
    if (isError)
      return isTaForbidden(error) ? (
        <EmptyState icon={<Users className="h-6 w-6" />} title="Bạn không có quyền xem bảng công đơn vị của kỳ này" description="Cần quyền xem bảng công tại pháp nhân của kỳ." />
      ) : (
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được bảng công đơn vị" />
      );
    if (items.length === 0)
      return (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title={approving ? 'Kỳ chưa có đơn vị duyệt nào' : 'Kỳ chưa tới bước quản lý duyệt'}
          description={
            approving
              ? 'Kỳ chưa có ngày công nào, hoặc nhân viên chưa thuộc đơn vị nào. Tính công rồi cập nhật đơn vị duyệt.'
              : 'Khi chuyển kỳ sang "Quản lý duyệt", mỗi đơn vị có nhân viên trong kỳ được tạo một bảng công chờ trưởng đơn vị duyệt.'
          }
        />
      );
    return (
      <ul className="space-y-2">
        {items.map((a) => (
          <li
            key={a.id}
            className="flex flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 md:flex-row md:items-center md:gap-4"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="min-w-0 truncate text-sm font-semibold text-slate-800 dark:text-slate-100" title={a.parentOrgUnitName ? `${a.orgUnitName} — thuộc ${a.parentOrgUnitName}` : a.orgUnitName}>
                  {a.orgUnitName}
                </span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{a.orgUnitCode}</span>
                <UnitApprovalStatusBadge status={a.status} />
                {a.resetCount > 0 && <StatusBadge status="Reset" label={`Về chờ duyệt ${a.resetCount} lần`} tone="info" size="sm" />}
              </div>
              <p className="truncate text-xs text-slate-600 dark:text-slate-300">
                {[
                  a.assignedUserName ? `Người duyệt: ${a.assignedUserName}` : 'Chưa có trưởng đơn vị — HR duyệt',
                  `${formatNumberVi(a.employeeCount)} nhân viên`,
                  a.comment ? `Ý kiến: ${a.comment}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => setDetailId(a.id)} title="Xem bảng công của đơn vị" aria-label={`Xem bảng công ${a.orgUnitName}`}>
                <Eye className="h-4 w-4 sm:mr-1" />
                <span className="hidden sm:inline">Chi tiết</span>
              </Button>
              {a.status === 'Rejected' && approving && (
                <Can permission={TA_PERIOD_MANAGE_PERMISSION}>
                  <Button size="sm" variant="outline" onClick={() => confirmResubmit.open(a)} title="Gửi duyệt lại đơn vị bị từ chối">
                    <RotateCcw className="mr-1 h-4 w-4" /> Gửi duyệt lại
                  </Button>
                </Can>
              )}
            </div>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <>
      <SideDrawer
        isOpen={Boolean(period)}
        onClose={onClose}
        icon={<Users className="h-5 w-5" />}
        title={period ? `Bảng công đơn vị — kỳ ${period.code}` : ''}
        subtitle={period ? `${period.legalEntityName} · ${formatPeriodRange(period)}` : undefined}
        headerActions={period ? <PeriodStatusBadge status={period.status} /> : undefined}
        footer={
          <div className="flex w-full min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-xs text-slate-600 dark:text-slate-300" title="Kỳ chỉ khóa được khi mọi đơn vị đã duyệt">
              {approvalProgress(items)}
            </span>
            <Button variant="outline" className="w-[27px] shrink-0 px-0" title="Làm mới" aria-label="Làm mới bảng công đơn vị" onClick={() => refetch()}>
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            </Button>
            {approving && (
              <Can permission={TA_PERIOD_MANAGE_PERMISSION}>
                <Button
                  variant="outline"
                  className="shrink-0"
                  disabled={sync.isPending}
                  onClick={() => period && sync.mutate(period.id)}
                  title="Đưa nhân viên mới có ngày công trong kỳ vào đơn vị duyệt của họ"
                >
                  <Users className="h-4 w-4 sm:mr-1" />
                  <span className="hidden sm:inline">Cập nhật đơn vị</span>
                </Button>
              </Can>
            )}
            <Button variant="outline" className="shrink-0" onClick={onClose}>
              Đóng
            </Button>
          </div>
        }
      >
        {body()}
      </SideDrawer>

      <UnitApprovalDetailDrawer approval={detail} onClose={() => setDetailId(null)} />
      <ConfirmDialog
        isOpen={Boolean(confirmResubmit.target)}
        onClose={confirmResubmit.close}
        isLoading={confirmResubmit.busy}
        title="Gửi duyệt lại bảng công đơn vị"
        variant="warning"
        confirmLabel="Gửi duyệt lại"
        onConfirm={() => void confirmResubmit.confirm()}
        description={
          confirmResubmit.target ? (
            <div className="space-y-2">
              {confirmResubmit.conflict && <ConfirmConflictNote />}
              <p>
                Bảng công <strong>{confirmResubmit.target.orgUnitName}</strong> quay về chờ duyệt ở bước đầu. Chỉ gửi lại sau khi đã xử lý lý do từ chối
                {confirmResubmit.target.comment ? `: “${confirmResubmit.target.comment}”` : ''}.
              </p>
            </div>
          ) : null
        }
      />
    </>
  );
}
