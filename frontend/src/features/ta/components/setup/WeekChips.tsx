import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { useTaActiveItems } from '../../hooks/useTaSetup';
import type { TaDailyPattern, TaWeeklyPattern } from '../../types';
import { weeklyPatternDays, weeklyPatternSummary } from '../../utils/schedule';

/** Bảng tra mẫu ngày đang dùng theo id (dùng chung cache với các ngăn kéo — staleTime 60s). */
export function useDailyPatternMap(enabled = true): ReadonlyMap<string, TaDailyPattern> {
  const { data } = useTaActiveItems('daily-patterns', enabled);
  return useMemo(() => new Map((data ?? []).map((d) => [d.id, d])), [data]);
}

/**
 * Chuỗi 7 ô T2 … CN hiển thị mã mẫu ngày của mẫu tuần. Ngày nghỉ (mẫu ngày không có ca) được làm mờ
 * so với ngày làm việc; tooltip từng ô có giờ ca. Một hàng, không xuống dòng (hàng lưới cao cố định).
 */
export function WeekChips({ item, className }: { item: TaWeeklyPattern; className?: string }) {
  const dailyById = useDailyPatternMap();
  const days = weeklyPatternDays(item, dailyById);
  return (
    <div
      className={cn('flex flex-nowrap gap-1', className)}
      role="img"
      aria-label={`Mẫu ngày theo thứ: ${weeklyPatternSummary(item, dailyById)}`}
    >
      {days.map((d) => (
        <span
          key={d.iso}
          title={d.title}
          data-off={d.isOff === true ? 'true' : undefined}
          className={cn(
            'inline-flex w-[72px] shrink-0 items-center gap-1 rounded border px-1 py-0.5 leading-tight',
            d.isOff === true
              ? 'border-dashed border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50'
              : 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/70 dark:bg-emerald-950/30'
          )}
        >
          <span className={cn('shrink-0 text-[10px] font-semibold', d.isOff === true ? 'text-slate-400 dark:text-slate-500' : 'text-slate-600 dark:text-slate-300')}>
            {d.short}
          </span>
          <span
            className={cn(
              'min-w-0 truncate font-mono text-[11px]',
              d.isOff === true ? 'text-slate-400 dark:text-slate-500' : 'font-semibold text-slate-800 dark:text-slate-100'
            )}
          >
            {d.code ? d.code.replace(/^D_/, '') : '—'}
          </span>
        </span>
      ))}
    </div>
  );
}
