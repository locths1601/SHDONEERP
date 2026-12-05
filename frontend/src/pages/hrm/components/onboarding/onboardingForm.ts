/**
 * Tiếp nhận nhân sự (HRM-EMP-001 mục 9.3, UX-02): dữ liệu form, giá trị mặc định, kiểm tra lỗi,
 * dựng request gửi backend và đọc bản nháp. Không phụ thuộc React để test được.
 */
import type { DuplicateResolutionState } from '@/features/party-duplicates';
import {
  computeDraft, draftError, draftToPayload, emptyDraft, type CompensationDraft,
} from '@/features/hrm-legal/components/CompensationEditor';
import type { PayComponentItem } from '@/features/hrm-legal/api';
import type {
  CreateEmployeeAddressRequest, EmployeeRoleType, EmployeeStatus, EmploymentType,
  OnboardDependentRequest, OnboardEducationRequest, OnboardEmployeeRequest, OnboardLegalIdentifiersRequest,
} from '@/types/employee';

// ------------------------------------------------------------------ Ngày (theo giờ máy, không theo UTC)

const pad = (n: number) => String(n).padStart(2, '0');
export const toIsoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => toIsoDate(new Date());
const fromIso = (iso: string) => new Date(`${iso}T00:00:00`);

/** Loại HĐ trong danh mục (S3) — chỉ các trường cần để tính ngày hết hạn. */
export interface ContractTypeInfo {
  code: string;
  name: string;
  isProbation?: boolean;
  hasFixedTerm?: boolean;
  minMonths?: number | null;
  maxProbationDays?: number | null;
}

/** Ngày hết hạn gợi ý: thử việc theo số ngày tối đa, xác định thời hạn theo số tháng tối thiểu, không thời hạn = trống. */
export function contractEndDate(type: ContractTypeInfo | undefined, effectiveFrom: string): string {
  if (!type || !effectiveFrom) return '';
  const end = fromIso(effectiveFrom);
  if (type.isProbation) {
    end.setDate(end.getDate() + (type.maxProbationDays ?? 60) - 1);
  } else if (type.hasFixedTerm === false) {
    return '';
  } else {
    end.setMonth(end.getMonth() + (type.minMonths ?? 12));
    end.setDate(end.getDate() - 1);
  }
  return toIsoDate(end);
}

// ------------------------------------------------------------------ Dữ liệu form

export type DependentRelationship = 'FATHER' | 'MOTHER' | 'SPOUSE' | 'CHILD' | 'SIBLING' | 'OTHER';
export type OnboardingEducationLevel = 'HIGH_SCHOOL' | 'VOCATIONAL' | 'COLLEGE' | 'BACHELOR' | 'MASTER' | 'DOCTOR' | 'CERTIFICATE';

export interface OnboardDependentDraft {
  fullName: string;
  relationship: DependentRelationship;
  dateOfBirth: string;
  citizenId: string;
  phoneNumber: string;
  isTaxDependent: boolean;
  taxDependentFrom: string;
  taxDependentTo: string;
  notes: string;
}

export interface OnboardEducationDraft {
  level: OnboardingEducationLevel;
  title: string;
  major: string;
  school: string;
  graduationYear: string;
  classification: string;
  isHighest: boolean;
  notes: string;
}

export const emptyDependentDraft = (): OnboardDependentDraft => ({
  fullName: '', relationship: 'CHILD', dateOfBirth: '', citizenId: '', phoneNumber: '',
  isTaxDependent: false, taxDependentFrom: '', taxDependentTo: '', notes: '',
});

export const emptyEducationDraft = (isHighest = false): OnboardEducationDraft => ({
  level: 'BACHELOR', title: '', major: '', school: '', graduationYear: '', classification: '', isHighest, notes: '',
});

