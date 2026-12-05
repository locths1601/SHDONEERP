import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, ArrowLeft, Info, Plus } from 'lucide-react';
import {
  Button,
  Can,
  CustomSelect,
  DatePicker,
  Input,
  OrgUnitTreeSelect,
  SideDrawer,
  StatusBadge,
  Switch,
  Textarea,
} from '@/components/common';
import { FORM_GRID } from '@/lib/controlSize';
import { apiClient } from '@/lib/apiClient';
import { hrmSetupService } from '@/features/hrm-setup/services/hrmSetupService';
import { useOrgUnitPositions, useResolvedGradeScale, useSuggestedManager } from '@/features/hrm-setup/orgStructure';
import {
  APPROVAL_LABELS,
  formatDate,
  formatMoney,
  hrActionService,
  invalidateEmployeeViews,
  todayIso,
  useHrActionContext,
  type CreateHrActionRequest,
  type DecisionTypeOption,
  type HrActionChanges,
  type TimelineItem,
  type WorkSnapshot,
} from '../api';
import { DecisionIcon } from '../icons';
// Import trực tiếp file (không qua index) để tránh vòng lặp module
import {
  CompensationEditor, computeDraft, draftChanged, draftError, draftFromSnapshot, draftToPayload, emptyDraft, type CompensationDraft,
} from '@/features/hrm-legal/components/CompensationEditor';
import { usePayComponents } from '@/features/hrm-legal/api';
import { BlockSkeleton, QueryErrorState } from '@/components/common/QueryState';

type FieldKey = 'unit' | 'position' | 'job' | 'grade' | 'branch' | 'manager' | 'endAssignment';

const PRIMARY_CHANGES = ['TRANSFER', 'PROMOTE', 'DEMOTE', 'APPOINT', 'DISMISS_POSITION', 'CHANGE_GRADE', 'CHANGE_MANAGER', 'RELOCATE'];

/** Ô nào được sửa với từng hành vi (HRM-EMP-001 mục 5.2: "chỉ các ô liên quan loại thay đổi được mở để sửa"). */
const FIELDS: Record<string, FieldKey[]> = {
  TRANSFER: ['unit', 'position', 'job', 'grade', 'branch', 'manager'],
  PROMOTE: ['unit', 'position', 'job', 'grade', 'manager'],
  DEMOTE: ['unit', 'position', 'job', 'grade', 'manager'],
  APPOINT: ['unit', 'position', 'job', 'grade', 'manager'],
  DISMISS_POSITION: ['unit', 'position', 'job', 'grade', 'manager'],
  CHANGE_GRADE: ['grade'],
  CHANGE_MANAGER: ['manager'],
  RELOCATE: ['branch'],
  CONCURRENT_ASSIGN: ['unit', 'position', 'job'],
  END_CONCURRENT: ['endAssignment'],
  CHANGE_COMPENSATION: [],
  CONFIRM_PROBATION: [],
  RENEW_CONTRACT: [],
};

interface FormState {
  date: string;
  decisionNumber: string;
  notes: string;
  reason: string;
  unitId: string;
  unitName: string;
  positionId: string;
  jobId: string;
  gradeId: string;
  branchId: string;
  managerId: string;
  managerTouched: boolean;
  overQuotaReason: string;
  endAssignmentId: string;
  compOn: boolean;
  comp: CompensationDraft;
  includeAmendment: boolean;
  contractNumber: string;
  contractType: string;
  contractTo: string;
  contractSigned: boolean;
}

const emptyForm = (date: string): FormState => ({
  date, decisionNumber: '', notes: '', reason: '', unitId: '', unitName: '', positionId: '', jobId: '', gradeId: '', branchId: '',
  managerId: '', managerTouched: false, overQuotaReason: '', endAssignmentId: '', compOn: false, comp: emptyDraft(),
  includeAmendment: false, contractNumber: '', contractType: '', contractTo: '', contractSigned: true,
});

const LEGACY_CONTRACT_CODES: Record<string, string> = {
  Probation: 'PROBATION', ProbationAgreement: 'PROBATION', DefinitePeriod: 'FIXED_TERM', DefiniteTerm12M: 'FIXED_TERM', DefiniteTerm24M: 'FIXED_TERM',
  DefiniteTerm36M: 'FIXED_TERM', IndefinitePeriod: 'INDEFINITE', IndefiniteTerm: 'INDEFINITE', Collaborator: 'SERVICE',
};
/** "Phụ cấp ăn trưa" → "ăn trưa" để câu tóm tắt không lặp "phụ cấp phụ cấp". */
const shortAllowanceName = (name: string) => name.trim().replace(/^phụ cấp\s+/i, '');

const normalizeContractCode = (code?: string | null) => (code ? LEGACY_CONTRACT_CODES[code] ?? code.toUpperCase() : '');

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const addMonths = (iso: string, months: number) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** Số tháng tròn giữa hai ngày của HĐ (tính cả ngày cuối). */
const termMonths = (from: string, to: string) => {
  const end = addDays(to, 1);
  const [fy, fm, fd] = from.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = end.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
};

const parseJson = <T,>(json?: string | null): T | null => {
  if (!json) return null;
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
};

