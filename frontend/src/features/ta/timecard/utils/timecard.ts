import type { StatusTone } from '@/components/common/StatusBadge';
import { inclusiveDayCount, parseIsoDate, toIsoDate } from '../../shared';
import {
  CALCULATION_STATUS_LABELS,
  CALCULATION_STATUS_TONE,
  MAX_TIMECARD_RANGE_DAYS,
  NORMAL_CALCULATION_STATUS,
  NORMAL_CALCULATION_STATUS_LABEL,
} from '../constants';
import type { RecalculateTaTimecardRequest, TaCalcRun, TaCalculationStatus } from '../types';

/** Hàm thuần của khu vực Bảng công. Ngày trao đổi dạng "yyyy-MM-dd" (xem `shared/utils/dates`). */

// ------------------------------------------------------------------ Khoảng ngày

/** Khoảng mặc định khi mở màn: từ mùng 1 của tháng hiện tại tới hôm nay. */
export function defaultTimecardRange(today = new Date()): { from: string; to: string } {
  return { from: toIsoDate(new Date(today.getFullYear(), today.getMonth(), 1)), to: toIsoDate(today) };
}

/** Lý do khoảng ngày không dùng được (để hiện cho người dùng); `null` = hợp lệ. Tối đa 62 ngày tính cả hai đầu. */
export function validateTimecardRange(from: string, to: string): string | null {
  if (!parseIsoDate(from) || !parseIsoDate(to)) return 'Chọn đủ ngày bắt đầu và ngày kết thúc.';
  const days = inclusiveDayCount(from, to);
  if (days === 0) return 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.';
  if (days > MAX_TIMECARD_RANGE_DAYS) return `Khoảng ngày tối đa ${MAX_TIMECARD_RANGE_DAYS} ngày.`;
  return null;
}

// ------------------------------------------------------------------ Định dạng

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * Số phút → "giờ:phút" cho cột số của lưới: 480 → "8:00"; 45 → "0:45"; 1500 → "25:00" (thời lượng, không quay vòng 24 giờ
 * như `minutesToTime` của giờ trong ngày). Trống / không phải số → ''.
 */
export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '';
  const total = Math.abs(Math.trunc(minutes));
  return `${minutes < 0 ? '-' : ''}${Math.floor(total / 60)}:${pad2(total % 60)}`;
}

const LOCAL_DATE_TIME = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/;

/**
 * Giờ vào / ra ("2026-12-03T06:02:00", giờ địa phương không múi giờ) → "06:02"; khác ngày công thì kèm số ngày lệch
 * theo cùng cách viết của mốc giờ ca: "06:02 (+1)", "23:50 (-1)". Trống / sai định dạng → ''.
 */
export function formatLogTime(value: string | null | undefined, workDate: string | null | undefined): string {
  const match = LOCAL_DATE_TIME.exec(value ?? '');
  if (!match) return '';
  const time = `${match[2]}:${match[3]}`;
  const on = parseIsoDate(match[1]);
  const base = parseIsoDate(workDate);
  if (!on || !base) return time;
  const diff = Math.round(
    (Date.UTC(on.getFullYear(), on.getMonth(), on.getDate()) - Date.UTC(base.getFullYear(), base.getMonth(), base.getDate())) / 86_400_000
  );
  return diff === 0 ? time : `${time} (${diff > 0 ? '+' : ''}${diff})`;
}

// ------------------------------------------------------------------ Trạng thái tính công

export interface CalculationStatusMeta {
  code: string;
  label: string;
  tone: StatusTone;
}

/** Nhãn tiếng Việt + tông màu của `calculationStatus`; null = bình thường; mã chưa biết giữ nguyên mã, tông trung tính. */
export function calculationStatusMeta(status: string | null | undefined): CalculationStatusMeta {
  if (!status) return { code: NORMAL_CALCULATION_STATUS, label: NORMAL_CALCULATION_STATUS_LABEL, tone: 'success' };
  const known = status as TaCalculationStatus;
  return { code: status, label: CALCULATION_STATUS_LABELS[known] ?? status, tone: CALCULATION_STATUS_TONE[known] ?? 'neutral' };
}

// ------------------------------------------------------------------ Tính lại

/** Yêu cầu tính lại cho MỘT nhân viên; pháp nhân để server suy từ nhân viên. */
export function buildRecalculateRequest(employeeId: string, fromDate: string, toDate: string): RecalculateTaTimecardRequest {
  return { legalEntityId: null, employeeIds: [employeeId], fromDate, toDate };
}

export interface CalcRunNotice {
  kind: 'success' | 'info' | 'warning' | 'error';
  message: string;
}

/** Thông báo sau khi lệnh tính lại trả về một lượt chạy — chỉ báo "đã tính" khi lượt chạy thật sự xong. */
export function describeCalcRun(run: TaCalcRun | null | undefined): CalcRunNotice {
  switch (run?.status) {
    case 'Queued':
    case 'Running':
      return { kind: 'info', message: 'Bộ tính công đang chạy. Bấm "Làm mới" sau ít phút để xem kết quả.' };
    case 'Skipped':
      return { kind: 'warning', message: 'Lượt tính bị bỏ qua, bảng công chưa thay đổi.' };
    case 'Failed':
      return { kind: 'error', message: 'Lượt tính công không thành công. Vui lòng thử lại.' };
    default:
      return { kind: 'success', message: `Đã tính lại ${run?.dayRowCount ?? 0} ngày công.` };
  }
}
