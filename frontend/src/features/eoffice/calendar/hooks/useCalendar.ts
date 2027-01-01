import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { calendarService } from '../calendarService';
import type {
  CalendarCheckRequest,
  CalendarRangeQuery,
  CalendarResponse,
  SaveCalendarEventRequest,
  SaveCalendarEventTypeRequest,
  SaveMeetingRoomRequest, CalendarSeriesScope } from '../types';

export const CALENDAR_KEYS = {
  all: ['eoffice-calendar'] as const,
  eventTypes: (includeInactive: boolean) => ['eoffice-calendar', 'event-types', includeInactive] as const,
  rooms: (legalEntityId: string) => ['eoffice-calendar', 'rooms', legalEntityId] as const,
  managedRooms: ['eoffice-calendar', 'rooms', 'managed'] as const,
  legalEntities: (onBehalfOf: string) => ['eoffice-calendar', 'legal-entities', 'create', onBehalfOf] as const,
  roomLegalEntities: ['eoffice-calendar', 'legal-entities', 'room-manage'] as const,
  orgUnits: ['eoffice-calendar', 'org-units'] as const,
  users: (search: string, orgUnitId: string) => ['eoffice-calendar', 'users', search, orgUnitId] as const,
  rangeRoot: ['eoffice-calendar', 'range'] as const,
  range: (q: CalendarRangeQuery) => ['eoffice-calendar', 'range', q] as const,
  event: (id: string) => ['eoffice-calendar', 'event', id] as const,
  check: (q: CalendarCheckRequest) => ['eoffice-calendar', 'check', q] as const,
  delegations: ['eoffice-calendar', 'delegations'] as const,
  weeklyLegalEntities: ['eoffice-calendar', 'weekly', 'legal-entities'] as const,
  week: (legalEntityId: string, weekStart: string) => ['eoffice-calendar', 'weekly', legalEntityId, weekStart] as const,
};

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s !== undefined && s >= 400 && s < 500) && count < 1;
};

// ------------------------------------------------------------------ đọc

export const useCalendarEventTypes = (includeInactive = false) =>
  useQuery({
    queryKey: CALENDAR_KEYS.eventTypes(includeInactive),
    queryFn: () => (includeInactive ? calendarService.getAllEventTypes() : calendarService.getEventTypes()),
    staleTime: 5 * 60_000,
    retry: noRetryOn4xx,
  });

export const useCalendarRooms = (legalEntityId?: string | null) =>
  useQuery({
    queryKey: CALENDAR_KEYS.rooms(legalEntityId ?? ''),
    queryFn: () => calendarService.getRooms(legalEntityId),
    staleTime: 5 * 60_000,
    retry: noRetryOn4xx,
  });

export const useManagedRooms = () =>
  useQuery({ queryKey: CALENDAR_KEYS.managedRooms, queryFn: () => calendarService.getManagedRooms(), retry: noRetryOn4xx });

/** Pháp nhân thêm lịch được; <c>onBehalfOf</c>: tính theo người đã ủy quyền cho mình (LCT-14). */
export const useCalendarLegalEntities = (enabled = true, onBehalfOf: string | null = null) =>
  useQuery({
    queryKey: CALENDAR_KEYS.legalEntities(onBehalfOf ?? ''),
    queryFn: () => calendarService.getLegalEntityOptions(onBehalfOf),
    staleTime: 5 * 60_000,
    enabled,
    retry: noRetryOn4xx,
  });

export const useRoomLegalEntities = () =>
  useQuery({ queryKey: CALENDAR_KEYS.roomLegalEntities, queryFn: () => calendarService.getRoomLegalEntities(), staleTime: 5 * 60_000, retry: noRetryOn4xx });

export const useCalendarOrgUnits = (enabled = true) =>
  useQuery({ queryKey: CALENDAR_KEYS.orgUnits, queryFn: () => calendarService.getOrgUnits(), staleTime: 5 * 60_000, enabled, retry: noRetryOn4xx });

export const useCalendarUserSearch = (search: string, orgUnitId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: CALENDAR_KEYS.users(search, orgUnitId ?? ''),
    queryFn: () => calendarService.searchUsers(search, orgUnitId),
    enabled,
    staleTime: 60_000,
    retry: noRetryOn4xx,
  });

export const useCalendarRange = (query: CalendarRangeQuery | null) =>
  useQuery({
    queryKey: CALENDAR_KEYS.range(query!),
    queryFn: () => calendarService.getRange(query!),
    enabled: !!query,
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
  });

export const useCalendarEvent = (id: string | null) =>
  useQuery({ queryKey: CALENDAR_KEYS.event(id ?? ''), queryFn: () => calendarService.getEvent(id!), enabled: !!id, retry: noRetryOn4xx });

/** Kiểm tra trùng phòng / trùng người khi đang soạn (LCT-04..06); null = chưa đủ dữ liệu để kiểm. */
export const useCalendarCheck = (request: CalendarCheckRequest | null) =>
  useQuery({
    queryKey: CALENDAR_KEYS.check(request!),
    queryFn: () => calendarService.check(request!),
    enabled: !!request,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    retry: false,
  });

// ------------------------------------------------------------------ ghi

const useInvalidateCalendar = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: CALENDAR_KEYS.all });
};

