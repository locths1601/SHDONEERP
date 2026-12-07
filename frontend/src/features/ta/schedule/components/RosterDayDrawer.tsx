import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, CheckCircle2, Eye, Repeat, XCircle } from 'lucide-react';
import { Button, Can, SideDrawer, Skeleton } from '@/components/common';
import { SheetTitle } from '@/components/ui/sheet';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import {
  LateEarlyRequestDetailDrawer,
  LeaveRequestDetailDrawer,
  MissionRequestDetailDrawer,
  OtRequestDetailDrawer,
  RequestActionDialog,
  RequestStatusBadge,
} from '../../requests';
import { dateOnly } from '../../shared';
import { TA_SCHEDULE_EDIT_PERMISSION } from '../constants';
import { invalidateRosterOverlay, useRosterDecide } from '../hooks/useRosterDecide';
import type { TaRosterDay, TaRosterRequest, TaRosterRequestType, TaRosterRow } from '../types';
import { toResolvedDay } from '../utils/roster';
import { rosterModeRequests, rosterRequestCard } from '../utils/rosterOverlay';
import { DayDetail } from './ResolvedDayParts';

/** Đơn của ô: đang tải (lần đầu / còn của trang trước), lỗi tải, hoặc đã có (kể cả rỗng). */
export type RosterDayRequestsState = 'loading' | 'error' | 'ready';

export interface RosterDayDrawerProps {
  /** Ô đang mở; null = đóng. */
  row: TaRosterRow | null;
  day: TaRosterDay | null;
  /** Đơn của ô, đọc từ cùng bảng `groupRosterRequests` mà lưới dùng. */
  requests: readonly TaRosterRequest[];
  requestsState?: RosterDayRequestsState;
  onRequestsRetry?: () => void;
  today: string;
  onClose: () => void;
  onChangeShift: (row: TaRosterRow, day: TaRosterDay) => void;
  /**
   * Gán phép nhanh cho ngày này (spec §9 — chế độ Nghỉ phép, người có `ta.leave_request.create`): nút "Gán phép" ở khối Đơn.
   * Không truyền = không có nút (như hôm nay).
   */
  onAssignLeave?: (row: TaRosterRow, day: TaRosterDay) => void;
}

type DecisionKind = 'approve' | 'reject';

const CARD = 'rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 short:p-2.5';
const BLOCK_TITLE = 'text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400';

const ddMm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const ddMmYyyy = (iso: string) => `${ddMm(iso)}/${iso.slice(0, 4)}`;
const sameRequest = (a: Pick<TaRosterRequest, 'requestType' | 'requestId'>, b: Pick<TaRosterRequest, 'requestType' | 'requestId'>) =>
  a.requestType === b.requestType && a.requestId === b.requestId;

/**
 * Ngăn chi tiết một ô của bảng phân ca (spec roster overlay §6.4): khối **Ca** (ca đã tính + "Đổi ca ngày này" cho người có
 * quyền sửa lịch) và mỗi đơn của ngày một thẻ — "Xem đơn" mở ngăn chi tiết đơn hiện có theo `detailScope` của dòng,
 * "Duyệt" / "Từ chối" (chỉ khi `canDecide`) đi qua đúng API duyệt của màn Đơn từ theo `decideRoute`. Lỗi 409 / đơn không còn
 * chờ duyệt / kỳ khoá hiện trong hộp thoại như màn Đơn từ; xong thì bảng, đơn và dòng tổng được tải lại.
 * Nút nhắc người duyệt: đợt sau (không vẽ gì).
 */
