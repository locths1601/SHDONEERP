import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Edit2, Info, Plus, Power, PowerOff, RotateCcw, Settings2 } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Badge,
  BaseDataGrid,
  Button,
  Can,
  ChoiceButtons,
  ConfirmDialog,
  Input,
  PageContainer,
  Select,
  SideDrawer,
  StatusBadge,
  Switch,
  Textarea,
  type DataGridColumn,
} from '@/components/common';
import { MutationErrorBanner, QueryErrorState, isConflictError } from '@/components/common/QueryState';
import { FIELD_LABEL, FORM_GRID } from '@/lib/controlSize';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import {
  APPROVAL_LABELS,
  HR_ACTIONS_QUERY_KEY,
  LEGAL_DOC_LABELS,
  NUMBER_LABELS,
  SYSTEM_ACTION_LABELS,
  hrActionService,
  type ApprovalMode,
  type DecisionNumberMode,
  type DecisionTypeItem,
  type LegalDocumentMode,
} from '../api';
import { DECISION_ICON_OPTIONS, DecisionIcon } from '../icons';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';

const MANAGE = 'hrm.setup.decision';
const GROUP = '__GROUP__';
const QUERY = [...HR_ACTIONS_QUERY_KEY, 'decision-types'];
const CONTRACT_ACTIONS = ['CONFIRM_PROBATION', 'RENEW_CONTRACT'];

/** Lựa chọn số ngày báo trước; giữ cả giá trị đang lưu nếu không nằm trong danh sách. */
const dayOptions = (base: string[], current: number) =>
  (base.includes(String(current)) ? base : [...base, String(current)].sort((a, b) => Number(a) - Number(b))).map((o) => ({
    value: o,
    label: o,
  }));

const LEGAL: LegalDocumentMode[] = ['None', 'Optional', 'Amendment', 'NewContract'];
const NUMBER: DecisionNumberMode[] = ['Hidden', 'Optional', 'Required', 'Auto'];
const APPROVAL: ApprovalMode[] = ['ApplyImmediately', 'RequiresApproval'];
const toChoices = <T extends string>(values: T[], labels: Record<T, string>) => values.map((v) => ({ value: v, label: labels[v] }));

/** ChoiceButtons trong ô lưới: luôn 1 hàng (ô có chiều cao cố định). */
const CELL_CHOICES = '[&_[role=radiogroup]]:flex-nowrap';

const CATEGORY_OPTIONS = [
  { value: 'Movement', label: 'Điều động / bổ nhiệm' },
  { value: 'Compensation', label: 'Lương' },
  { value: 'Contract', label: 'Hợp đồng' },
  { value: 'Termination', label: 'Chấm dứt' },
];

interface EditForm {
  code: string; name: string; description: string; sortOrder: string; category: string; systemAction: string;
  numberingPattern: string; allowBackdateDays: string; isQuickAction: boolean; icon: string;
}

