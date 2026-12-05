import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Edit2, Lock, Plus, Power, PowerOff } from 'lucide-react';
import { Badge, Button, Can, ConfirmDialog, EmptyState, Input, OrgUnitTreeSelect, PageContainer, Select, SideDrawer, Switch, Textarea } from '@/components/common';
import { DataGrid, type Column } from '@/components/common/DataGrid';
import { BlockSkeleton, MutationErrorBanner, QueryErrorState, TableSkeleton } from '@/components/common/QueryState';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { FORM_GRID, FORM_SECTION } from '@/lib/controlSize';
import { hrmMoney } from '@/lib/hrmFormat';
import {
  GRADE_PERMISSION,
  SCALE_SCOPE_LABELS,
  orgStructureService,
  useGradeScales,
  useGrades,
  useOrgStructureMutation,
  type Grade,
  type GradeScale,
  type GradeScaleScope,
} from '../orgStructure';
import { StatusBadge } from '@/components/common/StatusBadge';

const scopeText = (s: GradeScale) =>
  s.scopeType === 'Group' ? 'Toàn tập đoàn' : s.scopeType === 'LegalEntity' ? s.legalEntityName ?? 'Pháp nhân' : `${s.orgUnitName ?? 'Bộ phận'} và đơn vị con`;

/** Lỗi backend hiển thị ngay trong form bậc — không bật thêm toast / banner. */
const GRADE_FIELD_ERRORS: ReadonlySet<string> = new Set(['DUPLICATE_RANK', 'DUPLICATE_CODE']);

type DeactivateTarget = { kind: 'scale'; item: GradeScale } | { kind: 'grade'; item: Grade };

// ======================================================================== Drawer thang

