import React, { useState } from 'react';
import { CheckCircle2, Send, Undo2, XCircle } from 'lucide-react';
import { BlockSkeleton, Button, QueryErrorState, SideDrawer, StatusBadge } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { formatUtcDateTime } from '@/lib/utils';
import { FormSection, dateOnly, formGrid, formatDateVi, toIsoDate } from '../../shared';
import { EXPLANATION_LOG_STATUS_LABELS, EXPLANATION_MISSING_TYPE_LABELS, HISTORY_ACTION_LABELS } from '../constants';
import { useCancelExplanation, useDecideExplanation, useExplanationDetail, useSubmitExplanation } from '../hooks/useTaRequests';
import type { TaExplanationDetail, TaExplanationLog, TaRequestScope } from '../types';
import { formatExplanationTimes } from '../utils/explanation';
import { timeOfDay } from '../utils/leave';
import { MissingTypeBadge } from './explanationColumns';
import { leaveRequestActions } from './LeaveRequestDetailDrawer';
import { RequestActionDialog, type RequestActionKind } from './RequestActionDialog';
import { RequestStatusBadge } from './RequestStatusBadge';

interface Props {
  requestId: string | null;
  onClose: () => void;
  /** 'me' = chủ đơn / người duyệt được giao; 'hr' = HR (xem, duyệt thay, hủy thay theo quyền). */
  scope: TaRequestScope;
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0">
    <dt className={FIELD_LABEL}>{label}</dt>
    <dd className="min-w-0 text-sm text-slate-900 dark:text-slate-100">{children}</dd>
  </div>
);

const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-slate-500 dark:text-slate-400">{children}</span>;

/** "08:00" hoặc "02:00 · 04/12/2026" khi log thuộc ngày khác ngày giải trình. */
const logTimeLabel = (log: TaExplanationLog, workDate: string) =>
  dateOnly(log.logTime) === dateOnly(workDate) ? timeOfDay(log.logTime) : `${timeOfDay(log.logTime)} · ${formatDateVi(log.logTime)}`;

/** Log chấm công do đơn tạo ra (còn hiệu lực / đã hủy theo đơn) — hoặc lời giải thích vì sao chưa có. */
export const ExplanationLogs: React.FC<{ detail: Pick<TaExplanationDetail, 'status' | 'logs' | 'workDate'> }> = ({ detail }) => {
  if (detail.logs.length === 0) {
    return (
      <p className={FIELD_HELP}>
        {detail.status === 'Approved'
          ? 'Giờ đề xuất đã có log chấm công từ trước nên đơn không tạo thêm log.'
          : 'Log chấm công nguồn "Giải trình" được tạo theo giờ đề xuất khi đơn được duyệt.'}
      </p>
    );
  }
  return (
    <ul className="space-y-1.5">
      {detail.logs.map((log) => (
        <li key={log.id} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-slate-800 dark:text-slate-100">
          <span className="font-semibold tabular-nums">{logTimeLabel(log, detail.workDate)}</span>
          <StatusBadge status={log.status} label={EXPLANATION_LOG_STATUS_LABELS[log.status] ?? log.status} tone={log.status === 'Active' ? 'success' : 'neutral'} size="sm" />
          {log.voidReason && <span className="min-w-0 break-words text-xs text-slate-600 dark:text-slate-300">{log.voidReason}</span>}
        </li>
      ))}
    </ul>
  );
};

/**
 * Chi tiết một đơn giải trình công: nội dung, log chấm công đơn đã tạo, lịch sử duyệt và các thao tác gửi / duyệt / từ chối /
 * hủy. Ngày giải trình luôn đã qua nên đơn đã duyệt chỉ HR hủy được (Q-LEAVE-1) — hủy thì các log của đơn bị hủy theo.
 */
