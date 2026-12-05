/**
 * Logic thuần của khu vực Kỳ công: bước kế tiếp của vòng đời (spec §5.1), kiểm tra khoảng ngày, nhãn hiển thị.
 * Không phụ thuộc React — kiểm thử ở `__tests__/periods.test.ts`.
 */
import { dateOnly, formatDateVi, inclusiveDayCount } from '../../shared';
import { PERIOD_MAX_DAYS } from '../constants';
import type { TaPeriod, TaPeriodStatus } from '../types';

export interface PeriodStep {
  toStatus: TaPeriodStatus;
  /** Nhãn nút. */
  label: string;
  /** Tiêu đề hộp thoại xác nhận. */
  title: string;
  /** Hệ quả của bước, hiện trong hộp thoại. */
  description: string;
  needsReason: boolean;
  /** Bước khó quay lại (khóa kỳ): nút xác nhận màu cảnh báo. */
  destructive: boolean;
}

const STEPS: Record<TaPeriodStatus, PeriodStep> = {
  Open: {
    toStatus: 'EmployeeConfirming',
    label: 'Mở xác nhận',
    title: 'Mở cho nhân viên xác nhận công?',
    description: 'Nhân viên xác nhận hoặc khiếu nại từng ngày công của kỳ. Bảng công vẫn được tính lại bình thường.',
    needsReason: false,
    destructive: false,
  },
  EmployeeConfirming: {
    toStatus: 'ManagerApproving',
    label: 'Chuyển quản lý duyệt',
    title: 'Chuyển kỳ sang quản lý duyệt?',
    description: 'Các đơn vị duyệt bảng công của kỳ. Dữ liệu của đơn vị đã duyệt thay đổi thì đơn vị đó quay về chờ duyệt.',
    needsReason: false,
    destructive: false,
  },
  ManagerApproving: {
    toStatus: 'Locked',
    label: 'Khóa kỳ',
    title: 'Khóa kỳ công?',
    description:
      'Sau khi khóa: không tính lại, không sửa tay, không duyệt đơn có ngày thuộc kỳ. Chỉ khóa được khi mọi đơn vị đã duyệt và không còn khiếu nại chưa xử lý. Mở lại cần quyền quản lý kỳ công và lý do.',
    needsReason: false,
    destructive: true,
  },
  Locked: {
    toStatus: 'Open',
    label: 'Mở lại',
    title: 'Mở lại kỳ công đã khóa?',
    description:
      'Kỳ về trạng thái Đang mở để tính lại và sửa. Xác nhận của nhân viên được giữ; đơn vị chỉ phải duyệt lại khi dữ liệu của đơn vị thay đổi. Lý do được ghi vào nhật ký.',
    needsReason: true,
    destructive: false,
  },
};

/** Bước duy nhất được phép từ một trạng thái (vòng đời không có nhánh). */
export const nextPeriodStep = (status: TaPeriodStatus): PeriodStep => STEPS[status];

/** Lỗi của khoảng ngày ("yyyy-MM-dd"); null = hợp lệ. */
export function periodRangeError(from: string, to: string): string | null {
  if (!from || !to) return 'Phải chọn ngày bắt đầu và ngày kết thúc.';
  if (to < from) return 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.';
  const days = inclusiveDayCount(from, to);
  return days > PERIOD_MAX_DAYS ? `Một kỳ công tối đa ${PERIOD_MAX_DAYS} ngày (đang chọn ${days} ngày).` : null;
}

export const formatPeriodRange = (p: Pick<TaPeriod, 'fromDate' | 'toDate'>): string => `${formatDateVi(p.fromDate)} – ${formatDateVi(p.toDate)}`;

/** "2026-12 · 26/11 – 25/12/2026" (+ " · pháp nhân"). */
export function periodOptionLabel(p: Pick<TaPeriod, 'code' | 'fromDate' | 'toDate' | 'legalEntityName'>, withLegalEntity = false): string {
  const from = formatDateVi(p.fromDate).slice(0, 5);
  const label = `${p.code} · ${from} – ${formatDateVi(p.toDate)}`;
  return withLegalEntity && p.legalEntityName ? `${label} · ${p.legalEntityName}` : label;
}

/** Màn bảng công lọc đúng pháp nhân và khoảng ngày của kỳ. */
export const timecardLinkFor = (p: Pick<TaPeriod, 'id' | 'legalEntityId'>): string =>
  `/ta/timecards?${new URLSearchParams({ le: p.legalEntityId, period: p.id }).toString()}`;

/** Khoảng ngày "yyyy-MM-dd" của kỳ (dùng cho lưới bảng công). */
export const periodDateRange = (p: Pick<TaPeriod, 'fromDate' | 'toDate'>): { from: string; to: string } => ({
  from: dateOnly(p.fromDate),
  to: dateOnly(p.toDate),
});

/** Năm lọc danh sách: năm sau, năm nay, năm trước (+ năm đang chọn nếu nằm ngoài), mới nhất trước. */
export function periodYearOptions(currentYear: number, selected?: number): number[] {
  const years = [currentYear + 1, currentYear, currentYear - 1];
  if (selected && !years.includes(selected)) years.push(selected);
  return years.sort((a, b) => b - a);
}
