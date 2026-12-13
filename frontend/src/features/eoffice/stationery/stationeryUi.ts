import type { StationeryMovementKind, StationeryRequestStatus } from './types';

export const STATIONERY_PERMISSIONS = {
  view: 'eoffice.stationery_request.view',
  create: 'eoffice.stationery_request.create',
  approve: 'eoffice.stationery_request.approve',
  manage: 'eoffice.stationery.manage',
  import: 'eoffice.stationery.import',
  export: 'eoffice.stationery.export',
} as const;

export const REQUEST_STATUS_LABEL: Record<StationeryRequestStatus, string> = {
  Submitted: 'Chờ cấp',
  Issued: 'Đã cấp',
  Rejected: 'Từ chối',
  Cancelled: 'Đã hủy',
};

export const REQUEST_STATUS_TONE: Record<StationeryRequestStatus, 'warning' | 'success' | 'danger' | 'neutral'> = {
  Submitted: 'warning',
  Issued: 'success',
  Rejected: 'danger',
  Cancelled: 'neutral',
};

export const MOVEMENT_LABEL: Record<StationeryMovementKind, string> = {
  Receipt: 'Nhập kho',
  Adjustment: 'Kiểm kê',
  Issue: 'Cấp phát',
};

export const qty = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('vi-VN'));

/** "Bút bi" hoặc "Bút bi và 2 mặt hàng khác" — cột Mặt hàng của danh sách đề nghị. */
export const itemsSummary = (first: string | null, count: number) =>
  !first ? '—' : count > 1 ? `${first} và ${count - 1} mặt hàng khác` : first;
