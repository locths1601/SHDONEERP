/**
 * Thang kích thước điều khiển dùng chung (Rule 20 mục 4) — ô nhập và nút CÙNG chiều cao theo từng cỡ:
 *
 * | Cỡ | Cao   | Chữ      | Dùng cho                                                     |
 * |----|-------|----------|--------------------------------------------------------------|
 * | xs | 21px  | 11px     | nút thao tác trong dòng bảng, chip                           |
 * | sm | 24px  | 11px     | thanh công cụ / bộ lọc phía trên lưới, ô sửa trực tiếp trên lưới |
 * | md | 27px  | text-xs  | MẶC ĐỊNH — form, hộp thoại, chân form (Lưu / Huỷ / Tiếp theo) |
 * | lg | 30px  | text-xs  | màn đăng nhập, ô tìm kiếm chính                              |
 *
 * Chuỗi lớp viết nguyên văn để Tailwind quét được. Không tự đặt `h-*` / `py-*` cho ô nhập, nút trong màn nghiệp vụ.
 */
export type ControlSize = 'xs' | 'sm' | 'md' | 'lg';

export const CONTROL_HEIGHT: Record<ControlSize, string> = {
  xs: 'h-[21px] min-h-[21px]',
  sm: 'h-6 min-h-6',
  md: 'h-[27px] min-h-[27px]',
  lg: 'h-[30px] min-h-[30px]',
};

export const CONTROL_TEXT: Record<ControlSize, string> = {
  xs: 'text-[11px] px-1.5',
  sm: 'text-[11px] px-2',
  md: 'text-xs px-2.5',
  lg: 'text-xs px-2.5',
};

/** Bo góc chung cho ô nhập, ô chọn, nút. */
export const CONTROL_RADIUS = 'rounded-md';

/** Viền focus chuẩn SHD OneERP — bám theo màu điểm nhấn của theme đang chọn. */
export const CONTROL_FOCUS =
  'focus:border-primary focus:ring-2 focus:ring-ring/20';

/** Nhãn phía trên ô nhập — một kiểu cho mọi loại ô (Input, Select, Date, Time, ChoiceButtons…). */
export const FIELD_LABEL = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300';
/** Dòng gợi ý dưới ô nhập. */
export const FIELD_HELP = 'mt-1 text-xs text-slate-500 dark:text-slate-400';
/** Dòng lỗi dưới ô nhập. */
export const FIELD_ERROR = 'mt-1 text-xs font-medium text-rose-600 dark:text-rose-400';

/** Lưới bố trí form: ngang 16px, dọc 12px. Thẻ / nhóm trong form: đệm 16px, cách nhau 12px. */
export const FORM_GRID = 'grid gap-x-4 gap-y-3';
export const FORM_SECTION = 'space-y-3 rounded-xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900';
