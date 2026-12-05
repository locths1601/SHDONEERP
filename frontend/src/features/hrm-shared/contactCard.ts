import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/apiClient';

/** Thẻ liên hệ nhanh (migration 20261127_0072): mọi người đã đăng nhập xem được — chỉ thông tin công việc. */
export interface EmployeeContactCard {
  employeeId?: string | null;
  employeeCode?: string | null;
  fullName: string;
  positionName?: string | null;
  departmentName?: string | null;
  legalEntityName?: string | null;
  workEmail?: string | null;
  workPhone?: string | null;
  employeeStatus?: string | null;
  /** Tài khoản không gắn hồ sơ nhân sự: chỉ có tên + email tài khoản. */
  isAccountOnly: boolean;
}

export type ContactRef = { employeeId: string; userId?: never } | { userId: string; employeeId?: never };

export const CONTACT_CARD_KEY = ['contact-card'] as const;

export const contactCardService = {
  get: (ref: ContactRef) =>
    ref.employeeId
      ? apiClient.get<EmployeeContactCard>(`/hrm/contact-cards/employees/${ref.employeeId}`)
      : apiClient.get<EmployeeContactCard>(`/hrm/contact-cards/users/${ref.userId}`),
};

/** Chỉ tải khi người dùng mở thẻ (`enabled`) — danh sách không phải gọi API cho từng dòng. */
export const useContactCard = (ref: ContactRef | null, enabled: boolean) =>
  useQuery({
    queryKey: [...CONTACT_CARD_KEY, ref?.employeeId ? 'e' : 'u', ref?.employeeId ?? ref?.userId ?? ''],
    queryFn: () => contactCardService.get(ref!),
    enabled: enabled && ref != null,
    staleTime: 5 * 60_000,
    retry: false,
  });

/** SĐT hiển thị dễ đọc: 0912345678 → 0912 345 678; +84912345678 → +84 912 345 678. Giá trị gọi (tel:) giữ nguyên. */
export const formatPhone = (raw?: string | null): string => {
  if (!raw) return '';
  if (/^0\d{9}$/.test(raw)) return `${raw.slice(0, 4)} ${raw.slice(4, 7)} ${raw.slice(7)}`;
  if (/^\+84\d{9}$/.test(raw)) return `+84 ${raw.slice(3, 6)} ${raw.slice(6, 9)} ${raw.slice(9)}`;
  return raw;
};

/** Mở cửa sổ chat Microsoft Teams với email công việc (ứng dụng Teams nếu đã cài, không thì Teams web). */
export const teamsChatUrl = (email: string) => `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(email)}`;
