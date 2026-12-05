import React, { useState } from 'react';
import { Info, Maximize2, Shuffle } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { cn } from '@/lib/utils';
import { getMatrixRows, hasTransition, isImplicitTransition, TRANSITION_MODE_META } from '../pipelineHelpers';
import type { CrmPipelineStageDto, CrmStageTransitionDto } from '../types';
import { StageDot } from './PipelineUi';

interface MatrixProps {
  stages: CrmPipelineStageDto[];
  transitions: CrmStageTransitionDto[];
  readOnly: boolean;
  onToggle: (from: string, to: string) => void;
  onToggleRow: (from: string, checked: boolean) => void;
}

/** Ma trận Từ (hàng: giai đoạn chưa kết thúc) × Đến (cột: mọi giai đoạn, đánh số theo danh sách). */
const TransitionMatrix: React.FC<MatrixProps> = ({ stages, transitions, readOnly, onToggle, onToggleRow }) => {
  const rows = getMatrixRows(stages);
  const number = (code: string) => stages.findIndex((s) => s.stageCode === code) + 1;
  return (
    <div className="relative overflow-auto max-w-full rounded-md border border-slate-200 dark:border-slate-700">
      <table className="text-xs border-collapse">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 top-0 z-20 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-left font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap border-b border-r border-slate-200 dark:border-slate-700">
              Từ \ Đến
            </th>
            {stages.map((s, i) => (
              <th
                key={s.stageCode}
                scope="col"
                title={`${i + 1}. ${s.name} (${s.stageCode})`}
                className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 w-8 min-w-8 px-0.5 py-1.5 text-center font-semibold tabular-nums border-b border-slate-200 dark:border-slate-700"
              >
                <span className="inline-flex flex-col items-center gap-0.5">
                  <StageDot stage={s} className="ring-0 w-2 h-2" />
                  {i + 1}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((from) => {
            const targets = stages.filter((t) => t.stageCode !== from.stageCode && !isImplicitTransition(t));
            const allOn = targets.length > 0 && targets.every((t) => hasTransition(transitions, from.stageCode, t.stageCode));
            return (
              <tr key={from.stageCode} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                <th scope="row" className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-2 py-1 text-left font-normal border-r border-slate-200 dark:border-slate-700 max-w-[150px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {!readOnly && (
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 accent-blue-600 shrink-0"
                        checked={allOn}
                        onChange={(e) => onToggleRow(from.stageCode, e.target.checked)}
                        aria-label={`Cho phép ${from.name} chuyển tới mọi giai đoạn`}
                        title="Tick / bỏ cả hàng"
                      />
                    )}
                    <span className="tabular-nums text-slate-400 shrink-0">{number(from.stageCode)}.</span>
                    <span className="truncate text-slate-700 dark:text-slate-200" title={`${from.name} (${from.stageCode})`}>
                      {from.name}
                    </span>
                  </div>
                </th>
                {stages.map((to) => {
                  const self = to.stageCode === from.stageCode;
                  const implicit = isImplicitTransition(to);
                  const on = implicit || hasTransition(transitions, from.stageCode, to.stageCode);
                  return (
                    <td key={to.stageCode} className={cn('text-center p-0 border-slate-100 dark:border-slate-800', self && 'bg-slate-100/80 dark:bg-slate-800/70')}>
                      {self ? (
                        <span className="text-slate-300 dark:text-slate-600" aria-hidden>
                          —
                        </span>
                      ) : (
                        <label className="w-6 h-[23px] inline-flex items-center justify-center cursor-pointer" title={implicit ? 'Luôn được phép (chuyển sang Thất bại)' : `${from.name} → ${to.name}`}>
                          <input
                            type="checkbox"
                            className="h-3.5 w-3.5 accent-blue-600 disabled:opacity-60"
                            checked={on}
                            disabled={readOnly || implicit}
                            onChange={() => onToggle(from.stageCode, to.stageCode)}
                            aria-label={`${from.name} → ${to.name}`}
                          />
                        </label>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

interface PanelProps extends MatrixProps {
  transitionMode: string;
  estimatedTransitions: number;
}

/** Cột phải của Pipeline Designer: ma trận chuyển (Strict) hoặc thẻ giải thích (Free). */
export const PipelineTransitionPanel: React.FC<PanelProps> = ({ transitionMode, estimatedTransitions, ...matrix }) => {
  const [expanded, setExpanded] = useState(false);
  const strict = transitionMode === 'Strict';
  return (
    <section className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2 min-w-0">
      <div className="flex items-center gap-2">
        <Shuffle className="w-4 h-4 text-slate-500 shrink-0" />
        <h2 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 flex-1 min-w-0 truncate">Chuyển giai đoạn · {TRANSITION_MODE_META[strict ? 'Strict' : 'Free'].label}</h2>
        {strict && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label="Mở rộng ma trận"
            title="Mở rộng ma trận"
            className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {strict ? (
        <>
          <TransitionMatrix {...matrix} />
          {/* Giải thích tĩnh chuyển vào tooltip; chỉ giữ số chuyển ước tính (Rule 25 mục 6). */}
          <p className="relative text-[11px] text-slate-500 flex items-start gap-1" title={'Cột đánh số theo danh sách giai đoạn. "→ Thất bại" luôn được phép từ mọi giai đoạn chưa kết thúc.'}>
            <Info className="w-3 h-3 mt-0.5 shrink-0" aria-hidden />
            <span>
              <span className="sr-only">Cột đánh số theo danh sách giai đoạn. "→ Thất bại" luôn được phép từ mọi giai đoạn chưa kết thúc. </span>
              Khoảng <span className="tabular-nums font-medium">{estimatedTransitions}</span> chuyển sau biên dịch.
            </span>
          </p>
        </>
      ) : (
        <div className="rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-100 dark:border-sky-900/60 p-3 text-xs text-sky-900 dark:text-sky-200 space-y-1.5">
          <p className="font-semibold">Mọi giai đoạn đang mở đều chuyển được sang giai đoạn khác.</p>
          <p>{TRANSITION_MODE_META.Free.hint} Từ mọi giai đoạn mở cũng chuyển được sang Thành công / Thất bại.</p>
          <p>
            Khoảng <span className="tabular-nums font-medium">{estimatedTransitions}</span> chuyển sau biên dịch. Chọn chế độ <strong>Chặt chẽ</strong> để chỉ định từng cặp.
          </p>
        </div>
      )}
      <Modal isOpen={expanded} onClose={() => setExpanded(false)} size="full" title="Ma trận chuyển giai đoạn" description="Hàng: từ giai đoạn · Cột: đến giai đoạn (số thứ tự)">
        <TransitionMatrix {...matrix} />
      </Modal>
    </section>
  );
};
