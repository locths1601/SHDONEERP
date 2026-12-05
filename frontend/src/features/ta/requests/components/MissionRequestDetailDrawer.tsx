import React, { useState } from 'react';
import { CheckCircle2, Send, Undo2, XCircle } from 'lucide-react';
import { BlockSkeleton, Button, QueryErrorState, SideDrawer } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_LABEL } from '@/lib/controlSize';
import { formatUtcDateTime } from '@/lib/utils';
import { FormSection, ISO_WEEKDAYS, dateOnly, formGrid, formatDateVi, isoDayOfWeek, toIsoDate } from '../../shared';
import { HISTORY_ACTION_LABELS, MISSION_KIND_LABELS, MISSION_UNIT_LABELS } from '../constants';
import { useCancelMissionRequest, useDecideMissionRequest, useMissionRequestDetail, useSubmitMissionRequest } from '../hooks/useTaRequests';
import type { TaRequestScope } from '../types';
import { timeOfDay } from '../utils/leave';
import { formatMinutes, formatMissionCost, formatMissionRange, formatMissionTotal } from '../utils/mission';
import { leaveRequestActions } from './LeaveRequestDetailDrawer';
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

/**
 * Chi tiết một đơn công tác / làm việc từ xa: nội dung, khoảng công tác theo ngày, tệp đính kèm (tải về được), lịch sử duyệt
 * và các thao tác gửi / duyệt / từ chối / hủy — cùng quy tắc với đơn nghỉ.
 */
export const MissionRequestDetailDrawer: React.FC<Props> = ({ requestId, onClose, scope }) => {
  const { data: detail, isLoading, isError, error, refetch } = useMissionRequestDetail(scope, requestId);
  const decide = useDecideMissionRequest(scope);
  const cancel = useCancelMissionRequest(scope);
  const submit = useSubmitMissionRequest(scope);
  const [dialog, setDialog] = useState<RequestActionKind | null>(null);

  // Quy tắc thao tác (ai gửi / duyệt / hủy, hủy đơn đã duyệt trước ngày đầu) dùng chung với đơn nghỉ — Q-LEAVE-1.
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

  const cost = detail ? formatMissionCost(detail.estimatedCost, detail.currencyCode) : '';

  return (
    <SideDrawer
      isOpen={Boolean(requestId)}
      onClose={onClose}
      title="Đơn công tác"
      subtitle={detail ? `${MISSION_KIND_LABELS[detail.missionKind] ?? detail.missionKind} · ${formatMissionRange(detail)}` : undefined}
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
        <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được đơn công tác" />
      ) : (
        <div className="space-y-3">
          <FormSection title="Nội dung đơn">
            <dl className={formGrid(3)}>
              <Field label="Nhân viên">
                <EmployeeNameTag employeeId={detail.employeeId} name={detail.employeeName ?? detail.employeeCode} code={detail.employeeCode} nameClassName="text-sm" />
                {detail.department && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{detail.department}</p>}
              </Field>
              <Field label="Loại">{MISSION_KIND_LABELS[detail.missionKind] ?? detail.missionKind}</Field>
              <Field label="Thời gian">
                <span className="tabular-nums">{formatMissionRange(detail)}</span>{' '}
                <Muted>({MISSION_UNIT_LABELS[detail.unit] ?? detail.unit})</Muted>
              </Field>
              <Field label={detail.missionKind === 'Wfh' ? 'Nơi làm việc' : 'Địa điểm'}>
                {detail.location ? <span className="break-words">{detail.location}</span> : <Muted>Không ghi</Muted>}
                {detail.countryCode && <span className="ml-1 font-mono text-xs font-semibold">({detail.countryCode})</span>}
              </Field>
              <Field label="Tổng thời gian">
                <span className="tabular-nums">{formatMissionTotal(detail.unit, detail.totalMinutes, detail.dayCount)}</span>{' '}
                <Muted>({formatMinutes(detail.totalMinutes)})</Muted>
              </Field>
              <Field label="Chi phí dự kiến">{cost ? <span className="tabular-nums">{cost}</span> : <Muted>Không có</Muted>}</Field>
              <Field label="Người liên hệ">
                {detail.contactName || detail.contactPhone ? (
                  <span className="break-words">{[detail.contactName, detail.contactPhone].filter(Boolean).join(' · ')}</span>
                ) : (
                  <Muted>Không ghi</Muted>
                )}
              </Field>
              <Field label="Người lập">
                {detail.createdByUserId ? <EmployeeNameTag userId={detail.createdByUserId} name={detail.createdByName ?? 'Tài khoản'} nameClassName="text-sm" /> : <Muted>—</Muted>}
              </Field>
            </dl>
            <dl>
              <Field label="Mục đích">{detail.purpose ? <span className="whitespace-pre-wrap break-words">{detail.purpose}</span> : <Muted>Không ghi</Muted>}</Field>
            </dl>
          </FormSection>

          <FormSection title="Tệp đính kèm">
            <RequestAttachmentList scope={scope} requestType="Mission" requestId={detail.id} count={detail.attachmentCount} />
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

          <FormSection
            title="Khoảng công tác theo ngày"
            hint={detail.unit === 'Hour' ? 'Đúng giờ đã nhập' : 'Tính theo ca dự kiến lúc gửi duyệt'}
          >
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[360px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-1.5 pr-3 font-semibold">Ngày</th>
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
                      <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">
                        {timeOfDay(i.startAt)}–{timeOfDay(i.endAt)}
                        {dateOnly(i.endAt) > dateOnly(i.startAt) && <Muted> (hôm sau)</Muted>}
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
              ? 'Đơn đã duyệt: sau khi hủy, đơn không còn hiệu lực trên bảng công. Không hoàn tác được — cần thì lập đơn mới.'
              : dialog === 'cancel'
                ? 'Đơn đã hủy không gửi lại được — cần thì lập đơn mới.'
                : undefined
          }
          summary={
            <>
              <EmployeeNameTag employeeId={detail.employeeId} name={detail.employeeName ?? detail.employeeCode} code={detail.employeeCode} nameClassName="text-sm" />
              <p className="mt-1 tabular-nums">
                {[MISSION_KIND_LABELS[detail.missionKind] ?? detail.missionKind, detail.location, formatMissionRange(detail)].filter(Boolean).join(' · ')}
              </p>
            </>
          }
          onConfirm={confirm}
        />
      )}
    </SideDrawer>
  );
};
