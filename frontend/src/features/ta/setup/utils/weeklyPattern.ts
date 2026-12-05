import { ISO_WEEKDAYS, formatOffsetRange } from '../../shared';
import type { TaDailyPattern, TaWeeklyPattern } from '../types';

const WEEK_ID_FIELDS = ['monPatternId', 'tuePatternId', 'wedPatternId', 'thuPatternId', 'friPatternId', 'satPatternId', 'sunPatternId'] as const;
const WEEK_CODE_FIELDS = ['monPatternCode', 'tuePatternCode', 'wedPatternCode', 'thuPatternCode', 'friPatternCode', 'satPatternCode', 'sunPatternCode'] as const;

export interface WeeklyPatternDay {
  iso: number;
  short: string;
  long: string;
  code: string;
  /** true = ngày nghỉ, false = có ca, null = không xác định (mẫu ngày không có trong danh sách đang dùng). */
  isOff: boolean | null;
  /** "08:00 – 17:00" khi biết ca. */
  range: string;
  /** "Thứ 2: D_HC — 08:00 – 17:00" / "Chủ nhật: D_OFF — nghỉ". */
  title: string;
}

/** 7 ngày (T2 → CN) của một mẫu tuần, kèm thông tin nghỉ / giờ ca nếu tra được mẫu ngày. */
export function weeklyPatternDays(
  pattern: TaWeeklyPattern,
  dailyById?: ReadonlyMap<string, TaDailyPattern>
): WeeklyPatternDay[] {
  return ISO_WEEKDAYS.map((d, idx) => {
    const code = pattern[WEEK_CODE_FIELDS[idx]] ?? '';
    const daily = dailyById?.get(pattern[WEEK_ID_FIELDS[idx]]);
    const isOff = daily ? !daily.shiftId : null;
    const range = daily?.shiftId ? formatOffsetRange(daily.startOffsetMinutes, daily.endOffsetMinutes) : '';
    const detail = isOff === true ? 'nghỉ' : range || daily?.shiftName || '';
    return {
      iso: d.iso,
      short: d.short,
      long: d.long,
      code,
      isOff,
      range,
      title: `${d.long}: ${code || '—'}${detail ? ` — ${detail}` : ''}`,
    };
  });
}

/** Một dòng tóm tắt 7 ngày dùng cho tooltip: "T2 D_HC · T3 D_HC · … · CN D_OFF (nghỉ)". */
export function weeklyPatternSummary(pattern: TaWeeklyPattern, dailyById?: ReadonlyMap<string, TaDailyPattern>): string {
  return weeklyPatternDays(pattern, dailyById)
    .map((d) => `${d.short} ${d.code || '—'}${d.isOff === true ? ' (nghỉ)' : d.range ? ` (${d.range})` : ''}`)
    .join(' · ');
}
