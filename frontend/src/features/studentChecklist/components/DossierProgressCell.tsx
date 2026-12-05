import React from 'react';
import { AlertTriangle, CheckCircle2, ClipboardList } from 'lucide-react';
import { formatDateOnly } from '@/lib/utils';
import { DossierProgressLevel, PROGRESS_LEVEL_LABELS } from '../types';

const LEVEL_TONE: Record<DossierProgressLevel, { badge: string; bar: string }> = {
  NoChecklist: { badge: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700', bar: 'bg-slate-300' },
  OnTrack: { badge: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800', bar: 'bg-sky-500' },
  NeedsSupplement: { badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800', bar: 'bg-amber-500' },
  Overdue: { badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800', bar: 'bg-rose-500' },
  Completed: { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800', bar: 'bg-emerald-500' },
};

export const DossierProgressBadge: React.FC<{ level: DossierProgressLevel }> = ({ level }) => (
  <span className={`inline-flex items-center gap-1 px-1.5 py-px rounded border text-[10px] font-semibold leading-4 whitespace-nowrap ${LEVEL_TONE[level]?.badge ?? LEVEL_TONE.OnTrack.badge}`}>
    {level === 'Overdue' && <AlertTriangle className="w-2.5 h-2.5" />}
    {level === 'Completed' && <CheckCircle2 className="w-2.5 h-2.5" />}
    {PROGRESS_LEVEL_LABELS[level] ?? level}
  </span>
);

interface CellProps {
  level?: string | null;
  percent?: number | null;
  passed?: number | null;
  total?: number | null;
  overdue?: number | null;
  currentStage?: string | null;
  nextDueDate?: string | null;
  overdueItemsCsv?: string | null;
  templateName?: string | null;
  /** Biểu tượng cảnh báo phụ (trùng lặp, giấy tờ sắp hết hạn…) hiển thị cuối dòng 2. */
  extras?: React.ReactNode;
}

/**
 * Cột "Tiến độ hồ sơ" trên danh sách học viên — tối đa 2 dòng:
 * dòng 1: thanh tiến độ · % · đạt/tổng · mức; dòng 2: số quá hạn · giai đoạn · cảnh báo phụ.
 */
export const DossierProgressCell: React.FC<CellProps> = ({
  level, percent, passed, total, overdue, currentStage, nextDueDate, overdueItemsCsv, templateName, extras,
}) => {
  const lv = (level ?? 'NoChecklist') as DossierProgressLevel;

  if (lv === 'NoChecklist') {
    return (
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 whitespace-nowrap" title="Chưa áp checklist hồ sơ">
          <ClipboardList className="w-3 h-3" /> Chưa áp checklist
        </span>
        {extras}
      </div>
    );
  }

  const pct = Math.min(100, Math.max(0, percent ?? 0));
  const title = [
    templateName ? `Bộ checklist: ${templateName}` : null,
    currentStage ? `Giai đoạn: ${currentStage}` : null,
    `Đạt ${passed ?? 0}/${total ?? 0} hạng mục`,
    nextDueDate ? `Hạn gần nhất: ${formatDateOnly(nextDueDate)}` : null,
    overdueItemsCsv ? `Quá hạn: ${overdueItemsCsv}` : null,
  ].filter(Boolean).join('\n');

  return (
    <div className="min-w-0" title={title}>
      <div className="flex items-center gap-1.5 whitespace-nowrap">
        <div className="h-1.5 w-12 shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div className={`h-full ${LEVEL_TONE[lv].bar}`} style={{ width: `${pct}%` }} />
        </div>
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums">{pct}%</span>
        <span className="text-[10px] text-slate-400 tabular-nums">{passed ?? 0}/{total ?? 0}</span>
        <DossierProgressBadge level={lv} />
      </div>
      <div className="mt-0.5 flex items-center gap-1.5 min-w-0 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
        <span className="truncate min-w-0">
          {overdue ? <span className="text-rose-600 dark:text-rose-400 font-semibold">{overdue} quá hạn · </span> : null}
          {currentStage ?? ''}
        </span>
        {extras && <span className="ml-auto flex shrink-0 items-center gap-1">{extras}</span>}
      </div>
    </div>
  );
};
