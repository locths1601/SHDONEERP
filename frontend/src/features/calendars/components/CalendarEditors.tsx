import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calculator, CalendarDays, Clock, Copy, Info, MapPin, Plus, Trash2, Wand2, X } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { Input, DatePicker, DateTimePicker } from '@/components/common/Input';
import { TimePicker } from '@/components/common/TimePicker';
import { CustomSelect } from '@/components/common/CustomSelect';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { Switch } from '@/components/ui/switch';
import { FIELD_ERROR, FIELD_HELP, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { BranchSelect, BusinessUnitSelect, LegalEntitySelect } from '@/features/crm/components/CrmUi';
import {
  addRange,
  calendarErrorMessage,
  copyDayTo,
  formatDateVi,
  formatDuration,
  formatInTimeZone,
  hasAssignment,
  holidayDate,
  holidaysOfYear,
  holidayYears,
  localToUtcIso,
  nowLocalInTimeZone,
  PRESET_MON_SAT_8_18,
  PREVIEW_MINUTE_PRESETS,
  rangesOfDay,
  SCOPE_LABELS,
  SCOPE_ORDER,
  sortAssignments,
  summarizeWeek,
  timeZoneLabel,
  validateHours,
  validateNewHoliday,
  validatePreviewMinutes,
  WEEK_ORDER,
  WEEKDAY_FULL,
  weekdayOfDate,
  weeklyMinutes,
} from '../helpers';
import { useCalendarPreview } from '../hooks';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { businessUnitService } from '@/features/organization/services/businessUnitService';
import { branchService } from '@/features/organization/services/branchService';
import type { BusinessCalendarAssignmentDto, BusinessCalendarHolidayDto, BusinessCalendarHourDto, CalendarPreviewResultDto, CalendarScopeType } from '../types';

const SectionHeader: React.FC<{ icon: React.ReactNode; title: string; meta?: React.ReactNode; actions?: React.ReactNode }> = ({ icon, title, meta, actions }) => (
  <div className="flex items-center gap-2 min-w-0">
    <span className="w-6 h-6 rounded-md bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">{icon}</span>
    <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate">{title}</h3>
    {meta && <span className="hidden sm:inline text-xs text-slate-500 tabular-nums truncate">{meta}</span>}
    {actions && <div className="ml-auto flex items-center gap-1.5 shrink-0">{actions}</div>}
  </div>
);

// ------------------------------------------------------------------ giờ làm việc theo thứ

export const WeeklyHoursEditor: React.FC<{ hours: BusinessCalendarHourDto[]; onChange: (h: BusinessCalendarHourDto[]) => void; disabled?: boolean; showErrors?: boolean }> = ({
  hours,
  onChange,
  disabled,
  showErrors,
}) => {
  const errors = validateHours(hours);
  const total = weeklyMinutes(hours);

  const replaceDay = (day: number, ranges: BusinessCalendarHourDto[]) => onChange([...hours.filter((h) => h.dayOfWeek !== day), ...ranges]);

  return (
    <section className={FORM_SECTION} aria-label="Giờ làm việc theo thứ">
      <SectionHeader
        icon={<Clock className="w-3.5 h-3.5" />}
        title="Giờ làm việc theo thứ"
        meta={`${formatDuration(total)} / tuần`}
        actions={
          !disabled && (
            <>
              <Button size="sm" variant="outline" icon={Wand2} onClick={() => onChange(PRESET_MON_SAT_8_18)} title="Đặt 08:00–18:00 từ Thứ hai đến Thứ bảy, Chủ nhật nghỉ">
                <span className="hidden sm:inline">08:00–18:00 T2–T7</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={Copy}
                disabled={rangesOfDay(hours, 1).length === 0}
                onClick={() => onChange(copyDayTo(hours, 1, [2, 3, 4, 5]))}
                title="Chép khung giờ Thứ hai sang Thứ ba – Thứ sáu"
                aria-label="Chép T2 sang T3–T6"
              >
                <span className="hidden lg:inline">Chép T2 → T3–T6</span>
              </Button>
            </>
          )
        }
      />
      <p className={FIELD_HELP + ' !mt-0'}>
        Một ngày có thể có nhiều khoảng (vd. nghỉ trưa 12:00–13:30). Ngày không có khoảng nào là ngày nghỉ. Tóm tắt: <span className="font-medium">{summarizeWeek(hours)}</span>
      </p>
      {showErrors && errors._ && <p className={FIELD_ERROR}>{errors._}</p>}
      <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-md border border-slate-200 dark:border-slate-800">
        {WEEK_ORDER.map((day) => {
          const ranges = rangesOfDay(hours, day);
          return (
            <div key={day} className="flex flex-col sm:flex-row sm:items-start gap-1.5 sm:gap-3 px-2 sm:px-3 py-2 short:py-1.5">
              <div className="sm:w-24 shrink-0 flex items-center gap-2 sm:h-8">
                <span className={cn('text-[13px] font-semibold', day === 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-100')}>{WEEKDAY_FULL[day]}</span>
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                {ranges.length === 0 && <div className="h-8 flex items-center text-xs text-slate-400 italic">Nghỉ</div>}
                {ranges.map((r, i) => {
                  const err = errors[`${day}:${i}`];
                  const update = (p: Partial<BusinessCalendarHourDto>) => replaceDay(day, ranges.map((x, j) => (j === i ? { ...x, ...p } : x)));
                  return (
                    <div key={`${day}-${i}`}>
                      <div className="flex items-center gap-1.5">
                        <TimePicker size="sm" value={r.start} onChange={(v) => update({ start: v })} disabled={disabled} isClearable={false} containerClassName="w-[144px] max-sm:w-auto max-sm:flex-1 max-sm:min-w-0" step={30} />
                        <span className="text-slate-400 text-xs">–</span>
                        <TimePicker size="sm" value={r.end} onChange={(v) => update({ end: v })} disabled={disabled} isClearable={false} containerClassName="w-[144px] max-sm:w-auto max-sm:flex-1 max-sm:min-w-0" step={30} />
                        {!disabled && (
                          <IconButton
                            icon={X}
                            size="xs"
                            label={`Xoá khoảng ${r.start}–${r.end} ${WEEKDAY_FULL[day]}`}
                            onClick={() => replaceDay(day, ranges.filter((_, j) => j !== i))}
                          />
                        )}
                      </div>
                      {err && <p className={FIELD_ERROR}>{err}</p>}
                    </div>
                  );
                })}
              </div>
              {!disabled && (
                <Button size="sm" variant="ghost" icon={Plus} onClick={() => onChange(addRange(hours, day))} className="self-start" aria-label={`Thêm khoảng giờ ${WEEKDAY_FULL[day]}`} title={`Thêm khoảng giờ ${WEEKDAY_FULL[day]}`}>
                  <span className="hidden md:inline">Thêm khoảng</span>
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};

// ------------------------------------------------------------------ ngày nghỉ theo năm

export const HolidaysEditor: React.FC<{ holidays: BusinessCalendarHolidayDto[]; onChange: (h: BusinessCalendarHolidayDto[]) => void; disabled?: boolean }> = ({
  holidays,
  onChange,
  disabled,
}) => {
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [draft, setDraft] = useState({ date: '', name: '', isWorkingDay: false });
  const [error, setError] = useState<string | null>(null);
  const years = useMemo(() => holidayYears(holidays, currentYear), [holidays, currentYear]);
  const rows = holidaysOfYear(holidays, year);

  const add = () => {
    const msg = validateNewHoliday(holidays, draft);
    if (msg) {
      setError(msg);
      return;
    }
    onChange([...holidays, { id: null, date: draft.date, name: draft.name.trim(), isWorkingDay: draft.isWorkingDay }]);
    setYear(Number(draft.date.slice(0, 4)));
    setDraft({ date: '', name: '', isWorkingDay: false });
    setError(null);
  };

  const update = (date: string, p: Partial<BusinessCalendarHolidayDto>) => onChange(holidays.map((h) => (holidayDate(h) === date ? { ...h, ...p } : h)));
  const remove = (date: string) => onChange(holidays.filter((h) => holidayDate(h) !== date));

  return (
    <section className={FORM_SECTION} aria-label="Ngày nghỉ theo năm">
      <SectionHeader
        icon={<CalendarDays className="w-3.5 h-3.5" />}
        title="Ngày nghỉ & làm bù"
        meta={`${rows.length} ngày năm ${year}`}
        actions={
          <CustomSelect
            size="sm"
            ariaLabel="Chọn năm"
            options={years.map((y) => ({ value: String(y), label: `Năm ${y}` }))}
            value={String(year)}
            onChange={(v) => setYear(Number(v))}
            containerClassName="w-28"
            align="right"
          />
        }
      />
      <p className={FIELD_HELP + ' !mt-0'}>
        Ngày nghỉ không tính giờ làm việc. Bật <span className="font-medium">Làm bù</span> cho ngày đi làm bù (vd. Thứ bảy làm bù Tết) — ngày đó tính theo giờ của Thứ hai.
      </p>
      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-300 dark:border-slate-700 px-3 py-4 text-center text-xs text-slate-500">Chưa khai báo ngày nghỉ năm {year}.</div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
          <div className="relative min-w-full">
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="px-3 py-1.5 text-left whitespace-nowrap">Ngày</th>
                  <th className="px-3 py-1.5 text-left min-w-[120px] sm:min-w-[180px]">Tên</th>
                  <th className="px-3 py-1.5 text-center whitespace-nowrap">Làm bù</th>
                  {!disabled && <th className="px-2 py-1.5 w-10" aria-label="Thao tác" />}
                </tr>
              </thead>
              <tbody>
                {rows.map((h) => {
                  const d = holidayDate(h);
                  return (
                    <tr key={d} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="px-3 py-1 whitespace-nowrap tabular-nums">
                        {formatDateVi(d)} <span className="text-[11px] text-slate-500">{weekdayOfDate(d)}</span>
                      </td>
                      <td className="px-3 py-1">
                        {disabled ? (
                          h.name
                        ) : (
                          <Input controlSize="sm" value={h.name} maxLength={200} onChange={(e) => update(d, { name: e.target.value })} aria-label={`Tên ngày ${formatDateVi(d)}`} />
                        )}
                      </td>
                      <td className="px-3 py-1 text-center">
                        <Switch checked={h.isWorkingDay} disabled={disabled} onCheckedChange={(v) => update(d, { isWorkingDay: v })} aria-label={`Làm bù ngày ${formatDateVi(d)}`} />
                      </td>
                      {!disabled && (
                        <td className="px-2 py-1 text-right">
                          <IconButton icon={Trash2} size="sm" label={`Xoá ngày ${formatDateVi(d)}`} onClick={() => remove(d)} />
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {!disabled && (
        <div>
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <DatePicker label="Ngày" size="sm" value={draft.date} onChange={(v) => setDraft((d) => ({ ...d, date: v }))} containerClassName="sm:w-40" />
            <div className="flex-1 min-w-0">
              <Input
                label="Tên ngày nghỉ"
                controlSize="sm"
                value={draft.name}
                maxLength={200}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    add();
                  }
                }}
                placeholder="Giỗ Tổ Hùng Vương"
              />
            </div>
            <label className="flex items-center gap-2 h-[26px] text-xs text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
              <Switch checked={draft.isWorkingDay} onCheckedChange={(v) => setDraft((d) => ({ ...d, isWorkingDay: v }))} aria-label="Ngày làm bù" />
              Làm bù
            </label>
            <Button size="sm" variant="outline" icon={Plus} onClick={add} className="shrink-0">
              Thêm ngày
            </Button>
          </div>
          {error && <p className={FIELD_ERROR}>{error}</p>}
        </div>
      )}
    </section>
  );
};

// ------------------------------------------------------------------ gán phạm vi

/** Tên pháp nhân / khối / chi nhánh theo id — dùng chung cache với các ô chọn tổ chức (CrmUi). */
const useScopeNameResolver = () => {
  const le = useQuery({ queryKey: ['legal-entities', 'lookup'], queryFn: () => legalEntityService.getLookup(), staleTime: 1000 * 60 * 10 });
  const bu = useQuery({
    queryKey: ['business-units', 'crm-lookup', null],
    queryFn: () => businessUnitService.getPaged({ pageSize: 100, status: 'Active' }),
    staleTime: 1000 * 60 * 10,
  });
  const br = useQuery({ queryKey: ['branches', 'lookup', undefined, undefined], queryFn: () => branchService.getLookup(undefined, undefined), staleTime: 1000 * 60 * 10 });
  return (type: CalendarScopeType, id: string): string | null => {
    const list: Array<{ id: string; name: string }> =
      type === 'LegalEntity' ? le.data ?? [] : type === 'BusinessUnit' ? bu.data?.items ?? [] : br.data ?? [];
    return list.find((x) => x.id === id)?.name ?? null;
  };
};

export const AssignmentsEditor: React.FC<{
  assignments: BusinessCalendarAssignmentDto[];
  onChange: (a: BusinessCalendarAssignmentDto[]) => void;
  disabled?: boolean;
}> = ({ assignments, onChange, disabled }) => {
  const [scopeType, setScopeType] = useState<CalendarScopeType>('BusinessUnit');
  const [error, setError] = useState<string | null>(null);
  const rows = sortAssignments(assignments);
  const resolveName = useScopeNameResolver();

  const add = (scopeId: string) => {
    if (!scopeId) return;
    if (hasAssignment(assignments, scopeType, scopeId)) {
      setError(`${SCOPE_LABELS[scopeType]} này đã được gán.`);
      return;
    }
    setError(null);
    onChange([...assignments, { id: null, scopeType, scopeId, scopeName: resolveName(scopeType, scopeId) }]);
  };

  const pickerProps = {
    value: null,
    onChange: (v: string) => add(v),
    size: 'sm' as const,
    isClearable: false,
    ariaLabel: `Chọn ${SCOPE_LABELS[scopeType].toLowerCase()} để gán`,
    containerClassName: 'flex-1 min-w-0',
  };

  return (
    <section className={FORM_SECTION} aria-label="Phạm vi áp dụng">
      <SectionHeader icon={<MapPin className="w-3.5 h-3.5" />} title="Áp dụng cho" meta={`${rows.length} phạm vi`} />
      <p className={FIELD_HELP + ' !mt-0'}>Thứ tự phân giải lịch: chi nhánh → khối → pháp nhân → lịch mặc định. Một phạm vi chỉ nên gán một lịch.</p>
      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-300 dark:border-slate-700 px-3 py-3 text-center text-xs text-slate-500">
          Chưa gán phạm vi nào{' '}— lịch chỉ dùng khi là lịch mặc định hoặc được chọn trực tiếp.
        </div>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {rows.map((a) => (
            <li
              key={`${a.scopeType}:${a.scopeId}`}
              className="inline-flex items-center gap-1.5 h-7 pl-2 pr-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs max-w-full"
            >
              <span className="text-[10px] font-semibold uppercase text-slate-500 shrink-0">{SCOPE_LABELS[a.scopeType]}</span>
              <span className="truncate text-slate-800 dark:text-slate-100" title={a.scopeName ?? a.scopeId}>
                {a.scopeName ?? resolveName(a.scopeType, a.scopeId) ?? `${a.scopeId.slice(0, 8)}…`}
              </span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => onChange(assignments.filter((x) => !(x.scopeType === a.scopeType && x.scopeId === a.scopeId)))}
                  className="h-5 w-5 inline-flex items-center justify-center rounded text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                  aria-label={`Bỏ gán ${SCOPE_LABELS[a.scopeType]} ${a.scopeName ?? ''}`}
                  title="Bỏ gán"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <ChoiceButtons
              size="sm"
              ariaLabel="Loại phạm vi"
              value={scopeType}
              options={SCOPE_ORDER.map((s) => ({ value: s, label: SCOPE_LABELS[s] }))}
              onChange={(v) => {
                setScopeType(v);
                setError(null);
              }}
            />
            {scopeType === 'LegalEntity' && <LegalEntitySelect {...pickerProps} placeholder="Chọn pháp nhân để gán" />}
            {scopeType === 'BusinessUnit' && <BusinessUnitSelect {...pickerProps} placeholder="Chọn khối để gán" />}
            {scopeType === 'Branch' && <BranchSelect {...pickerProps} placeholder="Chọn chi nhánh để gán" />}
          </div>
          {error && <p className={FIELD_ERROR}>{error}</p>}
        </div>
      )}
    </section>
  );
};

// ------------------------------------------------------------------ thử tính hạn

export const CalendarPreviewBox: React.FC<{ calendarId: string | null; timeZoneId: string; dirty: boolean }> = ({ calendarId, timeZoneId, dirty }) => {
  const preview = useCalendarPreview();
  const [start, setStart] = useState(() => nowLocalInTimeZone(timeZoneId));
  const [minutes, setMinutes] = useState('240');
  const [result, setResult] = useState<CalendarPreviewResultDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const minutesError = validatePreviewMinutes(minutes);

  const run = async () => {
    setError(null);
    setResult(null);
    const startUtc = localToUtcIso(start, timeZoneId);
    if (!startUtc) {
      setError('Chọn thời điểm bắt đầu.');
      return;
    }
    if (minutesError || !calendarId) return;
    try {
      setResult(await preview.mutateAsync({ calendarId, startUtc, minutes: Number(minutes) }));
    } catch (e) {
      setError(calendarErrorMessage(e, 'Không tính được hạn.'));
    }
  };

  const tz = result?.timeZoneId || timeZoneId;
  const eff = formatInTimeZone(result?.effectiveStartUtc, tz);
  const due = formatInTimeZone(result?.dueUtc, tz);

  return (
    <section className={FORM_SECTION} aria-label="Thử tính hạn">
      <SectionHeader icon={<Calculator className="w-3.5 h-3.5" />} title="Thử tính hạn" meta={timeZoneLabel(timeZoneId)} />
      <p className={cn(FIELD_HELP, '!mt-0 flex items-start gap-1.5')}>
        <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
        <span>
          Hạn = thời điểm bắt đầu + N phút <span className="font-medium">làm việc</span>: chỉ đếm trong khung giờ làm (vd. 08:00–18:00), bỏ qua ban đêm, ngày nghỉ trong tuần (Chủ nhật) và ngày lễ; ngày làm bù được tính. Bắt đầu ngoài giờ làm thì dời tới đầu ca kế tiếp.
        </span>
      </p>
      {!calendarId ? (
        <p className="text-xs text-slate-500 italic">Lưu lịch trước để thử tính hạn.</p>
      ) : (
        <>
          {dirty && <p className="text-[11px] text-amber-700 dark:text-amber-300">Có thay đổi chưa lưu — phép tính dùng bản lịch đã lưu trên máy chủ.</p>}
          <div className="flex flex-col md:flex-row md:items-end gap-2">
            <DateTimePicker label={`Bắt đầu (giờ ${timeZoneLabel(timeZoneId).replace(/^Giờ /, '')})`} size="sm" value={start} onChange={setStart} containerClassName="md:w-60" />
            <div className="md:w-36">
              <Input
                label="Số phút làm việc"
                controlSize="sm"
                type="number"
                min={0}
                max={86400}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                className="text-right tabular-nums"
                error={minutesError ?? undefined}
              />
            </div>
            <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] md:h-8">
              {PREVIEW_MINUTE_PRESETS.map((p) => (
                <button
                  key={p.minutes}
                  type="button"
                  onClick={() => setMinutes(String(p.minutes))}
                  className={cn(
                    'h-[23px] px-2 rounded-md border text-xs whitespace-nowrap cursor-pointer shrink-0',
                    Number(minutes) === p.minutes
                      ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <Button size="sm" icon={Calculator} loading={preview.isPending} disabled={Boolean(minutesError)} onClick={() => void run()} className="md:ml-auto shrink-0">
              Tính hạn
            </Button>
          </div>
          {error && <p className={FIELD_ERROR}>{error}</p>}
          {result && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" aria-live="polite">
              <div className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2">
                <div className="text-[11px] uppercase font-semibold text-slate-500">Bắt đầu tính từ</div>
                <div className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-50">{eff.text}</div>
                <div className="text-[11px] text-slate-500">{eff.weekday}</div>
              </div>
              <div className="rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 px-3 py-2">
                <div className="text-[11px] uppercase font-semibold text-emerald-700 dark:text-emerald-300">Hạn sau {formatDuration(Number(minutes))} làm việc</div>
                <div className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-50">{due.text}</div>
                <div className="text-[11px] text-slate-500">
                  {due.weekday} · lịch {result.calendarCode} · {timeZoneLabel(tz)}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
