import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, ClipboardCheck, Eye, XCircle } from 'lucide-react';
import { BlockSkeleton, Button, CustomSelect, EmptyState, QueryErrorState, StatusBadge } from '@/components/common';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { formatUtcDateTime } from '@/lib/utils';
import { ALL_SCOPES } from '../../shared';
import { EXPLANATION_MISSING_TYPE_LABELS, LATE_EARLY_REASON_TYPE_LABELS, LISTED_REQUEST_TYPES, MISSION_KIND_LABELS, OT_COMPENSATION_LABELS, REQUEST_TYPE_LABELS, REQUEST_TYPE_TONES } from '../constants';
import { useDecideExplanation, useDecideLateEarly, useDecideLeaveRequest, useDecideMissionRequest, useDecideOtRequest, usePendingTaRequests } from '../hooks/useTaRequests';
import type { TaExplanationMissingType, TaLateEarlyReasonType, TaListedRequestType, TaMissionKind, TaOtCompensation, TaRequestInboxItem } from '../types';
import { formatLeaveRange, formatLeaveTotal } from '../utils/leave';
import { formatLateEarlyMinutes } from '../utils/lateEarly';
import { formatMinutes } from '../utils/mission';
import { approvalLevelBadge } from '../utils/approvalLevels';
import { ExplanationDetailDrawer } from './ExplanationDetailDrawer';
import { LateEarlyRequestDetailDrawer } from './LateEarlyRequestDetailDrawer';
import { LeaveRequestDetailDrawer } from './LeaveRequestDetailDrawer';
import { MissionRequestDetailDrawer } from './MissionRequestDetailDrawer';
import { OtRequestDetailDrawer } from './OtRequestDetailDrawer';
import { RequestActionDialog } from './RequestActionDialog';

/** Số đơn TA đang chờ người đăng nhập duyệt — dùng cho số đếm trên tab của hộp "Chờ tôi duyệt". */
export const usePendingTaRequestCount = (): number => usePendingTaRequests().data?.length ?? 0;

const rangeOf = (item: TaRequestInboxItem) => formatLeaveRange({ fromDate: item.fromDate, toDate: item.toDate, unit: null, halfDaySession: null });

/**
 * Tóm tắt một dòng của đơn chờ duyệt: đơn nghỉ = loại nghỉ · ngày · số ngày; đơn công tác = loại công tác · ngày · giờ;
 * đơn làm thêm giờ = hình thức · ngày · số giờ; đơn giải trình = phía bị thiếu chấm công · ngày; đơn vào trễ / ra sớm = lý do ·
 * khoảng ngày · số phút mỗi phía.
 */
export function inboxSummary(item: TaRequestInboxItem): string {
  if (item.requestType === 'LateEarly') {
    return [LATE_EARLY_REASON_TYPE_LABELS[item.title as TaLateEarlyReasonType] ?? item.title, rangeOf(item), formatLateEarlyMinutes(item)].filter(Boolean).join(' · ');
  }
  if (item.requestType === 'Explanation') {
    return [EXPLANATION_MISSING_TYPE_LABELS[item.title as TaExplanationMissingType] ?? item.title, rangeOf(item)].filter(Boolean).join(' · ');
  }
  if (item.requestType === 'Ot') {
    return [OT_COMPENSATION_LABELS[item.title as TaOtCompensation] ?? item.title, rangeOf(item), item.totalMinutes ? formatMinutes(item.totalMinutes) : null].filter(Boolean).join(' · ');
  }
  if (item.requestType === 'Mission') {
    return [MISSION_KIND_LABELS[item.title as TaMissionKind] ?? item.title, rangeOf(item), item.totalMinutes ? formatMinutes(item.totalMinutes) : null].filter(Boolean).join(' · ');
  }
  return [item.title, rangeOf(item), item.totalDays != null ? formatLeaveTotal(item.totalDays, item.totalMinutes, null) : null].filter(Boolean).join(' · ');
}

const asListedType = (value: string | null): TaListedRequestType | undefined => LISTED_REQUEST_TYPES.find((t) => t === value);

