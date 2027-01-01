import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { Input } from '@/components/common';
import { FIELD_ERROR, FIELD_LABEL } from '@/lib/controlSize';
import type { IncomingAssigneeCandidate } from '../types';

export interface PickedPerson {
  userId: string;
  fullName: string;
  employeeCode: string | null;
}

interface Props {
  label: string;
  value: PickedPerson[];
  onChange: (people: PickedPerson[]) => void;
  /** Khoá truy vấn gợi ý (không gồm chuỗi tìm). */
  queryKey: readonly unknown[];
  /** Gọi API gợi ý theo chuỗi tìm (máy chủ lọc theo quyền). */
  fetcher: (search: string) => Promise<IncomingAssigneeCandidate[]>;
  exclude?: string[];
  single?: boolean;
  /** Danh sách có thứ tự (người duyệt): hiện số thứ tự và nút lên / xuống. */
  orderable?: boolean;
  required?: boolean;
  max?: number;
  error?: string | null;
  disabled?: boolean;
}

/**
 * Tìm người theo tên / mã NV; chỉ hiện người máy chủ trả về (đã lọc theo quyền tại pháp nhân).
 * Gợi ý nằm trong luồng (không nổi) để thân hộp thoại / ngăn kéo cuộn được, không bị cắt.
 */
export function PersonPicker({ label, value, onChange, queryKey, fetcher, exclude = [], single, orderable, required, max = 30, error, disabled }: Props) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search.trim()), 250);
    return () => window.clearTimeout(t);
  }, [search]);
  const result = useQuery({
    queryKey: [...queryKey, debounced],
    queryFn: () => fetcher(debounced),
    enabled: open && !disabled,
    staleTime: 30_000,
    retry: false,
  });
  const chosen = new Set([...value.map((p) => p.userId), ...exclude]);
  const list = (result.data ?? []).filter((c) => !chosen.has(c.userId));
  const full = !single && value.length >= max;

  const pick = (c: IncomingAssigneeCandidate) => {
    const p = { userId: c.userId, fullName: c.fullName, employeeCode: c.employeeCode };
    onChange(single ? [p] : [...value, p]);
    setSearch('');
    if (single) setOpen(false);
  };
  const move = (index: number, delta: number) => {
    const next = [...value];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    onChange(next);
  };

  return (
    <div className="min-w-0">
      <span className={FIELD_LABEL}>{label}{required && <span className="text-rose-500"> *</span>}</span>
      {value.length > 0 && (
        <ul className={orderable ? 'mb-1.5 space-y-1' : 'mb-1.5 flex flex-wrap gap-1.5'} aria-label={label}>
          {value.map((p, i) => (
            <li key={p.userId}
              className="inline-flex max-w-full items-center gap-1 rounded-md border border-slate-200 bg-slate-50 py-0.5 pl-2 pr-1 text-[13px] dark:border-slate-700 dark:bg-slate-800">
              {orderable && <span className="w-4 shrink-0 text-xs tabular-nums text-muted-foreground">{i + 1}.</span>}
              <span className="truncate">{p.fullName}</span>
              {p.employeeCode && <span className="text-xs text-muted-foreground">{p.employeeCode}</span>}
              {orderable && !disabled && (
                <>
                  <button type="button" disabled={i === 0} aria-label={`Đưa ${p.fullName} lên trước`} onClick={() => move(i, -1)}
                    className="rounded p-0.5 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-700">
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button type="button" disabled={i === value.length - 1} aria-label={`Đưa ${p.fullName} xuống sau`} onClick={() => move(i, 1)}
                    className="rounded p-0.5 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-700">
                    <ArrowDown className="h-3 w-3" />
                  </button>
                </>
              )}
              {!disabled && (
                <button type="button" className="rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700" aria-label={`Bỏ ${p.fullName}`}
                  onClick={() => onChange(value.filter((v) => v.userId !== p.userId))}>
                  <X className="h-3 w-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && (single ? value.length === 0 || open : !full) && (
        <div>
          <Input
            aria-label={`Tìm ${label.toLowerCase()}`}
            placeholder="Gõ tên hoặc mã nhân viên…"
            value={search}
            onFocus={() => setOpen(true)}
            onChange={(e) => { setSearch(e.target.value); setOpen(true); }}
            onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          />
          {open && (
            <ul role="listbox" aria-label={`Gợi ý ${label.toLowerCase()}`}
              className="mt-1 max-h-48 w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              {result.isFetching && list.length === 0 && <li className="px-3 py-1.5 text-[13px] text-muted-foreground">Đang tìm…</li>}
              {!result.isFetching && list.length === 0 && <li className="px-3 py-1.5 text-[13px] text-muted-foreground">Không có người phù hợp.</li>}
              {list.map((c) => (
                <li key={c.userId} role="option" aria-selected={false}>
                  <button type="button" className="flex w-full min-w-0 items-baseline gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-slate-100 dark:hover:bg-slate-800"
                    onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)}>
                    <span className="truncate font-medium">{c.fullName}</span>
                    {c.employeeCode && <span className="shrink-0 text-xs text-muted-foreground">{c.employeeCode}</span>}
                    {c.orgUnitName && <span className="min-w-0 truncate text-xs text-muted-foreground">{c.orgUnitName}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <p className={FIELD_ERROR}>{error}</p>}
    </div>
  );
}
