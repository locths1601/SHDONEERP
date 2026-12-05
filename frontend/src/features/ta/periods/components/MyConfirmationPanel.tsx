import { useState } from 'react';
import { CheckCircle2, ClipboardCheck, MessageSquareWarning } from 'lucide-react';
import { BlockSkeleton, Button, ConfirmDialog, EmptyState, QueryErrorState } from '@/components/common';
import { formatDateVi } from '../../shared';
import { useConfirmMyTimecard, useDisputeMyTimecard, useMyTimecardConfirmations } from '../hooks/useTaPeriodConfirmations';
import type { TaMyConfirmation } from '../types';
import { dueHint, formatDisputedDates, sortMyConfirmations } from '../utils/confirmations';
import { formatPeriodRange } from '../utils/periods';
import { ConfirmationStatusBadge } from './ConfirmationStatusBadge';
import { DisputeTimecardDialog } from './DisputeTimecardDialog';

/**
 * Tab "Xác nhận công" của "Công của tôi" (T34): mỗi kỳ HR mở xác nhận là một thẻ — nhân viên xác nhận bảng công hoặc khiếu nại
 * các ngày cụ thể kèm lý do. Không cần quyền `ta.*`: máy chủ chỉ trả và chỉ cho trả lời dòng của chính người đăng nhập. Hết hạn
 * mà chưa trả lời thì hệ thống tự xác nhận.
 */
export function MyConfirmationPanel() {
  const { data = [], isLoading, isError, error, refetch } = useMyTimecardConfirmations();
  const confirm = useConfirmMyTimecard();
  const dispute = useDisputeMyTimecard();
  const [confirming, setConfirming] = useState<TaMyConfirmation | null>(null);
  const [disputing, setDisputing] = useState<TaMyConfirmation | null>(null);

  if (isLoading) return <BlockSkeleton />;
  if (isError) return <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được xác nhận công của bạn" />;
  if (data.length === 0)
    return (
      <EmptyState
        icon={<ClipboardCheck className="h-6 w-6" />}
        title="Chưa có kỳ công nào cần bạn xác nhận"
        description="Khi Phòng Nhân sự mở xác nhận công của kỳ, bảng công của bạn hiện ở đây để xác nhận hoặc khiếu nại."
      />
    );

  return (
    <>
      <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {sortMyConfirmations(data).map((c) => (
          <li key={c.id} className="flex min-w-0 flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex min-w-0 items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Kỳ <span className="font-mono">{c.periodCode}</span>
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400" title={c.legalEntityName}>
                  {formatPeriodRange(c)} · {c.legalEntityName}
                </p>
              </div>
              <ConfirmationStatusBadge status={c.status} />
            </div>
            {dueHint(c) && <p className={`text-xs ${c.canRespond ? 'text-amber-700 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400'}`}>{dueHint(c)}</p>}
            {c.disputedDates.length > 0 && (
              <p className="break-words text-xs text-slate-700 dark:text-slate-200">
                <span className="text-slate-500 dark:text-slate-400">Ngày khiếu nại: </span>
                {formatDisputedDates(c.disputedDates)}
              </p>
            )}
            {c.comment && (
              <p className="whitespace-pre-line break-words text-xs text-slate-600 dark:text-slate-300">
                <span className="text-slate-500 dark:text-slate-400">Lý do: </span>
                {c.comment}
              </p>
            )}
            {c.status === 'Disputed' && <p className="text-xs text-slate-500 dark:text-slate-400">Phòng Nhân sự đang xử lý khiếu nại của bạn.</p>}
            {c.resolutionNote && (
              <p className="whitespace-pre-line break-words text-xs text-slate-700 dark:text-slate-200">
                <span className="text-slate-500 dark:text-slate-400">Phòng Nhân sự trả lời{c.resolvedAtUtc ? ` (${formatDateVi(c.resolvedAtUtc)})` : ''}: </span>
                {c.resolutionNote}
              </p>
            )}
            {c.canRespond && (
              <div className="mt-auto flex flex-wrap justify-end gap-2 pt-1">
                <Button variant="outline" onClick={() => setDisputing(c)} disabled={confirm.isPending || dispute.isPending}>
                  <MessageSquareWarning className="mr-1 h-4 w-4" /> Khiếu nại
                </Button>
                <Button onClick={() => setConfirming(c)} disabled={confirm.isPending || dispute.isPending}>
                  <CheckCircle2 className="mr-1 h-4 w-4" /> Xác nhận
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog
        isOpen={Boolean(confirming)}
        onClose={() => setConfirming(null)}
        isLoading={confirm.isPending}
        title="Xác nhận bảng công"
        variant="primary"
        confirmLabel="Xác nhận"
        onConfirm={() => {
          if (!confirming) return;
          confirm.mutate(confirming, { onSettled: () => setConfirming(null) });
        }}
        description={
          confirming ? (
            <p>
              Bạn đồng ý bảng công kỳ <strong className="font-mono">{confirming.periodCode}</strong> ({formatPeriodRange(confirming)}) là đúng. Sau khi xác
              nhận, bạn không khiếu nại được kỳ này nữa.
            </p>
          ) : null
        }
      />

      <DisputeTimecardDialog
        confirmation={disputing}
        busy={dispute.isPending}
        onClose={() => setDisputing(null)}
        onSubmit={(payload) => {
          if (!disputing) return;
          dispute.mutate({ c: disputing, payload }, { onSuccess: () => setDisputing(null) });
        }}
      />
    </>
  );
}
