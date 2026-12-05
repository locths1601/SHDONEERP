import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { AlertTriangle, Crown, Edit2, Info, Power, PowerOff, Plus, Sparkles, Users } from 'lucide-react';
import {
  Button,
  Can,
  ConfirmDialog,
  EmptyState,
  Input,
  PageContainer,
  SearchInput,
  Select,
  SideDrawer,
  Switch,
  Tabs,
  Textarea,
} from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { orgUnitService } from '@/services/orgUnitService';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import type { OrgUnitTreeItem } from '@/types/organization';
import { hrmSetupService } from '../services/hrmSetupService';
import {
  ORG_UNIT_TYPE_LABELS,
  POSITION_PERMISSION,
  orgStructureService,
  useOrgStructureMutation,
  useOrgUnitPositions,
  usePositionTemplates,
  useResolvedGradeScale,
  type OrgUnitPosition,
  type PositionTemplate,
} from '../orgStructure';
import { StatusBadge } from '@/components/common/StatusBadge';

const DEFAULT_REPORTS_TO = '__DEFAULT__';
const NOTHING_TO_GENERATE = new Set(['NOTHING_TO_GENERATE']);
/** Lỗi backend hiển thị ngay dưới ô — không bật thêm toast. */
const POSITION_FIELD_ERRORS = new Set(['DUPLICATE_CODE', 'HEAD_ALREADY_EXISTS', 'REPORTS_TO_CYCLE', 'GRADE_NOT_IN_SCALE', 'INVALID_GRADE_RANGE']);
const NONE = '__NONE__';
const EMPTY_LIST: never[] = [];

interface FlatUnit {
  unit: OrgUnitTreeItem;
  depth: number;
}

const flatten = (nodes: OrgUnitTreeItem[], depth = 0, out: FlatUnit[] = []): FlatUnit[] => {
  [...nodes]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'vi'))
    .forEach((n) => {
      out.push({ unit: n, depth });
      if (n.children?.length) flatten(n.children, depth + 1, out);
    });
  return out;
};

const normalize = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();

/** Ô định biên: "đang giữ / định biên" — đỏ khi vượt, vàng khi đủ. */
/** Ô "Đang giữ" (tô màu theo định biên: đỏ khi vượt, vàng khi đủ) hoặc ô "Định biên". */
const QuotaCell: React.FC<{ p: OrgUnitPosition; only: 'occupied' | 'quota' }> = ({ p, only }) => {
  if (only === 'quota')
    return p.headcountQuota == null
      ? <span className="text-xs text-slate-400">Không giới hạn</span>
      : <span className="text-sm text-slate-700 dark:text-slate-200">{p.headcountQuota}</span>;
  if (p.headcountQuota == null) return <span className="text-sm text-slate-700 dark:text-slate-200">{p.occupiedCount}</span>;
  const tone = p.isOverQuota ? 'text-rose-700 dark:text-rose-300' : p.isFull ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300';
  return (
    <span className={`inline-flex items-center gap-1 text-sm font-semibold ${tone}`} title={p.isOverQuota ? 'Vượt định biên' : p.isFull ? 'Đã đủ định biên' : 'Còn chỗ'}>
      {p.isOverQuota && <AlertTriangle className="h-3.5 w-3.5" aria-hidden />}
      {p.occupiedCount}
    </span>
  );
};

// ======================================================================== Drawer chức vụ

interface PositionForm {
  code: string;
  name: string;
  positionTypeId: string;
  isHead: boolean;
  headcountQuota: string;
  reportsTo: string;
  defaultJobId: string;
  minGradeId: string;
  maxGradeId: string;
  allowConcurrent: boolean;
  sortOrder: string;
  description: string;
}

