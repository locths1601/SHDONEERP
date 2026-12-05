import { apiClient } from '@/lib/apiClient';
import type {
  BusinessCalendarDto,
  BusinessCalendarListItemDto,
  CalendarPreviewRequest,
  CalendarPreviewResultDto,
  SaveBusinessCalendarRequest,
} from './types';

const BASE = '/system/calendars';

/** FND-CAL — lịch làm việc (SCR-SYS-CAL): danh sách, chi tiết, tạo / sửa, thử tính hạn. */
export const calendarService = {
  getList: () => apiClient.get<BusinessCalendarListItemDto[]>(BASE),
  getById: (id: string) => apiClient.get<BusinessCalendarDto>(`${BASE}/${id}`),
  create: (payload: SaveBusinessCalendarRequest) => apiClient.post<BusinessCalendarDto>(BASE, payload),
  update: (id: string, payload: SaveBusinessCalendarRequest) => apiClient.put<BusinessCalendarDto>(`${BASE}/${id}`, payload),
  preview: (payload: CalendarPreviewRequest) => apiClient.post<CalendarPreviewResultDto>(`${BASE}/preview`, payload),
};
