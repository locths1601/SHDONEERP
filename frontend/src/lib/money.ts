/**
 * Nhập tiền nhanh (HRM-EMP-001 UX-06): "15tr", "15 triệu", "1,5tr", "15000k", "15m", "15.000.000" → 15.000.000.
 * Trả về null khi không hiểu được.
 */
export const parseMoneyInput = (text: string | null | undefined): number | null => {
  if (text == null) return null;
  const raw = String(text).trim().toLowerCase().replace(/\s+/g, '').replace(/đ|vnd|vnđ/g, '');
  if (!raw) return null;

  const shorthand = raw.match(/^(\d+(?:[.,]\d+)?)(tr|trieu|triệu|m|k|nghìn|nghin|ngàn|ngan)$/);
  if (shorthand) {
    // "15.000k" = mười lăm nghìn "k" (dấu chấm là phân cách nghìn); "1,5tr" = một phẩy năm triệu
    const numText = /[.,]\d{3}$/.test(shorthand[1]) ? shorthand[1].replace(/[.,]/g, '') : shorthand[1].replace(',', '.');
    const value = Number(numText);
    if (!Number.isFinite(value)) return null;
    const unit = shorthand[2];
    const factor = unit === 'k' || unit.startsWith('ngh') || unit.startsWith('ng') ? 1_000 : 1_000_000;
    return Math.round(value * factor);
  }

  if (!/^[\d.,]+$/.test(raw)) return null;
  const digits = raw.replace(/[.,]/g, '');
  const n = Number(digits);
  return Number.isFinite(n) ? n : null;
};

export const formatMoneyVnd = (value?: number | null) => (value == null ? '' : new Intl.NumberFormat('vi-VN').format(value));

/** true khi người dùng gõ kiểu viết tắt (15tr, 500k) — để hiện số quy đổi bên cạnh. */
export const isMoneyShorthand = (text: string) => /[a-zà-ỹ]/i.test(text.trim());
