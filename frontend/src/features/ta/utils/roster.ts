/**
 * Logic thuần của "Bảng phân ca" (roster: mỗi dòng một nhân viên, mỗi cột một ngày):
 * khoảng ngày theo kiểu xem, điều hướng kỳ, nhãn kỳ, màu ca ổn định theo mã ca, phân loại ô, tổng theo dòng.
 * Không phụ thuộc React — kiểm thử ở `__tests__/roster.test.ts`.
 */
import { getColumnLetter } from '@/components/common/datagrid/excelUtils';
import { ISO_WEEKDAYS, RESOLVED_SOURCE_LABELS } from '../constants';
import type { TaResolvedScheduleDay, TaRosterDay, TaRosterRow } from '../types';
import { addDays, dateOnly, formatDateVi, inclusiveDayCount, isoDayOfWeek, monthRange, parseIsoDate, toIsoDate } from './dates';
import { formatNumberVi } from './format';
import { describeResolvedDay, formatMonthVi, holidayShiftCards, overrideSourceLabel } from './schedule';
import { formatOffsetRange } from './timeOffset';

// ------------------------------------------------------------------ Kiểu xem & khoảng ngày

export type RosterView = 'week' | '2weeks' | 'month';

export const ROSTER_VIEW_OPTIONS: { value: RosterView; label: string }[] = [
  { value: 'week', label: 'Tuần' },
  { value: '2weeks', label: '2 tuần' },
  { value: 'month', label: 'Tháng' },
];

/** Giá trị `view` trên URL → kiểu xem hợp lệ (mặc định: tuần). */
export const parseRosterView = (raw: string | null | undefined): RosterView =>
  raw === '2weeks' || raw === 'month' ? raw : 'week';

/** Ngày mốc trên URL (`from`): sai định dạng / không tồn tại → dùng `today`. */
export function normalizeRosterAnchor(raw: string | null | undefined, today: string): string {
  const d = parseIsoDate(raw);
  // parseIsoDate chấp nhận "2026-02-31" (JS tự tràn sang tháng 3) → so lại chuỗi để loại ngày không có thật.
  return d && raw && toIsoDate(d) === raw.slice(0, 10) ? raw.slice(0, 10) : today;
}

/** Thứ 2 của tuần chứa ngày `iso` (tuần ISO: Thứ 2 → Chủ nhật). */
export function startOfIsoWeek(iso: string): string {
  return addDays(iso, 1 - isoDayOfWeek(iso));
}

export interface RosterRange {
  from: string;
  to: string;
}

/**
 * Khoảng ngày hiển thị quanh ngày mốc:
 * - `week`: Thứ 2 → Chủ nhật của tuần chứa ngày mốc (7 ngày);
 * - `2weeks`: Thứ 2 của tuần chứa ngày mốc → Chủ nhật tuần kế (14 ngày);
 * - `month`: trọn tháng dương lịch chứa ngày mốc (28–31 ngày, luôn ≤ giới hạn 31 ngày của API).
 */
export function rosterRange(view: RosterView, anchor: string): RosterRange {
  if (view === 'month') {
    const bounds = monthRange(anchor.slice(0, 7));
    if (bounds) return bounds;
  }
  const from = startOfIsoWeek(anchor);
  return { from, to: addDays(from, view === '2weeks' ? 13 : 6) };
}

/** Ngày mốc của kỳ liền trước (`delta` = -1) / liền sau (`delta` = 1): luôn là ngày đầu của kỳ mới. */
export function shiftRosterAnchor(view: RosterView, anchor: string, delta: number): string {
  if (view === 'month') {
    const d = parseIsoDate(anchor);
    if (!d) return anchor;
    return toIsoDate(new Date(d.getFullYear(), d.getMonth() + delta, 1));
  }
  return addDays(startOfIsoWeek(anchor), (view === '2weeks' ? 14 : 7) * delta);
}

/** Danh sách ngày "yyyy-MM-dd" trong khoảng (tính cả hai đầu). */
export function rosterDates(from: string, to: string): string[] {
  const count = inclusiveDayCount(from, to);
  return Array.from({ length: count }, (_, i) => addDays(from, i));
}

export const rosterRangeContains = (range: RosterRange, iso: string): boolean => iso >= range.from && iso <= range.to;

const ddMM = (iso: string): string => formatDateVi(iso).slice(0, 5);

