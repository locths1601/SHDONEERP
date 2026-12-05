import { z } from 'zod';
import { MAX_OFFSET_MINUTES, MINUTES_PER_DAY, parseTimeOfDay } from '../../shared';
import type { TaShift, TaShiftSimulationRequest } from '../types';

/**
 * Form giả lập ca: giá trị form có cùng hình dạng với thân yêu cầu (`TaShiftSimulationRequest`, giờ = phút kể từ 00:00
 * của ngày công), nên lỗi của zod và lỗi theo trường của máy chủ dùng chung một tên trường.
 * Quy tắc kiểm tra chép từ `TaShiftSimulationService.Validate` (backend, Task 3) — sửa một bên thì sửa cả hai.
 */

export const SIM_LIMITS = { punches: 10, leaves: 3, missions: 2, ots: 3 } as const;
const MAX_OT_HOURS = 24;

const pad2 = (n: number) => String(n).padStart(2, '0');

/** "06:10" + hôm sau → 1810. Giờ sai định dạng → NaN (để bộ kiểm tra báo lỗi dưới ô). */
export function toMinutes(hhmm: string, nextDay: boolean): number {
  const m = parseTimeOfDay(hhmm);
  if (m === null) return Number.NaN;
  return m + (nextDay ? MINUTES_PER_DAY : 0);
}

/** 1810 → { '06:10', hôm sau }. */
export function fromMinutes(m: number): { hhmm: string; nextDay: boolean } {
  const total = Math.max(0, Math.trunc(m));
  const nextDay = total >= MINUTES_PER_DAY;
  const inDay = total % MINUTES_PER_DAY;
  return { hhmm: `${pad2(Math.floor(inDay / 60))}:${pad2(inDay % 60)}`, nextDay };
}

