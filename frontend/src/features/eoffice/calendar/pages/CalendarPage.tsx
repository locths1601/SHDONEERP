import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, UserCog, UserRound } from 'lucide-react';
import { Button, CustomSelect, PageContainer, Tabs } from '@/components/common';
import { QueryErrorState } from '@/components/common/QueryState';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';
import { useAuthStore } from '@/stores/authStore';
import {
  addDays,
  addMonths,
  CALENDAR_PERMISSIONS,
  dayMonth,
  fullDate,
  isValidDay,
  startOfWeek,
  todayVn,
  vnToUtc,
  weekdayLabel,
  type DayKey,
} from '../calendarUi';
import { CalendarGrid, visibleRange, type CalendarMode } from '../components/CalendarGrid';
import { CalendarDelegationDrawer } from '../components/CalendarDelegationDrawer';
import { CalendarRoomsPanel } from '../components/CalendarSettingsPanels';
import { EventDetailDrawer } from '../components/EventDetailDrawer';
import { EventFormDrawer } from '../components/EventFormDrawer';
import { WeeklySchedulePanel } from '../components/WeeklySchedulePanel';
import { useCalendarDelegations, useCalendarEventTypes, useCalendarLegalEntities, useCalendarRange, useCalendarRooms, useCalendarUserSearch } from '../hooks/useCalendar';
import type { CalendarDelegationPerson, CalendarView } from '../types';

const MODES: { value: CalendarMode; label: string }[] = [
  { value: 'day', label: 'Ngày' },
  { value: 'week', label: 'Tuần' },
  { value: 'month', label: 'Tháng' },
];

const VIEWS: { value: CalendarView; label: string }[] = [
  { value: 'Mine', label: 'Lịch của tôi' },
  { value: 'Room', label: 'Lịch phòng' },
  { value: 'User', label: 'Lịch người khác' },
];

function rangeLabel(mode: CalendarMode, anchor: DayKey) {
  if (mode === 'day') return `${weekdayLabel(anchor)}, ${fullDate(anchor)}`;
  if (mode === 'week') {
    const from = startOfWeek(anchor);
    return `${dayMonth(from)} – ${fullDate(addDays(from, 6))}`;
  }
  return `Tháng ${Number(anchor.slice(5, 7))}/${anchor.slice(0, 4)}`;
}

