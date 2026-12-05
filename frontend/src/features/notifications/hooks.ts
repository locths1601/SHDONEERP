import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { notificationService } from './service';
import { notificationErrorMessage } from './helpers';
import type { NotificationDeliveryQuery, NotificationEventDefinitionDto, NotificationPreferencesDto, NotificationQuery } from './types';

export const NOTIFICATION_KEYS = {
  all: ['notifications'] as const,
  counts: ['notifications', 'counts'] as const,
  list: (q: NotificationQuery) => ['notifications', 'list', q] as const,
  latest: ['notifications', 'latest'] as const,
  preferences: ['notifications', 'preferences'] as const,
  events: ['notifications', 'events'] as const,
  deliveries: (q: NotificationDeliveryQuery) => ['notifications', 'deliveries', q] as const,
};

/** Chu kỳ hỏi số chưa đọc (spec FEAT-16: polling 30 giây). */
export const COUNTS_POLL_MS = 30_000;

const statusOf = (err: unknown) => (err as { status?: number })?.status;
/** 403/404 không thử lại (hiện trạng thái ngay; backend cũ chưa có API thì dừng hỏi). */
const noRetryOn4xx = (count: number, err: unknown) => {
  const s = statusOf(err);
  return !(s === 403 || s === 404) && count < 1;
};

export const toastNotificationError = (err: unknown, fallback: string) => {
  const e = (err ?? {}) as { traceId?: string };
  toast.error(notificationErrorMessage(err, fallback), e.traceId ? { description: `Mã tra cứu: ${e.traceId}` } : undefined);
};

// ------------------------------------------------------------------ hộp thư

/** Số chưa đọc cho chuông: hỏi lại mỗi 30 giây + khi quay lại cửa sổ; dừng hỏi nếu API trả 401/403/404. */
export const useNotificationCounts = (enabled = true) =>
  useQuery({
    queryKey: NOTIFICATION_KEYS.counts,
    queryFn: () => notificationService.getCounts(),
    enabled,
    retry: false,
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    refetchInterval: (query) => {
      const s = statusOf(query.state.error);
      return s === 401 || s === 403 || s === 404 ? false : COUNTS_POLL_MS;
    },
  });

/** 20 thông báo mới nhất (popover chuông) — chỉ tải khi mở popover. */
export const useLatestNotifications = (enabled: boolean) =>
  useQuery({
    queryKey: NOTIFICATION_KEYS.latest,
    queryFn: () => notificationService.getMine({ pageNumber: 1, pageSize: 20 }),
    enabled,
    retry: noRetryOn4xx,
    staleTime: 0,
  });

export const useNotificationList = (q: NotificationQuery) =>
  useQuery({
    queryKey: NOTIFICATION_KEYS.list(q),
    queryFn: () => notificationService.getMine(q),
    retry: noRetryOn4xx,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });

const useInvalidateInbox = () => {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: NOTIFICATION_KEYS.counts });
    void qc.invalidateQueries({ queryKey: ['notifications', 'list'] });
    void qc.invalidateQueries({ queryKey: NOTIFICATION_KEYS.latest });
  };
};

export const useMarkNotificationRead = () => {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: (id: string) => notificationService.markRead(id),
    onSuccess: invalidate,
    onError: (err) => toastNotificationError(err, 'Không đánh dấu đã đọc được.'),
  });
};

export const useMarkAllNotificationsRead = () => {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: (module?: string | null) => notificationService.markAllRead(module),
    onSuccess: (n) => {
      toast.success(typeof n === 'number' ? `Đã đánh dấu ${n} thông báo là đã đọc` : 'Đã đánh dấu tất cả là đã đọc');
      invalidate();
    },
    onError: (err) => toastNotificationError(err, 'Không đánh dấu tất cả được.'),
  });
};

export const useArchiveNotification = () => {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: (id: string) => notificationService.archive(id),
    onSuccess: () => {
      toast.success('Đã lưu trữ thông báo');
      invalidate();
    },
    onError: (err) => toastNotificationError(err, 'Không lưu trữ được thông báo.'),
  });
};

// ------------------------------------------------------------------ tùy chọn

export const useNotificationPreferences = () =>
  useQuery({ queryKey: NOTIFICATION_KEYS.preferences, queryFn: () => notificationService.getPreferences(), retry: noRetryOn4xx, staleTime: 0 });

/** Lỗi do trang xử lý (NTF_MANDATORY hiện ngay trên ma trận). */
export const useSaveNotificationPreferences = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: NotificationPreferencesDto) => notificationService.savePreferences(payload),
    onSuccess: (data) => {
      toast.success('Đã lưu tùy chọn thông báo');
      if (data) qc.setQueryData(NOTIFICATION_KEYS.preferences, data);
      else void qc.invalidateQueries({ queryKey: NOTIFICATION_KEYS.preferences });
    },
  });
};

// ------------------------------------------------------------------ danh mục sự kiện (system.notification.manage)

export const useNotificationEvents = (enabled = true) =>
  useQuery({ queryKey: NOTIFICATION_KEYS.events, queryFn: () => notificationService.getEventDefinitions(), enabled, retry: noRetryOn4xx });

export const useSaveNotificationEvent = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: NotificationEventDefinitionDto) => notificationService.updateEventDefinition(payload.code, payload),
    onSuccess: (_d, v) => {
      toast.success(`Đã lưu sự kiện ${v.code}`);
      void qc.invalidateQueries({ queryKey: NOTIFICATION_KEYS.events });
      void qc.invalidateQueries({ queryKey: NOTIFICATION_KEYS.preferences });
    },
  });
};

// ------------------------------------------------------------------ nhật ký gửi (system.notification.manage)

export const useNotificationDeliveries = (q: NotificationDeliveryQuery, enabled = true) =>
  useQuery({
    queryKey: NOTIFICATION_KEYS.deliveries(q),
    queryFn: () => notificationService.getDeliveries(q),
    enabled,
    retry: noRetryOn4xx,
    placeholderData: keepPreviousData,
  });