const PositionDrawer: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  unit: OrgUnitTreeItem;
  position: OrgUnitPosition | null;
  sameLegalEntityPositions: OrgUnitPosition[];
}> = ({ isOpen, onClose, unit, position, sameLegalEntityPositions }) => {
  const isEditing = Boolean(position);
  const [form, setForm] = useState<PositionForm | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const { data: positionTypes = [] } = useQuery({
    queryKey: ['hrm-setup', 'position-types', 'active-options'],
    queryFn: () => hrmSetupService.list('position-types', { includeInactive: false }),
    enabled: isOpen,
    staleTime: 60_000,
  });
  const { data: jobs = [] } = useQuery({
    queryKey: ['hrm-setup', 'jobs', 'active-options', unit.legalEntityId],
    queryFn: () => hrmSetupService.list('jobs', { includeInactive: false, legalEntityId: unit.legalEntityId }),
    enabled: isOpen,
    staleTime: 60_000,
  });
  const { data: scale } = useResolvedGradeScale(isOpen ? unit.id : undefined);
  // Phiên bản bản ghi lúc nạp form — giữ cố định để lỗi 409 không bị "nuốt" khi danh sách tự tải lại.
  const rowVersion = useRef<string | null>(null);

  const save = useOrgStructureMutation(
    (payload: Record<string, unknown>) =>
      position ? orgStructureService.updatePosition(position.id, payload) : orgStructureService.createPosition(payload),
    position ? 'Đã cập nhật chức vụ.' : 'Đã thêm chức vụ.',
    POSITION_FIELD_ERRORS
  );

  const loadForm = (p: OrgUnitPosition | null) => {
    setErrors({});
    rowVersion.current = p?.rowVersionBase64 ?? null;
    setForm({
      code: p?.code ?? '',
      name: p?.name ?? '',
      positionTypeId: p?.positionTypeId ?? '',
      isHead: p?.isHead ?? false,
      headcountQuota: p?.headcountQuota != null ? String(p.headcountQuota) : '',
      reportsTo: p?.reportsToOrgUnitPositionId ?? DEFAULT_REPORTS_TO,
      defaultJobId: p?.defaultJobId ?? NONE,
      minGradeId: p?.minGradeId ?? NONE,
      maxGradeId: p?.maxGradeId ?? NONE,
      allowConcurrent: p?.allowConcurrent ?? true,
      sortOrder: String(p?.sortOrder ?? 50),
      description: p?.description ?? '',
    });
  };
  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    loadForm(position);
  }, [isOpen, position?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!form) return null;
  const bannerError = save.error && !POSITION_FIELD_ERRORS.has((save.error as any)?.code) ? save.error : null;
  const selectedType = positionTypes.find((t) => t.id === form.positionTypeId);
  const gradeOptions = [{ value: NONE, label: 'Không giới hạn' }, ...(scale?.grades ?? []).map((g) => ({ value: g.id, label: g.name }))];
  const reportsToOptions = [
    { value: DEFAULT_REPORTS_TO, label: form.isHead ? 'Mặc định: trưởng đơn vị cấp trên' : 'Mặc định: trưởng đơn vị này' },
    ...sameLegalEntityPositions
      .filter((p) => p.id !== position?.id && p.isActive && p.isManagerial)
      .map((p) => ({ value: p.id, label: `${p.name} — ${p.orgUnitName}` })),
  ];

  const submit = async () => {
    const next: Record<string, string> = {};
    if (!isEditing && !/^[A-Za-z0-9_-]+$/.test(form.code.trim())) next.code = 'Mã chỉ gồm chữ không dấu, số, "_" hoặc "-".';
    if (!form.name.trim()) next.name = 'Nhập tên chức vụ.';
    if (!form.positionTypeId) next.positionTypeId = 'Chọn chức vụ chuẩn.';
    if (form.isHead && selectedType && !selectedType.isManagerial) next.isHead = 'Trưởng đơn vị phải thuộc chức vụ chuẩn có tính quản lý.';
    const quota = form.headcountQuota.trim() === '' ? null : Number(form.headcountQuota);
    if (quota != null && (!Number.isInteger(quota) || quota < 0)) next.headcountQuota = 'Định biên là số nguyên ≥ 0, hoặc để trống.';
    setErrors(next);
    if (Object.keys(next).length) return;

    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      positionTypeId: form.positionTypeId,
      isHead: form.isHead,
      headcountQuota: quota,
      reportsToOrgUnitPositionId: form.reportsTo === DEFAULT_REPORTS_TO ? null : form.reportsTo,
      defaultJobId: form.defaultJobId === NONE ? null : form.defaultJobId,
      minGradeId: form.minGradeId === NONE ? null : form.minGradeId,
      maxGradeId: form.maxGradeId === NONE ? null : form.maxGradeId,
      allowConcurrent: form.allowConcurrent,
      sortOrder: Number(form.sortOrder) || 0,
      description: form.description.trim() || null,
    };
    if (position) payload.rowVersionBase64 = rowVersion.current ?? '';
    else {
      payload.orgUnitId = unit.id;
      payload.code = form.code.trim().toUpperCase();
    }
    try {
      await save.mutateAsync(payload);
      onClose();
    } catch (err: any) {
      if (err?.code === 'DUPLICATE_CODE') setErrors({ code: err.message });
      else if (err?.code === 'HEAD_ALREADY_EXISTS') setErrors({ isHead: err.message });
      else if (err?.code === 'REPORTS_TO_CYCLE') setErrors({ reportsTo: err.message });
      else if (err?.code === 'GRADE_NOT_IN_SCALE' || err?.code === 'INVALID_GRADE_RANGE') setErrors({ maxGradeId: err.message });
    }
  };

  const set = (patch: Partial<PositionForm>) => {
    setForm({ ...form, ...patch });
    // Lỗi của ô vừa sửa (và lỗi khoảng bậc gắn ở ô "Đến bậc") không còn đúng nữa
    const touched = Object.keys(patch).flatMap((k) => (k === 'minGradeId' ? [k, 'maxGradeId'] : [k]));
    if (touched.some((k) => errors[k])) setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !touched.includes(k))));
  };
  const selectValue = (v: any) => String(v?.target?.value ?? v ?? '');

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Sửa: ${position?.name}` : 'Thêm chức vụ'}
      subtitle={unit.name}
      footer={
        <div className="flex w-full justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Hủy</Button>
          <Button onClick={submit} isLoading={save.isPending}>{isEditing ? 'Lưu thay đổi' : 'Thêm chức vụ'}</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <MutationErrorBanner error={bannerError} onReloadLatest={position ? () => { save.reset(); loadForm(position); } : undefined} />
        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-[1fr_120px]`}>
          <Input id="pos-code" label="Mã *" disabled={isEditing} className="uppercase" value={form.code} placeholder="VD: KOREA_LEAD"
            error={errors.code} helperText={isEditing ? 'Mã không đổi được sau khi tạo.' : 'Duy nhất trong đơn vị.'}
            onChange={(e) => set({ code: e.target.value })} />
          <Input id="pos-sort" label="Thứ tự" type="number" min={0} value={form.sortOrder} onChange={(e) => set({ sortOrder: e.target.value })} />
        </div>
        <Input id="pos-name" label="Tên chức vụ *" value={form.name} placeholder="VD: Trưởng nhóm Hàn Quốc" error={errors.name}
          onChange={(e) => set({ name: e.target.value })} />
        <Select id="pos-type" label="Chức vụ chuẩn *" isClearable={false} error={errors.positionTypeId}
          helperText="Dùng để so sánh thẩm quyền giữa các phòng và quy tắc duyệt chung."
          options={positionTypes.map((t) => ({ value: t.id, label: `${t.name} (cấp ${t.authorityLevel})` }))}
          value={form.positionTypeId}
          onChange={(v: any) => {
            const id = selectValue(v);
            const type = positionTypes.find((t) => t.id === id);
            set({ positionTypeId: id, isHead: !type ? form.isHead : !isEditing ? Boolean(type.isHeadOfUnit) : form.isHead && Boolean(type.isManagerial) });
          }} />

        <div className="flex items-start justify-between gap-4 rounded-md border border-slate-200 px-3 py-2.5 dark:border-slate-700">
          <label htmlFor="pos-head" className="min-w-0 cursor-pointer">
            <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">Trưởng đơn vị</span>
            <span className="mt-0.5 block text-xs text-slate-500">Người giữ chức vụ này là trưởng của {unit.name}. Mỗi đơn vị chỉ có một.</span>
            {errors.isHead && <span className="mt-0.5 block text-xs text-rose-600 dark:text-rose-400">{errors.isHead}</span>}
          </label>
          <Switch id="pos-head" aria-label="Trưởng đơn vị" checked={form.isHead} onCheckedChange={(c) => set({ isHead: c })} />
        </div>

        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
          <Input id="pos-quota" label="Định biên" type="number" min={0} value={form.headcountQuota} placeholder="Không giới hạn"
            error={errors.headcountQuota} helperText="Vượt định biên vẫn phân công được nhưng phải ghi lý do."
            onChange={(e) => set({ headcountQuota: e.target.value })} />
          <Select id="pos-default-job" label="Chức danh gợi ý" isClearable={false} searchable={jobs.length > 8}
            helperText="Tự điền khi phân công vào chức vụ này."
            options={[{ value: NONE, label: 'Không gợi ý' }, ...jobs.map((j) => ({ value: j.id, label: j.name }))]}
            value={form.defaultJobId} onChange={(v: any) => set({ defaultJobId: selectValue(v) })} />
        </div>

        <Select id="pos-reports-to" label="Báo cáo cho" isClearable={false} searchable error={errors.reportsTo}
          helperText="Dùng để tự gợi ý quản lý trực tiếp khi phân công."
          options={reportsToOptions} value={form.reportsTo} onChange={(v: any) => set({ reportsTo: selectValue(v) })} />

        <div className={FORM_SECTION}>
          <div>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Khoảng bậc được nhận</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {scale ? `Theo thang "${scale.name}" đang áp dụng cho đơn vị này.` : 'Đơn vị chưa có thang cấp bậc áp dụng.'}
            </p>
          </div>
          <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
            <Select id="pos-min-grade" label="Từ bậc" isClearable={false} disabled={!scale} options={gradeOptions}
              value={form.minGradeId} onChange={(v: any) => set({ minGradeId: selectValue(v) })} />
            <Select id="pos-max-grade" label="Đến bậc" isClearable={false} disabled={!scale} options={gradeOptions} error={errors.maxGradeId}
              value={form.maxGradeId} onChange={(v: any) => set({ maxGradeId: selectValue(v) })} />
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          <Switch aria-label="Cho phép kiêm nhiệm" checked={form.allowConcurrent} onCheckedChange={(c) => set({ allowConcurrent: c })} />
          Cho phép kiêm nhiệm chức vụ này (chỉ người cùng pháp nhân)
        </label>

        <Textarea id="pos-desc" label="Mô tả" rows={2} value={form.description} onChange={(e) => set({ description: e.target.value })} />
      </div>
    </SideDrawer>
  );
};

