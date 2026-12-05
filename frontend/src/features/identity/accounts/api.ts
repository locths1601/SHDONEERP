import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';
import type { UserExternalLogin } from '@/features/identity/sso/api';

/**
 * Quản trị tài khoản người dùng (migration 20261127_0068; quyền identity.user.view / create / edit / manage — phạm vi Global).
 * Thiết kế: docs/superpowers/specs/2026-11-27-account-admin-design.md §5.4.
 */
const BASE = '/identity/users';

const compact = <T extends object>(q: T) =>
  Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Record<string, string>;

export type AccountStatusFilter = 'Active' | 'Locked' | 'MustChangePassword';
export type PasswordMode = 'Temporary' | 'None';

export interface UserAccountListItem {
  id: string;
  username: string;
  email: string;
  fullName: string;
  phoneNumber?: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  hasPassword: boolean;
  hasSso?: boolean;
  lastLoginAtUtc?: string | null;
  lockedAtUtc?: string | null;
  lockReason?: string | null;
  lockSource?: string | null;
  createdAtUtc: string;
  employeeCount: number;
  primaryEmployeeId?: string | null;
  primaryEmployeeCode?: string | null;
  primaryEmployeeName?: string | null;
  groupNames?: string | null;
}

export interface UserLinkedEmployee {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  legalEntityName?: string | null;
  jobTitle?: string | null;
  status?: string | null;
  workEmail?: string | null;
}

export interface UserMembership {
  membershipId: string;
  userGroupId: string;
  groupCode: string;
  groupName: string;
  scopeType: string;
  scopeLegalEntityName?: string | null;
  scopeBusinessUnitName?: string | null;
  scopeBranchName?: string | null;
  assignedAtUtc: string;
}

export interface UserAccountDetail extends Omit<UserAccountListItem, 'employeeCount' | 'primaryEmployeeId' | 'primaryEmployeeCode' | 'primaryEmployeeName' | 'groupNames' | 'hasSso'> {
  isAdministrator: boolean;
  passwordChangedAtUtc?: string | null;
  lockoutEndUtc?: string | null;
  updatedAtUtc?: string | null;
  createdByName?: string | null;
  rowVersionBase64?: string | null;
  employees: UserLinkedEmployee[];
  memberships: UserMembership[];
  externalLogins: UserExternalLogin[];
}

export interface UserLookupItem {
  id: string;
  username: string;
  fullName: string;
  email: string;
  employeeCode?: string | null;
}

export interface BulkCandidate {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  legalEntityName?: string | null;
  jobTitle?: string | null;
  status?: string | null;
  workEmail?: string | null;
  emailInUse: boolean;
  usernameInUse: boolean;
}

export interface BulkCreateRow {
  employeeId: string;
  employeeCode?: string | null;
  status: 'Created' | 'Skipped';
  userId?: string | null;
  username?: string | null;
  reason?: string | null;
}

export interface UserAccountListQuery {
  searchTerm?: string;
  status?: AccountStatusFilter;
  hasEmployee?: boolean;
  userGroupId?: string;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  pageNumber?: number;
  pageSize?: number;
}

export interface CreateUserAccountPayload {
  username: string;
  email: string;
  fullName: string;
  phoneNumber?: string | null;
  employeeId?: string | null;
  passwordMode: PasswordMode;
  initialGroups: Array<{ userGroupId: string }>;
}

export interface CreateUserAccountResult {
  userId: string;
  temporaryPassword?: string | null;
  warnings: string[];
}

export interface EmployeeAccountInfo {
  employeeId: string;
  employeeCode: string;
  legalEntityId: string;
  employeeStatus?: string | null;
  workEmail?: string | null;
  workPhone?: string | null;
  userId?: string | null;
  username?: string | null;
  userEmail?: string | null;
  isUserActive?: boolean | null;
  lockSource?: string | null;
}

