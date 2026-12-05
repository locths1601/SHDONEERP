/** Tệp Excel tổng hợp công theo nhân viên của MỘT kỳ công (T36) — quyền ta.timecard.export. */
export const TIMECARD_EXPORT_URL = '/ta/timecards/export';

/** Đường dẫn GET tải tệp tổng hợp công của kỳ. */
export const timecardExportPath = (periodId: string): string => `${TIMECARD_EXPORT_URL}?${new URLSearchParams({ periodId }).toString()}`;

/**
 * Tên tệp dự phòng (khi không đọc được Content-Disposition) — trùng tên máy chủ đặt: `TaTimecardExportService.FileName`
 * (mã kỳ, ký tự ngoài `A-Z a-z 0-9 _ -` thay bằng `_`).
 */
export const timecardExportFileName = (periodCode: string): string => `Tong_hop_cong_${periodCode.replace(/[^A-Za-z0-9_-]/g, '_')}.xlsx`;
