import { useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useDecideLateEarly, useDecideLeaveRequest, useDecideMissionRequest, useDecideOtRequest } from '../../requests';
import type { TaRosterRequest, TaRosterRequestType } from '../types';
import { TA_SCHEDULE_QUERY_KEY } from './useTaSchedule';

type Route = 'hr' | 'me';
type DecideKey = `${TaRosterRequestType}:${Route}`;

/** Bảng phân ca, đơn của trang và dòng tổng — ba thứ đổi khi một đơn được duyệt / từ chối. */
const ROSTER_KEYS = ['roster', 'roster-requests', 'roster-summary'] as const;

/** Tải lại bảng phân ca, đơn của trang và dòng tổng (sau khi một đơn đổi trạng thái). */
export const invalidateRosterOverlay = (queryClient: QueryClient) =>
  Promise.all(ROSTER_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [...TA_SCHEDULE_QUERY_KEY, key] })));

/**
 * Duyệt / từ chối một đơn ngay trên bảng phân ca — KHÔNG có API ghi mới: gọi đúng hook duyệt của màn Đơn từ theo loại đơn
 * (`requestType`) và đường duyệt của dòng (`decideRoute`: `Hr` → API của HR, `Me` → `me/ta/approvals`). Cả tám hook được gọi
 * cố định (luật hook của React); lỗi / trạng thái chờ là của lần duyệt gần nhất. Xong (kể cả lỗi — vd. người khác vừa duyệt
 * trước, 409) thì tải lại bảng, đơn và dòng tổng để ngăn chi tiết đọc dữ liệu mới.
 */
export function useRosterDecide() {
  const queryClient = useQueryClient();
  const hooks: Record<DecideKey, ReturnType<typeof useDecideLeaveRequest>> = {
    'Leave:hr': useDecideLeaveRequest('hr'),
    'Leave:me': useDecideLeaveRequest('me'),
    'Mission:hr': useDecideMissionRequest('hr'),
    'Mission:me': useDecideMissionRequest('me'),
    'Ot:hr': useDecideOtRequest('hr'),
    'Ot:me': useDecideOtRequest('me'),
    'LateEarly:hr': useDecideLateEarly('hr'),
    'LateEarly:me': useDecideLateEarly('me'),
  };
  const [lastKey, setLastKey] = useState<DecideKey | null>(null);
  const last = lastKey ? hooks[lastKey] : null;

  const decide = async (request: TaRosterRequest, approve: boolean, comment: string | null): Promise<unknown> => {
    if (!request.canDecide || !request.decideRoute) throw new Error('Bạn không duyệt được đơn này.');
    const key: DecideKey = `${request.requestType}:${request.decideRoute === 'Hr' ? 'hr' : 'me'}`;
    setLastKey(key);
    try {
      return await hooks[key].mutateAsync({
        id: request.requestId,
        approve,
        payload: { comment, rowVersionBase64: request.rowVersionBase64 ?? '' },
      });
    } finally {
      void invalidateRosterOverlay(queryClient);
    }
  };

  return {
    decide,
    isPending: last?.isPending ?? false,
    error: last?.error ?? null,
    reset: () => Object.values(hooks).forEach((h) => h.reset()),
  };
}