export const userAccountService = {
  list: (q: UserAccountListQuery) => apiClient.get<PagedData<UserAccountListItem>>(BASE, compact(q)),
  get: (id: string) => apiClient.get<UserAccountDetail>(`${BASE}/${id}`),
  lookup: (q: string) => apiClient.get<UserLookupItem[]>(`${BASE}/lookup`, compact({ q, top: 20 })),
  bulkCandidates: (q: { searchTerm?: string; pageNumber?: number; pageSize?: number }) =>
    apiClient.get<PagedData<BulkCandidate>>(`${BASE}/bulk-candidates`, compact(q)),
  create: (body: CreateUserAccountPayload) => apiClient.post<CreateUserAccountResult>(BASE, body),
  update: (id: string, body: { email: string; fullName: string; phoneNumber?: string | null; rowVersionBase64: string }) =>
    apiClient.put<void>(`${BASE}/${id}`, body),
  setEmployeeLinks: (id: string, employeeIds: string[]) => apiClient.put<void>(`${BASE}/${id}/employee-links`, { employeeIds }),
  lock: (id: string, reason: string) => apiClient.post<void>(`${BASE}/${id}/lock`, { reason }),
  unlock: (id: string) => apiClient.post<void>(`${BASE}/${id}/unlock`),
  resetPassword: (id: string) => apiClient.post<{ temporaryPassword: string }>(`${BASE}/${id}/reset-password`),
  removeExternalLogin: (id: string, externalLoginId: string) => apiClient.delete<void>(`${BASE}/${id}/external-logins/${externalLoginId}`),
  bulkCreate: (employeeIds: string[]) => apiClient.post<BulkCreateRow[]>(`${BASE}/bulk-create`, { employeeIds }),
  employeeAccount: (employeeId: string) => apiClient.get<EmployeeAccountInfo>(`/hrm/employees/${employeeId}/account`),
  setWorkEmail: (employeeId: string, workEmail: string | null) =>
    apiClient.put<EmployeeAccountInfo>(`/hrm/employees/${employeeId}/work-email`, { workEmail }),
  setWorkPhone: (employeeId: string, workPhone: string | null) =>
    apiClient.put<EmployeeAccountInfo>(`/hrm/employees/${employeeId}/work-phone`, { workPhone }),
};

export const USER_ACCOUNT_KEYS = {
  all: ['identity-users'] as const,
  list: (q: UserAccountListQuery) => ['identity-users', 'list', q] as const,
  detail: (id: string) => ['identity-users', 'detail', id] as const,
  lookup: (q: string) => ['identity-users', 'lookup', q] as const,
  candidates: (q: string) => ['identity-users', 'candidates', q] as const,
  employeeAccount: (employeeId: string) => ['identity-users', 'employee-account', employeeId] as const,
};

export const useUserAccounts = (q: UserAccountListQuery) =>
  useQuery({ queryKey: USER_ACCOUNT_KEYS.list(q), queryFn: () => userAccountService.list(q), placeholderData: (prev) => prev });

export const useUserAccount = (id: string | null) =>
  useQuery({ queryKey: USER_ACCOUNT_KEYS.detail(id ?? ''), queryFn: () => userAccountService.get(id!), enabled: Boolean(id) });

export const useUserLookup = (q: string, enabled = true) =>
  useQuery({ queryKey: USER_ACCOUNT_KEYS.lookup(q), queryFn: () => userAccountService.lookup(q), enabled, staleTime: 30_000 });

export const useBulkCandidates = (searchTerm: string, enabled = true, pageSize = 200) =>
  useQuery({
    queryKey: [...USER_ACCOUNT_KEYS.candidates(searchTerm), pageSize],
    queryFn: () => userAccountService.bulkCandidates({ searchTerm: searchTerm || undefined, pageSize }),
    enabled,
    placeholderData: (prev) => prev,
  });

export const useEmployeeAccount = (employeeId: string | undefined) =>
  useQuery({
    queryKey: USER_ACCOUNT_KEYS.employeeAccount(employeeId ?? ''),
    queryFn: () => userAccountService.employeeAccount(employeeId!),
    enabled: Boolean(employeeId),
    retry: false,
  });

/** Mutation chung: toast thành công / lỗi, làm mới mọi truy vấn tài khoản. */
export function useAccountMutation<TVars, TData>(fn: (v: TVars) => Promise<TData>, successMessage?: (data: TData) => string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => {
      const msg = successMessage?.(data);
      if (msg) toast.success(msg);
      qc.invalidateQueries({ queryKey: USER_ACCOUNT_KEYS.all });
      qc.invalidateQueries({ queryKey: ['user-groups'] });
      qc.invalidateQueries({ queryKey: ['contact-card'] });
    },
    onError: (err: Error & { status?: number; traceId?: string }) => {
      const suffix = err.status === 409 ? '' : err.traceId ? ` (mã lỗi: ${err.traceId})` : '';
      toast.error(`${err.message || 'Thao tác không thành công.'}${suffix}`);
    },
  });
}
