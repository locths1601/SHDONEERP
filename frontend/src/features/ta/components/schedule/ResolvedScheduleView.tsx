import React, { useMemo } from 'react';
import { CalendarCheck, CalendarDays, ChevronLeft, ChevronRight, RefreshCw, UserSearch } from 'lucide-react';
import { Button, ChoiceButtons, CustomSelect, DatePicker, EmptyState } from '@/components/common';
import { QueryErrorState } from '@/components/common/QueryState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmployeeNameTag } from '@/features/hrm-shared/EmployeeNameTag';
import { cn } from '@/lib/utils';
import { ISO_WEEKDAYS, MAX_RANGE_DAYS, RESOLVED_SOURCE_LABELS } from '../../constants';
import { useTaResolvedSchedule } from '../../hooks/useTaSchedule';
import type { TaResolvedScheduleDay, TaResolvedSource } from '../../types';
import { addDays, currentMonth, dateOnly, formatDateVi, inclusiveDayCount, monthRange, parseIsoDate, shiftMonth, toIsoDate } from '../../utils/dates';
import { formatNumberVi } from '../../utils/format';
import {
  RESOLVED_DAY_KIND_LABELS,
  buildMonthOptions,
  describeResolvedSource,
  formatMonthVi,
  resolvedDayKind,
  summarizeResolvedDays,
  type TaResolvedDayKind,
} from '../../utils/schedule';
import { ResolvedSourceBadge } from '../TaBadges';
import { EmployeeSelect, useEmployeeById, useEmployeeLookup } from './EmployeePicker';
import { CalendarSkeleton, DAY_CELL_BOX, DAY_KIND_DOT, DayPopover, ShiftSummary } from './ResolvedDayParts';

interface Props {
  params: URLSearchParams;
  updateParams: (patch: Record<string, string | null>) => void;
}

type ViewMode = 'month' | 'range';
const VIEW_MODE_OPTIONS: { value: ViewMode; label: string }[] = [
  { value: 'month', label: 'Theo tháng' },
  { value: 'range', label: 'Khoảng ngày' },
];

const EMPLOYEE_SELECT_ID = 'ta-resolved-employee';

/** Nền / viền ô ngày theo loại ngày — mỗi màu đều có cặp `dark:` đủ tương phản. */
const DAY_KIND_CELL: Record<TaResolvedDayKind, string> = {
  Workday: 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900',
  Weekend: 'border-slate-200 bg-slate-100/80 dark:border-slate-700 dark:bg-slate-800/70',
  Holiday: 'border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40',
  Compensatory: 'border-sky-200 bg-sky-50 dark:border-sky-900 dark:bg-sky-950/40',
  None: 'border-dashed border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30',
};

const DAY_KINDS: TaResolvedDayKind[] = ['Workday', 'Weekend', 'Holiday', 'Compensatory', 'None'];
const LEGEND_SOURCES = (Object.keys(RESOLVED_SOURCE_LABELS) as TaResolvedSource[]).filter((k) => k !== 'None');
const LEGEND_TITLE =
  `Loại ngày: ${DAY_KINDS.map((k) => RESOLVED_DAY_KIND_LABELS[k]).join(', ')}. ` +
  `Nguồn lịch: ${LEGEND_SOURCES.map((k) => `${RESOLVED_SOURCE_LABELS[k].short} = ${RESOLVED_SOURCE_LABELS[k].long}`).join('; ')}.`;

/**
 * Tab "Lịch nhân viên": lịch đã resolve của một nhân viên theo tháng hoặc khoảng ngày (≤ 62 ngày).
 * Từ md trở lên là lưới tháng 7 cột; trên điện thoại chuyển thành danh sách dọc. Bấm một ngày để xem chi tiết.
 */
