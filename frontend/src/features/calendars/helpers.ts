import type {
  BusinessCalendarAssignmentDto,
  BusinessCalendarDto,
  BusinessCalendarHolidayDto,
  BusinessCalendarHourDto,
  CalendarScopeType,
  SaveBusinessCalendarRequest,
} from './types';

// ------------------------------------------------------------------ múi giờ

/** Múi giờ backend hỗ trợ (Windows id). Cả hai không đổi giờ mùa hè → offset cố định. */
export const TIMEZONES = [
  { value: 'SE Asia Standard Time', label: 'Giờ Việt Nam (UTC+7)', short: 'UTC+7', offsetMinutes: 7 * 60 },
  { value: 'Korea Standard Time', label: 'Giờ Hàn Quốc (UTC+9)', short: 'UTC+9', offsetMinutes: 9 * 60 },
] as const;
export const DEFAULT_TIMEZONE = TIMEZONES[0].value;

export const timeZoneMeta = (id?: string | null) => TIMEZONES.find((t) => t.value === id) ?? null;
export const timeZoneLabel = (id?: string | null) => timeZoneMeta(id)?.label ?? id ?? '—';
const offsetOf = (id?: string | null) => timeZoneMeta(id)?.offsetMinutes ?? TIMEZONES[0].offsetMinutes;

const pad = (n: number) => String(n).padStart(2, '0');

/** Giờ địa phương của lịch ("yyyy-MM-ddTHH:mm") → ISO UTC có hậu tố Z. null nếu chuỗi sai. */
export const localToUtcIso = (local: string, tzId?: string | null): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(local ?? '');
  if (!m) return null;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - offsetOf(tzId) * 60000;
  return new Date(ms).toISOString();
};

/** Mốc UTC từ API (có hoặc không hậu tố Z) → { text: dd/MM/yyyy HH:mm, weekday } theo múi giờ của lịch. */
export const formatInTimeZone = (utc?: string | null, tzId?: string | null) => {
  if (!utc) return { text: '—', weekday: '' };
  const raw = utc.trim();
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(raw);
  const d = new Date(hasZone ? raw : `${raw}Z`);
  if (Number.isNaN(d.getTime())) return { text: '—', weekday: '' };
  const shifted = new Date(d.getTime() + offsetOf(tzId) * 60000);
  return {
    text: `${pad(shifted.getUTCDate())}/${pad(shifted.getUTCMonth() + 1)}/${shifted.getUTCFullYear()} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`,
    weekday: WEEKDAY_FULL[shifted.getUTCDay()],
  };
};

/** "yyyy-MM-ddTHH:mm" của thời điểm hiện tại theo múi giờ lịch (mặc định cho ô thử tính hạn). */
export const nowLocalInTimeZone = (tzId?: string | null, now: Date = new Date()) => {
  const s = new Date(now.getTime() + offsetOf(tzId) * 60000);
  return `${s.getUTCFullYear()}-${pad(s.getUTCMonth() + 1)}-${pad(s.getUTCDate())}T${pad(s.getUTCHours())}:${pad(s.getUTCMinutes())}`;
};

// ------------------------------------------------------------------ giờ làm việc theo thứ

export const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export const WEEKDAY_FULL = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
/** Thứ tự hiển thị tuần làm việc VN: T2 → CN. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const toMinutes = (t: string) => (HHMM_RE.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : NaN);
const fromMinutes = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

export const normalizeTime = (t?: string | null) => (t ?? '').slice(0, 5);

export const sortHours = (hours: BusinessCalendarHourDto[]) =>
  [...hours].sort((a, b) => WEEK_ORDER.indexOf(a.dayOfWeek) - WEEK_ORDER.indexOf(b.dayOfWeek) || a.start.localeCompare(b.start));

export const rangesOfDay = (hours: BusinessCalendarHourDto[], day: number) =>
  hours.filter((h) => h.dayOfWeek === day).sort((a, b) => a.start.localeCompare(b.start));

/** Mẫu nhanh "08:00–18:00 T2–T7" (giờ hành chính mở rộng của trung tâm tư vấn). */
export const PRESET_MON_SAT_8_18: BusinessCalendarHourDto[] = [1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, start: '08:00', end: '18:00' }));

