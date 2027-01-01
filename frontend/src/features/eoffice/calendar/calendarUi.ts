import { parseUtcDate } from '@/lib/utils';
import type { StatusTone } from '@/components/common/StatusBadge';
import type { CalendarLocationKind, CalendarLocationMode, CalendarResponse, CalendarGuestMode, MeetingRoomKind } from './types';

/**
 * Giờ nghiệp vụ là giờ Việt Nam (UTC+7, không đổi giờ mùa hè) — cùng múi với backend (SE Asia Standard Time).
 * Mọi phép tính ngày / giờ trên lịch đi qua các hàm ở đây để không phụ thuộc múi giờ của máy người dùng.
 */
export const VN_OFFSET_MINUTES = 7 * 60;
const DAY_MS = 86_400_000;

export const CALENDAR_PERMISSIONS = {
  view: 'eoffice.meeting.view',
  create: 'eoffice.meeting.create',
  edit: 'eoffice.meeting.edit',
  manage: 'eoffice.meeting.manage',
  roomManage: 'eoffice.meeting_room.manage',
  publish: 'eoffice.meeting.publish',
  delegate: 'eoffice.meeting.delegate',
  settingManage: 'eoffice.setting.manage',
} as const;

export const CALENDAR_ROUTE = '/eoffice/calendar';
export const ROOM_CONFLICT_CODE = 'CALENDAR_ROOM_CONFLICT';
export const SLOT_MINUTES = 5;

/** Ngày lịch dạng "yyyy-MM-dd" (giờ Việt Nam). */
export type DayKey = string;

/** Thời điểm UTC (ISO) → ngày + phút trong ngày theo giờ Việt Nam. */
/** Mốc UTC từ API (SP trả DateTime không kèm "Z") → mili giây; chuỗi không có múi giờ được hiểu là UTC. */
export function utcMs(utc: string | Date): number {
  return typeof utc === 'string' ? parseUtcDate(utc)?.getTime() ?? Number.NaN : utc.getTime();
}

export function vnParts(utc: string | Date): { day: DayKey; minutes: number; date: Date } {
  const t = utcMs(utc) + VN_OFFSET_MINUTES * 60_000;
  const shifted = new Date(t);
  const day = shifted.toISOString().slice(0, 10);
  return { day, minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(), date: shifted };
}

/** Ngày + phút (giờ Việt Nam) → ISO UTC. */
export function vnToUtc(day: DayKey, minutes: number): string {
  const base = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  return new Date(base + (minutes - VN_OFFSET_MINUTES) * 60_000).toISOString();
}

export const todayVn = (now: Date = new Date()): DayKey => vnParts(now).day;

export function addDays(day: DayKey, n: number): DayKey {
  const base = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  return new Date(base + n * DAY_MS).toISOString().slice(0, 10);
}

/** 0 = Chủ nhật … 6 = Thứ Bảy. */
export const weekday = (day: DayKey): number =>
  new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)))).getUTCDay();

/** Thứ Hai của tuần chứa ngày. */
export const startOfWeek = (day: DayKey): DayKey => addDays(day, -((weekday(day) + 6) % 7));
export const startOfMonth = (day: DayKey): DayKey => `${day.slice(0, 8)}01`;
export function addMonths(day: DayKey, n: number): DayKey {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7)) - 1 + n;
  const d = new Date(Date.UTC(y, m, 1));
  return d.toISOString().slice(0, 10);
}

export const isValidDay = (value: string | null | undefined): value is DayKey => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

export const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export const weekdayLabel = (day: DayKey) => (weekday(day) === 0 ? 'Chủ nhật' : `Thứ ${weekday(day) + 1}`);
export const dayMonth = (day: DayKey) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
export const fullDate = (day: DayKey) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

