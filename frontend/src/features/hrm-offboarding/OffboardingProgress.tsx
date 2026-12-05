import React from 'react';
import { Check, Minus, X } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { cn } from '@/lib/utils';
import { CASE_STATUS, dmy, type OffboardingCase } from './api';

/**
 * Thanh tiến trình một hồ sơ nghỉ việc, dùng chung cho nhân viên (Đơn nghỉ việc của tôi) và người duyệt / HR (ngăn chi tiết):
 * Nộp đơn → từng bước duyệt → Ngày làm việc cuối → Phỏng vấn nghỉ việc (nếu có) → Đóng hồ sơ.
 * Trả lời ngay câu "đơn đang ở đâu, chờ ai" mà không phải đọc danh sách bước.
 */

type StageState = 'done' | 'current' | 'upcoming' | 'skipped' | 'failed';
interface Stage { key: string; label: string; hint?: string; state: StageState }

const TERMINAL = new Set(['Rejected', 'Withdrawn', 'Cancelled']);
const LEFT = new Set(['Left', 'Closed']);

export function buildOffboardingStages(c: Pick<OffboardingCase,
  'status' | 'steps' | 'submittedDate' | 'requestedLastDay' | 'approvedLastDay' | 'exitInterviewRequired' | 'exitInterviewStatus' | 'exitInterviewDueDate'>): Stage[] {
  const stages: Stage[] = [];
  const submitted = c.status !== 'Draft';
  stages.push({ key: 'submit', label: 'Nộp đơn', hint: submitted ? dmy(c.submittedDate) : 'Chưa gửi', state: submitted ? 'done' : 'current' });

  for (const s of c.steps) {
    const state: StageState = s.status === 'Approved' ? 'done'
      : s.status === 'Pending' ? 'current'
      : s.status === 'Rejected' ? 'failed'
      : s.status === 'Skipped' || s.status === 'Cancelled' ? 'skipped'
      : 'upcoming';
    stages.push({ key: `step-${s.stepNo}`, label: s.stepName, hint: s.approverDisplay ?? undefined, state });
  }

  const lastDay = c.approvedLastDay ?? c.requestedLastDay;
  stages.push({
    key: 'last-day', label: 'Ngày làm việc cuối', hint: dmy(lastDay),
    state: LEFT.has(c.status) ? 'done' : c.status === 'Recorded' ? 'current' : 'upcoming',
  });

  if (c.exitInterviewRequired) {
    const ei = c.exitInterviewStatus ?? '';
    const state: StageState = ei === 'Completed' ? 'done'
      : ei === 'Waived' || ei === 'Declined' || ei === 'Cancelled' ? 'skipped'
      : ei === 'Pending' || ei === 'Submitted' ? 'current'
      : 'upcoming';
    stages.push({
      key: 'exit', label: 'Phỏng vấn nghỉ việc',
      hint: ei === 'Submitted' ? 'Đã trả lời · chờ HR' : ei === 'Pending' && c.exitInterviewDueDate ? `Hạn ${dmy(c.exitInterviewDueDate)}` : undefined,
      state,
    });
  }

  stages.push({ key: 'close', label: 'Đóng hồ sơ', state: c.status === 'Closed' ? 'done' : 'upcoming' });

  // Đơn kết thúc sớm (từ chối / rút / huỷ): các bước chưa tới coi như bỏ qua
  if (TERMINAL.has(c.status)) {
    return stages.map((s) => (s.state === 'upcoming' || s.state === 'current' ? { ...s, state: 'skipped' as StageState } : s));
  }
  return stages;
}

const DOT: Record<StageState, string> = {
  done: 'border-emerald-500 bg-emerald-500 text-white',
  current: 'border-blue-600 bg-white text-blue-600 ring-4 ring-blue-100 dark:bg-slate-900 dark:ring-blue-950',
  upcoming: 'border-slate-300 bg-white text-slate-400 dark:border-slate-600 dark:bg-slate-900',
  skipped: 'border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-700 dark:bg-slate-800',
  failed: 'border-rose-500 bg-rose-500 text-white',
};
const STATE_LABEL: Record<StageState, string> = {
  done: 'đã xong', current: 'đang ở bước này', upcoming: 'chưa tới', skipped: 'bỏ qua', failed: 'không duyệt',
};

export const OffboardingProgress: React.FC<{ c: Parameters<typeof buildOffboardingStages>[0]; className?: string }> = ({ c, className }) => {
  const stages = buildOffboardingStages(c);
  const terminal = TERMINAL.has(c.status);
  return (
    <div className={cn('space-y-2', className)}>
      {terminal && (
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <StatusBadge status={c.status} label={CASE_STATUS[c.status]?.label ?? c.status} tone={CASE_STATUS[c.status]?.tone} size="sm" />
          <span>Hồ sơ đã dừng — các bước sau không thực hiện.</span>
        </div>
      )}
      <ol className="flex min-w-0 items-start overflow-x-auto pb-1 scrollbar-none" aria-label="Tiến trình hồ sơ nghỉ việc">
        {stages.map((s, i) => (
          <li key={s.key} className="relative flex min-w-[112px] flex-1 items-start" aria-current={s.state === 'current' ? 'step' : undefined}>
            <div className="flex w-full flex-col items-center text-center">
              <div className="flex w-full items-center">
                <span className={cn('h-0.5 flex-1', i === 0 ? 'bg-transparent' : stages[i - 1].state === 'done' ? 'bg-emerald-400' : 'bg-slate-200 dark:bg-slate-700')} />
                <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-bold', DOT[s.state])}
                  title={`${s.label}: ${STATE_LABEL[s.state]}`}>
                  {s.state === 'done' ? <Check className="h-3.5 w-3.5" /> : s.state === 'failed' ? <X className="h-3.5 w-3.5" />
                    : s.state === 'skipped' ? <Minus className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className={cn('h-0.5 flex-1', i === stages.length - 1 ? 'bg-transparent' : s.state === 'done' ? 'bg-emerald-400' : 'bg-slate-200 dark:bg-slate-700')} />
              </div>
              <span className={cn('mt-1.5 px-1 text-xs leading-tight',
                s.state === 'current' ? 'font-semibold text-blue-700 dark:text-sky-300'
                  : s.state === 'skipped' ? 'text-slate-400 line-through decoration-slate-300'
                  : s.state === 'failed' ? 'font-semibold text-rose-600' : 'text-slate-700 dark:text-slate-200')}>
                {s.label}
              </span>
              {s.hint && <span className="mt-0.5 max-w-[140px] truncate px-1 text-2xs text-slate-500" title={s.hint}>{s.hint}</span>}
              <span className="sr-only">({STATE_LABEL[s.state]})</span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
};
