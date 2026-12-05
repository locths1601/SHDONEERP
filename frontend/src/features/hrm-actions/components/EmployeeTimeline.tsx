import React, { useMemo, useState } from 'react';
import { CheckCircle2, Pencil, RotateCcw, Undo2, XCircle } from 'lucide-react';
import { Badge, Button, Can, EmptyState, Modal, Textarea } from '@/components/common';
import { STATUS_LABELS, formatDate, useEmployeeTimeline, useHrActionDecision, type TimelineItem } from '../api';
import { formatUtcDateTime } from '@/lib/utils';
import { hrmEventTitle } from '@/lib/hrmLabels';
import { DecisionIcon } from '../icons';
import { StatusBadge } from '@/components/common/StatusBadge';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';

type Filter = 'all' | 'position' | 'compensation' | 'contract';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'position', label: 'Vị trí & đơn vị' },
  { id: 'compensation', label: 'Lương' },
  { id: 'contract', label: 'Hợp đồng' },
];

const matches = (item: TimelineItem, filter: Filter) => {
  if (filter === 'all') return true;
  const text = item.summary.toLowerCase();
  if (filter === 'compensation') return item.systemAction === 'CHANGE_COMPENSATION' || text.includes('lương');
  if (filter === 'contract') return ['CONFIRM_PROBATION', 'RENEW_CONTRACT'].includes(item.systemAction) || text.includes('hợp đồng') || text.includes('phụ lục');
  return !['CHANGE_COMPENSATION', 'RENEW_CONTRACT'].includes(item.systemAction);
};

interface Props {
  employeeId: string;
  onRecordChange?: () => void;
  onCorrect?: (item: TimelineItem) => void;
}

