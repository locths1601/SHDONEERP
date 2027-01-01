import { useEffect, useState } from 'react';
import { Building2, UserPlus, X } from 'lucide-react';
import { CustomSelect } from '@/components/common';
import { FIELD_LABEL } from '@/lib/controlSize';
import { calendarService } from '../calendarService';
import { useCalendarOrgUnits, useCalendarUserSearch } from '../hooks/useCalendar';
import type { CalendarUserCandidate } from '../types';

export interface Person {
  userId: string;
  fullName: string;
  employeeCode: string | null;
}

interface Props {
  people: Person[];
  onChange: (people: Person[]) => void;
  /** Người không gỡ được (người chủ trì). */
  lockedIds?: string[];
  /** Người đang bận trong khung giờ đã chọn (hiện dấu cảnh báo). */
  busyIds?: string[];
  max?: number;
}

const toPerson = (c: CalendarUserCandidate): Person => ({ userId: c.userId, fullName: c.fullName, employeeCode: c.employeeCode });

/** Chọn người tham gia (LCT-03): tìm theo tên / mã nhân viên, hoặc thêm cả phòng ban. */
export function PeoplePicker({ people, onChange, lockedIds = [], busyIds = [], max = 200 }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [addingUnit, setAddingUnit] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);
  const { data = [], isFetching } = useCalendarUserSearch(debounced, null, open);
  const units = useCalendarOrgUnits(open);
  const chosen = new Set(people.map((p) => p.userId));
  const list = data.filter((p) => !chosen.has(p.userId));

  const add = (items: Person[]) => {
    const merged = [...people];
    for (const p of items) if (!merged.some((m) => m.userId === p.userId)) merged.push(p);
    onChange(merged.slice(0, max));
  };

  const addUnit = async (orgUnitId: string) => {
    setAddingUnit(true);
    try {
      add((await calendarService.searchUsers('', orgUnitId)).map(toPerson));
    } finally {
      setAddingUnit(false);
    }
  };

  return (
    <div>
      <span className={FIELD_LABEL}>Người tham gia ({people.length})</span>
      <ul className="flex flex-wrap gap-1" aria-label="Người tham gia">
        {people.map((p) => {
          const locked = lockedIds.includes(p.userId);
          const busy = busyIds.includes(p.userId);
          return (
            <li
              key={p.userId}
              className={`inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs ${busy ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200' : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}
              title={busy ? `${p.fullName} đang có lịch khác trong khung giờ này` : p.fullName}
            >
              <span className="truncate">{p.fullName}</span>
              {p.employeeCode && <span className="shrink-0 font-mono text-2xs opacity-70">{p.employeeCode}</span>}
              {locked ? (
                <span className="text-2xs opacity-70">· chủ trì</span>
              ) : (
                <button type="button" className="rounded p-0.5 hover:bg-black/5" aria-label={`Bỏ ${p.fullName}`} onClick={() => onChange(people.filter((x) => x.userId !== p.userId))}>
                  <X className="h-3 w-3" />
                </button>
              )}
            </li>
          );
        })}
        <li className="relative">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            disabled={people.length >= max}
            className="inline-flex h-[23px] items-center gap-1 rounded-md border border-dashed border-slate-300 px-1.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-expanded={open}
          >
            <UserPlus className="h-3.5 w-3.5" /> Thêm người
          </button>
          {open && (
            <div className="absolute left-0 top-full z-30 mt-1 w-80 max-w-[85vw] rounded-md border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
                placeholder="Tên hoặc mã nhân viên…"
                aria-label="Tìm người tham gia"
                className="h-[26px] w-full rounded-md border border-slate-300 bg-white px-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <ul className="mt-1 max-h-52 overflow-y-auto" role="listbox" aria-label="Người có thể mời">
                {isFetching && list.length === 0 && <li className="px-2 py-1.5 text-xs text-slate-500">Đang tìm…</li>}
                {!isFetching && list.length === 0 && <li className="px-2 py-1.5 text-xs text-slate-500">Không tìm thấy người phù hợp.</li>}
                {list.map((p) => (
                  <li key={p.userId}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="flex w-full min-w-0 items-baseline gap-1.5 rounded px-2 py-1.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                      onClick={() => add([toPerson(p)])}
                      title={[p.jobTitle, p.orgUnitName].filter(Boolean).join(' · ') || undefined}
                    >
                      <span className="truncate font-medium text-slate-800 dark:text-slate-100">{p.fullName}</span>
                      {p.employeeCode && <span className="shrink-0 font-mono text-2xs text-slate-500">{p.employeeCode}</span>}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-1 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                <CustomSelect
                  size="sm"
                  searchable
                  ariaLabel="Thêm cả phòng ban"
                  icon={<Building2 className="h-3.5 w-3.5" />}
                  value=""
                  placeholder={addingUnit ? 'Đang thêm…' : 'Thêm cả phòng ban…'}
                  disabled={addingUnit}
                  onChange={(id) => id && void addUnit(id)}
                  options={(units.data ?? []).map((u) => ({ value: u.id, label: u.name, sublabel: `${u.legalEntityName} · ${u.memberCount} người`, group: u.legalEntityName }))}
                />
              </div>
            </div>
          )}
        </li>
      </ul>
    </div>
  );
}
