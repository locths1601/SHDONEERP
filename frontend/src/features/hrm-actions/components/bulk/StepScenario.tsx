import React from 'react';
import {
  ArrowDownCircle,
  ArrowRightLeft,
  ArrowUpCircle,
  Award,
  BadgeCheck,
  FileSignature,
  Layers,
  MapPin,
  MinusCircle,
  Scale,
  UserCog,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Badge, ChoiceButtons, CustomSelect, DatePicker, Input, StatusBadge, Textarea } from '@/components/common';
import { FIELD_ERROR, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { APPROVAL_LABELS, LEGAL_DOC_LABELS, NUMBER_LABELS, type BulkNumberingMode, type DecisionTypeItem } from '../../api';
import { groupScenarios, type BulkScenario, type BulkWizardForm, type StepErrors } from './bulkModel';

export const SCENARIO_ICONS: Record<string, LucideIcon> = {
  TRANSFER: ArrowRightLeft,
  PROMOTE: ArrowUpCircle,
  DEMOTE: ArrowDownCircle,
  APPOINT: Award,
  DISMISS_POSITION: MinusCircle,
  CHANGE_GRADE: Layers,
  CHANGE_MANAGER: UserCog,
  RELOCATE: MapPin,
  CHANGE_COMPENSATION: Wallet,
  CONFIRM_PROBATION: BadgeCheck,
  RENEW_CONTRACT: FileSignature,
};

interface Props {
  scenarios: BulkScenario[];
  /** SystemAction có ít nhất 1 loại quyết định đang dùng được. */
  availableActions: Set<string>;
  form: BulkWizardForm;
  patch: (p: Partial<BulkWizardForm>) => void;
  onSelectScenario: (systemAction: string) => void;
  onSelectDecisionType: (id: string) => void;
  decisionTypes: DecisionTypeItem[];
  selectedType?: DecisionTypeItem;
  errors: StepErrors;
  showErrors: boolean;
  legalNotesDismissed: boolean;
  onDismissLegalNotes: () => void;
}

/** Bước 1 — Loại biến động (thẻ kịch bản) + loại quyết định + căn cứ (ngày, tên đợt, số QĐ, ghi chú). */
export const StepScenario: React.FC<Props> = ({
  scenarios,
  availableActions,
  form,
  patch,
  onSelectScenario,
  onSelectDecisionType,
  decisionTypes,
  selectedType,
  errors,
  showErrors,
  legalNotesDismissed,
  onDismissLegalNotes,
}) => {
  const groups = groupScenarios(scenarios);
  const scenario = scenarios.find((s) => s.systemAction === form.systemAction);
  const err = (k: string) => (showErrors ? errors[k] : undefined);
  const numMode = selectedType?.effectiveDecisionNumberMode ?? 'Optional';
  const approval = selectedType?.effectiveApprovalMode ?? 'ApplyImmediately';
  const legalDoc = selectedType?.effectiveLegalDocumentMode ?? 'None';

  // Phím mũi tên trong nhóm thẻ (radiogroup) chuyển lựa chọn như radio gốc.
  const onCardKey = (e: React.KeyboardEvent<HTMLButtonElement>, list: BulkScenario[], idx: number) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    for (let i = 1; i <= list.length; i++) {
      const next = list[(idx + dir * i + list.length) % list.length];
      if (availableActions.has(next.systemAction)) {
        onSelectScenario(next.systemAction);
        const el = e.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-action="${next.systemAction}"]`);
        el?.focus();
        break;
      }
    }
  };

  return (
    <div className="space-y-3 p-4 short:space-y-2 short:py-3">
      <section className={FORM_SECTION} aria-labelledby="bulk-scenario-heading">
        <div className="flex items-center justify-between gap-2">
          <h3 id="bulk-scenario-heading" className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Loại biến động <span className="text-rose-500">*</span>
          </h3>
          {err('systemAction') && <span className={cn(FIELD_ERROR, 'mt-0')}>{err('systemAction')}</span>}
        </div>
        <div className="space-y-2.5 short:space-y-1.5">
          {groups.map((g) => (
            <div key={g.id}>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{g.label}</p>
              <div role="radiogroup" aria-label={g.label} className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
                {g.items.map((s, idx) => {
                  const Icon = SCENARIO_ICONS[s.systemAction] ?? Scale;
                  const selected = s.systemAction === form.systemAction;
                  const available = availableActions.has(s.systemAction);
                  const tabbable = selected || (!g.items.some((x) => x.systemAction === form.systemAction) && idx === 0);
                  return (
                    <button
                      key={s.systemAction}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-action={s.systemAction}
                      disabled={!available}
                      tabIndex={tabbable ? 0 : -1}
                      onClick={() => onSelectScenario(s.systemAction)}
                      onKeyDown={(e) => onCardKey(e, g.items, idx)}
                      title={available ? s.description : 'Chưa có loại quyết định đang dùng cho kịch bản này (Thiết lập › Loại quyết định).'}
                      className={cn(
                        'relative flex min-w-0 items-center gap-2.5 rounded-md border px-3 py-2 text-left transition-colors short:py-1',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
                        selected
                          ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-500 dark:border-sky-400 dark:bg-sky-500/10 dark:ring-sky-400'
                          : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-sky-700 dark:hover:bg-slate-800/60',
                        !available && 'cursor-not-allowed opacity-50 hover:border-slate-200 hover:bg-white dark:hover:bg-slate-900'
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-md short:h-6 short:w-6',
                          selected
                            ? 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{s.label}</span>
                        <span className="block truncate text-xs text-slate-500 short:hidden dark:text-slate-400">{s.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {scenario && scenario.legalNotes.length > 0 && !legalNotesDismissed && (
        <div
          role="note"
          className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 short:py-1.5 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <Scale className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <ul className="min-w-0 flex-1 space-y-0.5">
            {scenario.legalNotes.map((n) => (
              <li key={n} className="max-sm:line-clamp-2 short:truncate" title={n}>
                {n}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={onDismissLegalNotes}
            title="Ẩn lưu ý pháp lý"
            aria-label="Ẩn lưu ý pháp lý"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/40"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <section className={FORM_SECTION} aria-labelledby="bulk-basis-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="bulk-basis-heading" className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Quyết định & căn cứ
          </h3>
          {selectedType && (
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge
                status={approval}
                label={APPROVAL_LABELS[approval]}
                tone={approval === 'RequiresApproval' ? 'warning' : 'success'}
                size="sm"
              />
              <Badge variant="neutral" size="sm">Số QĐ: {NUMBER_LABELS[numMode]}</Badge>
              <Badge variant={legalDoc === 'None' ? 'neutral' : 'info'} size="sm">Văn bản: {LEGAL_DOC_LABELS[legalDoc]}</Badge>
              {selectedType.allowBackdateDays != null && (
                <Badge variant="neutral" size="sm">Hồi tố ≤ {selectedType.allowBackdateDays} ngày</Badge>
              )}
            </div>
          )}
        </div>

        <div className={cn(FORM_GRID, 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4')}>
          <div className="md:col-span-2 xl:col-span-2">
            {decisionTypes.length > 1 && decisionTypes.length <= 3 ? (
              <ChoiceButtons
                label="Loại quyết định"
                required
                value={form.decisionTypeId}
                options={decisionTypes.map((d) => ({ value: d.id, label: d.name }))}
                onChange={(v) => onSelectDecisionType(v)}
                error={err('decisionTypeId')}
              />
            ) : (
              <CustomSelect
                id="bulk-decision-type"
                label="Loại quyết định"
                required
                searchable={decisionTypes.length > 6}
                disabled={!form.systemAction || decisionTypes.length <= 1}
                value={form.decisionTypeId}
                onChange={(v) => onSelectDecisionType(String(v || ''))}
                options={decisionTypes.map((d) => ({ value: d.id, label: d.name }))}
                placeholder={form.systemAction ? 'Chọn loại quyết định…' : 'Chọn loại biến động trước'}
                helperText={decisionTypes.length === 1 ? 'Tự chọn — kịch bản này chỉ có 1 loại quyết định.' : undefined}
                error={err('decisionTypeId')}
              />
            )}
          </div>
          <DatePicker
            id="bulk-effective-date"
            label="Ngày hiệu lực"
            required
            value={form.effectiveDate}
            onChange={(v) => patch({ effectiveDate: v })}
            error={err('effectiveDate')}
          />
          <Input
            id="bulk-title"
            label="Tên đợt"
            placeholder="Tự gợi ý theo kịch bản và ngày"
            value={form.title}
            maxLength={300}
            onChange={(e) => patch({ title: e.target.value, titleTouched: e.target.value.trim().length > 0 })}
          />
          {numMode !== 'Hidden' && (
            <ChoiceButtons
              label="Đánh số QĐ"
              value={form.numberingMode}
              options={[
                { value: 'PerAction' as BulkNumberingMode, label: 'Riêng từng người' },
                { value: 'Collective' as BulkNumberingMode, label: 'Tập thể' },
              ]}
              onChange={(v) => patch({ numberingMode: v })}
            />
          )}
          {numMode !== 'Hidden' && form.numberingMode === 'Collective' && (
            <Input
              id="bulk-collective-number"
              label="Số QĐ tập thể"
              required={numMode === 'Required'}
              disabled={numMode === 'Auto'}
              placeholder={numMode === 'Auto' ? 'Tự sinh theo mẫu pháp nhân' : numMode === 'Required' ? 'VD: 125/2026/QĐ-NS' : 'Trống = tự đánh số'}
              value={numMode === 'Auto' ? '' : form.collectiveDecisionNumber}
              onChange={(e) => patch({ collectiveDecisionNumber: e.target.value })}
              error={err('collectiveDecisionNumber')}
            />
          )}
          <div className="md:col-span-2 xl:col-span-4">
            <Textarea
              id="bulk-notes"
              label="Ghi chú / căn cứ"
              rows={2}
              maxLength={1000}
              placeholder="VD: Căn cứ Nghị quyết HĐQT số …; Tờ trình của P. Nhân sự ngày …"
              value={form.notes}
              onChange={(e) => patch({ notes: e.target.value })}
            />
          </div>
        </div>
      </section>
    </div>
  );
};
