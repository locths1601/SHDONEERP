import React from 'react';
import { Skeleton } from '@/components/common/Skeleton';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { ISO_WEEKDAYS } from '../../constants';
import type { TaResolvedScheduleDay } from '../../types';
import { dateOnly } from '../../utils/dates';
import { formatNumberVi } from '../../utils/format';
import {
  describeResolvedDay,
  formatWeekdayDateVi,
  overrideSourceLabel,
  resolvedDayKind,
  resolvedSourceScopeName,
  type TaResolvedDayKind,
} from '../../utils/schedule';
import { formatOffsetRange } from '../../utils/timeOffset';
import { DayKindBadge, ResolvedSourceBadge } from '../TaBadges';

/** Kích thước ô ngày dùng chung cho lưới thật và khung xương (không nhảy layout khi dữ liệu về). */
export const DAY_CELL_BOX = 'min-h-[84px] min-w-0 rounded-md border p-1.5 short:min-h-[48px] short:p-1';

export const DAY_KIND_DOT: Record<TaResolvedDayKind, string> = {
  Workday: 'bg-emerald-500',
  Weekend: 'bg-slate-400',
  Holiday: 'bg-rose-500',
  Compensatory: 'bg-sky-500',
  None: 'bg-amber-400',
};

/** Nội dung ca của một ngày: giờ ca, mã ca hoặc "Nghỉ" / "Chưa gán lịch". */
export function ShiftSummary({ day, compact }: { day: TaResolvedScheduleDay; compact?: boolean }) {
  if (day.source === 'None') return <span className="block truncate text-xs text-amber-700 dark:text-amber-300">Chưa gán lịch</span>;
  if (!day.shiftCode) {
    return (
      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
        Nghỉ{day.dailyPatternCode ? ` · ${day.dailyPatternCode}` : ''}
      </span>
    );
  }
  const range = formatOffsetRange(day.startOffsetMinutes, day.endOffsetMinutes);
  return (
    <span className="block min-w-0 leading-tight">
      <span className={cn('block truncate font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-100', compact ? 'text-[11px]' : 'text-xs')}>
        {range || '—'}
      </span>
      <span className={cn('block truncate text-[11px] text-slate-500 dark:text-slate-400', compact && 'short:hidden')}>
        {day.shiftCode}
        {day.shiftCardCount != null ? ` · ${formatNumberVi(day.shiftCardCount)} công` : ''}
      </span>
    </span>
  );
}

/** Chi tiết một ngày (popover): ca, giờ, công, nguồn lịch kèm tên đối tượng, lý do đổi ca, tên ngày lễ. */
export function DayDetail({ day, today }: { day: TaResolvedScheduleDay; today: string }) {
  const kind = resolvedDayKind(day);
  const range = formatOffsetRange(day.startOffsetMinutes, day.endOffsetMinutes);
  const scopeName = resolvedSourceScopeName(day);
  const rows: { label: string; value: React.ReactNode }[] = [];
  if (day.source !== 'None') {
    rows.push({
      label: 'Ca',
      value: day.shiftCode ? (
        <>
          <span className="font-mono font-semibold">{day.shiftCode}</span>
          {day.shiftName ? ` — ${day.shiftName}` : ''}
        </>
      ) : (
        'Nghỉ (không có ca)'
      ),
    });
    if (range) rows.push({ label: 'Giờ ca', value: <span className="font-mono tabular-nums">{range}</span> });
    if (day.shiftCode && day.shiftCardCount != null) rows.push({ label: 'Công chuẩn', value: `${formatNumberVi(day.shiftCardCount)} công` });
    if (day.dailyPatternCode) {
      rows.push({
        label: 'Mẫu ngày',
        value: (
          <>
            <span className="font-mono">{day.dailyPatternCode}</span>
            {day.dailyPatternName ? ` — ${day.dailyPatternName}` : ''}
          </>
        ),
      });
    }
  }
  rows.push({
    label: 'Nguồn lịch',
    value: (
      <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
        <ResolvedSourceBadge source={day.source} long />
        {scopeName && day.source !== 'Global' && <span className="min-w-0 truncate">{scopeName}</span>}
      </span>
    ),
  });
  if (day.source !== 'DailyOverride' && day.weeklyPatternCode) {
    rows.push({
      label: 'Mẫu tuần',
      value: (
        <>
          <span className="font-mono">{day.weeklyPatternCode}</span>
          {day.weeklyPatternName ? ` — ${day.weeklyPatternName}` : ''}
        </>
      ),
    });
  }
  if (day.source === 'DailyOverride') {
    if (day.overrideSource) rows.push({ label: 'Kiểu đổi ca', value: overrideSourceLabel(day.overrideSource) });
    rows.push({
      label: 'Lý do đổi ca',
      value: day.overrideReason || <span className="text-slate-400 dark:text-slate-500">Không ghi lý do</span>,
    });
  }

  return (
    <div className="space-y-2 text-xs text-slate-700 dark:text-slate-200" data-testid="ta-day-detail">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {formatWeekdayDateVi(day.workDate, day.isoDayOfWeek)}
          {dateOnly(day.workDate) === today && <span className="ml-1.5 text-xs font-medium text-primary">(hôm nay)</span>}
        </p>
        <DayKindBadge kind={kind} />
      </div>
      {day.holidayName && <p className="font-medium text-rose-600 dark:text-rose-300">Ngày lễ: {day.holidayName}</p>}
      {day.source === 'None' && (
        <p className="text-amber-700 dark:text-amber-300">Chưa có gán lịch nào áp dụng cho nhân viên trong ngày này — gán mẫu tuần ở tab “Gán lịch”.</p>
      )}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        {rows.map((row) => (
          <React.Fragment key={row.label}>
            <dt className="whitespace-nowrap text-slate-500 dark:text-slate-400">{row.label}</dt>
            <dd className="min-w-0 break-words">{row.value}</dd>
          </React.Fragment>
        ))}
      </dl>
      {!day.hasEmployment && (
        <p className="rounded-md bg-slate-100 px-2 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">Không có quá trình công tác hiệu lực trong ngày này.</p>
      )}
    </div>
  );
}