export const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** "Thứ 2, 04/01 · 09:00–10:30", sự kiện nhiều ngày / cả ngày hiện khoảng ngày. */
export function formatRange(startUtc: string, endUtc: string, isAllDay: boolean): string {
  const s = vnParts(startUtc);
  const e = vnParts(endUtc);
  if (isAllDay) {
    const last = vnParts(new Date(utcMs(endUtc) - 1));
    return last.day === s.day ? `${weekdayLabel(s.day)}, ${dayMonth(s.day)} · Cả ngày` : `${dayMonth(s.day)} – ${dayMonth(last.day)} · Cả ngày`;
  }
  if (s.day === e.day) return `${weekdayLabel(s.day)}, ${dayMonth(s.day)} · ${hhmm(s.minutes)}–${hhmm(e.minutes)}`;
  return `${dayMonth(s.day)} ${hhmm(s.minutes)} – ${dayMonth(e.day)} ${hhmm(e.minutes)}`;
}

export const TYPE_COLORS: { value: StatusTone; label: string }[] = [
  { value: 'info', label: 'Xanh dương' },
  { value: 'success', label: 'Xanh lá' },
  { value: 'warning', label: 'Vàng' },
  { value: 'danger', label: 'Đỏ' },
  { value: 'purple', label: 'Tím' },
  { value: 'neutral', label: 'Xám' },
];
export const toTone = (color: string | null | undefined): StatusTone => TYPE_COLORS.find((c) => c.value === color)?.value ?? 'info';

/** Ô sự kiện trên lưới: nền nhạt + viền trái đậm theo màu loại. */
export const EVENT_CHIP: Record<StatusTone, string> = {
  info: 'border-l-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-950/50 dark:text-sky-100',
  success: 'border-l-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-100',
  warning: 'border-l-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-100',
  danger: 'border-l-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/50 dark:text-rose-100',
  purple: 'border-l-violet-500 bg-violet-50 text-violet-900 dark:bg-violet-950/50 dark:text-violet-100',
  neutral: 'border-l-slate-400 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
} as Record<StatusTone, string>;
export const chipClass = (color: string | null | undefined) => EVENT_CHIP[toTone(color)] ?? EVENT_CHIP.neutral;

export const LOCATION_MODE_LABEL: Record<CalendarLocationMode, string> = {
  Room: 'Phòng / khu tiếp khách',
  RoomOrOnline: 'Phòng, trực tuyến hoặc bên ngoài',
  External: 'Địa chỉ bên ngoài',
  None: 'Không có địa điểm',
};

export const LOCATION_KIND_LABEL: Record<CalendarLocationKind, string> = {
  Room: 'Phòng',
  Online: 'Trực tuyến',
  External: 'Bên ngoài',
  None: 'Không',
};

/** Địa điểm cho phép theo cách chọn của loại (khớp CalendarLocationKinds.Allowed ở backend). */
export const allowedLocationKinds = (mode: CalendarLocationMode): CalendarLocationKind[] =>
  mode === 'Room' ? ['Room'] : mode === 'RoomOrOnline' ? ['Room', 'Online', 'External'] : mode === 'External' ? ['External'] : ['None'];

export const GUEST_MODE_LABEL: Record<CalendarGuestMode, string> = { None: 'Không', Optional: 'Tùy chọn', Required: 'Bắt buộc' };

export const RESPONSE_UI: Record<CalendarResponse, { label: string; tone: StatusTone }> = {
  Pending: { label: 'Chưa trả lời', tone: 'neutral' },
  Accepted: { label: 'Tham gia', tone: 'success' },
  Declined: { label: 'Từ chối', tone: 'danger' },
  Tentative: { label: 'Chưa chắc', tone: 'warning' },
};

export const ROOM_KIND_LABEL: Record<MeetingRoomKind, string> = { MeetingRoom: 'Phòng họp', ReceptionArea: 'Khu tiếp khách' };

export const EQUIPMENT: { value: string; label: string }[] = [
  { value: 'Projector', label: 'Máy chiếu' },
  { value: 'TV', label: 'Màn hình TV' },
  { value: 'VideoConference', label: 'Họp trực tuyến' },
  { value: 'Whiteboard', label: 'Bảng trắng' },
];

export const PREPARATION: { value: string; label: string }[] = [
  { value: 'Water', label: 'Nước uống' },
  { value: 'Greeting', label: 'Đón tại sảnh' },
  { value: 'Parking', label: 'Chỗ gửi xe' },
  { value: 'Documents', label: 'Tài liệu' },
];

export const labelOf = (list: { value: string; label: string }[], code: string) => list.find((x) => x.value === code)?.label ?? code;
