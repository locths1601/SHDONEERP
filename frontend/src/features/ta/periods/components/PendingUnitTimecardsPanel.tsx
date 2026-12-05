import React, { useRef, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Eye, XCircle } from 'lucide-react';
import { BlockSkeleton, Button, EmptyState, QueryErrorState, StatusBadge } from '@/components/common';
import { formatNumberVi, useRowConfirm } from '../../shared';
import { useDecideTimecardApproval, useMyTimecardApprovals } from '../hooks/useTaPeriodApprovals';
import type { TaPeriodApproval } from '../types';
import { formatPeriodRange } from '../utils/periods';
import { UnitApprovalDecisionDialog, type UnitDecisionKind } from './UnitApprovalDecisionDialog';
import { UnitApprovalDetailDrawer, isOpenForDecision } from './UnitApprovalDetailDrawer';
import { UnitApprovalStatusBadge } from './UnitApprovalStatusBadge';

/** Số bảng công đơn vị đang chờ người đăng nhập duyệt — số đếm trên tab của hộp "Chờ tôi duyệt". */
export const usePendingUnitTimecardCount = (): number => useMyTimecardApprovals().data?.length ?? 0;

/**
 * Tab "Bảng công đơn vị" của hộp "Chờ tôi duyệt": bảng công kỳ của đơn vị bạn là trưởng (hoặc đơn vị chưa có trưởng nếu bạn có
 * quyền duyệt bảng công). Xem tổng công từng nhân viên, duyệt hoặc từ chối (có lý do).
 */
export const PendingUnitTimecardsPanel: React.FC = () => {
  const { data: items = [], isLoading, isError, error, refetch } = useMyTimecardApprovals();
  const decide = useDecideTimecardApproval();
  const [kind, setKind] = useState<UnitDecisionKind>('approve');
  const commentRef = useRef<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  // Đơn vị vừa được quyết định rời hộp duyệt khi danh sách tải lại → ngăn kéo chi tiết tự đóng.
  const detail = detailId ? (items.find((i) => i.id === detailId) ?? null) : null;

  const confirm = useRowConfirm<TaPeriodApproval>({
    run: (a) => decide.mutateAsync({ approval: a, approve: kind === 'approve', comment: commentRef.current }),
    reload: async () => (await refetch()).data ?? [],
    stillApplies: (fresh) => isOpenForDecision(fresh),
  });

  const ask = (next: UnitDecisionKind, approval: TaPeriodApproval) => {
    setKind(next);
    confirm.open(approval);
  };

  if (isLoading) return <BlockSkeleton />;
  if (isError) return <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được bảng công đơn vị chờ duyệt" />;

  return (
    <>
      {items.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" />}
          title="Không có bảng công đơn vị nào chờ bạn duyệt"
          description="Khi HR chuyển kỳ công sang bước quản lý duyệt, bảng công của đơn vị bạn phụ trách sẽ hiện ở đây."
          action={
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              Làm mới
            </Button>
          }
        />
      ) : (
        <ul className="space-y-2">
          {items.map((a) => (
            <li
              key={a.id}
              className="flex flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 lg:flex-row lg:items-center lg:gap-4"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 truncate text-sm font-semibold text-slate-800 dark:text-slate-100" title={a.parentOrgUnitName ? `${a.orgUnitName} — thuộc ${a.parentOrgUnitName}` : a.orgUnitName}>
                    {a.orgUnitName}
                  </span>
                  <UnitApprovalStatusBadge status={a.status} />
                  {!a.assignedToMe && <StatusBadge status="Unassigned" label="Chưa có trưởng đơn vị" tone="warning" size="sm" />}
                  {a.resetCount > 0 && <StatusBadge status="Reset" label={`Dữ liệu đổi ${a.resetCount} lần`} tone="info" size="sm" />}
                </div>
                <p className="text-sm tabular-nums text-slate-700 dark:text-slate-200">
                  Kỳ <span className="font-mono">{a.periodCode}</span> · {formatPeriodRange({ fromDate: a.periodFromDate, toDate: a.periodToDate })} ·{' '}
                  {formatNumberVi(a.employeeCount)} nhân viên
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{[a.legalEntityName, a.comment ? `Ý kiến: ${a.comment}` : null].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button size="sm" variant="ghost" onClick={() => setDetailId(a.id)} title="Xem bảng công của đơn vị" aria-label={`Xem bảng công ${a.orgUnitName}`}>
                  <Eye className="h-4 w-4 sm:mr-1" />
                  <span className="hidden sm:inline">Chi tiết</span>
                </Button>
                <Button size="sm" variant="outline" onClick={() => ask('reject', a)}>
                  <XCircle className="mr-1 h-4 w-4" /> Từ chối
                </Button>
                <Button size="sm" onClick={() => ask('approve', a)}>
                  <CheckCircle2 className="mr-1 h-4 w-4" /> Duyệt
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <UnitApprovalDetailDrawer approval={detail} onClose={() => setDetailId(null)} onDecide={(k, a) => ask(k, a)} />
      <UnitApprovalDecisionDialog
        approval={confirm.target}
        kind={kind}
        conflict={confirm.conflict}
        busy={confirm.busy}
        onClose={confirm.close}
        onConfirm={(comment) => {
          commentRef.current = comment;
          void confirm.confirm();
        }}
      />
    </>
  );
};