/** "Tháng 12/2026" (xem tháng) · "01/12 – 07/12/2026" · "29/12/2025 – 04/01/2026" (khoảng vắt qua năm). */
export function rosterPeriodLabel(view: RosterView, range: RosterRange): string {
  if (view === 'month') return formatMonthVi(range.from.slice(0, 7));
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  return `${sameYear ? ddMM(range.from) : formatDateVi(range.from)} – ${formatDateVi(range.to)}`;
}

/** Tên kỳ dùng trong câu: "tuần 01/12 – 07/12/2026" / "tháng 12/2026". */
export function rosterPeriodPhrase(view: RosterView, range: RosterRange): string {
  const label = rosterPeriodLabel(view, range);
  return view === 'month' ? label.toLowerCase() : `${view === 'week' ? 'tuần' : '2 tuần'} ${label}`;
}

// ------------------------------------------------------------------ Màu ca (ổn định theo mã ca)

export interface ShiftColor {
  name: string;
  /** Lớp Tailwind của chip mã ca (nền + chữ + viền, đủ cặp `dark:`). Viết nguyên văn để Tailwind quét được. */
  chip: string;
}

/**
 * Bảng màu chip ca (12 màu). Tránh hồng đỏ (ngày lễ), hổ phách (đổi ca / chưa gán) và xám (nghỉ) vì đã mang nghĩa riêng trên lưới.
 * KHÔNG đổi thứ tự / số lượng tuỳ tiện: màu của từng mã ca suy từ vị trí trong bảng này (đổi là mọi ca đổi màu).
 * Hai mã khác nhau vẫn có thể trùng màu (12 màu cho vô số mã) — mã ca luôn in trên chip nên không gây nhầm.
 */
export const SHIFT_COLOR_PALETTE: readonly ShiftColor[] = [
  { name: 'sky', chip: 'border-sky-200 bg-sky-100 text-sky-800 dark:border-sky-800 dark:bg-sky-950/70 dark:text-sky-200' },
  { name: 'emerald', chip: 'border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200' },
  { name: 'violet', chip: 'border-violet-200 bg-violet-100 text-violet-800 dark:border-violet-800 dark:bg-violet-950/70 dark:text-violet-200' },
  { name: 'orange', chip: 'border-orange-200 bg-orange-100 text-orange-800 dark:border-orange-800 dark:bg-orange-950/70 dark:text-orange-200' },
  { name: 'teal', chip: 'border-teal-200 bg-teal-100 text-teal-800 dark:border-teal-800 dark:bg-teal-950/70 dark:text-teal-200' },
  { name: 'fuchsia', chip: 'border-fuchsia-200 bg-fuchsia-100 text-fuchsia-800 dark:border-fuchsia-800 dark:bg-fuchsia-950/70 dark:text-fuchsia-200' },
  { name: 'indigo', chip: 'border-indigo-200 bg-indigo-100 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200' },
  { name: 'lime', chip: 'border-lime-300 bg-lime-100 text-lime-800 dark:border-lime-800 dark:bg-lime-950/70 dark:text-lime-200' },
  { name: 'cyan', chip: 'border-cyan-200 bg-cyan-100 text-cyan-800 dark:border-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-200' },
  { name: 'purple', chip: 'border-purple-200 bg-purple-100 text-purple-800 dark:border-purple-800 dark:bg-purple-950/70 dark:text-purple-200' },
  { name: 'green', chip: 'border-green-200 bg-green-100 text-green-800 dark:border-green-800 dark:bg-green-950/70 dark:text-green-200' },
  { name: 'blue', chip: 'border-blue-200 bg-blue-100 text-blue-800 dark:border-blue-800 dark:bg-blue-950/70 dark:text-blue-200' },
];

