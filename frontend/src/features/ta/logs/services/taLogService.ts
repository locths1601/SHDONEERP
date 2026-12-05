import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';
import type { SaveTaEmployeeTimeProfileRequest, TaEmployeeTimeProfileQuery, TaEmployeeTimeProfileRow } from '../types';

const BASE_URL = '/ta/logs';

export const taLogService = {
  // ---------------------------------------------------------------- Hồ sơ chấm công
  listProfiles: (q: TaEmployeeTimeProfileQuery) => apiClient.get<PagedData<TaEmployeeTimeProfileRow>>(`${BASE_URL}/profiles`, { ...q }),

  /** Lưu hồ sơ chấm công của một nhân viên; lần lưu đầu tiên tạo hồ sơ. */
  saveProfile: (employeeId: string, payload: SaveTaEmployeeTimeProfileRequest) =>
    apiClient.put<void>(`${BASE_URL}/profiles/${employeeId}`, payload),
};
