/**
 * Logic thuần của "Nhập bằng lưới" (T39): lưới nhân viên × ngày, mỗi ô là mã mẫu ngày, nạp sẵn từ bảng phân ca.
 * Chỉ các ô người dùng ĐÃ ĐỔI được gửi đi; ô để trống hoặc trả về đúng mã đang có = không đổi (không xoá đổi ca).
 * Không phụ thuộc React — kiểm thử ở `__tests__/gridEntry.test.ts`.
 */
import { ISO_WEEKDAYS, dateOnly, formatDateVi, isoDayOfWeek } from '../../shared';
import type {
  TaOverrideImportPattern,
  TaOverrideImportPreview,
  TaOverrideImportRowInput,
  TaRosterQuery,
  TaRosterRow,
} from '../types';
import { normalizeRosterAnchor, parseRosterView, rosterDates, rosterPeriodLabel, rosterRange, type RosterView } from './roster';

// ------------------------------------------------------------------ Bộ lọc (cùng URL với tab "Bảng phân ca")

export interface GridEntryFilter {
  legalEntityId?: string;
  orgUnitId?: string;
  searchTerm?: string;
  /** "yyyy-MM-dd" — khoảng ngày của kiểu xem quanh ngày mốc (`rosterRange`). */
  from: string;
  to: string;
}

export interface GridEntryScope {
  filter: GridEntryFilter;
  view: RosterView;
  /** "01/12 – 07/12/2026" / "Tháng 12/2026". */
  periodLabel: string;
}

/** Số nhân viên mỗi lần đọc bảng phân ca (trần của `sp_Ta_Schedule_Roster_GetPaged`). */
export const GRID_ENTRY_PAGE_SIZE = 100;

/**
 * Bộ lọc của lưới nhập = bộ lọc trên URL của "Bảng phân ca": `le`, `ou`, `q`, `view` + ngày mốc `from`.
 * Mở từ tab "Đổi ca theo ngày" (không có `view`): xem theo tuần chứa ngày `from` của bộ lọc đó (hoặc hôm nay).
 */
export function gridEntryScopeFromParams(params: URLSearchParams, today: string): GridEntryScope {
  const view = parseRosterView(params.get('view'));
  const range = rosterRange(view, normalizeRosterAnchor(params.get('from'), today));
  const searchTerm = (params.get('q') ?? '').trim();
  return {
    view,
    periodLabel: rosterPeriodLabel(view, range),
    filter: {
      legalEntityId: params.get('le') || undefined,
      orgUnitId: params.get('ou') || undefined,
      searchTerm: searchTerm || undefined,
      from: range.from,
      to: range.to,
    },
  };
}

export const gridEntryRosterQuery = (filter: GridEntryFilter, pageNumber: number): TaRosterQuery => ({
  legalEntityId: filter.legalEntityId,
  orgUnitId: filter.orgUnitId,
  searchTerm: filter.searchTerm,
  fromDate: filter.from,
  toDate: filter.to,
  pageNumber,
  pageSize: GRID_ENTRY_PAGE_SIZE,
});

export interface GridEntryRoster {
  rows: TaRosterRow[];
  /** Tổng số nhân viên theo bộ lọc (kể cả phần vượt trần). */
  totalItems: number;
  /** Có nhân viên không nạp được vì vượt trần một lần nhập. */
  capped: boolean;
}

// ------------------------------------------------------------------ Ô, dòng, cột

/** Khoá của một ô: `${employeeId}|${yyyy-MM-dd}`. */
export const cellKey = (employeeId: string, date: string): string => `${employeeId}|${date}`;

/** Tên trường của cột ngày trên dòng lưới. */
export const dayField = (date: string): string => `d_${date}`;
export const dateOfField = (field: string): string | null => (field.startsWith('d_') ? field.slice(2) : null);

/** Mã mẫu ngày như máy chủ so (viết hoa, bỏ khoảng trắng hai đầu). */
export const normalizePatternCode = (value: unknown): string => String(value ?? '').trim().toUpperCase();

/** Một dòng lưới: thông tin nhân viên + mỗi ngày một trường `d_yyyy-MM-dd` chứa mã mẫu ngày đang hiển thị. */
export interface GridEntryRow {
  [field: string]: string;
  key: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  legalEntityId: string;
}

/** Mã mẫu ngày đang có (đã nạp) của từng ô; ô chưa gán lịch / không có mẫu ngày = ''. */
export function gridBaseValues(rows: readonly TaRosterRow[]): Map<string, string> {
  const base = new Map<string, string>();
  for (const row of rows)
    for (const day of row.days) base.set(cellKey(row.employeeId, dateOnly(day.workDate)), normalizePatternCode(day.dailyPatternCode));
  return base;
}

/** Ô đã sửa: khoá ô → mã mẫu ngày mới (luôn khác mã đang có và không trống). */
export type GridEdits = Readonly<Record<string, string>>;

export function buildGridRows(rows: readonly TaRosterRow[], dates: readonly string[], base: Map<string, string>, edits: GridEdits): GridEntryRow[] {
  return rows.map((r) => {
    const row: GridEntryRow = {
      key: r.employeeId,
      employeeId: r.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      legalEntityId: r.legalEntityId,
    };
    for (const date of dates) {
      const key = cellKey(r.employeeId, date);
      row[dayField(date)] = edits[key] ?? base.get(key) ?? '';
    }
    return row;
  });
}

export interface GridCellChange {
  rowKey: string;
  field: string;
  newValue: unknown;
}

