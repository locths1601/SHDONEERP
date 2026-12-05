import React, { useState } from 'react';
import { CheckCircle2, Send, Undo2, XCircle } from 'lucide-react';
import { BlockSkeleton, Button, QueryErrorState, SideDrawer } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_LABEL } from '@/lib/controlSize';
import { formatUtcDateTime } from '@/lib/utils';
import { FormSection, ISO_WEEKDAYS, formGrid, formatDateVi, isoDayOfWeek, toIsoDate } from '../../shared';
import { HALF_DAY_SESSION_LABELS, HISTORY_ACTION_LABELS, LEAVE_UNIT_LABELS } from '../constants';
import { useCancelLeaveRequest, useDecideLeaveRequest, useLeaveRequestDetail, useSubmitLeaveRequest } from '../hooks/useTaRequests';
import type { TaRequestScope, TaRequestStatus } from '../types';
import { canEmployeeCancel, formatLeaveRange, formatLeaveTotal, timeOfDay } from '../utils/leave';
import { RequestActionDialog, type RequestActionKind } from './RequestActionDialog';
import { RequestAttachmentList } from './RequestAttachmentList';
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

/** Phần của một đơn TA (nghỉ, công tác…) mà quy tắc thao tác cần — mọi loại đơn có chung các trường này. */
export interface TaRequestActionFacts {
  status: TaRequestStatus;
  fromDate: string;
  isMine: boolean;
  canDecide: boolean;
  canHrCancel: boolean;
  canHrSubmit: boolean;
}

/** Việc người đang xem làm được với đơn (dùng chung mọi loại đơn TA) — backend vẫn kiểm lại từng thao tác. */
export function leaveRequestActions(detail: TaRequestActionFacts, scope: TaRequestScope, todayIso: string) {
  const open = detail.status === 'Draft' || detail.status === 'Submitted' || detail.status === 'Approved';
  if (scope === 'hr') {
    return {
      // Đường HR cần quyền duyệt thay; người được giao mà không có quyền thì duyệt ở hộp "Chờ tôi duyệt".
      decide: detail.canDecide && detail.canHrCancel,
      cancel: open && detail.canHrCancel,
      submit: detail.status === 'Draft' && detail.canHrSubmit,
      reasonRequired: true,
    };
  }
  return {
    decide: detail.canDecide,
    cancel: detail.isMine && canEmployeeCancel(detail, todayIso),
    submit: detail.isMine && detail.status === 'Draft',
    reasonRequired: detail.status === 'Approved',
  };
}

/** Chi tiết một đơn nghỉ: nội dung, khoảng nghỉ theo ngày, lịch sử duyệt và các thao tác gửi / duyệt / từ chối / hủy. */
export const LeaveRequestDetailDrawer: React.FC<Props> = ({ requestId, onClose, scope }) => {
  const { data: detail, isLoading, isError, error, refetch } = useLeaveRequestDetail(scope, requestId);
  const decide = useDecideLeaveRequest(scope);
  const cancel = useCancelLeaveRequest(scope);
  const submit = useSubmitLeaveRequest(scope);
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

  return (
    <SideDrawer
      isOpen={Boolean(requestId)}
      onClose={onClose}
      title="Đơn nghỉ"
      subtitle={detail ? `${detail.leaveTypeName} · ${formatLeaveRange(detail)}` : undefined}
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
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được đơn nghỉ" />
      ) : (
        <div className="space-y-3">
          <FormSection title="Nội dung đơn">
            <dl className={formGrid(3)}>
              <Field label="Nhân viên">
                <EmployeeNameTag employeeId={detail.employeeId} name={detail.employeeName ?? detail.employeeCode} code={detail.employeeCode} nameClassName="text-sm" />
                {detail.department && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{detail.department}</p>}
              </Field>
              <Field label="Loại nghỉ">
                <span className="font-mono font-semibold">{detail.leaveTypeCode}</span> — {detail.leaveTypeName}
              </Field>
              <Field label="Thời gian">
                <span className="tabular-nums">{formatLeaveRange(detail)}</span>
              </Field>
              <Field label="Tổng nghỉ">
                <span className="tabular-nums">{formatLeaveTotal(detail.totalDays, detail.totalMinutes, detail.unit)}</span>{' '}
                <Muted>({detail.totalMinutes} phút)</Muted>
              </Field>
              <Field label="Người lập">
                {detail.createdByUserId ? <EmployeeNameTag userId={detail.createdByUserId} name={detail.createdByName ?? 'Tài khoản'} nameClassName="text-sm" /> : <Muted>—</Muted>}
              </Field>
            </dl>
            <dl>
              <Field label="Lý do">{detail.reason ? <span className="whitespace-pre-wrap break-words">{detail.reason}</span> : <Muted>Không ghi</Muted>}</Field>
            </dl>
          </FormSection>

          <FormSection title="Tệp đính kèm">
            <RequestAttachmentList scope={scope} requestType="Leave" requestId={detail.id} count={detail.attachmentCount} />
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

          <FormSection title="Khoảng nghỉ theo ngày" hint="Tính theo ca dự kiến lúc gửi duyệt">
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-1.5 pr-3 font-semibold">Ngày</th>
                    <th className="py-1.5 pr-3 font-semibold">Đơn vị</th>
                    <th className="py-1.5 pr-3 font-semibold">Giờ</th>
                    <th className="py-1.5 text-right font-semibold">Phút</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {detail.intervals.map((i) => (
                    <tr key={i.startAt} className="text-slate-800 dark:text-slate-100">
                      <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">
                        <span className="mr-1 inline-block w-6 text-slate-500 dark:text-slate-400">{ISO_WEEKDAYS[isoDayOfWeek(i.workDate) - 1]?.short}</span>
                        {formatDateVi(i.workDate)}
                      </td>
                      <td className="py-1.5 pr-3">
                        {LEAVE_UNIT_LABELS[i.unit]}
                        {i.halfDaySession ? ` · ${HALF_DAY_SESSION_LABELS[i.halfDaySession]}` : ''}
                      </td>
                      <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">
                        {timeOfDay(i.startAt)}–{timeOfDay(i.endAt)}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{i.minutes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
              ? 'Đơn đã duyệt: sau khi hủy, bảng công của các ngày này được tính lại như không có đơn. Không hoàn tác được — muốn nghỉ lại phải lập đơn mới.'
              : dialog === 'cancel'
                ? 'Đơn đã hủy không gửi lại được — cần thì lập đơn mới.'
                : undefined
          }
          summary={
            <>
              <EmployeeNameTag employeeId={detail.employeeId} name={detail.employeeName ?? detail.employeeCode} code={detail.employeeCode} nameClassName="text-sm" />
              <p className="mt-1 tabular-nums">
                {detail.leaveTypeName} · {formatLeaveRange(detail)} · {formatLeaveTotal(detail.totalDays, detail.totalMinutes, detail.unit)}
              </p>
            </>
          }
          onConfirm={confirm}
        />
      )}
    </SideDrawer>
  );
};
