import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertCircle, ArrowLeft, ArrowRight, Check, CheckCircle2, CloudOff, Layers, Loader2, Save, X } from 'lucide-react';
import { BlockSkeleton, Button, ConfirmDialog, DrawerScaleToggle, SideDrawer } from '@/components/common';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { SheetTitle } from '@/components/ui/sheet';
import { useOrgUnitPositions, useResolvedGradeScale, type OrgUnitPosition } from '@/features/hrm-setup/orgStructure';
import { hrmSetupService } from '@/features/hrm-setup/services/hrmSetupService';
import { orgUnitService } from '@/services/orgUnitService';
import type { OrgUnitTreeItem } from '@/types/organization';
import { apiClient } from '@/lib/apiClient';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/lib/utils';
import {
  hrActionBulkService,
  hrActionService,
  invalidateEmployeeViews,
  todayIso,
  type BulkHrActionCommitResponse,
  type BulkHrActionPreviewResponse,
  type BulkHrActionRowInput,
  type BulkMode,
  type DecisionTypeItem,
  type HrActionChanges,
} from '../api';
import {
  EMPTY_SHARED,
  activeRowsOf,
  buildPreviewRequest,
  buildSummarySegments,
  canNavigateTo,
  computeFormulaSalary,
  describeBulkError,
  fieldState,
  suggestTitle,
  validateStep1,
  validateStep2,
  validateStep3,
  type BulkFieldKey,
  type BulkSharedValues,
  type BulkWizardForm,
  type DecisionTypeContext,
  type PersonSeed,
  type StepId,
} from './bulk/bulkModel';
import {
  BULK_DRAFTS_KEY,
  bulkDraftService,
  parseDraftPayload,
  useBulkScenarios,
  useMyBulkDrafts,
  type BulkDraftPayload,
  type BulkDraftSummary,
} from './bulk/bulkService';
import { useDebouncedAutosave } from './bulk/useDebouncedAutosave';
import { BulkWizardStepper, type StepVisualState } from './bulk/BulkWizardStepper';
import { StepResumeDraft } from './bulk/StepResumeDraft';
import { StepScenario } from './bulk/StepScenario';
import { EMPTY_PEOPLE_FILTERS, StepPeople, seedFromCandidate, useBulkCandidates, type PeopleFilters, type PeopleTab } from './bulk/StepPeople';
import { StepSettings } from './bulk/StepSettings';
import { StepReview } from './bulk/StepReview';

/** `yyyy-MM-dd` theo giờ máy (không dùng toISOString — lệch 1 ngày ở múi giờ +07 trước 7h sáng). */
const localIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Mặc định ngày hết hạn HĐ mới: hôm nay + 1 năm − 1 ngày. */
export const defaultContractEnd = (from: string = todayIso()) => {
  const [y, m, d] = from.split('-').map(Number);
  const end = new Date(y + 1, m - 1, d);
  end.setDate(end.getDate() - 1);
  return localIso(end);
};

interface SelectedEmployeeSeed {
  id: string;
  employeeCode: string;
  fullName: string;
  department?: string | null;
  jobTitle?: string | null;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: BulkMode;
  initialSystemAction?: string;
  initialEmployees?: SelectedEmployeeSeed[];
  onCreated?: (result: BulkHrActionCommitResponse) => void;
}

type WizardStep = 0 | StepId;

function flattenOrgUnits(nodes: OrgUnitTreeItem[], depth = 0): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  for (const n of nodes) {
    const indent = depth > 0 ? `${' '.repeat(depth * 2)}↳ ` : '';
    out.push({ value: n.id, label: `${indent}${n.name} (${n.code})` });
    if (n.children?.length) out.push(...flattenOrgUnits(n.children, depth + 1));
  }
  return out;
}

function newForm(initialMode: BulkMode, seeds: SelectedEmployeeSeed[]): BulkWizardForm {
  return {
    systemAction: '',
    decisionTypeId: '',
    effectiveDate: todayIso(),
    title: '',
    titleTouched: false,
    numberingMode: 'PerAction',
    collectiveDecisionNumber: '',
    notes: '',
    mode: initialMode,
    sourceOrgUnitId: '',
    shared: { ...EMPTY_SHARED, contractEffectiveTo: defaultContractEnd() },
    rows: seeds.map((e) => ({ employeeId: e.id })),
    people: Object.fromEntries(
      seeds.map((e) => [e.id, { id: e.id, code: e.employeeCode, name: e.fullName, orgUnitName: e.department ?? null } as PersonSeed])
    ),
  };
}

const snapshotOf = (form: BulkWizardForm, step: WizardStep) => JSON.stringify({ form, step });

/**
 * Drawer "Tạo biến động hàng loạt" 4 bước (HRM_BULK_ACTION_P0_SPEC §5):
 * 0 tiếp tục nháp · 1 loại biến động & căn cứ · 2 chọn đối tượng · 3 thiết lập thay đổi · 4 kiểm tra & trình duyệt.
 * Tự lưu nháp (debounce 2s) khi bước 1 hợp lệ; API nháp chưa có thì chỉ báo nhẹ, không chặn.
 */
