import { CheckCircle2, ClipboardList, XCircle } from 'lucide-react';
import { Button, SideDrawer, StatusBadge } from '@/components/common';
import { formatNumberVi } from '../../shared';
import type { TaPeriodApproval } from '../types';
import { formatPeriodRange } from '../utils/periods';
import { PeriodStatusBadge } from './PeriodStatusBadge';
import { UnitApprovalEmployeesTable } from './UnitApprovalEmployeesTable';
import { UnitApprovalStatusBadge } from './UnitApprovalStatusBadge';

interface Props {
  approval: TaPeriodApproval | null;
  onClose: () => void;
  /** Có thì hiện nút Duyệt / Từ chối ở chân ngăn kéo (đơn vị còn chờ quyết định). */
  onDecide?: (kind: 'approve' | 'reject', approval: TaPeriodApproval) => void;
}

export const isOpenForDecision = (a: Pick<TaPeriodApproval, 'status'>) => a.status === 'Pending' || a.status === 'InProgress';

/** Chi tiết bảng công của một đơn vị: kỳ, người duyệt, ý kiến gần nhất và tổng công từng nhân viên. */
export function UnitApprovalDetailDrawer({ approval, onClose, onDecide }: Props) {
  const canDecide = Boolean(approval && onDecide && isOpenForDecision(approval) && approval.periodStatus === 'ManagerApproving');
  return (
    <SideDrawer
      isOpen={Boolean(approval)}
      onClose={onClose}
      icon={<ClipboardList className="h-5 w-5" />}
      title={approval ? `Bảng công ${approval.orgUnitName}` : ''}
      subtitle={approval ? `Kỳ ${approval.periodCode} · ${approval.legalEntityName}` : undefined}
      footer={
        canDecide && approval ? (
          <div className="flex w-full items-center justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Đóng
            </Button>
            <Button variant="outline" onClick={() => onDecide!('reject', approval)}>
              <XCircle className="mr-1 h-4 w-4" /> Từ chối
            </Button>
            <Button onClick={() => onDecide!('approve', approval)}>
              <CheckCircle2 className="mr-1 h-4 w-4" /> Duyệt
            </Button>
          </div>
        ) : (
          <div className="flex w-full justify-end">
            <Button variant="outline" onClick={onClose}>
              Đóng
            </Button>
          </div>
        )
      }
    >
      {approval && (
        <div className="space-y-3">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 rounded-md border border-slate-200 p-3 text-xs dark:border-slate-800 sm:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
            <dt className="text-slate-500 dark:text-slate-400">Đơn vị</dt>
            <dd className="min-w-0 truncate font-semibold text-slate-800 dark:text-slate-100" title={approval.parentOrgUnitName ? `${approval.orgUnitName} — thuộc ${approval.parentOrgUnitName}` : approval.orgUnitName}>
              {approval.orgUnitName} <span className="font-mono font-normal text-slate-500 dark:text-slate-400">{approval.orgUnitCode}</span>
            </dd>
            <dt className="text-slate-500 dark:text-slate-400">Kỳ</dt>
            <dd className="flex min-w-0 flex-wrap items-center gap-1.5 text-slate-700 dark:text-slate-200">
              <span className="tabular-nums">{formatPeriodRange({ fromDate: approval.periodFromDate, toDate: approval.periodToDate })}</span>
              <PeriodStatusBadge status={approval.periodStatus} />
            </dd>
            <dt className="text-slate-500 dark:text-slate-400">Trạng thái</dt>
            <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
              <UnitApprovalStatusBadge status={approval.status} />
              {approval.resetCount > 0 && (
                <StatusBadge status="Reset" label={`Quay về chờ duyệt ${approval.resetCount} lần`} tone="warning" size="sm" />
              )}
            </dd>
            <dt className="text-slate-500 dark:text-slate-400">Người duyệt</dt>
            <dd className="min-w-0 truncate text-slate-700 dark:text-slate-200">
              {approval.assignedUserName ?? <span className="text-amber-700 dark:text-amber-300">Chưa có trưởng đơn vị — HR duyệt</span>}
            </dd>
            <dt className="text-slate-500 dark:text-slate-400">Nhân viên</dt>
            <dd className="tabular-nums text-slate-700 dark:text-slate-200">{formatNumberVi(approval.employeeCount)}</dd>
            {approval.comment && (
              <>
                <dt className="text-slate-500 dark:text-slate-400">Ý kiến</dt>
                <dd className="min-w-0 break-words text-slate-700 dark:text-slate-200">{approval.comment}</dd>
              </>
            )}
          </dl>
          <UnitApprovalEmployeesTable approvalId={approval.id} />
        </div>
      )}
    </SideDrawer>
  );
}
