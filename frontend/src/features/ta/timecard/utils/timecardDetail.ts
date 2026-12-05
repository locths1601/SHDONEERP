/**
 * Logic thuần của ngăn chi tiết ngày công: các dòng "chỉ số — giá trị hiệu lực — giá trị bộ tính công — sửa tay",
 * cặp giờ vào / ra, định dạng ngày giờ. Kiểm thử ở `__tests__/timecardDetail.test.ts`.
 */
import { formatNumberVi } from '../../shared';
import type { TaTimecardDayDetail, TaTimecardDayOverride } from '../types';
import { formatLogTime, formatMinutes } from './timecard';

type DetailUnit = 'card' | 'minutes';

interface DetailField {
  /** Tên trường phía server (PascalCase) — cũng là `fieldName` của dòng sửa tay. */
  field: string;
  label: string;
  unit: DetailUnit;
  /** Luôn hiện dù bằng 0 (các chỉ số chính); còn lại chỉ hiện khi khác 0 hoặc đang sửa tay. */
  always?: boolean;
}

const OT_LEVELS: DetailField[] = Array.from({ length: 10 }, (_, i) => ({ field: `Ot${i + 1}Minutes`, label: `OT mức ${i + 1}`, unit: 'minutes' as const }));

/** Thứ tự hiển thị: công trước, phút sau. "TotalOtMinutes" là tổng 10 mức OT (không sửa tay trực tiếp được). */
export const TIMECARD_DETAIL_FIELDS: readonly DetailField[] = [
  { field: 'RecognizedCardCount', label: 'Công được hưởng', unit: 'card', always: true },
  { field: 'WorkingCardCount', label: 'Công làm việc', unit: 'card', always: true },
  { field: 'HolidayCardCount', label: 'Công lễ', unit: 'card' },
  { field: 'LeavePaidCardCount', label: 'Công nghỉ có lương', unit: 'card' },
  { field: 'LeaveUnpaidCardCount', label: 'Công nghỉ không lương', unit: 'card' },
  { field: 'LeaveSocialInsuranceCardCount', label: 'Công nghỉ BHXH', unit: 'card' },
  { field: 'MissionCardCount', label: 'Công công tác', unit: 'card' },
  { field: 'AbsentCardCount', label: 'Công vắng', unit: 'card' },
  { field: 'WorkingMinutes', label: 'Giờ làm', unit: 'minutes', always: true },
  { field: 'NonOtMinutes', label: 'Giờ làm trong ca', unit: 'minutes' },
  { field: 'CalculatedLateMinutes', label: 'Đi trễ (tính công)', unit: 'minutes', always: true },
  { field: 'CalculatedEarlyMinutes', label: 'Về sớm (tính công)', unit: 'minutes', always: true },
  { field: 'TotalOtMinutes', label: 'Tổng OT (10 mức)', unit: 'minutes', always: true },
  ...OT_LEVELS,
  { field: 'OtCompOffMinutes', label: 'OT nghỉ bù', unit: 'minutes' },
  { field: 'NightMinutes', label: 'Giờ đêm', unit: 'minutes' },
  { field: 'PaidLeaveMinutes', label: 'Nghỉ có lương', unit: 'minutes' },
  { field: 'UnpaidLeaveMinutes', label: 'Nghỉ không lương', unit: 'minutes' },
  { field: 'SocialInsuranceLeaveMinutes', label: 'Nghỉ BHXH', unit: 'minutes' },
  { field: 'MissionMinutes', label: 'Công tác', unit: 'minutes' },
  { field: 'AbsentMinutes', label: 'Vắng', unit: 'minutes' },
];

const camel = (field: string) => field.charAt(0).toLowerCase() + field.slice(1);

export interface TimecardDetailRow {
  field: string;
  label: string;
  /** Giá trị hiệu lực đã định dạng ("1", "0,5", "8:00"). */
  effective: string;
  /** Giá trị bộ tính công đã định dạng; '' khi bộ tính công chưa có trường này. */
  engine: string;
  /** Dòng sửa tay đang hiệu lực của trường này, nếu có. */
  override: TaTimecardDayOverride | null;
  /** Giá trị hiệu lực khác giá trị bộ tính công. */
  changed: boolean;
}

const format = (unit: DetailUnit, value: number | undefined): string =>
  value === undefined ? '' : unit === 'card' ? formatNumberVi(value) : formatMinutes(value);

/**
 * Các dòng của bảng chi tiết: giá trị hiệu lực (sửa tay nếu có, không thì bộ tính công) đặt cạnh giá trị bộ tính công.
 * Tổng OT của bộ tính công = tổng 10 mức OT của nó. Mặc định bỏ các chỉ số phụ bằng 0 ở cả hai cột; `includeAll` giữ đủ mọi
 * chỉ số (hộp thoại sửa tay cần cả chỉ số đang bằng 0, vd. thêm OT mức 1 cho ngày bộ tính công không ghi OT).
 */
export function buildTimecardDetailRows(
  detail: Pick<TaTimecardDayDetail, 'day' | 'effective' | 'overrides'>,
  options: { includeAll?: boolean } = {}
): TimecardDetailRow[] {
  const effective = detail.effective as unknown as Record<string, number | undefined>;
  const engine = detail.day as unknown as Record<string, number | undefined>;
  const overrides = new Map(detail.overrides.map((o) => [o.fieldName, o]));
  const engineValue = (field: string): number | undefined =>
    field === 'TotalOtMinutes' ? OT_LEVELS.reduce((sum, level) => sum + (engine[camel(level.field)] ?? 0), 0) : engine[camel(field)];

  return TIMECARD_DETAIL_FIELDS.flatMap((f) => {
    const effectiveValue = effective[camel(f.field)] ?? 0;
    const rawEngine = engineValue(f.field);
    const override = overrides.get(f.field) ?? null;
    if (!options.includeAll && !f.always && !override && !effectiveValue && !rawEngine) return [];
    return [
      {
        field: f.field,
        label: f.label,
        effective: format(f.unit, effectiveValue),
        engine: format(f.unit, rawEngine),
        override,
        changed: rawEngine !== undefined && rawEngine !== effectiveValue,
      },
    ];
  });
}

export interface TimecardLogPair {
  /** "07:55" / "06:02 (+1)"; '' khi thiếu. */
  in: string;
  out: string;
}

/** Các cặp giờ vào / ra bộ tính công đã ghép (`logPairsJson`); JSON hỏng / trống → []. */
export function parseLogPairs(json: string | null | undefined, workDate: string): TimecardLogPair[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((p: { in?: string | null; out?: string | null }) => ({ in: formatLogTime(p?.in, workDate), out: formatLogTime(p?.out, workDate) }));
  } catch {
    return [];
  }
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Mốc thời gian UTC của server ("2026-12-05T02:00:00Z" hoặc thiếu "Z") → giờ địa phương "05/12/2026 09:00"; trống / sai → ''. */
export function formatUtcDateTimeVi(value: string | null | undefined): string {
  if (!value) return '';
  const d = new Date(/[zZ]|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}Z`);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
