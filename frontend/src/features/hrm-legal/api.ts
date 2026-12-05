import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiClient } from '@/lib/apiClient';
import { invalidateEmployeeViews } from '@/features/hrm-actions/api';
import { hrmSetupService } from '@/features/hrm-setup/services/hrmSetupService';
import type { HrmSetupItem } from '@/features/hrm-setup/types';
import { notifyMutationError } from '@/lib/mutationError';

/**
 * HRM-EMP-001 E3 — tab Pháp lý, phụ lục trực tiếp, vòng đời HĐ, "Việc cần làm".
 * Khớp backend: api/v1/hrm/employees/{id}/legal, api/v1/hrm/legal/*, api/v1/hrm/todo.
 */

export type ContractDisplayStatus = 'Unsigned' | 'Upcoming' | 'InEffect' | 'Ended' | 'Cancelled';

/** Mức lương tóm tắt trên thẻ HĐ / phụ lục — các mức lương lấy văn bản đó làm căn cứ. */
export interface LegalPayBrief {
  packageId: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  baseSalary: number;
  monthlyAllowance: number;
  insuranceSalary?: number | null;
  /** Số phụ lục khi mức lương gắn qua phụ lục của HĐ này. */
  amendmentNumber?: string | null;
}

export interface LegalAmendment {
  id: string;
  contractId: string;
  amendmentNumber: string;
  signDate: string;
  effectiveFrom: string;
  contentSummary: string;
  documentId?: string | null;
  documentFileName?: string | null;
  status: string;
  amendmentTypeName?: string | null;
  hrActionId?: string | null;
  sourceLabel?: string | null;
  /** Mức lương phụ lục này thỏa thuận (null = không đổi lương). */
  pay?: LegalPayBrief | null;
}

export interface LegalContract {
  id: string;
  employmentId: string;
  contractNumber: string;
  contractType: string;
  contractTypeName: string;
  isProbation: boolean;
  signDate: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  termMonths?: number | null;
  signerRepresentativeName?: string | null;
  documentId?: string | null;
  documentFileName?: string | null;
  status: string;
  displayStatus: ContractDisplayStatus;
  daysRemaining?: number | null;
  isExpiringSoon: boolean;
  notes?: string | null;
  hrActionId?: string | null;
  sourceLabel?: string | null;
  warnings: string[];
  amendments: LegalAmendment[];
  /** Các mức lương theo HĐ này (kể cả qua phụ lục), mới nhất trước. */
  pay: LegalPayBrief[];
  rowVersionBase64?: string | null;
}

export interface LegalComponent {
  id: string;
  packageId: string;
  payComponentTypeId?: string | null;
  payComponentCode?: string | null;
  componentType: string;
  componentName: string;
  amount: number;
  calculationMethod: 'Fixed' | 'PercentOfBase';
  percent?: number | null;
  isInsurable: boolean;
  isTaxable: boolean;
  frequency: string;
}

export interface LegalPackage {
  id: string;
  packageName: string;
  currency: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  status: string;
  changeReason?: string | null;
  baseSalary: number;
  monthlyAllowance: number;
  insuranceSalary?: number | null;
  insuranceSalaryOverridden: boolean;
  insuranceSalaryReason?: string | null;
  sourceLabel?: string | null;
  employmentId: string;
  sourceContractId?: string | null;
  sourceAmendmentId?: string | null;
  /** Được gắn / đổi căn cứ bằng tay (căn cứ do quyết định tự gắn thì phải đính chính quyết định). */
  canLinkSource: boolean;
  hrActionTitle?: string | null;
  components: LegalComponent[];
}

export interface LegalIdentifiers {
  taxCode?: string | null;
  socialInsuranceNumber?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountHolder?: string | null;
}

export interface LegalAlert {
  kind: 'ContractExpiring' | 'ContractExpired' | 'ProbationEnding' | 'ContractUnsigned' | 'NoContract' | 'PackageNoSource';
  text: string;
  severity: 'warning' | 'danger' | 'info';
}

export interface EmployeeLegal {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  legalEntityId: string;
  legalEntityName: string;
  currentEmploymentId?: string | null;
  employmentStatus?: string | null;
  contractExpiryWarningDays: number;
  probationEndWarningDays: number;
  requireAmendmentOnCompensationChange: boolean;
  canManageContract: boolean;
  canViewCompensation: boolean;
  canCreateAction: boolean;
  canViewIdentifiers: boolean;
  canEditIdentifiers: boolean;
  identifiers?: LegalIdentifiers | null;
  rowVersionBase64?: string | null;
  currentContract?: LegalContract | null;
  upcomingContracts: LegalContract[];
  unsignedContracts: LegalContract[];
  previousContracts: LegalContract[];
  nextAmendmentNumber?: string | null;
  currentPackage?: LegalPackage | null;
  packageHistory: LegalPackage[];
  alerts: LegalAlert[];
}

export interface TodoRow {
  kind: 'ContractExpiring' | 'ProbationEnding' | 'ContractUnsigned' | 'NoContract';
  legalEntityId: string;
  legalEntityName: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  department?: string | null;
  employmentId: string;
  dueDate?: string | null;
  contractId?: string | null;
  contractNumber?: string | null;
  contractType?: string | null;
  daysLeft?: number | null;
}

export interface HrmTodo {
  contractExpiring: TodoRow[];
  probationEnding: TodoRow[];
  contractUnsigned: TodoRow[];
  noContract: TodoRow[];
  pendingMyApproval: {
    id: string;
    employeeId: string;
    employeeCode: string;
    employeeName: string;
    effectiveDate: string;
    title: string;
    summary: string;
    createdByName?: string | null;
    legalEntityName: string;
  }[];
  total: number;
}