/**
 * Tab "Đơn chấm công" của hộp "Chờ tôi duyệt": đơn TA (nghỉ, công tác, làm thêm giờ, giải trình, vào trễ / ra sớm) được giao cho bạn và đơn chưa có người duyệt mà bạn
 * có quyền duyệt thay. Lọc theo loại đơn (giữ trên URL: `taType`); duyệt / từ chối ngay trên dòng hoặc mở chi tiết.
 */
export const PendingTaRequestsPanel: React.FC = () => {
  const { data: items = [], isLoading, isError, error, refetch } = usePendingTaRequests();
  const decideLeave = useDecideLeaveRequest('me');
  const decideMission = useDecideMissionRequest('me');
  const decideOt = useDecideOtRequest('me');
  const decideExplanation = useDecideExplanation('me');
  const decideLateEarly = useDecideLateEarly('me');
  const [params, setParams] = useSearchParams();
  const typeFilter = asListedType(params.get('taType'));
  const [open, setOpen] = useState<{ type: TaListedRequestType; id: string } | null>(null);
  const [dialog, setDialog] = useState<{ kind: 'approve' | 'reject'; item: TaRequestInboxItem } | null>(null);

  const setTypeFilter = (next: string | null) => {
    const updated = new URLSearchParams(params);
    if (next && next !== ALL_SCOPES) updated.set('taType', next);
    else updated.delete('taType');
    setParams(updated, { replace: true });
  };

  // Mỗi loại đơn duyệt qua endpoint của mình (cùng nhân duyệt phía sau).
  const decide = { Mission: decideMission, Ot: decideOt, Explanation: decideExplanation, LateEarly: decideLateEarly }[dialog?.item.requestType as string] ?? decideLeave;
  // Sau một lần xung đột phiên bản danh sách được tải lại: lần bấm tiếp theo phải dùng phiên bản dòng MỚI của đơn.
  const liveItem = dialog ? (items.find((i) => i.requestId === dialog.item.requestId && i.requestType === dialog.item.requestType) ?? dialog.item) : null;

  const ask = (kind: 'approve' | 'reject', item: TaRequestInboxItem) => {
    decideLeave.reset();
    decideMission.reset();
    decideOt.reset();
    decideExplanation.reset();
    decideLateEarly.reset();
    setDialog({ kind, item });
  };

  if (isLoading) return <BlockSkeleton />;
  if (isError) return <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được đơn chấm công chờ duyệt" />;

  const countOf = (type: TaListedRequestType) => items.filter((i) => i.requestType === type).length;
  const visible = typeFilter ? items.filter((i) => i.requestType === typeFilter) : items;

  return (
    <>
      {items.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" />}
          title="Không có đơn chấm công nào chờ bạn duyệt"
          description="Đơn nghỉ, công tác, làm thêm giờ, vào trễ / ra sớm và giải trình công của nhân viên do bạn quản lý trực tiếp sẽ hiện ở đây khi họ gửi duyệt."
        />
      ) : (
        <div className="space-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="w-56 shrink-0">
              <CustomSelect
                options={[
                  { value: ALL_SCOPES, label: `Mọi loại đơn (${items.length})` },
                  ...LISTED_REQUEST_TYPES.map((t) => ({ value: t, label: `${REQUEST_TYPE_LABELS[t]} (${countOf(t)})` })),
                ]}
                value={typeFilter ?? ALL_SCOPES}
                onChange={(next) => setTypeFilter(next)}
                isClearable={false}
                size="sm"
                ariaLabel="Lọc theo loại đơn"
                title="Lọc theo loại đơn"
              />
            </div>
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-6 w-6" />}
              title={`Không có ${REQUEST_TYPE_LABELS[typeFilter!].toLowerCase()} nào chờ bạn duyệt`}
              description="Các loại đơn khác vẫn đang chờ — bỏ lọc để xem."
              action={
                <Button size="sm" variant="outline" onClick={() => setTypeFilter(null)}>
                  Xem mọi loại đơn
                </Button>
              }
            />
          ) : (
            <ul className="space-y-2">
              {visible.map((item) => {
                const listed = asListedType(item.requestType);
                return (
                  <li
                    key={`${item.requestType}-${item.requestId}`}
                    className="flex flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 lg:flex-row lg:items-center lg:gap-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <StatusBadge status={item.requestType} label={REQUEST_TYPE_LABELS[item.requestType] ?? item.requestType} tone={listed ? REQUEST_TYPE_TONES[listed] : 'info'} size="sm" />
                        <EmployeeNameTag employeeId={item.employeeId} name={item.employeeName ?? item.employeeCode} code={item.employeeCode} nameClassName="text-sm" />
                        {!item.assignedToMe && <StatusBadge status="Unassigned" label="Chưa có người duyệt" tone="warning" size="sm" />}
                        {approvalLevelBadge(item) && (
                          <span title={item.approvalLevelName ? `Cấp duyệt bổ sung: ${item.approvalLevelName}` : 'Cấp quản lý trực tiếp — đơn còn cấp duyệt sau'}>
                            <StatusBadge status="ApprovalLevel" label={approvalLevelBadge(item)!} tone="purple" size="sm" />
                          </span>
                        )}
                      </div>
                      <p className="text-sm tabular-nums text-slate-700 dark:text-slate-200">{inboxSummary(item)}</p>
                      {item.reason && <p className="line-clamp-2 break-words text-xs text-slate-600 dark:text-slate-300" title={item.reason}>{item.reason}</p>}
                      <p className="truncate text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {[item.department, item.legalEntityName, item.submittedAtUtc ? `gửi ${formatUtcDateTime(item.submittedAtUtc)}` : null].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {listed && (
                      <div className="flex shrink-0 items-center gap-2">
                        <Button size="sm" variant="ghost" onClick={() => setOpen({ type: listed, id: item.requestId })} title="Xem chi tiết đơn" aria-label={`Xem chi tiết đơn của ${item.employeeName ?? item.employeeCode}`}>
                          <Eye className="h-4 w-4 sm:mr-1" />
                          <span className="hidden sm:inline">Chi tiết</span>
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => ask('reject', item)}>
                          <XCircle className="mr-1 h-4 w-4" /> Từ chối
                        </Button>
                        <Button size="sm" onClick={() => ask('approve', item)}>
                          <CheckCircle2 className="mr-1 h-4 w-4" /> Duyệt
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <LeaveRequestDetailDrawer requestId={open?.type === 'Leave' ? open.id : null} onClose={() => setOpen(null)} scope="me" />
      <MissionRequestDetailDrawer requestId={open?.type === 'Mission' ? open.id : null} onClose={() => setOpen(null)} scope="me" />
      <OtRequestDetailDrawer requestId={open?.type === 'Ot' ? open.id : null} onClose={() => setOpen(null)} scope="me" />
      <ExplanationDetailDrawer requestId={open?.type === 'Explanation' ? open.id : null} onClose={() => setOpen(null)} scope="me" />
      <LateEarlyRequestDetailDrawer requestId={open?.type === 'LateEarly' ? open.id : null} onClose={() => setOpen(null)} scope="me" />

      <RequestActionDialog
        kind={dialog?.kind ?? null}
        onClose={() => setDialog(null)}
        isPending={decide.isPending}
        error={decide.error}
        summary={
          dialog && (
            <>
              <EmployeeNameTag employeeId={dialog.item.employeeId} name={dialog.item.employeeName ?? dialog.item.employeeCode} code={dialog.item.employeeCode} nameClassName="text-sm" />
              <p className="mt-1 tabular-nums">{inboxSummary(dialog.item)}</p>
            </>
          )
        }
        onConfirm={async (text) => {
          if (!dialog || !liveItem) return;
          try {
            await decide.mutateAsync({
              id: liveItem.requestId,
              approve: dialog.kind === 'approve',
              payload: { comment: text || null, rowVersionBase64: liveItem.rowVersionBase64 ?? '' },
            });
            setDialog(null);
          } catch {
            // Lỗi hiện trong hộp thoại; danh sách đã được tải lại.
          }
        }}
      />
    </>
  );
};
