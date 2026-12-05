import React, { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Loader2, Lock, PenLine, X } from 'lucide-react';
import { MarkdownViewer } from '@/components/common/MarkdownViewer';
import { branchService } from '@/features/organization/services/branchService';
import { cn } from '@/lib/utils';
import { formatDateVi } from '../crmHelpers';
import { stageDotClass } from '../pipelineHelpers';
import { fieldLabel, formatMoneyVi, isStaticField, orderPathStages, staticFieldValue } from '../opportunityHelpers';
import type { CrmOpportunityDto, CrmOpportunityStageDto, CrmStageGatePreviewDto } from '../opportunityTypes';
import { GateFieldInput } from './OpportunityUi';

// ------------------------------------------------------------------ thanh giai đoạn

interface PathProps {
  opportunity: CrmOpportunityDto;
  /** Kết quả preview đã có (nạp lười khi rê/bấm) — để khóa stage Strict không cho chuyển. */
  previews: Record<string, CrmStageGatePreviewDto | undefined>;
  pendingCode: string | null;
  interactive: boolean;
  onHover: (stage: CrmOpportunityStageDto) => void;
  onSelect: (stage: CrmOpportunityStageDto) => void;
}

export const OpportunityPath: React.FC<PathProps> = ({ opportunity: opp, previews, pendingCode, interactive, onHover, onSelect }) => {
  const stages = useMemo(() => orderPathStages(opp.stages), [opp.stages]);
  const currentIdx = stages.findIndex((s) => s.stageCode === opp.stageCode);
  const currentIsOpen = !['Won', 'Lost'].includes(opp.stageCategory);

  return (
    <nav aria-label="Giai đoạn cơ hội" className="overflow-x-auto [scrollbar-width:thin]">
      <ol className="relative flex items-stretch gap-1 min-w-max">
        {stages.map((s, i) => {
          const isCurrent = s.stageCode === opp.stageCode;
          const passed = currentIsOpen && i < currentIdx && s.category !== 'Won' && s.category !== 'Lost';
          const p = previews[s.stageCode];
          const notAllowed = p ? !p.isTransitionAllowed || !p.canMove : false;
          const disabled = !interactive || isCurrent || notAllowed || pendingCode !== null;
          const tone =
            isCurrent && s.category === 'Won'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : isCurrent && s.category === 'Lost'
                ? 'bg-rose-600 text-white border-rose-600'
                : isCurrent
                  ? 'bg-blue-600 text-white border-blue-600'
                  : passed
                    ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 border-sky-200 dark:border-sky-900'
                    : s.category === 'Lost'
                      ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900'
                      : s.category === 'Won'
                        ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700';
          const title = isCurrent
            ? `Giai đoạn hiện tại: ${s.name}`
            : notAllowed
              ? p && !p.canMove
                ? 'Bạn không có quyền chuyển sang giai đoạn này'
                : 'Pipeline không cho phép chuyển sang giai đoạn này'
              : interactive
                ? `Chuyển sang ${s.name} (${s.defaultProbability}%)`
                : s.name;
          return (
            <li key={s.stageCode} className={cn(s.category === 'Won' && i > 0 && stages[i - 1].category !== 'Won' && 'ml-2')}>
              <button
                type="button"
                aria-current={isCurrent ? 'step' : undefined}
                aria-disabled={disabled}
                title={title}
                onMouseEnter={() => interactive && !isCurrent && onHover(s)}
                onFocus={() => interactive && !isCurrent && onHover(s)}
                onClick={() => !disabled && onSelect(s)}
                className={cn(
                  'h-[30px] short:h-[26px] px-3 inline-flex items-center gap-1.5 rounded-md border text-xs font-medium whitespace-nowrap transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50',
                  tone,
                  !disabled && 'hover:border-blue-400 hover:shadow-sm cursor-pointer',
                  disabled && !isCurrent && 'cursor-not-allowed',
                  notAllowed && 'opacity-50'
                )}
              >
                {pendingCode === s.stageCode ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : passed ? (
                  <Check className="w-3.5 h-3.5" />
                ) : notAllowed ? (
                  <Lock className="w-3 h-3" />
                ) : (
                  <span aria-hidden className={cn('inline-block w-2 h-2 rounded-full', isCurrent ? 'bg-white' : stageDotClass(s))} />
                )}
                {s.name}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

// ------------------------------------------------------------------ key fields

const useBranchName = (opp: CrmOpportunityDto) => {
  const q = useQuery({
    queryKey: ['branches', 'lookup', opp.owningLegalEntityId ?? undefined, opp.owningBusinessUnitId ?? undefined],
    queryFn: () => branchService.getLookup(opp.owningLegalEntityId || undefined, opp.owningBusinessUnitId || undefined),
    staleTime: 1000 * 60 * 10,
    enabled: Boolean(opp.owningBranchId),
  });
  return opp.owningBranchId ? q.data?.find((b) => b.id === opp.owningBranchId)?.name ?? null : null;
};

const displayValue = (opp: CrmOpportunityDto, code: string, branchName: string | null): React.ReactNode => {
  switch (code) {
    case 'EstimatedValue':
      return <span className="tabular-nums">{formatMoneyVi(opp.estimatedValue)}</span>;
    case 'ExpectedClosingDate':
      return <span className="tabular-nums">{formatDateVi(opp.expectedClosingDate)}</span>;
    case 'IntakeId':
      return opp.intakeName ?? null;
    case 'OwningBranchId':
      return opp.owningBranchId ? branchName ?? 'Đã chọn' : null;
    case 'BrandCode':
      return opp.brandCode ?? null;
    default:
      return null;
  }
};

const KeyFieldItem: React.FC<{
  opp: CrmOpportunityDto;
  code: string;
  canEdit: boolean;
  saving: boolean;
  branchName: string | null;
  onSave: (code: string, value: string) => Promise<boolean>;
}> = ({ opp, code, canEdit, saving, branchName, onSave }) => {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const isStatic = isStaticField(code);
  const shown = displayValue(opp, code, branchName);
  const ctx = { programId: opp.programId, legalEntityId: opp.owningLegalEntityId, businessUnitId: opp.owningBusinessUnitId };

  const start = () => {
    setValue(staticFieldValue(opp, code) ?? '');
    setEditing(true);
  };
  const save = async () => {
    if (await onSave(code, value)) setEditing(false);
  };

  return (
    <div ref={rootRef} className="relative min-w-0 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate" title={code}>
        {fieldLabel(code)}
      </div>
      {editing ? (
        <div
          className="mt-1 flex items-start gap-1"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditing(false);
            if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') void save();
          }}
        >
          <div className="flex-1 min-w-0">
            <GateFieldInput fieldCode={code} value={value} onChange={setValue} ctx={ctx} size="sm" hideLabel />
          </div>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            aria-label={`Lưu ${fieldLabel(code)}`}
            title="Lưu"
            className="h-[26px] w-[26px] shrink-0 inline-flex items-center justify-center rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-blue-500/40"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            disabled={saving}
            aria-label="Huỷ sửa"
            title="Huỷ (Esc)"
            className="h-[26px] w-[26px] shrink-0 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-blue-500/40"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="mt-0.5 flex items-center gap-1 min-w-0">
          <span className="text-[13px] font-medium text-slate-800 dark:text-slate-100 truncate min-w-0">
            {shown ?? (
              <span className="text-slate-400 font-normal" title={isStatic ? 'Chưa có' : 'Trường biểu mẫu — nhập để cập nhật'}>
                —<span className="sr-only">{isStatic ? 'Chưa có' : 'Trường biểu mẫu — nhập để cập nhật'}</span>
              </span>
            )}
          </span>
          {canEdit && (
            <button
              type="button"
              onClick={start}
              aria-label={`Sửa ${fieldLabel(code)}`}
              title="Sửa nhanh"
              className="ml-auto h-6 w-6 shrink-0 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-blue-500/40"
            >
              <PenLine className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/** Key field (≤ 5, sửa trực tiếp) + hướng dẫn của giai đoạn hiện tại. */
export const StageKeyFieldsPanel: React.FC<{
  opportunity: CrmOpportunityDto;
  stage: CrmOpportunityStageDto | null;
  canEdit: boolean;
  savingCode: string | null;
  onSaveField: (code: string, value: string) => Promise<boolean>;
}> = ({ opportunity: opp, stage, canEdit, savingCode, onSaveField }) => {
  const branchName = useBranchName(opp);
  if (!stage) return null;
  const keys = stage.keyFieldCodes ?? [];
  const guidance = stage.guidanceMarkdown?.trim();
  if (keys.length === 0 && !guidance) return null;
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(280px,420px)] gap-3 min-w-0">
      {keys.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 min-w-0 content-start">
          {keys.map((code) => (
            <KeyFieldItem key={code} opp={opp} code={code} canEdit={canEdit} saving={savingCode === code} branchName={branchName} onSave={onSaveField} />
          ))}
        </div>
      ) : (
        <div />
      )}
      {guidance && (
        <div className="rounded-md bg-sky-50/70 dark:bg-sky-950/20 border border-sky-100 dark:border-sky-900/60 px-3 py-2 min-w-0 text-[13px] max-h-48 overflow-y-auto">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300 mb-1">Hướng dẫn giai đoạn</div>
          <MarkdownViewer content={guidance} />
        </div>
      )}
    </div>
  );
};
