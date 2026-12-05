/**
 * Tooltip kiểu Excel cho các lưới TA tự dựng (bảng phân ca, bảng công…), cùng định dạng với DataGrid dùng chung.
 *
 * DataGrid (`components/common/datagrid/BaseDataGrid.tsx`) đánh chữ cột A, B, C…, số dòng 1, 2, 3… và đặt tooltip:
 *   tiêu đề cột:  "B: Tên cột" ⏎ "Chỉ xem" ⏎ gợi ý thao tác
 *   ô dữ liệu:    "B3: Tên cột" ⏎ "Giá trị: …" ⏎ gợi ý thao tác
 * Chữ cột lấy từ `getColumnLetter` (`@/components/common/datagrid/excelUtils`).
 */

/** Một dòng của tooltip; giá trị rỗng / false bị bỏ qua (tiện viết `điều_kiện && 'dòng'`). */
export type ExcelTooltipLine = string | null | undefined | false;

/** Tooltip tiêu đề cột: "D: Thứ 4, 09/12/2026" ⏎ dòng phụ ⏎ "Chỉ xem" ⏎ gợi ý. */
export function excelHeaderTooltip(letter: string, title: string, lines: ExcelTooltipLine[] = [], hint?: ExcelTooltipLine): string {
  return [`${letter}: ${title}`, ...lines, 'Chỉ xem', hint].filter(Boolean).join('\n');
}

/** Tooltip ô: "D3: Thứ 4, 09/12/2026" ⏎ "Giá trị: …" ⏎ dòng phụ ⏎ gợi ý. */
export function excelCellTooltip(
  address: string,
  headerTitle: string,
  value: ExcelTooltipLine,
  lines: ExcelTooltipLine[] = [],
  hint?: ExcelTooltipLine
): string {
  return [`${address}: ${headerTitle}`, value ? `Giá trị: ${value}` : null, ...lines, hint].filter(Boolean).join('\n');
}
