import React, { useEffect, useId, useState } from 'react';
import { CalendarRange, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, DatePicker } from '@/components/common';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { FIELD_ERROR } from '@/lib/controlSize';
import { inclusiveDayCount } from '../../shared';
import {
  MAX_GRID_ENTRY_DAYS,
  gridQuickRanges,
  gridRangeError,
  gridRangeLabel,
  sameGridRange,
  shiftGridRange,
  type GridEntryRange,
} from '../utils/gridEntry';

interface Props {
  range: GridEntryRange;
  /** "yyyy-MM-dd" — mốc của các nút chọn nhanh. */
  today: string;
  disabled?: boolean;
  /** Khoảng mới hợp lệ (≤ 31 ngày); lưới tự hỏi lại nếu sẽ bỏ ô đã sửa. */
  onChange: (range: GridEntryRange) => void;
}

/**
 * Khoảng ngày của lưới nhập (T40), gọn trong một cụm trên thanh công cụ: ‹ [khoảng ngày] ›. Bấm vào khoảng ngày mở ô
 * chọn: chọn nhanh (Tuần này / Tuần sau / 2 tuần / Tháng này) hoặc từ ngày – đến ngày, tối đa 31 ngày (trần của bảng phân ca).
 * ‹ › dịch cả khoảng đúng bằng số ngày đang xem.
 */
export const GridEntryRangeControl: React.FC<Props> = ({ range, today, disabled, onChange }) => {
  const baseId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<GridEntryRange>(range);
  useEffect(() => {
    if (open) setDraft(range);
  }, [open, range]);

  const error = gridRangeError(draft);
  const days = inclusiveDayCount(range.from, range.to);
  const label = gridRangeLabel(range);

  const pick = (next: GridEntryRange) => {
    setOpen(false);
    if (!sameGridRange(next, range)) onChange(next);
  };

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        variant="outline"
        size="sm"
        className="w-8 px-0"
        aria-label={`${days} ngày trước`}
        title={`Lùi ${days} ngày`}
        disabled={disabled}
        onClick={() => onChange(shiftGridRange(range, -1))}
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </Button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="px-2"
            disabled={disabled}
            aria-label={`Khoảng ngày ${label} — bấm để đổi`}
            title={`${label} · ${days} ngày — bấm để chọn khoảng khác (tối đa ${MAX_GRID_ENTRY_DAYS} ngày)`}
            data-testid="ta-override-grid-range"
          >
            <CalendarRange className="h-3.5 w-3.5 sm:mr-1.5" aria-hidden />
            <span className="whitespace-nowrap font-semibold tabular-nums">{label}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 space-y-3 p-3 short:space-y-2 short:p-2.5" aria-label="Chọn khoảng ngày của lưới">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn nhanh khoảng ngày">
            {gridQuickRanges(today).map((q) => (
              <Button
                key={q.key}
                variant={sameGridRange(q.range, range) ? 'secondary' : 'outline'}
                size="xs"
                title={gridRangeLabel(q.range)}
                onClick={() => pick(q.range)}
              >
                {q.label}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-x-3">
            <DatePicker
              id={`${baseId}-from`}
              label="Từ ngày"
              size="sm"
              value={draft.from}
              isClearable={false}
              onChange={(v) => setDraft((d) => ({ ...d, from: v }))}
            />
            <DatePicker
              id={`${baseId}-to`}
              label="Đến ngày"
              size="sm"
              value={draft.to}
              isClearable={false}
              onChange={(v) => setDraft((d) => ({ ...d, to: v }))}
            />
          </div>
          {error && (
            <p role="alert" className={FIELD_ERROR}>
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              Hủy
            </Button>
            <Button size="sm" disabled={Boolean(error)} onClick={() => pick(draft)}>
              Áp dụng
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <Button
        variant="outline"
        size="sm"
        className="w-8 px-0"
        aria-label={`${days} ngày sau`}
        title={`Tới ${days} ngày`}
        disabled={disabled}
        onClick={() => onChange(shiftGridRange(range, 1))}
      >
        <ChevronRight className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
};
