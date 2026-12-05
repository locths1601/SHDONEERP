import type { TaAttendanceLogExportQuery, TaAttendanceLogQuery } from '../types';

export const LOG_EXPORT_URL = '/ta/logs/export';

/**
 * Bộ lọc hiện tại của danh sách log → tham số xuất (bỏ phân trang, sắp xếp). Thiếu "Từ ngày" hoặc "Đến ngày" → `null`:
 * máy chủ bắt buộc khoảng ngày vì tên tệp mang nó.
 */
export const toLogExportQuery = (q: TaAttendanceLogQuery): TaAttendanceLogExportQuery | null => {
  if (!q.fromDate || !q.toDate) return null;
  return {
    legalEntityId: q.legalEntityId,
    employeeId: q.employeeId,
    fromDate: q.fromDate,
    toDate: q.toDate,
    source: q.source,
    status: q.status,
    isOutOfZone: q.isOutOfZone,
  };
};

/** Đường dẫn GET kèm query string; tham số rỗng bị bỏ. */
export const logExportPath = (q: TaAttendanceLogExportQuery): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(q)) {
    if (value !== undefined && value !== null && value !== '') params.append(key, String(value));
  }
  return `${LOG_EXPORT_URL}?${params.toString()}`;
};

/** Tên tệp dự phòng (khi không đọc được Content-Disposition) — trùng tên máy chủ đặt: `TaLogsExportService.FileName`. */
export const logExportFileName = (fromDate: string, toDate: string): string =>
  `Log_cham_cong_${fromDate.replace(/-/g, '')}_${toDate.replace(/-/g, '')}.xlsx`;