export function RosterDayDrawer({
  row,
  day,
  requests,
  requestsState = 'ready',
  onRequestsRetry,
  today,
  onClose,
  onChangeShift,
  onAssignLeave,
}: RosterDayDrawerProps) {
  const queryClient = useQueryClient();
  const decider = useRosterDecide();
  const isOpen = Boolean(row && day);
  // Giữ ô vừa đóng để nội dung không biến mất giữa hiệu ứng đóng.
  const shown = useRef<{ row: TaRosterRow; day: TaRosterDay } | null>(null);
  if (row && day) shown.current = { row, day };
  const cell = shown.current;

  const [dialog, setDialog] = useState<{ kind: DecisionKind; request: TaRosterRequest } | null>(null);
  const [detail, setDetail] = useState<{ type: TaRosterRequestType; id: string; scope: 'hr' | 'me' } | null>(null);
  const cellKey = row && day ? `${row.employeeId}|${dateOnly(day.workDate)}` : null;
  useEffect(() => {
    setDialog(null);
    setDetail(null);
  }, [cellKey]);

  const ordered = useMemo(() => rosterModeRequests(requests, 'overview'), [requests]);
  // Sau khi tải lại (vd. xung đột phiên bản), lần bấm tiếp theo phải dùng dòng MỚI của đơn (phiên bản dòng mới).
  const liveRow = dialog ? requests.find((r) => sameRequest(r, dialog.request)) ?? null : null;
  const live = liveRow ?? dialog?.request ?? null;
  // Dòng mới không còn duyệt được (người khác vừa xử lý, hết quyền) hoặc đã rời ngày này → khoá nút xác nhận, nói rõ lý do.
  const blockedReason = !dialog
    ? undefined
    : !liveRow
      ? 'Đơn không còn trong ngày này (đã được xử lý hoặc đổi ngày). Đóng hộp thoại để xem dữ liệu mới.'
      : !liveRow.canDecide || !liveRow.decideRoute
        ? 'Bạn không còn duyệt được đơn này (đơn đã được xử lý hoặc không còn chờ bạn duyệt). Đóng hộp thoại để xem trạng thái mới.'
        : undefined;

  const ask = (kind: DecisionKind, request: TaRosterRequest) => {
    decider.reset();
    setDialog({ kind, request });
  };
  const closeDetail = () => {
    setDetail(null);
    // Ngăn chi tiết đơn có nút duyệt / huỷ riêng (làm mới khu vực đơn từ) — làm mới cả bảng phân ca.
    void invalidateRosterOverlay(queryClient);
  };

  if (!cell) return null;
  const date = dateOnly(cell.day.workDate);
  const { row: r, day: d } = cell;
  const subtitle = [r.jobTitle, r.orgUnitName].filter(Boolean).join(' · ') || `Lịch ngày ${ddMmYyyy(date)}`;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={
        <SheetTitle className="flex min-w-0 items-center gap-2 text-base font-bold text-foreground short:text-sm">
          <span className="shrink-0 tabular-nums">{ddMm(date)}</span>
          <span aria-hidden className="text-slate-400">
            ·
          </span>
          <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName} code={r.employeeCode} nameClassName="text-base short:text-sm" />
        </SheetTitle>
      }
      subtitle={subtitle}
    >
      <div className="space-y-3" data-testid="ta-roster-day-drawer">
        <section className={CARD} aria-label="Ca">
          <div className="mb-2 flex min-w-0 items-center justify-between gap-2">
            <h3 className={BLOCK_TITLE}>Ca</h3>
            <Can permission={TA_SCHEDULE_EDIT_PERMISSION}>
              <Button
                size="sm"
                variant="outline"
                disabled={!d.hasEmployment}
                title={d.hasEmployment ? 'Đổi ca của nhân viên trong ngày này' : 'Nhân viên không có quá trình công tác trong ngày này'}
                onClick={() => onChangeShift(r, d)}
              >
                <Repeat className="mr-1 h-3.5 w-3.5" /> Đổi ca ngày này
              </Button>
            </Can>
          </div>
          <DayDetail day={toResolvedDay(r, d)} today={today} />
        </section>

        {requestsState === 'loading' ? (
          <section className={CARD} aria-label="Đơn trong ngày" aria-busy="true" data-testid="ta-roster-day-requests-loading">
            <Skeleton className="mb-2 h-3 w-16" />
            <Skeleton className="h-10 w-full" />
          </section>
        ) : requestsState === 'error' ? (
          <section role="alert" className={CARD} data-testid="ta-roster-day-requests-error">
            <p className="text-sm text-amber-700 dark:text-amber-300">
              Không tải được đơn nghỉ / OT của ngày này
              {onRequestsRetry && (
                <Button variant="link" size="xs" className="px-1" onClick={onRequestsRetry}>
                  Thử lại
                </Button>
              )}
            </p>
          </section>
        ) : (
          (ordered.length > 0 || onAssignLeave) && (
            <section aria-label="Đơn trong ngày" className="space-y-2">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <h3 className={BLOCK_TITLE}>Đơn</h3>
                {onAssignLeave && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!d.hasEmployment}
                    title={d.hasEmployment ? 'Lập đơn nghỉ cho nhân viên trong ngày này' : 'Nhân viên không có quá trình công tác trong ngày này'}
                    onClick={() => onAssignLeave(r, d)}
                  >
                    <CalendarPlus className="mr-1 h-3.5 w-3.5" /> Gán phép
                  </Button>
                )}
              </div>
              {ordered.length > 0 && (
                <ul className="space-y-2">
                  {ordered.map((req) => (
                    <RequestCard key={`${req.requestType}-${req.requestId}`} request={req} onAsk={ask} onView={setDetail} />
                  ))}
                </ul>
              )}
            </section>
          )
        )}
      </div>

      <LeaveRequestDetailDrawer requestId={detail?.type === 'Leave' ? detail.id : null} onClose={closeDetail} scope={detail?.scope ?? 'hr'} />
      <MissionRequestDetailDrawer requestId={detail?.type === 'Mission' ? detail.id : null} onClose={closeDetail} scope={detail?.scope ?? 'hr'} />
      <OtRequestDetailDrawer requestId={detail?.type === 'Ot' ? detail.id : null} onClose={closeDetail} scope={detail?.scope ?? 'hr'} />
      <LateEarlyRequestDetailDrawer requestId={detail?.type === 'LateEarly' ? detail.id : null} onClose={closeDetail} scope={detail?.scope ?? 'hr'} />

      <RequestActionDialog
        kind={dialog?.kind ?? null}
        onClose={() => setDialog(null)}
        isPending={decider.isPending}
        error={decider.error}
        blockedReason={blockedReason}
        summary={
          live && (
            <>
              <EmployeeNameTag employeeId={r.employeeId} name={r.employeeName} code={r.employeeCode} nameClassName="text-sm" />
              <p className="mt-1 tabular-nums">
                {ddMmYyyy(date)} · {rosterRequestCard(live).label} · {rosterRequestCard(live).detail}
              </p>
            </>
          )
        }
        onConfirm={async (text) => {
          if (!dialog || !liveRow || blockedReason) return;
          try {
            await decider.decide(liveRow, dialog.kind === 'approve', text || null);
            setDialog(null);
          } catch {
            // Lỗi hiện trong hộp thoại (403, 409, đơn không còn chờ duyệt, kỳ khoá…); bảng và đơn đã được tải lại.
          }
        }}
      />
    </SideDrawer>
  );
}

