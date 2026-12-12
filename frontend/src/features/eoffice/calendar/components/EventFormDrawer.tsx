import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertTriangle, CalendarCheck2, Paperclip, Plus, Trash2, X } from 'lucide-react';
import { Button, ChoiceButtons, CustomSelect, DatePicker, Input, SideDrawer, Switch, Textarea, TimePicker } from '@/components/common';
import { asApiError, MutationErrorBanner, QueryErrorState } from '@/components/common/QueryState';
import { FIELD_LABEL, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { useAuthStore } from '@/stores/authStore';
import { AttachmentIcon, AttachmentUploader, useAttachmentUpload } from '../../files';
import {
  addDays,
  allowedLocationKinds,
  formatRange,
  hhmm,
  LOCATION_KIND_LABEL,
  PREPARATION,
  ROOM_CONFLICT_CODE,
  ROOM_KIND_LABEL,
  todayVn,
  vnParts,
  vnToUtc,
  type DayKey,
  utcMs,
} from '../calendarUi';
import { CALENDAR_BASE } from '../calendarService';
import {
  useCalendarCheck,
  useCalendarDelegations,
  useCalendarEvent,
  useCalendarEventTypes,
  useCalendarLegalEntities,
  useCalendarRooms,
  useSaveCalendarEvent,
} from '../hooks/useCalendar';
import type { CalendarCheckRequest, CalendarEvent, CalendarEventType, CalendarLocationKind, CalendarSeriesScope } from '../types';
import { NO_REPEAT, RecurrenceFields, toRecurrence, type RepeatState } from './RecurrenceFields';
import { PeoplePicker, type Person } from './PeoplePicker';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** null = thêm lịch mới. */
  eventId: string | null;
  /** Ngày / phút bắt đầu gợi ý khi thêm mới (bấm vào ô trống trên lưới). */
  initialDay?: DayKey | null;
  initialMinutes?: number | null;
  /** Thêm mới thay người đã ủy quyền cho mình (đang xem lịch của họ) — LCT-14. */
  initialOnBehalfOf?: Person | null;
  onSaved?: (id: string) => void;
}

const MAX_ATTACHMENTS = 20;
const TIME = /^\d{2}:\d{2}$/;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

const guestSchema = z.object({
  fullName: z.string().max(150, 'Tối đa 150 ký tự.'),
  organization: z.string().max(200, 'Tối đa 200 ký tự.'),
  jobTitle: z.string().max(150, 'Tối đa 150 ký tự.'),
  companions: z.coerce.number().int().min(0, 'Không âm.').max(500, 'Tối đa 500.'),
});

const schema = z
  .object({
    eventTypeId: z.string().min(1, 'Chọn loại sự kiện.'),
    legalEntityId: z.string().min(1, 'Chọn đơn vị.'),
    title: z.string().trim().min(1, 'Nhập tiêu đề.').max(200, 'Tối đa 200 ký tự.'),
    day: z.string().min(1, 'Chọn ngày.'),
    endDay: z.string(),
    startTime: z.string(),
    endTime: z.string(),
    isAllDay: z.boolean(),
    locationKind: z.enum(['Room', 'Online', 'External', 'None']),
    roomId: z.string(),
    onlineUrl: z.string().trim().max(500, 'Tối đa 500 ký tự.'),
    address: z.string().trim().max(300, 'Tối đa 300 ký tự.'),
    hostUserId: z.string().min(1, 'Chọn người chủ trì.'),
    agenda: z.string().max(4000, 'Tối đa 4000 ký tự.'),
    isPrivate: z.boolean(),
    guests: z.array(guestSchema),
    preparationItems: z.array(z.string()),
    preparationNote: z.string().max(1000, 'Tối đa 1000 ký tự.'),
  })
  .superRefine((v, ctx) => {
    if (!v.isAllDay) {
      if (!TIME.test(v.startTime)) ctx.addIssue({ code: 'custom', path: ['startTime'], message: 'Chọn giờ bắt đầu.' });
      if (!TIME.test(v.endTime)) ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'Chọn giờ kết thúc.' });
      if (TIME.test(v.startTime) && TIME.test(v.endTime) && (v.endDay || v.day) === v.day && toMin(v.endTime) <= toMin(v.startTime))
        ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'Giờ kết thúc phải sau giờ bắt đầu.' });
    }
    if (v.endDay && v.endDay < v.day) ctx.addIssue({ code: 'custom', path: ['endDay'], message: 'Ngày kết thúc không trước ngày bắt đầu.' });
    if (v.locationKind === 'Room' && !v.roomId) ctx.addIssue({ code: 'custom', path: ['roomId'], message: 'Chọn phòng.' });
    if (v.locationKind === 'Room' && TIME.test(v.startTime) && TIME.test(v.endTime) && (toMin(v.startTime) % 5 || toMin(v.endTime) % 5))
      ctx.addIssue({ code: 'custom', path: ['startTime'], message: 'Giờ đặt phòng theo bước 5 phút.' });
    if (v.locationKind === 'Online' && !/^https?:\/\/\S+$/i.test(v.onlineUrl)) ctx.addIssue({ code: 'custom', path: ['onlineUrl'], message: 'Nhập link họp http(s).' });
    if (v.locationKind === 'Room' && v.onlineUrl && !/^https?:\/\/\S+$/i.test(v.onlineUrl)) ctx.addIssue({ code: 'custom', path: ['onlineUrl'], message: 'Link phải bắt đầu bằng http(s)://' });
    if (v.locationKind === 'External' && !v.address.trim()) ctx.addIssue({ code: 'custom', path: ['address'], message: 'Nhập địa chỉ.' });
    v.guests.forEach((g, i) => {
      if (!g.fullName.trim() && !g.organization.trim()) ctx.addIssue({ code: 'custom', path: ['guests', i, 'fullName'], message: 'Nhập tên khách hoặc đơn vị.' });
    });
  });