const ScaleDrawer: React.FC<{ isOpen: boolean; onClose: () => void; scale: GradeScale | null; onCreated: (id: string) => void }> = ({
  isOpen,
  onClose,
  scale,
  onCreated,
}) => {
  const [form, setForm] = useState({ code: '', name: '', scopeType: 'OrgUnit' as GradeScaleScope, legalEntityId: '', orgUnitId: '', sortOrder: '50', description: '' });
  // Phiên bản bản ghi lúc nạp form — giữ cố định để lỗi 409 không bị "nuốt" khi danh sách tự tải lại.
  const rowVersion = useRef<string | null>(null);
  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });
  const firstLegalEntityId = legalEntities[0]?.id ?? '';

  const save = useOrgStructureMutation(
    async (payload: Record<string, unknown>) => {
      if (scale) return orgStructureService.updateScale(scale.id, payload);
      const created = await orgStructureService.createScale(payload);
      onCreated(created.id);
      return created;
    },
    scale ? 'Đã cập nhật thang cấp bậc.' : 'Đã tạo thang cấp bậc.'
  );

  const loadForm = (s: GradeScale | null) => {
    rowVersion.current = s?.rowVersionBase64 ?? null;
    setForm({
      code: s?.code ?? '',
      name: s?.name ?? '',
      scopeType: s?.scopeType ?? 'OrgUnit',
      legalEntityId: s?.legalEntityId ?? firstLegalEntityId,
      orgUnitId: s?.orgUnitId ?? '',
      sortOrder: String(s?.sortOrder ?? 50),
      description: s?.description ?? '',
    });
  };
  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    loadForm(scale);
  }, [isOpen, scale?.id, firstLegalEntityId]); // eslint-disable-line react-hooks/exhaustive-deps

  const missingScope = !scale && ((form.scopeType === 'LegalEntity' && !form.legalEntityId) || (form.scopeType === 'OrgUnit' && !form.orgUnitId));
  const submit = async () => {
    const payload: Record<string, unknown> = { name: form.name.trim(), sortOrder: Number(form.sortOrder) || 0, description: form.description.trim() || null };
    if (scale) payload.rowVersionBase64 = rowVersion.current ?? '';
    else
      Object.assign(payload, {
        code: form.code.trim().toUpperCase(),
        scopeType: form.scopeType,
        legalEntityId: form.scopeType === 'Group' ? null : form.legalEntityId || null,
        orgUnitId: form.scopeType === 'OrgUnit' ? form.orgUnitId || null : null,
      });
    try {
      await save.mutateAsync(payload);
      onClose();
    } catch {
      /* Lỗi hiện ở banner đầu form (409 có nút "Tải lại mới nhất") */
    }
  };

  return (
    <SideDrawer isOpen={isOpen} onClose={onClose} title={scale ? `Sửa: ${scale.name}` : 'Thêm thang cấp bậc'}
      footer={
        <div className="flex w-full justify-end gap-3">
          <Button variant="outline" onClick={onClose}>Hủy</Button>
          <Button onClick={submit} isLoading={save.isPending} disabled={!form.name.trim() || (!scale && !form.code.trim()) || missingScope}>Lưu</Button>
        </div>
      }>
      <div className="space-y-4">
        <MutationErrorBanner error={save.error} onReloadLatest={scale ? () => { save.reset(); loadForm(scale); } : undefined} />
        <Input id="scale-code" label="Mã *" className="uppercase" disabled={Boolean(scale)} value={form.code} placeholder="VD: TEACHER"
          onChange={(e) => setForm({ ...form, code: e.target.value })} />
        <Input id="scale-name" label="Tên thang *" value={form.name} placeholder="VD: Thang Giảng viên" onChange={(e) => setForm({ ...form, name: e.target.value })} />
        {scale ? (
          <Input id="scale-scope" label="Áp dụng cho" disabled readOnly value={scopeText(scale)} helperText="Phạm vi không đổi được sau khi tạo." />
        ) : (
          <>
            <Select id="scale-scope-type" label="Áp dụng cho" isClearable={false}
              options={[
                { value: 'OrgUnit', label: 'Một bộ phận (và các đơn vị con)' },
                { value: 'LegalEntity', label: 'Cả một pháp nhân' },
                { value: 'Group', label: 'Toàn tập đoàn' },
              ]}
              value={form.scopeType} onChange={(v: any) => setForm({ ...form, scopeType: String(v?.target?.value ?? v) as GradeScaleScope })} />
            {form.scopeType !== 'Group' && legalEntities.length > 1 && (
              <Select id="scale-le" label="Pháp nhân" isClearable={false} options={legalEntities.map((le) => ({ value: le.id, label: le.name }))}
                value={form.legalEntityId} onChange={(v: any) => setForm({ ...form, legalEntityId: String(v?.target?.value ?? v), orgUnitId: '' })} />
            )}
            {form.scopeType === 'OrgUnit' && (
              <OrgUnitTreeSelect id="scale-unit" label="Bộ phận" required legalEntityId={form.legalEntityId || undefined} value={form.orgUnitId}
                onChange={(id) => setForm({ ...form, orgUnitId: id })} modal />
            )}
            <p className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
              Khi phân công, hệ thống lấy thang của bộ phận gần nhất (đi ngược lên đơn vị cha) → thang của pháp nhân → thang tập đoàn.
              Mỗi phạm vi chỉ có một thang đang dùng.
            </p>
          </>
        )}
        <Input id="scale-sort" label="Thứ tự" type="number" min={0} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
        <Textarea id="scale-desc" label="Mô tả" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </div>
    </SideDrawer>
  );
};

// ======================================================================== Drawer bậc

