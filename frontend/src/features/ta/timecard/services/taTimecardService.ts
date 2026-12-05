import { apiClient } from '@/lib/apiClient';
import { downloadApiFile } from '@/features/hrm-offboarding/api';
import type { PagedData } from '@/types/api';
import type {
  RecalculateTaTimecardRequest,
  SetTaTimecardOverrideRequest,
  StartTaCalcRunRequest,
  TaCalcRun,
  TaCalcRunListItem,
  TaCalcRunQuery,
  TaTimecardDay,
  TaTimecardDayDetail,
  TaTimecardGridQuery,
  TaTimecardGridRow,
  TaTimecardOverrideResult,
} from '../types';
import { timecardExportFileName, timecardExportPath } from '../utils/timecardExport';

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

  /**
   * Tính lại NỀN cho một pháp nhân (danh sách nhân viên / một đơn vị kèm đơn vị con / cả pháp nhân), tối đa 62 ngày: trả ngay lần
   * chạy ở trạng thái Queued, worker nền xử lý theo lô 200 nhân viên (quyền ta.timecard.manage tại pháp nhân).
   */
  startRun: (payload: StartTaCalcRunRequest) => apiClient.post<TaCalcRun>(`${BASE_URL}/runs`, payload),

  /** Danh sách lần tính công của các pháp nhân được tính lại, mới nhất trước (quyền ta.timecard.manage). */
  getRuns: (q: TaCalcRunQuery) => apiClient.get<PagedData<TaCalcRunListItem>>(`${BASE_URL}/runs`, { ...q }),

  /**
   * Sửa tay một trường của ngày công (quyền ta.timecard.edit tại pháp nhân của ngày; lý do bắt buộc). Sửa tay cũ của trường bị thay
   * và giữ làm lịch sử. 409 = ngày đã đổi từ lúc mở (vừa tính lại / người khác vừa sửa tay); TA_PERIOD_LOCKED = kỳ đã khóa.
   */
  setOverride: (dayId: string, payload: SetTaTimecardOverrideRequest) =>
    apiClient.put<TaTimecardOverrideResult>(`${BASE_URL}/${dayId}/overrides`, payload),

  /**
   * Tải tệp Excel tổng hợp công theo nhân viên của một kỳ công (T36; quyền ta.timecard.export tại pháp nhân của kỳ). Lỗi (403,
   * `EXPORT_TOO_LARGE`, kỳ không tồn tại) ném ra với thông điệp của máy chủ để màn hình báo toast.
   */
  exportPeriodSummary: (periodId: string, periodCode: string) => downloadApiFile(timecardExportPath(periodId), timecardExportFileName(periodCode)),

  /** Gỡ sửa tay đang hiệu lực của một trường → giá trị quay về giá trị bộ tính công (quyền ta.timecard.edit). */
  removeOverride: (dayId: string, fieldName: string, rowVersionBase64: string) =>
    apiClient.delete<TaTimecardOverrideResult>(
      `${BASE_URL}/${dayId}/overrides/${encodeURIComponent(fieldName)}?rowVersion=${encodeURIComponent(rowVersionBase64)}`
    ),
};
