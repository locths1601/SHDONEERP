import { Button, ChoiceButtons, DatePicker, Input } from '@/components/common';
import { FIELD_ERROR, FIELD_LABEL } from '@/lib/controlSize';
import { addDays } from '../calendarUi';
import type { CalendarRecurrence, CalendarRecurrenceFrequency } from '../types';

/** Trạng thái ô "Lặp lại" trên form (chuỗi để giữ nguyên điều người dùng gõ). */
export interface RepeatState {
  frequency: '' | CalendarRecurrenceFrequency;
  interval: string;
  weekDays: number[];
  end: 'count' | 'until';
  count: string;
  until: string;
}

export const NO_REPEAT: RepeatState = { frequency: '', interval: '1', weekDays: [], end: 'count', count: '10', until: '' };

const MAX_OCCURRENCES = 100;
const MAX_SPAN_DAYS = 366;
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ value: d, label: d === 7 ? 'CN' : `T${d + 1}` }));
const UNIT: Record<CalendarRecurrenceFrequency, string> = { Daily: 'ngày', Weekly: 'tuần', Monthly: 'tháng' };

/** 1 = Thứ Hai … 7 = Chủ nhật, cho ngày yyyy-MM-dd. */
export const isoDay = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
};

/** Quy tắc gửi máy chủ, hoặc lỗi để hiện dưới ô. Máy chủ kiểm lại mọi ràng buộc. */
export function toRecurrence(r: RepeatState, day: string): { value: CalendarRecurrence | null; error: string | null } {
  if (!r.frequency) return { value: null, error: null };
  const interval = Number(r.interval);
  if (!Number.isInteger(interval) || interval < 1 || interval > 12) return { value: null, error: 'Khoảng lặp từ 1 đến 12.' };
  if (r.frequency === 'Weekly' && day && !r.weekDays.includes(isoDay(day)))
    return { value: null, error: 'Các thứ lặp lại phải gồm thứ của ngày bắt đầu.' };
  if (r.end === 'count') {
    const count = Number(r.count);
    if (!Number.isInteger(count) || count < 2 || count > MAX_OCCURRENCES) return { value: null, error: `Số lần từ 2 đến ${MAX_OCCURRENCES}.` };
    return { value: { frequency: r.frequency, interval, weekDays: r.frequency === 'Weekly' ? r.weekDays : [], untilDate: null, count }, error: null };
  }
  if (!r.until) return { value: null, error: 'Chọn ngày kết thúc lặp.' };
  if (day && r.until <= day) return { value: null, error: 'Ngày kết thúc lặp phải sau ngày bắt đầu.' };
  if (day && r.until > addDays(day, MAX_SPAN_DAYS)) return { value: null, error: `Lặp lại tối đa ${MAX_SPAN_DAYS} ngày.` };
  return { value: { frequency: r.frequency, interval, weekDays: r.frequency === 'Weekly' ? r.weekDays : [], untilDate: r.until, count: null }, error: null };
}

interface Props {
  value: RepeatState;
  onChange: (next: RepeatState) => void;
  day: string;
  error: string | null;
}

/** Lặp lại (LCT-07): hằng ngày / hằng tuần theo thứ / hằng tháng; kết thúc sau N lần hoặc vào một ngày. */
export function RecurrenceFields({ value, onChange, day, error }: Props) {
  const set = (patch: Partial<RepeatState>) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-2">
      <ChoiceButtons<'' | CalendarRecurrenceFrequency>
        label="Lặp lại"
        value={value.frequency}
        options={[
          { value: '', label: 'Không' },
          { value: 'Daily', label: 'Hằng ngày' },
          { value: 'Weekly', label: 'Hằng tuần' },
          { value: 'Monthly', label: 'Hằng tháng' },
        ]}
        onChange={(f) => set({ frequency: f, weekDays: f === 'Weekly' && day ? [isoDay(day)] : [] })}
      />
      {value.frequency && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-28">
              <Input id="cal-repeat-interval" label={`Mỗi (${UNIT[value.frequency]})`} inputMode="numeric" value={value.interval}
                onChange={(e) => set({ interval: e.target.value })} />
            </div>
            {value.frequency === 'Weekly' && (
              <div role="group" aria-label="Vào các thứ">
                <span className={FIELD_LABEL}>Vào các thứ</span>
                <div className="flex gap-1">
                  {WEEKDAYS.map((w) => {
                    const on = value.weekDays.includes(w.value);
                    return (
                      <Button key={w.value} type="button" aria-pressed={on} variant={on ? 'default' : 'outline'} className="w-9 px-0"
                        onClick={() => set({ weekDays: on ? value.weekDays.filter((x) => x !== w.value) : [...value.weekDays, w.value].sort() })}>
                        {w.label}
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <ChoiceButtons<'count' | 'until'> label="Kết thúc" value={value.end}
              options={[{ value: 'count', label: 'Sau số lần' }, { value: 'until', label: 'Vào ngày' }]}
              onChange={(end) => set({ end })} />
            {value.end === 'count' ? (
              <div className="w-28">
                <Input id="cal-repeat-count" label="Số lần" inputMode="numeric" value={value.count} onChange={(e) => set({ count: e.target.value })} />
              </div>
            ) : (
              <div className="w-44">
                <DatePicker id="cal-repeat-until" label="Đến ngày" value={value.until || null} minDate={day ? addDays(day, 1) : undefined}
                  onChange={(v) => set({ until: v ?? '' })} />
              </div>
            )}
          </div>
          {error && <p className={FIELD_ERROR} role="alert">{error}</p>}
        </>
      )}
    </div>
  );
}