/** Thời lượng gọn của kết quả giả lập: 0 → "0"; 12 → "12'"; 120 → "2h"; 135 → "2h15". */
export function formatSimMinutes(minutes: number | null | undefined): string {
  const total = Math.max(0, Math.trunc(minutes ?? 0));
  if (total === 0) return '0';
  if (total < 60) return `${total}'`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h}h` : `${h}h${pad2(m)}`;
}

const minute = z
  .number({ invalid_type_error: 'Giờ không hợp lệ.' })
  .int('Giờ không hợp lệ.')
  .min(0, 'Giờ không hợp lệ.')
  .max(MAX_OFFSET_MINUTES, 'Giờ phải trong 48 giờ kể từ đầu ngày công.');
const optionalMinute = minute.nullable();
const session = z.enum(['AM', 'PM'], { errorMap: () => ({ message: 'Chọn buổi sáng hoặc chiều.' }) }).nullable();
const otHours = z
  .number({ invalid_type_error: 'Số giờ không hợp lệ.' })
  .min(0, 'Số giờ không được âm.')
  .max(MAX_OT_HOURS, `Tối đa ${MAX_OT_HOURS} giờ.`)
  .nullable();
/** Trần phút trễ / sớm (một ngày) — khớp TaShiftSimulation.MaxLateEarlyMinutes của máy chủ. */
const MAX_LATE_EARLY_MINUTES = 1440;
const nonNegativeMinutes = z
  .number({ invalid_type_error: 'Số phút không hợp lệ.' })
  .int('Số phút phải là số nguyên.')
  .min(0, 'Số phút không được âm.')
  .max(MAX_LATE_EARLY_MINUTES, `Tối đa ${MAX_LATE_EARLY_MINUTES} phút.`);

/** Khoảng giờ bắt buộc: thiếu đầu nào báo ở đầu đó; bắt đầu ≥ kết thúc báo ở giờ kết thúc (giống máy chủ). */
const requireRange = (
  v: { startMinute: number | null; endMinute: number | null },
  ctx: z.RefinementCtx
) => {
  if (v.startMinute === null) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['startMinute'], message: 'Nhập giờ bắt đầu.' });
  if (v.endMinute === null) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endMinute'], message: 'Nhập giờ kết thúc.' });
  if (v.startMinute !== null && v.endMinute !== null && v.startMinute >= v.endMinute)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endMinute'], message: 'Giờ kết thúc phải sau giờ bắt đầu.' });
};

const leave = z
  .object({
    leaveTypeId: z.string().min(1, 'Chọn loại nghỉ.'),
    unit: z.enum(['Day', 'HalfDay', 'Hour'], { errorMap: () => ({ message: 'Chọn đơn vị nghỉ.' }) }),
    halfDaySession: session,
    startMinute: optionalMinute,
    endMinute: optionalMinute,
  })
  .superRefine((v, ctx) => {
    if (v.unit === 'HalfDay' && v.halfDaySession === null)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['halfDaySession'], message: 'Nghỉ nửa ngày cần chọn buổi.' });
    if (v.unit === 'Hour') requireRange(v, ctx);
  });

const mission = z
  .object({
    unit: z.enum(['Hour', 'HalfDay', 'Day', 'MultiDay'], { errorMap: () => ({ message: 'Chọn đơn vị công tác.' }) }),
    halfDaySession: session,
    startMinute: optionalMinute,
    endMinute: optionalMinute,
  })
  .superRefine((v, ctx) => {
    if (v.unit === 'Hour' || v.unit === 'HalfDay') requireRange(v, ctx);
  });

const ot = z
  .object({
    mode: z.enum(['TimeRange', 'ByHour'], { errorMap: () => ({ message: 'Chọn cách khai OT.' }) }),
    startMinute: optionalMinute,
    endMinute: optionalMinute,
    beforeHours: otHours,
    centerHours: otHours,
    afterHours: otHours,
    compensation: z.enum(['Pay', 'CompOff'], { errorMap: () => ({ message: 'Chọn hình thức bù.' }) }),
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'TimeRange') requireRange(v, ctx);
    else if (![v.beforeHours, v.centerHours, v.afterHours].some((h) => (h ?? 0) > 0))
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [], message: 'Nhập ít nhất một số giờ OT lớn hơn 0.' });
  });

export const simulationSchema = z.object({
  legalEntityId: z.string().min(1, 'Chọn pháp nhân.'),
  dayKind: z.enum(['Required', 'Optional', 'Holiday'], { errorMap: () => ({ message: 'Chọn loại ngày.' }) }),
  punches: z
    .array(z.object({ minute, outOfZone: z.boolean() }))
    .max(SIM_LIMITS.punches, `Tối đa ${SIM_LIMITS.punches} lần chấm.`),
  leaves: z.array(leave).max(SIM_LIMITS.leaves, `Tối đa ${SIM_LIMITS.leaves} dòng nghỉ.`),
  missions: z.array(mission).max(SIM_LIMITS.missions, `Tối đa ${SIM_LIMITS.missions} dòng công tác.`),
  ots: z.array(ot).max(SIM_LIMITS.ots, `Tối đa ${SIM_LIMITS.ots} dòng OT.`),
  lateEarly: z.object({ lateInMinutes: nonNegativeMinutes, earlyOutMinutes: nonNegativeMinutes }).nullable(),
});

export type SimulationFormValues = z.infer<typeof simulationSchema>;

/** Mốc đầu / cuối của ca: giờ ca đã lưu, thiếu thì lấy mốc sớm nhất / muộn nhất của các khoảng. */
const shiftSpan = (shift: TaShift): { start: number; end: number } | null => {
  if (shift.startOffsetMinutes != null && shift.endOffsetMinutes != null)
    return { start: shift.startOffsetMinutes, end: shift.endOffsetMinutes };
  if (!shift.periods.length) return null;
  return {
    start: Math.min(...shift.periods.map((p) => p.startOffsetMinutes)),
    end: Math.max(...shift.periods.map((p) => p.endOffsetMinutes)),
  };
};

/** Mặc định: một cặp vào / ra đúng giờ ca, ngày làm bắt buộc, chưa có đơn nào. */
export function defaultSimulationValues(shift: TaShift, legalEntityId: string): TaShiftSimulationRequest {
  const span = shiftSpan(shift);
  return {
    legalEntityId,
    dayKind: 'Required',
    punches: span
      ? [
          { minute: span.start, outOfZone: false },
          { minute: span.end, outOfZone: false },
        ]
      : [],
    leaves: [],
    missions: [],
    ots: [],
    lateEarly: { lateInMinutes: 0, earlyOutMinutes: 0 },
  };
}

/** Giá trị form → thân yêu cầu: đơn trễ / sớm 0 phút cả hai thì coi như không có đơn. */
export function toSimulationRequest(values: TaShiftSimulationRequest): TaShiftSimulationRequest {
  const le = values.lateEarly;
  return {
    ...values,
    lateEarly: le && (le.lateInMinutes > 0 || le.earlyOutMinutes > 0) ? { ...le } : null,
  };
}

/** Đường dẫn trường của máy chủ (`punches[1].minute`) → tên trường của react-hook-form (`punches.1.minute`). */
export function serverFieldPath(path: string): string {
  return path.replace(/\[(\d+)\]/g, '.$1');
}