export const ResolvedScheduleView: React.FC<Props> = ({ params, updateParams }) => {
  const employeeId = params.get('emp') || '';
  const mode: ViewMode = params.get('mode') === 'range' ? 'range' : 'month';
  const thisMonth = currentMonth();
  const rawMonth = params.get('month') ?? '';
  const month = monthRange(rawMonth) ? rawMonth : thisMonth;
  const monthBounds = monthRange(month)!;
  const fromDate = mode === 'range' ? params.get('from') || monthBounds.from : monthBounds.from;
  const toDate = mode === 'range' ? params.get('to') || addDays(fromDate, 13) : monthBounds.to;
  const dayCount = inclusiveDayCount(fromDate, toDate);
  const rangeError = dayCount === 0 ? 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.' : dayCount > MAX_RANGE_DAYS ? `Khoảng ngày tối đa ${MAX_RANGE_DAYS} ngày.` : null;
  const today = toIsoDate(new Date());

  const employeeLookup = useEmployeeLookup();
  const employee = useEmployeeById(employeeId || undefined);
  const { data: days = [], isLoading, isFetching, isError, error, refetch } = useTaResolvedSchedule(
    employeeId || undefined,
    fromDate,
    toDate,
    !rangeError
  );

  const first = days[0];
  const summary = useMemo(() => summarizeResolvedDays(days), [days]);
  const monthOptions = useMemo(() => buildMonthOptions(month), [month]);
  // Ô trống đầu lưới để ngày đầu tiên rơi đúng cột thứ.
  const leadingBlanks = days.length ? (days[0].isoDayOfWeek || 1) - 1 : 0;
  const periodLabel = mode === 'month' ? formatMonthVi(month).toLowerCase() : `${formatDateVi(fromDate)} – ${formatDateVi(toDate)}`;
  const orgLine = first ? [first.legalEntityName, first.branchName, first.orgUnitName].filter(Boolean).join(' · ') : '';

  const openEmployeeSelect = () => {
    const el = document.getElementById(EMPLOYEE_SELECT_ID);
    el?.focus();
    el?.click();
  };

  /** Nhãn số ngày: khoảng nhiều tháng thì ghi "d/M" ở ô đầu và ngày mùng 1 để không nhầm tháng. */
  const dayNumber = (d: TaResolvedScheduleDay, index: number) => {
    const date = parseIsoDate(d.workDate);
    if (!date) return '';
    return mode === 'range' && (index === 0 || date.getDate() === 1) ? `${date.getDate()}/${date.getMonth() + 1}` : String(date.getDate());
  };

  return (
    <div className="flex min-w-0 flex-col gap-2 short:gap-1.5">
      {/* Hàng điều khiển — MỘT hàng (Rule 25 mục 5): nhóm trái cuộn ngang khi hẹp, "Làm mới" ghim bên phải */}
      <div
        role="toolbar"
        aria-label="Điều khiển lịch nhân viên"
        className="flex h-11 min-w-0 items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-2.5 shadow-2xs short:h-10 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-0.5 scrollbar-none">
          <div className="w-52 shrink-0 sm:w-64 xl:w-72">
            <EmployeeSelect
              id={EMPLOYEE_SELECT_ID}
              value={employeeId}
              onChange={(emp) => updateParams({ emp: emp || null })}
              placeholder="Chọn nhân viên để xem lịch"
              ariaLabel="Nhân viên xem lịch"
              title="Nhân viên xem lịch"
              fallbackLabel="Nhân viên đã chọn (không có trong danh sách đang làm việc)"
              size="sm"
            />
          </div>
          <ChoiceButtons<ViewMode>
            ariaLabel="Kiểu xem"
            size="sm"
            className="shrink-0"
            options={VIEW_MODE_OPTIONS}
            value={mode}
            onChange={(m) => updateParams({ mode: m === 'range' ? 'range' : null, from: m === 'range' ? fromDate : null, to: m === 'range' ? toDate : null })}
          />
          {mode === 'month' ? (
            <div className="flex shrink-0 items-center gap-1">
              <Button variant="outline" size="sm" className="w-8 px-0" aria-label="Tháng trước" title="Tháng trước" onClick={() => updateParams({ month: shiftMonth(month, -1) })}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="w-36">
                <CustomSelect
                  options={monthOptions}
                  value={month}
                  onChange={(next) => updateParams({ month: next || null })}
                  isClearable={false}
                  searchable
                  size="sm"
                  ariaLabel="Chọn tháng"
                  title="Chọn tháng"
                />
              </div>
              <Button variant="outline" size="sm" className="w-8 px-0" aria-label="Tháng sau" title="Tháng sau" onClick={() => updateParams({ month: shiftMonth(month, 1) })}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="px-2"
                aria-label="Về tháng hiện tại"
                title={`Về tháng hiện tại (${formatMonthVi(thisMonth)})`}
                disabled={month === thisMonth}
                onClick={() => updateParams({ month: null })}
              >
                <CalendarCheck className="h-3.5 w-3.5 lg:mr-1" />
                <span className="hidden lg:inline">Tháng này</span>
              </Button>
            </div>
          ) : (
            <div className="flex shrink-0 items-center gap-1.5">
              <div className="w-36" title="Từ ngày">
                <DatePicker value={fromDate} onChange={(v) => v && updateParams({ from: v })} size="sm" isClearable={false} placeholder="Từ ngày" />
              </div>
              <span className="text-xs text-slate-400 dark:text-slate-500" aria-hidden>
                →
              </span>
              <div className="w-36" title="Đến ngày">
                <DatePicker
                  value={toDate}
                  onChange={(v) => v && updateParams({ to: v })}
                  size="sm"
                  isClearable={false}
                  minDate={fromDate}
                  maxDate={addDays(fromDate, MAX_RANGE_DAYS - 1)}
                  placeholder="Đến ngày"
                />
              </div>
              {!rangeError && <span className="hidden whitespace-nowrap text-xs tabular-nums text-slate-500 dark:text-slate-400 xl:inline">{dayCount} ngày</span>}
            </div>
          )}
          {rangeError && (
            <span role="alert" className="shrink-0 whitespace-nowrap text-xs font-medium text-rose-600 dark:text-rose-400">
              {rangeError}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center border-l border-slate-100 pl-2 dark:border-slate-800">
          <Button
            variant="outline"
            size="sm"
            className="w-8 px-0"
            title="Làm mới lịch"
            aria-label="Làm mới lịch"
            onClick={() => refetch()}
            disabled={!employeeId || Boolean(rangeError)}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {!employeeId ? (
        employeeLookup.isError ? (
          <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
            <QueryErrorState error={employeeLookup.error} onRetry={() => employeeLookup.refetch()} title="Không tải được danh sách nhân viên" />
          </div>
        ) : (
          <EmptyState
            icon={<UserSearch className="h-6 w-6" />}
            title="Chọn nhân viên để xem lịch"
            description="Lịch từng ngày được tính theo thứ tự ưu tiên: đổi ca theo ngày → gán theo nhân viên → đơn vị → chi nhánh → pháp nhân → lịch chung."
            action={
              <Button size="sm" onClick={openEmployeeSelect}>
                <UserSearch className="mr-1.5 h-4 w-4" /> Mở danh sách nhân viên
              </Button>
            }
          />
        )
      ) : rangeError ? (
        <EmptyState
          icon={<CalendarDays className="h-6 w-6" />}
          title="Khoảng ngày chưa hợp lệ"
          description={`${rangeError} Chỉnh lại ngày trên thanh công cụ để xem lịch.`}
        />
      ) : isLoading ? (
        <CalendarSkeleton />
      ) : isError ? (
        <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
          <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được lịch nhân viên" />
        </div>
      ) : days.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-6 w-6" />}
          title="Không có dữ liệu lịch"
          description={`Nhân viên chưa có quá trình công tác trong ${periodLabel}.`}
          action={
            mode === 'month' && month !== thisMonth ? (
              <Button size="sm" variant="outline" onClick={() => updateParams({ month: null })}>
                <CalendarCheck className="mr-1.5 h-4 w-4" /> Về tháng hiện tại
              </Button>
            ) : undefined
          }
        />
      ) : (
        <section
          className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-2 dark:border-slate-800 dark:bg-slate-900 sm:p-3 short:p-2"
          aria-label={`Lịch làm việc đã tính, ${periodLabel}`}
        >
          {/* Từ sm: một dòng (nhân viên + đơn vị bên trái, chip tóm tắt bên phải, tràn thì cuộn ngang).
              Dưới sm: tên nhân viên một dòng riêng — chung dòng với chip thì tên bị bóp còn 1 ký tự. */}
          <header className="mb-2 flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 short:mb-1.5">
            <div className="flex min-w-0 max-w-full items-center gap-2 sm:max-w-[55%]">
              {employee ? (
                // Tên + mã nhân viên giữ nguyên, dòng đơn vị bên cạnh mới là phần co lại khi thiếu chỗ.
                <span className="min-w-0 max-w-full shrink-0">
                  <EmployeeNameTag employeeId={employee.id} name={employee.fullName} code={employee.employeeCode} nameClassName="text-sm" />
                </span>
              ) : (
                <span className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">Lịch nhân viên</span>
              )}
              {orgLine && (
                <span className="hidden min-w-0 truncate text-xs text-slate-500 dark:text-slate-400 lg:inline" title={orgLine}>
                  {orgLine}
                </span>
              )}
            </div>
            <div
              className="flex min-w-0 items-center gap-1.5 overflow-x-auto whitespace-nowrap scrollbar-none"
              data-testid="ta-resolved-summary"
              role="group"
              aria-label="Tóm tắt lịch"
            >
              <StatusBadge status="work" tone="success" size="sm" label={`Đi làm: ${summary.work}`} />
              <StatusBadge status="off" tone="neutral" size="sm" label={`Nghỉ: ${summary.off}`} />
              <StatusBadge status="holiday" tone="danger" size="sm" label={`Lễ: ${summary.holiday}`} />
              <StatusBadge status="override" tone="warning" size="sm" label={`Đổi ca: ${summary.override}`} />
              {summary.unassigned > 0 && <StatusBadge status="unassigned" tone="danger" size="sm" label={`Chưa gán: ${summary.unassigned}`} />}
              {summary.holidayWork > 0 && (
                <span title={`${summary.holidayWork} ngày lễ có ca — ca có định nghĩa giờ công / ngày công nên vẫn tính công`}>
                  <StatusBadge status="holidayCards" tone="danger" size="sm" label={`Công lễ: ${formatNumberVi(summary.holidayCards)}`} />
                </span>
              )}
              <span title="Tổng công chuẩn, gồm cả công lễ">
                <StatusBadge status="cards" tone="info" size="sm" label={`Công chuẩn: ${formatNumberVi(summary.cards)}`} />
              </span>
            </div>
          </header>

          {/* Lưới tháng (≥ md) */}
          <div className="hidden md:block" data-testid="ta-resolved-grid">
            <div className="grid grid-cols-7 gap-1 pb-1" aria-hidden>
              {ISO_WEEKDAYS.map((d) => (
                <div
                  key={d.iso}
                  className={cn('text-center text-[11px] font-semibold uppercase', d.iso >= 6 ? 'text-rose-500 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400')}
                >
                  {d.short}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: leadingBlanks }, (_, i) => (
                <div key={`blank-${i}`} aria-hidden className={cn(DAY_CELL_BOX, 'border-transparent')} />
              ))}
              {days.map((d, index) => {
                const kind = resolvedDayKind(d);
                const isToday = dateOnly(d.workDate) === today;
                return (
                  <DayPopover
                    key={d.workDate}
                    day={d}
                    today={today}
                    testId={`ta-day-${d.workDate.slice(0, 10)}`}
                    className={cn(
                      DAY_CELL_BOX,
                      'flex flex-col gap-1 short:gap-0.5',
                      DAY_KIND_CELL[kind],
                      isToday && 'ring-2 ring-primary',
                      !d.hasEmployment && 'opacity-50'
                    )}
                  >
                    <span className="flex items-start justify-between gap-1">
                      <span
                        className={cn(
                          'inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-xs font-semibold tabular-nums',
                          isToday
                            ? 'bg-primary text-primary-foreground'
                            : kind === 'Holiday'
                              ? 'text-rose-600 dark:text-rose-400'
                              : kind === 'Weekend'
                                ? 'text-slate-500 dark:text-slate-400'
                                : 'text-slate-700 dark:text-slate-200'
                        )}
                      >
                        {dayNumber(d, index)}
                      </span>
                      <ResolvedSourceBadge source={d.source} title={describeResolvedSource(d)} />
                    </span>
                    <ShiftSummary day={d} compact />
                    {d.holidayName && (
                      <span className="block truncate text-[11px] font-medium text-rose-600 dark:text-rose-300" title={d.holidayName}>
                        {d.holidayName}
                      </span>
                    )}
                    {kind === 'Compensatory' && <span className="block truncate text-[11px] font-medium text-sky-700 dark:text-sky-300">Làm bù</span>}
                  </DayPopover>
                );
              })}
            </div>
          </div>

          {/* Danh sách dọc (điện thoại) */}
          <ul className="divide-y divide-slate-100 md:hidden dark:divide-slate-800" data-testid="ta-resolved-list">
            {days.map((d) => {
              const kind = resolvedDayKind(d);
              const isToday = dateOnly(d.workDate) === today;
              const weekend = (d.isoDayOfWeek || 1) >= 6;
              return (
                <li key={d.workDate}>
                  <DayPopover
                    day={d}
                    today={today}
                    className={cn('flex w-full items-center gap-3 rounded-md px-1 py-2', isToday && 'bg-primary-soft/60', !d.hasEmployment && 'opacity-50')}
                  >
                    <span className="flex w-11 shrink-0 flex-col items-center">
                      <span className={cn('text-[11px] font-semibold uppercase', weekend ? 'text-rose-500 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400')}>
                        {ISO_WEEKDAYS[(d.isoDayOfWeek || 1) - 1]?.short}
                      </span>
                      <span
                        className={cn(
                          'inline-flex h-6 min-w-[24px] items-center justify-center rounded-full px-1 text-sm font-semibold tabular-nums',
                          isToday ? 'bg-primary text-primary-foreground' : kind === 'Holiday' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-100'
                        )}
                      >
                        {parseIsoDate(d.workDate)?.getDate()}
                      </span>
                    </span>
                    <span className={cn('h-8 w-1 shrink-0 rounded-full', DAY_KIND_DOT[kind])} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <ShiftSummary day={d} />
                      {d.holidayName && (
                        <span className="block truncate text-[11px] font-medium text-rose-600 dark:text-rose-300" title={d.holidayName}>
                          {d.holidayName}
                        </span>
                      )}
                      {kind === 'Compensatory' && <span className="block text-[11px] font-medium text-sky-700 dark:text-sky-300">Ngày làm bù</span>}
                    </span>
                    <ResolvedSourceBadge source={d.source} title={describeResolvedSource(d)} />
                  </DayPopover>
                </li>
              );
            })}
          </ul>

          {/* Chú giải — luôn một dòng (tràn thì cuộn ngang); màn thấp ẩn nhãn dài, toàn văn nằm ở tooltip */}
          <footer
            className="mt-2 flex min-w-0 items-center gap-x-3 overflow-x-auto whitespace-nowrap border-t border-slate-100 pt-2 text-[11px] text-slate-500 scrollbar-none short:mt-1.5 short:pt-1.5 dark:border-slate-800 dark:text-slate-400"
            title={LEGEND_TITLE}
            aria-label="Chú giải lịch"
          >
            {DAY_KINDS.map((k) => (
              <span key={k} className="inline-flex shrink-0 items-center gap-1.5">
                <span className={cn('h-2.5 w-2.5 rounded-full', DAY_KIND_DOT[k])} aria-hidden /> {RESOLVED_DAY_KIND_LABELS[k]}
              </span>
            ))}
            <span className="h-3 w-px shrink-0 bg-slate-200 dark:bg-slate-700" aria-hidden />
            {LEGEND_SOURCES.map((k) => (
              <span key={k} className="inline-flex shrink-0 items-center gap-1">
                <ResolvedSourceBadge source={k} />
                <span className="hidden xl:inline short:hidden">{RESOLVED_SOURCE_LABELS[k].long}</span>
              </span>
            ))}
            <span className="shrink-0 text-slate-400 dark:text-slate-500">· Bấm một ngày để xem chi tiết</span>
          </footer>
        </section>
      )}
    </div>
  );
};
