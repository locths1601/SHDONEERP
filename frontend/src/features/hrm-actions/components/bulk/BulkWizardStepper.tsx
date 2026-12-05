import React from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { StepId } from './bulkModel';

export const BULK_STEPS: { id: StepId; label: string; short: string }[] = [
  { id: 1, label: 'Loại biến động & căn cứ', short: 'Loại biến động' },
  { id: 2, label: 'Chọn đối tượng', short: 'Đối tượng' },
  { id: 3, label: 'Thiết lập thay đổi', short: 'Thiết lập' },
  { id: 4, label: 'Kiểm tra & trình duyệt', short: 'Kiểm tra' },
];

export type StepVisualState = 'done' | 'current' | 'error' | 'upcoming';

interface Props {
  current: StepId;
  states: Record<StepId, StepVisualState>;
  canGo: (step: StepId) => boolean;
  onGo: (step: StepId) => void;
}

/**
 * Stepper 4 bước trong header drawer: số / dấu xong / dấu lỗi + nhãn; bấm để quay lại bước đã qua
 * (hoặc tới bước kế tiếp khi các bước trước hợp lệ). Hẹp: chỉ hiện nhãn của bước đang làm.
 */
export const BulkWizardStepper: React.FC<Props> = ({ current, states, canGo, onGo }) => (
  <ol aria-label="Các bước tạo đợt" className="flex min-w-0 items-center gap-1">
    {BULK_STEPS.map((s, idx) => {
      const st = s.id === current ? 'current' : states[s.id];
      const enabled = s.id !== current && canGo(s.id);
      return (
        <li key={s.id} className={cn('flex min-w-0 items-center gap-1', s.id === current ? 'shrink-0' : 'shrink')}>
          {idx > 0 && <span aria-hidden className="h-px w-3 shrink-0 bg-slate-300 lg:w-5 dark:bg-slate-700" />}
          <button
            type="button"
            disabled={!enabled}
            onClick={() => onGo(s.id)}
            aria-current={s.id === current ? 'step' : undefined}
            title={`Bước ${s.id}: ${s.label}${st === 'error' ? ' (cần xử lý)' : st === 'done' ? ' (đã xong)' : ''}`}
            className={cn(
              'group relative inline-flex h-[26px] min-w-0 items-center gap-1.5 rounded-md px-1.5 text-xs font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
              enabled ? 'cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800' : 'cursor-default',
              st === 'current' && 'text-blue-700 dark:text-sky-300',
              st === 'done' && 'text-slate-700 dark:text-slate-200',
              st === 'error' && 'text-rose-700 dark:text-rose-300',
              st === 'upcoming' && 'text-slate-400 dark:text-slate-500'
            )}
          >
            <span
              aria-hidden
              className={cn(
                'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums',
                st === 'current' && 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950',
                st === 'done' && 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950',
                st === 'error' && 'bg-rose-600 text-white dark:bg-rose-500 dark:text-slate-950',
                st === 'upcoming' && 'border border-slate-300 text-slate-500 dark:border-slate-600 dark:text-slate-400'
              )}
            >
              {st === 'done' ? <Check className="h-3 w-3" /> : st === 'error' ? <AlertTriangle className="h-3 w-3" /> : s.id}
            </span>
            <span className={cn('truncate', s.id === current ? 'inline' : 'hidden xl:inline')}>
              <span className="2xl:hidden">{s.short}</span>
              <span className="hidden 2xl:inline">{s.label}</span>
            </span>
            <span className="sr-only">
              {st === 'done' ? ' — đã xong' : st === 'error' ? ' — cần xử lý' : st === 'current' ? ' — đang làm' : ''}
            </span>
          </button>
        </li>
      );
    })}
  </ol>
);
