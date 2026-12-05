import React, { useMemo, useState } from 'react';
import { ChevronsLeftRight, ChevronsRightLeft, History, Inbox, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatMoneyVi } from '../opportunityHelpers';
import { stageDotClass } from '../pipelineHelpers';
import { canDropOnColumn, columnKey, findBoardCard, formatCompactMoneyVi, isCollapsedByDefault } from '../viewHelpers';
import type { CrmBoardColumnDto, CrmBoardDto, CrmOpportunityRowDto } from '../viewTypes';
import { BOARD_DRAG_TYPE, OpportunityBoardCard } from './OpportunityBoardCard';

interface Props {
  board: CrmBoardDto;
  pendingId: string | null;
  loadingMoreKey: string | null;
  onOpen: (card: CrmOpportunityRowDto) => void;
  onMove: (card: CrmOpportunityRowDto, toStageCode: string) => void;
  onLoadMore: (col: CrmBoardColumnDto) => void;
}

const ColumnHeader: React.FC<{ col: CrmBoardColumnDto; onCollapse?: () => void }> = ({ col, onCollapse }) => (
  <div className="px-2.5 pt-2 pb-1.5 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
    <div className="flex items-center gap-1.5 min-w-0">
      <span className={cn('w-2 h-2 rounded-full shrink-0', stageDotClass({ colorToken: col.colorToken, category: col.category }))} />
      <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate" title={col.stageName}>
        {col.isLegacy ? `Phiên bản cũ – ${col.stageName}` : col.stageName}
      </span>
      <span className="ml-auto shrink-0 min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
        {col.count.toLocaleString('vi-VN')}
      </span>
      {onCollapse && (
        <button
          type="button"
          onClick={onCollapse}
          aria-label={`Thu gọn cột ${col.stageName}`}
          title="Thu gọn cột"
          className="shrink-0 p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <ChevronsRightLeft className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
      <span title={`Tổng giá trị: ${formatMoneyVi(col.totalValue)}`}>Σ {formatCompactMoneyVi(col.totalValue)}</span>
      <span title={`Tổng có trọng số (giá trị × xác suất): ${formatMoneyVi(col.weightedValue)}`}>≈ {formatCompactMoneyVi(col.weightedValue)}</span>
    </div>
    {col.isLegacy && (
      <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
        <History className="w-3 h-3" /> Giai đoạn không còn trong phiên bản đang chạy
      </p>
    )}
  </div>
);

/** Kanban theo pipeline (FEAT-26 §6.4): cột = stage phiên bản đang chạy (+ cột "Phiên bản cũ"); Won/Lost thu gọn mặc định. */
export const OpportunityBoard: React.FC<Props> = ({ board, pendingId, loadingMoreKey, onOpen, onMove, onLoadMore }) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [dragCard, setDragCard] = useState<CrmOpportunityRowDto | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  const columns = useMemo(() => [...board.columns].sort((a, b) => Number(a.isLegacy) - Number(b.isLegacy) || a.displayOrder - b.displayOrder), [board.columns]);
  const movable = useMemo(() => columns.filter((c) => !c.isLegacy), [columns]);
  const isCollapsed = (col: CrmBoardColumnDto) => expanded[columnKey(col)] === undefined ? isCollapsedByDefault(col) : !expanded[columnKey(col)];
  const toggle = (col: CrmBoardColumnDto, open: boolean) => setExpanded((m) => ({ ...m, [columnKey(col)]: open }));

  const dropProps = (col: CrmBoardColumnDto) => {
    const key = columnKey(col);
    const allowed = Boolean(dragCard) && !canDropOnColumn(board, dragCard?.id ?? '', col.stageCode) && !col.isLegacy;
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!dragCard) return;
        if (!allowed) {
          e.dataTransfer.dropEffect = 'none';
          return;
        }
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (overKey !== key) setOverKey(key);
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverKey((k) => (k === key ? null : k));
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setOverKey(null);
        const id = e.dataTransfer.getData(BOARD_DRAG_TYPE) || dragCard?.id;
        setDragCard(null);
        const card = id ? findBoardCard(board, id) : null;
        if (card) onMove(card, col.stageCode);
      },
      'data-drop-allowed': dragCard ? String(allowed) : undefined,
      isOver: overKey === key,
      allowed,
    };
  };

  return (
    <div className="w-full min-w-0 overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
      <div className="relative flex gap-2.5 p-2.5 w-max h-[calc(100dvh-215px)] min-h-[360px] short:min-h-[260px] short:h-[calc(100dvh-110px)]">
        {columns.map((col) => {
          const { isOver, allowed, ...handlers } = dropProps(col);
          const key = columnKey(col);
          if (isCollapsed(col)) {
            return (
              <button
                key={key}
                type="button"
                {...handlers}
                onClick={() => toggle(col, true)}
                aria-label={`Mở rộng cột ${col.stageName} (${col.count} cơ hội)`}
                title={`${col.stageName} — ${col.count} cơ hội · ${formatMoneyVi(col.totalValue)}. Bấm để mở rộng.`}
                className={cn(
                  'shrink-0 w-11 h-full rounded-lg border flex flex-col items-center gap-2 py-2 transition-colors',
                  'bg-white/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600',
                  isOver && 'border-blue-500 bg-blue-50 dark:bg-sky-950/40',
                  dragCard && !allowed && 'opacity-50'
                )}
              >
                <ChevronsLeftRight className="w-3.5 h-3.5 text-slate-400" />
                <span className={cn('w-2 h-2 rounded-full', stageDotClass({ colorToken: col.colorToken, category: col.category }))} />
                <span className="text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">{col.count}</span>
                <span className="text-[12px] font-medium text-slate-700 dark:text-slate-200 [writing-mode:vertical-rl] rotate-180 truncate max-h-[70%]">{col.stageName}</span>
              </button>
            );
          }
          const targets = (card: CrmOpportunityRowDto) => movable.filter((t) => t.stageCode !== card.stageCode);
          return (
            <section
              key={key}
              aria-label={`Cột ${col.stageName}`}
              {...handlers}
              className={cn(
                'shrink-0 w-[272px] h-full rounded-lg border flex flex-col min-h-0 transition-colors',
                col.isLegacy
                  ? 'border-dashed border-amber-400/80 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/10'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/70',
                isOver && 'border-blue-500 ring-2 ring-blue-500/30 bg-blue-50/70 dark:bg-sky-950/30',
                dragCard && !allowed && dragCard.stageCode !== col.stageCode && 'opacity-60'
              )}
            >
              <ColumnHeader col={col} onCollapse={isCollapsedByDefault(col) ? () => toggle(col, false) : undefined} />
              <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1.5">
                {col.cards.length === 0 ? (
                  <div className="h-24 flex flex-col items-center justify-center gap-1 text-[12px] text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-md">
                    <Inbox className="w-4 h-4" />
                    {col.isLegacy ? 'Không còn thẻ' : 'Thả thẻ vào đây'}
                  </div>
                ) : (
                  col.cards.map((card) => (
                    <OpportunityBoardCard
                      key={card.id}
                      card={card}
                      targets={targets(card)}
                      pending={pendingId === card.id}
                      dragDisabled={Boolean(pendingId)}
                      onOpen={onOpen}
                      onMove={onMove}
                      onDragStart={setDragCard}
                      onDragEnd={() => {
                        setDragCard(null);
                        setOverKey(null);
                      }}
                    />
                  ))
                )}
                {col.hasMore && (
                  <button
                    type="button"
                    onClick={() => onLoadMore(col)}
                    disabled={loadingMoreKey === key}
                    className="w-full h-[26px] inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-blue-700 dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800 disabled:opacity-60"
                  >
                    {loadingMoreKey === key && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Tải thêm ({(col.count - col.cards.length).toLocaleString('vi-VN')} còn lại)
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