/** Dòng thời gian quá trình công tác, mới nhất ở trên (HRM-EMP-001 mục 5.4). */
export const EmployeeTimeline: React.FC<Props> = ({ employeeId, onRecordChange, onCorrect }) => {
  const { data: items = [], isLoading, isError, error, refetch } = useEmployeeTimeline(employeeId);
  const decide = useHrActionDecision(employeeId);
  const [filter, setFilter] = useState<Filter>('all');
  const [dialog, setDialog] = useState<{ kind: 'approve' | 'reject' | 'cancel'; item: TimelineItem } | null>(null);
  const [comment, setComment] = useState('');

  const visible = useMemo(() => items.filter((i) => matches(i, filter)), [items, filter]);

  const openDialog = (kind: 'approve' | 'reject' | 'cancel', item: TimelineItem) => {
    setComment('');
    setDialog({ kind, item });
  };
  const commentRequired = dialog?.kind === 'reject';
  const dialogTitle = !dialog
    ? ''
    : dialog.kind === 'approve'
      ? 'Duyệt và áp dụng quyết định'
      : dialog.kind === 'reject'
        ? 'Trả lại quyết định'
        : dialog.item.status === 'Submitted'
          ? 'Rút lại quyết định'
          : 'Hủy thay đổi này';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <Button key={f.id} size="sm" variant={filter === f.id ? 'primary' : 'outline'} onClick={() => setFilter(f.id)}>{f.label}</Button>
        ))}
        {onRecordChange && (
          <Can permission="hrm.action.create">
            <Button size="sm" className="ml-auto" onClick={onRecordChange}>Ghi nhận thay đổi</Button>
          </Can>
        )}
      </div>

      {isLoading ? (
        <BlockSkeleton />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được quá trình công tác" compact />
      ) : visible.length === 0 ? (
        <EmptyState title="Chưa có thay đổi nào" description='Bấm "Ghi nhận thay đổi" để ghi đổi phòng ban, thăng chức, điều chỉnh lương…' />
      ) : (
        <ol className="relative space-y-4 border-l-2 border-slate-200 pl-5 dark:border-slate-700">
          {visible.map((item) => {
            const status = STATUS_LABELS[item.status] ?? STATUS_LABELS.Applied;
            const faded = ['Rejected', 'Cancelled', 'Reverted', 'Corrected'].includes(item.status);
            return (
              <li key={`${item.kind}-${item.id}`} className="relative">
                <span className={`absolute -left-[31px] top-1 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white dark:ring-slate-950 ${
                  item.status === 'Submitted' ? 'bg-amber-100 text-amber-700' : faded ? 'bg-slate-100 text-slate-400' : 'bg-blue-100 text-blue-700'}`}>
                  <DecisionIcon name={item.icon} className="h-3.5 w-3.5" />
                </span>
                <div className={`rounded-xl border bg-white p-3 dark:bg-slate-900 ${item.status === 'Submitted' ? 'border-amber-300' : 'border-slate-200 dark:border-slate-700'} ${faded ? 'opacity-70' : ''}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-700 dark:text-slate-200">{formatDate(item.effectiveDate)}</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{hrmEventTitle(item.title)}</span>
                    {item.decisionNumber && <span className="text-xs text-slate-500">· {item.kind === 'Action' ? 'QĐ' : 'Số'} {item.decisionNumber}</span>}
                    {item.isCorrection && <Badge variant="info" size="sm">Đính chính</Badge>}
                    <StatusBadge status={status.label} label={status.label} tone={status.variant} size="sm" className="ml-auto" />
                  </div>
                  <p className={`mt-1 text-sm text-slate-700 dark:text-slate-200 ${faded ? 'line-through decoration-slate-300' : ''}`}>{item.summary}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {item.createdByName
                      ? <>Lập bởi {item.createdByUserId
                          ? <EmployeeNameTag userId={item.createdByUserId} name={item.createdByName} nameClassName="font-normal text-slate-600 dark:text-slate-300" />
                          : item.createdByName}</>
                      : 'Hệ thống'} · {formatUtcDateTime(item.createdAtUtc)}
                    {item.decidedByName && ` · ${item.status === 'Rejected' ? 'Trả lại' : 'Duyệt'} bởi ${item.decidedByName}`}
                    {item.decisionComment && ` — "${item.decisionComment}"`}
                    {item.cancelReason && ` · Lý do: ${item.cancelReason}`}
                  </p>

                  {item.kind === 'Action' && (item.canApprove || item.canCancel || item.canCorrect || item.cancelBlockedReason) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {item.canApprove && (
                        <>
                          <Button size="sm" onClick={() => openDialog('approve', item)}><CheckCircle2 className="mr-1 h-4 w-4" /> Duyệt</Button>
                          <Button size="sm" variant="outline" onClick={() => openDialog('reject', item)}><XCircle className="mr-1 h-4 w-4" /> Trả lại</Button>
                        </>
                      )}
                      {item.canCancel && (
                        <Button size="sm" variant="outline" onClick={() => openDialog('cancel', item)}>
                          {item.status === 'Submitted' ? <><Undo2 className="mr-1 h-4 w-4" /> Rút lại</> : <><RotateCcw className="mr-1 h-4 w-4" /> Hủy thay đổi này</>}
                        </Button>
                      )}
                      {item.canCorrect && onCorrect && (
                        <Button size="sm" variant="ghost" onClick={() => onCorrect(item)}><Pencil className="mr-1 h-4 w-4" /> Đính chính</Button>
                      )}
                      {item.status === 'Applied' && !item.canCancel && item.cancelBlockedReason && (
                        <span className="text-xs text-slate-400">{item.cancelBlockedReason}</span>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <Modal
        isOpen={Boolean(dialog)}
        onClose={() => setDialog(null)}
        title={dialogTitle}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDialog(null)}>Đóng</Button>
            <Button
              variant={dialog?.kind === 'approve' ? 'primary' : 'danger'}
              isLoading={decide.isPending}
              disabled={commentRequired && !comment.trim()}
              onClick={async () => {
                if (!dialog) return;
                try {
                  await decide.mutateAsync({ kind: dialog.kind, id: dialog.item.id, comment: comment.trim() || undefined, rowVersionBase64: dialog.item.rowVersionBase64 });
                  setDialog(null);
                } catch {
                  /* toast đã hiển thị */
                }
              }}
            >
              {dialog?.kind === 'approve' ? 'Duyệt' : dialog?.kind === 'reject' ? 'Trả lại' : 'Xác nhận'}
            </Button>
          </div>
        }
      >
        {dialog && (
          <div className="space-y-3">
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">{dialog.item.summary}</p>
            {dialog.kind === 'cancel' && dialog.item.status === 'Applied' && (
              <p className="text-sm text-slate-600 dark:text-slate-300">Hồ sơ sẽ được trả lại như trước thay đổi này (phân công, hợp đồng, lương).</p>
            )}
            <Textarea id="decision-comment" label={commentRequired ? 'Lý do trả lại *' : 'Ý kiến / lý do'} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
        )}
      </Modal>
    </div>
  );
};
