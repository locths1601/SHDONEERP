/**
 * Giờ log là giờ địa phương của pháp nhân, không gắn múi giờ ("2026-12-01T08:03:00"). Luôn xử lý như CHUỖI:
 * đưa qua `new Date()` / `toISOString()` sẽ lệch giờ theo múi giờ của trình duyệt.
 */
const LOG_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

/** "2026-12-01T08:03:00" → "01/12/2026 08:03"; sai định dạng → ''. */
export function formatLogTimeVi(value: string | null | undefined): string {
  const m = LOG_TIME.exec(value ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : '';
}

/** Giá trị của ô chọn ngày giờ ("2026-12-01T08:03") → giờ gửi API, tới phút ("2026-12-01T08:03:00"); trống / sai → null. */
export function toLogTimePayload(pickerValue: string | null | undefined): string | null {
  const m = LOG_TIME.exec(pickerValue ?? '');
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00` : null;
}
