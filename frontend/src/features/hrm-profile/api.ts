import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiClient } from '@/lib/apiClient';
import { invalidateEmployeeViews } from '@/features/hrm-actions/api';
import type { DuplicateResolutionState } from '@/features/party-duplicates';
import { hrmDate, hrmDateTime } from '@/lib/hrmFormat';
import { notifyMutationError } from '@/lib/mutationError';

/**
 * HRM-EMP-001 E4 — trang hồ sơ: tab Lý lịch (sửa từng thẻ), lịch sử từng ô, bản nháp tiếp nhận.
 * Khớp backend: api/v1/hrm/employees/{id}/profile, /field-history, /profile/*, api/v1/hrm/onboarding-drafts.
 */

export interface ProfileAddress {
  id: string;
  addressType: AddressType;
  addressTypeLabel: string;
  provinceUnitId?: string | null;
  provinceName?: string | null;
  wardUnitId?: string | null;
  wardName?: string | null;
  addressLine: string;
  contactPersonName?: string | null;
  contactPhoneNumber?: string | null;
  relationship?: string | null;
  isPrimary: boolean;
  updatedAtUtc?: string | null;
}

export type AddressType = 'PermanentResidence' | 'TemporaryResidence' | 'CurrentContact' | 'EmergencyContact';

export interface ProfileDependent {
  id: string;
  fullName: string;
  relationship: FamilyRelationship;
  relationshipLabel: string;
  dateOfBirth?: string | null;
  citizenId?: string | null;
  phoneNumber?: string | null;
  isTaxDependent: boolean;
  taxDependentFrom?: string | null;
  taxDependentTo?: string | null;
  notes?: string | null;
}

export type FamilyRelationship = 'FATHER' | 'MOTHER' | 'SPOUSE' | 'CHILD' | 'SIBLING' | 'OTHER';

export interface ProfileEducation {
  id: string;
  level: EducationLevel;
  levelLabel: string;
  title?: string | null;
  major?: string | null;
  school?: string | null;
  graduationYear?: number | null;
  classification?: string | null;
  isHighest: boolean;
  notes?: string | null;
}

export type EducationLevel = 'HIGH_SCHOOL' | 'VOCATIONAL' | 'COLLEGE' | 'BACHELOR' | 'MASTER' | 'DOCTOR' | 'CERTIFICATE';

export interface FieldHistoryMarker {
  fieldKey: string;
  changeCount: number;
  lastChangedAtUtc: string;
}

export interface EmployeeProfile {
  employeeId: string;
  employeeCode: string;
  legalEntityId: string;
  partyId: string;
  rowVersionBase64: string;
  firstName: string;
  lastName: string;
  fullName: string;
  dateOfBirth?: string | null;
  gender?: string | null;
  nationality?: string | null;
  religionItemId?: string | null;
  religionName?: string | null;
  maritalStatusItemId?: string | null;
  maritalStatusName?: string | null;
  citizenId?: string | null;
  citizenIdIssueDate?: string | null;
  citizenIdIssuingAuthority?: string | null;
  formerCitizenIds: { number: string; issueDate?: string | null; issuingAuthority?: string | null; recordedAtUtc: string }[];
  phoneNumber?: string | null;
  email?: string | null;
  addresses: ProfileAddress[];
  dependents: ProfileDependent[];
  educations: ProfileEducation[];
  isSalesman: boolean;
  maxActiveLeads: number;
  isAutoLeadAssigned: boolean;
  notes?: string | null;
  history: FieldHistoryMarker[];
  canEdit: boolean;
  canViewPii: boolean;
  canEditPii: boolean;
}

export interface FieldChange {
  id: string;
  fieldKey: string;
  fieldLabel: string;
  oldValue?: string | null;
  newValue?: string | null;
  reasonLabel?: string | null;
  reasonNote?: string | null;
  changedByName?: string | null;
  changedAtUtc: string;
}

export type ProfileChangeReason = 'TYPO' | 'NEW_ID' | 'OTHER';

export interface DuplicateResolutionPayload {
  ignoredPartyIds: string[];
  reason?: string;
}

export interface UpdatePersonalPayload {
  firstName: string;
  lastName: string;
  dateOfBirth?: string | null;
  gender?: string | null;
  nationality?: string | null;
  religionItemId?: string | null;
  religionName?: string | null;
  maritalStatusItemId?: string | null;
  maritalStatusName?: string | null;
  citizenId?: string | null;
  citizenIdIssueDate?: string | null;
  citizenIdIssuingAuthority?: string | null;
  reasonCode?: ProfileChangeReason;
  reasonNote?: string;
  duplicateResolution?: DuplicateResolutionPayload;
  rowVersionBase64?: string;
}

