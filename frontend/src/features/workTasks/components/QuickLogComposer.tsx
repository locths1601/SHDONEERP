import React, { useState } from 'react';
import { ChevronDown, Send } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { cn } from '@/lib/utils';
import { useAddWorkLog } from '../hooks';

interface Props {
  taskId: string;
  currentProgress: number;
}

const HOUR_CHIPS = [0.5, 1, 2, 4];

/** Ghi nhanh tiến độ ngay trong chi tiết: nội dung + số giờ + kéo % — mở rộng để thêm khó khăn / kế hoạch. */
export const QuickLogComposer: React.FC<Props> = ({ taskId, currentProgress }) => {
  const add = useAddWorkLog();
  const [content, setContent] = useState('');
  const [hours, setHours] = useState(1);
  const [progress, setProgress] = useState(Math.min(currentProgress, 99));
  const [more, setMore] = useState(false);
  const [difficulty, setDifficulty] = useState('');
  const [nextPlan, setNextPlan] = useState('');

  const submit = async () => {
    if (!content.trim()) return;
    try {
      await add.mutateAsync({
        id: taskId,
        payload: {
          hours,
          progressPercent: progress,
          content: content.trim(),
          difficulty: difficulty.trim() || undefined,
          nextPlan: nextPlan.trim() || undefined,
        },
      });
      setContent('');
      setDifficulty('');
      setNextPlan('');
      setMore(false);
    } catch {
      // toast trong hook
    }
  };

  const area = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-sky-500/30';

  return (
    <div className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/20 p-3 space-y-2">
      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            void submit();
          }
        }}
        rows={2}
        maxLength={4000}
        placeholder="Hôm nay đã làm được gì cho việc này? (Ctrl + Enter để ghi)"
        aria-label="Nội dung đã làm"
        className={area}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1" role="group" aria-label="Số giờ">
          <span className="text-xs text-slate-500 mr-1">Giờ</span>
          {HOUR_CHIPS.map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHours(h)}
              className={cn(
                'h-[23px] min-w-[2.25rem] px-1.5 rounded-md border text-xs',
                hours === h ? 'bg-sky-600 border-sky-600 text-white' : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700'
              )}
            >
              {h}h
            </button>
          ))}
          <input
            type="number"
            min={0}
            max={24}
            step={0.25}
            value={hours}
            onChange={(e) => setHours(Math.max(0, Math.min(24, Number(e.target.value) || 0)))}
            aria-label="Số giờ khác"
            className="w-16 h-[23px] px-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />
        </div>
        <label className="flex items-center gap-2 flex-1 min-w-[180px]">
          <span className="text-xs text-slate-500 shrink-0">Tiến độ</span>
          <input type="range" min={0} max={99} step={5} value={progress} onChange={(e) => setProgress(Number(e.target.value))} className="flex-1 accent-sky-600" aria-label="Tiến độ phần trăm" />
          <span className="text-xs tabular-nums w-9 text-right font-medium">{progress}%</span>
        </label>
      </div>
      {more && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <textarea value={difficulty} onChange={(e) => setDifficulty(e.target.value)} rows={2} maxLength={2000} placeholder="Khó khăn / vướng mắc (nếu có)" aria-label="Khó khăn" className={area} />
          <textarea value={nextPlan} onChange={(e) => setNextPlan(e.target.value)} rows={2} maxLength={2000} placeholder="Kế hoạch tiếp theo" aria-label="Kế hoạch tiếp theo" className={area} />
        </div>
      )}
      <div className="flex items-center justify-between">
        <button type="button" className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:underline" onClick={() => setMore((v) => !v)} aria-expanded={more}>
          <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', more && 'rotate-180')} />
          {more ? 'Ẩn khó khăn / kế hoạch' : 'Thêm khó khăn / kế hoạch tiếp theo'}
        </button>
        <Button size="sm" icon={Send} loading={add.isPending} disabled={!content.trim()} onClick={submit}>
          Ghi tiến độ
        </Button>
      </div>
    </div>
  );
};
