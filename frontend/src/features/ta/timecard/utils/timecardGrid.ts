/**
 * Logic thuần của lưới bảng công (mỗi dòng một nhân viên, mỗi cột một ngày, cuối dòng là các cột tổng):
 * tháng đang xem, cột ngày, phân loại ô + ký hiệu trong ô, tooltip kiểu Excel, định nghĩa các cột tổng.
 * Không phụ thuộc React — kiểm thử ở `__tests__/timecardGrid.test.ts`.
 */
import { getColumnLetter } from '@/components/common/datagrid/excelUtils';
import { ISO_WEEKDAYS, addDays, currentMonth, dateOnly, excelCellTooltip, formatDateVi, formatNumberVi, inclusiveDayCount, isoDayOfWeek, monthRange } from '../../shared';
import type { TaTimecardGridDay, TaTimecardGridRow } from '../types';
import { calculationStatusMeta, formatLogTime, formatMinutes } from './timecard';

// ------------------------------------------------------------------ Tháng đang xem

/** Tháng trên URL (`month` = "yyyy-MM"): sai định dạng / không tồn tại → tháng hiện tại. */
export function normalizeTimecardMonth(raw: string | null | undefined, today = new Date()): string {
  return raw && monthRange(raw) ? raw : currentMonth(today);
}

export interface TimecardRange {
  from: string;
  to: string;
}

// ------------------------------------------------------------------ Cột ngày

export interface TimecardColumn {
  /** "yyyy-MM-dd". */
  date: string;
  weekdayShort: string;
  dayNumber: number;
  isWeekend: boolean;
  isToday: boolean;
  /** Có ít nhất một nhân viên trên trang nghỉ lễ ngày này. */
  isHoliday: boolean;
  holidayNames: string[];
  /** Tooltip / nhãn đọc được của tiêu đề cột: "Thứ 5, 24/12/2026 · Ngày lễ: …". */
  title: string;
}