export interface SaveAddressPayload {
  addressType: AddressType;
  addressLine: string;
  contactPersonName?: string | null;
  contactPhoneNumber?: string | null;
  relationship?: string | null;
  isPrimary: boolean;
  rowVersionBase64?: string;
}

export interface SaveDependentPayload {
  fullName: string;
  relationship: FamilyRelationship;
  dateOfBirth?: string | null;
  citizenId?: string | null;
  phoneNumber?: string | null;
  isTaxDependent: boolean;
  taxDependentFrom?: string | null;
  taxDependentTo?: string | null;
  notes?: string | null;
  rowVersionBase64?: string;
}

export interface SaveEducationPayload {
  level: EducationLevel;
  title?: string | null;
  major?: string | null;
  school?: string | null;
  graduationYear?: number | null;
  classification?: string | null;
  isHighest: boolean;
  notes?: string | null;
  rowVersionBase64?: string;
}

export interface OnboardingDraftSummary {
  id: string;
  displayName: string;
  legalEntityId?: string | null;
  updatedAtUtc: string;
}

export interface OnboardingDraft extends OnboardingDraftSummary {
  payloadJson: string;
}

const base = (employeeId: string) => `/hrm/employees/${employeeId}`;
const rv = (rowVersion?: string) => (rowVersion ? `?rowVersion=${encodeURIComponent(rowVersion)}` : '');

export const hrmProfileService = {
  get: (employeeId: string) => apiClient.get<EmployeeProfile>(`${base(employeeId)}/profile`),
  history: (employeeId: string, fieldKey?: string) =>
    apiClient.get<FieldChange[]>(`${base(employeeId)}/field-history`, fieldKey ? { fieldKey } : undefined),
  updatePersonal: (employeeId: string, body: UpdatePersonalPayload) => apiClient.put<void>(`${base(employeeId)}/profile/personal`, body),
  updateContact: (employeeId: string, body: { phoneNumber?: string; email?: string; duplicateResolution?: DuplicateResolutionPayload; rowVersionBase64?: string }) =>
    apiClient.put<void>(`${base(employeeId)}/profile/contact`, body),
  updateSales: (employeeId: string, body: { isSalesman: boolean; maxActiveLeads: number; isAutoLeadAssigned: boolean; notes?: string | null; rowVersionBase64?: string }) =>
    apiClient.put<void>(`${base(employeeId)}/profile/sales`, body),
  saveAddress: (employeeId: string, id: string | null, body: SaveAddressPayload) =>
    id ? apiClient.put<string>(`${base(employeeId)}/profile/addresses/${id}`, body) : apiClient.post<string>(`${base(employeeId)}/profile/addresses`, body),
  deleteAddress: (employeeId: string, id: string, rowVersion?: string) => apiClient.delete<void>(`${base(employeeId)}/profile/addresses/${id}${rv(rowVersion)}`),
  saveDependent: (employeeId: string, id: string | null, body: SaveDependentPayload) =>
    id ? apiClient.put<string>(`${base(employeeId)}/profile/dependents/${id}`, body) : apiClient.post<string>(`${base(employeeId)}/profile/dependents`, body),
  deleteDependent: (employeeId: string, id: string, rowVersion?: string) => apiClient.delete<void>(`${base(employeeId)}/profile/dependents/${id}${rv(rowVersion)}`),
  saveEducation: (employeeId: string, id: string | null, body: SaveEducationPayload) =>
    id ? apiClient.put<string>(`${base(employeeId)}/profile/educations/${id}`, body) : apiClient.post<string>(`${base(employeeId)}/profile/educations`, body),
  deleteEducation: (employeeId: string, id: string, rowVersion?: string) => apiClient.delete<void>(`${base(employeeId)}/profile/educations/${id}${rv(rowVersion)}`),

  listDrafts: () => apiClient.get<OnboardingDraftSummary[]>('/hrm/onboarding-drafts'),
  getDraft: (id: string) => apiClient.get<OnboardingDraft>(`/hrm/onboarding-drafts/${id}`),
  saveDraft: (id: string | null, body: { legalEntityId?: string; displayName: string; payloadJson: string }) =>
    id ? apiClient.put<string>(`/hrm/onboarding-drafts/${id}`, body) : apiClient.post<string>('/hrm/onboarding-drafts', body),
  deleteDraft: (id: string) => apiClient.delete<void>(`/hrm/onboarding-drafts/${id}`),
};

export const HRM_PROFILE_QUERY_KEY = ['hrm-profile'] as const;

