import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useBulkCandidates, useUserLookup, type BulkCandidate, type UserLookupItem } from './api';

/** Gõ tìm có độ trễ 300ms. */
function useDebounced(value: string, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return v;
}

interface ComboProps<T> {
  label: string;
  placeholder: string;
  selected: T | null;
  selectedLabel: (item: T) => React.ReactNode;
  onSelect: (item: T | null) => void;
  items: T[] | undefined;
  isLoading: boolean;
  term: string;
  setTerm: (v: string) => void;
  itemKey: (item: T) => string;
  renderItem: (item: T) => React.ReactNode;
  isDisabled?: (item: T) => string | null;
  emptyText: string;
  id: string;
  required?: boolean;
}

/** Ô tìm + danh sách gợi ý (không tự dựng bảng/menu riêng ngoài khung chứa có `relative`). */
function Combo<T>({ label, placeholder, selected, selectedLabel, onSelect, items, isLoading, term, setTerm, itemKey, renderItem, isDisabled, emptyText, id, required }: ComboProps<T>) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  return (
    <div className="relative min-w-0" ref={box}>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">{label}{required && <span className="text-rose-500"> *</span>}</label>
      {selected ? (
        <div className="flex min-h-[30px] items-center justify-between gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[13px] dark:border-slate-700 dark:bg-slate-900">
          <span className="min-w-0 truncate">{selectedLabel(selected)}</span>
          <button type="button" className="shrink-0 rounded p-0.5 text-slate-400 hover:text-slate-700" aria-label="Bỏ chọn" onClick={() => onSelect(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input id={id} value={term} onChange={(e) => { setTerm(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
            placeholder={placeholder} autoComplete="off"
            className="h-[30px] w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 text-[13px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-900" />
        </div>
      )}
      {open && !selected && (
        <div className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900" role="listbox">
          {isLoading ? (
            <p className="px-3 py-2 text-xs text-slate-400">Đang tìm…</p>
          ) : !items || items.length === 0 ? (
            <p className="px-3 py-2 text-xs text-slate-400">{emptyText}</p>
          ) : items.map((item) => {
            const disabledReason = isDisabled?.(item) ?? null;
            return (
              <button key={itemKey(item)} type="button" role="option" aria-selected={false} disabled={Boolean(disabledReason)} title={disabledReason ?? undefined}
                onClick={() => { onSelect(item); setOpen(false); setTerm(''); }}
                className="block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800">
                {renderItem(item)}
                {disabledReason && <span className="block text-xs text-amber-700">{disabledReason}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Chọn tài khoản đang hoạt động (thêm thành viên nhóm…). */
export const UserPicker: React.FC<{ value: UserLookupItem | null; onChange: (u: UserLookupItem | null) => void; label?: string; id?: string }> = ({
  value, onChange, label = 'Người dùng', id = 'user-picker',
}) => {
  const [term, setTerm] = useState('');
  const q = useDebounced(term.trim());
  const { data, isLoading } = useUserLookup(q, !value);
  return (
    <Combo<UserLookupItem> id={id} label={label} required placeholder="Tìm theo tên, tên đăng nhập, email, mã NV" selected={value} onSelect={onChange}
      selectedLabel={(u) => <><b>{u.fullName}</b> <span className="text-slate-500">· {u.username}</span></>}
      items={data} isLoading={isLoading} term={term} setTerm={setTerm} itemKey={(u) => u.id} emptyText="Không thấy tài khoản phù hợp."
      renderItem={(u) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium text-slate-800 dark:text-slate-100">{u.fullName}</span>
          <span className="block truncate text-xs text-slate-500">{u.username} · {u.email}{u.employeeCode ? ` · ${u.employeeCode}` : ''}</span>
        </span>
      )} />
  );
};

/** Chọn hồ sơ nhân sự chưa có tài khoản (chưa xóa, chưa nghỉ). */
export const EmployeeCandidatePicker: React.FC<{ value: BulkCandidate | null; onChange: (e: BulkCandidate | null) => void; label?: string; id?: string }> = ({
  value, onChange, label = 'Hồ sơ nhân sự', id = 'employee-picker',
}) => {
  const [term, setTerm] = useState('');
  const q = useDebounced(term.trim());
  const { data, isLoading } = useBulkCandidates(q, !value, 20);
  return (
    <Combo<BulkCandidate> id={id} label={label} placeholder="Tìm theo mã NV, họ tên, email công việc" selected={value} onSelect={onChange}
      selectedLabel={(e) => <><b>{e.employeeCode}</b> · {e.fullName}</>}
      items={data?.items} isLoading={isLoading} term={term} setTerm={setTerm} itemKey={(e) => e.employeeId}
      emptyText="Không thấy hồ sơ nào chưa có tài khoản."
      renderItem={(e) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium text-slate-800 dark:text-slate-100">{e.employeeCode} · {e.fullName}</span>
          <span className="block truncate text-xs text-slate-500">{[e.jobTitle, e.legalEntityName, e.workEmail ?? 'chưa có email công việc'].filter(Boolean).join(' · ')}</span>
        </span>
      )} />
  );
};
