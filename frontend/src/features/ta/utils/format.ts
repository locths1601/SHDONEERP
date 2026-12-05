/** Định dạng số theo vi-VN (dấu phẩy thập phân, tối đa 2 chữ số lẻ): 0.5 → "0,5"; 1250 → "1.250". */
const NUMBER_VI = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export function formatNumberVi(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return NUMBER_VI.format(value);
}