function RequestCard({
  request,
  onAsk,
  onView,
}: {
  request: TaRosterRequest;
  onAsk: (kind: DecisionKind, request: TaRosterRequest) => void;
  onView: (target: { type: TaRosterRequestType; id: string; scope: 'hr' | 'me' }) => void;
}) {
  const { label, detail } = rosterRequestCard(request);
  const canDecide = request.canDecide && Boolean(request.decideRoute);
  const scope = request.detailScope;
  return (
    <li
      className={`${CARD} flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3`}
      data-testid={`ta-roster-request-${request.requestType}-${request.requestId}`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-100" title={label}>
            {label}
          </span>
          <RequestStatusBadge status={request.status} />
        </div>
        <p className="truncate text-xs tabular-nums text-slate-600 dark:text-slate-300" title={detail}>
          {detail}
        </p>
      </div>
      {(scope || canDecide) && (
        <div className="flex shrink-0 items-center gap-2">
          {scope && (
            <Button size="sm" variant="ghost" title="Mở chi tiết đơn" onClick={() => onView({ type: request.requestType, id: request.requestId, scope })}>
              <Eye className="mr-1 h-3.5 w-3.5" /> Xem đơn
            </Button>
          )}
          {canDecide && (
            <>
              <Button size="sm" variant="outline" onClick={() => onAsk('reject', request)}>
                <XCircle className="mr-1 h-3.5 w-3.5" /> Từ chối
              </Button>
              <Button size="sm" onClick={() => onAsk('approve', request)}>
                <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Duyệt
              </Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

