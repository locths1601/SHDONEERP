import React, { useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Loader2, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSaveTask } from '../hooks';
import { addDays, friendlyDate, PRIORITY_LABELS, SESSION_LABELS, todayIso, type TaskPriority, type TaskSession } from '../types';

interface QuickAddTaskProps {
  defaultDate?: string;
  defaultSession?: TaskSession;
  placeholder?: string;
  /** Gọn (dùng trong cột buổi của "Hôm nay"). */
  compact?: boolean;
  className?: string;
  onCreated?: (id: string) => void;
}

/** Tách ký hiệu nhanh trong tiêu đề: !/!! ưu tiên, #sáng #chiều #cảngày buổi, @nay @mai @tuầnsau ngày. */
export const parseQuickTitle = (raw: string, defaults: { date: string; session: TaskSession }) => {
  let title = ` ${raw} `;
  let priority: TaskPriority = 'Normal';
  let session = defaults.session;
  let date = defaults.date;
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase();

  if (/\s!!(?=\s)/.test(title)) {
    priority = 'Urgent';
    title = title.replace(/\s!!(?=\s)/g, ' ');
  } else if (/\s!(?=\s)/.test(title)) {
    priority = 'High';
    title = title.replace(/\s!(?=\s)/g, ' ');
  }

  title = title.replace(/\s#(\S+)(?=\s)/g, (m, tag: string) => {
    const t = norm(tag);
    if (t === 'sang') { session = 'Morning'; return ' '; }
    if (t === 'chieu') { session = 'Afternoon'; return ' '; }
    if (t === 'cangay' || t === 'ca-ngay') { session = 'AllDay'; return ' '; }
    return m;
  });

  title = title.replace(/\s@(\S+)(?=\s)/g, (m, tag: string) => {
    const t = norm(tag);
    const today = todayIso();
    if (t === 'nay' || t === 'homnay') { date = today; return ' '; }
    if (t === 'mai' || t === 'ngaymai') { date = addDays(today, 1); return ' '; }
    if (t === 'kia') { date = addDays(today, 2); return ' '; }
    if (t === 'tuansau') {
      const d = new Date();
      date = addDays(today, 7 - ((d.getDay() + 6) % 7));
      return ' ';
    }
    return m;
  });

  return { title: title.replace(/\s+/g, ' ').trim(), priority, session, date };
};

/**
 * Thêm việc nhanh: gõ tiêu đề + Enter. Mặc định giao cho chính mình, theo ngày/buổi đang xem;
 * rà soát/duyệt và đầu mối có thể bổ sung sau trong chi tiết.
 */
export const QuickAddTask: React.FC<QuickAddTaskProps> = ({
  defaultDate,
  defaultSession = 'AllDay',
  placeholder,
  compact,
  className,
  onCreated,
}) => {
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const save = useSaveTask();
  const date = defaultDate ?? todayIso();
  const parsed = useMemo(() => parseQuickTitle(text, { date, session: defaultSession }), [text, date, defaultSession]);
  const hasTokens = text.trim().length > 0 && (parsed.priority !== 'Normal' || parsed.session !== defaultSession || parsed.date !== date);

  const submit = async () => {
    if (!parsed.title || save.isPending) return;
    try {
      const id = await save.mutateAsync({
        payload: {
          title: parsed.title.slice(0, 300),
          priority: parsed.priority,
          session: parsed.session,
          plannedDate: parsed.date,
          dueDate: parsed.date,
          overrideReviewFlow: false,
          requiresReview: false,
          requiresApproval: false,
          relations: [],
        },
      });
      setText('');
      onCreated?.(id);
      inputRef.current?.focus();
    } catch {
      // toast trong hook
    }
  };

  return (
    <div className={cn('min-w-0', className)}>
      <div
        className={cn(
          'flex items-center gap-2 rounded-md border border-dashed bg-white dark:bg-slate-900 transition-colors',
          'border-slate-300 dark:border-slate-700 focus-within:border-solid focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/20',
          compact ? 'h-[26px] px-2' : 'h-[33px] px-3'
        )}
      >
        {save.isPending ? <Loader2 className="w-4 h-4 animate-spin text-sky-500 shrink-0" /> : <Plus className="w-4 h-4 text-slate-400 shrink-0" />}
        <input
          ref={inputRef}
          value={text}
          maxLength={320}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void submit();
            }
            if (e.key === 'Escape') setText('');
          }}
          placeholder={placeholder ?? 'Thêm việc nhanh… (Enter để lưu)'}
          aria-label="Thêm việc nhanh"
          title="Ký hiệu nhanh: ! ưu tiên cao, !! khẩn cấp, #sáng #chiều, @mai @tuầnsau"
          className={cn('flex-1 min-w-0 bg-transparent outline-none placeholder:text-slate-400', compact ? 'text-xs' : 'text-sm')}
        />
        {text.trim() && (
          <button
            type="button"
            onClick={() => void submit()}
            className="shrink-0 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Lưu việc"
          >
            <CornerDownLeft className="w-3 h-3" /> Enter
          </button>
        )}
      </div>
      {hasTokens && (
        <div className="mt-1 flex flex-wrap gap-1 text-[11px] text-sky-700 dark:text-sky-300">
          {parsed.priority !== 'Normal' && <span className="rounded bg-sky-50 dark:bg-sky-950/40 px-1.5">{PRIORITY_LABELS[parsed.priority]}</span>}
          {parsed.session !== defaultSession && <span className="rounded bg-sky-50 dark:bg-sky-950/40 px-1.5">{SESSION_LABELS[parsed.session]}</span>}
          {parsed.date !== date && <span className="rounded bg-sky-50 dark:bg-sky-950/40 px-1.5">{friendlyDate(parsed.date)}</span>}
        </div>
      )}
    </div>
  );
};
