import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';
import type { RecalculateTaTimecardRequest, TaCalcRun, TaTimecardDay, TaTimecardDayDetail, TaTimecardGridQuery, TaTimecardGridRow } from '../types';

const BASE_URL = '/ta/timecards';

export const taTimecardService = {
  /** Lưới bảng công nhân viên × ngày, phân trang theo nhân viên (quyền ta.timecard.view; tối đa 62 ngày). */
  getGrid: (q: TaTimecardGridQuery) => apiClient.get<PagedData<TaTimecardGridRow>>(BASE_URL, { ...q }),

  /**
   * Chi tiết một ngày công (`date` dạng "yyyy-MM-dd"). `debug` = true xin thêm phần debug — server trả 403 nếu thiếu quyền
   * ta.timecard.manage tại pháp nhân của ngày. 404 = ngày chưa tính hoặc ngoài phạm vi được xem.
   */
  getDay: (employeeId: string, date: string, debug = false) =>
    apiClient.get<TaTimecardDayDetail>(`${BASE_URL}/${employeeId}/${date}`, debug ? { debug: true } : undefined),

  /** Các dòng bảng công của một nhân viên, xếp theo ngày công (quyền ta.timecard.view; tối đa 62 ngày). */
  getDays: (employeeId: string, fromDate: string, toDate: string) =>
    apiClient.get<TaTimecardDay[]>(`${BASE_URL}/days`, { employeeId, fromDate, toDate }),

  /** Chạy lại bộ tính công cho các nhân viên trong khoảng ngày (quyền ta.timecard.manage). */
  recalculate: (payload: RecalculateTaTimecardRequest) => apiClient.post<TaCalcRun>(`${BASE_URL}/recalculate`, payload),
};