export const BulkActionDrawer: React.FC<Props> = ({
  isOpen,
  onClose,
  initialMode = 'BulkSelection',
  initialSystemAction,
  initialEmployees = [],
  onCreated,
}) => {
  const queryClient = useQueryClient();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canCompManage = hasPermission('hrm.compensation.manage');

  // ------------------------------------------------------------------ trạng thái
  const [step, setStep] = useState<WizardStep | null>(null);
  const [maxVisited, setMaxVisited] = useState<StepId>(1);
  const [form, setForm] = useState<BulkWizardForm>(() => newForm(initialMode, initialEmployees));
  const [peopleTab, setPeopleTab] = useState<PeopleTab>(initialMode === 'ExcelMatrix' ? 'excel' : initialMode === 'OrgRestructuring' ? 'org' : 'list');
  const [peopleFilters, setPeopleFilters] = useState<PeopleFilters>(EMPTY_PEOPLE_FILTERS);
  const [showErrors, setShowErrors] = useState<Record<StepId, boolean>>({ 1: false, 2: false, 3: false, 4: false });
  const [legalNotesDismissed, setLegalNotesDismissed] = useState(false);
  const [preview, setPreview] = useState<BulkHrActionPreviewResponse | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [skipBlocked, setSkipBlocked] = useState(true);
  const [excelErrors, setExcelErrors] = useState<string[]>([]);
  const [lastImportedCount, setLastImportedCount] = useState<number | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [pendingRestart, setPendingRestart] = useState<{ systemAction: string; employeeIds: string[] } | null>(null);
  const [draftToDelete, setDraftToDelete] = useState<BulkDraftSummary | null>(null);
  const [resumingId, setResumingId] = useState<string | null>(null);
  const draftRef = useRef<{ id: string; rowVersion: string } | null>(null);
  const appliedInitialAction = useRef(false);

  const patch = useCallback((p: Partial<BulkWizardForm>) => setForm((f) => ({ ...f, ...p })), []);
  const patchShared = useCallback((p: Partial<BulkSharedValues>) => setForm((f) => ({ ...f, shared: { ...f.shared, ...p } })), []);

  // ------------------------------------------------------------------ dữ liệu
  const { scenarios } = useBulkScenarios(isOpen);
  const draftsQ = useMyBulkDrafts(isOpen);
  const draftsAvailable = !draftsQ.unavailable && !draftsQ.isError;

  const { data: decisionTypesRaw = [], isLoading: dtLoading } = useQuery({
    queryKey: ['hrm-setup', 'decision-types', 'bulk-options', peopleFilters.legalEntityId || 'group'],
    queryFn: () => hrActionService.decisionTypes(peopleFilters.legalEntityId || undefined, false),
    enabled: isOpen,
    staleTime: 60_000,
  });
  const scenarioActions = useMemo(() => new Set(scenarios.map((s) => s.systemAction)), [scenarios]);
  const bulkTypes = useMemo<DecisionTypeItem[]>(
    () => decisionTypesRaw.filter((d) => d.isSupported && d.isActive !== false && scenarioActions.has(d.systemAction)),
    [decisionTypesRaw, scenarioActions]
  );
  const availableActions = useMemo(() => new Set(bulkTypes.map((d) => d.systemAction)), [bulkTypes]);
  const scenario = scenarios.find((s) => s.systemAction === form.systemAction);
  const typesOfScenario = useMemo(() => bulkTypes.filter((d) => d.systemAction === form.systemAction), [bulkTypes, form.systemAction]);
  const selectedType = bulkTypes.find((d) => d.id === form.decisionTypeId);
  const dt: DecisionTypeContext | undefined = selectedType
    ? {
        approvalMode: selectedType.effectiveApprovalMode,
        decisionNumberMode: selectedType.effectiveDecisionNumberMode,
        legalDocMode: selectedType.effectiveLegalDocumentMode,
        allowBackdateDays: selectedType.allowBackdateDays,
      }
    : undefined;
  const legalDocMode = dt?.legalDocMode ?? 'None';
  const visible = useCallback((k: BulkFieldKey) => fieldState(scenario, k, legalDocMode) !== 'hidden', [scenario, legalDocMode]);
  const required = useCallback((k: BulkFieldKey) => fieldState(scenario, k, legalDocMode) === 'required', [scenario, legalDocMode]);

  const activeRows = useMemo(() => activeRowsOf(form), [form]);
  const inSettings = isOpen && (step ?? 0) >= 2;

  const { data: orgTree = [] } = useQuery<OrgUnitTreeItem[]>({
    queryKey: ['org-units-tree', 'all'],
    queryFn: async () => (await orgUnitService.getTree(undefined, false)) || [],
    enabled: inSettings && visible('orgUnit'),
    staleTime: 2 * 60_000,
  });
  const orgUnitOptions = useMemo(() => flattenOrgUnits(orgTree), [orgTree]);
  const { data: allPositions = [] } = useOrgUnitPositions(
    { includeInactive: false, asOfDate: form.effectiveDate },
    inSettings && visible('position')
  );
  const positionsByUnitId = useMemo(() => {
    const m = new Map<string, OrgUnitPosition[]>();
    for (const p of allPositions) {
      const arr = m.get(p.orgUnitId);
      if (arr) arr.push(p);
      else m.set(p.orgUnitId, [p]);
    }
    return m;
  }, [allPositions]);
  /** Đơn vị lấy danh sách chức vụ / thang bậc chung: đơn vị mới, hoặc đơn vị chung của mọi người đã chọn. */
  const sharedPositionUnitId = useMemo(() => {
    if (visible('orgUnit') && form.shared.orgUnitId) return form.shared.orgUnitId;
    const units = new Set(activeRows.map((r) => form.people[r.employeeId]?.orgUnitId ?? ''));
    return units.size === 1 ? [...units][0] : '';
  }, [visible, form.shared.orgUnitId, form.people, activeRows]);
  const { data: gradeScale } = useResolvedGradeScale(inSettings && visible('grade') && sharedPositionUnitId ? sharedPositionUnitId : undefined);
  const { data: branches = [] } = useQuery({
    queryKey: ['lookup-branches-all', peopleFilters.legalEntityId],
    queryFn: async () =>
      (await apiClient.get<{ id: string; name: string }[]>('/organization/branches/lookup', { legalEntityId: peopleFilters.legalEntityId || undefined })) || [],
    enabled: inSettings && visible('branch'),
  });
  const { data: employeesLookup = [] } = useQuery({
    queryKey: ['lookup-employees-active-bulk'],
    queryFn: async () =>
      (await apiClient.get<{ id: string; fullName: string; employeeCode: string }[]>('/hrm/employees/lookup', { onlyActive: true })) || [],
    enabled: inSettings && visible('manager'),
    staleTime: 60_000,
  });
  const { data: jobs = [] } = useQuery<{ id: string; code?: string; name: string }[]>({
    queryKey: ['hrm-setup', 'jobs', 'active-options', peopleFilters.legalEntityId || 'all'],
    queryFn: () => hrmSetupService.list('jobs', { includeInactive: false, legalEntityId: peopleFilters.legalEntityId || undefined }) as Promise<{ id: string; code?: string; name: string }[]>,
    enabled: inSettings && visible('job'),
    staleTime: 60_000,
  });
  const { data: contractTypes = [] } = useQuery<{ id: string; code: string; name: string; isProbation?: boolean; hasFixedTerm?: boolean }[]>({
    queryKey: ['hrm-setup', 'contract-types', 'bulk-options', peopleFilters.legalEntityId || 'group'],
    queryFn: () =>
      hrmSetupService.list('contract-types', { includeInactive: false, legalEntityId: peopleFilters.legalEntityId || undefined }) as Promise<
        { id: string; code: string; name: string; isProbation?: boolean; hasFixedTerm?: boolean }[]
      >,
    enabled: inSettings && visible('contract'),
    staleTime: 60_000,
  });
  const contractHasFixedTerm = contractTypes.find((c) => c.code === form.shared.contractType)?.hasFixedTerm !== false;

  // Bổ sung đơn vị / chức vụ / lương hiện tại cho người đến từ trang ngoài (seed chỉ có tên) hoặc từ Excel / nháp.
  const needEnrich = isOpen && activeRows.some((r) => !form.people[r.employeeId]?.orgUnitId);
  const { data: allCandidates } = useBulkCandidates({ legalEntityId: '', orgUnitId: '' }, needEnrich);
  useEffect(() => {
    if (!allCandidates?.length) return;
    setForm((f) => {
      let changed = false;
      const people = { ...f.people };
      for (const c of allCandidates) {
        if (f.rows.some((r) => r.employeeId === c.employeeId) && !people[c.employeeId]?.orgUnitId) {
          people[c.employeeId] = seedFromCandidate(c);
          changed = true;
        }
      }
      return changed ? { ...f, people } : f;
    });
  }, [allCandidates]);

  // ------------------------------------------------------------------ mở drawer: đặt lại (chỉ khi vừa mở — tránh reset mỗi lần trang cha render)
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      const f = newForm(initialMode, initialEmployees);
      setForm(f);
      setStep(null);
      setMaxVisited(1);
      setPeopleTab(initialMode === 'ExcelMatrix' ? 'excel' : initialMode === 'OrgRestructuring' ? 'org' : 'list');
      setPeopleFilters(EMPTY_PEOPLE_FILTERS);
      setShowErrors({ 1: false, 2: false, 3: false, 4: false });
      setLegalNotesDismissed(false);
      setPreview(null);
      setPreviewKey(null);
      setCheckedAt(null);
      setSkipBlocked(true);
      setExcelErrors([]);
      setLastImportedCount(null);
      setPendingRestart(null);
      draftRef.current = null;
      appliedInitialAction.current = false;
      autosave.markSaved(snapshotOf(f, 1));
    }
    wasOpen.current = isOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Bước mở đầu: có nháp và không mang sẵn người từ trang ngoài → thẻ "Tiếp tục bản nháp".
  useEffect(() => {
    if (!isOpen || step !== null || draftsQ.isLoading) return;
    setStep(draftsQ.drafts.length > 0 && initialEmployees.length === 0 ? 0 : 1);
  }, [isOpen, step, draftsQ.isLoading, draftsQ.drafts.length, initialEmployees.length]);

  // ------------------------------------------------------------------ chọn kịch bản / loại quyết định
  const selectScenario = useCallback(
    (sa: string) => {
      const types = bulkTypes.filter((d) => d.systemAction === sa);
      const label = scenarios.find((s) => s.systemAction === sa)?.label ?? '';
      setForm((f) => {
        const keepType = types.some((d) => d.id === f.decisionTypeId);
        return {
          ...f,
          systemAction: sa,
          decisionTypeId: keepType ? f.decisionTypeId : types.length === 1 ? types[0].id : '',
          title: f.titleTouched ? f.title : suggestTitle(label, f.effectiveDate),
          shared: { ...f.shared, compEnabled: sa === 'CHANGE_COMPENSATION' ? true : f.shared.compEnabled },
        };
      });
      setLegalNotesDismissed(false);
    },
    [bulkTypes, scenarios]
  );
  // Gợi ý tên đợt theo ngày khi người dùng chưa tự đặt tên.
  useEffect(() => {
    if (form.titleTouched || !scenario) return;
    const t = suggestTitle(scenario.label, form.effectiveDate);
    if (t !== form.title) patch({ title: t });
  }, [form.effectiveDate, form.titleTouched, scenario, form.title, patch]);
  // Mở từ thanh thao tác nhanh (vd. "Điều chuyển") → chọn sẵn kịch bản.
  useEffect(() => {
    if (!isOpen || appliedInitialAction.current || !initialSystemAction || bulkTypes.length === 0 || scenarios.length === 0) return;
    appliedInitialAction.current = true;
    if (availableActions.has(initialSystemAction)) selectScenario(initialSystemAction);
  }, [isOpen, initialSystemAction, bulkTypes.length, scenarios.length, availableActions, selectScenario]);

  // ------------------------------------------------------------------ kiểm tra từng bước
  const buildOpts = { canCompManage, contractHasFixedTerm };
  const errors1 = validateStep1(form, dt);
  const errors2 = validateStep2(form);
  const errors3 = validateStep3(form, scenario, dt, buildOpts);
  const valid = { 1: Object.keys(errors1).length === 0, 2: Object.keys(errors2).length === 0, 3: Object.keys(errors3).length === 0 };

  const request = useMemo(() => buildPreviewRequest(form, scenario, dt, buildOpts), [form, scenario, dt?.approvalMode, dt?.decisionNumberMode, dt?.legalDocMode, canCompManage, contractHasFixedTerm]); // eslint-disable-line react-hooks/exhaustive-deps
  const requestKey = useMemo(() => JSON.stringify(request), [request]);
  const previewStale = Boolean(preview) && previewKey !== requestKey;
  const previewByEmpId = useMemo(() => new Map((preview?.items ?? []).map((i) => [i.employeeId, i])), [preview]);

  // ------------------------------------------------------------------ preview / Excel / commit
  const previewMut = useMutation({
    mutationFn: (req: { body: typeof request; key: string }) => hrActionBulkService.previewBulk(req.body).then((res) => ({ res, key: req.key })),
    onSuccess: ({ res, key }) => {
      setPreview(res);
      setPreviewKey(key);
      setCheckedAt(new Date());
    },
  });
  const runPreview = useCallback(() => {
    if (!form.decisionTypeId || activeRows.length === 0) return;
    previewMut.mutate({ body: request, key: requestKey });
  }, [form.decisionTypeId, activeRows.length, previewMut, request, requestKey]);

  const importExcelMut = useMutation({
    mutationFn: (file: File) => hrActionBulkService.importExcelMatrix(file, { ...request, rows: [] }),
    onSuccess: (res) => {
      setExcelErrors(res.parseErrors);
      if (res.parsedRows.length > 0) {
        const people = { ...form.people };
        res.preview?.items.forEach((i) => {
          people[i.employeeId] = {
            id: i.employeeId,
            code: i.employeeCode,
            name: i.employeeName,
            orgUnitId: i.before.orgUnitId,
            orgUnitName: i.before.orgUnitName,
            positionName: i.before.positionName,
            gradeName: i.before.gradeName,
            managerName: i.before.managerName,
            baseSalary: i.currentBaseSalary ?? i.before.baseSalary,
          };
        });
        setForm((f) => ({ ...f, mode: 'ExcelMatrix', rows: res.parsedRows, people }));
        setLastImportedCount(res.parsedRows.length);
        toast.success(`Đã đọc ${res.parsedRows.length} dòng từ tệp Excel.`);
      } else {
        setLastImportedCount(null);
        toast.error('Không đọc được dòng hợp lệ nào từ tệp Excel.');
      }
    },
    onError: (err) => toast.error(describeBulkError(err, 'Không đọc được tệp Excel.')),
  });
  const [downloading, setDownloading] = useState(false);
  const downloadTemplate = () => {
    setDownloading(true);
    hrActionBulkService
      .downloadExcelTemplate({
        employeeIds: activeRows.map((r) => r.employeeId),
        sourceOrgUnitIds: peopleFilters.orgUnitId ? [peopleFilters.orgUnitId] : [],
        legalEntityId: peopleFilters.legalEntityId || undefined,
        decisionTypeId: form.decisionTypeId || undefined,
      })
      .catch((err) => toast.error(describeBulkError(err, 'Không tải được tệp mẫu Excel.')))
      .finally(() => setDownloading(false));
  };

  const commitMut = useMutation({
    mutationFn: () => hrActionBulkService.createBulk({ ...request, skipBlockedRows: skipBlocked }),
    onSuccess: async (res) => {
      toast.success(
        res.submittedCount > 0 && res.appliedCount === 0
          ? `Đã lập đợt ${res.batchCode}: ${res.submittedCount} quyết định chờ duyệt.`
          : `Đã lập đợt ${res.batchCode}: ${res.appliedCount} áp dụng ngay${res.submittedCount > 0 ? `, ${res.submittedCount} chờ duyệt` : ''}.`
      );
      const d = draftRef.current;
      draftRef.current = null;
      if (d) {
        await bulkDraftService.remove(d.id).catch(() => undefined);
        queryClient.invalidateQueries({ queryKey: BULK_DRAFTS_KEY });
      }
      invalidateEmployeeViews(queryClient);
      onCreated?.(res);
      onClose();
    },
  });

  // ------------------------------------------------------------------ nháp: tự lưu
  const snapshot = snapshotOf(form, (step ?? 1) as WizardStep);
  const saveDraft = useCallback(
    async (snap: string) => {
      const { form: f, step: st } = JSON.parse(snap) as { form: BulkWizardForm; step: WizardStep };
      const sc = scenarios.find((s) => s.systemAction === f.systemAction);
      const payload: BulkDraftPayload = {
        version: 1,
        request: buildPreviewRequest(f, sc, dt, { canCompManage, contractHasFixedTerm }),
        ui: { form: f, step: (st || 1) as StepId, peopleTab },
      };
      const body = {
        title: f.title.trim() || suggestTitle(sc?.label ?? '', f.effectiveDate),
        decisionTypeId: f.decisionTypeId || null,
        systemAction: f.systemAction || null,
        step: st || 1,
        rowCount: activeRowsOf(f).length,
        payloadJson: JSON.stringify(payload),
      };
      const cur = draftRef.current;
      const saved = cur ? await bulkDraftService.update(cur.id, { ...body, rowVersion: cur.rowVersion }) : await bulkDraftService.create(body);
      draftRef.current = { id: saved.id, rowVersion: saved.rowVersion };
      queryClient.invalidateQueries({ queryKey: BULK_DRAFTS_KEY });
    },
    [scenarios, dt, canCompManage, contractHasFixedTerm, peopleTab, queryClient]
  );
  const autosave = useDebouncedAutosave({
    snapshot,
    enabled: isOpen && draftsAvailable && valid[1] && (step ?? 0) >= 1 && !commitMut.isPending && !commitMut.isSuccess,
    delayMs: 2000,
    save: saveDraft,
  });
  const draftConflict = autosave.status === 'error' && (autosave.error as { status?: number } | null)?.status === 409;

  const restoreDraft = useCallback(
    async (id: string) => {
      setResumingId(id);
      try {
        const d = await bulkDraftService.get(id);
        const payload = parseDraftPayload(d.payloadJson);
        if (!payload) {
          toast.error('Bản nháp không đọc được (định dạng cũ). Hãy bắt đầu đợt mới.');
          return;
        }
        const f: BulkWizardForm = { ...newForm(initialMode, []), ...payload.ui.form, shared: { ...EMPTY_SHARED, ...payload.ui.form.shared } };
        draftRef.current = { id: d.id, rowVersion: d.rowVersion };
        setForm(f);
        if (payload.ui.peopleTab) setPeopleTab(payload.ui.peopleTab as PeopleTab);
        const st = Math.min(Math.max(payload.ui.step || 1, 1), 3) as StepId; // bước 4 luôn kiểm tra lại từ bước 3
        setStep(st);
        setMaxVisited(st);
        setPreview(null);
        setPreviewKey(null);
        appliedInitialAction.current = true;
        autosave.markSaved(snapshotOf(f, st), new Date(d.updatedAtUtc));
      } catch (err) {
        toast.error(describeBulkError(err, 'Không mở được bản nháp.'));
      } finally {
        setResumingId(null);
      }
    },
    [autosave, initialMode]
  );

  const deleteDraftMut = useMutation({
    mutationFn: (id: string) => bulkDraftService.remove(id),
    onSuccess: (_d, id) => {
      if (draftRef.current?.id === id) draftRef.current = null;
      setDraftToDelete(null);
      queryClient.invalidateQueries({ queryKey: BULK_DRAFTS_KEY });
      toast.success('Đã xoá bản nháp.');
    },
    onError: (err) => toast.error(describeBulkError(err, 'Không xoá được bản nháp.')),
  });
  // Xoá hết nháp ở bước 0 → vào thẳng bước 1.
  useEffect(() => {
    if (step === 0 && !draftsQ.isLoading && draftsQ.drafts.length === 0) setStep(1);
  }, [step, draftsQ.isLoading, draftsQ.drafts.length]);

  // ------------------------------------------------------------------ điều hướng
  const goTo = useCallback(
    (target: StepId) => {
      setStep(target);
      setMaxVisited((m) => (target > m ? target : m));
      if (target === 4 && (!preview || previewKey !== requestKey) && !previewMut.isPending) runPreview();
    },
    [preview, previewKey, requestKey, previewMut.isPending, runPreview]
  );
  const bodyRef = useRef<HTMLDivElement>(null);
  /** Kiểm tra hỏng → cuộn tới lỗi đầu tiên (và focus ô nhập nếu có). */
  const revealFirstError = () =>
    requestAnimationFrame(() => {
      const el = bodyRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], .text-rose-600');
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (el && el.matches('input, textarea, button')) el.focus({ preventScroll: true });
    });
  const next = () => {
    if (step === 1) {
      if (!valid[1]) {
        setShowErrors((s) => ({ ...s, 1: true }));
        return revealFirstError();
      }
      return goTo(2);
    }
    if (step === 2) {
      if (!valid[2]) return setShowErrors((s) => ({ ...s, 2: true }));
      return goTo(3);
    }
    if (step === 3) {
      if (!valid[3]) {
        setShowErrors((s) => ({ ...s, 3: true }));
        return revealFirstError();
      }
      return goTo(4);
    }
    if (step === 4 && canSubmit) commitMut.mutate();
  };
  const back = () => {
    if (step && step > 1) setStep((step - 1) as StepId);
  };

  const validCount = preview ? preview.readyCount + preview.warningCount : 0;
  const canSubmit =
    step === 4 &&
    Boolean(preview) &&
    !previewStale &&
    !previewMut.isPending &&
    validCount > 0 &&
    !preview?.collectiveDecisionError &&
    (preview!.blockedCount === 0 || skipBlocked);
  const submitBlockedReason = !preview
    ? 'Đang chờ kết quả kiểm tra.'
    : previewStale
      ? 'Dữ liệu đã đổi — kiểm tra lại trước khi tạo đợt.'
      : validCount === 0
        ? 'Không có dòng hợp lệ nào để tạo đợt.'
        : preview.collectiveDecisionError
          ? 'Số QĐ tập thể không hợp lệ.'
          : preview.blockedCount > 0 && !skipBlocked
            ? 'Còn dòng bị chặn — tick "Bỏ qua" hoặc quay lại sửa.'
            : undefined;

  const stepStates: Record<StepId, StepVisualState> = {
    1: valid[1] ? 'done' : showErrors[1] || maxVisited > 1 ? 'error' : 'upcoming',
    2: maxVisited >= 2 ? (valid[2] ? 'done' : showErrors[2] || maxVisited > 2 ? 'error' : 'upcoming') : 'upcoming',
    3: maxVisited >= 3 ? (valid[3] ? 'done' : showErrors[3] || maxVisited > 3 ? 'error' : 'upcoming') : 'upcoming',
    4:
      maxVisited >= 4 && preview && !previewStale
        ? preview.collectiveDecisionError || (preview.blockedCount > 0 && !skipBlocked) || validCount === 0
          ? 'error'
          : 'done'
        : 'upcoming',
  };

  // ------------------------------------------------------------------ đóng
  const doClose = () => {
    setConfirmClose(false);
    onClose();
  };
  const requestClose = () => {
    if (commitMut.isPending) return;
    if (!autosave.isDirty || step === 0 || step === null) return doClose();
    setConfirmClose(true);
  };
  const canSaveDraft = draftsAvailable && valid[1];
  const saveAndClose = async () => {
    try {
      await autosave.flush();
      toast.success('Đã lưu nháp — mở lại "Tạo biến động hàng loạt" để làm tiếp.');
      doClose();
    } catch (err) {
      setConfirmClose(false);
      toast.error(describeBulkError(err, 'Không lưu được nháp.'));
    }
  };
  const saveNow = () =>
    autosave.flush().then(
      () => toast.success('Đã lưu nháp.'),
      (err) => toast.error(describeBulkError(err, 'Không lưu được nháp.'))
    );

  // ------------------------------------------------------------------ hàng (bước 2, 3)
  const onRowsChange = (rows: BulkHrActionRowInput[], seeds: PersonSeed[], source?: { mode: BulkMode; sourceOrgUnitId?: string }) =>
    setForm((f) => ({
      ...f,
      rows,
      people: seeds.length ? { ...f.people, ...Object.fromEntries(seeds.map((s) => [s.id, s])) } : f.people,
      ...(source && f.mode !== 'ExcelMatrix' ? { mode: source.mode, sourceOrgUnitId: source.sourceOrgUnitId ?? '' } : {}),
    }));
  const updateRow = (empId: string, p: { decisionNumber?: string; overrides?: Partial<HrActionChanges> }) =>
    setForm((f) => ({
      ...f,
      rows: f.rows.map((r) =>
        r.employeeId !== empId
          ? r
          : {
              ...r,
              ...(p.decisionNumber !== undefined ? { decisionNumber: p.decisionNumber } : {}),
              overrides: p.overrides ? { ...(r.overrides ?? {}), ...p.overrides } : r.overrides,
            }
      ),
    }));
  const resetOverride = (empId: string, keys: (keyof HrActionChanges)[]) =>
    setForm((f) => ({
      ...f,
      rows: f.rows.map((r) => {
        if (r.employeeId !== empId || !r.overrides) return r;
        const o = { ...r.overrides };
        keys.forEach((k) => delete o[k]);
        return { ...r, overrides: Object.keys(o).length ? o : null };
      }),
    }));
  const removeRow = (empId: string) => setForm((f) => ({ ...f, rows: f.rows.filter((r) => r.employeeId !== empId) }));

  const compOn = visible('compensation') && canCompManage && (required('compensation') || form.shared.compEnabled);
  const formulaSalary = useCallback(
    (r: BulkHrActionRowInput) => {
      const base = previewByEmpId.get(r.employeeId)?.currentBaseSalary ?? form.people[r.employeeId]?.baseSalary;
      return form.shared.compMode === 'KeepCurrent' ? null : computeFormulaSalary(base, form.shared.compMode, form.shared.compValue);
    },
    [previewByEmpId, form.people, form.shared.compMode, form.shared.compValue]
  );
  const livePayrollDelta = useMemo(() => {
    if (!compOn) return null;
    let delta = 0;
    for (const r of activeRows) {
      const cur = previewByEmpId.get(r.employeeId)?.currentBaseSalary ?? form.people[r.employeeId]?.baseSalary;
      const nxt = r.overrides?.compensation?.baseSalary ?? formulaSalary(r);
      if (cur != null && nxt != null) delta += nxt - cur;
    }
    return delta;
  }, [compOn, activeRows, previewByEmpId, form.people, formulaSalary]);
  const numMode = dt?.decisionNumberMode ?? 'Optional';
  const decisionNumberInput: 'hidden' | 'optional' | 'required' =
    numMode === 'Hidden' || numMode === 'Auto' || form.numberingMode === 'Collective' ? 'hidden' : numMode === 'Required' ? 'required' : 'optional';

  // ------------------------------------------------------------------ câu tóm tắt & fallback thay đổi
  const nameOf = (opts: { value: string; label: string }[], id: string) => opts.find((o) => o.value === id)?.label.replace(/^[\s ↳]+/, '') ?? null;
  const targetOrgUnitName = visible('orgUnit') && form.shared.orgUnitId ? nameOf(orgUnitOptions, form.shared.orgUnitId)?.replace(/\s*\([^)]*\)$/, '') : null;
  const targetPositionName = visible('position') ? allPositions.find((x) => x.id === form.shared.orgUnitPositionId)?.name ?? null : null;
  const targetJobName = visible('job') ? jobs.find((j) => j.id === form.shared.jobId)?.name ?? null : null;
  const targetGradeName = visible('grade') ? gradeScale?.grades?.find((g) => g.id === form.shared.gradeId)?.name ?? null : null;
  const targetManagerName = visible('manager') ? employeesLookup.find((e) => e.id === form.shared.managerId)?.fullName ?? null : null;
  const targetBranchName = visible('branch') ? branches.find((b) => b.id === form.shared.branchId)?.name ?? null : null;
  const targetContractName = visible('contract') ? contractTypes.find((c) => c.code === form.shared.contractType)?.name ?? form.shared.contractType ?? null : null;

  const fallbackChange = [
    targetOrgUnitName,
    targetPositionName,
    targetJobName,
    targetGradeName,
    targetBranchName,
    targetManagerName,
    targetContractName,
  ]
    .filter(Boolean)
    .join(' · ');

  const summary = buildSummarySegments({
    systemAction: form.systemAction,
    scenarioLabel: scenario?.label ?? '',
    count: preview ? validCount : activeRows.length,
    totalCount: preview ? preview.readyCount + preview.warningCount + preview.blockedCount : undefined,
    blockedCount: preview ? preview.blockedCount : undefined,
    effectiveDate: form.effectiveDate,
    targetOrgUnitName,
    targetPositionName,
    targetGradeName,
    targetManagerName,
    targetBranchName,
    payrollDelta: preview ? (preview.canViewCompensation ? preview.monthlyPayrollDelta : null) : livePayrollDelta,
    overQuotaCount: preview?.quotaImpacts.filter((q) => q.exceedsQuota).length ?? 0,
  });

  /** Bắt đầu lại wizard với kịch bản mới và đúng danh sách nhân sự từ nhóm lỗi bước 4. */
  const restartWith = useCallback(
    (targetAction: string, employeeIds: string[]) => {
      const types = bulkTypes.filter((d) => d.systemAction === targetAction);
      const targetScenario = scenarios.find((s) => s.systemAction === targetAction);
      const label = targetScenario?.label ?? targetAction;
      const previewMap = new Map((preview?.items ?? []).map((i) => [i.employeeId, i]));
      const people: Record<string, PersonSeed> = {};
      const rows: BulkHrActionRowInput[] = [];
      for (const id of employeeIds) {
        rows.push({ employeeId: id });
        const existing = form.people[id];
        if (existing) {
          people[id] = existing;
        } else {
          const pi = previewMap.get(id);
          if (pi) {
            people[id] = {
              id: pi.employeeId,
              code: pi.employeeCode,
              name: pi.employeeName,
              orgUnitId: pi.before?.orgUnitId,
              orgUnitName: pi.before?.orgUnitName,
              positionName: pi.before?.positionName,
              gradeName: pi.before?.gradeName,
              managerName: pi.before?.managerName,
              baseSalary: pi.currentBaseSalary ?? pi.before?.baseSalary,
            };
          }
        }
      }
      const base = newForm('BulkSelection', []);
      const nextForm: BulkWizardForm = {
        ...base,
        systemAction: targetAction,
        decisionTypeId: types.length === 1 ? types[0].id : '',
        title: suggestTitle(label, base.effectiveDate),
        rows,
        people,
      };
      draftRef.current = null;
      setForm(nextForm);
      setStep(1);
      setMaxVisited(2);
      setPeopleTab('list');
      setShowErrors({ 1: false, 2: false, 3: false, 4: false });
      setLegalNotesDismissed(false);
      setPreview(null);
      setPreviewKey(null);
      setCheckedAt(null);
      setSkipBlocked(true);
      setPendingRestart(null);
      toast.info(`Đã chuyển sang đợt "${label}" với ${employeeIds.length} người.`);
    },
    [bulkTypes, scenarios, preview, form.people]
  );

  // ------------------------------------------------------------------ bàn phím: Ctrl+Enter = nút chính; Enter ở ô chữ bước 1 = Tiếp tục
  const onBodyKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    const t = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      next();
      return;
    }
    if (step === 1 && t instanceof HTMLInputElement && (t.id === 'bulk-title' || t.id === 'bulk-collective-number')) {
      e.preventDefault();
      next();
    }
  };

  // ------------------------------------------------------------------ render
  const commitError = commitMut.error
    ? {
        ...(commitMut.error as object),
        message: describeBulkError(commitMut.error, 'Không tạo được đợt biến động.'),
      }
    : null;
  const previewError = previewMut.error
    ? { ...(previewMut.error as object), message: describeBulkError(previewMut.error, 'Không kiểm tra được dữ liệu.') }
    : null;
  const approvalRequired = (preview?.approvalMode ?? dt?.approvalMode) === 'RequiresApproval';

  const header = (
    <header className="shrink-0 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2 px-4 py-2 short:py-1.5">
        <div className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-600/10 text-blue-700 sm:flex dark:bg-sky-500/15 dark:text-sky-400">
          <Layers className="h-4 w-4" />
        </div>
        <SheetTitle className="shrink-0 truncate text-sm font-bold text-slate-900 max-md:sr-only dark:text-slate-100">Tạo biến động hàng loạt</SheetTitle>
        <div className="flex min-w-0 flex-1 justify-center">
          {step !== null && step > 0 && (
            <BulkWizardStepper
              current={step as StepId}
              states={stepStates}
              canGo={(s) => canNavigateTo(s, step as StepId, valid) && s <= Math.max(maxVisited, step as StepId) + 1}
              onGo={(s) => goTo(s)}
            />
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <DrawerScaleToggle />
          <Button variant="ghost" size="sm" onClick={requestClose} title="Đóng (Esc)" aria-label="Đóng" className="w-8 px-0">
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </header>
  );

  const draftStatus = (() => {
    if (!draftsAvailable)
      return (
        <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400" title="Máy chủ hiện tại chưa hỗ trợ lưu nháp đợt biến động. Dữ liệu chỉ giữ trong lúc drawer đang mở.">
          <CloudOff className="h-3.5 w-3.5 shrink-0" /> <span className="hidden xl:inline">Máy chủ chưa hỗ trợ lưu nháp</span>
        </span>
      );
    if (!valid[1]) return <span className="hidden text-slate-500 lg:inline dark:text-slate-400">Tự lưu nháp sau khi xong bước 1</span>;
    if (autosave.status === 'saving')
      return (
        <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> <span className="hidden sm:inline">Đang lưu nháp…</span>
        </span>
      );
    if (autosave.status === 'error')
      return (
        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400" title={describeBulkError(autosave.error, 'Không lưu được nháp.')}>
          <AlertCircle className="h-3.5 w-3.5 shrink-0" /> <span className="hidden sm:inline">Lưu nháp lỗi</span>
        </span>
      );
    if (autosave.isDirty) return <span className="hidden text-slate-500 sm:inline dark:text-slate-400">Chưa lưu</span>;
    if (autosave.lastSavedAt)
      return (
        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
          <Check className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Đã lưu nháp {autosave.lastSavedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>
        </span>
      );
    return null;
  })();

  const footerHint =
    step === 1
      ? showErrors[1] && !valid[1]
        ? Object.values(errors1)[0]
        : undefined
      : step === 2
        ? showErrors[2] && !valid[2]
          ? errors2.rows
          : undefined
        : step === 3
          ? showErrors[3] && !valid[3]
            ? Object.values(errors3)[0]
            : `${activeRows.length} người · ${scenario?.label ?? ''}`
          : step === 4
            ? submitBlockedReason
            : undefined;
  const hintIsError = (step === 1 && showErrors[1] && !valid[1]) || (step === 2 && showErrors[2] && !valid[2]) || (step === 3 && showErrors[3] && !valid[3]) || (step === 4 && Boolean(submitBlockedReason) && Boolean(preview));

  const footer =
    step !== null && step > 0 ? (
      <footer className="shrink-0 space-y-2 border-t border-slate-200 bg-white px-4 py-2.5 short:py-2 dark:border-slate-800 dark:bg-slate-900">
        {commitError && step === 4 && (
          <MutationErrorBanner
            error={commitError}
            onReloadLatest={() => {
              commitMut.reset();
              invalidateEmployeeViews(queryClient);
              runPreview();
            }}
          />
        )}
        {draftConflict && (
          <MutationErrorBanner
            error={{ status: 409, message: 'Bản nháp vừa được lưu ở cửa sổ / thiết bị khác. Tải bản mới nhất (thay đổi chưa lưu ở đây sẽ mất) hoặc tiếp tục làm và tạo đợt.' }}
            onReloadLatest={() => draftRef.current && restoreDraft(draftRef.current.id)}
            isReloading={Boolean(resumingId)}
          />
        )}
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={back} disabled={step === 1} aria-label="Quay lại bước trước" className="shrink-0">
            <ArrowLeft className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Quay lại</span>
          </Button>
          <Button
            variant="ghost"
            onClick={saveNow}
            disabled={!canSaveDraft || autosave.status === 'saving'}
            title={!draftsAvailable ? 'Máy chủ chưa hỗ trợ lưu nháp' : !valid[1] ? 'Hoàn tất bước 1 để lưu nháp' : 'Lưu nháp ngay'}
            aria-label="Lưu nháp"
            className="shrink-0"
          >
            <Save className="h-4 w-4 md:mr-1.5" />
            <span className="hidden md:inline">Lưu nháp</span>
          </Button>
          <span role="status" aria-live="polite" className="min-w-0 shrink truncate text-xs">
            {draftStatus}
          </span>
          <span
            className={cn(
              'ml-auto hidden min-w-0 truncate text-right text-xs md:block',
              hintIsError ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'
            )}
            title={footerHint}
          >
            {footerHint}
          </span>
          {step < 4 ? (
            <Button onClick={next} className="ml-auto shrink-0 md:ml-0" title="Tiếp tục (Ctrl+Enter)">
              Tiếp tục <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          ) : (
            <Button
              onClick={next}
              disabled={!canSubmit}
              isLoading={commitMut.isPending}
              title={submitBlockedReason ?? (approvalRequired ? 'Tạo đợt và gửi người duyệt' : 'Tạo đợt và áp dụng ngay vào hồ sơ')}
              className="ml-auto shrink-0 md:ml-0"
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              <span className="sm:hidden">Tạo đợt</span>
              <span className="hidden sm:inline">
                {approvalRequired ? 'Tạo đợt & trình duyệt' : 'Tạo đợt & áp dụng'}
                {preview && validCount > 0 ? ` (${validCount})` : ''}
              </span>
            </Button>
          )}
        </div>
      </footer>
    ) : null;

  let body: React.ReactNode;
  if (step === null || (dtLoading && step === 1)) {
    body = (
      <div className="p-4">
        <BlockSkeleton blocks={3} />
      </div>
    );
  } else if (step === 0) {
    body = (
      <div className="flex-1 overflow-y-auto">
        <StepResumeDraft
          drafts={draftsQ.drafts}
          scenarioLabel={(sa) => scenarios.find((s) => s.systemAction === sa)?.label ?? 'Biến động'}
          loadingId={resumingId}
          onResume={restoreDraft}
          onStartNew={() => setStep(1)}
          onDelete={setDraftToDelete}
        />
      </div>
    );
  } else if (step === 1) {
    body = (
      <div className="flex-1 overflow-y-auto">
        <StepScenario
          scenarios={scenarios}
          availableActions={availableActions}
          form={form}
          patch={patch}
          onSelectScenario={selectScenario}
          onSelectDecisionType={(id) => patch({ decisionTypeId: id })}
          decisionTypes={typesOfScenario}
          selectedType={selectedType}
          errors={errors1}
          showErrors={showErrors[1]}
          legalNotesDismissed={legalNotesDismissed}
          onDismissLegalNotes={() => setLegalNotesDismissed(true)}
        />
      </div>
    );
  } else if (step === 2) {
    body = (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:overflow-hidden short:lg:overflow-y-auto">
        <StepPeople
          isOpen={isOpen}
          tab={peopleTab}
          onTabChange={setPeopleTab}
          filters={peopleFilters}
          onFiltersChange={setPeopleFilters}
          rows={form.rows}
          people={form.people}
          onRowsChange={onRowsChange}
          canViewSalary={canCompManage}
          rowsError={showErrors[2] ? errors2.rows : activeRows.length > 500 ? errors2.rows : undefined}
          excel={{
            canImport: Boolean(form.decisionTypeId),
            importing: importExcelMut.isPending,
            errors: excelErrors,
            lastImportedCount,
            onDownloadTemplate: downloadTemplate,
            downloading,
            onImport: (file) => importExcelMut.mutate(file),
          }}
        />
      </div>
    );
  } else if (step === 3) {
    body = (
      <StepSettings
        rows={activeRows}
        people={form.people}
        shared={form.shared}
        patchShared={patchShared}
        visible={visible}
        required={required}
        legalDocMode={legalDocMode}
        canCompManage={canCompManage}
        errors={errors3}
        showErrors={showErrors[3]}
        lookups={{
          orgUnitOptions,
          positionsByUnitId,
          sharedPositionUnitId,
          grades: gradeScale?.grades ?? [],
          managerOptions: employeesLookup.map((e) => ({ value: e.id, label: `${e.employeeCode} — ${e.fullName}` })),
          branchOptions: branches.map((b) => ({ value: b.id, label: b.name })),
          jobOptions: jobs.map((j) => ({ value: j.id, label: j.code ? `${j.name} (${j.code})` : j.name })),
          contractTypeOptions: contractTypes.filter((c) => !c.isProbation).map((c) => ({ value: c.code, label: c.name })),
          contractHasFixedTerm,
        }}
        previewByEmpId={previewByEmpId}
        showSalary={compOn}
        formulaSalary={formulaSalary}
        payrollDelta={livePayrollDelta}
        decisionNumberInput={decisionNumberInput}
        onUpdate={updateRow}
        onResetOverride={resetOverride}
        onRemove={removeRow}
        onCheck={runPreview}
        checking={previewMut.isPending}
        checkedAt={previewStale ? null : checkedAt}
        overrideCount={activeRows.filter((r) => r.overrides && Object.keys(r.overrides).length > 0).length}
      />
    );
  } else {
    body = (
      <StepReview
        preview={preview}
        isLoading={previewMut.isPending}
        error={previewError}
        onRetry={runPreview}
        summary={summary}
        skipBlocked={skipBlocked}
        onSkipBlockedChange={setSkipBlocked}
        stale={previewStale}
        onGoToStep={goTo}
        onRestartWith={(sa, ids) => setPendingRestart({ systemAction: sa, employeeIds: ids })}
        fallbackChange={fallbackChange}
      />
    );
  }

  return (
    <>
      <SideDrawer
        isOpen={isOpen}
        onClose={requestClose}
        customHeader={header}
        bodyClassName="p-0 overflow-hidden flex flex-col flex-1 min-h-0 bg-slate-50 dark:bg-slate-950"
      >
        <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col" onKeyDown={onBodyKeyDown}>
          {body}
        </div>
        {footer}
      </SideDrawer>

      {confirmClose && (
        <ConfirmDialog
          isOpen
          title={canSaveDraft ? 'Lưu nháp trước khi đóng?' : 'Bỏ đợt đang soạn?'}
          message={
            canSaveDraft
              ? 'Đợt chưa được tạo. Lưu nháp để mở lại làm tiếp, hoặc bỏ các thay đổi chưa lưu.'
              : draftsAvailable
                ? 'Đợt chưa được tạo và chưa đủ thông tin bước 1 để lưu nháp. Đóng bây giờ sẽ mất dữ liệu đang nhập.'
                : 'Máy chủ hiện chưa hỗ trợ lưu nháp. Đóng bây giờ sẽ mất toàn bộ dữ liệu đang nhập.'
          }
          confirmLabel={canSaveDraft ? 'Lưu nháp & đóng' : 'Bỏ thay đổi'}
          variant={canSaveDraft ? 'primary' : 'danger'}
          cancelLabel="Tiếp tục chỉnh sửa"
          secondaryLabel={canSaveDraft ? 'Bỏ thay đổi' : undefined}
          onSecondary={canSaveDraft ? doClose : undefined}
          isLoading={autosave.status === 'saving'}
          onConfirm={canSaveDraft ? saveAndClose : doClose}
          onClose={() => setConfirmClose(false)}
        />
      )}

      {pendingRestart && (
        <ConfirmDialog
          isOpen
          title="Bỏ đợt đang soạn?"
          message={`Đợt hiện tại sẽ bị bỏ để chuyển sang tạo đợt "${scenarios.find((s) => s.systemAction === pendingRestart.systemAction)?.label ?? pendingRestart.systemAction}" cho ${pendingRestart.employeeIds.length} người. Tiếp tục?`}
          confirmLabel="Bỏ đợt hiện tại & chuyển"
          variant="danger"
          cancelLabel="Giữ đợt hiện tại"
          onConfirm={() => restartWith(pendingRestart.systemAction, pendingRestart.employeeIds)}
          onClose={() => setPendingRestart(null)}
        />
      )}

      {draftToDelete && (
        <ConfirmDialog
          isOpen
          title="Xoá bản nháp?"
          message={`Xoá vĩnh viễn bản nháp "${draftToDelete.title}" (${draftToDelete.rowCount} người). Không khôi phục được.`}
          confirmLabel="Xoá nháp"
          variant="danger"
          isLoading={deleteDraftMut.isPending}
          onConfirm={() => deleteDraftMut.mutate(draftToDelete.id)}
          onClose={() => setDraftToDelete(null)}
        />
      )}
    </>
  );
};
