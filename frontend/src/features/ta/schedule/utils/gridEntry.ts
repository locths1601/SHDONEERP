/**
 * Logic thuần của "Nhập bằng lưới" (T39): lưới nhân viên × ngày, mỗi ô là mã mẫu ngày, nạp sẵn từ bảng phân ca.
 * Chỉ các ô người dùng ĐÃ ĐỔI được gửi đi; ô để trống hoặc trả về đúng mã đang có = không đổi (không xoá đổi ca).
 * Không phụ thuộc React — kiểm thử ở `__tests__/gridEntry.test.ts`.
 */
import { ISO_WEEKDAYS, addDays, dateOnly, formatDateVi, inclusiveDayCount, isoDayOfWeek, parseIsoDate, toIsoDate } from '../../shared';
import type {
  TaOverrideImportPattern,
  TaOverrideImportPreview,
  TaOverrideImportRowInput,
  TaRosterQuery,
  TaRosterRow,
} from '../types';
import {
  normalizeRosterAnchor,
  parseRosterView,
  rosterDates,
  rosterPeriodLabel,
  rosterRange,
  type RosterRange,
  type RosterView,
} from './roster';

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

/**
 * Kênh của lưới: `import` = ngăn "Nhập từ Excel" (`daily-overrides/import/*`, quyền `ta.schedule.import`);
 * `edit` = sửa ca trực tiếp trên Bảng phân ca (`daily-overrides/grid/*`, quyền `ta.schedule.edit`). Hai quyền độc lập (Rule 40).
 */
export type GridEntryChannel = 'import' | 'edit';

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

/** Nhân viên đang có trên lưới (thứ tự = thứ tự dòng). */
export interface GridEntryMember {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  legalEntityId: string;
}

export const toGridMember = (row: TaRosterRow): GridEntryMember => ({
  employeeId: row.employeeId,
  employeeCode: row.employeeCode,
  employeeName: row.employeeName,
  legalEntityId: row.legalEntityId,
});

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