/**
 * Áp các thay đổi của lưới (gõ, chọn, dán, kéo điền, xoá, hoàn tác / làm lại) vào tập ô đã sửa.
 * Ô trống hoặc trùng mã đang có → bỏ khỏi tập đã sửa (về giá trị đã nạp): xoá ô KHÔNG có nghĩa là xoá đổi ca.
 */
export function applyGridChanges(edits: GridEdits, base: Map<string, string>, changes: readonly GridCellChange[]): GridEdits {
  let next: Record<string, string> | null = null;
  for (const change of changes) {
    const date = dateOfField(change.field);
    if (!date) continue;
    const key = cellKey(change.rowKey, date);
    const value = normalizePatternCode(change.newValue);
    next ??= { ...edits };
    if (value === '' || value === (base.get(key) ?? '')) delete next[key];
    else next[key] = value;
  }
  return next ?? edits;
}

/** Một ô sẽ gửi đi, theo thứ tự dòng rồi ngày trên lưới. */
export interface GridSentCell {
  key: string;
  employeeId: string;
  employeeCode: string;
  date: string;
  patternCode: string;
}

export function changedCells(rows: readonly GridEntryRow[], dates: readonly string[], edits: GridEdits): GridSentCell[] {
  const cells: GridSentCell[] = [];
  for (const row of rows)
    for (const date of dates) {
      const key = cellKey(row.employeeId, date);
      const code = edits[key];
      if (code) cells.push({ key, employeeId: row.employeeId, employeeCode: row.employeeCode, date, patternCode: code });
    }
  return cells;
}

/** Thân yêu cầu `rows/preview` / `rows/commit`: vị trí trong mảng = `rowNumber` máy chủ trả về. */
export const toImportRows = (cells: readonly GridSentCell[]): TaOverrideImportRowInput[] =>
  cells.map((c) => ({ employeeCode: c.employeeCode, workDate: c.date, patternCode: c.patternCode }));

/** Chữ ký của tập ô đã sửa: bản kiểm tra chỉ còn dùng được khi chữ ký không đổi. */
export const editsSignature = (cells: readonly GridSentCell[]): string => cells.map((c) => `${c.key}=${c.patternCode}`).join(';');

// ------------------------------------------------------------------ Kết quả kiểm tra → ô

export interface GridCellError {
  key: string;
  employeeCode: string;
  date: string;
  messages: string[];
}

/** Gắn lỗi của bản kiểm tra về đúng ô đã gửi (`rowNumber` = vị trí trong `rows` của yêu cầu). */
export function previewErrorsByCell(preview: TaOverrideImportPreview, sent: readonly GridSentCell[]): GridCellError[] {
  const errors: GridCellError[] = [];
  for (const row of preview.rows) {
    if (row.isValid || !row.errors.length) continue;
    const cell = sent[row.rowNumber];
    if (cell) errors.push({ key: cell.key, employeeCode: cell.employeeCode, date: cell.date, messages: row.errors });
  }
  return errors;
}

// ------------------------------------------------------------------ Danh sách chọn & cột ngày

export interface GridPatternOption {
  value: string;
  label: string;
  sublabel?: string;
}

/** Mẫu ngày dùng được cho nhân viên của một pháp nhân: dùng chung + mẫu riêng của pháp nhân đó (mỗi mã một dòng). */
export function patternOptionsFor(patterns: readonly TaOverrideImportPattern[], legalEntityId: string): GridPatternOption[] {
  const byCode = new Map<string, GridPatternOption>();
  for (const p of patterns) {
    if (p.legalEntityId && p.legalEntityId !== legalEntityId) continue;
    const code = normalizePatternCode(p.code);
    // Mẫu riêng của pháp nhân được ưu tiên như ở máy chủ.
    if (byCode.has(code) && !p.legalEntityId) continue;
    byCode.set(code, { value: code, label: code, sublabel: [p.name, p.shiftCode ?? 'Ngày nghỉ'].filter(Boolean).join(' · ') });
  }
  return [...byCode.values()].sort((a, b) => a.value.localeCompare(b.value, 'vi'));
}

/** Cột ngày hẹp nhất / rộng nhất (px). */
export const DAY_COLUMN_MIN_WIDTH = 92;
export const DAY_COLUMN_MAX_WIDTH = 200;

/**
 * Bề rộng cột ngày đủ hiện trọn mã mẫu ngày dài nhất (trong danh sách chọn và các ô đang có): chữ đơn cách 12px
 * ≈ 7,5px mỗi ký tự, cộng đệm ô và mũi tên của ô chọn khi đang sửa. Mã quá dài thì dừng ở mức tối đa (ô tự cắt, tooltip có đủ).
 */
export function dayColumnWidth(codes: Iterable<string>): number {
  let longest = 0;
  for (const code of codes) longest = Math.max(longest, code.length);
  const width = Math.ceil(longest * 7.5) + 34;
  return Math.min(DAY_COLUMN_MAX_WIDTH, Math.max(DAY_COLUMN_MIN_WIDTH, width));
}

export interface GridDateColumn {
  date: string;
  field: string;
  /** "T2 01/12". */
  label: string;
  /** "Thứ Hai, 01/12/2026". */
  title: string;
  isWeekend: boolean;
}

export function gridDateColumns(filter: GridEntryFilter): GridDateColumn[] {
  return rosterDates(filter.from, filter.to).map((date) => {
    const iso = isoDayOfWeek(date);
    const weekday = ISO_WEEKDAYS[iso - 1];
    const full = formatDateVi(date);
    return {
      date,
      field: dayField(date),
      label: `${weekday?.short ?? ''} ${full.slice(0, 5)}`.trim(),
      title: `${weekday?.long ?? ''}, ${full}`,
      isWeekend: iso >= 6,
    };
  });
}
