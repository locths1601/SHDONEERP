import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';
import type {
  AddTaManualLogRequest,
  SaveTaEmployeeTimeProfileRequest,
  TaAttendanceLogQuery,
  TaAttendanceLogRow,
  TaEmployeeTimeProfileQuery,
  TaEmployeeTimeProfileRow,
  VoidTaAttendanceLogRequest,
} from '../types';

const BASE_URL = '/ta/logs';

export const taLogService = {
  // ---------------------------------------------------------------- Hồ sơ chấm công
  listProfiles: (q: TaEmployeeTimeProfileQuery) => apiClient.get<PagedData<TaEmployeeTimeProfileRow>>(`${BASE_URL}/profiles`, { ...q }),

  /** Lưu hồ sơ chấm công của một nhân viên; lần lưu đầu tiên tạo hồ sơ. */
  saveProfile: (employeeId: string, payload: SaveTaEmployeeTimeProfileRequest) =>
    apiClient.put<void>(`${BASE_URL}/profiles/${employeeId}`, payload),

  // ---------------------------------------------------------------- Log chấm công
  /** Log chấm công (kể cả log đã hủy), mới nhất trước. */
  listLogs: (q: TaAttendanceLogQuery) => apiClient.get<PagedData<TaAttendanceLogRow>>(BASE_URL, { ...q }),

  /** HR thêm một log bằng tay; trả id của log. Trùng log còn hiệu lực cùng phút → 409 DUPLICATE_LOG. */
  addLog: (payload: AddTaManualLogRequest) => apiClient.post<string>(BASE_URL, payload),

  /** Hủy (void) một log kèm lý do; dòng log vẫn còn. Đã hủy trước đó → 409 CONCURRENCY_CONFLICT. */
  voidLog: (id: string, payload: VoidTaAttendanceLogRequest) => apiClient.post<void>(`${BASE_URL}/${id}/void`, payload),
};
