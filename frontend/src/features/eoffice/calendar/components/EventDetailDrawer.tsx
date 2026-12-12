import { useState } from 'react';
import { Ban, CheckCircle2, Clock, Repeat, ExternalLink, Lock, MapPin, Pencil, Users, Video } from 'lucide-react';
import { Button, ChoiceButtons, SideDrawer, StatusBadge } from '@/components/common';
import { MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { FORM_SECTION } from '@/lib/controlSize';
import { formatUtcDateTime } from '@/lib/utils';
import { AttachmentGallery } from '../../files';
import { ReasonDialog } from '../../newsfeed/components/ReasonDialog';
import { CALENDAR_BASE } from '../calendarService';
import { formatRange, labelOf, PREPARATION, RESPONSE_UI, toTone } from '../calendarUi';
import { useCalendarEvent, useCancelCalendarEvent, useRespondCalendarEvent, useSetCalendarAttendance } from '../hooks/useCalendar';
import type { CalendarEvent, CalendarResponse, CalendarSeriesScope } from '../types';

interface Props {
  eventId: string | null;
  onClose: () => void;
  onEdit: (id: string) => void;
}

const ANSWERS: CalendarResponse[] = ['Accepted', 'Tentative', 'Declined'];

const LOG_VERB: Record<string, string> = { Created: 'tạo', Updated: 'sửa', Cancelled: 'hủy' };

/** Nhật ký thao tác (LCT-14) cho tooltip: "dd/MM/yyyy HH:mm — A sửa thay B". */
function logText(e: CalendarEvent) {
  return (e.logs ?? [])
    .map((l) => `${formatUtcDateTime(l.createdAtUtc)} — ${l.actorName} ${LOG_VERB[l.action] ?? l.action}${l.onBehalfOfName ? ` thay ${l.onBehalfOfName}` : ''}`)
    .join('\n');
}

function Row({ icon, children, title }: { icon: React.ReactNode; children: React.ReactNode; title?: string }) {
  return (
    <div className="flex items-start gap-2 text-[13px] text-slate-700 dark:text-slate-200" title={title}>
      <span className="mt-0.5 shrink-0 text-slate-400">{icon}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function Location({ e }: { e: CalendarEvent }) {
  if (e.locationKind === 'Room') {
    return (
      <Row icon={<MapPin className="h-4 w-4" />}>
        {e.roomName ?? 'Phòng họp'}
        {e.onlineUrl && <OnlineLink url={e.onlineUrl} />}
      </Row>
    );
  }
  if (e.locationKind === 'Online') return <Row icon={<Video className="h-4 w-4" />}>{e.onlineUrl ? <OnlineLink url={e.onlineUrl} /> : 'Trực tuyến'}</Row>;
  if (e.locationKind === 'External') return <Row icon={<MapPin className="h-4 w-4" />}>{e.address ?? 'Bên ngoài'}</Row>;
  return null;
}

function OnlineLink({ url }: { url: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex items-center gap-1 text-sky-700 hover:underline dark:text-sky-400">
      Vào họp trực tuyến <ExternalLink className="h-3 w-3" />
    </a>
  );
}

/** Chi tiết sự kiện (EO-11): người xem đầy đủ thấy nội dung, người tham gia, khách; người được mời trả lời; chủ trì / quản lý đổi, hủy. */
export function EventDetailDrawer({ eventId, onClose, onEdit }: Props) {
  const query = useCalendarEvent(eventId);
  const respond = useRespondCalendarEvent();
  const cancel = useCancelCalendarEvent();
  const attendance = useSetCalendarAttendance();
  const [cancelling, setCancelling] = useState(false);
  const [cancelScope, setCancelScope] = useState<CalendarSeriesScope>('Occurrence');
  const e = query.data;
  const full = e?.accessLevel === 'Full';
  const live = e?.status === 'Scheduled';
  const canAnswer = !!e && live && e.isParticipant && !e.isHost;

  return (
    <>
      <SideDrawer
        isOpen={!!eventId}
        onClose={onClose}
        title={e ? e.title : 'Chi tiết lịch'}
        footer={
          e && (
            <div className="flex w-full flex-wrap items-center justify-end gap-3">
              {canAnswer && (
                <div className="mr-auto flex items-center gap-1.5" role="group" aria-label="Trả lời lời mời">
                  {ANSWERS.map((a) => (
                    <Button
                      key={a}
                      variant={e.myResponse === a ? 'default' : 'outline'}
                      onClick={() => respond.mutate({ id: e.id, response: a })}
                      disabled={respond.isPending}
                      aria-pressed={e.myResponse === a}
                    >
                      {RESPONSE_UI[a].label}
                    </Button>
                  ))}
                </div>
              )}
              {e.canEdit && (
                <>
                  <Button variant="outline" onClick={() => { setCancelScope('Occurrence'); setCancelling(true); }} className="text-rose-700 dark:text-rose-400">
                    <Ban className="mr-1 h-3.5 w-3.5" /> Hủy lịch
                  </Button>
                  <Button onClick={() => onEdit(e.id)}>
                    <Pencil className="mr-1 h-3.5 w-3.5" /> Sửa
                  </Button>
                </>
              )}
              {!canAnswer && !e.canEdit && <Button variant="outline" onClick={onClose}>Đóng</Button>}
            </div>
          )
        }
      >
        {query.isError ? (
          <QueryErrorState error={query.error} onRetry={() => query.refetch()} title="Không mở được lịch" compact />
        ) : !e ? (
          <div className="space-y-3" aria-busy="true">
            {[0, 1].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}
          </div>
        ) : (
          <div className="space-y-3">
            {!live && (
              <div role="note" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
                <span className="font-semibold">Đã hủy</span>
                {e.cancelledByName && ` bởi ${e.cancelledByName}`}
                {e.cancelledAtUtc && ` lúc ${formatUtcDateTime(e.cancelledAtUtc)}`}
                {e.cancelReason && <>. Lý do: {e.cancelReason}</>}
              </div>
            )}
            <section className={`${FORM_SECTION} space-y-2`} aria-label="Thông tin">
              <div className="flex flex-wrap items-center gap-1.5">
                {e.eventTypeName && <StatusBadge status={e.eventTypeName} label={e.eventTypeName} tone={toTone(e.eventTypeColor)} size="sm" />}
                {e.isPrivate && full && (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500" title="Người không tham gia chỉ thấy Bận">
                    <Lock className="h-3 w-3" /> Riêng tư
                  </span>
                )}
                {e.myResponse && !e.isHost && <StatusBadge status={e.myResponse} label={`Bạn: ${RESPONSE_UI[e.myResponse].label}`} tone={RESPONSE_UI[e.myResponse].tone} size="sm" />}
              </div>
              <Row icon={<Clock className="h-4 w-4" />}>{formatRange(e.startUtc, e.endUtc, e.isAllDay)}</Row>
              {e.seriesRuleText && <Row icon={<Repeat className="h-4 w-4" />}>{e.seriesRuleText}</Row>}
              <Location e={e} />
              {e.hostName && (
                <Row icon={<Users className="h-4 w-4" />}>
                  Chủ trì: <span className="font-medium">{e.hostName}</span>
                  <span className="text-slate-500"> · {e.legalEntityName}</span>
                </Row>
              )}
              {e.accessLevel !== 'Full' && (
                <p className="text-xs text-slate-500">
                  {e.accessLevel === 'Busy' ? 'Bạn chỉ xem được khung giờ bận của lịch này.' : 'Bạn không tham gia lịch này nên không xem được nội dung và danh sách người dự.'}
                </p>
              )}
            </section>

            {full && e.agenda && (
              <section className={FORM_SECTION} aria-label="Nội dung">
                <p className="whitespace-pre-wrap text-[13px] text-slate-700 dark:text-slate-200">{e.agenda}</p>
              </section>
            )}

            {full && (e.preparationCodes.length > 0 || e.preparationNote) && (
              <section className={FORM_SECTION} aria-label="Chuẩn bị">
                <p className="text-[13px] text-slate-700 dark:text-slate-200">
                  <span className="font-medium">Chuẩn bị: </span>
                  {[...e.preparationCodes.map((c) => labelOf(PREPARATION, c)), e.preparationNote].filter(Boolean).join(', ')}
                </p>
              </section>
            )}

            {full && e.guests.length > 0 && (
              <section className={FORM_SECTION} aria-label="Khách bên ngoài">
                <h3 className="mb-1 text-xs font-semibold uppercase text-slate-500">Khách bên ngoài ({e.guests.length})</h3>
                <ul className="space-y-0.5 text-[13px]">
                  {e.guests.map((g, i) => (
                    <li key={g.id ?? i} className="text-slate-700 dark:text-slate-200">
                      <span className="font-medium">{g.fullName}</span>
                      {(g.jobTitle || g.organization) && <span className="text-slate-500"> · {[g.jobTitle, g.organization].filter(Boolean).join(', ')}</span>}
                      {g.companions > 0 && <span className="text-slate-500"> · +{g.companions} người</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {full && e.participants.length > 0 && (
              <section className={FORM_SECTION} aria-label="Người tham gia">
                <div className="mb-1 flex items-center gap-2">
                  <h3 className="min-w-0 flex-1 text-xs font-semibold uppercase text-slate-500">
                    Người tham gia ({e.participants.length}) · {e.participants.filter((p) => p.response === 'Accepted').length} tham gia
                    {e.attendanceEnabled && ` · ${e.attendances.length} có mặt`}
                  </h3>
                  {e.canCheckIn && (
                    <Button size="xs" isLoading={attendance.isPending && !attendance.variables?.userId}
                      title={`Điểm danh mở từ ${formatUtcDateTime(e.attendanceOpensAtUtc ?? null)}`}
                      onClick={() => attendance.mutate({ id: e.id, userId: null, present: true })}>
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5" />Điểm danh
                    </Button>
                  )}
                </div>
                <MutationErrorBanner error={attendance.error} />
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {e.participants.map((p) => (
                    <li key={p.userId} className="flex items-center gap-2 py-1 text-[13px]">
                      <span className="min-w-0 flex-1 truncate" title={[p.jobTitle, p.orgUnitName].filter(Boolean).join(' · ') || undefined}>
                        <span className="text-slate-800 dark:text-slate-100">{p.fullName}</span>
                        {p.employeeCode && <span className="ml-1 font-mono text-2xs text-slate-500">{p.employeeCode}</span>}
                        {p.userId === e.hostUserId && <span className="ml-1 text-2xs text-slate-500">· chủ trì</span>}
                      </span>
                      <StatusBadge status={p.response} label={RESPONSE_UI[p.response].label} tone={RESPONSE_UI[p.response].tone} size="sm" />
                      {e.attendanceEnabled && (() => {
                        const present = e.attendances.find((a) => a.userId === p.userId);
                        const title = present
                          ? `Có mặt lúc ${formatUtcDateTime(present.checkedInAtUtc)}${present.markedByUserId !== p.userId && present.markedByName ? ` · ${present.markedByName} điểm danh hộ` : ''}`
                          : 'Chưa điểm danh';
                        return e.canMarkAttendance ? (
                          <label className="flex shrink-0 items-center gap-1 text-2xs text-slate-600 dark:text-slate-300" title={title}>
                            <input type="checkbox" className="h-3.5 w-3.5 accent-emerald-600" checked={!!present}
                              disabled={attendance.isPending}
                              aria-label={`Có mặt: ${p.fullName}`}
                              onChange={(ev) => attendance.mutate({ id: e.id, userId: p.userId, present: ev.target.checked })} />
                            Có mặt
                          </label>
                        ) : present ? (
                          <span title={title}><StatusBadge status="Present" label="Có mặt" tone="success" size="sm" /></span>
                        ) : null;
                      })()}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {full && e.attachments.length > 0 && (
              <section className={FORM_SECTION} aria-label="Tệp đính kèm">
                <AttachmentGallery basePath={CALENDAR_BASE} attachments={e.attachments} />
              </section>
            )}

            {full && e.createdByName && (
              <p className="text-2xs text-slate-500 dark:text-slate-400" title={logText(e) || undefined}>
                {e.onBehalfOfName ? `${e.createdByName} tạo thay ${e.onBehalfOfName}` : `Tạo bởi ${e.createdByName}`}
                {e.logs.some((l) => l.action !== 'Created' && l.onBehalfOfName) && ' · có thao tác làm thay'}
              </p>
            )}
          </div>
        )}
      </SideDrawer>

      {e && (
        <ReasonDialog
          isOpen={cancelling}
          onClose={() => {
            setCancelling(false);
            cancel.reset();
          }}
          title="Hủy lịch"
          description={
            <>
              Người tham gia nhận thông báo hủy kèm lý do; phòng được giải phóng. Lịch vẫn xem được trong lịch sử và không khôi phục được.
              {e.seriesId && e.seriesFollowingCount > 0 && (
                <ChoiceButtons<CalendarSeriesScope> className="mt-3" ariaLabel="Hủy những lần nào" value={cancelScope}
                  options={[
                    { value: 'Occurrence', label: 'Chỉ lần này' },
                    { value: 'Following', label: `Lần này và ${e.seriesFollowingCount} lần sau` },
                  ]}
                  onChange={setCancelScope} />
              )}
            </>
          }
          label="Lý do hủy"
          confirmLabel="Hủy lịch"
          destructive
          isLoading={cancel.isPending}
          error={cancel.error}
          onReloadLatest={() => {
            cancel.reset();
            setCancelling(false);
            void query.refetch();
          }}
          onConfirm={(reason) =>
            cancel.mutate({ id: e.id, reason, rowVersionBase64: e.rowVersionBase64, seriesScope: e.seriesId ? cancelScope : null },
              { onSuccess: () => setCancelling(false) })
          }
        />
      )}
    </>
  );
}