/** Chọn người để xem lịch (chỉ thấy bận / vắng mặt, trừ lịch mình cùng tham gia). Tìm ở máy chủ theo tên / mã nhân viên. */
function UserViewPicker({ value, valueLabel, principals, onChange }: {
  value: string;
  valueLabel: string;
  /** Người đã ủy quyền cho mình: hiện sẵn đầu danh sách (xem đầy đủ, thêm thay được). */
  principals: CalendarDelegationPerson[];
  onChange: (id: string, name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);
  const { data = [], isFetching } = useCalendarUserSearch(debounced, null, open);
  return (
    <div className="relative w-44 shrink-0 sm:w-56">
      <Button size="sm" variant="outline" className="w-full justify-start" aria-expanded={open} aria-label="Chọn người để xem lịch" onClick={() => setOpen((v) => !v)}>
        <UserRound className="mr-1 h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{value ? valueLabel || 'Người đã chọn' : 'Chọn người…'}</span>
      </Button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-72 max-w-[85vw] rounded-md border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
            placeholder="Tên hoặc mã nhân viên…"
            aria-label="Tìm người"
            className="h-[26px] w-full rounded-md border border-slate-300 bg-white px-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <ul className="mt-1 max-h-56 overflow-y-auto" role="listbox" aria-label="Người">
            {!debounced && principals.map((u) => (
              <li key={`p-${u.userId}`}>
                <button type="button" role="option" aria-selected={u.userId === value}
                  className="flex w-full min-w-0 items-baseline gap-1.5 rounded px-2 py-1.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                  title="Đã ủy quyền lịch cho bạn"
                  onClick={() => { onChange(u.userId, u.fullName); setOpen(false); }}>
                  <span className="truncate font-medium text-slate-800 dark:text-slate-100">{u.fullName}</span>
                  <span className="shrink-0 text-2xs text-sky-700 dark:text-sky-300">ủy quyền</span>
                </button>
              </li>
            ))}
            {isFetching && data.length === 0 && <li className="px-2 py-1.5 text-xs text-slate-500">Đang tìm…</li>}
            {!isFetching && data.length === 0 && <li className="px-2 py-1.5 text-xs text-slate-500">Không tìm thấy người phù hợp.</li>}
            {data.map((u) => (
              <li key={u.userId}>
                <button type="button" role="option" aria-selected={u.userId === value}
                  className="flex w-full min-w-0 items-baseline gap-1.5 rounded px-2 py-1.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                  title={[u.jobTitle, u.orgUnitName].filter(Boolean).join(' · ') || undefined}
                  onClick={() => { onChange(u.userId, u.fullName); setOpen(false); }}>
                  <span className="truncate font-medium text-slate-800 dark:text-slate-100">{u.fullName}</span>
                  {u.employeeCode && <span className="shrink-0 font-mono text-2xs text-slate-500">{u.employeeCode}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

type PageTab = 'calendar' | 'weekly' | 'rooms';

/**
 * Lịch công tác (EO-09..EO-11b): lịch của tôi, lịch phòng, lịch người khác; thêm / sửa / hủy / trả lời; thiết lập phòng;
 * lịch công tác tuần (LCT-13) và ủy quyền lịch (LCT-14).
 */
export const CalendarPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManageRooms = hasPermission(CALENDAR_PERMISSIONS.roomManage);
  const rawTab = params.get('tab');
  const tab: PageTab = rawTab === 'rooms' && canManageRooms ? 'rooms' : rawTab === 'weekly' ? 'weekly' : 'calendar';
  const mode = (MODES.find((m) => m.value === params.get('mode'))?.value ?? 'week') as CalendarMode;
  const view = (VIEWS.find((v) => v.value === params.get('view'))?.value ?? 'Mine') as CalendarView;
  const anchor = isValidDay(params.get('date')) ? (params.get('date') as DayKey) : todayVn();
  const roomId = params.get('room') ?? '';
  const userId = params.get('user') ?? '';
  const openEventId = params.get('event');
  const weekParam = params.get('week');
  const weekStart = isValidDay(weekParam) ? startOfWeek(weekParam as DayKey) : startOfWeek(todayVn());
  const [userLabel, setUserLabel] = useState('');
  const [delegationOpen, setDelegationOpen] = useState(false);
  // Người được ủy quyền không cần quyền thêm lịch riêng: thêm thay người đang xem lịch (LCT-14).
  const delegations = useCalendarDelegations();
  const principals = delegations.data?.principals ?? [];
  const viewedPrincipal = view === 'User' ? principals.find((p) => p.userId === userId) ?? null : null;
  const canCreate = hasPermission(CALENDAR_PERMISSIONS.create) || principals.length > 0;
  const createFor = viewedPrincipal ? { userId: viewedPrincipal.userId, fullName: viewedPrincipal.fullName, employeeCode: viewedPrincipal.employeeCode } : null;
  const [form, setForm] = useState<{ open: boolean; eventId: string | null; day: DayKey | null; minutes: number | null }>({
    open: false, eventId: null, day: null, minutes: null,
  });

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const rooms = useCalendarRooms(null);
  const legalEntities = useCalendarLegalEntities(hasPermission(CALENDAR_PERMISSIONS.create));
  const homeWindow = (legalEntities.data ?? []).find((l) => l.isHome) ?? (legalEntities.data ?? [])[0];

  const query = useMemo(() => {
    if (tab !== 'calendar') return null;
    if (view === 'Room' && !roomId) return null;
    if (view === 'User' && !userId) return null;
    const { from, to } = visibleRange(mode, anchor);
    return { fromUtc: vnToUtc(from, 0), toUtc: vnToUtc(to, 0), view, roomId: view === 'Room' ? roomId : null, userId: view === 'User' ? userId : null };
  }, [tab, view, roomId, userId, mode, anchor]);
  const range = useCalendarRange(query);
  // Lọc theo loại (LCT-12) trên dữ liệu máy chủ đã trả theo quyền; sự kiện bị che (không rõ loại) ẩn khi đang lọc.
  const typeFilter = params.get('type') ?? '';
  const eventTypes = useCalendarEventTypes(false);
  const events = useMemo(
    () => (range.data ?? []).filter((e) => !typeFilter || e.eventTypeId === typeFilter),
    [range.data, typeFilter],
  );
  const fit = useViewportFitHeight({ mode: 'height' });

  const step = (dir: -1 | 1) => update({ date: mode === 'month' ? addMonths(anchor, dir) : addDays(anchor, dir * (mode === 'week' ? 7 : 1)) });

  return (
    <PageContainer
      compact
      title="Lịch công tác"
      subtitle="Họp, tiếp khách, gặp khách hàng, đi công tác và việc riêng trên cùng một lịch. Trùng phòng không lưu được; người tham gia đang bận được cảnh báo."
      breadcrumbs={[{ label: 'Văn phòng số' }, { label: 'Lịch công tác' }]}
      actions={
        <div className="flex w-full min-w-0 items-center gap-2 lg:w-auto lg:flex-nowrap">
          {/* Màn hẹp: nhóm tab co lại (Tabs tự gom tab thừa vào "Tất cả tab"), nút bên phải giữ nguyên. */}
          <div className="min-w-0 flex-1 lg:flex-none">
          <Tabs
            size="sm"
            activeTab={tab}
            onChange={(id) => update({ tab: id === 'calendar' ? null : id })}
            tabs={[
              { id: 'calendar', label: 'Lịch' },
              { id: 'weekly', label: 'Lịch tuần', shortLabel: 'Tuần' },
              ...(canManageRooms ? [{ id: 'rooms', label: 'Phòng họp', shortLabel: 'Phòng' }] : []),
            ]}
          />
          </div>
          <Button size="sm" variant="outline" className="shrink-0" title="Ủy quyền lịch" aria-label="Ủy quyền lịch" onClick={() => setDelegationOpen(true)}>
            <UserCog className="h-3.5 w-3.5 xl:mr-1" />
            <span className="hidden xl:inline">Ủy quyền</span>
          </Button>
          {tab === 'calendar' && canCreate && (
            <Button size="sm" className="shrink-0" title={createFor ? `Thêm lịch thay ${createFor.fullName}` : undefined}
              onClick={() => setForm({ open: true, eventId: null, day: anchor === todayVn() ? null : anchor, minutes: null })}>
              <Plus className="h-3.5 w-3.5 sm:mr-1" />
              <span className="hidden sm:inline">{createFor ? 'Thêm thay' : 'Thêm lịch'}</span>
            </Button>
          )}
        </div>
      }
    >
      {tab === 'rooms' ? (
        <CalendarRoomsPanel />
      ) : tab === 'weekly' ? (
        <WeeklySchedulePanel
          weekStart={weekStart}
          legalEntityId={params.get('le') ?? ''}
          onChange={(patch) => update({
            ...(patch.week !== undefined ? { week: patch.week } : {}),
            ...(patch.le !== undefined ? { le: patch.le } : {}),
          })}
          onOpenEvent={(id) => update({ event: id })}
        />
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2" role="toolbar" aria-label="Điều hướng lịch">
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto no-scrollbar">
              <div className="w-36 shrink-0 sm:w-40">
                <CustomSelect size="sm" ariaLabel="Chế độ xem" value={view} onChange={(v) => update({ view: v === 'Mine' ? null : v })}
                  options={VIEWS.map((v) => ({ value: v.value, label: v.label }))} />
              </div>
              {view === 'Room' && (
                <div className="w-44 shrink-0 sm:w-56">
                  <CustomSelect size="sm" searchable ariaLabel="Chọn phòng" value={roomId} onChange={(v) => update({ room: v })}
                    options={(rooms.data ?? []).map((r) => ({ value: r.id, label: r.name, sublabel: `${r.legalEntityName} · ${r.capacity} chỗ`, group: r.legalEntityName }))}
                    placeholder={rooms.isLoading ? 'Đang tải…' : rooms.data?.length ? 'Chọn phòng…' : 'Chưa có phòng'} />
                </div>
              )}
              {view === 'User' && (
                <UserViewPicker value={userId} valueLabel={userLabel || viewedPrincipal?.fullName || ''} principals={principals}
                  onChange={(id, name) => { setUserLabel(name); update({ user: id }); }} />
              )}
              <div className="w-32 shrink-0 sm:w-40">
                <CustomSelect size="sm" ariaLabel="Lọc theo loại" value={typeFilter} onChange={(v) => update({ type: v })}
                  options={[{ value: '', label: 'Mọi loại' }, ...(eventTypes.data ?? []).map((t) => ({ value: t.id, label: t.name }))]} />
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button size="sm" variant="outline" className="w-[26px] px-0" aria-label="Trước" title="Trước" onClick={() => step(-1)}>
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button size="sm" variant="outline" onClick={() => update({ date: null })} disabled={anchor === todayVn()}>Hôm nay</Button>
                <Button size="sm" variant="outline" className="w-[26px] px-0" aria-label="Sau" title="Sau" onClick={() => step(1)}>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
              <span className="shrink-0 whitespace-nowrap text-[13px] font-medium text-slate-700 dark:text-slate-200" aria-live="polite">{rangeLabel(mode, anchor)}</span>
            </div>
            <div className="flex shrink-0 items-center rounded-md border border-slate-200 p-0.5 dark:border-slate-700" role="group" aria-label="Khoảng xem">
              {MODES.map((m) => (
                <button key={m.value} type="button" aria-pressed={mode === m.value} onClick={() => update({ mode: m.value === 'week' ? null : m.value })}
                  className={`h-[22px] rounded px-2 text-xs ${mode === m.value ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div ref={fit.ref} style={fit.style} className="relative flex min-h-[420px] flex-col short:min-h-[300px]">
            {range.isError ? (
              <QueryErrorState error={range.error} onRetry={() => range.refetch()} title="Không tải được lịch" />
            ) : !query ? (
              <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 text-[13px] text-slate-500 dark:border-slate-700">
                {view === 'Room' ? 'Chọn phòng để xem lịch đặt phòng.' : 'Chọn người để xem khung giờ bận của họ.'}
              </div>
            ) : (
              <>
                <CalendarGrid
                  mode={mode}
                  anchor={anchor}
                  events={events}
                  onSelectEvent={(id) => update({ event: id })}
                  onCreateAt={canCreate && (view === 'Mine' || !!viewedPrincipal) ? (day, minutes) => setForm({ open: true, eventId: null, day, minutes }) : undefined}
                  workStartMinutes={homeWindow?.roomBookingStartMinutes}
                  workEndMinutes={homeWindow?.roomBookingEndMinutes}
                />
                {range.isFetching && (
                  <div className="pointer-events-none absolute right-2 top-1 rounded bg-white/80 px-1.5 text-2xs text-slate-500 dark:bg-slate-900/80" aria-live="polite">Đang tải…</div>
                )}
                {!range.isLoading && (range.data ?? []).length === 0 && view === 'Mine' && (
                  <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-xs text-slate-500">
                    Không có lịch trong khoảng này.{canCreate ? ' Bấm vào ô trống hoặc "Thêm lịch" để tạo.' : ''}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <EventDetailDrawer
        eventId={openEventId}
        onClose={() => update({ event: null })}
        onEdit={(id) => {
          update({ event: null });
          setForm({ open: true, eventId: id, day: null, minutes: null });
        }}
      />
      <EventFormDrawer
        isOpen={form.open}
        eventId={form.eventId}
        initialDay={form.day}
        initialMinutes={form.minutes}
        initialOnBehalfOf={createFor}
        onClose={() => setForm({ open: false, eventId: null, day: null, minutes: null })}
        onSaved={(id) => update({ event: id })}
      />
      <CalendarDelegationDrawer
        isOpen={delegationOpen}
        onClose={() => setDelegationOpen(false)}
        onViewCalendar={(p) => {
          setDelegationOpen(false);
          setUserLabel(p.fullName);
          update({ tab: null, view: 'User', user: p.userId });
        }}
      />
    </PageContainer>
  );
};
