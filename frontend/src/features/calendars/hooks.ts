import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { calendarService } from './service';
import { calendarErrorMessage } from './helpers';
import type { CalendarPreviewRequest, SaveBusinessCalendarRequest } from './types';

export const CALENDAR_KEYS = {
  all: ['system-calendars'] as const,
  list: ['system-calendars', 'list'] as const,
  detail: (id: string) => ['system-calendars', 'detail', id] as const,
};

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s === 403 || s === 404) && count < 1;
};

export const toastCalendarError = (err: unknown, fallback: string) => {
  const e = (err ?? {}) as { traceId?: string };
  toast.error(calendarErrorMessage(err, fallback), e.traceId ? { description: `Mã tra cứu: ${e.traceId}` } : undefined);
};

export const useBusinessCalendars = () =>
  useQuery({ queryKey: CALENDAR_KEYS.list, queryFn: () => calendarService.getList(), retry: noRetryOn4xx, staleTime: 30_000 });

export const useBusinessCalendar = (id: string | null) =>
  useQuery({
    queryKey: CALENDAR_KEYS.detail(id ?? ''),
    queryFn: () => calendarService.getById(id as string),
    enabled: Boolean(id),
    retry: noRetryOn4xx,
    staleTime: 0,
  });

/** Lỗi do drawer xử lý (409 trùng mã / xung đột phiên bản / 400 giờ chồng lấn hiện trong form). */
export const useSaveBusinessCalendar = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string | null; payload: SaveBusinessCalendarRequest }) =>
      id ? calendarService.update(id, payload) : calendarService.create(payload),
    onSuccess: (data, v) => {
      toast.success(v.id ? `Đã lưu lịch ${v.payload.code}` : `Đã tạo lịch ${v.payload.code}`);
      void qc.invalidateQueries({ queryKey: CALENDAR_KEYS.list });
      if (data?.id) qc.setQueryData(CALENDAR_KEYS.detail(data.id), data);
    },
  });
};

export const useCalendarPreview = () =>
  useMutation({
    mutationFn: (payload: CalendarPreviewRequest) => calendarService.preview(payload),
  });