/** Thêm một khoảng cho ngày: ngày trống → 08:00–18:00; đã có → nối sau khoảng cuối (tối đa 4 giờ, không quá 23:59). */
export const addRange = (hours: BusinessCalendarHourDto[], day: number): BusinessCalendarHourDto[] => {
  const day_ = rangesOfDay(hours, day);
  if (day_.length === 0) return [...hours, { dayOfWeek: day, start: '08:00', end: '18:00' }];
  const lastEnd = toMinutes(day_[day_.length - 1].end);
  const start = Number.isNaN(lastEnd) ? 13 * 60 : Math.min(lastEnd + 60, 23 * 60);
  const end = Math.min(start + 4 * 60, 23 * 60 + 59);
  return [...hours, { dayOfWeek: day, start: fromMinutes(start), end: fromMinutes(end) }];
};

/** Sao chép giờ của một ngày sang các ngày khác (thay toàn bộ khoảng của ngày đích). */
export const copyDayTo = (hours: BusinessCalendarHourDto[], from: number, targets: number[]): BusinessCalendarHourDto[] => {
  const src = rangesOfDay(hours, from);
  const kept = hours.filter((h) => !targets.includes(h.dayOfWeek) || h.dayOfWeek === from);
  return [...kept, ...targets.filter((t) => t !== from).flatMap((t) => src.map((r) => ({ ...r, dayOfWeek: t })))];
};

/** Lỗi giờ làm việc: key `${day}:${index trong ngày}` hoặc `_` (lỗi chung). Index theo thứ tự rangesOfDay. */
export const validateHours = (hours: BusinessCalendarHourDto[]): Record<string, string> => {
  const e: Record<string, string> = {};
  if (hours.length === 0) e._ = 'Lịch cần ít nhất một khoảng giờ làm việc.';
  for (const day of WEEK_ORDER) {
    const list = rangesOfDay(hours, day);
    list.forEach((r, i) => {
      const s = toMinutes(r.start);
      const en = toMinutes(r.end);
      if (Number.isNaN(s) || Number.isNaN(en)) e[`${day}:${i}`] = 'Giờ không hợp lệ (HH:mm).';
      else if (s >= en) e[`${day}:${i}`] = 'Giờ kết thúc phải sau giờ bắt đầu.';
      else if (i > 0) {
        const prevEnd = toMinutes(list[i - 1].end);
        if (!Number.isNaN(prevEnd) && s < prevEnd) e[`${day}:${i}`] = `Chồng lấn với khoảng ${list[i - 1].start}–${list[i - 1].end}.`;
      }
    });
  }
  return e;
};

/** Tổng phút làm việc / tuần (bỏ khoảng lỗi). */
export const weeklyMinutes = (hours: BusinessCalendarHourDto[]) =>
  hours.reduce((sum, h) => {
    const d = toMinutes(h.end) - toMinutes(h.start);
    return Number.isNaN(d) || d <= 0 ? sum : sum + d;
  }, 0);

/** Tóm tắt tuần phía client, gom các ngày liền nhau cùng khung giờ: "T2–T7 08:00–18:00; CN nghỉ" → bỏ phần nghỉ. */
export const summarizeWeek = (hours: BusinessCalendarHourDto[]) => {
  const sig = (d: number) =>
    rangesOfDay(hours, d)
      .map((r) => `${r.start}–${r.end}`)
      .join(', ');
  const parts: string[] = [];
  let i = 0;
  while (i < WEEK_ORDER.length) {
    const s = sig(WEEK_ORDER[i]);
    let j = i;
    while (j + 1 < WEEK_ORDER.length && sig(WEEK_ORDER[j + 1]) === s) j++;
    if (s) parts.push(`${WEEKDAY_SHORT[WEEK_ORDER[i]]}${j > i ? `–${WEEKDAY_SHORT[WEEK_ORDER[j]]}` : ''} ${s}`);
    i = j + 1;
  }
  return parts.join('; ') || 'Chưa có giờ làm việc';
};

