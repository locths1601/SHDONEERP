import { useId } from 'react';
import { Button } from '@/components/common';
import { FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { ISO_WEEKDAYS } from '../../constants';

interface Props {
  /** Các thứ ISO đang chọn (1 = Thứ 2 … 7 = Chủ nhật); rỗng = mọi ngày. */
  value: number[];
  onChange: (next: number[]) => void;
  label: string;
  helperText?: string;
}

const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [6, 7];
const sameSet = (a: number[], b: number[]) => a.length === b.length && b.every((x) => a.includes(x));

/**
 * Chọn nhiều thứ trong tuần bằng nút bật/tắt (nút `Button` chung cỡ `md` như các ô trong form —
 * không tự đặt chiều cao). Kèm 3 lựa chọn nhanh: mọi ngày / Thứ 2 – Thứ 6 / cuối tuần.
 */
export function WeekdayToggleGroup({ value, onChange, label, helperText }: Props) {
  const helpId = useId();
  const toggle = (iso: number) => onChange(value.includes(iso) ? value.filter((d) => d !== iso) : [...value, iso].sort((a, b) => a - b));

  return (
    <fieldset aria-describedby={helperText ? helpId : undefined}>
      <legend className={FIELD_LABEL}>{label}</legend>
      <div className="flex flex-wrap items-center gap-1.5">
        {ISO_WEEKDAYS.map((d) => {
          const on = value.includes(d.iso);
          return (
            <Button
              key={d.iso}
              type="button"
              variant={on ? 'primary' : 'outline'}
              role="checkbox"
              aria-checked={on}
              aria-label={d.long}
              title={d.long}
              className="w-11 px-0"
              onClick={() => toggle(d.iso)}
            >
              {d.short}
            </Button>
          );
        })}
        <span className="mx-1 hidden h-5 w-px bg-slate-200 dark:bg-slate-700 sm:block" aria-hidden />
        <Button type="button" variant="ghost" aria-pressed={value.length === 0} onClick={() => onChange([])} title="Áp dụng cho mọi ngày trong khoảng">
          Mọi ngày
        </Button>
        <Button type="button" variant="ghost" aria-pressed={sameSet(value, WEEKDAYS)} onClick={() => onChange(WEEKDAYS)} title="Chỉ Thứ 2 đến Thứ 6">
          T2–T6
        </Button>
        <Button type="button" variant="ghost" aria-pressed={sameSet(value, WEEKEND)} onClick={() => onChange(WEEKEND)} title="Chỉ Thứ 7 và Chủ nhật">
          T7–CN
        </Button>
      </div>
      {helperText && (
        <p id={helpId} className={FIELD_HELP}>
          {helperText}
        </p>
      )}
    </fieldset>
  );
}