export interface PersonalForm {
  /** Chỉ nhập tay khi chưa cấu hình công thức mã hoặc công thức cho sửa (DEC-EMP-01). */
  employeeCode: string;
  lastName: string;
  firstName: string;
  citizenId: string;
  citizenIdIssueDate: string;
  citizenIdIssuingAuthority: string;
  dateOfBirth: string;
  gender: 'Male' | 'Female' | 'Other';
  nationality: string;
  religionItemId: string;
  maritalStatusItemId: string;
  phoneNumber: string;
  email: string;
  permanentProvinceUnitId: string;
  permanentWardUnitId: string;
  permanentAddress: string;
  includeSecondaryAddress: boolean;
  secondaryAddressType: 'CurrentContact' | 'TemporaryResidence';
  secondaryProvinceUnitId: string;
  secondaryWardUnitId: string;
  secondaryAddress: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyRelationship: string;
  emergencyAddress: string;
  dependents: OnboardDependentDraft[];
  educations: OnboardEducationDraft[];
}

export interface WorkForm {
  legalEntityId: string;
  branchId: string;
  orgUnitId: string;
  /** Tên đơn vị — backend cần khi chưa có chức vụ danh mục. */
  department: string;
  orgUnitPositionId: string;
  jobId: string;
  jobTitle: string;
  gradeId: string;
  overQuotaReason: string;
  employeeRoleType: EmployeeRoleType;
  employmentType: EmploymentType;
  directManagerEmployeeId: string;
  joinedDate: string;
  status: EmployeeStatus;
  workEmail: string;
  workPhone: string;
  taxCode: string;
  socialInsuranceNumber: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
}

export interface ContractForm {
  include: boolean;
  /** Để trống = hệ thống tự cấp số theo mẫu của loại HĐ (DEC-E3-CONTRACT-NUMBER). */
  contractNumber: string;
  contractType: string;
  signDate: string;
  effectiveFrom: string;
  effectiveTo: string;
  signerRepresentativeName: string;
  notes: string;
}

export interface PayForm {
  include: boolean;
  packageName: string;
  effectiveFrom: string;
  changeReason: string;
  draft: CompensationDraft;
}

export interface SalesForm {
  isSalesman: boolean;
  maxActiveLeads: number;
  isAutoLeadAssigned: boolean;
  notes: string;
}

export interface OnboardingForm {
  personal: PersonalForm;
  work: WorkForm;
  contract: ContractForm;
  pay: PayForm;
  sales: SalesForm;
}

export type FormPart = keyof OnboardingForm;

/** Người đã có trong hệ thống được chọn từ kết quả trùng (mục 3.2). */
export interface SelectedExistingPerson {
  mode: 'existing' | 'rehire';
  partyId: string;
  fullName: string;
  groupLabel: string;
  employeeId?: string | null;
  employeeCode?: string | null;
}

export const DEFAULT_PROBATION_TYPE = 'PROBATION';

export function initialForm(today = todayIso()): OnboardingForm {
  return {
    personal: {
      employeeCode: '', lastName: '', firstName: '', citizenId: '', citizenIdIssueDate: '', citizenIdIssuingAuthority: '',
      dateOfBirth: '', gender: 'Male', nationality: 'Việt Nam', religionItemId: '', maritalStatusItemId: '', phoneNumber: '', email: '',
      permanentProvinceUnitId: '', permanentWardUnitId: '', permanentAddress: '',
      includeSecondaryAddress: false, secondaryAddressType: 'CurrentContact', secondaryProvinceUnitId: '', secondaryWardUnitId: '', secondaryAddress: '',
      emergencyContactName: '', emergencyContactPhone: '', emergencyRelationship: '', emergencyAddress: '',
      dependents: [],
      educations: [],
    },
    work: {
      legalEntityId: '', branchId: '', orgUnitId: '', department: '', orgUnitPositionId: '', jobId: '', jobTitle: '',
      gradeId: '', overQuotaReason: '', employeeRoleType: 'Salesman', employmentType: 'PERMANENT',
      directManagerEmployeeId: '', joinedDate: today, status: 'Probation',
      workEmail: '', workPhone: '',
      taxCode: '', socialInsuranceNumber: '', bankName: '', bankAccountNumber: '', bankAccountHolder: '',
    },
    contract: {
      include: true, contractNumber: '', contractType: DEFAULT_PROBATION_TYPE, signDate: today, effectiveFrom: today,
      effectiveTo: contractEndDate({ code: DEFAULT_PROBATION_TYPE, name: '', isProbation: true, maxProbationDays: 60 }, today),
      signerRepresentativeName: '', notes: '',
    },
    pay: { include: true, packageName: 'Gói thu nhập khi tiếp nhận', effectiveFrom: today, changeReason: 'Thỏa thuận khi tiếp nhận', draft: emptyDraft() },
    sales: { isSalesman: true, maxActiveLeads: 50, isAutoLeadAssigned: true, notes: '' },
  };
}