export function buildGridRows(rows: readonly GridEntryMember[], dates: readonly string[], base: Map<string, string>, edits: GridEdits): GridEntryRow[] {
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

// ------------------------------------------------------------------ T40: đổi khoảng ngày ngay trong lưới

/** Khoảng ngày của lưới (tính cả hai đầu). */
export type GridEntryRange = RosterRange;

/** Trần khoảng ngày một lần nhập = trần của bảng phân ca (`sp_Ta_Schedule_Roster_GetPaged`). */
export const MAX_GRID_ENTRY_DAYS = 31;

/** Ngày có thật dạng "yyyy-MM-dd" ("2026-02-31" thì không). */
const isRealDate = (iso: string): boolean => {
  const d = parseIsoDate(iso);
  return Boolean(d && toIsoDate(d) === iso.slice(0, 10));
};

/** Lỗi của khoảng ngày đang chọn trong ô chọn ngày; `null` = dùng được. */
export function gridRangeError(range: GridEntryRange): string | null {
  if (!isRealDate(range.from) || !isRealDate(range.to)) return 'Chọn đủ từ ngày và đến ngày.';
  if (range.to < range.from) return 'Đến ngày phải sau hoặc bằng từ ngày.';
  const days = inclusiveDayCount(range.from, range.to);
  return days > MAX_GRID_ENTRY_DAYS ? `Tối đa ${MAX_GRID_ENTRY_DAYS} ngày một lần (đang chọn ${days} ngày).` : null;
}

export interface GridQuickRange {
  key: 'week' | 'nextWeek' | '2weeks' | 'month';
  label: string;
  range: GridEntryRange;
}

/** Chọn nhanh khoảng ngày, tính theo hôm nay (tuần ISO: Thứ 2 → Chủ nhật). */
export function gridQuickRanges(today: string): GridQuickRange[] {
  return [
    { key: 'week', label: 'Tuần này', range: rosterRange('week', today) },
    { key: 'nextWeek', label: 'Tuần sau', range: rosterRange('week', addDays(today, 7)) },
    { key: '2weeks', label: '2 tuần', range: rosterRange('2weeks', today) },
    { key: 'month', label: 'Tháng này', range: rosterRange('month', today) },
  ];
}

/** ‹ / ›: dịch cả khoảng đúng bằng số ngày đang xem. */
export function shiftGridRange(range: GridEntryRange, delta: number): GridEntryRange {
  const span = Math.max(1, inclusiveDayCount(range.from, range.to));
  return { from: addDays(range.from, span * delta), to: addDays(range.to, span * delta) };
}

export const sameGridRange = (a: GridEntryRange, b: GridEntryRange): boolean => a.from === b.from && a.to === b.to;

/** "07/12 – 13/12/2026" (vắt qua năm thì ghi đủ năm hai đầu). */
export const gridRangeLabel = (range: GridEntryRange): string => rosterPeriodLabel('week', range);

// ------------------------------------------------------------------ T40: giữ / bỏ ô đã sửa

const splitCellKey = (key: string): { employeeId: string; date: string } => {
  const at = key.lastIndexOf('|');
  return { employeeId: key.slice(0, at), date: key.slice(at + 1) };
};

/**
 * Giữ các ô đã sửa thoả `keep` (còn trong khoảng ngày mới, nhân viên còn trên lưới); trả số ô bị bỏ để hỏi lại người dùng.
 * Không bỏ gì thì trả lại đúng đối tượng cũ.
 */
export function dropEdits(edits: GridEdits, keep: (employeeId: string, date: string) => boolean): { edits: GridEdits; dropped: number } {
  const next: Record<string, string> = {};
  let dropped = 0;
  for (const [key, code] of Object.entries(edits)) {
    const { employeeId, date } = splitCellKey(key);
    if (keep(employeeId, date)) next[key] = code;
    else dropped++;
  }
  return dropped ? { edits: next, dropped } : { edits, dropped: 0 };
}

/** Lịch đã nạp + các dòng bảng phân ca vừa đọc (ô trùng khoá lấy giá trị mới). */
export function mergeGridBase(base: ReadonlyMap<string, string>, rows: readonly TaRosterRow[]): Map<string, string> {
  const next = new Map(base);
  for (const [key, code] of gridBaseValues(rows)) next.set(key, code);
  return next;
}

/** Bỏ các ô đã sửa nay trùng mã đang có (vd. sau khi nạp lại lịch vừa lưu). */
export function pruneEdits(edits: GridEdits, base: ReadonlyMap<string, string>): GridEdits {
  return dropEdits(edits, (employeeId, date) => {
    const key = cellKey(employeeId, date);
    return edits[key] !== (base.get(key) ?? '');
  }).edits;
}

// ------------------------------------------------------------------ T40: thêm nhân viên

export interface GridMemberMerge {
  members: GridEntryMember[];
  added: GridEntryMember[];
  /** Đã có trên lưới (hoặc lặp lại trong lần thêm này). */
  duplicates: number;
  /** Không thêm được vì đã đủ trần nhân viên của lưới. */
  overCap: number;
}

/** Nối nhân viên mới vào cuối lưới: bỏ người đã có (id không phân biệt hoa thường), dừng ở trần `max`. */
export function mergeGridMembers(current: readonly GridEntryMember[], incoming: readonly GridEntryMember[], max: number): GridMemberMerge {
  const seen = new Set(current.map((m) => m.employeeId.toLowerCase()));
  const members = [...current];
  const added: GridEntryMember[] = [];
  let duplicates = 0;
  let overCap = 0;
  for (const m of incoming) {
    const id = m.employeeId.toLowerCase();
    if (seen.has(id)) {
      duplicates++;
      continue;
    }
    if (members.length >= max) {
      overCap++;
      continue;
    }
    seen.add(id);
    members.push(m);
    added.push(m);
  }
  return { members, added, duplicates, overCap };
}

export interface GridAddOutcome {
  added: number;
  duplicates: number;
  /** Được chọn nhưng bảng phân ca không trả (ngoài phạm vi quyền / không làm việc trong khoảng ngày). */
  missing: number;
  overCap: number;
}

/** Câu báo kết quả một lần thêm nhân viên. */
export function describeGridAddResult(outcome: GridAddOutcome, max: number): string {
  const parts = [outcome.added > 0 ? `Đã thêm ${outcome.added} nhân viên vào lưới.` : 'Không thêm nhân viên nào.'];
  if (outcome.duplicates > 0) parts.push(`${outcome.duplicates} nhân viên đã có trên lưới.`);
  if (outcome.missing > 0)
    parts.push(`${outcome.missing} nhân viên không có trong bảng phân ca của khoảng ngày này (ngoài phạm vi quyền hoặc không làm việc).`);
  if (outcome.overCap > 0) parts.push(`${outcome.overCap} nhân viên không thêm được vì lưới tối đa ${max} nhân viên.`);
  return parts.join(' ');
}

/** Số id mỗi lần đọc bảng phân ca theo danh sách: ~50 × 49 ký tự giữ URL dưới giới hạn dòng yêu cầu của máy chủ. */
export const GRID_ENTRY_ID_CHUNK = 50;

export function gridEntryIdChunks(ids: readonly string[], size = GRID_ENTRY_ID_CHUNK): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size));
  return chunks;
}

/** Đọc bảng phân ca cho đúng các nhân viên này trong khoảng ngày (một trang, ≤ `GRID_ENTRY_ID_CHUNK` id). */
export const gridEntryIdsRosterQuery = (employeeIds: string[], range: GridEntryRange): TaRosterQuery => ({
  employeeIds,
  fromDate: range.from,
  toDate: range.to,
  pageNumber: 1,
  pageSize: GRID_ENTRY_PAGE_SIZE,
});