export const useEmployeeProfile = (employeeId: string | undefined) =>
  useQuery({
    queryKey: [...HRM_PROFILE_QUERY_KEY, employeeId],
    queryFn: () => hrmProfileService.get(employeeId!),
    enabled: Boolean(employeeId),
  });

export const useFieldHistory = (employeeId: string, fieldKey: string, enabled: boolean) =>
  useQuery({
    queryKey: [...HRM_PROFILE_QUERY_KEY, employeeId, 'history', fieldKey],
    queryFn: () => hrmProfileService.history(employeeId, fieldKey),
    enabled,
  });

/** Lưu một thẻ: báo thành công / lỗi bằng toast, làm mới hồ sơ + các màn liên quan. */
export const useProfileMutation = <TVars,>(employeeId: string, fn: (vars: TVars) => Promise<unknown>, successMessage: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      toast.success(successMessage);
      queryClient.invalidateQueries({ queryKey: HRM_PROFILE_QUERY_KEY });
      invalidateEmployeeViews(queryClient, employeeId);
    },
    onError: (err: unknown) => notifyMutationError(err, 'Không lưu được. Vui lòng thử lại.', { onReload: () => queryClient.invalidateQueries({ queryKey: HRM_PROFILE_QUERY_KEY }) }),
  });
};

export const resolutionPayload = (state: DuplicateResolutionState): DuplicateResolutionPayload | undefined =>
  state.ignoredPartyIds.length ? { ignoredPartyIds: state.ignoredPartyIds, reason: state.reason.trim() || undefined } : undefined;

export const useOnboardingDrafts = (enabled = true) =>
  useQuery({ queryKey: ['hrm-onboarding-drafts'], queryFn: hrmProfileService.listDrafts, enabled, staleTime: 10_000 });

// ---------------------------------------------------------------- nhãn

export const GENDER_OPTIONS = [
  { value: 'Male', label: 'Nam' },
  { value: 'Female', label: 'Nữ' },
  { value: 'Other', label: 'Khác' },
] as const;

export const genderLabel = (g?: string | null) => GENDER_OPTIONS.find((o) => o.value === g)?.label ?? (g || '—');

export const REASON_OPTIONS: { value: ProfileChangeReason; label: string }[] = [
  { value: 'TYPO', label: 'Nhập sai' },
  { value: 'NEW_ID', label: 'Đổi CCCD mới' },
  { value: 'OTHER', label: 'Khác' },
];

export const ADDRESS_TYPE_OPTIONS: { value: AddressType; label: string }[] = [
  { value: 'PermanentResidence', label: 'Thường trú' },
  { value: 'TemporaryResidence', label: 'Tạm trú' },
  { value: 'CurrentContact', label: 'Chỗ ở hiện tại' },
  { value: 'EmergencyContact', label: 'Liên hệ khẩn cấp' },
];

export const RELATIONSHIP_OPTIONS: { value: FamilyRelationship; label: string }[] = [
  { value: 'SPOUSE', label: 'Vợ / chồng' },
  { value: 'CHILD', label: 'Con' },
  { value: 'FATHER', label: 'Cha' },
  { value: 'MOTHER', label: 'Mẹ' },
  { value: 'SIBLING', label: 'Anh / chị / em' },
  { value: 'OTHER', label: 'Khác' },
];

export const EDUCATION_LEVEL_OPTIONS: { value: EducationLevel; label: string }[] = [
  { value: 'HIGH_SCHOOL', label: 'THPT' },
  { value: 'VOCATIONAL', label: 'Trung cấp' },
  { value: 'COLLEGE', label: 'Cao đẳng' },
  { value: 'BACHELOR', label: 'Đại học' },
  { value: 'MASTER', label: 'Thạc sĩ' },
  { value: 'DOCTOR', label: 'Tiến sĩ' },
  { value: 'CERTIFICATE', label: 'Chứng chỉ' },
];

/** Đường dẫn trang hồ sơ (mục 9.1). tab: overview (mặc định) | background | legal | work | rewards; action: mở sẵn "Ghi nhận thay đổi" với loại này. */
export const employeeProfilePath = (employeeId: string, opts?: { tab?: string; action?: string }) => {
  const params = new URLSearchParams();
  if (opts?.tab && opts.tab !== 'overview') params.set('tab', opts.tab);
  if (opts?.action) params.set('action', opts.action);
  const q = params.toString();
  return `/hrm/employees/${employeeId}${q ? `?${q}` : ''}`;
};

export const formatDate = (value?: string | null) => hrmDate(value);
export const formatDateTime = (value?: string | null) => hrmDateTime(value);
