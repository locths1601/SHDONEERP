import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';
import type {
  DisputeTimecardPayload,
  ResolveConfirmationPayload,
  TaMyConfirmation,
  TaPeriodConfirmation,
  TaPeriodConfirmationQuery,
  TaPeriodConfirmationSummary,
} from '../types';

const PERIODS = '/ta/periods';
const MINE = '/me/ta/periods';

/**
 * Xác nhận công (T34). Phía HR (`/ta/periods/...`): tiến độ, danh sách, xử lý khiếu nại — cần `ta.period.manage` (máy chủ kiểm
 * lại theo pháp nhân của kỳ). Tự phục vụ (`/me/ta/periods/...`): chỉ cần đăng nhập; máy chủ lấy nhân viên từ tài khoản, không
 * gửi mã nhân viên.
 */
export const taPeriodConfirmationService = {
  summary: (periodId: string) => apiClient.get<TaPeriodConfirmationSummary>(`${PERIODS}/${periodId}/confirmations/summary`),
  list: (periodId: string, q: TaPeriodConfirmationQuery) =>
    apiClient.get<PagedData<TaPeriodConfirmation>>(`${PERIODS}/${periodId}/confirmations`, { ...q }),
  resolve: (id: string, payload: ResolveConfirmationPayload) => apiClient.post<void>(`${PERIODS}/confirmations/${id}/resolve`, payload),
  mine: () => apiClient.get<TaMyConfirmation[]>(`${MINE}/confirmations`),
  confirm: (periodId: string) => apiClient.post<void>(`${MINE}/${periodId}/confirm`, {}),
  dispute: (periodId: string, payload: DisputeTimecardPayload) => apiClient.post<void>(`${MINE}/${periodId}/dispute`, payload),
};