type FormValues = z.infer<typeof schema>;

const roundUp30 = (m: number) => Math.min(1410, Math.ceil(m / 30) * 30);

function emptyValues(day: DayKey, minutes: number | null, hostUserId: string, legalEntityId: string): FormValues {
  const start = minutes ?? roundUp30(vnParts(new Date()).minutes + 1);
  return {
    eventTypeId: '',
    legalEntityId,
    title: '',
    day,
    endDay: '',
    startTime: hhmm(start),
    endTime: hhmm(Math.min(start + 60, 1435)),
    isAllDay: false,
    locationKind: 'None',
    roomId: '',
    onlineUrl: '',
    address: '',
    hostUserId,
    agenda: '',
    isPrivate: false,
    guests: [],
    preparationItems: [],
    preparationNote: '',
  };
}

function fromEvent(e: CalendarEvent): FormValues {
  const s = vnParts(e.startUtc);
  const en = vnParts(e.endUtc);
  const lastDay = e.isAllDay ? vnParts(new Date(utcMs(e.endUtc) - 1)).day : en.day;
  return {
    eventTypeId: e.eventTypeId ?? '',
    legalEntityId: e.legalEntityId,
    title: e.title,
    day: s.day,
    endDay: lastDay !== s.day ? lastDay : '',
    startTime: hhmm(s.minutes),
    endTime: hhmm(en.minutes),
    isAllDay: e.isAllDay,
    locationKind: e.locationKind ?? 'None',
    roomId: e.roomId ?? '',
    onlineUrl: e.onlineUrl ?? '',
    address: e.address ?? '',
    hostUserId: e.hostUserId ?? '',
    agenda: e.agenda ?? '',
    isPrivate: e.isPrivate,
    guests: e.guests.map((g) => ({ fullName: g.fullName, organization: g.organization ?? '', jobTitle: g.jobTitle ?? '', companions: g.companions })),
    preparationItems: e.preparationCodes,
    preparationNote: e.preparationNote ?? '',
  };
}

