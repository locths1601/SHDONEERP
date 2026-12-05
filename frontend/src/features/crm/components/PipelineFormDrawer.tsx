import React, { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check, GitBranch, LayoutTemplate, Save, Settings2 } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { Input, Textarea } from '@/components/common/Input';
import { ChoiceButtons } from '@/components/common/ChoiceButtons';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { Switch } from '@/components/ui/switch';
import { FIELD_ERROR, FIELD_HELP, FIELD_LABEL } from '@/lib/controlSize';
import { cn } from '@/lib/utils';
import { useCrmPrograms } from '../hooks';
import { toastPipelineError, useCrmPipelineTemplates, useSaveCrmPipeline } from '../pipelineHooks';
import { CODE_PATTERN, normalizeCode, pipelineErrorMessage, sortStages, TRANSITION_MODE_META } from '../pipelineHelpers';
import type { CrmPipelineDto, CrmPipelineTemplateDto, CrmTransitionMode } from '../types';
import { BusinessUnitSelect, FORM_GRID_2, FormSection } from './CrmUi';
import { StageChip } from './PipelineUi';

const schema = z.object({
  code: z.string().trim().regex(CODE_PATTERN, 'Chữ HOA A-Z, số, dấu _; 2–40 ký tự, bắt đầu bằng chữ'),
  name: z.string().trim().min(2, 'Nhập tên pipeline').max(200, 'Tối đa 200 ký tự'),
  businessUnitId: z.string().min(1, 'Chọn đơn vị kinh doanh'),
  description: z.string().max(1000, 'Tối đa 1000 ký tự').optional(),
  programIds: z.array(z.string()),
  isDefaultForScope: z.boolean(),
  displayOrder: z.number({ invalid_type_error: 'Nhập số' }).int().min(0).max(9999),
  transitionMode: z.enum(['Free', 'Strict']),
  templateCode: z.string().nullable(),
});
type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = {
  code: '',
  name: '',
  businessUnitId: '',
  description: '',
  programIds: [],
  isDefaultForScope: false,
  displayOrder: 0,
  transitionMode: 'Free',
  templateCode: null,
};

const MODE_OPTIONS: { value: CrmTransitionMode; label: string }[] = [
  { value: 'Free', label: TRANSITION_MODE_META.Free.label },
  { value: 'Strict', label: TRANSITION_MODE_META.Strict.label },
];

const TemplateCard: React.FC<{ selected: boolean; onSelect: () => void; title: string; description: string; template?: CrmPipelineTemplateDto }> = ({
  selected,
  onSelect,
  title,
  description,
  template,
}) => (
  <button
    type="button"
    role="radio"
    aria-checked={selected}
    onClick={onSelect}
    className={cn(
      'w-full text-left rounded-lg border p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
      selected ? 'border-blue-600 bg-blue-50/70 dark:border-sky-500 dark:bg-sky-950/30' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
    )}
  >
    <div className="flex items-start gap-2 min-w-0">
      <span className={cn('mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0', selected ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 dark:border-slate-600')}>
        {selected && <Check className="w-3 h-3" />}
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate">{title}</span>
          {template && <span className="text-[11px] font-mono text-slate-500 shrink-0">{template.code}</span>}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>
        {template && template.stages.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {sortStages(template.stages).map((s) => (
              <StageChip key={s.stageCode} stage={s} />
            ))}
          </div>
        )}
      </div>
    </div>
  </button>
);

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** null = tạo mới. */
  pipeline: CrmPipelineDto | null;
  /** Mở với mẫu chọn sẵn (trạng thái rỗng "Tạo từ mẫu Du học Hàn"). */
  initialTemplateCode?: string | null;
  defaultBusinessUnitId?: string | null;
  onSaved?: (p: CrmPipelineDto) => void;
  onReload?: () => Promise<CrmPipelineDto | undefined>;
}