/** Khoản lương / phụ cấp trong danh mục (api/v1/hrm/setup/pay-components). */
export interface PayComponentItem extends HrmSetupItem {
  category: 'BaseSalary' | 'Allowance';
  calculationMethod: 'Fixed' | 'PercentOfBase';
  defaultAmount?: number | null;
  defaultPercent?: number | null;
  isInsurable: boolean;
  isTaxable: boolean;
  taxExemptAmount?: number | null;
  frequency: string;
  minPositionTypeId?: string | null;
  minPositionTypeName?: string | null;
  minAuthorityLevel?: number | null;
}

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3110/api/v1';

export const hrmLegalService = {
  legal: (employeeId: string) => apiClient.get<EmployeeLegal>(`/hrm/employees/${employeeId}/legal`),
  updateIdentifiers: (employeeId: string, body: LegalIdentifiers & { rowVersionBase64?: string | null }) =>
    apiClient.put<void>(`/hrm/employees/${employeeId}/legal-identifiers`, body),
  addAmendment: (contractId: string, body: { amendmentTypeId: string; amendmentNumber?: string | null; signDate: string; effectiveFrom: string; contentSummary: string }) =>
    apiClient.post<{ id: string }>(`/hrm/legal/contracts/${contractId}/amendments`, body),
  markSigned: (contractId: string, body: { signDate?: string | null; rowVersionBase64?: string | null }) =>
    apiClient.post<void>(`/hrm/legal/contracts/${contractId}/sign`, body),
  updateDraft: (contractId: string, body: Record<string, unknown>) => apiClient.put<void>(`/hrm/legal/contracts/${contractId}`, body),
  cancelDraft: (contractId: string, body: { reason?: string | null; rowVersionBase64?: string | null }) =>
    apiClient.post<void>(`/hrm/legal/contracts/${contractId}/cancel`, body),
  uploadFile: (kind: 'contracts' | 'amendments', id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return apiClient.upload<void>(`/hrm/legal/${kind}/${id}/file`, form);
  },
  /** Mở file đã ký ở tab mới (tải kèm token). */
  openFile: async (kind: 'contracts' | 'amendments', id: string) => {
    const token = localStorage.getItem('shd_access_token');
    const response = await fetch(`${BASE_URL}/hrm/legal/${kind}/${id}/file`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!response.ok) throw new Error('Không mở được file.');
    const url = URL.createObjectURL(await response.blob());
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
  /** Gắn căn cứ (HĐ, có thể kèm phụ lục) cho gói lương chưa kèm văn bản. */
  linkPackageSource: (packageId: string, body: { contractId: string; amendmentId?: string | null }) =>
    apiClient.put<void>(`/hrm/legal/packages/${packageId}/source`, body),
  todo: (legalEntityId?: string) => apiClient.get<HrmTodo>('/hrm/todo', { legalEntityId: legalEntityId || undefined }),
};

export const HRM_LEGAL_QUERY_KEY = ['hrm-legal'] as const;

export const useEmployeeLegal = (employeeId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: [...HRM_LEGAL_QUERY_KEY, 'employee', employeeId],
    queryFn: () => hrmLegalService.legal(employeeId!),
    enabled: enabled && Boolean(employeeId),
  });

export const useHrmTodo = (legalEntityId?: string) =>
  useQuery({
    queryKey: [...HRM_LEGAL_QUERY_KEY, 'todo', legalEntityId],
    queryFn: () => hrmLegalService.todo(legalEntityId),
  });

export const usePayComponents = (legalEntityId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: ['hrm-setup', 'pay-components', 'active-options', legalEntityId],
    queryFn: async () => (await hrmSetupService.list('pay-components', { includeInactive: false, legalEntityId })) as PayComponentItem[],
    enabled,
    staleTime: 60_000,
  });

/** Thao tác trên tab Pháp lý: lỗi hiện bằng toast, thành công tải lại hồ sơ + việc cần làm. */
export const useLegalMutation = <TVars,>(employeeId: string | undefined, fn: (vars: TVars) => Promise<unknown>, successMessage: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      toast.success(successMessage);
      queryClient.invalidateQueries({ queryKey: HRM_LEGAL_QUERY_KEY });
      invalidateEmployeeViews(queryClient, employeeId);
    },
    onError: (err: unknown) => notifyMutationError(err, 'Không thực hiện được thao tác.', {
      onReload: () => { queryClient.invalidateQueries({ queryKey: HRM_LEGAL_QUERY_KEY }); invalidateEmployeeViews(queryClient, employeeId); },
    }),
  });
};

export const CONTRACT_STATUS_LABELS: Record<ContractDisplayStatus, { label: string; variant: 'warning' | 'success' | 'danger' | 'neutral' | 'info' }> = {
  Unsigned: { label: 'Chưa ký', variant: 'warning' },
  Upcoming: { label: 'Đã ký · chưa đến ngày', variant: 'info' },
  InEffect: { label: 'Đã ký', variant: 'success' },
  Ended: { label: 'Hết hiệu lực', variant: 'neutral' },
  Cancelled: { label: 'Đã hủy', variant: 'neutral' },
};

export const PAY_METHOD_LABELS: Record<string, string> = { Fixed: 'Số tiền cố định', PercentOfBase: '% lương cơ bản' };
export const PAY_FREQUENCY_LABELS: Record<string, string> = { Monthly: 'Hằng tháng', Daily: 'Theo ngày công', Yearly: 'Hằng năm', OneTime: 'Một lần' };