/** Băm chuỗi tất định (FNV-1a 32 bit) — cùng mã ca luôn cho cùng số, không phụ thuộc phiên / trình duyệt. */
export function hashShiftCode(code: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < code.length; i++) {
    h ^= code.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Vị trí màu của một mã ca trong bảng màu (không phân biệt hoa thường, bỏ khoảng trắng hai đầu). */
export function shiftColorIndex(code: string | null | undefined): number {
  return hashShiftCode((code ?? '').trim().toUpperCase()) % SHIFT_COLOR_PALETTE.length;
}

export function shiftColor(code: string | null | undefined): ShiftColor {
  return SHIFT_COLOR_PALETTE[shiftColorIndex(code)];
}

// ------------------------------------------------------------------ Ô ngày

/**
 * Loại ô trên bảng phân ca (thứ tự ưu tiên từ trên xuống):
 * không có quá trình công tác → chưa gán lịch → ngày lễ → có ca → nghỉ.
 */
export type RosterCellKind = 'NotEmployed' | 'Unassigned' | 'Holiday' | 'Work' | 'Off';

export function rosterCellKind(day: Pick<TaRosterDay, 'hasEmployment' | 'source' | 'dayType' | 'shiftCode'>): RosterCellKind {
  if (!day.hasEmployment) return 'NotEmployed';
  if (day.source === 'None') return 'Unassigned';
  if (day.dayType === 'Holiday') return 'Holiday';
  return day.shiftCode ? 'Work' : 'Off';
}

/** Ghép thông tin tổ chức của dòng vào ngày để dùng lại các hàm / component của "Lịch nhân viên". */
export function toResolvedDay(row: TaRosterRow, day: TaRosterDay): TaResolvedScheduleDay {
  return {
    ...day,
    employeeId: row.employeeId,
    legalEntityId: row.legalEntityId,
    legalEntityName: row.legalEntityName,
    branchId: row.branchId,
    branchName: row.branchName,
    orgUnitId: row.orgUnitId,
    orgUnitName: row.orgUnitName,
  };
}

/** Nhãn đọc được của một ô: nhân viên · ngày · loại ngày / tên ngày lễ · ca + giờ + công · nguồn lịch. */
export function describeRosterCell(row: TaRosterRow, day: TaRosterDay, today?: string): string {
  return `${row.employeeName} (${row.employeeCode}) · ${describeResolvedDay(toResolvedDay(row, day), today)}`;
}

/** Tooltip của dấu "đổi ca" ở góc ô: "Đổi ca theo ngày · Nhập Excel · lý do: Hỗ trợ kho". */
export function describeRosterOverride(day: Pick<TaRosterDay, 'overrideSource' | 'overrideReason'>): string {
  return ['Đổi ca theo ngày', overrideSourceLabel(day.overrideSource), day.overrideReason ? `lý do: ${day.overrideReason}` : 'không ghi lý do']
    .filter(Boolean)
    .join(' · ');
}

export interface RosterRowTotals {
  /** Số ngày thường có ca (có quá trình công tác, đã gán lịch). */
  workDays: number;
  /** Tổng công chuẩn của các ngày thường đó. */
  cards: number;
  /** Số ngày lễ có ca được tính công lễ. */
  holidayDays: number;
  /** Công lễ của các ngày đó. */
  holidayCards: number;
}

/**
 * Tổng theo dòng trong khoảng đang xem — cùng quy ước với `summarizeResolvedDays` của "Lịch nhân viên".
 * Công lễ (PO chốt 2026-12-05): ngày lễ mà ca xếp cho ngày đó có định nghĩa giờ công / ngày công thì vẫn tính công;
 * ngày lễ rơi vào ngày nghỉ theo lịch thì không có công lễ.
 */
export function rosterRowTotals(days: readonly TaRosterDay[]): RosterRowTotals {
  let workDays = 0;
  let cards = 0;
  let holidayDays = 0;
  let holidayCards = 0;
  for (const d of days) {
    const kind = rosterCellKind(d);
    if (kind === 'Work') {
      workDays++;
      cards += Number(d.shiftCardCount ?? 0);
    } else if (kind === 'Holiday') {
      const holiday = holidayShiftCards(d);
      if (holiday == null) continue;
      holidayDays++;
      holidayCards += holiday;
    }
  }
  return { workDays, cards: Math.round(cards * 100) / 100, holidayDays, holidayCards: Math.round(holidayCards * 100) / 100 };
}

/** Số ngày có ca (gồm ngày lễ có ca) và tổng công (gồm công lễ) để hiển thị. */
export const rosterTotalDays = (t: RosterRowTotals): number => t.workDays + t.holidayDays;
export const rosterTotalCards = (t: RosterRowTotals): number => Math.round((t.cards + t.holidayCards) * 100) / 100;

/** "22 ngày · 22 công" — có công lễ thì thêm " · lễ 1". */
export const formatRosterTotals = (t: RosterRowTotals): string =>
  `${formatNumberVi(rosterTotalDays(t))} ngày · ${formatNumberVi(rosterTotalCards(t))} công` +
  (t.holidayDays > 0 ? ` · lễ ${formatNumberVi(t.holidayCards)}` : '');

/** Dòng giải thích cho tooltip cột Tổng. */
export const describeRosterTotals = (t: RosterRowTotals): string =>
  t.holidayDays > 0
    ? `Trong đó công lễ: ${formatNumberVi(t.holidayCards)} công (${formatNumberVi(t.holidayDays)} ngày lễ có ca)`
    : 'Ngày lễ có ca vẫn được tính công (công lễ)';

// ------------------------------------------------------------------ Cột ngày & chú giải

export interface RosterColumn {
  /** "yyyy-MM-dd". */
  date: string;
  isoDayOfWeek: number;
  weekdayShort: string;
  /** "01/12". */
  dayMonth: string;
  dayNumber: number;
  isWeekend: boolean;
  isToday: boolean;
  /** Có ít nhất một nhân viên trên trang nghỉ lễ ngày này. */
  isHoliday: boolean;
  holidayNames: string[];
  /** Ngày lễ không áp dụng cho mọi nhân viên trên trang (lịch nghỉ lễ khác nhau giữa các pháp nhân). */
  holidayPartial: boolean;
  /** Tooltip / nhãn đọc được của tiêu đề cột. */
  title: string;
}

/**
 * Cột ngày của lưới. Có dữ liệu thì lấy ngày từ dòng đầu (trong lúc tải kỳ mới lưới còn giữ dữ liệu kỳ cũ);
 * chưa có dữ liệu (khung xương / trống) thì dựng theo khoảng đang chọn.
 */
export function buildRosterColumns(range: RosterRange, rows: readonly TaRosterRow[], today: string): RosterColumn[] {
  const dates = rows.length && rows[0].days.length ? rows[0].days.map((d) => dateOnly(d.workDate)) : rosterDates(range.from, range.to);
  return dates.map((date, index) => {
    const iso = isoDayOfWeek(date);
    const names: string[] = [];
    let holidayRows = 0;
    let employedRows = 0;
    for (const row of rows) {
      const d = row.days[index];
      if (!d || !d.hasEmployment) continue;
      employedRows++;
      if (d.dayType !== 'Holiday') continue;
      holidayRows++;
      if (d.holidayName && !names.includes(d.holidayName)) names.push(d.holidayName);
    }
    const isHoliday = holidayRows > 0;
    const holidayPartial = isHoliday && holidayRows < employedRows;
    const isToday = date === today;
    const weekday = ISO_WEEKDAYS[iso - 1];
    const title = [
      `${weekday?.long ?? ''}, ${formatDateVi(date)}${isToday ? ' (hôm nay)' : ''}`,
      isHoliday ? `Ngày lễ${names.length ? `: ${names.join(', ')}` : ''}${holidayPartial ? ' (một số nhân viên)' : ''}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    return {
      date,
      isoDayOfWeek: iso,
      weekdayShort: weekday?.short ?? '',
      dayMonth: ddMM(date),
      dayNumber: Number(date.slice(8, 10)),
      isWeekend: iso >= 6,
      isToday,
      isHoliday,
      holidayNames: names,
      holidayPartial,
      title,
    };
  });
}

/**
 * Nhãn rút gọn của mã ca cho ô hẹp (chế độ Tháng, cột ~44px): mã ≤ `max` ký tự giữ nguyên; mã nhiều đoạn
 * (ngăn bởi `_` `-` `.` khoảng trắng) lấy 2 ký tự đầu của đoạn 1 + chữ đầu (kèm số cuối) của mỗi đoạn sau.
 * Vd. GV_CA_NGAY → GVCN, GV_TOI → GVT, HC_SANG → HCS, HC_T7 → HCT7, BAO_VE_24 → BAV24.
 * Cắt chuỗi thẳng ("GV_…") làm các mã chung tiền tố trông giống hệt nhau. Mã đầy đủ luôn có ở tooltip và chú giải.
 */
export function shortShiftLabel(code: string | null | undefined, max = 5): string {
  const trimmed = (code ?? '').trim();
  if (trimmed.length <= max) return trimmed;
  const segments = trimmed.split(/[_\-.\s]+/).filter(Boolean);
  if (segments.length < 2) return trimmed.slice(0, max);
  const [first, ...rest] = segments;
  const label =
    first.slice(0, 2) +
    rest.map((seg) => (/^\d+$/.test(seg) ? seg : seg[0] + (seg.match(/\d+$/)?.[0] ?? ''))).join('');
  return label.slice(0, max).toUpperCase();
}

export interface RosterLegendShift {
  code: string;
  name: string;
  /** "08:00 – 17:30" / "22:00 – 06:00 (+1)"; trống khi ca không có mốc giờ. */
  range: string;
  /** "HC — Hành chính — 08:00 – 17:30". */
  text: string;
}

/** Các ca xuất hiện trên trang hiện tại (mỗi mã một dòng chú giải, xếp theo mã). */
export function collectRosterShifts(rows: readonly TaRosterRow[]): RosterLegendShift[] {
  const byCode = new Map<string, RosterLegendShift>();
  for (const row of rows) {
    for (const d of row.days) {
      if (!d.shiftCode || !d.hasEmployment || d.source === 'None' || byCode.has(d.shiftCode)) continue;
      const range = formatOffsetRange(d.startOffsetMinutes, d.endOffsetMinutes);
      const name = d.shiftName ?? '';
      byCode.set(d.shiftCode, { code: d.shiftCode, name, range, text: [d.shiftCode, name, range].filter(Boolean).join(' — ') });
    }
  }
  return [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code, 'vi'));
}

// ------------------------------------------------------------------ Tooltip kiểu Excel (đồng bộ với DataGrid dùng chung)
//
// DataGrid (`components/common/datagrid/BaseDataGrid.tsx`) đánh chữ cột A, B, C…, số dòng 1, 2, 3… và đặt tooltip:
//   tiêu đề cột:  "B: Tên cột" ⏎ "Chỉ xem" ⏎ gợi ý thao tác
//   ô dữ liệu:    "B3: Tên cột" ⏎ "Giá trị: …" ⏎ gợi ý thao tác
// Lưới phân ca là bảng riêng (cột ngày động, cột dính) nên dựng lại cùng định dạng ở đây, dùng chung `getColumnLetter`.

/** Chữ cột: A = nhân viên, B… = từng ngày, cột cuối = tổng. */
export const ROSTER_EMPLOYEE_LETTER = getColumnLetter(0);
export const rosterDayLetter = (dayIndex: number): string => getColumnLetter(dayIndex + 1);
export const rosterTotalLetter = (dayCount: number): string => getColumnLetter(dayCount + 1);

type TooltipLine = string | null | undefined | false;

/** Tooltip tiêu đề cột: "D: Thứ 4, 09/12/2026" ⏎ dòng phụ ⏎ "Chỉ xem" ⏎ gợi ý. */
export function excelHeaderTooltip(letter: string, title: string, lines: TooltipLine[] = [], hint?: TooltipLine): string {
  return [`${letter}: ${title}`, ...lines, 'Chỉ xem', hint].filter(Boolean).join('\n');
}

/** Tooltip ô: "D3: Thứ 4, 09/12/2026" ⏎ "Giá trị: …" ⏎ dòng phụ ⏎ gợi ý. */
export function excelCellTooltip(address: string, headerTitle: string, value: TooltipLine, lines: TooltipLine[] = [], hint?: TooltipLine): string {
  return [`${address}: ${headerTitle}`, value ? `Giá trị: ${value}` : null, ...lines, hint].filter(Boolean).join('\n');
}

/** Giá trị hiển thị của một ô ngày: "VP_EDU — Văn phòng · 08:30 – 17:30 · 1 công" / "Nghỉ" / "Chưa gán lịch". */
export function rosterCellValue(day: TaRosterDay): string {
  const kind = rosterCellKind(day);
  if (kind === 'NotEmployed') return 'Chưa có hợp đồng trong ngày này';
  if (kind === 'Unassigned') return 'Chưa gán lịch';
  if (!day.shiftCode) return day.dailyPatternCode ? `Nghỉ (${day.dailyPatternCode})` : 'Nghỉ';
  const range = formatOffsetRange(day.startOffsetMinutes, day.endOffsetMinutes);
  return [
    day.shiftName ? `${day.shiftCode} — ${day.shiftName}` : day.shiftCode,
    range,
    day.shiftCardCount != null ? `${formatNumberVi(day.shiftCardCount)} công` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Tooltip của ô ngày theo định dạng Excel của DataGrid, kèm ngày lễ / làm bù / nguồn lịch / đổi ca. */
export function rosterDayCellTooltip(address: string, headerTitle: string, day: TaRosterDay): string {
  const kind = rosterCellKind(day);
  const scheduled = kind !== 'NotEmployed' && kind !== 'Unassigned';
  return excelCellTooltip(
    address,
    headerTitle,
    rosterCellValue(day),
    [
      kind === 'Holiday' && `Ngày lễ${day.holidayName ? `: ${day.holidayName}` : ''}`,
      scheduled && day.isCompensatoryWorkingDay && 'Ngày làm bù',
      scheduled && (day.source === 'DailyOverride' ? describeRosterOverride(day) : `Nguồn lịch: ${RESOLVED_SOURCE_LABELS[day.source]?.long ?? day.source}`),
    ],
    'Bấm để xem chi tiết'
  );
}
