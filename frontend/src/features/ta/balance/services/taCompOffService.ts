import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';
import type { CreateTaCompOffAdjustmentPayload, TaCompOffBalanceQuery, TaCompOffBalanceRow, TaCompOffLedger } from '../types';

const HR_URL = '/ta/comp-off-ledger';

/** Sổ nghỉ bù — đường HR. Xem cần `ta.leave_balance.view`; điều chỉnh cần `ta.leave_balance.edit`. Dòng OT / dùng nghỉ bù do tính công ghi. */
export const taCompOffService = {
  list: (q: TaCompOffBalanceQuery) => apiClient.get<PagedData<TaCompOffBalanceRow>>(HR_URL, { ...q }),
  ledger: (employeeId: string) => apiClient.get<TaCompOffLedger>(`${HR_URL}/${employeeId}`),
  adjust: (payload: CreateTaCompOffAdjustmentPayload) => apiClient.post<string>(`${HR_URL}/adjustments`, payload),
};

/** Sổ nghỉ bù của tôi — tự phục vụ: không gửi mã nhân viên. `null` = tài khoản không gắn nhân viên. */
export const myTaCompOffService = {
  ledger: () => apiClient.get<TaCompOffLedger | null>('/me/ta/comp-off-ledger'),
};
