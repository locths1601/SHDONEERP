import React, { useEffect, useId, useState } from 'react';
import { AlertCircle, AlertTriangle, Flag, ListChecks, Pencil, Plus, Settings2, Trash2, X } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { MarkdownViewer } from '@/components/common/MarkdownViewer';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Switch } from '@/components/ui/switch';
import { FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import {
  addKeyField,
  CODE_PATTERN,
  describeRequirement,
  getStageCategoryMeta,
  isProbabilityLocked,
  isTerminalCategory,
  normalizeCode,
  REQUIREMENT_TYPE_META,
  STAGE_CATEGORIES,
  STAGE_CATEGORY_META,
  STAGE_COLOR_TOKENS,
  stageDotClass,
  type PipelineIssue,
} from '../pipelineHelpers';
import { CRM_PIPELINE_LIMITS, CRM_STATIC_FIELDS, type CrmPipelineStageDto, type CrmRequirementType, type CrmStageCategory, type CrmStageRequirementDto } from '../types';
import { FORM_GRID_2, FormSection } from './CrmUi';
import { StageCategoryBadge, StageDot } from './PipelineUi';

export interface IndexedRequirement {
  req: CrmStageRequirementDto;
  /** Vị trí trong mảng requirements của tài liệu (để sửa/xóa). */
  index: number;
}

interface Props {
  stage: CrmPipelineStageDto;
  requirements: IndexedRequirement[];
  issues: PipelineIssue[];
  readOnly: boolean;
  onChange: (patch: Partial<CrmPipelineStageDto>) => void;
  onCategory: (c: CrmStageCategory) => void;
  /** Trả thông điệp lỗi nếu không đổi được (trùng mã). */
  onRenameCode: (newCode: string) => string | null;
  onSetInitial: () => void;
  onRemove: () => void;
  onAddRequirement: (kind: 'Entry' | 'Exit') => void;
  onEditRequirement: (index: number) => void;
  onRemoveRequirement: (index: number) => void;
}

const CATEGORY_OPTIONS = STAGE_CATEGORIES.map((c) => ({ value: c, label: STAGE_CATEGORY_META[c].label }));

const RequirementList: React.FC<{
  title: string;
  kind: 'Entry' | 'Exit';
  items: IndexedRequirement[];
  readOnly: boolean;
  canAdd: boolean;
  onAdd: () => void;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
}> = ({ title, items, readOnly, canAdd, onAdd, onEdit, onRemove }) => (
  <div className="space-y-1.5">
    <div className="flex items-center gap-2">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 flex-1">
        {title} <span className="font-normal tabular-nums text-slate-400">({items.length})</span>
      </h4>
      {!readOnly && (
        <Button size="xs" variant="outline" icon={Plus} onClick={onAdd} disabled={!canAdd} title={canAdd ? 'Thêm điều kiện' : `Tối đa ${CRM_PIPELINE_LIMITS.maxRequirementsPerStage} điều kiện mỗi giai đoạn`}>
          Thêm điều kiện
        </Button>
      )}
    </div>
    {items.length === 0 ? (
      <p className="text-xs text-slate-400 px-1">Không có điều kiện.</p>
    ) : (
      <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-md border border-slate-200 dark:border-slate-700">
        {items.map(({ req, index }) => (
          <li key={index} className="flex items-start gap-2 px-2.5 py-2 min-w-0">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                <span className="text-[13px] font-medium text-slate-800 dark:text-slate-100">{describeRequirement(req)}</span>
                <StatusBadge
                  status={req.isBlocking ? 'Blocking' : 'Warn'}
                  label={req.isBlocking ? 'Chặn' : 'Cảnh báo'}
                  tone={req.isBlocking ? 'danger' : 'warning'}
                  size="sm"
                />
              </div>
              <div className="text-[11px] text-slate-500 truncate" title={req.message ?? undefined}>
                {REQUIREMENT_TYPE_META[req.requirementType as CrmRequirementType]?.label ?? req.requirementType}
                {req.message ? ` · ${req.message}` : ''}
              </div>
            </div>
            {!readOnly && (
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onEdit(index)}
                  aria-label="Sửa điều kiện"
                  title="Sửa điều kiện"
                  className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(index)}
                  aria-label="Xóa điều kiện"
                  title="Xóa điều kiện"
                  className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    )}
  </div>
);

const ReadRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="min-w-0">
    <dt className={FIELD_LABEL}>{label}</dt>
    <dd className="text-sm text-slate-800 dark:text-slate-100 min-w-0 break-words">{children}</dd>
  </div>
);

/** Cột giữa của Pipeline Designer — chi tiết giai đoạn đang chọn (sửa ở Draft, chỉ đọc ở bản khác). */
export const PipelineStageEditor: React.FC<Props> = ({
  stage,
  requirements,
  issues,
  readOnly,
  onChange,
  onCategory,
  onRenameCode,
  onSetInitial,
  onRemove,
  onAddRequirement,
  onEditRequirement,
  onRemoveRequirement,
}) => {
  const [codeInput, setCodeInput] = useState(stage.stageCode);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [keyFieldInput, setKeyFieldInput] = useState('');
  const listId = useId();
  useEffect(() => {
    setCodeInput(stage.stageCode);
    setCodeError(null);
  }, [stage.stageCode]);

  const commitCode = () => {
    if (codeInput === stage.stageCode) return setCodeError(null);
    if (!CODE_PATTERN.test(codeInput)) return setCodeError('Chữ HOA A-Z, số, _; 2–40 ký tự, bắt đầu bằng chữ');
    setCodeError(onRenameCode(codeInput));
  };

  const entry = requirements.filter((r) => r.req.kind !== 'Exit');
  const exit = requirements.filter((r) => r.req.kind === 'Exit');
  const canAddReq = requirements.length < CRM_PIPELINE_LIMITS.maxRequirementsPerStage;
  const locked = isProbabilityLocked(stage.category);
  const terminal = isTerminalCategory(stage.category);
  const keyFieldsFull = stage.keyFieldCodes.length >= CRM_PIPELINE_LIMITS.maxKeyFields;
  const addKf = () => {
    onChange({ keyFieldCodes: addKeyField(stage.keyFieldCodes, keyFieldInput) });
    setKeyFieldInput('');
  };

  const issueList = issues.length > 0 && (
    <ul className="space-y-1">
      {issues.map((i, k) => (
        <li
          key={k}
          className={cn(
            'flex items-start gap-1.5 rounded-md px-2.5 py-1.5 text-xs',
            i.severity === 'error' ? 'bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
          )}
        >
          {i.severity === 'error' ? <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
          <span>{i.message}</span>
        </li>
      ))}
    </ul>
  );

  const requirementsSection = (
    <FormSection
      icon={<ListChecks className="w-3.5 h-3.5" />}
      title={`Điều kiện chuyển giai đoạn (${requirements.length}/${CRM_PIPELINE_LIMITS.maxRequirementsPerStage})`}
      hint={stage.category === 'Lost' ? 'Chuyển sang Thất bại chỉ yêu cầu lý do — điều kiện ở đây sẽ không được đánh giá.' : undefined}
    >
      <RequirementList title="Khi vào" kind="Entry" items={entry} readOnly={readOnly} canAdd={canAddReq} onAdd={() => onAddRequirement('Entry')} onEdit={onEditRequirement} onRemove={onRemoveRequirement} />
      <RequirementList title="Khi rời" kind="Exit" items={exit} readOnly={readOnly} canAdd={canAddReq} onAdd={() => onAddRequirement('Exit')} onEdit={onEditRequirement} onRemove={onRemoveRequirement} />
    </FormSection>
  );

  if (readOnly) {
    return (
      <div className="space-y-3 min-w-0">
        {issueList}
        <FormSection icon={<Settings2 className="w-3.5 h-3.5" />} title={stage.name}>
          <dl className={FORM_GRID_2}>
            <ReadRow label="Mã">
              <span className="font-mono">{stage.stageCode}</span>
            </ReadRow>
            <ReadRow label="Tên tiếng Anh">{stage.nameEn || '—'}</ReadRow>
            <ReadRow label="Loại">
              <StageCategoryBadge category={stage.category} />
            </ReadRow>
            <ReadRow label="Xác suất mặc định">
              <span className="tabular-nums">{stage.defaultProbability}%</span>
            </ReadRow>
            <ReadRow label="Màu">
              <span className="inline-flex items-center gap-1.5">
                <StageDot stage={stage} /> {STAGE_COLOR_TOKENS.find((c) => c.token === stage.colorToken)?.label ?? 'Theo loại'}
              </span>
            </ReadRow>
            <ReadRow label="Khởi đầu">{stage.isInitial ? 'Có' : 'Không'}</ReadRow>
            <ReadRow label="Cảnh báo đứng lâu">{stage.rottingDays ? <span className="tabular-nums">{stage.rottingDays} ngày</span> : '—'}</ReadRow>
            <ReadRow label="Trường chính">
              {stage.keyFieldCodes.length ? (
                <span className="flex flex-wrap gap-1">
                  {stage.keyFieldCodes.map((k) => (
                    <span key={k} className="h-5 px-1.5 inline-flex items-center rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-mono">
                      {k}
                    </span>
                  ))}
                </span>
              ) : (
                '—'
              )}
            </ReadRow>
          </dl>
          <div>
            <span className={FIELD_LABEL}>Hướng dẫn</span>
            <div className="rounded-md border border-slate-200 dark:border-slate-700 p-3 text-sm">
              <MarkdownViewer content={stage.guidanceMarkdown} emptyText="Chưa có hướng dẫn." />
            </div>
          </div>
        </FormSection>
        {requirementsSection}
      </div>
    );
  }

  return (
    <div className="space-y-3 min-w-0">
      {issueList}
      <FormSection icon={<Settings2 className="w-3.5 h-3.5" />} title="Thông tin giai đoạn">
        <div className={FORM_GRID_2}>
          <Input
            label="Mã giai đoạn"
            required
            value={codeInput}
            onChange={(e) => setCodeInput(normalizeCode(e.target.value))}
            onBlur={commitCode}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commitCode())}
            className="font-mono uppercase"
            error={codeError ?? undefined}
            helperText="Đổi mã sẽ cập nhật mọi điều kiện và chuyển giai đoạn liên quan."
          />
          <Input label="Tên giai đoạn" required maxLength={100} value={stage.name} onChange={(e) => onChange({ name: e.target.value })} />
          <Input label="Tên tiếng Anh" maxLength={100} value={stage.nameEn ?? ''} onChange={(e) => onChange({ nameEn: e.target.value })} />
          <div>
            <ChoiceButtons<CrmStageCategory> label="Loại" value={stage.category as CrmStageCategory} onChange={onCategory} options={CATEGORY_OPTIONS} />
            <p className={FIELD_HELP}>{getStageCategoryMeta(stage.category).hint}</p>
          </div>
          <Input
            label="Xác suất mặc định (%)"
            type="number"
            min={0}
            max={100}
            disabled={locked}
            value={stage.defaultProbability}
            onChange={(e) => onChange({ defaultProbability: e.target.value === '' ? 0 : Number(e.target.value) })}
            onWheel={(e) => (e.target as HTMLInputElement).blur()}
            helperText={locked ? 'Tự động theo loại (Thành công 100%, Thất bại 0%).' : 'Gán cho cơ hội khi vào giai đoạn (nếu chưa sửa tay).'}
          />
          <Input
            label="Cảnh báo đứng lâu (ngày)"
            type="number"
            min={1}
            max={365}
            disabled={terminal}
            value={stage.rottingDays ?? ''}
            onChange={(e) => onChange({ rottingDays: e.target.value === '' ? null : Number(e.target.value) })}
            onWheel={(e) => (e.target as HTMLInputElement).blur()}
            helperText="Để trống = không cảnh báo."
          />
          <div>
            <span className={FIELD_LABEL}>Màu</span>
            <div role="radiogroup" aria-label="Màu giai đoạn" className="flex flex-wrap items-center gap-1.5 min-h-9">
              {STAGE_COLOR_TOKENS.map((c) => {
                const active = (stage.colorToken || '') === c.token;
                return (
                  <button
                    key={c.token}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={c.label}
                    title={c.label}
                    onClick={() => onChange({ colorToken: c.token })}
                    className={cn(
                      'w-6 h-6 rounded-full inline-flex items-center justify-center ring-offset-2 ring-offset-white dark:ring-offset-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
                      active && 'ring-2 ring-slate-700 dark:ring-slate-200'
                    )}
                  >
                    <span className={cn('w-5 h-5 rounded-full', c.dot)} />
                  </button>
                );
              })}
              {!stage.colorToken && (
                <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                  <span className={cn('w-2.5 h-2.5 rounded-full', stageDotClass(stage))} /> theo loại
                </span>
              )}
            </div>
          </div>
          <div>
            <span className={FIELD_LABEL}>Giai đoạn khởi đầu</span>
            <label className={cn('flex items-center gap-2 h-[30px] text-[13px]', terminal || stage.isInitial ? 'cursor-default' : 'cursor-pointer')}>
              <Switch checked={stage.isInitial} disabled={terminal || stage.isInitial} onCheckedChange={(v) => v && onSetInitial()} aria-label="Giai đoạn khởi đầu" />
              {stage.isInitial ? (
                <span className="inline-flex items-center gap-1">
                  <Flag className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" /> Cơ hội mới bắt đầu ở đây
                </span>
              ) : (
                'Không'
              )}
            </label>
            <p className={FIELD_HELP}>{terminal ? 'Giai đoạn kết thúc không thể là khởi đầu.' : 'Chỉ một giai đoạn khởi đầu — bật ở giai đoạn khác để chuyển.'}</p>
          </div>
        </div>

        <div>
          <span className={FIELD_LABEL}>
            Trường chính <span className="font-normal normal-case text-slate-400">(tối đa {CRM_PIPELINE_LIMITS.maxKeyFields}, hiện trên thanh giai đoạn)</span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {stage.keyFieldCodes.map((k) => (
              <span key={k} className="h-7 pl-2 pr-1 inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-mono">
                {k}
                <button
                  type="button"
                  aria-label={`Bỏ trường ${k}`}
                  title="Bỏ"
                  onClick={() => onChange({ keyFieldCodes: stage.keyFieldCodes.filter((x) => x !== k) })}
                  className="h-5 w-5 inline-flex items-center justify-center rounded text-slate-500 hover:text-rose-700"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {!keyFieldsFull && (
              <div className="flex items-center gap-1">
                <input
                  list={listId}
                  value={keyFieldInput}
                  onChange={(e) => setKeyFieldInput(e.target.value.replace(/\s/g, ''))}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addKf())}
                  placeholder="Thêm trường…"
                  aria-label="Thêm trường chính"
                  className="h-[23px] w-44 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                />
                <datalist id={listId}>
                  {CRM_STATIC_FIELDS.filter((f) => !stage.keyFieldCodes.includes(f)).map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
                <Button size="xs" variant="outline" onClick={addKf} disabled={!keyFieldInput.trim()}>
                  Thêm
                </Button>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          <Textarea
            label="Hướng dẫn (Markdown)"
            rows={6}
            showCharCount
            maxLength={CRM_PIPELINE_LIMITS.maxGuidanceLength}
            value={stage.guidanceMarkdown ?? ''}
            onChange={(e) => onChange({ guidanceMarkdown: e.target.value })}
            placeholder={'Vd. **Gọi phụ huynh** xác nhận khả năng tài chính\n- Sổ tiết kiệm tối thiểu 10.000 USD'}
          />
          <div className="min-w-0">
            <span className={FIELD_LABEL}>Xem trước</span>
            <div className="rounded-md border border-dashed border-slate-200 dark:border-slate-700 p-3 text-sm min-h-[132px] max-h-60 overflow-y-auto">
              <MarkdownViewer content={stage.guidanceMarkdown} emptyText="Chưa có hướng dẫn." />
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <Button size="sm" variant="outline" icon={Trash2} onClick={onRemove} className="text-rose-700 border-rose-200 hover:bg-rose-50 dark:text-rose-300 dark:border-rose-900">
            Xóa giai đoạn
          </Button>
        </div>
      </FormSection>
      {requirementsSection}
    </div>
  );
};