const GradeDrawer: React.FC<{ isOpen: boolean; onClose: () => void; scale: GradeScale; grade: Grade | null; nextRank: number }> = ({
  isOpen,
  onClose,
  scale,
  grade,
  nextRank,
}) => {
  const [form, setForm] = useState({ code: '', name: '', rank: '1', salaryMin: '', salaryMid: '', salaryMax: '', description: '' });
  const [error, setError] = useState<string | null>(null);
  const rowVersion = useRef<string | null>(null);

  const save = useOrgStructureMutation(
    (payload: Record<string, unknown>) => (grade ? orgStructureService.updateGrade(grade.id, payload) : orgStructureService.createGrade(scale.id, payload)),
    grade ? 'Đã cập nhật bậc.' : 'Đã thêm bậc.',
    GRADE_FIELD_ERRORS
  );

  const loadForm = (g: Grade | null) => {
    setError(null);
    rowVersion.current = g?.rowVersionBase64 ?? null;
    setForm({
      code: g?.code ?? `B${nextRank}`,
      name: g?.name ?? `Bậc ${nextRank}`,
      rank: String(g?.rank ?? nextRank),
      salaryMin: g?.salaryMin != null ? String(g.salaryMin) : '',
      salaryMid: g?.salaryMid != null ? String(g.salaryMid) : '',
      salaryMax: g?.salaryMax != null ? String(g.salaryMax) : '',
      description: g?.description ?? '',
    });
  };
  useEffect(() => {
    if (!isOpen) return;
    save.reset();
    loadForm(grade);
  }, [isOpen, grade?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const bannerError = save.error && !GRADE_FIELD_ERRORS.has((save.error as any)?.code) ? save.error : null;
  const money = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[^\d]/g, '')));

  const submit = async () => {
    const [min, mid, max] = [money(form.salaryMin), money(form.salaryMid), money(form.salaryMax)];
    if ((min != null && mid != null && min > mid) || (mid != null && max != null && mid > max) || (min != null && max != null && min > max)) {
      setError('Khung lương phải theo thứ tự Tối thiểu ≤ Giữa ≤ Tối đa.');
      return;
    }
    const payload: Record<string, unknown> = {
      name: form.name.trim(), rank: Number(form.rank) || 1, description: form.description.trim() || null,
      salaryMin: min, salaryMid: mid, salaryMax: max,
    };
    if (grade) payload.rowVersionBase64 = rowVersion.current ?? '';
    else payload.code = form.code.trim().toUpperCase();
    try {
      await save.mutateAsync(payload);
      onClose();
    } catch (err: any) {
      if (err?.code === 'DUPLICATE_RANK' || err?.code === 'DUPLICATE_CODE') setError(err.message);
    }
  };

  return (
    <SideDrawer isOpen={isOpen} onClose={onClose} title={grade ? `Sửa: ${grade.name}` : 'Thêm bậc'} subtitle={scale.name}
      footer={
        <div className="flex w-full justify-end gap-3">
          <Button variant="outline" onClick={onClose}>Hủy</Button>
          <Button onClick={submit} isLoading={save.isPending} disabled={!form.name.trim() || !form.code.trim()}>Lưu</Button>
        </div>
      }>
      <div className="space-y-4">
        <MutationErrorBanner error={bannerError} onReloadLatest={grade ? () => { save.reset(); loadForm(grade); } : undefined} />
        <div className={`${FORM_GRID} grid-cols-[1fr_110px]`}>
          <Input id="grade-code" label="Mã *" className="uppercase" disabled={Boolean(grade)} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          <Input id="grade-rank" label="Thứ hạng *" type="number" min={1} value={form.rank} helperText="Số càng lớn bậc càng cao."
            onChange={(e) => setForm({ ...form, rank: e.target.value })} />
        </div>
        <Input id="grade-name" label="Tên bậc *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Can
          permission="hrm.compensation.view"
          fallback={
            <p className="flex items-center gap-2 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
              <Lock className="h-3.5 w-3.5" /> Khung lương chỉ hiện với người có quyền xem lương.
            </p>
          }
        >
          <div className={FORM_SECTION}>
            <div>
              {/* Rule 25 §6: ghi chú tĩnh (kèm mã quyết định nội bộ) → tooltip của tiêu đề nhóm */}
              <p
                className="text-sm font-medium text-slate-800 dark:text-slate-100"
                title="Chỉ người có quyền xem lương nhìn thấy. Đợt này chưa kiểm tra gói lương theo khung (DEC-ORG-06)."
              >
                Khung lương tham chiếu (không bắt buộc)
              </p>
            </div>
            <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-3`}>
              <Input id="grade-min" label="Tối thiểu" inputMode="numeric" value={form.salaryMin} onChange={(e) => setForm({ ...form, salaryMin: e.target.value })} />
              <Input id="grade-mid" label="Giữa" inputMode="numeric" value={form.salaryMid} onChange={(e) => setForm({ ...form, salaryMid: e.target.value })} />
              <Input id="grade-max" label="Tối đa" inputMode="numeric" value={form.salaryMax} onChange={(e) => setForm({ ...form, salaryMax: e.target.value })} />
            </div>
          </div>
        </Can>
        {error && <p className="text-sm text-rose-700 dark:text-rose-300" role="alert">{error}</p>}
        <Textarea id="grade-desc" label="Mô tả" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </div>
    </SideDrawer>
  );
};

// ======================================================================== Trang

/** Thiết lập › Thang cấp bậc (HRM-SETUP-001 mục 5, DEC-ORG-05/06). */
export const GradeScalesPage: React.FC = () => {
  const [includeInactive, setIncludeInactive] = useState(false);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [editingScale, setEditingScale] = useState<GradeScale | null | undefined>(undefined);
  const [editingGrade, setEditingGrade] = useState<Grade | null | undefined>(undefined);
  const [deactivateTarget, setDeactivateTarget] = useState<DeactivateTarget | null>(null);

  const { data: scales = [], isLoading, isError, error, refetch } = useGradeScales(includeInactive);
  // Thang vừa tạo chưa có trong danh sách cũ: giữ lựa chọn tới khi danh sách tải lại có nó
  const pendingId = useRef<string | null>(null);
  useEffect(() => {
    if (pendingId.current) {
      if (!scales.some((s) => s.id === pendingId.current)) return;
      pendingId.current = null;
    }
    if (scales.length && (!selectedId || !scales.some((s) => s.id === selectedId))) setSelectedId(scales[0].id);
  }, [scales, selectedId]);
  const selected = scales.find((s) => s.id === selectedId);
  const {
    data: grades = [],
    isLoading: gradesLoading,
    isError: gradesIsError,
    error: gradesError,
    refetch: refetchGrades,
  } = useGrades(selectedId, true);
  const visibleGrades = grades.filter((g) => includeInactive || g.isActive);
  const salaryVisible = grades.some((g) => g.salaryVisible);
  const nextRank = (grades.reduce((m, g) => Math.max(m, g.rank), 0) || 0) + 1;
  // Bản ghi đang sửa lấy theo danh sách mới nhất: sau 409, "Tải lại mới nhất" nạp đúng dữ liệu vừa tải lại.
  const liveEditingScale = editingScale ? scales.find((s) => s.id === editingScale.id) ?? editingScale : null;
  const liveEditingGrade = editingGrade ? grades.find((g) => g.id === editingGrade.id) ?? editingGrade : null;

  const toggleScale = useOrgStructureMutation(
    (s: GradeScale) => orgStructureService.setScaleActive(s.id, !s.isActive, s.rowVersionBase64),
    (s) => (s.isActive ? 'Đã ngừng thang cấp bậc.' : 'Đã kích hoạt thang cấp bậc.')
  );
  const toggleGrade = useOrgStructureMutation(
    (g: Grade) => orgStructureService.setGradeActive(g.id, !g.isActive, g.rowVersionBase64),
    (g) => (g.isActive ? 'Đã ngừng bậc.' : 'Đã kích hoạt bậc.')
  );

  /** Ngừng → hỏi xác nhận; kích hoạt lại → làm ngay. */
  const requestToggleScale = (s: GradeScale) => (s.isActive ? setDeactivateTarget({ kind: 'scale', item: s }) : toggleScale.mutate(s));
  const requestToggleGrade = (g: Grade) => (g.isActive ? setDeactivateTarget({ kind: 'grade', item: g }) : toggleGrade.mutate(g));
  const confirmDeactivate = async () => {
    if (!deactivateTarget) return;
    try {
      if (deactivateTarget.kind === 'scale') await toggleScale.mutateAsync(deactivateTarget.item);
      else await toggleGrade.mutateAsync(deactivateTarget.item);
    } catch {
      // toast đã hiển thị trong onError; danh sách tự tải lại ở onSettled
    } finally {
      setDeactivateTarget(null);
    }
  };

  const columns: Column<Grade>[] = [
    { key: 'rank', header: 'Hạng', width: '70px', align: 'center', render: (g) => <span className="font-semibold">{g.rank}</span> },
    { key: 'name', header: 'Bậc', minWidth: '220px', render: (g) => (
        <span className="font-medium">{g.name}</span>) },
    { key: 'code', header: 'Mã', width: '100px', render: (g) => <code className="text-xs">{g.code}</code> },
    { key: 'description', header: 'Mô tả', minWidth: '200px', render: (g) =>
        g.description ? <span className="line-clamp-2 text-sm text-slate-600 dark:text-slate-300" title={g.description}>{g.description}</span>
          : <span className="text-xs text-slate-400">—</span> },
    ...(salaryVisible
      ? ([
          { key: 'salaryMin', header: 'Lương tối thiểu', width: '140px', align: 'right', render: (g: Grade) =>
              g.salaryMin != null ? <span className="text-sm tabular-nums">{hrmMoney(g.salaryMin)}</span> : <span className="text-xs text-slate-400">Chưa nhập</span> },
          { key: 'salaryMid', header: 'Lương mức giữa', width: '140px', align: 'right', render: (g: Grade) =>
              g.salaryMid != null ? <span className="text-sm tabular-nums">{hrmMoney(g.salaryMid)}</span> : <span className="text-xs text-slate-400">—</span> },
          { key: 'salaryMax', header: 'Lương tối đa', width: '140px', align: 'right', render: (g: Grade) =>
              g.salaryMax != null ? <span className="text-sm tabular-nums">{hrmMoney(g.salaryMax)}</span> : <span className="text-xs text-slate-400">Chưa nhập</span> },
        ] as Column<Grade>[])
      : []),
    { key: 'holders', header: 'Đang xếp bậc', width: '120px', align: 'center', accessorFn: (g) => g.activeHolderCount, render: (g) => g.activeHolderCount },
    { key: 'status', header: 'Trạng thái', width: '110px', accessorFn: (g) => (g.isActive ? 'Đang dùng' : 'Ngừng dùng'), render: (g) =>
        <StatusBadge status={g.isActive ? 'Active' : 'Inactive'} label={g.isActive ? 'Đang dùng' : 'Ngừng dùng'} size="sm" /> },
    { key: 'actions', header: '', width: '96px', align: 'right', render: (g) => (
        <Can permission={GRADE_PERMISSION}>
          <div className="flex justify-end gap-1">
            <Button variant="ghost" size="icon" title="Sửa" aria-label={`Sửa ${g.name}`} onClick={() => setEditingGrade(g)}><Edit2 className="h-4 w-4" /></Button>
            <Button variant="ghost" size="icon" title={g.isActive ? (g.activeHolderCount > 0 ? 'Đang có người xếp bậc — không ngừng được' : 'Ngừng') : 'Kích hoạt'}
              aria-label={g.isActive ? `Ngừng ${g.name}` : `Kích hoạt ${g.name}`}
              disabled={g.isActive && g.activeHolderCount > 0} onClick={() => requestToggleGrade(g)}>
              {g.isActive ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
            </Button>
          </div>
        </Can>) },
  ];

  return (
    <PageContainer
      compact
      title="Thang cấp bậc"
      subtitle="Thang chung tập đoàn, thang riêng của pháp nhân hoặc của từng bộ phận. Đổi sang đơn vị dùng thang khác thì phải chọn lại bậc."
      breadcrumbs={[{ label: 'Nhân sự (HRM)' }, { label: 'Thiết lập' }, { label: 'Thang cấp bậc' }]}
      // Thang đang chọn hiện ngay trên hàng tiêu đề (QUY TẮC 2 HÀNG: không thêm hàng riêng trên lưới)
      headerMeta={
        selected ? (
          <span className="inline-flex min-w-0 max-w-full items-baseline gap-1.5 text-xs text-slate-500 dark:text-slate-400"
            title={`${selected.name} — Mã ${selected.code} · Áp dụng: ${scopeText(selected)}`}>
            <span className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{selected.name}</span>
            <span className="hidden truncate xl:inline">Mã {selected.code} · {scopeText(selected)}</span>
          </span>
        ) : undefined
      }
      actions={
        <Can permission={GRADE_PERMISSION}>
          <Button onClick={() => setEditingScale(null)}><Plus className="mr-1.5 h-4 w-4" /> Thêm thang</Button>
        </Can>
      }
    >
      {isError ? (
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được thang cấp bậc" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <Switch aria-label="Hiện mục ngừng dùng" checked={includeInactive} onCheckedChange={setIncludeInactive} /> Hiện mục ngừng dùng
            </label>
            {isLoading && <BlockSkeleton blocks={3} />}
            {scales.map((s) => (
              <button key={s.id} type="button" onClick={() => setSelectedId(s.id)} aria-current={s.id === selectedId ? 'true' : undefined}
                className={`w-full rounded-xl border p-3 text-left transition short:p-2.5 ${
                  s.id === selectedId ? 'border-blue-400 bg-blue-50 dark:border-blue-700 dark:bg-blue-950/40' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'}`}>
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-900 dark:text-slate-100">{s.name}</span>
                  <Badge variant={s.scopeType === 'Group' ? 'info' : s.scopeType === 'LegalEntity' ? 'secondary' : 'warning'} size="sm" className="whitespace-nowrap">
                    {SCALE_SCOPE_LABELS[s.scopeType]}
                  </Badge>
                </div>
                <p className="mt-1 truncate text-xs text-slate-500" title={scopeText(s)}>{scopeText(s)} · {s.activeGradeCount} bậc{!s.isActive && <StatusBadge status="Inactive" label="Ngừng dùng" size="sm" className="ml-1.5 align-middle" />}</p>
              </button>
            ))}
          </aside>

          <section className="min-w-0 space-y-2.5 short:space-y-2">
            {selected ? (
              <>
                <DataGrid columns={columns} data={visibleGrades} rowKey={(g) => g.id} isLoading={gradesLoading} density="compact"
                  gridStorageKey="hrm-setup-grades"
                  toolbarExtraRight={
                    <Can permission={GRADE_PERMISSION}>
                      <Button variant="outline" size="sm" className="shrink-0" onClick={() => setEditingScale(selected)} title="Sửa thang" aria-label="Sửa thang">
                        <Edit2 className="h-4 w-4 2xl:mr-1.5" /><span className="hidden 2xl:inline">Sửa thang</span>
                      </Button>
                      {!selected.isSystem && (
                        <Button variant="outline" size="sm" className="shrink-0" onClick={() => requestToggleScale(selected)}
                          title={selected.isActive ? 'Ngừng thang' : 'Kích hoạt'} aria-label={selected.isActive ? 'Ngừng thang' : 'Kích hoạt'}>
                          {selected.isActive
                            ? <><PowerOff className="h-4 w-4 2xl:mr-1.5" /><span className="hidden 2xl:inline">Ngừng thang</span></>
                            : <><Power className="h-4 w-4 2xl:mr-1.5" /><span className="hidden 2xl:inline">Kích hoạt</span></>}
                        </Button>
                      )}
                      <Button size="sm" className="shrink-0" onClick={() => setEditingGrade(null)} title="Thêm bậc" aria-label="Thêm bậc">
                        <Plus className="h-4 w-4 xl:mr-1.5" /><span className="hidden xl:inline">Thêm bậc</span>
                      </Button>
                    </Can>
                  }
                  isError={gradesIsError} error={gradesError} onRetry={() => refetchGrades()} errorTitle="Không tải được danh sách bậc"
                  emptyTitle="Thang chưa có bậc" emptyDescription="Khai báo các bậc từ thấp đến cao."
                  emptyAction={
                    <Can permission={GRADE_PERMISSION}>
                      <Button size="sm" onClick={() => setEditingGrade(null)}><Plus className="mr-1.5 h-4 w-4" /> Thêm bậc</Button>
                    </Can>
                  } />
                <GradeDrawer isOpen={editingGrade !== undefined} onClose={() => setEditingGrade(undefined)} scale={selected}
                  grade={liveEditingGrade} nextRank={nextRank} />
              </>
            ) : isLoading ? (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <TableSkeleton rows={6} cols={5} />
              </div>
            ) : (
              <EmptyState title="Chưa có thang cấp bậc" description="Tạo thang đầu tiên rồi khai báo các bậc từ thấp đến cao."
                action={
                  <Can permission={GRADE_PERMISSION}>
                    <Button size="sm" onClick={() => setEditingScale(null)}><Plus className="mr-1.5 h-4 w-4" /> Thêm thang</Button>
                  </Can>
                } />
            )}
          </section>
        </div>
      )}
      <ScaleDrawer isOpen={editingScale !== undefined} onClose={() => setEditingScale(undefined)} scale={liveEditingScale}
        onCreated={(id) => { pendingId.current = id; setSelectedId(id); }} />
      <ConfirmDialog
        isOpen={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        title={deactivateTarget?.kind === 'scale' ? 'Ngừng thang cấp bậc?' : 'Ngừng bậc?'}
        description={
          deactivateTarget?.kind === 'scale'
            ? `“${deactivateTarget.item.name}” sẽ không còn được áp dụng khi phân công cho phạm vi ${scopeText(deactivateTarget.item)}. Bậc đã xếp trước đây vẫn giữ nguyên; có thể kích hoạt lại sau.`
            : `“${deactivateTarget?.item.name ?? ''}” sẽ không còn chọn được khi xếp bậc. Dữ liệu đã xếp bậc trước đây vẫn giữ nguyên; có thể kích hoạt lại sau.`
        }
        confirmLabel={deactivateTarget?.kind === 'scale' ? 'Ngừng thang' : 'Ngừng bậc'}
        variant="danger"
        onConfirm={confirmDeactivate}
      />
    </PageContainer>
  );
};

export default GradeScalesPage;
