import React, { useState } from 'react';
import { CheckCircle2, Send, Undo2, XCircle } from 'lucide-react';
import { BlockSkeleton, Button, QueryErrorState, SideDrawer } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_LABEL } from '@/lib/controlSize';
import { formatUtcDateTime } from '@/lib/utils';
import { FormSection, formGrid, toIsoDate } from '../../shared';
import { HISTORY_ACTION_LABELS, LATE_EARLY_REASON_TYPE_LABELS } from '../constants';
import { useCancelLateEarly, useDecideLateEarly, useLateEarlyDetail, useSubmitLateEarly } from '../hooks/useTaRequests';
import type { TaRequestScope } from '../types';
import { formatLateEarlyMinutes, formatLateEarlyRange } from '../utils/lateEarly';
import { LateEarlyReasonBadge } from './lateEarlyColumns';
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

const minutesText = (value: number) => (value > 0 ? <span className="tabular-nums">{value} phút</span> : <Muted>Không xin</Muted>);

/**
 * Chi tiết một đơn vào trễ / ra sớm: khoảng ngày, số phút mỗi phía, lý do, lịch sử duyệt và các thao tác gửi / duyệt / từ chối /
 * hủy. Nhân viên tự hủy được trước ngày bắt đầu; đơn đã duyệt đã bắt đầu chỉ HR hủy được (Q-LEAVE-1). Duyệt hoặc hủy đơn đã
 * duyệt thì bảng công của các ngày trong khoảng được tính lại.
 */
export const LateEarlyRequestDetailDrawer: React.FC<Props> = ({ requestId, onClose, scope }) => {
  const { data: detail, isLoading, isError, error, refetch } = useLateEarlyDetail(scope, requestId);
  const decide = useDecideLateEarly(scope);
  const cancel = useCancelLateEarly(scope);
  const submit = useSubmitLateEarly(scope);
  const [dialog, setDialog] = useState<RequestActionKind | null>(null);

  const actions = detail ? leaveRequestActions(detail, scope, toIsoDate(new Date())) : null;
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
      // Lỗi hiện trong hộp thoại (403, 409, lý do bắt buộc…); dữ liệu đơn đã được tải lại.
    }
  };

  const summary = detail ? [formatLateEarlyRange(detail), formatLateEarlyMinutes(detail)].filter(Boolean).join(' · ') : '';

  return (
    <SideDrawer
      isOpen={Boolean(requestId)}
      onClose={onClose}
      title="Đơn vào trễ / ra sớm"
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
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được đơn vào trễ / ra sớm" />
      ) : (
        <div className="space-y-3">
          <FormSection title="Nội dung đơn">
            <dl className={formGrid(3)}>
              <Field label="Nhân viên">
                <EmployeeNameTag employeeId={detail.employeeId} name={detail.employeeName ?? detail.employeeCode} code={detail.employeeCode} nameClassName="text-sm" />
                {detail.department && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{detail.department}</p>}
              </Field>
              <Field label="Áp dụng">
                <span className="tabular-nums" title={`${detail.dayCount} ngày`}>{formatLateEarlyRange(detail)}</span>
              </Field>
              <Field label="Lý do">
                <LateEarlyReasonBadge value={detail.reasonType} />
              </Field>
              <Field label="Được vào trễ">{minutesText(detail.lateInMinutes)}</Field>
              <Field label="Được ra sớm">{minutesText(detail.earlyOutMinutes)}</Field>
              <Field label="Người lập">
                {detail.createdByUserId ? <EmployeeNameTag userId={detail.createdByUserId} name={detail.createdByName ?? 'Tài khoản'} nameClassName="text-sm" /> : <Muted>—</Muted>}
              </Field>
            </dl>
            <dl>
              <Field label="Ghi chú">{detail.reason ? <span className="whitespace-pre-wrap break-words">{detail.reason}</span> : <Muted>Không ghi</Muted>}</Field>
            </dl>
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
              ? 'Đơn đã duyệt: số phút của đơn thôi được cộng vào ngưỡng miễn trễ / sớm và bảng công các ngày trong đơn được tính lại. Không hoàn tác được — cần thì lập đơn mới.'
              : dialog === 'cancel'
                ? 'Đơn đã hủy không gửi lại được — cần thì lập đơn mới.'
                : dialog === 'approve'
                  ? 'Số phút của đơn được cộng vào ngưỡng miễn trễ / sớm của mọi ngày trong khoảng và bảng công được tính lại.'
                  : undefined
          }
          summary={
            <>
              <EmployeeNameTag employeeId={detail.employeeId} name={detail.employeeName ?? detail.employeeCode} code={detail.employeeCode} nameClassName="text-sm" />
              <p className="mt-1 tabular-nums">{summary}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300">{LATE_EARLY_REASON_TYPE_LABELS[detail.reasonType] ?? detail.reasonType}</p>
            </>
          }
          onConfirm={confirm}
        />
      )}
    </SideDrawer>
  );
};