/** Khung giờ UTC của form; null khi chưa đủ dữ liệu. */
function timeRange(v: Pick<FormValues, 'day' | 'endDay' | 'startTime' | 'endTime' | 'isAllDay'>, multiDay: boolean): { startUtc: string; endUtc: string } | null {
  if (!v.day) return null;
  const lastDay = multiDay && v.endDay ? v.endDay : v.day;
  if (v.isAllDay) return { startUtc: vnToUtc(v.day, 0), endUtc: vnToUtc(addDays(lastDay, 1), 0) };
  if (!TIME.test(v.startTime) || !TIME.test(v.endTime)) return null;
  const startUtc = vnToUtc(v.day, toMin(v.startTime));
  const endUtc = vnToUtc(lastDay, toMin(v.endTime));
  return endUtc > startUtc ? { startUtc, endUtc } : null;
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  const key = JSON.stringify(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [key, ms]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

/** Thêm / sửa sự kiện Lịch công tác (EO-10). Các ô hiện theo cấu hình của loại sự kiện (SPEC v0.3 §2); máy chủ kiểm lại mọi ràng buộc. */
export function EventFormDrawer({ isOpen, onClose, eventId, initialDay, initialMinutes, initialOnBehalfOf, onSaved }: Props) {
  const me = useAuthStore((s) => s.user);
  const eventQuery = useCalendarEvent(isOpen ? eventId : null);
  const existing = eventId ? eventQuery.data ?? null : null;
  const types = useCalendarEventTypes(false);
  // Tạo thay (LCT-14): '' = tự tạo; ngược lại là người đã ủy quyền cho mình. Đơn vị, chủ trì mặc định tính theo người đó.
  const [onBehalfOf, setOnBehalfOf] = useState('');
  const delegations = useCalendarDelegations(isOpen && !eventId);
  const principals = delegations.data?.principals ?? [];
  const legalEntities = useCalendarLegalEntities(isOpen, eventId ? null : onBehalfOf || null);
  const save = useSaveCalendarEvent();
  const rowVersionRef = useRef<string | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [keptAttachmentIds, setKeptAttachmentIds] = useState<string[]>([]);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  // Lặp lại (LCT-07): chỉ khi thêm mới; sửa một lần của chuỗi thì chọn phạm vi.
  const [repeat, setRepeat] = useState<RepeatState>(NO_REPEAT);
  const [skipConflicts, setSkipConflicts] = useState(false);
  const [seriesScope, setSeriesScope] = useState<CalendarSeriesScope>('Occurrence');

  const { control, register, handleSubmit, reset, watch, setValue, getValues, formState } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: emptyValues(todayVn(), null, '', ''),
  });
  const guests = useFieldArray({ control, name: 'guests' });
  const values = watch();
  const uploads = useAttachmentUpload(CALENDAR_BASE, values.legalEntityId || null);

  // Loại đã ngừng dùng vẫn hiện khi sửa sự kiện cũ thuộc loại đó.
  const typeOptions = useMemo(() => {
    const list = [...(types.data ?? [])];
    if (existing?.eventTypeId && !list.some((t) => t.id === existing.eventTypeId))
      list.push({ id: existing.eventTypeId, name: existing.eventTypeName ?? 'Loại đã ngừng dùng' } as CalendarEventType);
    return list;
  }, [types.data, existing]);
  const type = (types.data ?? []).find((t) => t.id === values.eventTypeId) ?? null;
  const legalEntity = (legalEntities.data ?? []).find((l) => l.id === values.legalEntityId) ?? null;
  const rooms = useCalendarRooms(values.legalEntityId || null);
  const multiDay = !!type?.allowMultiDay;
  const kinds = type ? allowedLocationKinds(type.locationMode) : [];

  const load = (e: CalendarEvent | null) => {
    rowVersionRef.current = e?.rowVersionBase64 ?? null;
    const behalf = e ? null : initialOnBehalfOf ?? null;
    setOnBehalfOf(behalf?.userId ?? '');
    const subject: Person | null = behalf ?? (me ? { userId: me.id, fullName: me.fullName ?? 'Tôi', employeeCode: null } : null);
    const home = behalf ? undefined : (legalEntities.data ?? []).find((l) => l.isHome) ?? (legalEntities.data ?? [])[0];
    reset(e ? fromEvent(e) : emptyValues(initialDay ?? todayVn(), initialMinutes ?? null, subject?.userId ?? '', home?.id ?? ''));
    setPeople(
      e
        ? e.participants.map((p) => ({ userId: p.userId, fullName: p.fullName, employeeCode: p.employeeCode }))
        : subject
          ? [subject]
          : [],
    );
    setKeptAttachmentIds(e ? e.attachments.map((a) => a.id) : []);
    setUploadErrors([]);
    setRepeat(NO_REPEAT);
    setSkipConflicts(false);
    setSeriesScope('Occurrence');
    uploads.reset();
  };

  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen) {
      loadedFor.current = null;
      return;
    }
    const key = eventId ?? `new:${initialDay ?? ''}:${initialMinutes ?? ''}`;
    if (loadedFor.current === key) return;
    if (eventId && !existing) return;
    loadedFor.current = key;
    save.reset();
    load(existing);
  }, [isOpen, eventId, existing, initialDay, initialMinutes]); // eslint-disable-line react-hooks/exhaustive-deps

  // Danh sách đơn vị tải sau khi mở form mới: chọn sẵn đơn vị chính của người dùng.
  useEffect(() => {
    if (isOpen && !eventId && !getValues('legalEntityId') && legalEntities.data?.length) {
      const home = legalEntities.data.find((l) => l.isHome) ?? legalEntities.data[0];
      setValue('legalEntityId', home.id);
    }
  }, [isOpen, eventId, legalEntities.data, getValues, setValue]);

  // Đổi loại: chỉnh địa điểm, riêng tư mặc định, bỏ khách / chuẩn bị / nhiều ngày mà loại mới không có.
  const appliedType = useRef<string | null>(null);
  useEffect(() => {
    if (!type || appliedType.current === type.id) return;
    const first = appliedType.current === null && !!existing;
    appliedType.current = type.id;
    if (first) return;
    const allowed = allowedLocationKinds(type.locationMode);
    if (!allowed.includes(getValues('locationKind'))) setValue('locationKind', allowed[0], { shouldDirty: true });
    if (!eventId) setValue('isPrivate', type.defaultPrivate, { shouldDirty: true });
    if (type.guestMode === 'None') setValue('guests', [], { shouldDirty: true });
    if (type.guestMode === 'Required' && getValues('guests').length === 0)
      setValue('guests', [{ fullName: '', organization: '', jobTitle: '', companions: 0 }], { shouldDirty: true });
    if (!type.requirePreparation) {
      setValue('preparationItems', []);
      setValue('preparationNote', '');
    }
    if (!type.allowMultiDay) {
      setValue('isAllDay', false);
      setValue('endDay', '');
    }
  }, [type, existing, eventId, getValues, setValue]);
  useEffect(() => {
    if (!isOpen) appliedType.current = null;
  }, [isOpen]);

  // Người chủ trì luôn có trong danh sách tham gia.
  const host = people.find((p) => p.userId === values.hostUserId);
  const range = timeRange(values, multiDay);
  const roomId = values.locationKind === 'Room' && values.roomId ? values.roomId : null;
  const spansDays = multiDay && !!values.endDay && values.endDay !== values.day;
  const recurrence = !eventId && !spansDays ? toRecurrence(repeat, values.day) : { value: null, error: null };
  const guestCount = values.guests.filter((g) => g.fullName.trim() || g.organization.trim()).reduce((n, g) => n + 1 + (Number(g.companions) || 0), 0);
  const checkRequest = useDebounced<CalendarCheckRequest | null>(
    isOpen && range && values.legalEntityId
      ? {
          legalEntityId: values.legalEntityId,
          startUtc: range.startUtc,
          endUtc: range.endUtc,
          isAllDay: values.isAllDay,
          roomId,
          hostUserId: values.hostUserId || null,
          participantUserIds: people.map((p) => p.userId),
          guestCount,
          excludeEventId: eventId,
          onBehalfOfUserId: eventId ? null : onBehalfOf || null,
          recurrence: recurrence.value,
        }
      : null,
    400,
  );
  const check = useCalendarCheck(checkRequest);
  const busyIds = (check.data?.busyParticipants ?? []).map((b) => b.userId);

  const existingFiles = (existing?.attachments ?? []).filter((a) => keptAttachmentIds.includes(a.id));
  const attachmentCount = existingFiles.length + uploads.items.length;

  const applySuggestion = (startUtc: string, endUtc: string) => {
    const s = vnParts(startUtc);
    const e = vnParts(endUtc);
    setValue('day', s.day, { shouldDirty: true });
    setValue('startTime', hhmm(s.minutes), { shouldDirty: true });
    setValue('endTime', hhmm(e.minutes), { shouldDirty: true });
  };

  const submit = handleSubmit(async (v) => {
    const r = timeRange(v, multiDay);
    if (!r) return;
    try {
      const result = await save.mutateAsync({
        id: existing?.id ?? null,
        payload: {
          legalEntityId: v.legalEntityId,
          eventTypeId: v.eventTypeId,
          title: v.title.trim(),
          startUtc: r.startUtc,
          endUtc: r.endUtc,
          isAllDay: v.isAllDay,
          locationKind: v.locationKind as CalendarLocationKind,
          roomId: v.locationKind === 'Room' ? v.roomId : null,
          onlineUrl: v.locationKind === 'Online' || v.locationKind === 'Room' ? v.onlineUrl.trim() || null : null,
          address: v.locationKind === 'External' ? v.address.trim() : null,
          hostUserId: v.hostUserId,
          agenda: v.agenda.trim() || null,
          isPrivate: v.isPrivate,
          participantUserIds: people.map((p) => p.userId),
          guests: v.guests
            .filter((g) => g.fullName.trim() || g.organization.trim())
            .map((g) => ({ fullName: g.fullName.trim(), organization: g.organization.trim() || null, jobTitle: g.jobTitle.trim() || null, companions: Number(g.companions) || 0 })),
          preparationItems: v.preparationItems,
          preparationNote: v.preparationNote.trim() || null,
          attachmentIds: [...keptAttachmentIds, ...uploads.attachments.map((a) => a.id)],
          onBehalfOfUserId: existing ? null : onBehalfOf || null,
          recurrence: existing ? null : recurrence.value,
          skipConflicts: !existing && !!recurrence.value && skipConflicts,
          seriesScope: existing?.seriesId ? seriesScope : null,
          rowVersionBase64: rowVersionRef.current,
        },
      });
      onSaved?.(result.id);
      onClose();
    } catch {
      // Lỗi hiện ở đầu form: trùng phòng (banner riêng) hoặc MutationErrorBanner (409 có nút tải lại).
    }
  });

  const saveError = asApiError(save.error);
  const roomConflictOnSave = saveError.code === ROOM_CONFLICT_CODE;
  const busy = save.isPending;
  const seriesConflicts = recurrence.value ? check.data?.seriesConflicts ?? [] : [];
  const blocked = busy || uploads.isUploading || uploads.hasPending || (!!check.data && !check.data.canSave)
    || !!recurrence.error || (seriesConflicts.length > 0 && !skipConflicts);
  const isDirty = formState.isDirty || uploads.items.length > 0 || keptAttachmentIds.length !== (existing?.attachments.length ?? 0)
    || people.length !== (existing?.participants.length ?? 1);
  const err = formState.errors;

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      title={existing ? 'Sửa lịch' : 'Thêm lịch'}
      subtitle="Trùng phòng thì không lưu được; người tham gia đang bận chỉ được cảnh báo."
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button onClick={() => void submit()} disabled={blocked} isLoading={busy}
            title={check.data && !check.data.canSave ? 'Sửa các lỗi về giờ / phòng trước khi lưu' : undefined}>
            {existing ? 'Lưu lịch' : 'Thêm lịch'}
          </Button>
        </div>
      }
    >
      {eventId && eventQuery.isError ? (
        <QueryErrorState error={eventQuery.error} onRetry={() => eventQuery.refetch()} title="Không tải được lịch" compact />
      ) : eventId && !existing ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}
        </div>
      ) : (
        <form onSubmit={(e) => e.preventDefault()} className="space-y-3" noValidate>
          {roomConflictOnSave ? (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/90 p-3 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{saveError.message}</span>
            </div>
          ) : (
            <MutationErrorBanner
              error={save.error}
              isReloading={eventQuery.isFetching}
              onReloadLatest={async () => {
                save.reset();
                if (eventId) {
                  const fresh = await eventQuery.refetch();
                  if (fresh.data) load(fresh.data);
                }
              }}
            />
          )}

          <section className={FORM_SECTION} aria-label="Thông tin chính">
            {!existing && principals.length > 0 && (
              <CustomSelect id="cal-behalf" label="Tạo cho" value={onBehalfOf}
                title="Bạn được ủy quyền tạo lịch thay những người này. Chủ trì và đơn vị mặc định theo người được chọn."
                onChange={(v) => {
                  setOnBehalfOf(v);
                  const principal = principals.find((p) => p.userId === v);
                  const subject: Person | null = principal
                    ? { userId: principal.userId, fullName: principal.fullName, employeeCode: principal.employeeCode }
                    : me ? { userId: me.id, fullName: me.fullName ?? 'Tôi', employeeCode: null } : null;
                  setPeople(subject ? [subject] : []);
                  setValue('hostUserId', subject?.userId ?? '', { shouldDirty: true });
                  setValue('legalEntityId', '', { shouldDirty: true });
                  setValue('roomId', '');
                }}
                options={[
                  { value: '', label: 'Tôi' },
                  ...principals.map((p) => ({ value: p.userId, label: `Thay ${p.fullName}`, sublabel: p.employeeCode ?? undefined })),
                ]} />
            )}
            <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2 [&>*]:min-w-0`}>
              <Controller
                name="eventTypeId"
                control={control}
                render={({ field }) => (
                  <CustomSelect id="cal-type" label="Loại sự kiện" required value={field.value} onChange={field.onChange}
                    options={typeOptions.map((t) => ({ value: t.id, label: t.name }))}
                    placeholder={types.isLoading ? 'Đang tải…' : 'Chọn loại'} error={err.eventTypeId?.message} />
                )}
              />
              <Controller
                name="legalEntityId"
                control={control}
                render={({ field }) => (
                  <CustomSelect id="cal-le" label="Đơn vị" required searchable value={field.value}
                    onChange={(v) => {
                      field.onChange(v);
                      setValue('roomId', '');
                    }}
                    disabled={!!existing || attachmentCount > 0}
                    title={existing ? 'Không đổi được đơn vị của lịch đã tạo' : attachmentCount > 0 ? 'Gỡ tệp đính kèm trước khi đổi đơn vị' : undefined}
                    options={(legalEntities.data ?? []).map((l) => ({ value: l.id, label: l.name }))}
                    placeholder={legalEntities.isLoading ? 'Đang tải…' : legalEntities.data?.length ? 'Chọn đơn vị' : 'Bạn chưa được thêm lịch ở đơn vị nào'}
                    error={err.legalEntityId?.message} />
                )}
              />
            </div>
            <Input id="cal-title" label="Tiêu đề" required maxLength={200} autoComplete="off" error={err.title?.message} {...register('title')} />
          </section>

          <section className={FORM_SECTION} aria-label="Thời gian">
            {multiDay && (
              <Controller
                name="isAllDay"
                control={control}
                render={({ field }) => (
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <span className="text-[13px] text-slate-700 dark:text-slate-200">Cả ngày</span>
                    <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Cả ngày" />
                  </label>
                )}
              />
            )}
            <div className={`${FORM_GRID} grid-cols-2 sm:grid-cols-4 [&>*]:min-w-0`}>
              <Controller name="day" control={control} render={({ field }) => (
                <DatePicker id="cal-day" label={multiDay ? 'Từ ngày' : 'Ngày'} required value={field.value || null} onChange={(v) => field.onChange(v)} error={err.day?.message} />
              )} />
              {multiDay && (
                <Controller name="endDay" control={control} render={({ field }) => (
                  <DatePicker id="cal-end-day" label="Đến ngày" isClearable value={field.value || null} minDate={values.day || undefined}
                    onChange={(v) => field.onChange(v)} error={err.endDay?.message} />
                )} />
              )}
              {!values.isAllDay && (
                <>
                  <Controller name="startTime" control={control} render={({ field }) => (
                    <TimePicker id="cal-start" label="Bắt đầu" required step={15} value={field.value}
                      onChange={(v) => {
                        const prev = getValues('startTime');
                        field.onChange(v);
                        // Giữ độ dài cuộc họp khi dời giờ bắt đầu.
                        if (TIME.test(prev) && TIME.test(v) && TIME.test(getValues('endTime')) && !getValues('endDay')) {
                          const len = toMin(getValues('endTime')) - toMin(prev);
                          if (len > 0 && toMin(v) + len < 1440) setValue('endTime', hhmm(toMin(v) + len));
                        }
                      }}
                      error={err.startTime?.message} />
                  )} />
                  <Controller name="endTime" control={control} render={({ field }) => (
                    <TimePicker id="cal-end" label="Kết thúc" required step={15} value={field.value} onChange={field.onChange} error={err.endTime?.message} />
                  )} />
                </>
              )}
            </div>
            {!existing && !spansDays && (
              <RecurrenceFields value={repeat} onChange={setRepeat} day={values.day} error={recurrence.error ?? (recurrence.value ? check.data?.seriesError ?? null : null)} />
            )}
            {existing?.seriesId && (
              existing.seriesFollowingCount > 0 ? (
                <ChoiceButtons<CalendarSeriesScope> label="Áp dụng cho" value={seriesScope}
                  options={[
                    { value: 'Occurrence', label: 'Chỉ lần này' },
                    { value: 'Following', label: `Lần này và ${existing.seriesFollowingCount} lần sau` },
                  ]}
                  onChange={setSeriesScope} />
              ) : (
                <p className="text-xs text-slate-500" title={existing.seriesRuleText ?? undefined}>Lần cuối của chuỗi lặp lại — chỉ sửa lần này.</p>
              )
            )}
          </section>

          {type && type.locationMode !== 'None' && (
            <section className={FORM_SECTION} aria-label="Địa điểm">
              {kinds.length > 1 && (
                <Controller name="locationKind" control={control} render={({ field }) => (
                  <ChoiceButtons label="Địa điểm" value={field.value as CalendarLocationKind}
                    options={kinds.map((k) => ({ value: k, label: LOCATION_KIND_LABEL[k] }))} onChange={field.onChange} />
                )} />
              )}
              {values.locationKind === 'Room' && (
                <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2 [&>*]:min-w-0`}>
                  <Controller name="roomId" control={control} render={({ field }) => (
                    <CustomSelect id="cal-room" label={kinds.length > 1 ? 'Phòng' : 'Phòng / khu tiếp khách'} required searchable value={field.value} onChange={field.onChange}
                      options={(rooms.data ?? []).filter((r) => r.legalEntityId === values.legalEntityId).map((r) => ({
                        value: r.id, label: r.name, sublabel: `${ROOM_KIND_LABEL[r.kind]} · ${r.capacity} chỗ${r.location ? ` · ${r.location}` : ''}`,
                      }))}
                      placeholder={rooms.isLoading ? 'Đang tải…' : rooms.data?.length ? 'Chọn phòng' : 'Đơn vị chưa có phòng'}
                      error={err.roomId?.message} />
                  )} />
                  <Input id="cal-url-room" label="Link họp trực tuyến (nếu có)" maxLength={500} autoComplete="off" placeholder="https://"
                    error={err.onlineUrl?.message} {...register('onlineUrl')} />
                </div>
              )}
              {values.locationKind === 'Online' && (
                <Input id="cal-url" label="Link họp trực tuyến" required maxLength={500} autoComplete="off" placeholder="https://" error={err.onlineUrl?.message} {...register('onlineUrl')} />
              )}
              {values.locationKind === 'External' && (
                <Input id="cal-address" label="Địa chỉ" required maxLength={300} autoComplete="off" error={err.address?.message} {...register('address')} />
              )}
              {legalEntity && values.locationKind === 'Room' && (
                <p className="text-xs text-slate-500">Đặt phòng trong khung {hhmm(legalEntity.roomBookingStartMinutes)}–{hhmm(legalEntity.roomBookingEndMinutes)}.</p>
              )}
            </section>
          )}

          <CheckPanel check={check.data ?? null} isFetching={check.isFetching} onApply={applySuggestion} />

          {recurrence.value && check.data && check.data.seriesOccurrences > 0 && (
            <section className={FORM_SECTION} aria-label="Chuỗi lặp lại">
              <p className="text-[13px] text-slate-700 dark:text-slate-200">
                <span className="font-medium">Chuỗi: </span>{check.data.seriesRuleText}
              </p>
              {seriesConflicts.length > 0 && (
                <div role="alert" className="space-y-1 rounded-lg border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200">
                  <p className="font-medium">{seriesConflicts.length} lần không đặt được:</p>
                  <ul className="list-disc pl-4">
                    {seriesConflicts.slice(0, 10).map((c) => (
                      <li key={c.startUtc}>{formatRange(c.startUtc, c.endUtc, false)} — {c.reason}</li>
                    ))}
                    {seriesConflicts.length > 10 && <li>… và {seriesConflicts.length - 10} lần khác</li>}
                  </ul>
                  <label className="flex cursor-pointer items-center gap-2 pt-1">
                    <input type="checkbox" className="h-3.5 w-3.5" checked={skipConflicts} onChange={(ev) => setSkipConflicts(ev.target.checked)} />
                    Bỏ qua các lần này, thêm các lần còn lại
                  </label>
                </div>
              )}
            </section>
          )}

          <section className={FORM_SECTION} aria-label="Người tham gia">
            <Controller name="hostUserId" control={control} render={({ field }) => (
              <CustomSelect id="cal-host" label="Người chủ trì" required searchable value={field.value} onChange={field.onChange}
                options={people.map((p) => ({ value: p.userId, label: p.fullName, sublabel: p.employeeCode ?? undefined }))}
                placeholder="Chọn trong danh sách tham gia" error={err.hostUserId?.message} />
            )} />
            <PeoplePicker
              people={people}
              onChange={(next) => {
                setPeople(next);
                if (!next.some((p) => p.userId === getValues('hostUserId'))) setValue('hostUserId', next[0]?.userId ?? '');
              }}
              lockedIds={host ? [host.userId] : []}
              busyIds={busyIds}
            />
          </section>

          {type && type.guestMode !== 'None' && (
            <section className={FORM_SECTION} aria-label="Khách bên ngoài">
              <div className="flex items-center justify-between gap-2">
                <span className={FIELD_LABEL}>Khách bên ngoài{type.guestMode === 'Required' ? ' *' : ''}</span>
                <Button type="button" variant="ghost" size="xs" onClick={() => guests.append({ fullName: '', organization: '', jobTitle: '', companions: 0 })} disabled={guests.fields.length >= 50}>
                  <Plus className="mr-1 h-3.5 w-3.5" /> Thêm khách
                </Button>
              </div>
              {guests.fields.length === 0 && <p className="text-xs text-slate-500">Chưa có khách.</p>}
              {guests.fields.map((g, i) => (
                <div key={g.id} className="grid grid-cols-2 items-start gap-x-2 gap-y-1 sm:grid-cols-[1fr_1fr_1fr_5rem_auto]">
                  <Input aria-label={`Tên khách ${i + 1}`} placeholder="Họ tên" maxLength={150} error={err.guests?.[i]?.fullName?.message} {...register(`guests.${i}.fullName` as const)} />
                  <Input aria-label={`Đơn vị khách ${i + 1}`} placeholder="Đơn vị / công ty" maxLength={200} {...register(`guests.${i}.organization` as const)} />
                  <Input aria-label={`Chức vụ khách ${i + 1}`} placeholder="Chức vụ" maxLength={150} {...register(`guests.${i}.jobTitle` as const)} />
                  <Input aria-label={`Số người đi cùng ${i + 1}`} title="Số người đi cùng" type="number" min={0} max={500} {...register(`guests.${i}.companions` as const)} />
                  <Button type="button" variant="ghost" size="sm" className="w-[30px] px-0" aria-label={`Xoá khách ${i + 1}`} onClick={() => guests.remove(i)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </section>
          )}

          {type?.requirePreparation && (
            <section className={FORM_SECTION} aria-label="Chuẩn bị">
              <span className={FIELD_LABEL} title="Hành chính / Lễ tân nhận thông báo để chuẩn bị">Yêu cầu chuẩn bị</span>
              <Controller name="preparationItems" control={control} render={({ field }) => (
                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {PREPARATION.map((p) => (
                    <label key={p.value} className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-slate-700 dark:text-slate-200">
                      <input type="checkbox" className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600" checked={field.value.includes(p.value)}
                        onChange={(e) => field.onChange(e.target.checked ? [...field.value, p.value] : field.value.filter((x) => x !== p.value))} />
                      {p.label}
                    </label>
                  ))}
                </div>
              )} />
              <Input id="cal-prep-note" label="Ghi chú chuẩn bị" maxLength={1000} autoComplete="off" error={err.preparationNote?.message} {...register('preparationNote')} />
            </section>
          )}

          <section className={FORM_SECTION} aria-label="Nội dung">
            <Textarea id="cal-agenda" label="Nội dung / chương trình" rows={4} maxLength={4000} error={err.agenda?.message} {...register('agenda')} />
            <Controller name="isPrivate" control={control} render={({ field }) => (
              <label className="flex cursor-pointer items-center justify-between gap-3" title="Người không tham gia chỉ thấy khung giờ là Bận, không thấy tiêu đề và nội dung">
                <span className="text-[13px] text-slate-700 dark:text-slate-200">Riêng tư</span>
                <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Riêng tư" />
              </label>
            )} />
            {existingFiles.length > 0 && (
              <ul className="space-y-1" aria-label="Tệp đã đính kèm">
                {existingFiles.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 rounded-md border border-slate-200 px-2 py-1 text-xs dark:border-slate-700">
                    <AttachmentIcon kind={a.kind} extension={a.extension} />
                    <span className="min-w-0 flex-1 truncate">{a.fileName}</span>
                    <button type="button" className="rounded p-0.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Gỡ ${a.fileName}`}
                      onClick={() => setKeptAttachmentIds((ids) => ids.filter((id) => id !== a.id))}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <AttachmentUploader
              items={uploads.items}
              addFiles={(files) => {
                const room = MAX_ATTACHMENTS - attachmentCount;
                const list = Array.from(files);
                const rejected = uploads.addFiles(list.slice(0, Math.max(0, room)));
                if (list.length > room) rejected.push(`Mỗi lịch tối đa ${MAX_ATTACHMENTS} tệp.`);
                setUploadErrors(rejected);
                return rejected;
              }}
              retry={uploads.retry}
              remove={uploads.remove}
              disabled={!values.legalEntityId || attachmentCount >= MAX_ATTACHMENTS}
            />
            {uploadErrors.map((e) => <p key={e} className="text-xs font-medium text-rose-600 dark:text-rose-400"><Paperclip className="mr-1 inline h-3 w-3" />{e}</p>)}
          </section>
        </form>
      )}
    </SideDrawer>
  );
}

/** Kết quả kiểm tra trùng lịch (LCT-04..06): lỗi chặn, trùng phòng, người bận, sức chứa, gợi ý khung giờ. */
function CheckPanel({ check, isFetching, onApply }: {
  check: import('../types').CalendarCheckResult | null;
  isFetching: boolean;
  onApply: (startUtc: string, endUtc: string) => void;
}) {
  if (!check) return null;
  const clean = check.errors.length === 0 && check.roomConflicts.length === 0 && check.busyParticipants.length === 0 && !check.capacityWarning;
  if (clean) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400" aria-live="polite">
        <CalendarCheck2 className="h-3.5 w-3.5" /> {isFetching ? 'Đang kiểm tra lịch…' : 'Không trùng lịch.'}
      </p>
    );
  }
  return (
    <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100" aria-live="polite">
      {check.errors.map((e) => <p key={e} className="font-medium text-rose-700 dark:text-rose-300">{e}</p>)}
      {check.roomConflicts.length > 0 && (
        <div className="text-rose-700 dark:text-rose-300">
          <p className="font-medium">Phòng đã có lịch — không lưu được:</p>
          <ul className="ml-4 list-disc">
            {check.roomConflicts.map((c) => <li key={c.startUtc + (c.label ?? '')}>{formatRange(c.startUtc, c.endUtc, false)}{c.label ? ` · ${c.label}` : ''}</li>)}
          </ul>
        </div>
      )}
      {check.busyParticipants.length > 0 && (
        <p>
          <span className="font-medium">Trùng lịch: </span>
          {check.busyParticipants.map((b) => b.fullName).join(', ')}.
        </p>
      )}
      {check.capacityWarning && <p>{check.capacityWarning}</p>}
      {check.suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium">Gợi ý giờ trống:</span>
          {check.suggestions.map((s) => (
            <Button key={s.startUtc} type="button" variant="outline" size="xs" onClick={() => onApply(s.startUtc, s.endUtc)}>
              {formatRange(s.startUtc, s.endUtc, false)}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
