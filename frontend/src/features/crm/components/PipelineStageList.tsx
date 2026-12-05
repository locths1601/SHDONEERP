import React from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AlertCircle, AlertTriangle, Flag, GripVertical, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getStageCategoryMeta, isTerminalCategory, type PipelineIssue } from '../pipelineHelpers';
import { CRM_PIPELINE_LIMITS, type CrmPipelineStageDto } from '../types';
import { StageDot } from './PipelineUi';

interface RowProps {
  stage: CrmPipelineStageDto;
  index: number;
  selected: boolean;
  readOnly: boolean;
  errors: number;
  warnings: number;
  requirementCount: number;
  onSelect: () => void;
}

const CATEGORY_CHIP: Record<string, string> = {
  info: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300',
  warning: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  success: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  danger: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
  neutral: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  purple: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300',
};

const StageRow: React.FC<RowProps> = ({ stage, index, selected, readOnly, errors, warnings, requirementCount, onSelect }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stage.stageCode, disabled: readOnly });
  const cat = getStageCategoryMeta(stage.category);
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 20 : undefined, position: 'relative' }}
      className={cn(isDragging && 'shadow-lg ring-2 ring-blue-400 rounded-md bg-white dark:bg-slate-900')}
    >
      <div
        role="option"
        aria-selected={selected}
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect())}
        className={cn(
          'group flex items-center gap-1.5 pl-1 pr-2 py-1.5 rounded-md cursor-pointer border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
          selected ? 'bg-blue-50/90 border-blue-200 dark:bg-slate-800 dark:border-slate-600' : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/50',
          errors > 0 && !selected && 'border-rose-200 dark:border-rose-900/70'
        )}
      >
        {readOnly ? (
          <span className="w-5 text-center text-[11px] tabular-nums text-slate-400 shrink-0">{index + 1}</span>
        ) : (
          <button
            type="button"
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            className="h-6 w-5 shrink-0 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing"
            title="Kéo để sắp xếp (hoặc Space rồi phím mũi tên)"
            aria-label={`Kéo để sắp xếp giai đoạn ${stage.name}`}
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
        )}
        <StageDot stage={stage} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-1 min-w-0">
            <span className="text-[13px] font-medium text-slate-800 dark:text-slate-100 truncate" title={stage.name}>
              {stage.name || <em className="text-slate-400">Chưa đặt tên</em>}
            </span>
            {stage.isInitial && <Flag className="w-3 h-3 text-blue-600 dark:text-sky-400 shrink-0" aria-label="Giai đoạn khởi đầu" />}
          </div>
          <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-slate-500">
            <span className="font-mono truncate">{stage.stageCode}</span>
            {requirementCount > 0 && <span className="shrink-0 tabular-nums" title={`${requirementCount} điều kiện`}>· {requirementCount} ĐK</span>}
          </div>
        </div>
        <div className="flex flex-col items-end gap-0.5 shrink-0">
          <span className={cn('h-4 px-1.5 rounded text-[10px] font-medium inline-flex items-center', CATEGORY_CHIP[cat.tone] ?? CATEGORY_CHIP.neutral)}>{cat.label}</span>
          <span className="text-[11px] tabular-nums text-slate-500">{stage.defaultProbability}%</span>
        </div>
        {errors > 0 ? (
          <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" aria-label={`${errors} lỗi`} />
        ) : warnings > 0 ? (
          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-label={`${warnings} cảnh báo`} />
        ) : (
          <span className="w-3.5 shrink-0" aria-hidden />
        )}
      </div>
    </li>
  );
};

interface Props {
  stages: CrmPipelineStageDto[];
  selectedCode: string | null;
  readOnly: boolean;
  issues: PipelineIssue[];
  requirementCounts: Record<string, number>;
  onSelect: (code: string) => void;
  onReorder: (activeCode: string, overCode: string) => void;
  onAdd: () => void;
}

export const PipelineStageList: React.FC<Props> = ({ stages, selectedCode, readOnly, issues, requirementCounts, onSelect, onReorder, onAdd }) => {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = (e: DragEndEvent) => {
    if (e.over && e.active.id !== e.over.id) onReorder(String(e.active.id), String(e.over.id));
  };
  const firstTerminal = stages.findIndex((s) => isTerminalCategory(s.category));
  const countFor = (code: string, severity: 'error' | 'warning') => issues.filter((i) => i.stageCode === code && i.severity === severity).length;
  const atLimit = stages.length >= CRM_PIPELINE_LIMITS.maxStages;

  return (
    <section className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-0 lg:max-h-[calc(100dvh-200px)] short:lg:max-h-[calc(100dvh-120px)] overflow-hidden">
      <div className="relative flex items-center gap-2 px-3 py-2 border-b border-slate-100 dark:border-slate-800">
        <h2 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 flex-1 min-w-0 truncate" title={readOnly ? undefined : 'Thành công / Thất bại luôn nằm cuối danh sách.'}>
          Giai đoạn <span className="text-slate-500 font-normal tabular-nums">({stages.length}/{CRM_PIPELINE_LIMITS.maxStages})</span>
          {!readOnly && <span className="sr-only">Thành công / Thất bại luôn nằm cuối danh sách.</span>}
        </h2>
        {!readOnly && (
          <button
            type="button"
            onClick={onAdd}
            disabled={atLimit}
            title={atLimit ? `Tối đa ${CRM_PIPELINE_LIMITS.maxStages} giai đoạn` : 'Thêm giai đoạn'}
            className="h-[23px] px-2 inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" /> Thêm
          </button>
        )}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-1.5">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={stages.map((s) => s.stageCode)} strategy={verticalListSortingStrategy}>
            <ul role="listbox" aria-label="Danh sách giai đoạn" className="space-y-0.5">
              {stages.map((s, i) => (
                <React.Fragment key={s.stageCode}>
                  {i === firstTerminal && (
                    <li role="presentation" className="pt-2 pb-1 px-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400 border-t border-dashed border-slate-200 dark:border-slate-700 mt-1">
                      Kết thúc
                    </li>
                  )}
                  <StageRow
                    stage={s}
                    index={i}
                    selected={s.stageCode === selectedCode}
                    readOnly={readOnly}
                    errors={countFor(s.stageCode, 'error')}
                    warnings={countFor(s.stageCode, 'warning')}
                    requirementCount={requirementCounts[s.stageCode] ?? 0}
                    onSelect={() => onSelect(s.stageCode)}
                  />
                </React.Fragment>
              ))}
            </ul>
          </SortableContext>
        </DndContext>
        {stages.length === 0 && <p className="p-3 text-xs text-slate-500">Chưa có giai đoạn nào.</p>}
      </div>
    </section>
  );
};