// ------------------------------------------------------------------ ngày nghỉ

export const holidayDate = (h: Pick<BusinessCalendarHolidayDto, 'date'>) => (h.date ?? '').slice(0, 10);
export const holidayYear = (h: Pick<BusinessCalendarHolidayDto, 'date'>) => Number(holidayDate(h).slice(0, 4));

export const holidaysOfYear = (list: BusinessCalendarHolidayDto[], year: number) =>
  list.filter((h) => holidayYear(h) === year).sort((a, b) => holidayDate(a).localeCompare(holidayDate(b)));

/** Năm có ngày nghỉ + năm hiện tại + năm sau (để khai báo trước). */
export const holidayYears = (list: BusinessCalendarHolidayDto[], currentYear: number) => {
  const set = new Set<number>([currentYear, currentYear + 1]);
  list.forEach((h) => {
    const y = holidayYear(h);
    if (y) set.add(y);
  });
  return [...set].sort((a, b) => a - b);
};

export const formatDateVi = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
};

export const weekdayOfDate = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!m) return '';
  return WEEKDAY_SHORT[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
};

/** Kiểm ngày nghỉ mới trước khi thêm. null = hợp lệ. */
export const validateNewHoliday = (list: BusinessCalendarHolidayDto[], h: { date: string; name: string }): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(h.date)) return 'Chọn ngày.';
  if (!h.name.trim()) return 'Nhập tên ngày nghỉ.';
  if (list.some((x) => holidayDate(x) === h.date)) return `Ngày ${formatDateVi(h.date)} đã có trong danh sách.`;
  return null;
};

// ------------------------------------------------------------------ gán phạm vi

export const SCOPE_LABELS: Record<CalendarScopeType, string> = { LegalEntity: 'Pháp nhân', BusinessUnit: 'Khối', Branch: 'Chi nhánh' };
export const SCOPE_ORDER: CalendarScopeType[] = ['LegalEntity', 'BusinessUnit', 'Branch'];

export const hasAssignment = (list: BusinessCalendarAssignmentDto[], scopeType: CalendarScopeType, scopeId: string) =>
  list.some((a) => a.scopeType === scopeType && a.scopeId === scopeId);

export const sortAssignments = (list: BusinessCalendarAssignmentDto[]) =>
  [...list].sort((a, b) => SCOPE_ORDER.indexOf(a.scopeType) - SCOPE_ORDER.indexOf(b.scopeType) || (a.scopeName ?? '').localeCompare(b.scopeName ?? '', 'vi'));

// ------------------------------------------------------------------ form

export interface CalendarFormValue {
  code: string;
  name: string;
  timeZoneId: string;
  legalEntityId: string;
  isDefault: boolean;
  isActive: boolean;
  hours: BusinessCalendarHourDto[];
  holidays: BusinessCalendarHolidayDto[];
  assignments: BusinessCalendarAssignmentDto[];
}

export const EMPTY_CALENDAR: CalendarFormValue = {
  code: '',
  name: '',
  timeZoneId: DEFAULT_TIMEZONE,
  legalEntityId: '',
  isDefault: false,
  isActive: true,
  hours: PRESET_MON_SAT_8_18,
  holidays: [],
  assignments: [],
};

export const normalizeCalendarCode = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'D')
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^A-Z0-9_]/g, '')
    .slice(0, 50);

export const calendarToForm = (c: BusinessCalendarDto): CalendarFormValue => ({
  code: c.code,
  name: c.name,
  timeZoneId: c.timeZoneId || DEFAULT_TIMEZONE,
  legalEntityId: c.legalEntityId ?? '',
  isDefault: c.isDefault,
  isActive: c.isActive,
  hours: sortHours((c.hours ?? []).map((h) => ({ dayOfWeek: h.dayOfWeek, start: normalizeTime(h.start), end: normalizeTime(h.end) }))),
  holidays: (c.holidays ?? []).map((h) => ({ id: h.id ?? null, date: holidayDate(h), name: h.name, isWorkingDay: h.isWorkingDay })),
  assignments: sortAssignments((c.assignments ?? []).map((a) => ({ ...a }))),
});

