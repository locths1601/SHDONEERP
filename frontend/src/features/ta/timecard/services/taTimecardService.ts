import { apiClient } from '@/lib/apiClient';
import type { RecalculateTaTimecardRequest, TaCalcRun, TaTimecardDay } from '../types';

const BASE_URL = '/ta/timecards';

export const taTimecardService = {
  /** Các dòng bảng công của một nhân viên, xếp theo ngày công (quyền ta.timecard.view; tối đa 62 ngày). */
  getDays: (employeeId: string, fromDate: string, toDate: string) =>
    apiClient.get<TaTimecardDay[]>(`${BASE_URL}/days`, { employeeId, fromDate, toDate }),

  /** Chạy lại bộ tính công cho các nhân viên trong khoảng ngày (quyền ta.timecard.manage). */
  recalculate: (payload: RecalculateTaTimecardRequest) => apiClient.post<TaCalcRun>(`${BASE_URL}/recalculate`, payload),
};
