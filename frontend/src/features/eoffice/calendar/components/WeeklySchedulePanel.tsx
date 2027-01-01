import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Printer, Send, Undo2, Users } from 'lucide-react';
import { Button, ConfirmDialog, CustomSelect, Input, Modal, SideDrawer, StatusBadge, Textarea } from '@/components/common';
import { MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { FORM_SECTION } from '@/lib/controlSize';
import { formatUtcDateTime } from '@/lib/utils';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';
import { addDays, dayMonth, fullDate, hhmm, startOfWeek, todayVn, vnParts, weekdayLabel, type DayKey } from '../calendarUi';
import { useCalendarWeek, usePublishWeek, useSaveWeeklyMembers, useUnpublishWeek, useWeeklyLegalEntities } from '../hooks/useCalendar';
import type { CalendarWeek, CalendarWeeklyItem, CalendarWeeklySession } from '../types';
import { PeoplePicker, type Person } from './PeoplePicker';

interface Props {
  /** Thứ Hai của tuần đang xem (giờ Việt Nam). */
  weekStart: DayKey;
  legalEntityId: string;
  onChange: (patch: { week?: DayKey | null; le?: string | null }) => void;
  onOpenEvent: (id: string) => void;
}

const SESSIONS: { value: CalendarWeeklySession; label: string }[] = [
  { value: 'Morning', label: 'Sáng' },
  { value: 'Afternoon', label: 'Chiều' },
  { value: 'AllDay', label: 'Cả ngày' },
];

function timeText(i: CalendarWeeklyItem) {
  if (i.isAllDay || i.session === 'AllDay') return '';
  return `${hhmm(vnParts(i.startUtc).minutes)}–${hhmm(vnParts(i.endUtc).minutes)}`;
}

/** Bảng Thứ × Buổi; mỗi ô liệt kê lịch của các thành viên theo thứ tự danh sách. Dùng cho cả màn hình lẫn bản in. */
export function WeeklyTable({ week, items, onOpenEvent }: { week: CalendarWeek; items: CalendarWeeklyItem[]; onOpenEvent?: (id: string) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(week.weekStart, i));
  const byCell = useMemo(() => {
    const map = new Map<string, CalendarWeeklyItem[]>();
    for (const i of items) {
      const key = `${i.itemDate.slice(0, 10)}|${i.session}`;
      map.set(key, [...(map.get(key) ?? []), i]);
    }
    return map;
  }, [items]);
  // Thứ Bảy / Chủ nhật chỉ hiện khi có lịch.
  const shownDays = days.filter((d, idx) => idx < 5 || SESSIONS.some((s) => byCell.has(`${d}|${s.value}`)));

  return (
    <table className="w-full border-collapse text-[13px]">
      <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 print:static">
        <tr>
          <th className="w-28 border border-slate-200 px-2 py-1.5 text-left font-semibold dark:border-slate-700">Ngày</th>
          <th className="w-16 border border-slate-200 px-2 py-1.5 text-left font-semibold dark:border-slate-700">Buổi</th>
          <th className="border border-slate-200 px-2 py-1.5 text-left font-semibold dark:border-slate-700">Nội dung</th>
        </tr>
      </thead>
      <tbody>
        {shownDays.map((d) => {
          const rows = SESSIONS.filter((s) => s.value !== 'AllDay' || byCell.has(`${d}|AllDay`));
          return rows.map((s, idx) => {
            const cell = byCell.get(`${d}|${s.value}`) ?? [];
            return (
              <tr key={`${d}|${s.value}`} className={d === todayVn() ? 'bg-sky-50/50 dark:bg-sky-950/20 print:bg-transparent' : ''}>
                {idx === 0 && (
                  <td rowSpan={rows.length} className="border border-slate-200 px-2 py-1.5 align-top font-medium dark:border-slate-700">
                    {weekdayLabel(d)}
                    <div className="text-xs font-normal text-slate-500">{dayMonth(d)}</div>
                  </td>
                )}
                <td className="border border-slate-200 px-2 py-1.5 align-top text-slate-600 dark:border-slate-700 dark:text-slate-300">{s.label}</td>
                <td className="border border-slate-200 px-2 py-1 align-top dark:border-slate-700">
                  {cell.length === 0 ? (
                    <span className="text-slate-300 dark:text-slate-600">—</span>
                  ) : (
                    <ul className="space-y-1">
                      {cell.map((i, n) => {
                        const time = timeText(i);
                        const open = !i.isMasked && i.eventId && onOpenEvent ? () => onOpenEvent(i.eventId!) : undefined;
                        return (
                          <li key={`${i.eventId ?? 'x'}-${i.memberUserId}-${n}`} className="flex min-w-0 gap-2">
                            <span className="w-14 shrink-0 tabular-nums text-slate-500">{time}</span>
                            <span className="min-w-0 flex-1">
                              <span className="font-medium text-slate-800 dark:text-slate-100">{i.memberTitle || i.memberName}</span>
                              {': '}
                              {open ? (
                                <button type="button" className="text-left text-sky-700 hover:underline dark:text-sky-300 print:text-inherit" onClick={open}>{i.title}</button>
                              ) : (
                                <span className={i.isMasked ? 'italic text-slate-500' : ''}>{i.title}</span>
                              )}
                              {i.locationText && <span className="text-slate-500"> · {i.locationText}</span>}
                              {i.hostName && i.hostName !== i.memberName && <span className="text-slate-500"> · Chủ trì: {i.hostName}</span>}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </td>
              </tr>
            );
          });
        })}
      </tbody>
    </table>
  );
}

/** Danh sách người có trong lịch tuần của pháp nhân (thứ tự = thứ tự kéo xuống, chức danh hiển thị tùy chọn). */
function MembersDrawer({ isOpen, onClose, week }: { isOpen: boolean; onClose: () => void; week: CalendarWeek }) {
  const save = useSaveWeeklyMembers();
  const [rows, setRows] = useState<{ person: Person; displayTitle: string }[]>([]);
  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    setRows(week.members.map((m) => ({ person: { userId: m.userId, fullName: m.fullName, employeeCode: m.employeeCode }, displayTitle: m.displayTitle ?? '' })));
  }, [isOpen, week]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = (from: number, to: number) => setRows((r) => {
    if (to < 0 || to >= r.length) return r;
    const next = [...r];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    return next;
  });
  const dirty = JSON.stringify(rows.map((r) => [r.person.userId, r.displayTitle.trim()]))
    !== JSON.stringify(week.members.map((m) => [m.userId, m.displayTitle ?? '']));

  return (
    <SideDrawer isOpen={isOpen} onClose={onClose} isDirty={dirty} title="Người trong lịch tuần"
      subtitle="Lịch tuần gồm lịch của những người này (chủ trì hoặc tham gia, loại sự kiện được bật 'Đưa vào lịch tuần'). Tối đa 50 người."
      footer={
        <div className="flex w-full justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Hủy</Button>
          <Button isLoading={save.isPending} disabled={!dirty}
            onClick={() => save.mutate(
              { legalEntityId: week.legalEntityId, members: rows.map((r) => ({ userId: r.person.userId, displayTitle: r.displayTitle.trim() || null })) },
              { onSuccess: onClose },
            )}>Lưu danh sách</Button>
        </div>
      }>
      <div className="space-y-3">
        <MutationErrorBanner error={save.error} />
        <section className={FORM_SECTION} aria-label="Thêm người">
          <PeoplePicker
            people={rows.map((r) => r.person)}
            max={50}
            onChange={(people) => setRows((prev) => people.map((p) => prev.find((r) => r.person.userId === p.userId) ?? { person: p, displayTitle: '' }))}
          />
        </section>
        {rows.length > 0 && (
          <section className={FORM_SECTION} aria-label="Thứ tự và chức danh">
            <ol className="space-y-2">
              {rows.map((r, idx) => (
                <li key={r.person.userId} className="flex items-center gap-2">
                  <span className="w-6 shrink-0 text-right text-xs tabular-nums text-slate-500">{idx + 1}.</span>
                  <span className="w-48 min-w-0 shrink-0 truncate text-[13px]" title={r.person.fullName}>
                    {r.person.fullName}
                    {r.person.employeeCode && <span className="ml-1.5 font-mono text-2xs text-slate-500">{r.person.employeeCode}</span>}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Input aria-label={`Chức danh hiển thị của ${r.person.fullName}`} placeholder="Chức danh hiển thị (vd. Giám đốc)" maxLength={150}
                      value={r.displayTitle} onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, displayTitle: e.target.value } : x)))} />
                  </div>
                  <Button size="xs" variant="outline" aria-label="Lên" title="Lên" disabled={idx === 0} onClick={() => move(idx, idx - 1)}>↑</Button>
                  <Button size="xs" variant="outline" aria-label="Xuống" title="Xuống" disabled={idx === rows.length - 1} onClick={() => move(idx, idx + 1)}>↓</Button>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </SideDrawer>
  );
}

/** Lịch công tác tuần (LCT-13): người xem thấy bản đã công bố; người có quyền công bố xem bản nháp tính trực tiếp từ lịch và công bố. */
export function WeeklySchedulePanel({ weekStart, legalEntityId, onChange, onOpenEvent }: Props) {
  const les = useWeeklyLegalEntities();
  const leId = legalEntityId || (les.data ?? []).find((l) => l.isHome)?.id || (les.data ?? [])[0]?.id || null;
  const week = useCalendarWeek(leId, weekStart);
  const publish = usePublishWeek();
  const unpublish = useUnpublishWeek();
  const [showDraft, setShowDraft] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [note, setNote] = useState('');
  const [unpublishing, setUnpublishing] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const fit = useViewportFitHeight();
  const w = week.data;
  const draftMode = !!w?.canPublish && showDraft;
  const items = w ? (draftMode ? w.draft ?? [] : w.published) : [];
  const leName = (les.data ?? []).find((l) => l.id === leId)?.name ?? '';
  const isPublished = w?.status === 'Published';

  const print = () => {
    const done = () => {
      document.body.classList.remove('print-scope');
      window.removeEventListener('afterprint', done);
    };
    document.body.classList.add('print-scope');
    window.addEventListener('afterprint', done);
    window.print();
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2" role="toolbar" aria-label="Lịch công tác tuần">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto no-scrollbar">
          <div className="w-44 shrink-0 sm:w-60">
            <CustomSelect size="sm" searchable ariaLabel="Đơn vị" value={leId ?? ''} onChange={(v) => onChange({ le: v })}
              options={(les.data ?? []).map((l) => ({ value: l.id, label: l.name }))}
              placeholder={les.isLoading ? 'Đang tải…' : 'Không có đơn vị'} />
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button size="sm" variant="outline" className="w-[26px] px-0" aria-label="Tuần trước" title="Tuần trước" onClick={() => onChange({ week: addDays(weekStart, -7) })}>
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant="outline" disabled={weekStart === startOfWeek(todayVn())} onClick={() => onChange({ week: null })}>Tuần này</Button>
            <Button size="sm" variant="outline" className="w-[26px] px-0" aria-label="Tuần sau" title="Tuần sau" onClick={() => onChange({ week: addDays(weekStart, 7) })}>
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
          <span className="shrink-0 whitespace-nowrap text-[13px] font-medium text-slate-700 dark:text-slate-200" aria-live="polite">
            {dayMonth(weekStart)} – {fullDate(addDays(weekStart, 6))}
          </span>
          {w && (
            <span className="shrink-0" title={isPublished && w.publishedAtUtc ? `Công bố lần ${w.publishCount} lúc ${formatUtcDateTime(w.publishedAtUtc)}${w.publishedByName ? ` bởi ${w.publishedByName}` : ''}` : undefined}>
              <StatusBadge status={w.status} label={isPublished ? 'Đã công bố' : 'Chưa công bố'} tone={isPublished ? 'success' : 'neutral'} size="sm" />
            </span>
          )}
          {w?.canPublish && w.hasChangesSincePublish && isPublished && (
            <span className="shrink-0 text-xs text-amber-700 dark:text-amber-400">Lịch đã thay đổi sau khi công bố</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {w?.canPublish && (
            <>
              <div className="flex items-center rounded-md border border-slate-200 p-0.5 dark:border-slate-700" role="group" aria-label="Bản xem">
                {[{ v: true, l: 'Bản nháp' }, { v: false, l: 'Bản công bố' }].map((o) => (
                  <button key={o.l} type="button" aria-pressed={showDraft === o.v} onClick={() => setShowDraft(o.v)}
                    className={`h-[22px] rounded px-2 text-xs ${showDraft === o.v ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
                    {o.l}
                  </button>
                ))}
              </div>
              <Button size="sm" variant="outline" title="Người trong lịch tuần" aria-label="Người trong lịch tuần" onClick={() => setMembersOpen(true)}>
                <Users className="h-3.5 w-3.5 xl:mr-1" /><span className="hidden xl:inline">Người trong lịch</span>
              </Button>
              {isPublished && (
                <Button size="sm" variant="outline" title="Thu hồi bản công bố" aria-label="Thu hồi bản công bố" onClick={() => setUnpublishing(true)}>
                  <Undo2 className="h-3.5 w-3.5 xl:mr-1" /><span className="hidden xl:inline">Thu hồi</span>
                </Button>
              )}
            </>
          )}
          <Button size="sm" variant="outline" title="In / Xuất PDF" aria-label="In / Xuất PDF" disabled={!w || items.length === 0} onClick={print}>
            <Printer className="h-3.5 w-3.5 lg:mr-1" /><span className="hidden lg:inline">In / PDF</span>
          </Button>
          {w?.canPublish && (
            <Button size="sm" disabled={w.members.length === 0} title={w.members.length === 0 ? 'Thêm người vào lịch tuần trước' : undefined}
              onClick={() => { publish.reset(); setNote(w.note ?? ''); setPublishing(true); }}>
              <Send className="h-3.5 w-3.5 sm:mr-1" /><span className="hidden sm:inline">{isPublished ? 'Công bố lại' : 'Công bố'}</span>
            </Button>
          )}
        </div>
      </div>

      <div ref={fit.ref} style={fit.style} className="relative min-h-[320px] overflow-auto rounded-lg border border-slate-200 bg-white short:min-h-[240px] dark:border-slate-700 dark:bg-slate-900">
        {les.isError || week.isError ? (
          <QueryErrorState error={les.error ?? week.error} onRetry={() => { void les.refetch(); void week.refetch(); }} title="Không tải được lịch tuần" />
        ) : !w ? (
          <div className="space-y-2 p-3" aria-busy="true">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />)}
          </div>
        ) : w.members.length === 0 ? (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 p-6 text-center text-[13px] text-slate-500">
            <span>Đơn vị này chưa có ai trong lịch tuần.</span>
            {w.canPublish && <Button size="sm" onClick={() => setMembersOpen(true)}>Thêm người</Button>}
          </div>
        ) : !draftMode && !isPublished ? (
          <div className="flex h-full min-h-[240px] items-center justify-center p-6 text-center text-[13px] text-slate-500">
            Lịch tuần này chưa được công bố.
          </div>
        ) : (
          <div data-print-root className="print:p-4">
            <div className="hidden print:mb-3 print:block">
              <p className="text-sm font-semibold uppercase">{leName}</p>
              <h1 className="mt-1 text-center text-lg font-bold uppercase">Lịch công tác tuần</h1>
              <p className="text-center text-sm">Từ ngày {fullDate(weekStart)} đến ngày {fullDate(addDays(weekStart, 6))}</p>
              {!draftMode && w.note && <p className="mt-2 whitespace-pre-line text-sm">{w.note}</p>}
              {draftMode && <p className="mt-1 text-center text-xs italic">Bản nháp — chưa công bố</p>}
            </div>
            {!draftMode && w.note && <p className="whitespace-pre-line border-b border-slate-200 px-3 py-2 text-[13px] text-slate-700 print:hidden dark:border-slate-700 dark:text-slate-200">{w.note}</p>}
            <WeeklyTable week={w} items={items} onOpenEvent={onOpenEvent} />
          </div>
        )}
        {week.isFetching && w && (
          <div className="pointer-events-none absolute right-2 top-1 rounded bg-white/80 px-1.5 text-2xs text-slate-500 dark:bg-slate-900/80" aria-live="polite">Đang tải…</div>
        )}
      </div>

      {w && <MembersDrawer isOpen={membersOpen} onClose={() => setMembersOpen(false)} week={w} />}

      {w && (
        <Modal isOpen={publishing} onClose={() => setPublishing(false)} title={isPublished ? 'Công bố lại lịch tuần' : 'Công bố lịch tuần'}
          description="Bản công bố là ảnh chụp lịch tại thời điểm này; mọi người trong đơn vị xem được. Lịch thay đổi sau đó cần công bố lại."
          footer={
            <div className="flex w-full justify-end gap-3">
              <Button variant="outline" onClick={() => setPublishing(false)} disabled={publish.isPending}>Hủy</Button>
              <Button isLoading={publish.isPending}
                onClick={() => publish.mutate(
                  { legalEntityId: w.legalEntityId, weekStart: w.weekStart, note: note.trim() || null, rowVersionBase64: w.rowVersionBase64, republish: isPublished },
                  { onSuccess: () => { setPublishing(false); setShowDraft(false); } },
                )}>{isPublished ? 'Công bố lại' : 'Công bố'}</Button>
            </div>
          }>
          <div className="space-y-3">
            <MutationErrorBanner error={publish.error} isReloading={week.isFetching}
              onReloadLatest={() => { publish.reset(); void week.refetch(); }} />
            <p className="text-[13px] text-slate-700 dark:text-slate-200">
              {leName} · tuần {dayMonth(weekStart)} – {fullDate(addDays(weekStart, 6))} · {(w.draft ?? []).length} mục
            </p>
            <Textarea id="weekly-note" label="Ghi chú" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </Modal>
      )}

      <ConfirmDialog
        isOpen={unpublishing}
        onClose={() => setUnpublishing(false)}
        title="Thu hồi lịch tuần"
        description="Mọi người sẽ không xem được bản đã công bố của tuần này nữa cho tới khi công bố lại."
        confirmLabel="Thu hồi"
        destructive
        isLoading={unpublish.isPending}
        onConfirm={() => w && unpublish.mutate(
          { legalEntityId: w.legalEntityId, weekStart: w.weekStart, rowVersionBase64: w.rowVersionBase64 },
          { onSettled: () => setUnpublishing(false) },
        )}
      />
    </div>
  );
}
