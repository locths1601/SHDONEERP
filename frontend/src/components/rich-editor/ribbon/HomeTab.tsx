/**
 * Các hằng số dùng chung cho ribbon Home của trình soạn thảo rich text.
 */

/** Danh sách font hỗ trợ trong trình soạn thảo. */
export const FONT_FAMILIES: readonly string[] = [
  'Arial',
  'Calibri',
  'Cambria',
  'Georgia',
  'Helvetica',
  'Inter',
  'Roboto',
  'Segoe UI',
  'Times New Roman',
  'Verdana',
] as const;

/** Danh sách cỡ chữ (px) hỗ trợ trong trình soạn thảo. */
export const FONT_SIZES: readonly number[] = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48] as const;

/** Cỡ chữ mặc định. */
export const DEFAULT_FONT_SIZE = 14;