export const validateCalendar = (f: CalendarFormValue): Record<string, string> => {
  const e: Record<string, string> = {};
  if (!f.code.trim()) e.code = 'Nhập mã lịch.';
  else if (!/^[A-Z][A-Z0-9_]*$/.test(f.code)) e.code = 'Mã bắt đầu bằng chữ cái; chỉ gồm chữ hoa, số và dấu gạch dưới.';
  if (!f.name.trim()) e.name = 'Nhập tên lịch.';
  if (!timeZoneMeta(f.timeZoneId)) e.timeZoneId = 'Chọn múi giờ.';
  const he = validateHours(f.hours);
  if (Object.keys(he).length) e.hours = he._ ?? 'Kiểm tra lại giờ làm việc (khoảng sai hoặc chồng lấn).';
  return e;
};

export const buildCalendarRequest = (f: CalendarFormValue, rowVersion?: string | null): SaveBusinessCalendarRequest => ({
  code: f.code.trim(),
  name: f.name.trim(),
  timeZoneId: f.timeZoneId,
  legalEntityId: f.legalEntityId || null,
  isDefault: f.isDefault,
  isActive: f.isActive,
  hours: sortHours(f.hours).map((h) => ({ dayOfWeek: h.dayOfWeek, start: h.start, end: h.end })),
  holidays: [...f.holidays]
    .sort((a, b) => holidayDate(a).localeCompare(holidayDate(b)))
    .map((h) => ({ id: h.id ?? null, date: holidayDate(h), name: h.name.trim(), isWorkingDay: h.isWorkingDay })),
  assignments: f.assignments.map((a) => ({ id: a.id ?? null, scopeType: a.scopeType, scopeId: a.scopeId, scopeName: a.scopeName ?? null })),
  ...(rowVersion !== undefined ? { rowVersion } : {}),
});

// ------------------------------------------------------------------ thử tính hạn

export const PREVIEW_MINUTE_PRESETS = [
  { minutes: 30, label: '30 phút' },
  { minutes: 120, label: '2 giờ' },
  { minutes: 240, label: '4 giờ' },
  { minutes: 600, label: '1 ngày (10 giờ)' },
];

export const formatDuration = (minutes: number) => {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0 phút';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} giờ` : '', m ? `${m} phút` : ''].filter(Boolean).join(' ');
};

export const validatePreviewMinutes = (v: string): string | null => {
  if (!v.trim()) return 'Nhập số phút.';
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 86400) return 'Số phút nguyên trong 0–86400.';
  return null;
};

// ------------------------------------------------------------------ lỗi

type ErrLike = { status?: number; code?: string; message?: string };
const asErr = (e: unknown): ErrLike => (e && typeof e === 'object' ? (e as ErrLike) : {});

export const isCalendarConflict = (e: unknown) => asErr(e).code === 'CONCURRENCY_CONFLICT';
export const isDuplicateCode = (e: unknown) => asErr(e).code === 'DUPLICATE_CODE';

export const calendarErrorMessage = (e: unknown, fallback = 'Thao tác không thành công.'): string => {
  const x = asErr(e);
  switch (x.code) {
    case 'DUPLICATE_CODE':
      return x.message || 'Mã lịch đã tồn tại.';
    case 'CONCURRENCY_CONFLICT':
      return 'Lịch đã được người khác cập nhật. Tải lại bản mới nhất rồi thử lại.';
    case 'VALIDATION_ERROR':
      return x.message || 'Dữ liệu lịch chưa hợp lệ.';
    case 'NOT_FOUND':
      return x.message || 'Không tìm thấy lịch.';
    case 'FORBIDDEN':
      return x.message || 'Quản lý lịch làm việc cần quyền system.calendar.manage.';
    default:
      if (x.status === 403) return x.message || 'Quản lý lịch làm việc cần quyền system.calendar.manage.';
      return x.message || fallback;
  }
};