export const PipelineFormDrawer: React.FC<Props> = ({ isOpen, onClose, pipeline, initialTemplateCode, defaultBusinessUnitId, onSaved, onReload }) => {
  const isEdit = Boolean(pipeline);
  const save = useSaveCrmPipeline();
  const templatesQ = useCrmPipelineTemplates(isOpen && !isEdit);
  const [conflict, setConflict] = useState<unknown>(null);
  const [rowVersion, setRowVersion] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const { control, register, handleSubmit, reset, formState, watch, setValue, setError, getValues } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  const toForm = (p: CrmPipelineDto): FormValues => ({
    code: p.code,
    name: p.name,
    businessUnitId: p.scopeBusinessUnitId,
    description: p.description ?? '',
    programIds: p.programIds ?? [],
    isDefaultForScope: p.isDefaultForScope,
    displayOrder: p.displayOrder,
    transitionMode: 'Free',
    templateCode: null,
  });

  useEffect(() => {
    if (!isOpen) return;
    reset(pipeline ? toForm(pipeline) : { ...EMPTY, businessUnitId: defaultBusinessUnitId ?? '', templateCode: initialTemplateCode ?? null });
    setRowVersion(pipeline?.rowVersion ?? null);
    setConflict(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, pipeline?.id]);

  const businessUnitId = watch('businessUnitId');
  const templateCode = watch('templateCode');
  const programsQ = useCrmPrograms(businessUnitId ? { businessUnitId, status: 'Active' } : undefined, isOpen && Boolean(businessUnitId));
  const programs = useMemo(() => [...(programsQ.data ?? [])].sort((a, b) => a.displayOrder - b.displayOrder || a.code.localeCompare(b.code)), [programsQ.data]);

  // Mẫu chọn từ trạng thái rỗng: điền sẵn mã/tên gợi ý khi còn trống.
  const templates = templatesQ.data ?? [];
  const applyTemplate = (code: string | null) => {
    setValue('templateCode', code, { shouldDirty: true });
    const t = templates.find((x) => x.code === code);
    if (!t) return;
    if (!getValues('code')) setValue('code', normalizeCode(t.suggestedPipelineCode || t.code), { shouldDirty: true, shouldValidate: true });
    if (!getValues('name')) setValue('name', t.name, { shouldDirty: true });
  };
  useEffect(() => {
    if (isOpen && !isEdit && initialTemplateCode && templates.length && !getValues('code')) applyTemplate(initialTemplateCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, templates.length]);

  const onSubmit = handleSubmit(async (v) => {
    try {
      setConflict(null);
      const saved = isEdit
        ? await save.mutateAsync({
            id: pipeline!.id,
            update: {
              name: v.name.trim(),
              description: v.description?.trim() || null,
              programIds: v.programIds,
              isDefaultForScope: v.isDefaultForScope,
              displayOrder: v.displayOrder,
              rowVersion,
            },
          })
        : await save.mutateAsync({
            create: {
              code: v.code.trim(),
              name: v.name.trim(),
              businessUnitId: v.businessUnitId,
              description: v.description?.trim() || null,
              programIds: v.programIds,
              isDefaultForScope: v.isDefaultForScope,
              transitionMode: v.transitionMode,
              templateCode: v.templateCode || null,
            },
          });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'CONCURRENCY_CONFLICT') setConflict(err);
      else if (code === 'DUPLICATE_CODE') setError('code', { message: pipelineErrorMessage(err) ?? 'Mã đã tồn tại' });
      else toastPipelineError(err, isEdit ? 'Không cập nhật được pipeline.' : 'Không tạo được pipeline.');
    }
  });

  const mode = watch('transitionMode');

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={formState.isDirty && !save.isPending}
      icon={<GitBranch className="w-5 h-5" />}
      title={isEdit ? `Sửa pipeline ${pipeline?.code}` : 'Tạo pipeline'}
      subtitle={isEdit ? 'Thông tin chung — cấu hình giai đoạn sửa trong Pipeline Designer' : 'Tạo xong sẽ mở Pipeline Designer với bản nháp v1'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Huỷ
          </Button>
          <Button icon={Save} loading={save.isPending} onClick={onSubmit}>
            {isEdit ? 'Lưu' : 'Tạo pipeline'}
          </Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={onSubmit} noValidate>
        <MutationErrorBanner
          error={conflict}
          isReloading={reloading}
          onReloadLatest={
            onReload
              ? async () => {
                  setReloading(true);
                  try {
                    const fresh = await onReload();
                    if (fresh) {
                      reset(toForm(fresh));
                      setRowVersion(fresh.rowVersion ?? null);
                    }
                    setConflict(null);
                  } finally {
                    setReloading(false);
                  }
                }
              : undefined
          }
        />
        <FormSection icon={<GitBranch className="w-3.5 h-3.5" />} title="Định danh">
          <div className={FORM_GRID_2}>
            <Controller
              control={control}
              name="code"
              render={({ field }) => (
                <Input
                  label="Mã pipeline"
                  required
                  disabled={isEdit}
                  value={field.value}
                  onChange={(e) => field.onChange(normalizeCode(e.target.value))}
                  onBlur={field.onBlur}
                  placeholder="KR_D41_B2C"
                  className="font-mono uppercase"
                  helperText={isEdit ? 'Không đổi được sau khi tạo.' : 'Chữ HOA, số, dấu _ — không đổi được sau khi tạo.'}
                  error={formState.errors.code?.message}
                />
              )}
            />
            <Input label="Tên pipeline" required placeholder="Du học Hàn Quốc D4-1 (B2C)" {...register('name')} error={formState.errors.name?.message} />
            <Controller
              control={control}
              name="businessUnitId"
              render={({ field }) => (
                <BusinessUnitSelect
                  required
                  disabled={isEdit}
                  value={field.value}
                  onChange={(x) => {
                    field.onChange(x || '');
                    setValue('programIds', [], { shouldDirty: true });
                  }}
                  error={formState.errors.businessUnitId?.message}
                />
              )}
            />
            {isEdit ? (
              <Input label="Thứ tự hiển thị" type="number" min={0} {...register('displayOrder', { valueAsNumber: true })} error={formState.errors.displayOrder?.message} />
            ) : (
              <Controller
                control={control}
                name="transitionMode"
                render={({ field }) => (
                  <div>
                    <ChoiceButtons<CrmTransitionMode> label="Chế độ chuyển giai đoạn" value={field.value} onChange={field.onChange} options={MODE_OPTIONS} />
                    <p className={FIELD_HELP}>{TRANSITION_MODE_META[mode].hint}</p>
                  </div>
                )}
              />
            )}
          </div>
          <Textarea label="Mô tả" rows={2} maxLength={1000} {...register('description')} error={formState.errors.description?.message} />
        </FormSection>

        <FormSection icon={<Settings2 className="w-3.5 h-3.5" />} title="Phạm vi áp dụng" hint="Chương trình dùng pipeline này khi tạo cơ hội (lọc theo đơn vị kinh doanh đã chọn).">
          <Controller
            control={control}
            name="programIds"
            render={({ field }) => (
              <div>
                <span className={FIELD_LABEL}>Chương trình</span>
                {!businessUnitId ? (
                  <p className={FIELD_HELP + ' !mt-0'}>Chọn đơn vị kinh doanh trước.</p>
                ) : programsQ.isLoading ? (
                  <p className={FIELD_HELP + ' !mt-0'}>Đang tải chương trình…</p>
                ) : programs.length === 0 ? (
                  <p className={FIELD_HELP + ' !mt-0'}>Đơn vị chưa có chương trình đang áp dụng — cấu hình tại CRM › Chương trình & kỳ nhập học.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto rounded-md border border-slate-200 dark:border-slate-700 p-2">
                    {programs.map((p) => {
                      const checked = field.value.includes(p.id);
                      return (
                        <label key={p.id} className="flex items-center gap-2 min-w-0 px-1.5 py-1 rounded hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-slate-300 accent-blue-600 shrink-0"
                            checked={checked}
                            onChange={() => field.onChange(checked ? field.value.filter((x) => x !== p.id) : [...field.value, p.id])}
                          />
                          <span className="text-[13px] truncate" title={p.name}>
                            {p.name}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 shrink-0">{p.code}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          />
          <Controller
            control={control}
            name="isDefaultForScope"
            render={({ field }) => (
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Pipeline mặc định của đơn vị" />
                Pipeline mặc định của đơn vị kinh doanh
              </label>
            )}
          />
        </FormSection>

        {!isEdit && (
          <FormSection icon={<LayoutTemplate className="w-3.5 h-3.5" />} title="Tạo từ mẫu" hint="Mẫu chỉ sao chép giai đoạn & điều kiện vào bản nháp v1 — sửa thoải mái trước khi xuất bản.">
            <div role="radiogroup" aria-label="Mẫu pipeline" className="space-y-2">
              <TemplateCard
                selected={!templateCode}
                onSelect={() => applyTemplate(null)}
                title="Không dùng mẫu"
                description="Bắt đầu với 3 giai đoạn: Mới (khởi đầu) · Thành công · Thất bại."
              />
              {templatesQ.isLoading && <p className={FIELD_HELP}>Đang tải mẫu…</p>}
              {templatesQ.isError && <p className={FIELD_ERROR}>Không tải được danh sách mẫu.</p>}
              {templates.map((t) => (
                <TemplateCard key={t.code} selected={templateCode === t.code} onSelect={() => applyTemplate(t.code)} title={t.name} description={t.description} template={t} />
              ))}
            </div>
          </FormSection>
        )}
      </form>
    </SideDrawer>
  );
};
