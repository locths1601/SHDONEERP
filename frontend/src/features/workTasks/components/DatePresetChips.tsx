import React from 'react';
import { cn } from '@/lib/utils';
import { datePresets } from '../types';

interface Props {
  value?: string | null;
  onPick: (iso: string | null) => void;
  base?: string;
  /** Hiện chip "Không hạn" để xoá giá trị. */
  allowClear?: boolean;
  /** Ẩn các mốc trước ngày này (vd. hạn không được trước ngày làm). */
  minDate?: string;
}

/** Chip chọn nhanh ngày — bớt thao tác mở lịch. */
export const DatePresetChips: React.FC<Props> = ({ value, onPick, base, allowClear, minDate }) => {
  const current = value ? value.slice(0, 10) : null;
  const presets = datePresets(base).filter((p, i, arr) => (!minDate || p.value >= minDate) && arr.findIndex((x) => x.value === p.value) === i);
  return (
    <div className="flex flex-wrap gap-1 mt-1.5" role="group" aria-label="Chọn nhanh ngày">
      {presets.map((p) => (
        <button
          key={p.label}
          type="button"
          onClick={() => onPick(p.value)}
          className={cn(
            'h-6 px-2 rounded-full border text-[11px] transition-colors',
            current === p.value
              ? 'bg-sky-600 border-sky-600 text-white'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400 hover:text-sky-700'
          )}
        >
          {p.label}
        </button>
      ))}
      {allowClear && (
        <button
          type="button"
          onClick={() => onPick(null)}
          className={cn(
            'h-6 px-2 rounded-full border text-[11px]',
            !current ? 'bg-slate-700 border-slate-700 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:border-slate-400'
          )}
        >
          Không hạn
        </button>
      )}
    </div>
  );
};
