import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ExternalLink, Undo2, XCircle } from 'lucide-react';
import { Button, EmptyState, Modal, Textarea } from '@/components/common';
import { employeeProfilePath } from '@/features/hrm-profile/api';
import { formatDate, usePendingHrActions, useHrActionDecision, type PendingAction } from '../api';
import { formatUtcDateTime } from '@/lib/utils';
import { DecisionIcon } from '../icons';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';

/**
 * Quyết định nhân sự chờ duyệt mà người dùng duyệt được hoặc do họ lập (HRM-EMP-001 E2).
 * Hiển thị trong hộp "Chờ tôi duyệt" (tab Quyết định nhân sự) — thiết kế E5 mục 4.3.
 */
export const PendingHrActionsPanel: React.FC = () => {
  const navigate = useNavigate();
  const { data: items = [], isLoading, isError, error, refetch } = usePendingHrActions();
  const decide = useHrActionDecision();
  const [dialog, setDialog] = useState<{ kind: 'approve' | 'reject' | 'cancel'; item: PendingAction } | null>(null);
  const [comment, setComment] = useState('');

  return (
    <>
      <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">Hồ sơ chỉ thay đổi khi quyết định được duyệt. Người lập không tự duyệt quyết định của mình.</p>
      {isLoading ? (
        <BlockSkeleton />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được quyết định chờ duyệt" />
      ) : items.length === 0 ? (
        <EmptyState title="Không có quyết định chờ duyệt" description="Các thay đổi thuộc loại &quot;Cần duyệt&quot; sẽ xuất hiện ở đây." />
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="rounded-xl border border-amber-200 bg-white p-4 shadow-2xs dark:border-amber-900/70 dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-amber-600 dark:text-amber-400"><DecisionIcon name={item.icon} /></span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{item.title}</span>
                <span className="text-sm text-slate-600 dark:text-slate-300">·</span>
                <EmployeeNameTag employeeId={item.employeeId} name={item.employeeName} code={item.employeeCode} to={`${employeeProfilePath(item.employeeId)}?tab=work`} nameClassName="font-medium text-sm" />
                <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">· hiệu lực {formatDate(item.effectiveDate)} · {item.legalEntityName}</span>
              </div>
              <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">{item.summary}</p>
              <p className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">Lập bởi {item.createdByName ?? '—'} · {formatUtcDateTime(item.createdAtUtc)}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {item.canApprove ? (
                  <>
                    <Button size="sm" onClick={() => { setComment(''); setDialog({ kind: 'approve', item }); }}><CheckCircle2 className="mr-1 h-4 w-4" /> Duyệt</Button>
                    <Button size="sm" variant="outline" onClick={() => { setComment(''); setDialog({ kind: 'reject', item }); }}><XCircle className="mr-1 h-4 w-4" /> Trả lại</Button>
                  </>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => { setComment(''); setDialog({ kind: 'cancel', item }); }}><Undo2 className="mr-1 h-4 w-4" /> Rút lại</Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => navigate(`${employeeProfilePath(item.employeeId)}?tab=work`)}><ExternalLink className="mr-1 h-4 w-4" /> Mở hồ sơ</Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal
        isOpen={Boolean(dialog)}
        onClose={() => setDialog(null)}
        isDirty={Boolean(comment.trim())}
        title={dialog?.kind === 'approve' ? 'Duyệt và áp dụng quyết định' : dialog?.kind === 'reject' ? 'Trả lại quyết định' : 'Rút lại quyết định'}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDialog(null)}>Đóng</Button>
            <Button variant={dialog?.kind === 'approve' ? 'primary' : 'danger'} isLoading={decide.isPending}
              disabled={dialog?.kind === 'reject' && !comment.trim()}
              onClick={async () => {
                if (!dialog) return;
                try {
                  await decide.mutateAsync({ kind: dialog.kind, id: dialog.item.id, comment: comment.trim() || undefined, rowVersionBase64: dialog.item.rowVersionBase64 });
                  setDialog(null);
                } catch {
                  /* toast đã hiển thị */
                }
              }}>
              {dialog?.kind === 'approve' ? 'Duyệt' : dialog?.kind === 'reject' ? 'Trả lại' : 'Rút lại'}
            </Button>
          </div>
        }
      >
        {dialog && (
          <div className="space-y-3">
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">{dialog.item.summary}</p>
            <Textarea id="pending-comment" label={dialog.kind === 'reject' ? 'Lý do trả lại *' : 'Ý kiến'} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
        )}
      </Modal>
    </>
  );
};