interface Props {
  isOpen: boolean;
  onClose: () => void;
  employeeId: string;
  /** Đính chính một quyết định đã áp dụng: mở sẵn loại, ngày, giá trị cũ; "Hiện tại" là trước quyết định gốc. */
  correction?: TimelineItem | null;
  /** Loại "Nghỉ việc" dùng màn riêng (có bàn giao). */
  onTerminate?: () => void;
  /** Mở thẳng một loại (vd. "Ký tiếp HĐ" từ tab Pháp lý / Việc cần làm), bỏ qua bước chọn loại. */
  initialSystemAction?: string;
}

/** Màn "Ghi nhận thay đổi" — một màn cho mọi loại thay đổi (HRM-EMP-001 mục 5.2). */
export const RecordChangeDrawer: React.FC<Props> = ({ isOpen, onClose, employeeId, correction, onTerminate, initialSystemAction }) => {
  const queryClient = useQueryClient();
  const { data: ctx, isLoading, isError: ctxIsError, error: ctxError, refetch: refetchCtx } = useHrActionContext(employeeId, isOpen);
  const [typeId, setTypeId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm(todayIso()));
  const [serverError, setServerError] = useState<string | null>(null);

  const type: DecisionTypeOption | undefined = ctx?.decisionTypes.find((t) => t.id === typeId);
  const sa = type?.systemAction ?? '';
  const fields = FIELDS[sa] ?? [];
  const base: WorkSnapshot = useMemo(
    () => (correction ? parseJson<WorkSnapshot>(correction.beforeJson) ?? ctx?.current ?? {} : ctx?.current ?? {}),
    [correction, ctx]
  );

  // Mở / đổi loại → điền sẵn giá trị hiện tại
  const startType = (t: DecisionTypeOption) => {
    const minDate = ctx?.minEffectiveDate?.slice(0, 10);
    let date = correction ? correction.effectiveDate.slice(0, 10) : minDate && minDate > todayIso() ? minDate : todayIso();
    const next = emptyForm(date);
    Object.assign(next, {
      unitId: base.orgUnitId ?? '', unitName: base.orgUnitName ?? '', positionId: base.orgUnitPositionId ?? '', jobId: base.jobId ?? '',
      gradeId: base.gradeId ?? '', branchId: base.branchId ?? '', managerId: base.managerEmployeeId ?? '',
      compOn: t.systemAction === 'CHANGE_COMPENSATION', comp: draftFromSnapshot(base),
    });
    // HĐ mới (ký tiếp / hết thử việc): bắt đầu ngay sau HĐ hiện tại, cùng loại và cùng thời hạn (mục 9.4 "2 bước")
    if (!correction && t.legalDocumentMode === 'NewContract') {
      const currentCode = normalizeContractCode(base.contractType);
      const fromProbation = currentCode === 'PROBATION' || t.systemAction === 'CONFIRM_PROBATION';
      if (base.contractTo) {
        const dayAfter = addDays(base.contractTo, 1);
        if (!minDate || dayAfter >= minDate) date = dayAfter;
      }
      next.date = date;
      next.contractType = fromProbation || !currentCode ? 'FIXED_TERM' : currentCode;
      const months = !fromProbation && base.contractFrom && base.contractTo ? termMonths(base.contractFrom, base.contractTo) : 12;
      next.contractTo = next.contractType === 'INDEFINITE' ? '' : addDays(addMonths(date, Math.max(1, months)), -1);
    }
    if (correction && correction.decisionTypeId === t.id) {
      const p = parseJson<HrActionChanges>(correction.payloadJson) ?? {};
      Object.assign(next, {
        decisionNumber: correction.decisionNumber ?? '',
        unitId: p.orgUnitId ?? next.unitId, positionId: p.orgUnitPositionId ?? next.positionId, jobId: p.jobId ?? next.jobId,
        gradeId: p.gradeId ?? next.gradeId, branchId: p.branchId ?? next.branchId,
        managerId: p.reportingManagerEmployeeId ?? next.managerId, managerTouched: Boolean(p.reportingManagerEmployeeId),
        overQuotaReason: p.overQuotaReason ?? '', endAssignmentId: p.endAssignmentId ?? '', includeAmendment: Boolean(p.includeAmendment),
        compOn: Boolean(p.compensation) || next.compOn,
        comp: p.compensation
          ? { ...draftFromSnapshot(p.compensation), insuranceOverride: p.compensation.insuranceSalary ?? null, insuranceReason: p.compensation.insuranceSalaryReason ?? '' }
          : next.comp,
        contractNumber: p.contract?.contractNumber ?? '', contractType: normalizeContractCode(p.contract?.contractType), contractTo: p.contract?.effectiveTo?.slice(0, 10) ?? '',
        contractSigned: p.contract?.isSigned ?? true,
      });
    }
    setForm(next);
    setTypeId(t.id);
    setServerError(null);
  };

  useEffect(() => {
    if (!isOpen) {
      setTypeId(null);
      setShowAll(false);
      setServerError(null);
      return;
    }
    if (correction && ctx && !typeId) {
      const t = ctx.decisionTypes.find((x) => x.id === correction.decisionTypeId);
      if (t) startType(t);
    } else if (initialSystemAction && ctx && !typeId && !ctx.pendingAction) {
      const t = ctx.decisionTypes.find((x) => x.systemAction === initialSystemAction);
      if (t) startType(t);
    }
  }, [isOpen, correction, ctx, initialSystemAction]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Partial<FormState>) => {
    setForm((f) => ({ ...f, ...patch }));
    setServerError(null);
  };

  // ---------------------------------------------------------------- Danh mục cho các ô chọn
  const needs = (k: FieldKey) => fields.includes(k);
  const { data: positions = [] } = useOrgUnitPositions({ orgUnitId: form.unitId || undefined, asOfDate: form.date }, isOpen && Boolean(form.unitId) && (needs('position') || form.compOn));
  const { data: payComponents = [] } = usePayComponents(ctx?.legalEntityId, isOpen && Boolean(ctx));
  const { data: gradeScale } = useResolvedGradeScale(isOpen && (needs('grade') || needs('position')) ? form.unitId || base.orgUnitId || undefined : undefined);
  const { data: jobs = [] } = useQuery({
    queryKey: ['hrm-setup', 'jobs', 'active-options', ctx?.legalEntityId],
    queryFn: () => hrmSetupService.list('jobs', { includeInactive: false, legalEntityId: ctx?.legalEntityId }),
    enabled: isOpen && Boolean(ctx) && needs('job'),
    staleTime: 60_000,
  });
  const { data: branches = [] } = useQuery({
    queryKey: ['lookup-branches', ctx?.legalEntityId],
    queryFn: async () => (await apiClient.get<{ id: string; name: string }[]>('/organization/branches/lookup', { legalEntityId: ctx?.legalEntityId })) || [],
    enabled: isOpen && Boolean(ctx) && needs('branch'),
  });
  const { data: employees = [] } = useQuery({
    queryKey: ['lookup-managers', ctx?.legalEntityId],
    queryFn: async () =>
      (await apiClient.get<{ id: string; fullName: string; employeeCode: string; jobTitle: string }[]>('/hrm/employees/lookup', { onlyActive: true })) || [],
    enabled: isOpen && Boolean(ctx) && needs('manager'),
  });
  const { data: contractTypes = [] } = useQuery({
    queryKey: ['hrm-setup', 'contract-types', 'active-options', ctx?.legalEntityId],
    queryFn: () => hrmSetupService.list('contract-types', { includeInactive: false, legalEntityId: ctx?.legalEntityId }),
    enabled: isOpen && Boolean(ctx) && type?.legalDocumentMode === 'NewContract',
    staleTime: 60_000,
  });

  const positionChanged = needs('position') && form.positionId !== (base.orgUnitPositionId ?? '');
  const unitChanged = needs('unit') && form.unitId !== (base.orgUnitId ?? '');
  const { data: suggested } = useSuggestedManager(positionChanged && form.positionId ? form.positionId : undefined, form.date, employeeId);
  const selectedPosition = positions.find((p) => p.id === form.positionId);
  const positionFull = Boolean(positionChanged && selectedPosition?.headcountQuota != null && selectedPosition.occupiedCount >= selectedPosition.headcountQuota);
  const allowedGrades = useMemo(() => {
    const grades = gradeScale?.grades ?? [];
    const min = grades.find((g) => g.id === selectedPosition?.minGradeId)?.rank;
    const max = grades.find((g) => g.id === selectedPosition?.maxGradeId)?.rank;
    return grades.filter((g) => (min == null || g.rank >= min) && (max == null || g.rank <= max));
  }, [gradeScale, selectedPosition]);
  const gradeNeedsRepick = needs('grade') && Boolean(gradeScale) && Boolean(form.gradeId) && !allowedGrades.some((g) => g.id === form.gradeId);
  const effectiveManagerId = needs('manager') && !form.managerTouched && positionChanged ? suggested?.employeeId ?? '' : form.managerId;

  // ---------------------------------------------------------------- Văn bản pháp lý đi kèm (mục 5.1 + DEC-EMP-04)
  const mode = type?.legalDocumentMode ?? 'None';
  const compChanged = form.compOn && draftChanged(form.comp, base, payComponents);
  const authorityLevel = positions.find((p) => p.id === (form.positionId || base.orgUnitPositionId))?.authorityLevel ?? null;
  const selectedContractType = contractTypes.find((c) => c.code === form.contractType);
  const contractTermWarning = (() => {
    const max = selectedContractType?.maxMonths as number | null | undefined;
    if (!max || !form.contractTo || !form.date) return null;
    return form.contractTo >= addMonths(form.date, max)
      ? `Thời hạn vượt mức tối đa ${max} tháng của loại "${selectedContractType?.name}" (tham số chờ Pháp chế — chỉ cảnh báo).` : null;
  })();
  const compForcesAmendment = form.compOn && Boolean(ctx?.requireAmendmentOnCompensationChange) && mode !== 'NewContract';
  const needContract = mode === 'NewContract';
  const needAmendment = !needContract && (mode === 'Amendment' || (mode === 'Optional' && form.includeAmendment) || compForcesAmendment);

  // ---------------------------------------------------------------- Tên để hiển thị và tóm tắt
  const names = {
    // Tên đơn vị lấy theo danh sách chức vụ của đơn vị đang chọn (đúng cả khi mở lại để đính chính)
    unit: positions.find((p) => p.orgUnitId === form.unitId)?.orgUnitName ?? (form.unitName || base.orgUnitName || ''),
    position: positions.find((p) => p.id === form.positionId)?.name ?? (form.positionId === base.orgUnitPositionId ? base.positionName : '') ?? '',
    job: jobs.find((j) => j.id === form.jobId)?.name ?? (form.jobId === base.jobId ? base.jobName : '') ?? '',
    grade: (gradeScale?.grades ?? []).find((g) => g.id === form.gradeId)?.name ?? (form.gradeId === base.gradeId ? base.gradeName : '') ?? '',
    branch: branches.find((b) => b.id === form.branchId)?.name ?? (form.branchId === base.branchId ? base.branchName : '') ?? '',
    manager: employees.find((e) => e.id === effectiveManagerId)?.fullName
      ?? (effectiveManagerId && effectiveManagerId === suggested?.employeeId ? suggested?.fullName : undefined)
      ?? (effectiveManagerId === base.managerEmployeeId ? base.managerName : '') ?? '',
  };

  const rows: { key: FieldKey; label: string; current?: string | null; next?: string | null; changed: boolean }[] = [
    { key: 'unit', label: 'Đơn vị', current: base.orgUnitName, next: names.unit, changed: unitChanged },
    { key: 'position', label: 'Chức vụ', current: base.positionName, next: names.position, changed: positionChanged },
    { key: 'job', label: 'Chức danh', current: base.jobName, next: names.job, changed: needs('job') && form.jobId !== (base.jobId ?? '') },
    { key: 'grade', label: 'Cấp bậc', current: base.gradeName, next: names.grade, changed: needs('grade') && form.gradeId !== (base.gradeId ?? '') },
    { key: 'branch', label: 'Nơi làm việc', current: base.branchName, next: names.branch, changed: needs('branch') && form.branchId !== (base.branchId ?? '') },
    { key: 'manager', label: 'Quản lý trực tiếp', current: base.managerName, next: names.manager, changed: needs('manager') && effectiveManagerId !== (base.managerEmployeeId ?? '') },
  ];

  const summary = useMemo(() => {
    if (!type || !ctx) return '';
    const parts: string[] = [];
    if (sa === 'CONCURRENT_ASSIGN' && form.positionId) parts.push(`kiêm nhiệm ${names.position} (${names.unit})`);
    else if (sa === 'END_CONCURRENT') {
      const a = ctx.concurrentAssignments.find((x) => x.assignmentId === form.endAssignmentId);
      if (a) parts.push(`thôi kiêm nhiệm ${a.positionName} (${a.orgUnitName})`);
    } else if (sa === 'CONFIRM_PROBATION') parts.push('hết thử việc, chuyển chính thức');
    else rows.filter((r) => needs(r.key) && r.changed).forEach((r) => parts.push(r.current ? `${r.label.toLowerCase()} ${r.current} → ${r.next || '—'}` : `${r.label.toLowerCase()} ${r.next}`));
    if (needContract) parts.push(`ký hợp đồng ${form.contractNumber.trim() ? form.contractNumber.trim().toUpperCase() : '(số tự sinh)'}${form.contractTo ? ` đến ${formatDate(form.contractTo)}` : ''}${form.contractSigned ? '' : ' — chưa ký'}`);
    if (needAmendment && base.contractNumber) parts.push(`ký phụ lục ${ctx.nextAmendmentNumber ?? ''} của HĐ ${base.contractNumber}`);
    if (form.compOn && compChanged) {
      const salary = form.comp.baseSalary ?? 0;
      parts.push(base.baseSalary != null ? `lương ${formatMoney(base.baseSalary)} → ${formatMoney(salary)}` : `lương ${formatMoney(salary)}`);
      const computed = computeDraft(form.comp, payComponents);
      const allowances = computed.items.filter((a) => a.amount > 0);
      if (allowances.length) parts.push(`phụ cấp ${allowances.map((a) => `${shortAllowanceName(a.type?.code === 'PC_KHAC' || !a.type ? a.name : a.type.name)} ${formatMoney(a.amount)}`).join(', ')}`);
      const insurance = form.comp.insuranceOverride ?? computed.insuranceSalary;
      if (insurance !== (base.insuranceSalary ?? null)) parts.push(`lương đóng BHXH ${formatMoney(insurance)}${form.comp.insuranceOverride != null ? ' (HR sửa)' : ''}`);
    }
    return parts.length ? `Từ ${formatDate(form.date)}, ${ctx.fullName}: ${parts.join('; ')}.` : '';
  }, [type, ctx, form, rows, needContract, needAmendment, compChanged, base]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- Lưu
  const buildRequest = (): CreateHrActionRequest => {
    const changes: HrActionChanges = {};
    if (needs('unit')) changes.orgUnitId = form.unitId || null;
    if (needs('position')) changes.orgUnitPositionId = form.positionId || null;
    if (needs('job')) changes.jobId = form.jobId || null;
    if (needs('grade')) changes.gradeId = form.gradeId || null;
    if (needs('branch')) changes.branchId = form.branchId || null;
    if (needs('manager') && (sa === 'CHANGE_MANAGER' || form.managerTouched)) changes.reportingManagerEmployeeId = form.managerId || null;
    if (positionFull) changes.overQuotaReason = form.overQuotaReason.trim();
    if (needs('endAssignment')) changes.endAssignmentId = form.endAssignmentId || null;
    if (form.compOn) changes.compensation = draftToPayload(form.comp, payComponents);
    if (needContract)
      changes.contract = { contractNumber: form.contractNumber.trim(), contractType: form.contractType || 'FIXED_TERM', effectiveTo: form.contractTo || null, isSigned: form.contractSigned };
    changes.includeAmendment = mode === 'Optional' && form.includeAmendment;
    return {
      decisionTypeId: type!.id,
      employmentId: ctx?.employmentId,
      effectiveDate: form.date,
      decisionNumber: type?.decisionNumberMode === 'Optional' || type?.decisionNumberMode === 'Required' || correction ? form.decisionNumber.trim() || null : null,
      notes: form.notes.trim() || null,
      changes,
    };
  };

  const validationError = (() => {
    if (!type) return null;
    if (!form.date) return 'Hãy chọn ngày hiệu lực.';
    if (needs('position') && !form.positionId) return 'Hãy chọn chức vụ.';
    // Các loại đổi phân công chính: phải có ít nhất một ô khác hiện tại (kèm lương cũng tính là có thay đổi)
    if (PRIMARY_CHANGES.includes(sa) && !rows.some((r) => needs(r.key) && r.changed) && !(form.compOn && compChanged)) return 'Chưa có thông tin nào thay đổi.';
    if (sa === 'CHANGE_COMPENSATION' && !compChanged) return 'Lương / phụ cấp mới đang giống hiện tại.';
    if (sa === 'CHANGE_MANAGER' && !form.managerId) return 'Hãy chọn quản lý trực tiếp mới.';
    if (sa === 'END_CONCURRENT' && !form.endAssignmentId) return 'Hãy chọn chức vụ kiêm nhiệm cần thôi.';
    if (gradeNeedsRepick) return 'Đơn vị mới dùng thang cấp bậc khác — hãy chọn lại cấp bậc.';
    if (positionFull && !form.overQuotaReason.trim()) return 'Chức vụ đã đủ định biên — hãy ghi lý do.';
    if (type.decisionNumberMode === 'Required' && !form.decisionNumber.trim()) return 'Hãy nhập số quyết định.';
    if (form.compOn) {
      const compError = draftError(form.comp, payComponents);
      if (compError) return compError;
    }
    if (needContract && !form.contractType) return 'Hãy chọn loại hợp đồng mới.';
    if (needContract && form.contractTo && form.contractTo < form.date) return 'Ngày hết hạn hợp đồng phải sau ngày hiệu lực.';
    if (needAmendment && !base.contractNumber) return 'Chưa có hợp đồng đang hiệu lực để lập phụ lục.';
    if (correction && !form.reason.trim()) return 'Hãy ghi lý do đính chính.';
    return null;
  })();

  const save = useMutation({
    mutationFn: async () => {
      const body = buildRequest();
      return correction ? hrActionService.correct(correction.id, { ...body, reason: form.reason.trim() }) : hrActionService.create(employeeId, body);
    },
    onSuccess: (res) => {
      toast.success(res.status === 'Submitted' ? 'Đã gửi duyệt. Hồ sơ chỉ thay đổi khi quyết định được duyệt.' : 'Đã ghi nhận thay đổi.');
      (res.warnings ?? []).forEach((w) => toast.warning(w, { duration: 8000 }));
      invalidateEmployeeViews(queryClient, employeeId);
      onClose();
    },
    onError: (err: any) => {
      setServerError(err?.message || 'Không lưu được thay đổi.');
      toast.error(err?.message || 'Không lưu được thay đổi.');
    },
  });

  // ---------------------------------------------------------------- Giao diện
  const quickTypes = ctx?.decisionTypes.filter((t) => t.isQuickAction) ?? [];
  const otherTypes = ctx?.decisionTypes.filter((t) => !t.isQuickAction) ?? [];
  const pending = ctx?.pendingAction;
  const submitLabel = correction ? 'Lưu đính chính' : type?.approvalMode === 'RequiresApproval' ? 'Gửi duyệt' : 'Lưu';

  const typeButton = (t: DecisionTypeOption) => {
    const isTerminate = t.systemAction === 'TERMINATE';
    // FLOW-04: màn gọi không truyền onTerminate thì thẻ "Nghỉ việc" bị khóa kèm giải thích — không bao giờ bấm mà không có gì xảy ra.
    const terminateUnavailable = isTerminate && !onTerminate;
    const blockedByPending = Boolean(pending) && !isTerminate;
    const disabled = terminateUnavailable || blockedByPending;
    const disabledReason = terminateUnavailable
      ? 'Nghỉ việc được ghi nhận ở màn Nghỉ việc riêng (có bàn giao). Mở hồ sơ nhân sự hoặc phân hệ Nghỉ việc để thực hiện.'
      : blockedByPending
        ? 'Đang có thay đổi chờ duyệt — hãy duyệt hoặc rút lại trước.'
        : undefined;
    return (
      <button
        key={t.id}
        type="button"
        disabled={disabled}
        title={disabledReason}
        onClick={() => {
          if (isTerminate) {
            if (!onTerminate) return;
            onClose();
            onTerminate();
            return;
          }
          startType(t);
        }}
        className="flex min-h-[72px] items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-blue-400 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-blue-950/40"
      >
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${isTerminate ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40' : 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'}`}>
          <DecisionIcon name={t.icon} />
        </span>
        <span className="min-w-0">
          <span className="block font-semibold text-slate-900 dark:text-slate-100">{t.name}</span>
          <span className="block text-xs text-slate-500">
            {isTerminate
              ? terminateUnavailable
                ? 'Thực hiện ở màn Nghỉ việc'
                : 'Mở màn nghỉ việc'
              : [t.approvalMode === 'RequiresApproval' ? 'Cần duyệt' : 'Áp dụng ngay', t.legalDocumentMode === 'Amendment' ? 'kèm phụ lục' : t.legalDocumentMode === 'NewContract' ? 'kèm HĐ mới' : null]
                  .filter(Boolean).join(' · ')}
          </span>
        </span>
      </button>
    );
  };

  const editor = (key: FieldKey) => {
    switch (key) {
      case 'unit':
        return (
          <OrgUnitTreeSelect id="rc-unit" legalEntityId={ctx?.legalEntityId} value={form.unitId || null} modal
            onChange={(id, node) => set({ unitId: id || '', unitName: node?.name ?? '', positionId: '', overQuotaReason: '', managerTouched: false })} />
        );
      case 'position':
        return (
          <CustomSelect
            options={positions.filter((p) => p.isActive).map((p) => ({
              value: p.id, label: p.name,
              sublabel: p.headcountQuota == null ? p.positionTypeName : `${p.positionTypeName} · ${p.occupiedCount}/${p.headcountQuota}${p.occupiedCount >= p.headcountQuota ? ' · đã đủ' : ''}`,
            }))}
            value={form.positionId}
            onChange={(v) => {
              const p = positions.find((x) => x.id === v);
              set({ positionId: String(v || ''), managerTouched: false, overQuotaReason: '', jobId: p?.defaultJobId ?? form.jobId });
            }}
            placeholder={form.unitId ? '-- Chọn chức vụ --' : '— Chọn đơn vị trước —'}
            disabled={!form.unitId}
            searchable={positions.length > 6}
            size="md"
          />
        );
      case 'job':
        return (
          <CustomSelect options={jobs.map((j) => ({ value: j.id, label: j.name }))} value={form.jobId}
            onChange={(v) => set({ jobId: String(v || '') })} placeholder="-- Chọn chức danh --" searchable={jobs.length > 6} size="md" />
        );
      case 'grade':
        return (
          <div>
            <CustomSelect options={allowedGrades.map((g) => ({ value: g.id, label: g.name }))} value={allowedGrades.some((g) => g.id === form.gradeId) ? form.gradeId : ''}
              onChange={(v) => set({ gradeId: String(v || '') })} placeholder={gradeScale ? '-- Chọn bậc --' : 'Đơn vị chưa có thang bậc'} disabled={!gradeScale} size="md" />
            {gradeNeedsRepick && <p className="mt-1 text-xs font-medium text-amber-700">Thang "{gradeScale?.name}" khác thang cũ — hãy chọn lại bậc.</p>}
          </div>
        );
      case 'branch':
        return (
          <CustomSelect options={branches.map((b) => ({ value: b.id, label: b.name }))} value={form.branchId}
            onChange={(v) => set({ branchId: String(v || '') })} placeholder="-- Chọn nơi làm việc --" searchable size="md" />
        );
      case 'manager':
        return (
          <div>
            <CustomSelect
              options={employees.filter((e) => e.id !== employeeId).map((e) => ({ value: e.id, label: `${e.fullName} (${e.employeeCode})`, sublabel: e.jobTitle }))}
              value={effectiveManagerId}
              onChange={(v) => set({ managerId: String(v || ''), managerTouched: true })}
              placeholder="-- Chưa có --" searchable size="md" />
            {positionChanged && !form.managerTouched && suggested?.reportsToPositionName && (
              <p className="mt-1 text-xs text-slate-500">Tự gợi ý theo chức vụ cấp trên: {suggested.reportsToPositionName}{suggested.fullName ? '' : ' (chưa có người giữ)'}</p>
            )}
          </div>
        );
      case 'endAssignment':
        return (
          <CustomSelect
            options={(ctx?.concurrentAssignments ?? []).map((a) => ({ value: a.assignmentId, label: a.positionName, sublabel: `${a.orgUnitName} · từ ${formatDate(a.effectiveFrom)}` }))}
            value={form.endAssignmentId} onChange={(v) => set({ endAssignmentId: String(v || '') })}
            placeholder={ctx?.concurrentAssignments.length ? '-- Chọn chức vụ kiêm nhiệm --' : 'Không có chức vụ kiêm nhiệm'} size="md" />
        );
    }
  };

  const isDirty = Boolean(type && (summary || form.notes.trim() || form.reason.trim() || form.overQuotaReason.trim()));

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      isDirty={isDirty}
      title={correction ? 'Đính chính thay đổi' : ctx ? `Thay đổi gì cho ${ctx.fullName.toUpperCase()}?` : 'Ghi nhận thay đổi'}
      subtitle={ctx ? `${ctx.employeeCode} · ${base.positionName ?? ''} · ${base.orgUnitName ?? ''}` : undefined}
      footer={
        type ? (
          <div className="w-full space-y-3">
            {summary && (
              <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:text-blue-100 dark:ring-blue-900" aria-live="polite">
                {summary}
              </p>
            )}
            {(serverError || validationError) && (
              <p className="flex items-start gap-1.5 text-sm text-rose-700 dark:text-rose-300" role="alert">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {serverError ?? validationError}
              </p>
            )}
            <div className="flex items-center justify-end gap-3">
              <Button variant="outline" onClick={onClose} disabled={save.isPending}>Hủy</Button>
              <Button onClick={() => save.mutate()} isLoading={save.isPending} disabled={Boolean(validationError)}>{submitLabel}</Button>
            </div>
          </div>
        ) : undefined
      }
    >
      {ctxIsError && !ctx ? (
        // 403 khi nhân sự ngoài phạm vi pháp nhân / lỗi mạng — không để drawer quay skeleton mãi.
        <QueryErrorState error={ctxError} onRetry={() => refetchCtx()} title="Không tải được thông tin để ghi nhận thay đổi" />
      ) : isLoading || !ctx ? (
        <BlockSkeleton blocks={3} />
      ) : !type ? (
        // ======================================================== Bước A: chọn loại thay đổi
        <div className="space-y-4">
          {pending && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              Đang có thay đổi chờ duyệt: <strong>{pending.title}</strong> (hiệu lực {formatDate(pending.effectiveDate)}). Hãy duyệt hoặc rút lại trước khi ghi nhận thay đổi mới.
            </div>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{quickTypes.map(typeButton)}</div>
          {otherTypes.length > 0 && (
            <div>
              <Button variant="ghost" size="sm" onClick={() => setShowAll((v) => !v)}>{showAll ? 'Ẩn loại khác' : `⋯ Loại khác (${otherTypes.length})`}</Button>
              {showAll && <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">{otherTypes.map(typeButton)}</div>}
            </div>
          )}
        </div>
      ) : (
        // ======================================================== Bước B: hiện tại / mới
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {!correction && (
              <Button variant="ghost" size="sm" onClick={() => setTypeId(null)}><ArrowLeft className="mr-1 h-4 w-4" /> Đổi loại</Button>
            )}
            <span className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <DecisionIcon name={type.icon} /> {type.name}
            </span>
            <StatusBadge status={type.approvalMode} label={APPROVAL_LABELS[type.approvalMode]} tone={type.approvalMode === 'RequiresApproval' ? 'warning' : 'success'} size="sm" />
          </div>

          {fields.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
              <div className="hidden grid-cols-[140px_minmax(0,1fr)_minmax(0,1.3fr)] gap-3 bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 sm:grid">
                <span /> <span>Hiện tại</span> <span>Mới</span>
              </div>
              {rows.filter((r) => needs(r.key)).map((r) => (
                <div key={r.key} className={`grid grid-cols-1 gap-1 border-t border-slate-100 px-3 py-2.5 sm:grid-cols-[140px_minmax(0,1fr)_minmax(0,1.3fr)] sm:items-center sm:gap-3 dark:border-slate-800 ${r.changed ? 'bg-amber-50/60 dark:bg-amber-950/20' : ''}`}>
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{r.label}{r.changed && <span className="ml-1 text-amber-600" aria-label="đã đổi">●</span>}</span>
                  <span className="text-sm text-slate-600 dark:text-slate-300">{r.current || '—'}</span>
                  <div>{editor(r.key)}</div>
                </div>
              ))}
              {needs('endAssignment') && (
                <div className="grid grid-cols-1 gap-1 border-t border-slate-100 px-3 py-2.5 sm:grid-cols-[140px_minmax(0,1fr)] sm:items-center sm:gap-3 dark:border-slate-800">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Thôi kiêm nhiệm</span>
                  {editor('endAssignment')}
                </div>
              )}
            </div>
          )}

          {positionFull && selectedPosition && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
              <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
                "{selectedPosition.name}" đã đủ định biên ({selectedPosition.occupiedCount}/{selectedPosition.headcountQuota}). Vẫn ghi nhận được nhưng cần lý do.
              </p>
              <Input id="rc-over-quota" className="mt-2" placeholder="VD: Tăng cường mùa tuyển sinh, đã được Giám đốc đồng ý" value={form.overQuotaReason}
                onChange={(e) => set({ overQuotaReason: e.target.value })} aria-label="Lý do vượt định biên" />
            </div>
          )}

          <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            <DatePicker id="rc-date" label="Ngày hiệu lực" required value={form.date} minDate={correction ? undefined : ctx.minEffectiveDate ?? undefined}
              onChange={(v) => set({ date: v })} size="md"
              helperText={type.allowBackdateDays != null ? `Ghi lùi tối đa ${type.allowBackdateDays} ngày (quá hạn cần quyền đính chính).` : undefined} />
            {type.decisionNumberMode === 'Auto' && !correction ? (
              <Input id="rc-number" label="Số quyết định" value={type.nextDecisionNumber ?? ''} disabled readOnly
                helperText={type.approvalMode === 'RequiresApproval' ? 'Tự sinh khi quyết định được duyệt (số dự kiến).' : 'Tự sinh khi lưu (số dự kiến).'} />
            ) : type.decisionNumberMode !== 'Hidden' || correction ? (
              <Input id="rc-number" label={`Số quyết định${type.decisionNumberMode === 'Required' ? ' *' : ' (không bắt buộc)'}`} value={form.decisionNumber}
                placeholder="VD: 45/2026/QĐ-SHD" onChange={(e) => set({ decisionNumber: e.target.value })} />
            ) : null}
          </div>

          {/* Lương / phụ cấp */}
          {(sa === 'CHANGE_COMPENSATION' || form.compOn) && ctx.canViewCompensation ? (
            <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <p className="font-medium text-slate-800 dark:text-slate-100">Lương / phụ cấp</p>
                {sa !== 'CHANGE_COMPENSATION' && <Button variant="ghost" size="sm" onClick={() => set({ compOn: false })}>Bỏ thay đổi lương</Button>}
              </div>
              <div className="mt-2">
                <CompensationEditor legalEntityId={ctx.legalEntityId} value={form.comp} onChange={(comp) => set({ comp })} current={base}
                  authorityLevel={authorityLevel} idPrefix="rc-comp" />
              </div>
            </div>
          ) : sa !== 'CHANGE_COMPENSATION' && sa !== 'END_CONCURRENT' && ctx.canViewCompensation ? (
            <Can permission="hrm.compensation.manage">
              <Button variant="outline" size="sm" onClick={() => set({ compOn: true })}><Plus className="mr-1 h-4 w-4" /> Thay đổi lương / phụ cấp kèm theo</Button>
            </Can>
          ) : null}

          {/* Văn bản pháp lý đi kèm */}
          {mode === 'Optional' && !compForcesAmendment && (
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <Switch aria-label="Kèm phụ lục hợp đồng" checked={form.includeAmendment} onCheckedChange={(c) => set({ includeAmendment: c })} /> Kèm phụ lục hợp đồng
            </label>
          )}
          {needAmendment && (
            <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3 text-sm dark:border-violet-900 dark:bg-violet-950/20">
              <p className="font-medium text-violet-900 dark:text-violet-200">
                Phụ lục hợp đồng {mode === 'Amendment' ? '(bắt buộc theo cấu hình)' : compForcesAmendment ? '(do có thay đổi lương — DEC-EMP-04)' : ''}
              </p>
              {base.contractNumber ? (
                <p className="mt-1 text-violet-900 dark:text-violet-200">Thuộc HĐ <strong>{base.contractNumber}</strong> · Số PL <strong>{ctx.nextAmendmentNumber}</strong> (tự sinh) · Ngày ký = ngày hiệu lực</p>
              ) : (
                <p className="mt-1 text-rose-700">Chưa có hợp đồng đang hiệu lực để lập phụ lục. Hãy "Ký tiếp hợp đồng" trước.</p>
              )}
            </div>
          )}
          {needContract && (
            <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3 dark:border-violet-900 dark:bg-violet-950/20">
              <p className="text-sm font-medium text-violet-900 dark:text-violet-200">Hợp đồng mới {base.contractNumber ? `(thay HĐ ${base.contractNumber})` : ''}</p>
              <div className={`mt-2 ${FORM_GRID} grid-cols-1 sm:grid-cols-3`}>
                <Input id="rc-contract-number" label="Số hợp đồng" className="uppercase" value={form.contractNumber} placeholder="Tự sinh khi lưu"
                  onChange={(e) => set({ contractNumber: e.target.value })} helperText="Bỏ trống = theo mẫu đánh số của loại HĐ" />
                <div>
                  <CustomSelect id="rc-contract-type" label="Loại hợp đồng" options={contractTypes.filter((c) => !c.isProbation).map((c) => ({ value: c.code, label: c.name }))} value={form.contractType}
                    onChange={(v) => {
                      const code = String(v || '');
                      const picked = contractTypes.find((c) => c.code === code);
                      set({ contractType: code, contractTo: picked && !picked.hasFixedTerm ? '' : form.contractTo });
                    }} placeholder="-- Chọn loại HĐ --" size="md" />
                </div>
                <DatePicker id="rc-contract-to" label="Đến ngày (nếu có thời hạn)" value={form.contractTo} onChange={(v) => set({ contractTo: v })} size="md"
                  disabled={selectedContractType ? !selectedContractType.hasFixedTerm : false} />
              </div>
              {contractTermWarning && (
                <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {contractTermWarning}</p>
              )}
              <label className="mt-3 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <Switch aria-label="Hợp đồng đã ký" checked={form.contractSigned} onCheckedChange={(c) => set({ contractSigned: c })} /> Đã ký
                <span className="text-xs text-slate-500">— tắt nếu HĐ in ra chờ ký; đánh dấu đã ký sau ở tab Pháp lý.</span>
              </label>
            </div>
          )}

          <Textarea id="rc-notes" label="Ghi chú" rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
          {correction && (
            <Textarea id="rc-reason" label="Lý do đính chính *" rows={2} value={form.reason} placeholder="VD: Quyết định ghi Bậc 3, nhập nhầm Bậc 2"
              onChange={(e) => set({ reason: e.target.value })} />
          )}
        </div>
      )}
    </SideDrawer>
  );
};
