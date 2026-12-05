import { apiClient } from '@/lib/apiClient';
import type {
  NotificationCountsDto,
  NotificationDeliveryPage,
  NotificationDeliveryQuery,
  NotificationEventDefinitionDto,
  NotificationPage,
  NotificationPreferencesDto,
  NotificationQuery,
} from './types';

const BASE = '/notifications';

/** FEAT-16 — hộp thư thông báo của người dùng hiện tại, tùy chọn nhận, danh mục sự kiện (SCR-NTF-01, SCR-SYS-NTF). */
export const notificationService = {
  getMine: (q: NotificationQuery) =>
    apiClient.get<NotificationPage>(BASE, {
      unreadOnly: q.unreadOnly ? true : undefined,
      archived: q.archived ? true : undefined,
      module: q.module || undefined,
      severity: q.severity || undefined,
      pageNumber: q.pageNumber ?? 1,
      pageSize: q.pageSize ?? 20,
    }),
  getCounts: () => apiClient.get<NotificationCountsDto>(`${BASE}/counts`),
  markRead: (id: string) => apiClient.post<null>(`${BASE}/${id}/read`),
  markAllRead: (module?: string | null) => apiClient.post<number>(`${BASE}/read-all${module ? `?module=${encodeURIComponent(module)}` : ''}`),
  archive: (id: string) => apiClient.post<null>(`${BASE}/${id}/archive`),

  getPreferences: () => apiClient.get<NotificationPreferencesDto>(`${BASE}/preferences`),
  savePreferences: (payload: NotificationPreferencesDto) => apiClient.put<NotificationPreferencesDto>(`${BASE}/preferences`, payload),

  getEventDefinitions: () => apiClient.get<NotificationEventDefinitionDto[]>('/system/notification-events'),
  updateEventDefinition: (code: string, payload: NotificationEventDefinitionDto) =>
    apiClient.put<null>(`/system/notification-events/${encodeURIComponent(code)}`, payload),

  /** Nhật ký gửi (system.notification.manage) — phân trang server, mặc định 7 ngày qua. */
  getDeliveries: (q: NotificationDeliveryQuery) =>
    apiClient.get<NotificationDeliveryPage>('/system/notification-deliveries', {
      eventCode: q.eventCode || undefined,
      channel: q.channel || undefined,
      status: q.status || undefined,
      searchTerm: q.searchTerm?.trim() || undefined,
      fromDate: q.fromDate || undefined,
      toDate: q.toDate || undefined,
      pageNumber: q.pageNumber ?? 1,
      pageSize: q.pageSize ?? 50,
    }),
};