export const useSaveCalendarEvent = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: SaveCalendarEventRequest }) =>
      id ? calendarService.updateEvent(id, payload) : calendarService.createEvent(payload),
    onSuccess: (result, { id }) => {
      void invalidate();
      const n = result?.occurrenceCount ?? 1;
      toast.success(n > 1 ? (id ? `Đã lưu ${n} lần của chuỗi lịch.` : `Đã thêm ${n} lần lịch lặp lại.`) : id ? 'Đã lưu lịch.' : 'Đã thêm lịch.');
      if (result?.skippedCount) toast.warning(`Bỏ qua ${result.skippedCount} lần trùng phòng / ngoài khung giờ.`);
      for (const w of result?.warnings ?? []) toast.warning(w);
    },
  });
};

export const useCancelCalendarEvent = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ id, reason, rowVersionBase64, seriesScope }: { id: string; reason: string; rowVersionBase64: string | null; seriesScope?: CalendarSeriesScope | null }) =>
      calendarService.cancelEvent(id, reason, rowVersionBase64, seriesScope ?? null),
    onSuccess: (_r, v) => {
      void invalidate();
      toast.success(v.seriesScope === 'Following' ? 'Đã hủy lần này và các lần sau.' : 'Đã hủy lịch.');
    },
  });
};

export const useRespondCalendarEvent = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ id, response }: { id: string; response: CalendarResponse }) => calendarService.respond(id, response),
    onSuccess: () => {
      void invalidate();
      toast.success('Đã gửi trả lời.');
    },
    onError: (e: unknown) => toast.error((e as { message?: string })?.message ?? 'Không gửi được trả lời.'),
  });
};

export const useSaveCalendarEventType = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: SaveCalendarEventTypeRequest }) =>
      id ? calendarService.updateEventType(id, payload).then(() => undefined) : calendarService.createEventType(payload).then(() => undefined),
    onSuccess: (_r, { id }) => {
      void invalidate();
      toast.success(id ? 'Đã lưu loại sự kiện.' : 'Đã thêm loại sự kiện.');
    },
  });
};

export const useSaveMeetingRoom = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: SaveMeetingRoomRequest }) =>
      id ? calendarService.updateRoom(id, payload).then(() => undefined) : calendarService.createRoom(payload).then(() => undefined),
    onSuccess: (_r, { id }) => {
      void invalidate();
      toast.success(id ? 'Đã lưu phòng.' : 'Đã thêm phòng.');
    },
  });
};

// ------------------------------------------------------------------ EO-11b — ủy quyền lịch

export const useCalendarDelegations = (enabled = true) =>
  useQuery({ queryKey: CALENDAR_KEYS.delegations, queryFn: () => calendarService.getDelegations(), staleTime: 60_000, enabled, retry: noRetryOn4xx });

export const useCreateCalendarDelegation = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (delegateUserId: string) => calendarService.createDelegation(delegateUserId).then(() => undefined),
    onSuccess: () => {
      void invalidate();
      toast.success('Đã ủy quyền lịch.');
    },
  });
};

export const useRevokeCalendarDelegation = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ id, rowVersionBase64 }: { id: string; rowVersionBase64: string | null }) => calendarService.revokeDelegation(id, rowVersionBase64),
    onSuccess: () => {
      void invalidate();
      toast.success('Đã thu hồi ủy quyền.');
    },
  });
};

// ------------------------------------------------------------------ EO-11b — lịch công tác tuần

export const useWeeklyLegalEntities = () =>
  useQuery({ queryKey: CALENDAR_KEYS.weeklyLegalEntities, queryFn: () => calendarService.getWeeklyLegalEntities(), staleTime: 5 * 60_000, retry: noRetryOn4xx });

export const useCalendarWeek = (legalEntityId: string | null, weekStart: string) =>
  useQuery({
    queryKey: CALENDAR_KEYS.week(legalEntityId ?? '', weekStart),
    queryFn: () => calendarService.getWeek(legalEntityId!, weekStart),
    enabled: !!legalEntityId,
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
  });

export const useSaveWeeklyMembers = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: ({ legalEntityId, members }: { legalEntityId: string; members: { userId: string; displayTitle: string | null }[] }) =>
      calendarService.saveWeeklyMembers(legalEntityId, members),
    onSuccess: () => {
      void invalidate();
      toast.success('Đã lưu danh sách lịch tuần.');
    },
  });
};

export const usePublishWeek = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (v: { legalEntityId: string; weekStart: string; note: string | null; rowVersionBase64: string | null; republish: boolean }) =>
      calendarService.publishWeek(v.legalEntityId, v.weekStart, v.note, v.rowVersionBase64),
    onSuccess: (_r, v) => {
      void invalidate();
      toast.success(v.republish ? 'Đã công bố lại lịch tuần.' : 'Đã công bố lịch tuần.');
    },
  });
};

export const useUnpublishWeek = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (v: { legalEntityId: string; weekStart: string; rowVersionBase64: string | null }) =>
      calendarService.unpublishWeek(v.legalEntityId, v.weekStart, v.rowVersionBase64),
    onSuccess: () => {
      void invalidate();
      toast.success('Đã thu hồi lịch tuần.');
    },
  });
};

// ------------------------------------------------------------------ EO-11d — điểm danh

export const useSetCalendarAttendance = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: (v: { id: string; userId: string | null; present: boolean }) => calendarService.setAttendance(v.id, v.userId, v.present),
    onSuccess: (_r, v) => {
      void invalidate();
      if (!v.userId) toast.success('Đã điểm danh.');
    },
  });
};
