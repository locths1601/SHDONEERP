import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button, ConfirmDialog, Input, SideDrawer, StatusBadge } from '@/components/common';
import { MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { FIELD_LABEL, FORM_SECTION } from '@/lib/controlSize';
import { formatUtcDate } from '@/lib/utils';
import { ReasonDialog } from '../../newsfeed/components/ReasonDialog';
import { useCancelStationeryRequest, useIssueStationeryRequest, useRejectStationeryRequest, useStationeryRequest } from '../hooks/useStationery';
import { qty, REQUEST_STATUS_LABEL, REQUEST_STATUS_TONE } from '../stationeryUi';
import type { StationeryRequestDetail } from '../types';

interface Props {
  requestId: string | null;
  onClose: () => void;
}

/**
 * Chi tiết đề nghị VPP. Người lập: hủy khi còn chờ cấp. Hành chính (quyền duyệt cấp tại pháp nhân): sửa số thực cấp từng dòng
 * (0..số xin, không quá tồn), cấp phát — tồn kho trừ đúng số thực cấp — hoặc từ chối kèm lý do (HC-V04).
 */
export function RequestDetailDrawer({ requestId, onClose }: Props) {
  const detail = useStationeryRequest(requestId);
  const request = detail.data;
  const [draft, setDraft] = useState<IssueDraft>({ lines: {}, note: '' });

  useEffect(() => {
    if (!request) return;
    // Mặc định cấp đủ số xin nếu tồn đủ, không thì cấp hết phần tồn còn lại.
    setDraft({
      lines: Object.fromEntries(request.lines.map((l) => [l.id, String(Math.min(l.requestedQuantity, Math.max(0, l.onHand)))])),
      note: '',
    });
  }, [request?.id, request?.rowVersionBase64]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <SideDrawer
      isOpen={!!requestId}
      onClose={onClose}
      title="Đề nghị văn phòng phẩm"
      footer={request ? <DetailFooter request={request} draft={draft} onClose={onClose} /> : undefined}
    >
      {detail.isLoading && <p className="text-sm text-muted-foreground">Đang tải…</p>}
      {detail.isError && <QueryErrorState error={detail.error} onRetry={() => void detail.refetch()} title="Không mở được đề nghị" />}
      {request && <DetailBody request={request} draft={draft} onDraftChange={setDraft} />}
    </SideDrawer>
  );
}

/** Số thực cấp đang nhập (theo mã dòng) và ghi chú cấp phát — thân ngăn kéo nhập, chân ngăn kéo gửi. */
interface IssueDraft {
  lines: Record<string, string>;
  note: string;
}

const lineMax = (l: { requestedQuantity: number; onHand: number }) => Math.max(0, Math.min(l.requestedQuantity, l.onHand));
const isValidIssue = (value: string | undefined, l: { requestedQuantity: number; onHand: number }) => {
  const v = Number(value ?? '');
  return value !== undefined && value.trim() !== '' && Number.isInteger(v) && v >= 0 && v <= lineMax(l);
};

function DetailBody({ request, draft, onDraftChange }: { request: StationeryRequestDetail; draft: IssueDraft; onDraftChange: (d: IssueDraft) => void }) {
  const editable = request.canApprove && request.status === 'Submitted';
  const update = (lineId: string, value: string) => onDraftChange({ ...draft, lines: { ...draft.lines, [lineId]: value } });

  return (
    <div className="space-y-3">
      <section className={FORM_SECTION}>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={request.status} label={REQUEST_STATUS_LABEL[request.status]} tone={REQUEST_STATUS_TONE[request.status]} />
          <span className="text-xs tabular-nums text-muted-foreground">{formatUtcDate(request.createdAtUtc)}</span>
        </div>
        <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px]">
          <dt className="text-muted-foreground">Người đề nghị</dt>
          <dd className="min-w-0">
            <EmployeeNameTag userId={request.requesterUserId} name={request.requesterName} code={request.requesterEmployeeCode} />
            {request.requesterOrgUnitName && <span className="ml-1 text-xs text-muted-foreground">· {request.requesterOrgUnitName}</span>}
          </dd>
          <dt className="text-muted-foreground">Đơn vị</dt>
          <dd className="min-w-0 truncate">{request.legalEntityName}</dd>
          {request.note && (
            <>
              <dt className="text-muted-foreground">Ghi chú</dt>
              <dd className="min-w-0 whitespace-pre-wrap break-words">{request.note}</dd>
            </>
          )}
          {request.decidedAtUtc && (
            <>
              <dt className="text-muted-foreground">{request.status === 'Cancelled' ? 'Đã hủy' : 'Xử lý'}</dt>
              <dd className="min-w-0">
                {request.decidedByName ?? '—'} · <span className="tabular-nums">{formatUtcDate(request.decidedAtUtc)}</span>
                {request.decisionNote && <div className="whitespace-pre-wrap break-words text-muted-foreground">{request.decisionNote}</div>}
              </dd>
            </>
          )}
        </dl>
      </section>

      <section className={FORM_SECTION}>
        <span className={FIELD_LABEL}>Mặt hàng ({request.lines.length})</span>
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full min-w-[460px] text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-muted-foreground dark:border-slate-800">
                <th className="px-1 py-1.5 font-medium">Mặt hàng</th>
                <th className="w-20 px-1 py-1.5 text-right font-medium">Xin</th>
                {request.status === 'Submitted' && <th className="w-20 px-1 py-1.5 text-right font-medium">Tồn</th>}
                {(editable || request.status === 'Issued') && <th className="w-24 px-1 py-1.5 text-right font-medium">Thực cấp</th>}
              </tr>
            </thead>
            <tbody>
              {request.lines.map((l) => {
                const invalid = editable && !isValidIssue(draft.lines[l.id], l);
                return (
                  <tr key={l.id} className="border-b border-slate-100 last:border-0 dark:border-slate-800/60">
                    <td className="px-1 py-1.5">
                      <div className="min-w-0">
                        <div className="truncate font-medium" title={l.itemName}>{l.itemName}</div>
                        <div className="text-[11px] text-muted-foreground">
                          <span className="font-mono">{l.itemCode}</span>
                          {l.note && <> · {l.note}</>}
                        </div>
                      </div>
                    </td>
                    <td className="px-1 py-1.5 text-right tabular-nums">{qty(l.requestedQuantity)} <span className="text-xs text-muted-foreground">{l.unit}</span></td>
                    {request.status === 'Submitted' && (
                      <td className={`px-1 py-1.5 text-right tabular-nums ${l.requestedQuantity > l.onHand ? 'font-medium text-amber-700 dark:text-amber-400' : ''}`}>
                        {l.requestedQuantity > l.onHand && <AlertTriangle className="mr-0.5 inline h-3 w-3 align-[-2px]" aria-label="Vượt tồn" />}
                        {qty(l.onHand)}
                      </td>
                    )}
                    {editable ? (
                      <td className="px-1 py-1">
                        <Input
                          controlSize="sm"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={lineMax(l)}
                          aria-label={`Số thực cấp: ${l.itemName}`}
                          className="text-right"
                          value={draft.lines[l.id] ?? ''}
                          onChange={(e) => update(l.id, e.target.value)}
                          error={invalid ? `0–${lineMax(l)}` : undefined}
                        />
                      </td>
                    ) : (
                      request.status === 'Issued' && (
                        <td className={`px-1 py-1.5 text-right tabular-nums ${(l.issuedQuantity ?? 0) < l.requestedQuantity ? 'text-amber-700 dark:text-amber-400' : ''}`}>
                          {qty(l.issuedQuantity)}
                        </td>
                      )
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {editable && (
          <Input
            id="vpp-issue-note"
            label="Ghi chú cấp phát"
            maxLength={500}
            placeholder="Vd: hẹn lấy phần còn lại tuần sau"
            value={draft.note}
            onChange={(e) => onDraftChange({ ...draft, note: e.target.value })}
          />
        )}
      </section>
    </div>
  );
}

function DetailFooter({ request, draft, onClose }: { request: StationeryRequestDetail; draft: IssueDraft; onClose: () => void }) {
  const issue = useIssueStationeryRequest();
  const reject = useRejectStationeryRequest();
  const cancel = useCancelStationeryRequest();
  const [confirm, setConfirm] = useState<'issue' | 'cancel' | 'reject' | null>(null);
  const editable = request.canApprove && request.status === 'Submitted';
  const error = issue.error ?? cancel.error;

  useEffect(() => {
    issue.reset();
    reject.reset();
    cancel.reset();
    setConfirm(null);
  }, [request.id, request.rowVersionBase64]); // eslint-disable-line react-hooks/exhaustive-deps

  const issuedLines = useMemo(
    () => request.lines.map((l) => ({ lineId: l.id, issuedQuantity: Number(draft.lines[l.id] ?? 0) })),
    [request, draft.lines],
  );
  const issueValid = request.lines.every((l) => isValidIssue(draft.lines[l.id], l));
  const total = issuedLines.filter((l) => l.issuedQuantity > 0).length;

  if (!editable && !request.canCancel) return <Button variant="outline" onClick={onClose} className="ml-auto">Đóng</Button>;

  return (
    <div className="flex w-full flex-col gap-2">
      <MutationErrorBanner error={error} onReloadLatest={() => { issue.reset(); cancel.reset(); }} />
      <div className="flex w-full items-center justify-end gap-2">
        {request.canCancel && (
          <Button variant="outline" onClick={() => setConfirm('cancel')} disabled={cancel.isPending}>Hủy đề nghị</Button>
        )}
        {editable && (
          <>
            <Button variant="outline" onClick={() => setConfirm('reject')}>Từ chối</Button>
            <Button onClick={() => setConfirm('issue')} disabled={!issueValid}>Cấp phát</Button>
          </>
        )}
      </div>

      <ConfirmDialog
        isOpen={confirm === 'issue'}
        onClose={() => setConfirm(null)}
        title="Cấp văn phòng phẩm"
        description={
          total === 0
            ? 'Chưa cấp mặt hàng nào. Không cấp được thì dùng Từ chối.'
            : `Cấp ${total} mặt hàng theo số thực cấp và trừ tồn kho ngay. Không hoàn tác được; cấp nhầm thì điều chỉnh bằng kiểm kê.`
        }
        confirmLabel="Cấp phát"
        variant="primary"
        isLoading={issue.isPending}
        onConfirm={() => {
          if (total === 0) return setConfirm(null);
          issue.mutate(
            { id: request.id, payload: { lines: issuedLines, note: draft.note.trim() || null, rowVersionBase64: request.rowVersionBase64 } },
            { onSettled: () => setConfirm(null) },
          );
        }}
      />
      <ConfirmDialog
        isOpen={confirm === 'cancel'}
        onClose={() => setConfirm(null)}
        title="Hủy đề nghị"
        description="Đề nghị sẽ không được cấp. Cần lại thì lập đề nghị mới."
        confirmLabel="Hủy đề nghị"
        destructive
        isLoading={cancel.isPending}
        onConfirm={() => cancel.mutate({ id: request.id, rowVersionBase64: request.rowVersionBase64 }, { onSettled: () => setConfirm(null) })}
      />
      <ReasonDialog
        isOpen={confirm === 'reject'}
        onClose={() => { setConfirm(null); reject.reset(); }}
        title="Từ chối đề nghị"
        description="Người đề nghị nhận thông báo kèm lý do."
        label="Lý do từ chối"
        confirmLabel="Từ chối"
        destructive
        isLoading={reject.isPending}
        error={reject.error}
        onReloadLatest={() => { reject.reset(); setConfirm(null); }}
        onConfirm={(reason) =>
          reject.mutate({ id: request.id, reason, rowVersionBase64: request.rowVersionBase64 }, { onSuccess: () => setConfirm(null) })
        }
      />
    </div>
  );
}
