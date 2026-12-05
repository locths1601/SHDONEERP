import React, { useState } from 'react';
import { CheckCircle2, Send, Undo2, XCircle } from 'lucide-react';
import { BlockSkeleton, Button, QueryErrorState, SideDrawer } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { formatUtcDateTime } from '@/lib/utils';
import { FormSection, formGrid, formatDateVi, toIsoDate } from '../../shared';
import { HISTORY_ACTION_LABELS, OT_COMPENSATION_LABELS, OT_MODE_LABELS } from '../constants';
import { useCancelOtRequest, useDecideOtRequest, useOtRequestDetail, useSubmitOtRequest } from '../hooks/useTaRequests';
import type { TaOtRequestDetail, TaRequestScope } from '../types';
import { formatMinutes } from '../utils/mission';
import { formatOtHoursBreakdown, formatOtRange } from '../utils/ot';
import { leaveRequestActions } from './LeaveRequestDetailDrawer';
import { CompensationBadge, LateRegistrationBadge } from './otColumns';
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

/**
 * Lũy kế làm thêm giờ trong tháng tới ngày của đơn (Q-OT-3: chưa chặn trần OT theo luật, chỉ hiển thị để người duyệt cân
 * nhắc): đã duyệt, đang chờ duyệt (các đơn khác) và đơn này.
 */
export const OtMonthToDate: React.FC<{ detail: Pick<TaOtRequestDetail, 'monthFromDate' | 'workDate' | 'monthApprovedMinutes' | 'monthPendingMinutes' | 'requestedMinutes'> }> = ({ detail }) => {
  const total = detail.monthApprovedMinutes + detail.monthPendingMinutes + detail.requestedMinutes;
  return (
    <div>
      <dl className={formGrid(3)}>
        <Field label="Đã duyệt">
          <span className="tabular-nums">{formatMinutes(detail.monthApprovedMinutes)}</span>
        </Field>
        <Field label="Đang chờ duyệt">
          <span className="tabular-nums">{formatMinutes(detail.monthPendingMinutes)}</span>
        </Field>
        <Field label="Cộng cả đơn này">
          <span className="font-semibold tabular-nums">{formatMinutes(total)}</span>
        </Field>
      </dl>
      <p className={FIELD_HELP}>
        Các đơn làm thêm giờ khác của nhân viên từ {formatDateVi(detail.monthFromDate)} đến {formatDateVi(detail.workDate)}. Hệ thống chưa chặn trần giờ làm thêm theo luật.
      </p>
    </div>
  );
};

/**
 * Chi tiết một đơn làm thêm giờ: nội dung, lũy kế tháng, lịch sử duyệt và các thao tác gửi / duyệt / từ chối / hủy — cùng
 * quy tắc với đơn nghỉ (hủy đơn đã duyệt trước ngày làm thêm; từ ngày đó HR hủy).
 */
export const OtRequestDetailDrawer: React.FC<Props> = ({ requestId, onClose, scope }) => {
  const { data: detail, isLoading, isError, error, refetch } = useOtRequestDetail(scope, requestId);
  const decide = useDecideOtRequest(scope);
  const cancel = useCancelOtRequest(scope);
  const submit = useSubmitOtRequest(scope);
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
      // Lỗi hiện trong hộp thoại (403, 409, lý do bắt buộc…); dữ liệu đơn đã được tải lại.
    }
  };

  return (
    <SideDrawer
      isOpen={Boolean(requestId)}
      onClose={onClose}
      title="Đơn làm thêm giờ"
      subtitle={detail ? `${formatOtRange(detail)} · ${OT_COMPENSATION_LABELS[detail.compensation] ?? detail.compensation}` : undefined}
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
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được đơn làm thêm giờ" />
      ) : (
        <div className="space-y-3">
          <FormSection title="Nội dung đơn">
            <dl className={formGrid(3)}>
              <Field label="Nhân viên">
                <EmployeeNameTag employeeId={detail.employeeId} name={detail.employeeName ?? detail.employeeCode} code={detail.employeeCode} nameClassName="text-sm" />
                {detail.department && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{detail.department}</p>}
              </Field>
              <Field label="Ngày · giờ làm thêm">
                <span className="tabular-nums">{formatOtRange(detail)}</span>
                {detail.isLateRegistration && (
                  <span className="ml-1.5 inline-flex align-middle">
                    <LateRegistrationBadge />
                  </span>
                )}
              </Field>
              <Field label="Cách đăng ký">
                {OT_MODE_LABELS[detail.mode] ?? detail.mode}
                {detail.mode === 'ByHour' && <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatOtHoursBreakdown(detail)}</p>}
              </Field>
              <Field label="Số giờ xin làm thêm">
                <span className="tabular-nums">{formatMinutes(detail.requestedMinutes)}</span>
              </Field>
              <Field label="Hình thức">
                <CompensationBadge value={detail.compensation} />
              </Field>
              <Field label="Người lập">
                {detail.createdByUserId ? <EmployeeNameTag userId={detail.createdByUserId} name={detail.createdByName ?? 'Tài khoản'} nameClassName="text-sm" /> : <Muted>—</Muted>}
              </Field>
            </dl>
            <dl>
              <Field label="Lý do">{detail.reason ? <span className="whitespace-pre-wrap break-words">{detail.reason}</span> : <Muted>Không ghi</Muted>}</Field>
            </dl>
            {detail.compensation === 'CompOff' && (
              <p className={FIELD_HELP}>Nghỉ bù: giờ làm thêm được quy đổi theo hệ số OT vào sổ nghỉ bù, không tính vào giờ OT trả lương.</p>
            )}
          </FormSection>

          <FormSection title="Lũy kế làm thêm giờ trong tháng">
            <OtMonthToDate detail={detail} />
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
              ? 'Đơn đã duyệt: sau khi hủy, giờ làm thêm của đơn không còn được tính. Không hoàn tác được — cần thì lập đơn mới.'
              : dialog === 'cancel'
                ? 'Đơn đã hủy không gửi lại được — cần thì lập đơn mới.'
                : undefined
          }
          summary={
            <>
              <EmployeeNameTag employeeId={detail.employeeId} name={detail.employeeName ?? detail.employeeCode} code={detail.employeeCode} nameClassName="text-sm" />
              <p className="mt-1 tabular-nums">
                {[formatOtRange(detail), OT_COMPENSATION_LABELS[detail.compensation]].filter(Boolean).join(' · ')}
              </p>
              {dialog === 'approve' && (
                <p className="mt-1 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                  Lũy kế tháng (gồm đơn này): {formatMinutes(detail.monthApprovedMinutes + detail.monthPendingMinutes + detail.requestedMinutes)}
                </p>
              )}
            </>
          }
          onConfirm={confirm}
        />
      )}
    </SideDrawer>
  );
};
