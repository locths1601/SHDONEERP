import React from 'react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { cn } from '@/lib/utils';
import { getPipelineStatusMeta, getPipelineVersionStatusMeta, getStageCategoryMeta, stageDotClass } from '../pipelineHelpers';
import type { CrmPipelineStageDto } from '../types';

export const PipelineStatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const m = getPipelineStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size="sm" />;
};

export const PipelineVersionStatusBadge: React.FC<{ status: string; size?: 'sm' | 'md' }> = ({ status, size = 'sm' }) => {
  const m = getPipelineVersionStatusMeta(status);
  return <StatusBadge status={status} label={m.label} tone={m.tone} size={size} />;
};

export const StageCategoryBadge: React.FC<{ category: string }> = ({ category }) => {
  const m = getStageCategoryMeta(category);
  return <StatusBadge status={category} label={m.label} tone={m.tone} size="sm" />;
};

export const StageDot: React.FC<{ stage: Pick<CrmPipelineStageDto, 'colorToken' | 'category'>; className?: string }> = ({ stage, className }) => (
  <span aria-hidden className={cn('inline-block w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-white dark:ring-slate-900', stageDotClass(stage), className)} />
);

/** Chip stage gọn (mẫu pipeline, diff). */
export const StageChip: React.FC<{ stage: Pick<CrmPipelineStageDto, 'colorToken' | 'category' | 'name' | 'stageCode'> }> = ({ stage }) => (
  <span
    className="inline-flex items-center gap-1 h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-200 whitespace-nowrap"
    title={stage.stageCode}
  >
    <StageDot stage={stage} className="ring-0 w-2 h-2" />
    {stage.name}
  </span>
);