/**
 * Thử việc ↔ chính thức đi cùng loại HĐ: chọn HĐ thử việc thì trạng thái sang "Thử việc".
 * Không tự ghi đè Hình thức làm việc (vì thử việc đi theo loại hợp đồng theo DEC-ORG-11 / `/hrm/setup`).
 */
export function syncStatusWithContract(work: WorkForm, type: ContractTypeInfo | undefined): WorkForm {
  if (!type) return work;
  if (type.isProbation) return { ...work, status: 'Probation' };
  return {
    ...work,
    status: work.status === 'Probation' ? 'Active' : work.status,
    employmentType: work.employmentType === 'Probation' ? 'PERMANENT' : work.employmentType,
  };
}

// ------------------------------------------------------------------ Kiểm tra lỗi

export const PHONE_PATTERN = /^\+?[0-9 .\-()]{8,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_PATTERN = /^[A-Za-z0-9\-_.]+$/;
/** Cùng quy tắc với thẻ Lý lịch: CCCD 12 số hoặc CMND cũ 9 số. */
export const CITIZEN_ID_PATTERN = /^(\d{9}|\d{12})$/;

/** Khóa lỗi dạng "phần.ô", vd. `personal.phoneNumber`. */
export type FieldErrors = Record<string, string>;

export interface ValidationContext {
  /** Chưa có công thức mã → bắt buộc nhập mã. */
  codeRequired: boolean;
  /** Kết quả trùng chưa xử lý (null = không chặn). */
  duplicateBlockedMessage: string | null;
  positionIsFull: boolean;
  payComponents: PayComponentItem[];
  today?: string;
}

export function validatePersonal(p: PersonalForm, ctx: ValidationContext): FieldErrors {
  const e: FieldErrors = {};
  const today = ctx.today ?? todayIso();
  const currentYear = Number(today.slice(0, 4)) || new Date().getFullYear();

  if (ctx.codeRequired && !p.employeeCode.trim()) e['personal.employeeCode'] = 'Chưa cấu hình công thức mã — nhập mã nhân viên.';
  else if (p.employeeCode.trim() && !CODE_PATTERN.test(p.employeeCode.trim()))
    e['personal.employeeCode'] = 'Chỉ dùng chữ không dấu, số, dấu - _ .';
  if (!p.lastName.trim()) e['personal.lastName'] = 'Nhập họ đệm.';
  if (!p.firstName.trim()) e['personal.firstName'] = 'Nhập tên.';
  if (!p.phoneNumber.trim()) e['personal.phoneNumber'] = 'Nhập số điện thoại.';
  else if (!PHONE_PATTERN.test(p.phoneNumber.trim())) e['personal.phoneNumber'] = 'Số điện thoại không hợp lệ.';
  if (p.email.trim() && !EMAIL_PATTERN.test(p.email.trim())) e['personal.email'] = 'Email không đúng định dạng.';
  if (p.dateOfBirth && p.dateOfBirth >= today) e['personal.dateOfBirth'] = 'Ngày sinh phải trước hôm nay.';
  if (p.citizenId.trim() && !CITIZEN_ID_PATTERN.test(p.citizenId.trim())) e['personal.citizenId'] = 'CCCD gồm 12 chữ số (CMND cũ 9 số).';
  if (p.citizenId.trim() && p.citizenIdIssueDate) {
    if (p.citizenIdIssueDate > today) e['personal.citizenIdIssueDate'] = 'Ngày cấp không được sau hôm nay.';
    else if (p.dateOfBirth && p.citizenIdIssueDate <= p.dateOfBirth) e['personal.citizenIdIssueDate'] = 'Ngày cấp phải sau ngày sinh.';
  }
  if (p.includeSecondaryAddress && !p.secondaryAddress.trim()) {
    e['personal.secondaryAddress'] = 'Nhập địa chỉ tạm trú / chỗ ở hiện tại (hoặc tắt mục này).';
  }
  const hasName = Boolean(p.emergencyContactName.trim());
  const hasPhone = Boolean(p.emergencyContactPhone.trim());
  if (hasName && !hasPhone) e['personal.emergencyContactPhone'] = 'Nhập số điện thoại người liên hệ.';
  if (!hasName && hasPhone) e['personal.emergencyContactName'] = 'Nhập tên người liên hệ.';
  if (hasPhone && !PHONE_PATTERN.test(p.emergencyContactPhone.trim())) e['personal.emergencyContactPhone'] = 'Số điện thoại không hợp lệ.';

  p.dependents.forEach((d, i) => {
    if (!d.fullName.trim()) e[`personal.dependents.${i}.fullName`] = 'Nhập họ tên người thân.';
    if (d.dateOfBirth && d.dateOfBirth > today) e[`personal.dependents.${i}.dateOfBirth`] = 'Ngày sinh không được sau hôm nay.';
    if (d.citizenId.trim() && !CITIZEN_ID_PATTERN.test(d.citizenId.trim())) e[`personal.dependents.${i}.citizenId`] = 'CCCD gồm 12 chữ số (CMND cũ 9 số).';
    if (d.phoneNumber.trim() && !PHONE_PATTERN.test(d.phoneNumber.trim())) e[`personal.dependents.${i}.phoneNumber`] = 'Số điện thoại không hợp lệ.';
    if (d.isTaxDependent && d.taxDependentFrom && d.taxDependentTo && d.taxDependentTo < d.taxDependentFrom)
      e[`personal.dependents.${i}.taxDependentTo`] = 'Ngày kết thúc giảm trừ phải sau ngày bắt đầu.';
  });

  p.educations.forEach((ed, i) => {
    if (!ed.title.trim() && !ed.major.trim() && !ed.school.trim())
      e[`personal.educations.${i}.title`] = 'Nhập tên bằng / chứng chỉ, chuyên ngành hoặc nơi đào tạo.';
    const yr = ed.graduationYear.trim() ? Number(ed.graduationYear.trim()) : null;
    if (yr != null && (!Number.isInteger(yr) || yr < 1950 || yr > currentYear + 1))
      e[`personal.educations.${i}.graduationYear`] = 'Năm tốt nghiệp không hợp lệ.';
  });

  if (ctx.duplicateBlockedMessage) e['personal.duplicates'] = ctx.duplicateBlockedMessage;
  return e;
}

export function validateScreen2(f: OnboardingForm, ctx: ValidationContext): FieldErrors {
  const e: FieldErrors = {};
  const { work, contract, pay, sales } = f;
  if (!work.legalEntityId) e['work.legalEntityId'] = 'Chọn pháp nhân.';
  if (!work.orgUnitId) e['work.orgUnitId'] = 'Chọn đơn vị làm việc.';
  if (work.orgUnitId && !work.orgUnitPositionId) e['work.orgUnitPositionId'] = 'Chọn chức vụ trong đơn vị.';
  if (ctx.positionIsFull && !work.overQuotaReason.trim()) e['work.overQuotaReason'] = 'Chức vụ đã đủ định biên — ghi lý do.';
  if (!work.status) e['work.status'] = 'Chọn trạng thái nhân sự.';
  if (!work.employmentType) e['work.employmentType'] = 'Chọn hình thức làm việc.';
  if (!work.joinedDate) e['work.joinedDate'] = 'Nhập ngày bắt đầu làm việc.';
  if (work.workEmail.trim() && !EMAIL_PATTERN.test(work.workEmail.trim())) e['work.workEmail'] = 'Email công việc không đúng định dạng.';
  if (work.workPhone.trim() && !PHONE_PATTERN.test(work.workPhone.trim())) e['work.workPhone'] = 'SĐT công việc không hợp lệ.';

  if (contract.include) {
    if (!contract.contractType) e['contract.contractType'] = 'Chọn loại hợp đồng.';
    if (!contract.signDate) e['contract.signDate'] = 'Nhập ngày ký.';
    if (!contract.effectiveFrom) e['contract.effectiveFrom'] = 'Nhập ngày có hiệu lực.';
    else if (contract.effectiveTo && contract.effectiveTo < contract.effectiveFrom)
      e['contract.effectiveTo'] = 'Ngày hết hạn phải sau ngày hiệu lực.';
  }

  if (pay.include) {
    if (!pay.packageName.trim()) e['pay.packageName'] = 'Nhập tên gói thu nhập.';
    if (!pay.effectiveFrom) e['pay.effectiveFrom'] = 'Nhập ngày áp dụng.';
    const err = draftError(pay.draft, ctx.payComponents);
    if (err) e['pay.draft'] = err;
  }

  if (sales.isSalesman && (!Number.isInteger(sales.maxActiveLeads) || sales.maxActiveLeads < 0 || sales.maxActiveLeads > 500))
    e['sales.maxActiveLeads'] = 'Nhập số từ 0 đến 500.';
  return e;
}

/** Thứ tự các phần trên màn 2 — để cuộn tới phần có lỗi đầu tiên. */
export const SCREEN2_PARTS: FormPart[] = ['work', 'contract', 'pay', 'sales'];
export const firstErrorPart = (errors: FieldErrors): FormPart | null => {
  const parts = new Set(Object.keys(errors).map((k) => k.split('.')[0] as FormPart));
  return (['personal', ...SCREEN2_PARTS] as FormPart[]).find((p) => parts.has(p)) ?? null;
};

// ------------------------------------------------------------------ Dựng request gửi backend

export interface BuildContext {
  selectedPerson: SelectedExistingPerson | null;
  dupState: DuplicateResolutionState;
  /** Mã do hệ thống cấp (không cho sửa) → không gửi mã. */
  codeIsGenerated: boolean;
  positionIsFull: boolean;
  payComponents: PayComponentItem[];
  canEditPii?: boolean;
}

const opt = (s: string) => s.trim() || undefined;

export function buildOnboardRequest(f: OnboardingForm, ctx: BuildContext): OnboardEmployeeRequest {
  const { personal: p, work: w, contract: c, pay, sales } = f;
  const rehire = ctx.selectedPerson?.mode === 'rehire';
  const hasCitizenId = Boolean(p.citizenId.trim());
  const canEditPii = ctx.canEditPii !== false;

  const addresses: CreateEmployeeAddressRequest[] = [];
  if (p.permanentAddress.trim()) {
    addresses.push({
      addressType: 'PermanentResidence',
      provinceUnitId: p.permanentProvinceUnitId || undefined,
      wardUnitId: p.permanentWardUnitId || undefined,
      addressLine: p.permanentAddress.trim(),
      isPrimary: true,
    });
  }
  if (p.includeSecondaryAddress && p.secondaryAddress.trim()) {
    addresses.push({
      addressType: p.secondaryAddressType,
      provinceUnitId: p.secondaryProvinceUnitId || undefined,
      wardUnitId: p.secondaryWardUnitId || undefined,
      addressLine: p.secondaryAddress.trim(),
      isPrimary: addresses.length === 0,
    });
  }
  if (p.emergencyContactName.trim() && p.emergencyContactPhone.trim()) {
    addresses.push({
      addressType: 'EmergencyContact',
      addressLine: opt(p.emergencyAddress) ?? opt(p.permanentAddress) ?? '—',
      contactPersonName: p.emergencyContactName.trim(),
      contactPhoneNumber: p.emergencyContactPhone.trim(),
      relationship: opt(p.emergencyRelationship),
      isPrimary: false,
    });
  }

  let legalIdentifiers: OnboardLegalIdentifiersRequest | undefined;
  if (canEditPii && (w.taxCode.trim() || w.socialInsuranceNumber.trim() || w.bankName.trim() || w.bankAccountNumber.trim() || w.bankAccountHolder.trim())) {
    legalIdentifiers = {
      taxCode: opt(w.taxCode),
      socialInsuranceNumber: opt(w.socialInsuranceNumber),
      bankName: opt(w.bankName),
      bankAccountNumber: opt(w.bankAccountNumber),
      bankAccountHolder: opt(w.bankAccountHolder),
    };
  }

  const dependents: OnboardDependentRequest[] = p.dependents.map((d) => ({
    fullName: d.fullName.trim(),
    relationship: d.relationship,
    dateOfBirth: d.dateOfBirth || undefined,
    citizenId: canEditPii ? opt(d.citizenId) : undefined,
    phoneNumber: opt(d.phoneNumber),
    isTaxDependent: d.isTaxDependent,
    taxDependentFrom: d.isTaxDependent ? d.taxDependentFrom || undefined : undefined,
    taxDependentTo: d.isTaxDependent ? d.taxDependentTo || undefined : undefined,
    notes: opt(d.notes),
  }));

  const educations: OnboardEducationRequest[] = p.educations.map((ed) => ({
    level: ed.level,
    title: opt(ed.title),
    major: opt(ed.major),
    school: opt(ed.school),
    graduationYear: ed.graduationYear.trim() ? Number(ed.graduationYear.trim()) : undefined,
    classification: opt(ed.classification),
    isHighest: ed.isHighest,
    notes: opt(ed.notes),
  }));

  let compensation: OnboardEmployeeRequest['compensation'];
  if (pay.include && (pay.draft.baseSalary ?? 0) > 0) {
    const payload = draftToPayload(pay.draft, ctx.payComponents);
    compensation = {
      packageName: pay.packageName.trim(),
      currency: 'VND',
      effectiveFrom: pay.effectiveFrom,
      changeReason: pay.changeReason,
      components: [
        { componentType: 'BaseSalary', componentName: 'Lương cơ bản', amount: payload.baseSalary },
        ...payload.allowances.map((a) => ({
          componentType: 'Allowance', payComponentTypeId: a.payComponentTypeId, componentName: a.name, amount: a.amount, percent: a.percent,
        })),
      ],
      insuranceSalary: payload.insuranceSalary,
      insuranceSalaryReason: payload.insuranceSalaryReason,
    };
  }

  return {
    employee: {
      employeeCode: rehire || ctx.codeIsGenerated ? '' : p.employeeCode.trim().toUpperCase(),
      lastName: p.lastName.trim(),
      firstName: p.firstName.trim(),
      citizenId: opt(p.citizenId),
      citizenIdIssueDate: hasCitizenId ? p.citizenIdIssueDate || undefined : undefined,
      citizenIdIssuingAuthority: hasCitizenId ? opt(p.citizenIdIssuingAuthority) : undefined,
      nationality: opt(p.nationality),
      religionItemId: opt(p.religionItemId),
      maritalStatusItemId: opt(p.maritalStatusItemId),
      dateOfBirth: p.dateOfBirth || undefined,
      gender: p.gender,
      email: opt(p.email),
      phoneNumber: opt(p.phoneNumber),
      legalEntityId: w.legalEntityId,
      branchId: w.branchId || undefined,
      orgUnitId: w.orgUnitId || undefined,
      department: w.department.trim(),
      jobTitle: w.jobTitle.trim(),
      orgUnitPositionId: w.orgUnitPositionId || undefined,
      jobId: w.jobId || undefined,
      gradeId: w.gradeId || undefined,
      overQuotaReason: ctx.positionIsFull ? opt(w.overQuotaReason) : undefined,
      employeeRoleType: w.employeeRoleType,
      employmentType: w.employmentType,
      directManagerEmployeeId: w.directManagerEmployeeId || undefined,
      joinedDate: w.joinedDate || undefined,
      status: w.status,
      isSalesman: sales.isSalesman,
      maxActiveLeads: sales.isSalesman ? Number(sales.maxActiveLeads) : 0,
      isAutoLeadAssigned: sales.isSalesman && sales.isAutoLeadAssigned,
      notes: sales.notes,
    },
    addresses,
    workEmail: opt(w.workEmail),
    workPhone: opt(w.workPhone),
    legalIdentifiers,
    dependents: dependents.length ? dependents : undefined,
    educations: educations.length ? educations : undefined,
    contract: c.include
      ? {
          contractNumber: c.contractNumber.trim(),
          contractType: c.contractType,
          signDate: c.signDate,
          effectiveFrom: c.effectiveFrom,
          effectiveTo: c.effectiveTo || undefined,
          signerRepresentativeName: c.signerRepresentativeName.trim(),
          status: 'Signed',
          notes: c.notes,
        }
      : undefined,
    compensation,
    existingPartyId: ctx.selectedPerson?.mode === 'existing' ? ctx.selectedPerson.partyId : undefined,
    rehireEmployeeId: rehire ? ctx.selectedPerson?.employeeId ?? undefined : undefined,
    duplicateResolution: ctx.dupState.ignoredPartyIds.length
      ? { ignoredPartyIds: ctx.dupState.ignoredPartyIds, reason: opt(ctx.dupState.reason) }
      : undefined,
  };
}

export const grossEstimate = (pay: PayForm, payComponents: PayComponentItem[]) =>
  (pay.draft.baseSalary ?? 0) + computeDraft(pay.draft, payComponents).allowanceTotal;

// ------------------------------------------------------------------ Bản nháp (UX-08)

export interface DraftSnapshot {
  v: 2;
  screen: 1 | 2;
  form: OnboardingForm;
  selectedPerson: SelectedExistingPerson | null;
  dupState: DuplicateResolutionState;
}

export const serializeDraft = (s: Omit<DraftSnapshot, 'v'>) => JSON.stringify({ v: 2, ...s });

/** Đọc bản nháp — nhận cả bản nháp lưu bởi phiên bản màn cũ (v1: personalData, assignmentData, ...). */
export function parseDraft(json: string, base: OnboardingForm = initialForm()): Omit<DraftSnapshot, 'v'> {
  const x = JSON.parse(json || '{}') ?? {};
  const merge = <T extends object>(def: T, v: unknown): T => (v && typeof v === 'object' ? { ...def, ...(v as Partial<T>) } : def);
  let form: OnboardingForm;
  if (x.v === 2 && x.form) {
    const personal = merge(base.personal, x.form.personal);
    personal.dependents = Array.isArray(x.form.personal?.dependents)
      ? x.form.personal.dependents.map((d: unknown) => merge(emptyDependentDraft(), d))
      : [];
    personal.educations = Array.isArray(x.form.personal?.educations)
      ? x.form.personal.educations.map((ed: unknown) => merge(emptyEducationDraft(), ed))
      : [];
    form = {
      personal,
      work: merge(base.work, x.form.work),
      contract: merge(base.contract, x.form.contract),
      pay: { ...merge(base.pay, x.form.pay), draft: merge(base.pay.draft, x.form.pay?.draft) },
      sales: merge(base.sales, x.form.sales),
    };
  } else {
    const { includeContract, ...contract } = x.contractData ?? {};
    const { includeCompensation, ...pay } = x.compensationData ?? {};
    form = {
      personal: merge(base.personal, x.personalData),
      work: merge(base.work, x.assignmentData),
      contract: { ...merge(base.contract, contract), include: includeContract ?? base.contract.include },
      pay: { ...merge(base.pay, pay), include: includeCompensation ?? base.pay.include, draft: merge(base.pay.draft, x.compDraft) },
      sales: merge(base.sales, x.salesData),
    };
  }
  return {
    screen: x.screen === 2 || x.currentStep === 2 ? 2 : 1,
    form,
    selectedPerson: x.selectedPerson ?? null,
    dupState: merge({ ignoredPartyIds: [], reason: '' }, x.dupState),
  };
}

/** Bản nháp đáng lưu khi đã có ít nhất tên, SĐT hoặc CCCD. */
export const isMeaningful = (p: PersonalForm) => Boolean(p.firstName.trim() || p.phoneNumber.trim() || p.citizenId.trim());

/** Tên hiển thị trong menu bản nháp (không lộ CCCD / SĐT). */
export const draftDisplayName = (p: PersonalForm) => `${p.lastName} ${p.firstName}`.trim() || 'Hồ sơ chưa đặt tên';
