import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Layers, Plus, Trash2, Lock, Info, RefreshCw } from 'lucide-react';
import { SideDrawer } from '@/components/common/SideDrawer';
import { Button } from '@/components/common/Button';
import { IconButton } from '@/components/common/IconButton';
import { CustomSelect } from '@/components/common/CustomSelect';
import { Input, Textarea } from '@/components/common/Input';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { BlockSkeleton, QueryErrorState, asApiError, isConflictError } from '@/components/common/QueryState';
import { FIELD_HELP, FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { legalEntityService } from '../../organization/services/legalEntityService';
import { useChecklistTemplate, useCreateChecklistTemplate, useUpdateChecklistTemplate } from '../hooks';
import {
  ChecklistTemplateItem,
  ChecklistTemplateStage,
  MARKET_OPTIONS,
  REQUIREMENT_LEVEL_LABELS,
  RequirementLevel,
  SUBMISSION_TIMING_LABELS,
  SubmissionTiming,
  TEMPLATE_STATUS_LABELS,
} from '../types';

interface Props {
  isOpen: boolean;
  templateId: string | null;
  onClose: () => void;
  onSaved?: (id: string) => void;
}

interface HeaderForm {
  code: string;
  name: string;
  marketCode: string;
  legalEntityId: string;
  description: string;
  sourceDocument: string;
  effectiveFrom: string;
  effectiveTo: string;
}

const EMPTY_HEADER: HeaderForm = {
  code: '',
  name: '',
  marketCode: 'KOREA',
  legalEntityId: '',
  description: '',
  sourceDocument: '',
  effectiveFrom: new Date().toISOString().slice(0, 10),
  effectiveTo: '',
};

const toDateInput = (value?: string | null) => (value ? value.slice(0, 10) : '');
const weekHint = (days?: number | null) =>
  days === null || days === undefined || Number.isNaN(days) ? '' : `≈ tuần ${Math.floor(days / 7) + 1}`;

const TH = 'py-1.5 pr-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400';
const TD = 'py-1.5 pr-2 align-top';

const snapshot = (header: HeaderForm, stages: ChecklistTemplateStage[], items: ChecklistTemplateItem[]) =>
  JSON.stringify({ header, stages, items });

export const ChecklistTemplateEditorDrawer: React.FC<Props> = ({ isOpen, templateId, onClose, onSaved }) => {
  const detailQuery = useChecklistTemplate(isOpen ? templateId : null);
  const { data: detail, isLoading } = detailQuery;
  const createMutation = useCreateChecklistTemplate();
  const updateMutation = useUpdateChecklistTemplate();
  const legalEntitiesQuery = useQuery({
    queryKey: ['student-checklist', 'legal-entity-lookup'],
    queryFn: () => legalEntityService.getLookup(),
    staleTime: 5 * 60 * 1000,
    enabled: isOpen,
  });

  const [header, setHeader] = useState<HeaderForm>(EMPTY_HEADER);
  const [stages, setStages] = useState<ChecklistTemplateStage[]>([]);
  const [items, setItems] = useState<ChecklistTemplateItem[]>([]);
  const [baseline, setBaseline] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [stageToRemove, setStageToRemove] = useState<ChecklistTemplateStage | null>(null);

  const isEdit = Boolean(templateId);
  const readOnly = isEdit && detail?.status !== undefined && detail.status !== 'Draft';

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setConflict(false);
    if (!templateId) {
      const initStages: ChecklistTemplateStage[] = [
        { code: 'GD1', name: 'GĐ1 – Tiếp nhận & hồ sơ đầu vào', displayOrder: 1, startOffsetDays: 0, dueOffsetDays: 14 },
      ];
      setHeader(EMPTY_HEADER);
      setStages(initStages);
      setItems([]);
      setBaseline(snapshot(EMPTY_HEADER, initStages, []));
      return;
    }
    if (detail) {
      const h: HeaderForm = {
        code: detail.code,
        name: detail.name,
        marketCode: detail.marketCode,
        legalEntityId: detail.legalEntityId ?? '',
        description: detail.description ?? '',
        sourceDocument: detail.sourceDocument ?? '',
        effectiveFrom: toDateInput(detail.effectiveFrom),
        effectiveTo: toDateInput(detail.effectiveTo),
      };
      const st = detail.stages.map((s) => ({ ...s }));
      const its = detail.items.map((i) => ({ ...i }));
      setHeader(h);
      setStages(st);
      setItems(its);
      setBaseline(snapshot(h, st, its));
    }
  }, [isOpen, templateId, detail]);

  const isDirty = !readOnly && baseline !== null && snapshot(header, stages, items) !== baseline;

  const sortedStages = useMemo(() => [...stages].sort((a, b) => a.displayOrder - b.displayOrder), [stages]);

  const updateStage = (index: number, patch: Partial<ChecklistTemplateStage>) => {
    setStages((prev) => {
      const next = [...prev];
      const oldCode = next[index].code;
      next[index] = { ...next[index], ...patch };
      if (patch.code !== undefined && patch.code !== oldCode) {
        const newCode = patch.code;
        setItems((its) => its.map((it) => (it.stageCode === oldCode ? { ...it, stageCode: newCode } : it)));
      }
      return next;
    });
  };

  const addStage = () => {
    const last = sortedStages[sortedStages.length - 1];
    const order = (last?.displayOrder ?? 0) + 1;
    const start = (last?.dueOffsetDays ?? -1) + 1;
    setStages((prev) => [...prev, { code: `GD${order}`, name: `Giai đoạn ${order}`, displayOrder: order, startOffsetDays: start, dueOffsetDays: start + 14 }]);
  };

  const removeStage = (code: string) => {
    setStages((prev) => prev.filter((s) => s.code !== code));
    setItems((prev) => prev.filter((i) => i.stageCode !== code));
  };

  /** Giai đoạn đã có hạng mục: xác nhận trước khi xoá (xoá kèm toàn bộ hạng mục). */
  const requestRemoveStage = (stage: ChecklistTemplateStage) => {
    if (items.some((i) => i.stageCode === stage.code)) setStageToRemove(stage);
    else removeStage(stage.code);
  };

  const addItem = (stageCode: string) => {
    const order = items.filter((i) => i.stageCode === stageCode).length + 1;
    setItems((prev) => [
      ...prev,
      {
        stageCode,
        documentCode: '',
        documentName: '',
        requirement: '',
        requirementLevel: 'Required',
        submissionTiming: 'AtIntake',
        dueOffsetDays: null,
        validityDays: null,
        fileNamePattern: '',
        displayOrder: order,
      },
    ]);
  };

  const updateItem = (target: ChecklistTemplateItem, patch: Partial<ChecklistTemplateItem>) =>
    setItems((prev) => prev.map((i) => (i === target ? { ...i, ...patch } : i)));

  const removeItem = (target: ChecklistTemplateItem) => setItems((prev) => prev.filter((i) => i !== target));

  const validate = (): string | null => {
    if (!header.code.trim()) return 'Vui lòng nhập mã bộ checklist.';
    if (!header.name.trim()) return 'Vui lòng nhập tên bộ checklist.';
    if (!header.effectiveFrom) return 'Vui lòng nhập ngày bắt đầu hiệu lực.';
    if (header.effectiveTo && header.effectiveTo < header.effectiveFrom) return 'Ngày hết hiệu lực phải sau ngày bắt đầu.';
    if (stages.length === 0) return 'Bộ checklist cần ít nhất một giai đoạn.';
    const codes = new Set<string>();
    for (const s of stages) {
      if (!s.code.trim() || !s.name.trim()) return 'Mỗi giai đoạn cần có mã và tên.';
      if (codes.has(s.code.trim().toUpperCase())) return `Mã giai đoạn "${s.code}" bị trùng.`;
      codes.add(s.code.trim().toUpperCase());
      if (s.dueOffsetDays < s.startOffsetDays) return `Giai đoạn "${s.name}": hạn hoàn tất phải sau ngày bắt đầu.`;
    }
    for (const i of items) {
      if (!i.documentCode.trim() || !i.documentName.trim()) return 'Mỗi hạng mục cần có mã hồ sơ và tên hồ sơ.';
    }
    return null;
  };

  const handleSave = async () => {
    const msg = validate();
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    setConflict(false);
    const payload = {
      code: header.code.trim(),
      name: header.name.trim(),
      marketCode: header.marketCode,
      legalEntityId: header.legalEntityId || null,
      description: header.description.trim() || null,
      sourceDocument: header.sourceDocument.trim() || null,
      effectiveFrom: header.effectiveFrom,
      effectiveTo: header.effectiveTo || null,
      stages: stages.map((s) => ({ ...s, code: s.code.trim().toUpperCase() })),
      items: items.map((i) => ({
        ...i,
        stageCode: i.stageCode.trim().toUpperCase(),
        documentCode: i.documentCode.trim().toUpperCase(),
        dueOffsetDays: i.dueOffsetDays === null || i.dueOffsetDays === undefined || Number.isNaN(i.dueOffsetDays) ? null : i.dueOffsetDays,
        validityDays: i.validityDays === null || i.validityDays === undefined || Number.isNaN(i.validityDays) ? null : i.validityDays,
      })),
      rowVersion: detail?.rowVersion ?? null,
    };

    try {
      const id = templateId
        ? await updateMutation.mutateAsync({ id: templateId, payload })
        : await createMutation.mutateAsync(payload);
      setBaseline(snapshot(header, stages, items));
      onSaved?.(id);
      onClose();
    } catch (err: unknown) {
      if (isConflictError(err)) {
        setConflict(true);
        return;
      }
      setError(asApiError(err).message || 'Không thể lưu bộ checklist.');
    }
  };

  const reloadLatest = async () => {
    setConflict(false);
    setError(null);
    await detailQuery.refetch();
  };

  const numberOrNull = (v: string) => (v.trim() === '' ? null : Number(v));
  const isSaving = createMutation.isPending || updateMutation.isPending;
  const levelOptions = (Object.keys(REQUIREMENT_LEVEL_LABELS) as RequirementLevel[]).map((k) => ({ value: k, label: REQUIREMENT_LEVEL_LABELS[k] }));
  const timingOptions = (Object.keys(SUBMISSION_TIMING_LABELS) as SubmissionTiming[]).map((k) => ({ value: k, label: SUBMISSION_TIMING_LABELS[k] }));

  const renderBody = () => {
    if (isEdit && isLoading) return <BlockSkeleton blocks={3} className="p-4" />;
    if (isEdit && detailQuery.isError) {
      return (
        <div className="p-4">
          <QueryErrorState error={detailQuery.error} onRetry={() => detailQuery.refetch()} title="Không tải được bộ checklist" compact />
        </div>
      );
    }
    return (
      <div className="space-y-3 p-4 text-xs">
        {readOnly && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Bộ checklist đã {detail?.status === 'Published' ? 'ban hành' : 'ngừng áp dụng'} nên không thể chỉnh sửa. Dùng
              <strong> "Tạo phiên bản mới"</strong> ở danh sách để thay đổi (học viên đã áp vẫn giữ phiên bản cũ), hoặc
              <strong> "Sao chép"</strong> để tạo một bộ checklist mới với mã khác.
            </span>
          </div>
        )}
        {conflict && (
          <div role="alert" className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200">
            <span className="flex-1 min-w-0">
              Bộ checklist đã được người khác cập nhật trong lúc bạn chỉnh sửa. Tải lại dữ liệu mới nhất (các thay đổi chưa lưu sẽ bị thay thế) rồi nhập lại.
            </span>
            <Button variant="outline" size="sm" icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={reloadLatest}
              isLoading={detailQuery.isFetching} className="shrink-0">
              Tải lại dữ liệu mới nhất
            </Button>
          </div>
        )}
        {error && (
          <div role="alert" className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/50">
            {error}
          </div>
        )}

        {/* 1. Thông tin chung & hiệu lực */}
        <section className={FORM_SECTION}>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">Thông tin chung & thời gian áp dụng</h3>
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`}>
            <Input id="ck-code" label="Mã bộ checklist" required value={header.code} disabled={isEdit}
              onChange={(e) => setHeader({ ...header, code: e.target.value.toUpperCase() })} placeholder="VD: KR-HS-01" />
            <div className="sm:col-span-1 lg:col-span-2">
              <Input id="ck-name" label="Tên bộ checklist" required value={header.name} disabled={readOnly}
                onChange={(e) => setHeader({ ...header, name: e.target.value })} placeholder="VD: Checklist hồ sơ du học Hàn Quốc" />
            </div>
            <CustomSelect id="ck-market" label="Thị trường" required value={header.marketCode} disabled={readOnly}
              onChange={(v) => setHeader({ ...header, marketCode: v })}
              options={MARKET_OPTIONS.map((m) => ({ value: m.value, label: m.label }))} />
            <Input id="ck-from" type="date" label="Áp dụng từ ngày" required value={header.effectiveFrom} disabled={readOnly}
              onChange={(e) => setHeader({ ...header, effectiveFrom: e.target.value })} />
            <Input id="ck-to" type="date" label="Đến ngày" value={header.effectiveTo} disabled={readOnly}
              helperText="Để trống = không thời hạn"
              onChange={(e) => setHeader({ ...header, effectiveTo: e.target.value })} />
            <div className="sm:col-span-2">
              <CustomSelect id="ck-le" label="Phạm vi pháp nhân" value={header.legalEntityId} disabled={readOnly}
                placeholder="Tất cả pháp nhân" searchable
                onChange={(v) => setHeader({ ...header, legalEntityId: v })}
                options={[
                  { value: '', label: 'Tất cả pháp nhân' },
                  ...(legalEntitiesQuery.data ?? []).map((le) => ({ value: le.id, label: `${le.name} (${le.code})` })),
                ]} />
            </div>
            <div className="sm:col-span-2">
              <Input id="ck-source" label="Văn bản nguồn" value={header.sourceDocument} disabled={readOnly}
                onChange={(e) => setHeader({ ...header, sourceDocument: e.target.value })} placeholder="VD: SHD-KR-HS-01 (Ban hành lần 01)" />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <Textarea id="ck-desc" label="Ghi chú" rows={2} value={header.description} disabled={readOnly}
                onChange={(e) => setHeader({ ...header, description: e.target.value })} />
            </div>
          </div>
          <p className={`${FIELD_HELP} flex items-start gap-1.5`}>
            <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
            <span>
              Học viên được áp bộ checklist có hiệu lực tại <strong>ngày nhập học</strong>. Hai bộ đang ban hành cùng thị trường và phạm vi pháp nhân không được chồng thời gian áp dụng.
            </span>
          </p>
        </section>

        {/* 2. Giai đoạn */}
        <section className={FORM_SECTION}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="min-w-0 truncate text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 shrink-0 text-indigo-500" /> Giai đoạn xử lý hồ sơ ({stages.length})
            </h3>
            {!readOnly && (
              <Button variant="outline" size="sm" className="shrink-0" icon={<Plus className="w-3.5 h-3.5" />} onClick={addStage}
                title="Thêm giai đoạn" aria-label="Thêm giai đoạn">
                <span className="hidden sm:inline">Thêm giai đoạn</span>
              </Button>
            )}
          </div>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead className="border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className={`${TH} w-20`}>Thứ tự</th>
                  <th className={`${TH} w-32`}>Mã</th>
                  <th className={TH}>Tên giai đoạn</th>
                  <th className={`${TH} w-36`} title="Số ngày sau ngày nhập học">Bắt đầu (ngày)</th>
                  <th className={`${TH} w-36`}>Hạn hoàn tất (ngày)</th>
                  <th className="py-1.5 w-9"><span className="sr-only">Thao tác</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sortedStages.map((s) => {
                  const idx = stages.indexOf(s);
                  return (
                    <tr key={idx}>
                      <td className={TD}>
                        <Input controlSize="xs" type="number" value={s.displayOrder} disabled={readOnly} aria-label="Thứ tự"
                          onChange={(e) => updateStage(idx, { displayOrder: Number(e.target.value) })} />
                      </td>
                      <td className={TD}>
                        <Input controlSize="xs" value={s.code} disabled={readOnly} aria-label="Mã giai đoạn"
                          onChange={(e) => updateStage(idx, { code: e.target.value.toUpperCase() })} />
                      </td>
                      <td className={TD}>
                        <Input controlSize="xs" value={s.name} disabled={readOnly} aria-label="Tên giai đoạn"
                          onChange={(e) => updateStage(idx, { name: e.target.value })} />
                      </td>
                      <td className={TD}>
                        <Input controlSize="xs" type="number" min={0} value={s.startOffsetDays} disabled={readOnly} aria-label="Ngày bắt đầu"
                          helperText={weekHint(s.startOffsetDays) || undefined}
                          onChange={(e) => updateStage(idx, { startOffsetDays: Number(e.target.value) })} />
                      </td>
                      <td className={TD}>
                        <Input controlSize="xs" type="number" min={0} value={s.dueOffsetDays} disabled={readOnly} aria-label="Hạn hoàn tất"
                          helperText={weekHint(s.dueOffsetDays) || undefined}
                          onChange={(e) => updateStage(idx, { dueOffsetDays: Number(e.target.value) })} />
                      </td>
                      <td className="py-1.5 text-right align-top">
                        {!readOnly && (
                          <IconButton size="xs" variant="ghost" icon={Trash2} label="Xoá giai đoạn và các hạng mục của giai đoạn"
                            className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            onClick={() => requestRemoveStage(s)} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3. Hạng mục theo giai đoạn */}
        {sortedStages.map((s) => {
          const stageItems = items.filter((i) => i.stageCode === s.code).sort((a, b) => a.displayOrder - b.displayOrder);
          return (
            <section key={s.code} className={FORM_SECTION}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate" title={s.name}>{s.name}</h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    Ngày {s.startOffsetDays} → {s.dueOffsetDays} sau nhập học · {stageItems.length} hạng mục ·{' '}
                    {stageItems.filter((i) => i.requirementLevel === 'Required').length} bắt buộc
                  </p>
                </div>
                {!readOnly && (
                  <Button variant="outline" size="sm" className="shrink-0" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => addItem(s.code)}
                    title="Thêm hạng mục" aria-label={`Thêm hạng mục vào ${s.name}`}>
                    <span className="hidden sm:inline">Thêm hạng mục</span>
                  </Button>
                )}
              </div>
              {stageItems.length === 0 ? (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 py-3 px-3 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 text-slate-500">
                  <span className="flex-1">Chưa có hạng mục hồ sơ nào trong giai đoạn này.</span>
                  {!readOnly && (
                    <Button variant="ghost" size="xs" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => addItem(s.code)}>
                      Thêm hạng mục đầu tiên
                    </Button>
                  )}
                </div>
              ) : (
                <div className="relative overflow-x-auto">
                  <table className="w-full min-w-[1360px] text-left">
                    <thead className="border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className={`${TH} w-16`}>STT</th>
                        <th className={`${TH} w-36`}>Mã hồ sơ</th>
                        <th className={`${TH} w-56`}>Tên hồ sơ</th>
                        <th className={`${TH} min-w-[240px]`}>Yêu cầu kiểm tra</th>
                        <th className={`${TH} w-32`}>Mức độ</th>
                        <th className={`${TH} w-36`}>Thời điểm nộp</th>
                        <th className={`${TH} w-28`} title="Để trống = theo hạn của giai đoạn">Hạn bổ sung</th>
                        <th className={`${TH} w-24`} title="Số ngày giấy tờ còn giá trị">Hiệu lực</th>
                        <th className={`${TH} w-40`}>Tên file chuẩn</th>
                        <th className="py-1.5 w-9"><span className="sr-only">Thao tác</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {stageItems.map((it, rowIdx) => (
                        <tr key={`${it.stageCode}-${rowIdx}`}>
                          <td className={TD}>
                            <Input controlSize="xs" type="number" value={it.displayOrder} disabled={readOnly} aria-label="Số thứ tự"
                              onChange={(e) => updateItem(it, { displayOrder: Number(e.target.value) })} />
                          </td>
                          <td className={TD}>
                            <Input controlSize="xs" value={it.documentCode} disabled={readOnly} aria-label="Mã hồ sơ" placeholder="PASSPORT"
                              onChange={(e) => updateItem(it, { documentCode: e.target.value.toUpperCase() })} />
                          </td>
                          <td className={TD}>
                            <Input controlSize="xs" value={it.documentName} disabled={readOnly} aria-label="Tên hồ sơ"
                              onChange={(e) => updateItem(it, { documentName: e.target.value })} />
                          </td>
                          <td className={TD}>
                            <Textarea rows={2} title={it.requirement ?? undefined} value={it.requirement ?? ''} disabled={readOnly} aria-label="Yêu cầu kiểm tra"
                              onChange={(e) => updateItem(it, { requirement: e.target.value })} />
                          </td>
                          <td className={TD}>
                            <CustomSelect size="sm" value={it.requirementLevel} disabled={readOnly} ariaLabel="Mức độ bắt buộc"
                              onChange={(v) => updateItem(it, { requirementLevel: v as RequirementLevel })}
                              options={levelOptions} />
                          </td>
                          <td className={TD}>
                            <CustomSelect size="sm" value={it.submissionTiming} disabled={readOnly} ariaLabel="Thời điểm nộp"
                              onChange={(v) => updateItem(it, { submissionTiming: v as SubmissionTiming })}
                              options={timingOptions} />
                          </td>
                          <td className={TD}>
                            <Input controlSize="xs" type="number" min={s.startOffsetDays} value={it.dueOffsetDays ?? ''} disabled={readOnly}
                              aria-label="Hạn bổ sung (ngày)" placeholder={String(s.dueOffsetDays)}
                              helperText={weekHint(it.dueOffsetDays ?? s.dueOffsetDays) || undefined}
                              onChange={(e) => updateItem(it, { dueOffsetDays: numberOrNull(e.target.value) })} />
                          </td>
                          <td className={TD}>
                            <Input controlSize="xs" type="number" min={1} value={it.validityDays ?? ''} disabled={readOnly}
                              aria-label="Hiệu lực giấy tờ (ngày)" placeholder="—"
                              onChange={(e) => updateItem(it, { validityDays: numberOrNull(e.target.value) })} />
                          </td>
                          <td className={TD}>
                            <Input controlSize="xs" value={it.fileNamePattern ?? ''} disabled={readOnly} aria-label="Tên file chuẩn"
                              placeholder="Không bắt buộc"
                              onChange={(e) => updateItem(it, { fileNamePattern: e.target.value })} />
                          </td>
                          <td className="py-1.5 text-right align-top">
                            {!readOnly && (
                              <IconButton size="xs" variant="ghost" icon={Trash2} label="Xoá hạng mục"
                                className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                onClick={() => removeItem(it)} />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          );
        })}

        <p className={FIELD_HELP}>
          <strong>Hạn bổ sung</strong> để trống = theo hạn của giai đoạn. <strong>Hiệu lực</strong> = số ngày giấy tờ còn giá trị kể từ ngày cấp/công chứng
          (VD: 90 ngày với hồ sơ lãnh sự "trong vòng 3 tháng"). Hạng mục <strong>"Nếu có"</strong> chỉ tính vào tiến độ khi nhân viên xác nhận học viên có loại giấy tờ đó.
        </p>
      </div>
    );
  };

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      icon={<ClipboardList className="w-5 h-5 text-sky-600" />}
      title={isEdit ? `${detail?.name ?? 'Bộ checklist'}${detail ? ` – phiên bản ${detail.versionNo}` : ''}` : 'Tạo bộ checklist hồ sơ'}
      subtitle="Quy định hồ sơ học viên phải cung cấp theo từng giai đoạn, mức độ bắt buộc, hạn bổ sung và thời gian áp dụng."
      headerActions={
        detail ? (
          <StatusBadge
            status={detail.status === 'Published' ? 'Active' : detail.status === 'Retired' ? 'Deprecated' : 'Draft'}
            label={TEMPLATE_STATUS_LABELS[detail.status]}
            size="sm"
          />
        ) : undefined
      }
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <Button variant="secondary" size="md" onClick={onClose} disabled={isSaving}>
            {readOnly ? 'Đóng' : 'Huỷ'}
          </Button>
          {!readOnly && (
            <Button variant="primary" size="md" onClick={handleSave} isLoading={isSaving} disabled={isEdit && (isLoading || detailQuery.isError)}>
              Lưu bản nháp
            </Button>
          )}
        </div>
      }
    >
      {renderBody()}

      <ConfirmDialog
        isOpen={Boolean(stageToRemove)}
        onClose={() => setStageToRemove(null)}
        onConfirm={() => {
          if (stageToRemove) removeStage(stageToRemove.code);
          setStageToRemove(null);
        }}
        title="Xoá giai đoạn"
        message={stageToRemove
          ? `Xoá giai đoạn "${stageToRemove.name}" cùng ${items.filter((i) => i.stageCode === stageToRemove.code).length} hạng mục hồ sơ của giai đoạn này? Thay đổi chỉ áp dụng khi bấm "Lưu bản nháp".`
          : ''}
        confirmLabel="Xoá giai đoạn"
        variant="danger"
      />
    </SideDrawer>
  );
};