/** Cột ngày dựng theo KHOẢNG đang xem (không theo dữ liệu: nhân viên chưa tính công không có ngày nào). */
export function buildTimecardColumns(range: TimecardRange, rows: readonly TaTimecardGridRow[], today: string): TimecardColumn[] {
  const holidays = new Map<string, string[]>();
  for (const row of rows) {
    for (const d of row.days) {
      if (d.dayType !== 'Holiday') continue;
      const key = dateOnly(d.workDate);
      const names = holidays.get(key) ?? [];
      if (d.holidayName && !names.includes(d.holidayName)) names.push(d.holidayName);
      holidays.set(key, names);
    }
  }
  return Array.from({ length: inclusiveDayCount(range.from, range.to) }, (_, i) => {
    const date = addDays(range.from, i);
    const iso = isoDayOfWeek(date);
    const weekday = ISO_WEEKDAYS[iso - 1];
    const names = holidays.get(date);
    const isToday = date === today;
    const title = [
      `${weekday?.long ?? ''}, ${formatDateVi(date)}${isToday ? ' (hôm nay)' : ''}`,
      names ? `Ngày lễ${names.length ? `: ${names.join(', ')}` : ''}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    return {
      date,
      weekdayShort: weekday?.short ?? '',
      dayNumber: Number(date.slice(8, 10)),
      isWeekend: iso >= 6,
      isToday,
      isHoliday: Boolean(names),
      holidayNames: names ?? [],
      title,
    };
  });
}

/** Các ngày đã tính của một dòng, tra theo "yyyy-MM-dd". */
export function indexTimecardDays(days: readonly TaTimecardGridDay[]): Map<string, TaTimecardGridDay> {
  return new Map(days.map((d) => [dateOnly(d.workDate), d]));
}

// ------------------------------------------------------------------ Ô ngày

/**
 * Loại ô (thứ tự ưu tiên từ trên xuống): chưa tính → có trạng thái cần xử lý → công lễ → có công làm (miễn chấm công thì
 * là loại riêng) → công tác → nghỉ phép → vắng → ngày lễ không có công lễ → nghỉ.
 * "Miễn chấm công" (`Exempt`, T13) KHÔNG phải vấn đề cần xử lý: nhân viên được tính đủ giờ, đủ công mà không cần log. Engine
 * gắn trạng thái này cho mọi ngày có ca của người được miễn, kể cả ngày lễ / ngày không bắt buộc (không có công làm) — những
 * ngày đó hiện như ngày lễ / nghỉ bình thường, trạng thái vẫn có trong tooltip và ngăn chi tiết.
 */
export type TimecardCellKind = 'NotCalculated' | 'Issue' | 'Exempt' | 'Holiday' | 'Work' | 'Mission' | 'Leave' | 'Absent' | 'Off';

export function timecardCellKind(day: TaTimecardGridDay | undefined): TimecardCellKind {
  if (!day) return 'NotCalculated';
  const exempt = day.calculationStatus === 'Exempt';
  if (day.calculationStatus && !exempt) return 'Issue';
  if (day.holidayCardCount > 0) return 'Holiday';
  if (day.workingCardCount > 0) return exempt ? 'Exempt' : 'Work';
  if (day.missionCardCount > 0) return 'Mission';
  if (day.leavePaidCardCount > 0 || day.leaveUnpaidCardCount > 0 || day.leaveSocialInsuranceCardCount > 0) return 'Leave';
  if (day.absentCardCount > 0) return 'Absent';
  return day.dayType === 'Holiday' ? 'Holiday' : 'Off';
}

/** Ký hiệu của trạng thái cần xử lý trong ô hẹp; mã server mới chưa biết → "!". */
export const TIMECARD_ISSUE_CODES: Readonly<Record<string, string>> = {
  MissingIn: 'TV',
  MissingOut: 'TR',
  NeedsExplanation: 'GT',
  NoSchedule: '?',
  InvalidPeriodBalance: '≠',
};

/**
 * Chữ trong ô (cột ngày chỉ rộng ~40px): ngày có công hiện SỐ CÔNG ĐƯỢC HƯỞNG ("1", "0,5"); còn lại hiện ký hiệu —
 * L lễ · CT công tác · P phép · KL không lương · BH bảo hiểm · V vắng · – nghỉ · TV / TR / GT / ? / ≠ / ! cần xử lý.
 */
export function timecardCellCode(day: TaTimecardGridDay | undefined): string {
  switch (timecardCellKind(day)) {
    case 'NotCalculated':
      return '';
    case 'Issue':
      return TIMECARD_ISSUE_CODES[day!.calculationStatus ?? ''] ?? '!';
    case 'Exempt':
    case 'Work':
      return formatNumberVi(day!.recognizedCardCount);
    case 'Holiday':
      return 'L';
    case 'Mission':
      return 'CT';
    case 'Leave':
      return day!.leavePaidCardCount > 0 ? 'P' : day!.leaveSocialInsuranceCardCount > 0 ? 'BH' : 'KL';
    case 'Absent':
      return 'V';
    default:
      return '–';
  }
}

/** Giá trị của ô cho tooltip: "Công hưởng 1 · làm 0,5 · phép 0,5 · trễ 0:12 · OT 1:30" — chỉ nêu phần khác 0. */
export function timecardCellValue(day: TaTimecardGridDay | undefined): string {
  if (!day) return 'Chưa tính công';
  const card = (label: string, value: number) => (value ? `${label} ${formatNumberVi(value)}` : null);
  const minutes = (label: string, value: number) => (value ? `${label} ${formatMinutes(value)}` : null);
  return [
    `Công hưởng ${formatNumberVi(day.recognizedCardCount)}`,
    card('làm', day.workingCardCount),
    card('công lễ', day.holidayCardCount),
    card('phép', day.leavePaidCardCount),
    card('không lương', day.leaveUnpaidCardCount),
    card('BHXH', day.leaveSocialInsuranceCardCount),
    card('công tác', day.missionCardCount),
    card('vắng', day.absentCardCount),
    minutes('trễ', day.lateMinutes),
    minutes('sớm', day.earlyMinutes),
    minutes('OT', day.otMinutes),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Các cờ cảnh báo đi kèm một ngày (ngoài trạng thái tính công). */
export const timecardDayFlags = (day: Pick<TaTimecardGridDay, 'hasOverlapConflict' | 'hasOutOfZoneLog'>): string[] =>
  [day.hasOverlapConflict && 'Có dữ liệu chồng giờ', day.hasOutOfZoneLog && 'Có log ngoài vị trí chấm công'].filter((x): x is string => Boolean(x));

/** Tooltip của ô ngày theo định dạng Excel của DataGrid: "C3: Thứ 4, 02/12/2026" ⏎ "Giá trị: …" ⏎ ca, giờ vào / ra ⏎ trạng thái… */
export function timecardDayCellTooltip(address: string, headerTitle: string, day: TaTimecardGridDay | undefined): string {
  if (!day) return excelCellTooltip(address, headerTitle, timecardCellValue(day), [], 'Bấm để xem chi tiết');
  const firstIn = formatLogTime(day.firstIn, day.workDate);
  const lastOut = formatLogTime(day.lastOut, day.workDate);
  return excelCellTooltip(
    address,
    headerTitle,
    timecardCellValue(day),
    [
      [day.shiftName && `Ca ${day.shiftName}`, firstIn && `vào ${firstIn}`, lastOut && `ra ${lastOut}`].filter(Boolean).join(' · '),
      day.dayType === 'Holiday' && `Ngày lễ${day.holidayName ? `: ${day.holidayName}` : ''}`,
      `Trạng thái: ${calculationStatusMeta(day.calculationStatus).label}`,
      ...timecardDayFlags(day),
      day.hasOverride && 'Có giá trị sửa tay',
    ],
    'Bấm để xem chi tiết'
  );
}

/** Nhãn đọc được của một ô cho trình đọc màn hình: nhân viên · ngày · giá trị · trạng thái. */
export function describeTimecardCell(row: Pick<TaTimecardGridRow, 'employeeName' | 'employeeCode'>, columnTitle: string, day: TaTimecardGridDay | undefined): string {
  return [
    `${row.employeeName ?? ''} (${row.employeeCode})`,
    columnTitle,
    timecardCellValue(day),
    day?.calculationStatus ? calculationStatusMeta(day.calculationStatus).label : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

// ------------------------------------------------------------------ Chữ cột kiểu Excel

/** A = nhân viên, B… = từng ngày, tiếp theo là các cột tổng. */
export const TIMECARD_EMPLOYEE_LETTER = getColumnLetter(0);
export const timecardDayLetter = (dayIndex: number): string => getColumnLetter(dayIndex + 1);
export const timecardTotalLetter = (dayCount: number, totalIndex: number): string => getColumnLetter(dayCount + 1 + totalIndex);

// ------------------------------------------------------------------ Các cột tổng theo nhân viên

export interface TimecardTotalColumn {
  key: string;
  /** Tiêu đề ngắn trên lưới. */
  header: string;
  /** Tên đầy đủ cho tooltip. */
  title: string;
  /** Dòng giải thích trong tooltip tiêu đề. */
  hint: string;
  /** Giá trị hiển thị; 0 để trống cho dễ đọc (trừ công được hưởng). */
  format: (row: TaTimecardGridRow) => string;
  /** Lớp màu chữ khi có giá trị (đủ cặp `dark:`); bỏ trống = màu chữ mặc định. */
  tone?: string;
}

const cards = (value: number) => (value ? formatNumberVi(value) : '');
const minutes = (value: number) => (value ? formatMinutes(value) : '');

/**
 * Thứ tự cột tổng. Công lễ ("Lễ") có CỘT RIÊNG và đồng thời đã nằm trong "Công hưởng" (Q-HOL-3, mặc định đã áp dụng);
 * "Công hưởng" đứng cuối và dính bên phải lưới. OT = tổng 10 mức OT.
 */
export const TIMECARD_TOTAL_COLUMNS: readonly TimecardTotalColumn[] = [
  { key: 'working', header: 'Làm', title: 'Công làm việc', hint: 'Tổng công tính từ giờ làm thực tế', format: (r) => cards(r.totalWorkingCardCount) },
  {
    key: 'holiday',
    header: 'Lễ',
    title: 'Công lễ',
    hint: 'Ngày lễ có ca vẫn tính công — đã nằm trong Công hưởng',
    format: (r) => cards(r.totalHolidayCardCount),
    tone: 'text-rose-600 dark:text-rose-300',
  },
  { key: 'paidLeave', header: 'Phép', title: 'Nghỉ phép có lương', hint: 'Công nghỉ có lương — đã nằm trong Công hưởng', format: (r) => cards(r.totalLeavePaidCardCount) },
  { key: 'unpaidLeave', header: 'KL', title: 'Nghỉ không lương', hint: 'Không tính vào Công hưởng', format: (r) => cards(r.totalLeaveUnpaidCardCount) },
  { key: 'siLeave', header: 'BH', title: 'Nghỉ hưởng BHXH', hint: 'Không tính vào Công hưởng', format: (r) => cards(r.totalLeaveSocialInsuranceCardCount) },
  { key: 'mission', header: 'CT', title: 'Công tác', hint: 'Công đi công tác — đã nằm trong Công hưởng', format: (r) => cards(r.totalMissionCardCount) },
  {
    key: 'absent',
    header: 'Vắng',
    title: 'Vắng không phép',
    hint: 'Công vắng trong giờ bắt buộc',
    format: (r) => cards(r.totalAbsentCardCount),
    tone: 'text-rose-600 dark:text-rose-300',
  },
  {
    key: 'lateEarly',
    header: 'Trễ/sớm',
    title: 'Đi trễ + về sớm',
    hint: 'Tổng thời gian trễ và sớm sau khi trừ mức cho phép (giờ:phút)',
    format: (r) => minutes(r.totalLateMinutes + r.totalEarlyMinutes),
    tone: 'text-amber-700 dark:text-amber-300',
  },
  {
    key: 'ot',
    header: 'OT',
    title: 'Tăng ca',
    hint: 'Tổng 10 mức OT được duyệt (giờ:phút), không gồm OT nghỉ bù',
    format: (r) => minutes(r.totalOtMinutes),
    tone: 'text-sky-700 dark:text-sky-300',
  },
  {
    key: 'recognized',
    header: 'Công',
    title: 'Công được hưởng',
    hint: 'Công làm + phép có lương + công tác + công lễ',
    format: (r) => formatNumberVi(r.totalRecognizedCardCount),
  },
];