const TypeDrawer: React.FC<{ item: DecisionTypeItem | null; isOpen: boolean; onClose: () => void }> = ({ item, isOpen, onClose }) => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<EditForm | null>(null);
  const save = useMutation({
    mutationFn: async (): Promise<void> => {
      if (!form) return;
      const attrs = {
        name: form.name.trim(), description: form.description.trim() || null, sortOrder: Number(form.sortOrder) || 0, category: form.category,
        legalDocumentMode: item?.legalDocumentMode ?? (CONTRACT_ACTIONS.includes(form.systemAction) ? 'NewContract' : 'None'),
        decisionNumberMode: item?.decisionNumberMode ?? 'Optional', approvalMode: item?.approvalMode ?? 'ApplyImmediately',
        numberingPattern: form.numberingPattern.trim() || null, allowBackdateDays: form.allowBackdateDays === '' ? null : Number(form.allowBackdateDays),
        isQuickAction: form.isQuickAction, icon: form.icon,
      };
      if (item) await hrActionService.updateDecisionType(item.id, { ...attrs, rowVersionBase64: item.rowVersionBase64 ?? '' });
      else await hrActionService.createDecisionType({ ...attrs, code: form.code.trim().toUpperCase(), systemAction: form.systemAction, legalEntityId: null });
    },
    onSuccess: () => { toast.success(item ? 'Đã cập nhật loại quyết định.' : 'Đã thêm loại quyết định.'); onClose(); },
    // Lỗi (kể cả 409) hiện bằng MutationErrorBanner trong drawer để giữ nguyên dữ liệu đang nhập.
    onSettled: () => queryClient.invalidateQueries({ queryKey: HR_ACTIONS_QUERY_KEY }),
  });
  const resetSave = save.reset;
  useEffect(() => {
    if (!isOpen) return;
    resetSave();
    setForm({
      code: item?.code ?? '', name: item?.name ?? '', description: item?.description ?? '', sortOrder: String(item?.sortOrder ?? 100),
      category: item?.category ?? 'Movement', systemAction: item?.systemAction ?? 'TRANSFER', numberingPattern: item?.numberingPattern ?? '',
      allowBackdateDays: item?.allowBackdateDays != null ? String(item.allowBackdateDays) : '', isQuickAction: item?.isQuickAction ?? false, icon: item?.icon ?? 'file',
    });
  }, [isOpen, item, resetSave]);
  if (!form) return null;
  const isDirty = item
    ? form.name !== item.name ||
      form.description !== (item.description ?? '') ||
      form.sortOrder !== String(item.sortOrder ?? 100) ||
      form.category !== (item.category ?? 'Movement') ||
      form.numberingPattern !== (item.numberingPattern ?? '') ||
      form.allowBackdateDays !== (item.allowBackdateDays != null ? String(item.allowBackdateDays) : '') ||
      form.isQuickAction !== Boolean(item.isQuickAction) ||
      form.icon !== (item.icon ?? 'file')
    : Boolean(form.code.trim() || form.name.trim() || form.description.trim());
  return (
    <SideDrawer isOpen={isOpen} onClose={onClose} isDirty={isDirty} title={item ? `Sửa: ${item.name}` : 'Thêm loại quyết định'}
      footer={<div className="flex w-full justify-end gap-3"><Button variant="outline" onClick={onClose}>Hủy</Button>
        <Button onClick={() => save.mutate()} isLoading={save.isPending} disabled={!form.name.trim() || (!item && !form.code.trim())}>Lưu</Button></div>}>
      <div className="space-y-3">
        <MutationErrorBanner
          error={save.error}
          onReloadLatest={() => {
            // 409: tải lại bản mới nhất rồi đóng để mở lại với rowVersion mới (giữ an toàn, không ghi đè).
            save.reset();
            queryClient.invalidateQueries({ queryKey: HR_ACTIONS_QUERY_KEY });
            onClose();
          }}
        />
        <div className={`${FORM_GRID} grid-cols-[1fr_110px]`}>
          <Input id="dt-code" label="Mã *" className="uppercase" disabled={Boolean(item)} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          <Input id="dt-sort" label="Thứ tự" type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} helperText="Nhỏ = hiện trước" />
        </div>
        <Input id="dt-name" label="Tên hiển thị *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
          <Select id="dt-action" label="Hành vi hệ thống" isClearable={false} disabled={Boolean(item)}
            helperText="Quyết định thay đổi gì trong hồ sơ. Không đổi được sau khi tạo."
            options={Object.entries(SYSTEM_ACTION_LABELS).map(([value, label]) => ({ value, label }))}
            value={form.systemAction} onChange={(v: any) => setForm({ ...form, systemAction: String(v?.target?.value ?? v) })} />
          <Select id="dt-category" label="Nhóm" isClearable={false} options={CATEGORY_OPTIONS} value={form.category}
            onChange={(v: any) => setForm({ ...form, category: String(v?.target?.value ?? v) })} />
        </div>
        <div className={`${FORM_GRID} grid-cols-1 sm:grid-cols-2`}>
          <Input id="dt-pattern" label="Mẫu số quyết định (khi tự sinh)" value={form.numberingPattern} placeholder="{SEQ:3}/{YYYY}/QĐ-{LE}"
            helperText="Mã thay thế: {SEQ} hoặc {SEQ:n}, {YYYY}, {YY}, {MM}, {LE}. Bỏ trống = mẫu mặc định." onChange={(e) => setForm({ ...form, numberingPattern: e.target.value })} />
          <Input id="dt-backdate" label="Số ngày được ghi lùi" type="number" min={0} value={form.allowBackdateDays} placeholder="Không giới hạn"
            helperText="Quá số ngày này cần người có quyền đính chính (DEC-HRM-17 chưa chốt)." onChange={(e) => setForm({ ...form, allowBackdateDays: e.target.value })} />
        </div>
        <div>
          <p className={FIELD_LABEL}>Biểu tượng</p>
          <div className="flex flex-wrap gap-1.5">
            {DECISION_ICON_OPTIONS.map((o) => (
              <button key={o.value} type="button" aria-label={o.label} title={o.label} aria-pressed={form.icon === o.value} onClick={() => setForm({ ...form, icon: o.value })}
                className={`rounded-md border p-2 transition ${
                  form.icon === o.value
                    ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-500 dark:bg-sky-950/40 dark:text-sky-300'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}>
                <DecisionIcon name={o.value} className="h-4 w-4" />
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          <Switch aria-label="Hiện nút lớn" checked={form.isQuickAction} onCheckedChange={(c) => setForm({ ...form, isQuickAction: c })} /> Hiện thành nút lớn ở màn "Ghi nhận thay đổi"
        </label>
        <Textarea id="dt-desc" label="Mô tả" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          Văn bản đi kèm, số quyết định và phê duyệt chỉnh ngay trên danh sách (theo cấu hình chung hoặc riêng từng pháp nhân).
        </p>
      </div>
    </SideDrawer>
  );
};

/** Thiết lập › Loại quyết định nhân sự (HRM-SETUP-001 mục 8; HRM-EMP-001 mục 5.1, DEC-EMP-04/05/06). */
export const DecisionTypesPage: React.FC = () => {
  // Rule 25 mục 4: chiều cao khung bảng đo theo chỗ còn lại của màn hình, không đoán hằng số.
  const viewportFit = useViewportFitHeight({ mode: 'height' });
  const queryClient = useQueryClient();
  const [scope, setScope] = useState(GROUP);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [editing, setEditing] = useState<DecisionTypeItem | null | undefined>(undefined);
  const [confirmDeactivate, setConfirmDeactivate] = useState<DecisionTypeItem | null>(null);
  /** Lỗi 409 của thao tác ngay trên lưới — hiện banner kèm "Tải lại mới nhất" thay vì toast thoáng qua. */
  const [conflict, setConflict] = useState<unknown>(null);
  const legalEntityId = scope === GROUP ? undefined : scope;

  const { data: legalEntities = [] } = useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });
  const { data: items = [], isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: [...QUERY, legalEntityId, includeInactive],
    queryFn: () => hrActionService.decisionTypes(legalEntityId, includeInactive),
  });
  const { data: setting, isError: settingIsError, error: settingError, refetch: refetchSetting } = useQuery({
    queryKey: [...QUERY, 'setting', legalEntityId],
    queryFn: () => hrActionService.legalEntitySetting(legalEntityId!),
    enabled: Boolean(legalEntityId),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: HR_ACTIONS_QUERY_KEY });
  const onError = (err: any) => {
    if (isConflictError(err)) setConflict(err);
    else toast.error(err?.message || 'Không lưu được.');
  };

  const change = useMutation({
    mutationFn: async ({ item, patch }: { item: DecisionTypeItem; patch: Partial<Record<'legalDocumentMode' | 'decisionNumberMode' | 'approvalMode', string>> }): Promise<void> => {
      if (!legalEntityId) {
        await hrActionService.updateDecisionType(item.id, {
          name: item.name, description: item.description, sortOrder: item.sortOrder, category: item.category,
          legalDocumentMode: patch.legalDocumentMode ?? item.legalDocumentMode, decisionNumberMode: patch.decisionNumberMode ?? item.decisionNumberMode,
          approvalMode: patch.approvalMode ?? item.approvalMode, numberingPattern: item.numberingPattern, allowBackdateDays: item.allowBackdateDays,
          isQuickAction: item.isQuickAction, icon: item.icon, rowVersionBase64: item.rowVersionBase64 ?? '',
        });
        return;
      }
      // Riêng pháp nhân: giá trị trùng cấu hình chung thì bỏ ghi đè ô đó
      const merged = {
        legalDocumentMode: patch.legalDocumentMode ?? item.overrideLegalDocumentMode ?? null,
        decisionNumberMode: patch.decisionNumberMode ?? item.overrideDecisionNumberMode ?? null,
        approvalMode: patch.approvalMode ?? item.overrideApprovalMode ?? null,
      };
      if (merged.legalDocumentMode === item.legalDocumentMode) merged.legalDocumentMode = null;
      if (merged.decisionNumberMode === item.decisionNumberMode) merged.decisionNumberMode = null;
      if (merged.approvalMode === item.approvalMode) merged.approvalMode = null;
      await hrActionService.setOverride(item.id, { legalEntityId, ...merged });
    },
    onSuccess: () => toast.success(legalEntityId ? 'Đã lưu cấu hình riêng của pháp nhân.' : 'Đã lưu cấu hình chung.'),
    onError, onSettled: invalidate,
  });
  const resetOverride = useMutation({
    mutationFn: (item: DecisionTypeItem) => hrActionService.setOverride(item.id, { legalEntityId: legalEntityId!, legalDocumentMode: null, decisionNumberMode: null, approvalMode: null }),
    onSuccess: () => toast.success('Pháp nhân dùng lại cấu hình chung.'), onError, onSettled: invalidate,
  });
  const toggle = useMutation({
    mutationFn: (item: DecisionTypeItem) => hrActionService.setDecisionTypeActive(item.id, !item.isActive, item.rowVersionBase64),
    onSuccess: () => { toast.success('Đã đổi trạng thái.'); setConfirmDeactivate(null); },
    onError: (err) => { setConfirmDeactivate(null); onError(err); },
    onSettled: invalidate,
  });
  const saveSetting = useMutation({
    mutationFn: (patch: { requireAmendmentOnCompensationChange?: boolean; contractExpiryWarningDays?: number; probationEndWarningDays?: number }) =>
      hrActionService.setLegalEntitySetting({
        legalEntityId: legalEntityId!,
        requireAmendmentOnCompensationChange: patch.requireAmendmentOnCompensationChange ?? setting?.requireAmendmentOnCompensationChange ?? true,
        contractExpiryWarningDays: patch.contractExpiryWarningDays ?? null,
        probationEndWarningDays: patch.probationEndWarningDays ?? null,
      }),
    onSuccess: () => toast.success('Đã lưu cấu hình pháp nhân.'), onError, onSettled: invalidate,
  });

  const columns = useMemo<DataGridColumn<DecisionTypeItem>[]>(() => {
    const overridden = (item: DecisionTypeItem, key: 'overrideLegalDocumentMode' | 'overrideDecisionNumberMode' | 'overrideApprovalMode') =>
      Boolean(legalEntityId) && item[key] != null;
    const cell = (node: React.ReactNode, isOverride: boolean) => (
      <div className="flex flex-nowrap items-center gap-1.5">
        {node}
        {isOverride && <Badge variant="warning" size="sm" className="whitespace-nowrap">Riêng</Badge>}
      </div>
    );
    return [
      {
        id: 'name', header: 'Loại thay đổi', width: 260, minWidth: 200, pinned: 'left', hideable: false,
        accessorFn: (i) => i.name,
        cell: ({ row: i }) => (
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-blue-700 dark:text-blue-300"><DecisionIcon name={i.icon} className="h-4 w-4" /></span>
            <div className="min-w-0 leading-tight">
              <div className="truncate font-medium text-slate-900 dark:text-slate-100" title={i.name}>{i.name}</div>
              <div className="truncate text-xs text-slate-500">
                {i.code}{!i.isSupported ? ' · ghi nhận ở màn Nghỉ việc' : ''}{i.isQuickAction ? ' · nút lớn' : ''}
              </div>
            </div>
          </div>
        ),
      },
      {
        id: 'status', header: 'Trạng thái', width: 120, groupable: true,
        accessorFn: (i) => (i.isActive ? 'Đang dùng' : 'Ngừng dùng'),
        cell: ({ row: i }) => <StatusBadge status={i.isActive ? 'Active' : 'Inactive'} label={i.isActive ? 'Đang dùng' : 'Ngừng dùng'} size="sm" />,
      },
      {
        id: 'legal', header: 'Văn bản đi kèm', width: 340, sortable: false, groupable: true,
        accessorFn: (i) => LEGAL_DOC_LABELS[i.effectiveLegalDocumentMode],
        cell: ({ row: i }) => cell(
          <Can permission={MANAGE} fallback={<span className="text-sm">{LEGAL_DOC_LABELS[i.effectiveLegalDocumentMode]}</span>}>
            <ChoiceButtons size="xs" className={CELL_CHOICES} ariaLabel={`Văn bản đi kèm của ${i.name}`} value={i.effectiveLegalDocumentMode}
              options={toChoices(LEGAL, LEGAL_DOC_LABELS)}
              disabled={CONTRACT_ACTIONS.includes(i.systemAction) || change.isPending} onChange={(v) => change.mutate({ item: i, patch: { legalDocumentMode: v } })} />
          </Can>, overridden(i, 'overrideLegalDocumentMode')),
      },
      {
        id: 'number', header: 'Số quyết định', width: 330, sortable: false, groupable: true,
        accessorFn: (i) => NUMBER_LABELS[i.effectiveDecisionNumberMode],
        cell: ({ row: i }) => cell(
          <Can permission={MANAGE} fallback={<span className="text-sm">{NUMBER_LABELS[i.effectiveDecisionNumberMode]}</span>}>
            <ChoiceButtons size="xs" className={CELL_CHOICES} ariaLabel={`Số quyết định của ${i.name}`} value={i.effectiveDecisionNumberMode}
              options={toChoices(NUMBER, NUMBER_LABELS)}
              disabled={change.isPending} onChange={(v) => change.mutate({ item: i, patch: { decisionNumberMode: v } })} />
          </Can>, overridden(i, 'overrideDecisionNumberMode')),
      },
      {
        id: 'approval', header: 'Phê duyệt', width: 250, sortable: false, groupable: true,
        accessorFn: (i) => APPROVAL_LABELS[i.effectiveApprovalMode],
        cell: ({ row: i }) => cell(
          <Can permission={MANAGE} fallback={<span className="text-sm">{APPROVAL_LABELS[i.effectiveApprovalMode]}</span>}>
            <ChoiceButtons size="xs" className={CELL_CHOICES} ariaLabel={`Phê duyệt của ${i.name}`} value={i.effectiveApprovalMode}
              options={toChoices(APPROVAL, APPROVAL_LABELS)}
              disabled={change.isPending} onChange={(v) => change.mutate({ item: i, patch: { approvalMode: v } })} />
          </Can>, overridden(i, 'overrideApprovalMode')),
      },
      {
        id: 'actions', header: 'Thao tác', width: 120, minWidth: 100, align: 'right', pinned: 'right',
        sortable: false, filterable: false, hideable: false, accessorFn: () => '',
        cell: ({ row: i }) => (
          <Can permission={MANAGE}>
            <div className="flex w-full justify-end gap-1">
              {legalEntityId && i.overrideId && (
                <Button variant="ghost" size="xs" className="w-7 px-0" title="Về cấu hình chung" aria-label={`Về cấu hình chung cho ${i.name}`} onClick={() => resetOverride.mutate(i)}><RotateCcw className="h-4 w-4" /></Button>
              )}
              <Button variant="ghost" size="xs" className="w-7 px-0" title="Sửa" aria-label={`Sửa ${i.name}`} onClick={() => setEditing(i)}><Edit2 className="h-4 w-4" /></Button>
              {!i.isSystem && (
                <Button variant="ghost" size="xs" className="w-7 px-0" title={i.isActive ? 'Ngừng dùng' : 'Kích hoạt'} aria-label={i.isActive ? `Ngừng ${i.name}` : `Kích hoạt ${i.name}`}
                  isLoading={toggle.isPending && toggle.variables?.id === i.id}
                  onClick={() => (i.isActive ? setConfirmDeactivate(i) : toggle.mutate(i))}>
                  {i.isActive ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
                </Button>
              )}
            </div>
          </Can>
        ),
      },
    ];
  }, [legalEntityId, change, resetOverride, toggle]);

  const toolbarLeft = (
    <div className="flex shrink-0 items-center gap-2">
      <div className="w-44 shrink-0 sm:w-64 xl:w-80">
        <Select id="dt-scope" size="sm" isClearable={false} aria-label="Phạm vi cấu hình"
          options={[{ value: GROUP, label: 'Cấu hình chung tập đoàn' }, ...legalEntities.map((le) => ({ value: le.id, label: `Riêng: ${le.name}` }))]}
          value={scope} onChange={(v: any) => { setConflict(null); setScope(String(v?.target?.value ?? v ?? GROUP)); }} />
      </div>
      <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300" title="Hiện loại ngừng dùng">
        <Switch aria-label="Hiện loại ngừng dùng" checked={includeInactive} onCheckedChange={setIncludeInactive} />
        <span className="hidden md:inline">Hiện loại ngừng dùng</span>
      </label>
      {legalEntityId && (
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-slate-500"
          title='Ô có nhãn "Riêng" đang khác cấu hình chung. Chọn lại đúng giá trị chung để bỏ phần riêng.'>
          {/* Rule 25 §6: chú giải tĩnh chỉ ở tooltip + trình đọc màn hình */}
          <Info className="h-3.5 w-3.5" aria-hidden />
          <span className="sr-only">Nhãn "Riêng" = khác cấu hình chung</span>
        </span>
      )}
    </div>
  );

  const toolbarRight = legalEntityId ? (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="shrink-0" title="Cấu hình pháp nhân: phụ lục khi đổi lương, số ngày nhắc việc" aria-label="Cấu hình pháp nhân">
          <Settings2 className="h-4 w-4 xl:mr-1.5" /><span className="hidden xl:inline">Cấu hình</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} className="z-50 w-[26rem] max-w-[calc(100vw-2rem)] space-y-3 p-3.5">
        {settingIsError ? (
          <QueryErrorState compact error={settingError} onRetry={() => refetchSetting()} title="Không tải được cấu hình pháp nhân" />
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Đổi lương / phụ cấp thì tự kèm phụ lục hợp đồng</p>
                <p className="text-xs text-slate-500">DEC-EMP-04: mặc định bật. Áp dụng cho mọi loại thay đổi có nhập lương mới.</p>
              </div>
              <Can permission={MANAGE} fallback={<span className="text-sm">{setting?.requireAmendmentOnCompensationChange ? 'Bật' : 'Tắt'}</span>}>
                <Switch aria-label="Đổi lương thì tự kèm phụ lục" checked={setting?.requireAmendmentOnCompensationChange ?? true}
                  onCheckedChange={(c) => saveSetting.mutate({ requireAmendmentOnCompensationChange: c })} />
              </Can>
            </div>
            {setting && (
              <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Nhắc việc trước bao nhiêu ngày</p>
                  <p className="text-xs text-slate-500">Dùng cho "Việc cần làm nhân sự" và nhãn ⏰ trên hồ sơ.</p>
                </div>
                <Can permission={MANAGE} fallback={<span className="text-sm">HĐ {setting.contractExpiryWarningDays} ngày · thử việc {setting.probationEndWarningDays} ngày</span>}>
                  <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-sm text-slate-700 dark:text-slate-200">
                    <span>HĐ hết hạn</span>
                    <div className="flex items-center gap-2">
                      <ChoiceButtons size="xs" ariaLabel="Báo HĐ hết hạn trước (ngày)" value={String(setting.contractExpiryWarningDays)}
                        options={dayOptions(['15', '30', '45', '60'], setting.contractExpiryWarningDays)} disabled={saveSetting.isPending}
                        onChange={(v) => saveSetting.mutate({ contractExpiryWarningDays: Number(v) })} />
                      <span className="text-xs text-slate-500">ngày</span>
                    </div>
                    <span>Hết thử việc</span>
                    <div className="flex items-center gap-2">
                      <ChoiceButtons size="xs" ariaLabel="Báo hết thử việc trước (ngày)" value={String(setting.probationEndWarningDays)}
                        options={dayOptions(['3', '7', '14'], setting.probationEndWarningDays)} disabled={saveSetting.isPending}
                        onChange={(v) => saveSetting.mutate({ probationEndWarningDays: Number(v) })} />
                      <span className="text-xs text-slate-500">ngày</span>
                    </div>
                  </div>
                </Can>
              </div>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  ) : null;

  return (
    <PageContainer
      compact
      title="Loại quyết định nhân sự"
      subtitle="Mỗi loại thay đổi có 3 cấu hình: văn bản pháp lý đi kèm, số quyết định, phê duyệt. Pháp nhân được chỉnh riêng theo cách vận hành."
      breadcrumbs={[{ label: 'Nhân sự (HRM)' }, { label: 'Thiết lập' }, { label: 'Loại quyết định' }]}
      actions={<Can permission={MANAGE}><Button onClick={() => setEditing(null)}><Plus className="mr-1.5 h-4 w-4" /> Thêm loại</Button></Can>}
    >
      <div className="space-y-2.5">
        {conflict ? (
          <MutationErrorBanner
            error={conflict}
            isReloading={isFetching}
            onReloadLatest={() => {
              setConflict(null);
              invalidate();
            }}
          />
        ) : null}
        <div ref={viewportFit.ref} style={viewportFit.style} className="flex min-h-[360px] flex-col overflow-hidden rounded-xl border border-slate-200 short:min-h-[240px] dark:border-slate-800">
          {isError ? (
            <>
              <div className="flex h-9 shrink-0 items-center border-b border-slate-200 px-2 dark:border-slate-800">{toolbarLeft}</div>
              <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được danh sách loại quyết định" />
            </>
          ) : (
            <BaseDataGrid<DecisionTypeItem>
              compact
              data={items}
              columns={columns}
              keyExtractor={(i) => i.id}
              gridStorageKey="hrm_setup_decision_types"
              loading={isLoading}
              emptyText="Chưa có loại quyết định. Bấm “Thêm loại” để bắt đầu ghi nhận thay đổi."
              showStt
              enableToolbar
              hideToolbarSearch
              enableFormulaBarToggle={false}
              toolbarExtraLeft={toolbarLeft}
              toolbarExtraRight={toolbarRight}
              enableFooter
              enablePagination={items.length > 25}
            />
          )}
        </div>
      </div>
      <TypeDrawer isOpen={editing !== undefined} item={editing ?? null} onClose={() => setEditing(undefined)} />
      <ConfirmDialog
        open={Boolean(confirmDeactivate)}
        onOpenChange={(o) => !o && setConfirmDeactivate(null)}
        title="Ngừng dùng loại quyết định?"
        description={
          confirmDeactivate ? (
            <>
              Loại <strong>{confirmDeactivate.name}</strong> ({confirmDeactivate.code}) sẽ không còn hiện ở màn "Ghi nhận thay đổi" và "Tạo biến động hàng loạt".
              {confirmDeactivate.usageCount > 0 ? ` Đã dùng ${confirmDeactivate.usageCount} lần — lịch sử cũ được giữ nguyên.` : ''} Có thể kích hoạt lại sau.
            </>
          ) : null
        }
        variant="danger"
        confirmLabel="Ngừng dùng"
        isLoading={toggle.isPending}
        onConfirm={() => confirmDeactivate && toggle.mutate(confirmDeactivate)}
      />
    </PageContainer>
  );
};

export default DecisionTypesPage;
