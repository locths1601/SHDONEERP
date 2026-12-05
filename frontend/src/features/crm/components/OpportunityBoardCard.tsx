import React from 'react';
import { ArrowRightLeft, CalendarDays, ExternalLink, Loader2, MoreVertical, ShieldAlert } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { StatusBadge } from '@/components/common/StatusBadge';
import { cn } from '@/lib/utils';
import { formatMoneyVi } from '../opportunityHelpers';
import { stageDotClass } from '../pipelineHelpers';
import { daysInStageTone, initialsOf } from '../viewHelpers';
import type { CrmBoardColumnDto, CrmOpportunityRowDto } from '../viewTypes';
import { PriorityBadge } from './CrmUi';

export const BOARD_DRAG_TYPE = 'application/x-crm-opportunity';

export const OverriddenBadge: React.FC = () => (
  <span
    title="Giai đoạn hiện tại được vào bằng vượt điều kiện"
    className="inline-flex items-center gap-0.5 h-5 px-1.5 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] font-semibold text-amber-800 dark:text-amber-200 whitespace-nowrap"
  >
    <ShieldAlert className="w-3 h-3" /> Vượt điều kiện
  </span>
);

export const DaysInStageBadge: React.FC<{ days: number }> = ({ days }) => {
  const tone = daysInStageTone(days);
  return <StatusBadge status={`days-${days}`} label={`${days} ngày`} tone={tone} size="sm" />;
};

export const OwnerAvatar: React.FC<{ name?: string | null }> = ({ name }) => (
  <span
    aria-hidden
    className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 text-[10px] font-semibold shrink-0"
  >
    {initialsOf(name)}
  </span>
);

interface Props {
  card: CrmOpportunityRowDto;
  /** Cột chuyển tới được (không gồm cột hiện tại và cột phiên bản cũ). */
  targets: CrmBoardColumnDto[];
  pending: boolean;
  dragDisabled: boolean;
  onOpen: (card: CrmOpportunityRowDto) => void;
  onMove: (card: CrmOpportunityRowDto, toStageCode: string) => void;
  onDragStart: (card: CrmOpportunityRowDto) => void;
  onDragEnd: () => void;
}

/** Thẻ cơ hội trên Kanban (FEAT-26): tên, mã, người phụ trách, kỳ, giá trị, huy hiệu, tối đa 4 trường KANBAN_CARD. */
export const OpportunityBoardCard: React.FC<Props> = ({ card, targets, pending, dragDisabled, onOpen, onMove, onDragStart, onDragEnd }) => {
  const fields = card.customFields.slice(0, 4);
  return (
    <div
      role="button"
      tabIndex={0}
      draggable={!dragDisabled}
      aria-busy={pending || undefined}
      aria-label={`Cơ hội ${card.opportunityCode} — ${card.studentName}`}
      onDragStart={(e) => {
        e.dataTransfer.setData(BOARD_DRAG_TYPE, card.id);
        e.dataTransfer.setData('text/plain', card.opportunityCode);
        e.dataTransfer.effectAllowed = 'move';
        onDragStart(card);
      }}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(card)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(card);
        }
      }}
      className={cn(
        'group relative rounded-md border bg-white dark:bg-slate-900 p-2 text-left shadow-2xs transition-shadow outline-none',
        'border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-sky-700 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-blue-500/40',
        !dragDisabled && 'cursor-grab active:cursor-grabbing',
        pending && 'opacity-60'
      )}
    >
      <div className="flex items-start gap-1.5 min-w-0">
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[13px] font-medium text-slate-800 dark:text-slate-100 truncate" title={card.studentName}>
            {card.studentName}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums truncate">{card.opportunityCode}</div>
        </div>
        {pending ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400 shrink-0 mt-0.5" aria-label="Đang chuyển" />
        ) : (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Thao tác với ${card.opportunityCode}`}
                title="Thao tác"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
                className="shrink-0 -mr-1 -mt-0.5 p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-blue-500/40 outline-none"
              >
                <MoreVertical className="w-3.5 h-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56" onClick={(e) => e.stopPropagation()}>
              <DropdownMenuItem onSelect={() => onOpen(card)}>
                <ExternalLink className="w-3.5 h-3.5 mr-2" /> Mở chi tiết
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {targets.length === 0 ? (
                <DropdownMenuItem disabled>
                  <ArrowRightLeft className="w-3.5 h-3.5 mr-2" /> Không có giai đoạn để chuyển
                </DropdownMenuItem>
              ) : (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger disabled={dragDisabled}>
                    <ArrowRightLeft className="w-3.5 h-3.5 mr-2" /> Chuyển giai đoạn…
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-56 max-h-80 overflow-y-auto">
                    <DropdownMenuLabel className="text-[11px] text-slate-500 font-normal">Chuyển {card.opportunityCode} sang</DropdownMenuLabel>
                    {targets.map((t) => (
                      <DropdownMenuItem key={t.stageCode} onSelect={() => onMove(card, t.stageCode)}>
                        <span className={cn('w-2 h-2 rounded-full mr-2 shrink-0', stageDotClass({ colorToken: t.colorToken, category: t.category }))} />
                        <span className="truncate">{t.stageName}</span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <div className="mt-1.5 flex items-center gap-1 flex-wrap">
        {card.priorityTier && <PriorityBadge tier={card.priorityTier} />}
        <DaysInStageBadge days={card.daysInStage} />
        {card.gateOverridden && <OverriddenBadge />}
      </div>

      <div className="mt-1.5 flex items-center gap-1.5 min-w-0 text-[12px] text-slate-600 dark:text-slate-300">
        <OwnerAvatar name={card.assignedToName} />
        <span className="truncate" title={card.assignedToName ?? 'Chưa giao'}>
          {card.assignedToName ?? 'Chưa giao'}
        </span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 min-w-0 text-[12px]">
        <span className="inline-flex items-center gap-1 min-w-0 text-slate-500" title={card.intakeName ?? 'Chưa chọn kỳ'}>
          <CalendarDays className="w-3 h-3 shrink-0" />
          <span className="truncate">{card.intakeName ?? 'Chưa chọn kỳ'}</span>
        </span>
        <span className="tabular-nums font-medium text-slate-800 dark:text-slate-100 shrink-0">{formatMoneyVi(card.estimatedValue)}</span>
      </div>

      {fields.length > 0 && (
        <dl className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-0.5 text-[11px]">
          {fields.map((f) => (
            <div key={f.fieldCode} className="flex gap-1 min-w-0">
              <dt className="text-slate-500 shrink-0 max-w-[45%] truncate" title={f.label}>
                {f.label}:
              </dt>
              <dd className="text-slate-700 dark:text-slate-200 truncate" title={f.value ?? ''}>
                {f.value || '—'}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
};