/** Bọc một ô ngày thành nút mở popover chi tiết; nhãn đọc được gồm ngày, loại ngày, ca, nguồn lịch. */
export function DayPopover({
  day,
  today,
  children,
  className,
  testId,
}: {
  day: TaResolvedScheduleDay;
  today: string;
  children: React.ReactNode;
  className?: string;
  testId?: string;
}) {
  const label = describeResolvedDay(day, today);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          data-testid={testId}
          data-today={dateOnly(day.workDate) === today ? 'true' : undefined}
          className={cn(
            'cursor-pointer text-left transition-shadow hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 data-[state=open]:ring-2 data-[state=open]:ring-primary/60',
            className
          )}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className="z-50 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <DayDetail day={day} today={today} />
      </PopoverContent>
    </Popover>
  );
}

/** Khung xương đúng hình lưới tháng (≥ md) / danh sách (điện thoại) — cùng kích thước ô với lịch thật. */
export function CalendarSkeleton() {
  return (
    <section
      className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-2 dark:border-slate-800 dark:bg-slate-900 sm:p-3 short:p-2"
      role="status"
      aria-busy="true"
      aria-label="Đang tải lịch nhân viên"
      data-testid="ta-resolved-skeleton"
    >
      <div className="mb-2 flex items-center justify-between gap-3 short:mb-1.5">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-5 w-64 max-w-[50%]" />
      </div>
      <div className="hidden md:block">
        <div className="grid grid-cols-7 gap-1 pb-1">
          {ISO_WEEKDAYS.map((d) => (
            <Skeleton key={d.iso} className="mx-auto h-3.5 w-6" />
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 35 }, (_, i) => (
            <div key={i} className={cn(DAY_CELL_BOX, 'flex flex-col gap-1.5 border-slate-200 short:gap-1 dark:border-slate-800')}>
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-5" />
                <Skeleton className="h-4 w-9" />
              </div>
              <Skeleton className="h-3 w-4/5" />
              <Skeleton className="h-3 w-1/2 short:hidden" />
            </div>
          ))}
        </div>
      </div>
      <ul className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
        {Array.from({ length: 7 }, (_, i) => (
          <li key={i} className="flex items-center gap-3 py-2">
            <Skeleton className="h-9 w-10" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-2/5" />
              <Skeleton className="h-3 w-1/4" />
            </div>
            <Skeleton className="h-4 w-10" />
          </li>
        ))}
      </ul>
      <Skeleton className="mt-2 h-4 w-full short:mt-1.5" />
    </section>
  );
}