export const ExplanationDetailDrawer: React.FC<Props> = ({ requestId, onClose, scope }) => {
  const { data: detail, isLoading, isError, error, refetch } = useExplanationDetail(scope, requestId);
  const decide = useDecideExplanation(scope);
  const cancel = useCancelExplanation(scope);
  const submit = useSubmitExplanation(scope);
  const [dialog, setDialog] = useState<RequestActionKind | null>(null);

  const actions = detail ? leaveRequestActions({ ...detail, fromDate: detail.workDate }, scope, toIsoDate(new Date())) : null;
  const rowVersion = detail?.rowVersionBase64 ?? '';
  const openDialog = (kind: RequestActionKind) => {
    decide.reset();
    cancel.reset();
    setDialog(kind);
  };

  const confirm = async (text: string) => {
    if (!detail || !dialog) return;
    try {
      if (dialog === 'cancel') await cancel.mutateAsync({ id: detail.id, payload: { reason: text || null, rowVersionBase64: rowVersion } });
      else await decide.mutateAsync({ id: detail.id, approve: dialog === 'approve', payload: { comment: text || null, rowVersionBase64: rowVersion } });
      setDialog(null);
    } catch {
      // Lỗi hiện trong hộp thoại (403, 409 — kể cả log trùng giờ vừa được ghi —, lý do bắt buộc…); dữ liệu đơn đã được tải lại.
    }
  };

  const summary = detail ? [formatDateVi(detail.workDate), EXPLANATION_MISSING_TYPE_LABELS[detail.missingType] ?? detail.missingType, formatExplanationTimes(detail)].filter(Boolean).join(' · ') : '';

  return (
    <SideDrawer
      isOpen={Boolean(requestId)}
      onClose={onClose}
      title="Đơn giải trình công"
      subtitle={detail ? summary : undefined}
      headerActions={detail ? <RequestStatusBadge status={detail.status} size="md" /> : undefined}
      footer={
        detail && actions && (actions.decide || actions.cancel || actions.submit) ? (
          <div className="flex w-full flex-wrap items-center justify-end gap-3">
            {actions.cancel && (
              <Button variant="outline" onClick={() => openDialog('cancel')}>
                <Undo2 className="mr-1.5 h-4 w-4" /> Hủy đơn
              </Button>
            )}
            {actions.submit && (
              <Button isLoading={submit.isPending} onClick={() => submit.mutate({ id: detail.id, rowVersionBase64: rowVersion })}>
                <Send className="mr-1.5 h-4 w-4" /> Gửi duyệt
              </Button>
            )}
            {actions.decide && (
              <>
                <Button variant="danger" onClick={() => openDialog('reject')}>
                  <XCircle className="mr-1.5 h-4 w-4" /> Từ chối
                </Button>
                <Button onClick={() => openDialog('approve')}>
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> Duyệt
                </Button>
              </>
            )}
          </div>
        ) : undefined
      }
    >
      {isLoading ? (
        <BlockSkeleton />
      ) : isError || !detail ? (
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được đơn giải trình" />
      ) : (
        <div className="space-y-3">
          <FormSection title="Nội dung đơn">
            <dl className={formGrid(3)}>
              <Field label="Nhân viên">
                <EmployeeNameTag employeeId={detail.employeeId} name={detail.employeeName ?? detail.employeeCode} code={detail.employeeCode} nameClassName="text-sm" />
                {detail.department && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{detail.department}</p>}
              </Field>
              <Field label="Ngày giải trình">
                <span className="tabular-nums">{formatDateVi(detail.workDate)}</span>
              </Field>
              <Field label="Thiếu chấm công">
                <MissingTypeBadge value={detail.missingType} />
              </Field>
              <Field label="Giờ đề xuất">{formatExplanationTimes(detail) ? <span className="tabular-nums">{formatExplanationTimes(detail)}</span> : <Muted>—</Muted>}</Field>
              <Field label="Người lập">
                {detail.createdByUserId ? <EmployeeNameTag userId={detail.createdByUserId} name={detail.createdByName ?? 'Tài khoản'} nameClassName="text-sm" /> : <Muted>—</Muted>}
              </Field>
            </dl>
            <dl>
              <Field label="Lý do">{detail.reason ? <span className="whitespace-pre-wrap break-words">{detail.reason}</span> : <Muted>Không ghi</Muted>}</Field>
            </dl>
          </FormSection>

          <FormSection title="Log chấm công của đơn">
            <ExplanationLogs detail={detail} />
          </FormSection>

          <FormSection title="Duyệt">
            <dl className={formGrid(3)}>
              {detail.status === 'Submitted' && (
                <Field label="Đang chờ">
                  {detail.approverUserId ? (
                    <EmployeeNameTag userId={detail.approverUserId} name={detail.approverName ?? 'Quản lý trực tiếp'} nameClassName="text-sm" />
                  ) : (
                    'Phòng Nhân sự (người có quyền duyệt)'
                  )}
                </Field>
              )}
              <Field label="Gửi lúc">{detail.submittedAtUtc ? <span className="tabular-nums">{formatUtcDateTime(detail.submittedAtUtc)}</span> : <Muted>Chưa gửi</Muted>}</Field>
              {detail.decidedByUserId && (
                <Field label={detail.status === 'Cancelled' ? 'Người hủy' : 'Người quyết định'}>
                  <EmployeeNameTag userId={detail.decidedByUserId} name={detail.decidedByName ?? 'Tài khoản'} nameClassName="text-sm" />
                  <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatUtcDateTime(detail.decidedAtUtc)}</p>
                </Field>
              )}
            </dl>
            {detail.decisionNote && (
              <dl>
                <Field label="Ý kiến / lý do">
                  <span className="whitespace-pre-wrap break-words">{detail.decisionNote}</span>
                </Field>
              </dl>
            )}
          </FormSection>

          {detail.history.length > 0 && (
            <FormSection title="Lịch sử duyệt">
              <ol className="space-y-2">
                {detail.history.map((h) => (
                  <li key={`${h.action}-${h.occurredAtUtc}`} className="text-sm text-slate-800 dark:text-slate-100">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-semibold">{HISTORY_ACTION_LABELS[h.action] ?? h.action}</span>
                      <EmployeeNameTag userId={h.actorUserId} name={h.actorName ?? 'Tài khoản'} nameClassName="text-sm font-normal" />
                      <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatUtcDateTime(h.occurredAtUtc)}</span>
                    </div>
                    {h.comments && <p className="whitespace-pre-wrap break-words text-xs text-slate-600 dark:text-slate-300">{h.comments}</p>}
                  </li>
                ))}
              </ol>
            </FormSection>
          )}
        </div>
      )}

      {detail && (
        <RequestActionDialog
          kind={dialog}
          onClose={() => setDialog(null)}
          isPending={decide.isPending || cancel.isPending}
          error={dialog === 'cancel' ? cancel.error : decide.error}
          reasonRequired={actions?.reasonRequired}
          consequence={
            dialog === 'cancel' && detail.status === 'Approved'
              ? 'Đơn đã duyệt: các log chấm công do đơn tạo ra sẽ bị hủy và bảng công được tính lại. Không hoàn tác được — cần thì lập đơn mới.'
              : dialog === 'cancel'
                ? 'Đơn đã hủy không gửi lại được — cần thì lập đơn mới.'
                : dialog === 'approve'
                  ? 'Giờ đề xuất sẽ được ghi thành log chấm công nguồn "Giải trình" và bảng công được tính lại.'
                  : undefined
          }
          summary={
            <>
              <EmployeeNameTag employeeId={detail.employeeId} name={detail.employeeName ?? detail.employeeCode} code={detail.employeeCode} nameClassName="text-sm" />
              <p className="mt-1 tabular-nums">{summary}</p>
            </>
          }
          onConfirm={confirm}
        />
      )}
    </SideDrawer>
  );
};
