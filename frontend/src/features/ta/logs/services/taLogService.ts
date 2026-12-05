import { apiClient } from '@/lib/apiClient';
import { downloadApiFile } from '@/features/hrm-offboarding/api';
import type { PagedData } from '@/types/api';
import type {
  AddTaManualLogRequest,
  MyTaAttendance,
  MyTaAttendanceQuery,
  SaveTaEmployeeTimeProfileRequest,
  TaAttendanceLogQuery,
  TaAttendanceLogRow,
  TaEmployeeTimeProfileQuery,
  TaEmployeeTimeProfileRow,
  TaLogImportBatchQuery,
  TaLogImportBatchRow,
  TaLogImportCommitResult,
  TaLogImportPreview,
  TaWebCheckInResult,
  VoidTaAttendanceLogRequest,
} from '../types';
import { LOG_IMPORT_TEMPLATE_NAME } from '../constants';

const BASE_URL = '/ta/logs';
const IMPORT_URL = `${BASE_URL}/import`;

const importForm = (file: File, legalEntityId: string): FormData => {
  const form = new FormData();
  form.append('file', file);
  form.append('legalEntityId', legalEntityId);
  return form;
};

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

  // ---------------------------------------------------------------- Nhập log từ tệp (quyền ta.log.import)
  downloadImportTemplate: () => downloadApiFile(`${IMPORT_URL}/template`, LOG_IMPORT_TEMPLATE_NAME),

  /** Đọc tệp và xét từng dòng theo mã chấm công của pháp nhân đã chọn; không ghi gì. */
  previewImport: (file: File, legalEntityId: string) => apiClient.upload<TaLogImportPreview>(`${IMPORT_URL}/preview`, importForm(file, legalEntityId)),

  /** Lưu CHÍNH tệp đã xem trước: máy chủ xét lại rồi ghi một đợt nhập và các log nhận được. Không còn dòng nào nhập được → 400 NOTHING_TO_IMPORT. */
  commitImport: (file: File, legalEntityId: string) => apiClient.upload<TaLogImportCommitResult>(`${IMPORT_URL}/commit`, importForm(file, legalEntityId)),

  /** Lịch sử nhập log, mới nhất trước — trong các pháp nhân người dùng được nhập. */
  listImportBatches: (q: TaLogImportBatchQuery) => apiClient.get<PagedData<TaLogImportBatchRow>>(`${IMPORT_URL}/batches`, { ...q }),
};

/**
 * "Công của tôi" — tự phục vụ (T07), không cần quyền `ta.*`. Không hàm nào nhận mã nhân viên: máy chủ suy ra nhân viên từ
 * tài khoản đăng nhập.
 */
export const myTaAttendanceService = {
  /** Lịch, công đã tính và log của chính tôi; bỏ trống ngày = tháng hiện tại (giờ pháp nhân). */
  getMine: (q: MyTaAttendanceQuery) => apiClient.get<MyTaAttendance>('/me/ta/attendance', { ...q }),

  /**
   * Chấm công trên web lúc này — KHÔNG có thân request (giờ là giờ máy chủ). Bấm lần hai trong cùng phút → 409 DUPLICATE_LOG;
   * hồ sơ không cho phép → 400 WEB_CHECK_IN_NOT_ALLOWED; chưa gắn nhân viên → 400 NO_EMPLOYEE_PROFILE.
   */
  checkIn: () => apiClient.post<TaWebCheckInResult>('/me/ta/check-in'),
};