// ======================================================================== Tab bộ mẫu

const TemplateDrawer: React.FC<{ isOpen: boolean; onClose: () => void; template: PositionTemplate | null; defaultUnitType: string }> = ({
  isOpen,
  onClose,
  template,
  defaultUnitType,
}) => {
  const [form, setForm] = useState({ orgUnitType: defaultUnitType, positionTypeId: '', positionCode: '', defaultName: '', isHead: false, headcountQuota: '', sortOrder: '50' });
  const { data: positionTypes = [] } = useQuery({
    queryKey: ['hrm-setup', 'position-types', 'active-options'],
    queryFn: () => hrmSetupService.list('position-types', { includeInactive: false }),
    enabled: isOpen,
    staleTime: 60_000,
  });
  const rowVersion = useRef<string | null>(null);
  const save = useOrgStructureMutation(
    (payload: Record<string, unknown>) =>
      template ? orgStructureService.updateTemplate(template.id, payload) : orgStructureService.createTemplate(payload),
    template ? 'Đã cập nhật bộ mẫu.' : 'Đã thêm vào bộ mẫu.'
  );
  const loadForm = (t: PositionTemplate | null) => {
    rowVersion.current = t?.rowVersionBase64 ?? null;
    setForm({
      orgUnitType: t?.orgUnitType ?? defaultUnitType,
      positionTypeId: t?.positionTypeId ?? '',
      positionCode: t?.positionCode ?? '',
      defaultName: t?.defaultName ?? '',
      isHead: t?.isHead ?? false,
      headcountQuota: t?.headcountQuota != null ? String(t.headcountQuota) : '',
      sortOrder: String(t?.sortOrder ?? 50),
    });
  };
  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    loadForm(template);
  }, [isOpen, template?.id, defaultUnitType]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const quota = form.headcountQuota.trim() === '' ? null : Number(form.headcountQuota);
    const payload: Record<string, unknown> = { defaultName: form.defaultName.trim(), isHead: form.isHead, headcountQuota: quota, sortOrder: Number(form.sortOrder) || 0 };
    if (template) payload.rowVersionBase64 = rowVersion.current ?? '';
    else Object.assign(payload, { orgUnitType: form.orgUnitType, positionTypeId: form.positionTypeId, positionCode: form.positionCode.trim().toUpperCase() });
    try {
      await save.mutateAsync(payload);
      onClose();
    } catch {
      /* Lỗi hiện ở banner đầu form (409 có nút "Tải lại mới nhất") */
    }
  };
  const sample = form.defaultName.replace('{UNIT}', 'Phòng Tuyển sinh');

  return (
    <SideDrawer isOpen={isOpen} onClose={onClose} title={template ? 'Sửa mục trong bộ mẫu' : 'Thêm vào bộ mẫu'}
      footer={
        <div className="flex w-full justify-end gap-3">
          <Button variant="outline" onClick={onClose}>Hủy</Button>
          <Button onClick={submit} isLoading={save.isPending} disabled={!form.defaultName.trim() || (!template && (!form.positionTypeId || !form.positionCode.trim()))}>Lưu</Button>
        </div>
      }>
      <div className="space-y-4">
        <MutationErrorBanner error={save.error} onReloadLatest={template ? () => { save.reset(); loadForm(template); } : undefined} />
        <Select id="tpl-unit-type" label="Loại đơn vị" isClearable={false} disabled={Boolean(template)}
          options={Object.entries(ORG_UNIT_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
          value={form.orgUnitType} onChange={(v: any) => setForm({ ...form, orgUnitType: String(v?.target?.value ?? v) })} />
        <Select id="tpl-type" label="Chức vụ chuẩn" isClearable={false} disabled={Boolean(template)}
          options={positionTypes.map((t) => ({ value: t.id, label: t.name }))}
          value={form.positionTypeId} onChange={(v: any) => setForm({ ...form, positionTypeId: String(v?.target?.value ?? v) })} />
        <Input id="tpl-code" label="Mã chức vụ" className="uppercase" disabled={Boolean(template)} value={form.positionCode} placeholder="VD: DEPUTY"
          onChange={(e) => setForm({ ...form, positionCode: e.target.value })} />
        <div>
          <Input id="tpl-name" label="Tên mặc định" value={form.defaultName} placeholder="VD: Phó {UNIT}"
            helperText='{UNIT} được thay bằng tên đơn vị khi sinh chức vụ.'
            onChange={(e) => setForm({ ...form, defaultName: e.target.value })} />
          {form.defaultName.trim() && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Ví dụ: <strong>{sample}</strong></p>}
        </div>
        <div className={`${FORM_GRID} grid-cols-2`}>
          <Input id="tpl-quota" label="Định biên gợi ý" type="number" min={0} value={form.headcountQuota} placeholder="Không giới hạn"
            onChange={(e) => setForm({ ...form, headcountQuota: e.target.value })} />
          <Input id="tpl-sort" label="Thứ tự" type="number" min={0} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          <Switch aria-label="Trưởng đơn vị" checked={form.isHead} onCheckedChange={(c) => setForm({ ...form, isHead: c })} />
          Là trưởng đơn vị
        </label>
        <p className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          Sửa bộ mẫu chỉ áp dụng cho đơn vị tạo sau này. Đơn vị đã có dùng nút "Thêm theo bộ mẫu" để bổ sung chức vụ còn thiếu.
        </p>
      </div>
    </SideDrawer>
  );
};

const TemplatesTab: React.FC = () => {
  const [includeInactive, setIncludeInactive] = useState(false);
  const [editing, setEditing] = useState<PositionTemplate | null | undefined>(undefined);
  const [unitType, setUnitType] = useState('Department');
  const [deactivateTarget, setDeactivateTarget] = useState<PositionTemplate | null>(null);
  const { data: templates = [], isLoading, isError, error, refetch } = usePositionTemplates(includeInactive);
  const toggle = useOrgStructureMutation(
    (t: PositionTemplate) => orgStructureService.setTemplateActive(t.id, !t.isActive, t.rowVersionBase64),
    (t) => (t.isActive ? 'Đã ngừng mục trong bộ mẫu.' : 'Đã kích hoạt mục trong bộ mẫu.')
  );
  const rows = templates.filter((t) => t.orgUnitType === unitType);
  const liveEditing = editing ? templates.find((t) => t.id === editing.id) ?? editing : null;
  /** Ngừng → hỏi xác nhận; kích hoạt lại → làm ngay. */
  const requestToggle = (t: PositionTemplate) => (t.isActive ? setDeactivateTarget(t) : toggle.mutate(t));
  const confirmDeactivate = async () => {
    if (!deactivateTarget) return;
    try {
      await toggle.mutateAsync(deactivateTarget);
    } catch {
      // toast đã hiển thị trong onError; danh sách tự tải lại ở onSettled
    } finally {
      setDeactivateTarget(null);
    }
  };

  const columns: Column<PositionTemplate>[] = [
    { key: 'name', header: 'Tên mặc định', minWidth: '220px', render: (t) => (
        <span className="flex items-center gap-2">
          {t.isHead && <Crown className="h-3.5 w-3.5 text-amber-500" aria-label="Trưởng đơn vị" />}
          <span className="font-medium">{t.defaultName}</span>
        </span>) },
    { key: 'code', header: 'Mã', width: '110px', render: (t) => <code className="text-xs">{t.positionCode}</code> },
    { key: 'type', header: 'Chức vụ chuẩn', width: '170px', render: (t) => t.positionTypeName },
    { key: 'quota', header: 'Định biên', width: '100px', render: (t) => (t.headcountQuota ?? '—') },
    { key: 'status', header: 'Trạng thái', width: '110px', render: (t) =>
        <StatusBadge status={t.isActive ? 'Active' : 'Inactive'} label={t.isActive ? 'Đang dùng' : 'Ngừng dùng'} size="sm" /> },
    { key: 'actions', header: '', width: '96px', align: 'right', render: (t) => (
        <Can permission={POSITION_PERMISSION}>
          <div className="flex justify-end gap-1">
            <Button variant="ghost" size="icon" title="Sửa" aria-label={`Sửa ${t.defaultName}`} onClick={() => setEditing(t)}><Edit2 className="h-4 w-4" /></Button>
            <Button variant="ghost" size="icon" title={t.isActive ? 'Ngừng' : 'Kích hoạt'} aria-label={t.isActive ? 'Ngừng' : 'Kích hoạt'}
              onClick={() => requestToggle(t)}>{t.isActive ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}</Button>
          </div>
        </Can>) },
  ];

  return (
    <div className="space-y-2.5 short:space-y-2">
      <DataGrid columns={columns} data={rows} rowKey={(t) => t.id} isLoading={isLoading} density="compact"
        gridStorageKey="hrm-setup-position-templates"
        // Bộ chọn loại đơn vị + bật ngừng dùng + thêm nằm chung toolbar của lưới (QUY TẮC 2 HÀNG)
        toolbarExtraRight={
          <>
            <span className="relative inline-flex shrink-0 text-slate-400" title={TEMPLATES_HINT}>
              <Info className="h-4 w-4" aria-hidden />
              <span className="sr-only">{TEMPLATES_HINT}</span>
            </span>
            <div className="w-40 shrink-0 sm:w-52">
              <Select
                aria-label="Loại đơn vị"
                size="sm"
                isClearable={false}
                options={Object.entries(ORG_UNIT_TYPE_LABELS).map(([value, label]) => ({
                  value,
                  label: `${label} (${templates.filter((t) => t.orgUnitType === value && t.isActive).length})`,
                }))}
                value={unitType}
                onChange={(v: any) => setUnitType(String(v?.target?.value ?? v ?? 'Department'))}
              />
            </div>
            <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300" title="Hiện mục ngừng dùng">
              <Switch aria-label="Hiện mục ngừng dùng" checked={includeInactive} onCheckedChange={setIncludeInactive} />
              <span className="hidden 2xl:inline">Hiện mục ngừng dùng</span>
            </label>
            <Can permission={POSITION_PERMISSION}>
              <Button size="sm" className="shrink-0" onClick={() => setEditing(null)} title="Thêm vào bộ mẫu" aria-label="Thêm vào bộ mẫu">
                <Plus className="h-4 w-4 xl:mr-1" /><span className="hidden xl:inline">Thêm vào bộ mẫu</span>
              </Button>
            </Can>
          </>
        }
        isError={isError} error={error} onRetry={() => refetch()} errorTitle="Không tải được bộ chức vụ mẫu"
        emptyTitle="Loại đơn vị này chưa có bộ mẫu" emptyDescription="Đơn vị mới thuộc loại này sẽ chưa có chức vụ nào."
        emptyAction={
          <Can permission={POSITION_PERMISSION}>
            <Button size="sm" onClick={() => setEditing(null)}><Plus className="mr-1.5 h-4 w-4" /> Thêm vào bộ mẫu</Button>
          </Can>
        } />
      <TemplateDrawer isOpen={editing !== undefined} onClose={() => setEditing(undefined)} template={liveEditing} defaultUnitType={unitType} />
      <ConfirmDialog
        isOpen={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        title="Ngừng mục trong bộ mẫu?"
        description={`“${deactivateTarget?.defaultName ?? ''}” sẽ không còn được tự sinh cho đơn vị mới thuộc loại này. Chức vụ đã sinh ở các đơn vị hiện có vẫn giữ nguyên; có thể kích hoạt lại sau.`}
        confirmLabel="Ngừng sử dụng"
        variant="danger"
        onConfirm={confirmDeactivate}
      />
    </div>
  );
};

// ======================================================================== Trang

const TEMPLATES_HINT = 'Khi tạo đơn vị mới, hệ thống tự sinh bộ chức vụ theo mẫu của loại đơn vị (DEC-ORG-03). HR chỉnh sửa sau.';
const VIEW_TABS = [{ id: 'units', label: 'Theo đơn vị' }, { id: 'templates', label: 'Bộ chức vụ mẫu' }] as const;

/** Thiết lập › Chức vụ theo bộ phận (HRM-SETUP-001 mục 4.2, DEC-ORG-03/04/10). */
export const OrgUnitPositionsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'templates' ? 'templates' : 'units';
  const [legalEntityId, setLegalEntityId] = useState<string | undefined>(searchParams.get('le') || undefined);
  const [selectedUnitId, setSelectedUnitId] = useState<string | undefined>(searchParams.get('unit') || undefined);
  const [unitSearch, setUnitSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [editing, setEditing] = useState<OrgUnitPosition | null | undefined>(undefined);
  const [deactivateTarget, setDeactivateTarget] = useState<OrgUnitPosition | null>(null);

  const legalEntitiesQuery = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });
  const legalEntities = legalEntitiesQuery.data ?? EMPTY_LIST;
  useEffect(() => {
    if (!legalEntityId && legalEntities.length) setLegalEntityId(legalEntities[0].id);
  }, [legalEntities, legalEntityId]);

  const treeQuery = useQuery({
    queryKey: ['org-units', 'tree', legalEntityId],
    queryFn: () => orgUnitService.getTree(legalEntityId),
    enabled: Boolean(legalEntityId),
  });
  const tree = treeQuery.data;
  const treeLoading = treeQuery.isLoading || legalEntitiesQuery.isLoading;
  const flat = useMemo(() => flatten(tree ?? []).filter((f) => f.unit.status === 'Active'), [tree]);
  const {
    data: allPositions = [],
    isLoading: positionsLoading,
    isError: positionsIsError,
    error: positionsError,
    refetch: refetchPositions,
  } = useOrgUnitPositions({ legalEntityId, includeInactive: true }, Boolean(legalEntityId));
  // Lỗi tải pháp nhân / cây đơn vị chặn cả màn "Theo đơn vị" → một khối lỗi có nút Thử lại.
  const unitsQueryError = legalEntitiesQuery.isError ? legalEntitiesQuery : treeQuery.isError ? treeQuery : null;

  useEffect(() => {
    if (flat.length && (!selectedUnitId || !flat.some((f) => f.unit.id === selectedUnitId))) setSelectedUnitId(flat[0].unit.id);
  }, [flat, selectedUnitId]);

  const selectedUnit = flat.find((f) => f.unit.id === selectedUnitId)?.unit;
  const unitPositions = allPositions.filter((p) => p.orgUnitId === selectedUnitId && (includeInactive || p.isActive));
  const occupiedTotal = unitPositions.reduce((s, p) => s + p.occupiedCount, 0);
  const activeCountByUnit = useMemo(() => {
    const map = new Map<string, { count: number; over: boolean }>();
    allPositions.filter((p) => p.isActive).forEach((p) => {
      const cur = map.get(p.orgUnitId) ?? { count: 0, over: false };
      map.set(p.orgUnitId, { count: cur.count + 1, over: cur.over || p.isOverQuota });
    });
    return map;
  }, [allPositions]);

  const visibleUnits = unitSearch.trim()
    ? flat.filter((f) => normalize(`${f.unit.name} ${f.unit.code}`).includes(normalize(unitSearch)))
    : flat;

  const toggle = useOrgStructureMutation(
    (p: OrgUnitPosition) => orgStructureService.setPositionActive(p.id, !p.isActive, p.rowVersionBase64),
    (p) => (p.isActive ? 'Đã ngừng sử dụng chức vụ.' : 'Đã kích hoạt chức vụ.')
  );
  const generate = useOrgStructureMutation((unitId: string) => orgStructureService.generatePositions(unitId), 'Đã thêm chức vụ theo bộ mẫu.', NOTHING_TO_GENERATE);
  const liveEditing = editing ? allPositions.find((p) => p.id === editing.id) ?? editing : null;
  /** Ngừng → hỏi xác nhận; kích hoạt lại → làm ngay. */
  const requestToggle = (p: OrgUnitPosition) => (p.isActive ? setDeactivateTarget(p) : toggle.mutate(p));
  const confirmDeactivate = async () => {
    if (!deactivateTarget) return;
    try {
      await toggle.mutateAsync(deactivateTarget);
    } catch {
      // toast đã hiển thị trong onError; danh sách tự tải lại ở onSettled
    } finally {
      setDeactivateTarget(null);
    }
  };
  const generateFromTemplate = (unitId: string) =>
    generate.mutateAsync(unitId).catch((err: any) => { if (err?.code === 'NOTHING_TO_GENERATE') toast.info(err.message); });

  const setParam = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setSearchParams(next, { replace: true });
  };

  const columns: Column<OrgUnitPosition>[] = [
    { key: 'name', header: 'Chức vụ', width: '320px', render: (p) => (
        <div className="min-w-0 max-w-[300px]">
          <div className="flex items-center gap-2">
            {p.isHead && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />}
            <span className="truncate font-medium text-slate-900 dark:text-slate-100" title={p.name}>{p.name}</span>
            {!p.isActive && <StatusBadge status="Inactive" label="Ngừng dùng" size="sm" />}
          </div>
        </div>) },
    { key: 'code', header: 'Mã', width: '110px', render: (p) => <code className="text-xs">{p.code}</code> },
    { key: 'isHead', header: 'Trưởng đơn vị', width: '110px', align: 'center', render: (p) =>
        p.isHead ? <span className="text-xs font-medium text-amber-700 dark:text-amber-400">Có</span> : <span className="text-xs text-slate-400">—</span> },
    { key: 'type', header: 'Chức vụ chuẩn', width: '160px', render: (p) => <span className="text-sm">{p.positionTypeName}</span> },
    { key: 'authority', header: 'Cấp thẩm quyền', width: '120px', align: 'center', render: (p) => <span className="text-sm">{p.authorityLevel}</span> },
    { key: 'managerial', header: 'Quản lý', width: '90px', align: 'center', render: (p) =>
        p.isManagerial ? <span className="text-xs">Có</span> : <span className="text-xs text-slate-400">—</span> },
    { key: 'job', header: 'Chức danh gợi ý', width: '170px', render: (p) =>
        p.defaultJobName ? <span className="text-sm">{p.defaultJobName}</span> : <span className="text-xs text-slate-400">—</span> },
    { key: 'minGrade', header: 'Bậc thấp nhất', width: '160px', render: (p) =>
        p.minGradeName ? <span className="text-sm">{p.minGradeName}</span> : <span className="text-xs text-slate-400">Không giới hạn</span> },
    { key: 'maxGrade', header: 'Bậc cao nhất', width: '160px', render: (p) =>
        p.maxGradeName ? <span className="text-sm">{p.maxGradeName}</span> : <span className="text-xs text-slate-400">Không giới hạn</span> },
    { key: 'concurrent', header: 'Kiêm nhiệm', width: '100px', align: 'center', render: (p) =>
        p.allowConcurrent ? <span className="text-xs text-emerald-700 dark:text-emerald-400">Cho phép</span> : <span className="text-xs text-slate-500 dark:text-slate-400">Không</span> },
    { key: 'occupied', header: 'Đang giữ', width: '90px', align: 'center', render: (p) => <QuotaCell p={p} only="occupied" /> },
    { key: 'quota', header: 'Định biên', width: '100px', align: 'center', render: (p) => <QuotaCell p={p} only="quota" /> },
    { key: 'concurrentCount', header: 'Số kiêm nhiệm', width: '110px', align: 'center', render: (p) =>
        p.concurrentCount > 0 ? <span className="text-sm">{p.concurrentCount}</span> : <span className="text-xs text-slate-400">0</span> },
    { key: 'holders', header: 'Người đang giữ', minWidth: '180px', render: (p) =>
        p.holderNames ? (
          <span className="line-clamp-2 text-sm text-slate-700 dark:text-slate-200" title={p.holderNames}>
            {p.holderNames}
          </span>
        ) : <span className="text-xs text-slate-400">Chưa có người</span> },
    { key: 'reportsTo', header: 'Báo cáo cho', width: '200px', render: (p) =>
        p.effectiveReportsToName ? (
          <span className="line-clamp-2 text-sm text-slate-700 dark:text-slate-200" title={p.effectiveReportsToName}>
            {p.effectiveReportsToName}
          </span>
        ) : <span className="text-xs text-slate-400">—</span> },
    { key: 'reportsToDefault', header: 'Tuyến báo cáo', width: '120px', render: (p) =>
        !p.effectiveReportsToName ? <span className="text-xs text-slate-400">—</span>
          : p.reportsToIsDefault ? <span className="text-xs text-slate-500">Mặc định</span> : <span className="text-xs font-medium">Chỉ định riêng</span> },
    { key: 'actions', header: '', width: '88px', align: 'right', stickyRight: true, render: (p) => (
        <Can permission={POSITION_PERMISSION}>
          <div className="flex justify-end gap-1">
            <Button variant="ghost" size="icon" title="Sửa" aria-label={`Sửa ${p.name}`} onClick={() => setEditing(p)}><Edit2 className="h-4 w-4" /></Button>
            <Button variant="ghost" size="icon"
              title={p.isActive ? (p.occupiedCount + p.concurrentCount > 0 ? 'Đang có người giữ — không ngừng được' : 'Ngừng sử dụng') : 'Kích hoạt'}
              aria-label={p.isActive ? `Ngừng ${p.name}` : `Kích hoạt ${p.name}`}
              disabled={p.isActive && p.occupiedCount + p.concurrentCount > 0}
              onClick={() => requestToggle(p)}>
              {p.isActive ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
            </Button>
          </div>
        </Can>) },
  ];

  return (
    <PageContainer
      compact
      title="Chức vụ theo bộ phận"
      subtitle="Mỗi đơn vị có bộ chức vụ riêng, định biên và người đang giữ. Trưởng đơn vị và tuyến báo cáo được suy ra từ chức vụ."
      breadcrumbs={[{ label: 'Nhân sự (HRM)' }, { label: 'Thiết lập' }, { label: 'Chức vụ theo bộ phận' }]}
      // Đơn vị đang chọn hiện trên hàng tiêu đề (QUY TẮC 2 HÀNG: không thêm hàng riêng trên lưới)
      headerMeta={
        tab === 'units' && selectedUnit ? (
          <span className="inline-flex min-w-0 max-w-full items-baseline gap-1.5 text-xs text-slate-500 dark:text-slate-400"
            title={`${selectedUnit.name} — ${ORG_UNIT_TYPE_LABELS[selectedUnit.orgUnitType] ?? selectedUnit.orgUnitType} · Mã ${selectedUnit.code} · ${occupiedTotal} người đang giữ chức vụ`}>
            <span className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{selectedUnit.name}</span>
            <span className="hidden truncate whitespace-nowrap xl:inline">
              {ORG_UNIT_TYPE_LABELS[selectedUnit.orgUnitType] ?? selectedUnit.orgUnitType} · Mã {selectedUnit.code}
              {' · '}<Users className="inline h-3 w-3" aria-hidden /> {occupiedTotal} người đang giữ
            </span>
          </span>
        ) : undefined
      }
      actions={
        // Tab chế độ xem gộp vào cụm actions của header (QUY TẮC 2 HÀNG)
        <div className="min-w-0 max-w-full">
          <Tabs
            size="sm"
            showDropdown={false}
            tabs={VIEW_TABS.map((t) => ({ id: t.id, label: t.label }))}
            activeTab={tab}
            onChange={(id) => setParam({ tab: id === 'templates' ? 'templates' : null })}
          />
        </div>
      }
    >
      <div className="space-y-2.5 short:space-y-2">

        {tab === 'templates' ? (
          <TemplatesTab />
        ) : unitsQueryError ? (
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <QueryErrorState error={unitsQueryError.error} onRetry={() => unitsQueryError.refetch()}
              title={legalEntitiesQuery.isError ? 'Không tải được danh sách pháp nhân' : 'Không tải được cây đơn vị'} />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-4 gap-y-3 lg:grid-cols-[300px_minmax(0,1fr)]">
            <aside className="flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 short:p-2.5">
              {legalEntities.length > 1 && (
                <Select id="pos-le" label="Pháp nhân" isClearable={false} className="mb-2"
                  options={legalEntities.map((le) => ({ value: le.id, label: le.name }))}
                  value={legalEntityId ?? ''}
                  onChange={(v: any) => { const id = String(v?.target?.value ?? v ?? ''); setLegalEntityId(id); setSelectedUnitId(undefined); setParam({ le: id, unit: null }); }} />
              )}
              <SearchInput value={unitSearch} onChange={setUnitSearch} onClear={() => setUnitSearch('')} placeholder="Tìm đơn vị…" />
              {/* Cao theo màn hình (dvh) thay vì 60vh cứng: lg đứng cạnh lưới; mobile giữ ngắn để thấy lưới bên dưới */}
              <nav aria-label="Đơn vị"
                className="mt-2 max-h-[40dvh] min-h-0 flex-1 space-y-0.5 overflow-y-auto lg:max-h-[calc(100dvh-280px)] short:max-h-[45dvh] short:lg:max-h-[calc(100dvh-265px)]">
                {treeLoading && <BlockSkeleton blocks={3} className="p-1" />}
                {visibleUnits.map(({ unit, depth }) => {
                  const info = activeCountByUnit.get(unit.id);
                  const active = unit.id === selectedUnitId;
                  return (
                    <button key={unit.id} type="button"
                      onClick={() => { setSelectedUnitId(unit.id); setParam({ unit: unit.id }); }}
                      className={`flex w-full items-center gap-2 rounded-lg py-1.5 pr-2 text-left text-sm transition ${
                        active ? 'bg-blue-50 font-semibold text-blue-800 dark:bg-blue-950/50 dark:text-blue-200' : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'}`}
                      style={{ paddingLeft: `${8 + (unitSearch ? 0 : depth) * 14}px` }}
                      aria-current={active ? 'true' : undefined}>
                      <span className="min-w-0 flex-1 truncate" title={unit.name}>{unit.name}</span>
                      {info?.over && <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-500" aria-label="Có chức vụ vượt định biên" />}
                      <span className={`shrink-0 rounded-full px-1.5 text-xs ${info?.count ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'}`}>
                        {info?.count ?? 0}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </aside>

            <section className="min-w-0 space-y-2.5 short:space-y-2">
              {selectedUnit ? (
                <>
                  <DataGrid columns={columns} data={unitPositions} rowKey={(p) => p.id} isLoading={positionsLoading} density="compact"
                    gridStorageKey="hrm-setup-org-unit-positions"
                    toolbarExtraRight={
                      <>
                        <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300" title="Hiện chức vụ ngừng dùng">
                          <Switch aria-label="Hiện chức vụ ngừng dùng" checked={includeInactive} onCheckedChange={setIncludeInactive} />
                          <span className="hidden 2xl:inline">Hiện ngừng dùng</span>
                        </label>
                        <Can permission={POSITION_PERMISSION}>
                          <Button variant="outline" size="sm" className="shrink-0" onClick={() => generateFromTemplate(selectedUnit.id)} isLoading={generate.isPending}
                            title="Bổ sung các chức vụ còn thiếu theo bộ mẫu của loại đơn vị" aria-label="Thêm theo bộ mẫu">
                            <Sparkles className="h-4 w-4 2xl:mr-1.5" /><span className="hidden 2xl:inline">Thêm theo bộ mẫu</span>
                          </Button>
                          <Button size="sm" className="shrink-0" onClick={() => setEditing(null)} title="Thêm chức vụ" aria-label="Thêm chức vụ">
                            <Plus className="h-4 w-4 xl:mr-1.5" /><span className="hidden xl:inline">Thêm chức vụ</span>
                          </Button>
                        </Can>
                      </>
                    }
                    isError={positionsIsError} error={positionsError} onRetry={() => refetchPositions()} errorTitle="Không tải được chức vụ của đơn vị"
                    emptyTitle="Đơn vị chưa có chức vụ" emptyDescription="Tạo nhanh bộ chức vụ theo loại đơn vị, hoặc thêm từng chức vụ."
                    emptyAction={
                      <Can permission={POSITION_PERMISSION}>
                        <div className="flex justify-center gap-2">
                          <Button size="sm" variant="outline" onClick={() => generateFromTemplate(selectedUnit.id)} isLoading={generate.isPending}>
                            <Sparkles className="mr-1.5 h-4 w-4" /> Thêm theo bộ mẫu
                          </Button>
                          <Button size="sm" onClick={() => setEditing(null)}><Plus className="mr-1.5 h-4 w-4" /> Thêm chức vụ</Button>
                        </div>
                      </Can>
                    } />
                  <PositionDrawer isOpen={editing !== undefined} onClose={() => setEditing(undefined)} unit={selectedUnit}
                    position={liveEditing} sameLegalEntityPositions={allPositions} />
                </>
              ) : treeLoading ? (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                  <TableSkeleton rows={6} cols={6} />
                </div>
              ) : (
                <EmptyState title="Chưa có đơn vị" description="Tạo đơn vị ở màn Sơ đồ tổ chức trước rồi quay lại khai báo chức vụ."
                  action={
                    <Can permission="org.unit.view">
                      <Button size="sm" asChild><Link to="/organization/units">Mở Sơ đồ tổ chức</Link></Button>
                    </Can>
                  } />
              )}
            </section>
          </div>
        )}
      </div>
      <ConfirmDialog
        isOpen={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        title="Ngừng sử dụng chức vụ?"
        description={`“${deactivateTarget?.name ?? ''}” (${deactivateTarget?.orgUnitName ?? ''}) sẽ không còn chọn được khi phân công. Lịch sử phân công trước đây vẫn giữ nguyên; có thể kích hoạt lại sau.`}
        confirmLabel="Ngừng sử dụng"
        variant="danger"
        onConfirm={confirmDeactivate}
      />
    </PageContainer>
  );
};

export default OrgUnitPositionsPage;
