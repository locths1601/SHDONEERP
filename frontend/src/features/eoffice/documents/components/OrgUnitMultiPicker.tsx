import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { SearchInput } from '@/components/common';
import { FIELD_LABEL } from '@/lib/controlSize';
import type { OutgoingOrgUnitOption } from '../types';

interface Props {
  label: string;
  options: OutgoingOrgUnitOption[];
  value: string[];
  /** Tên hiển thị cho phòng ban đã chọn nhưng không còn trong danh sách (đã ngừng hoạt động). */
  knownNames?: Record<string, string>;
  onChange: (ids: string[]) => void;
  max: number;
  disabled?: boolean;
  isLoading?: boolean;
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/** Thứ tự cây (cha trước con) kèm độ sâu để thụt lề; phòng có cha ngoài danh sách coi là gốc. */
export function orderAsTree(options: OutgoingOrgUnitOption[]): { option: OutgoingOrgUnitOption; depth: number }[] {
  const ids = new Set(options.map((o) => o.id));
  const children = new Map<string | null, OutgoingOrgUnitOption[]>();
  for (const o of options) {
    const parent = o.parentOrgUnitId && ids.has(o.parentOrgUnitId) ? o.parentOrgUnitId : null;
    children.set(parent, [...(children.get(parent) ?? []), o]);
  }
  const out: { option: OutgoingOrgUnitOption; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const o of children.get(parent) ?? []) {
      out.push({ option: o, depth });
      if (depth < 20) walk(o.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** Chọn nhiều phòng ban làm nơi nhận (gồm cả phòng con). Chọn phòng cha thì người ở phòng con cũng nhận. */
export function OrgUnitMultiPicker({ label, options, value, knownNames, onChange, max, disabled, isLoading }: Props) {
  const [search, setSearch] = useState('');
  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);
  const tree = useMemo(() => orderAsTree(options), [options]);
  const q = fold(search.trim());
  const candidates = tree.filter(({ option }) => !value.includes(option.id) && (!q || fold(`${option.name} ${option.code ?? ''}`).includes(q)));
  const full = value.length >= max;

  return (
    <div className="min-w-0">
      <span className={FIELD_LABEL}>{label}</span>
      {value.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1">
          {value.map((id) => (
            <span key={id} className="inline-flex max-w-full items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-xs text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
              <span className="truncate">{byId.get(id)?.name ?? knownNames?.[id] ?? 'Phòng ban không còn hoạt động'}</span>
              {!disabled && (
                <button type="button" aria-label={`Bỏ ${byId.get(id)?.name ?? 'phòng ban'}`} className="shrink-0 hover:text-rose-600"
                  onClick={() => onChange(value.filter((x) => x !== id))}>
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      {!disabled && (
        <>
          <SearchInput size="md" value={search} onChange={setSearch} onClear={() => setSearch('')}
            placeholder="Tìm phòng ban…" aria-label={`Tìm ${label.toLowerCase()}`} />
          <ul className="mt-1 max-h-40 overflow-y-auto rounded-md border border-slate-200 dark:border-slate-800" role="listbox" aria-label="Phòng ban có thể chọn">
            {isLoading && <li className="px-3 py-2 text-xs text-slate-500">Đang tải…</li>}
            {!isLoading && full && <li className="px-3 py-2 text-xs text-slate-500">Đã chọn tối đa {max} phòng ban.</li>}
            {!isLoading && !full && candidates.length === 0 && <li className="px-3 py-2 text-xs text-slate-500">Không có phòng ban phù hợp.</li>}
            {!full && candidates.slice(0, 100).map(({ option, depth }) => (
              <li key={option.id}>
                <button type="button" role="option" aria-selected={false}
                  className="block w-full truncate px-3 py-1.5 text-left text-sm hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
                  style={{ paddingLeft: `${0.75 + (q ? 0 : depth) * 1}rem` }}
                  onClick={() => { onChange([...value, option.id]); setSearch(''); }}>
                  {option.name}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
