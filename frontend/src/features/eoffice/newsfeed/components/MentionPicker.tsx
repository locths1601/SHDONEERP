import { useEffect, useState } from 'react';
import { AtSign } from 'lucide-react';
import { useNewsfeedMentionCandidates } from '../hooks/useNewsfeed';
import type { NewsfeedMentionCandidate } from '../types';

interface Props {
  onPick: (person: NewsfeedMentionCandidate) => void;
  excludeIds?: string[];
  disabled?: boolean;
  /** Cỡ nhỏ cho ô bình luận. */
  compact?: boolean;
}

/** Nhắc tên @người (BT-S04): tìm theo tên hoặc mã nhân viên; người được nhắc nhận thông báo khi bài / bình luận được đăng. */
export function MentionPicker({ onPick, excludeIds = [], disabled, compact }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);
  const { data = [], isFetching } = useNewsfeedMentionCandidates(debounced, open);
  const list = data.filter((p) => !excludeIds.includes(p.userId));

  return (
    <div className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800 ${compact ? 'h-[26px] px-1.5 text-xs' : 'h-[30px] px-2 text-[13px]'}`}
        title="Nhắc tên đồng nghiệp"
        aria-label="Nhắc tên đồng nghiệp"
        aria-expanded={open}
      >
        <AtSign className="h-3.5 w-3.5" />
        {!compact && <span>Nhắc tên</span>}
      </button>
      {open && (
        <div className="absolute bottom-full left-0 z-30 mb-1 w-72 rounded-md border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
            placeholder="Tên hoặc mã nhân viên…"
            aria-label="Tìm người để nhắc tên"
            className="h-[26px] w-full rounded-md border border-slate-300 bg-white px-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <ul className="mt-1 max-h-56 overflow-y-auto" role="listbox" aria-label="Người có thể nhắc tên">
            {isFetching && list.length === 0 && <li className="px-2 py-1.5 text-xs text-slate-500">Đang tìm…</li>}
            {!isFetching && list.length === 0 && <li className="px-2 py-1.5 text-xs text-slate-500">Không tìm thấy người phù hợp.</li>}
            {list.map((p) => (
              <li key={p.userId}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="flex w-full min-w-0 items-baseline gap-1.5 rounded px-2 py-1.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                  onClick={() => {
                    onPick(p);
                    setOpen(false);
                    setSearch('');
                  }}
                >
                  <span className="truncate font-medium text-slate-800 dark:text-slate-100">{p.fullName}</span>
                  {p.employeeCode && <span className="shrink-0 font-mono text-2xs text-slate-500">{p.employeeCode}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
