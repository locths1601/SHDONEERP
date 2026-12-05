import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';

/** Ma trận phân quyền (migration 20261127_0069). Thiết kế: docs/superpowers/specs/2026-11-27-account-admin-design.md §5.5. */
const BASE = '/identity/access-matrix';

export type PermissionCategory = 'Functional' | 'Business';

export interface MatrixPermission {
  permissionId: string;
  code: string;
  name: string;
  description?: string | null;
  module: string;
  moduleName: string;
  moduleOrder: number;
  featureId?: string | null;
  featureName: string;
  actionCode: string;
  category: PermissionCategory;
  isIdentity: boolean;
}

export interface MatrixGroup {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  scopeType: 'Global' | 'LegalEntity' | 'BusinessUnit' | 'Branch';
  isSystem: boolean;
  isActive: boolean;
  memberCount: number;
  rowVersionBase64?: string | null;
}

export interface MatrixGrant {
  userGroupId: string;
  permissionId: string;
}

export interface AccessMatrix {
  permissions: MatrixPermission[];
  groups: MatrixGroup[];
  grants: MatrixGrant[];
}

export interface MatrixMembership {
  membershipId: string;
  userGroupId: string;
  scopeType: string;
  scopeLegalEntityId?: string | null;
  scopeLegalEntityName?: string | null;
  scopeBusinessUnitId?: string | null;
  scopeBusinessUnitName?: string | null;
  scopeBranchId?: string | null;
  scopeBranchName?: string | null;
}

export interface MembershipRow {
  userId: string;
  username: string;
  fullName: string;
  isActive: boolean;
  employeeCode?: string | null;
  memberships: MatrixMembership[];
}

export interface PermissionHolder {
  userId: string;
  username: string;
  fullName: string;
  isActive: boolean;
  groupName?: string | null;
  scopeType?: string | null;
  scopeName?: string | null;
}

export interface MatrixChange {
  userGroupId: string;
  permissionId: string;
  granted: boolean;
}

export const accessMatrixService = {
  get: () => apiClient.get<AccessMatrix>(BASE),
  memberships: (q: { searchTerm?: string; pageNumber?: number; pageSize?: number }) =>
    apiClient.get<PagedData<MembershipRow>>(`${BASE}/memberships`, q),
  holders: (permissionId: string) => apiClient.get<PermissionHolder[]>(`${BASE}/permissions/${permissionId}/holders`),
  save: (body: { changes: MatrixChange[]; groupVersions: Array<{ userGroupId: string; rowVersionBase64: string }> }) =>
    apiClient.put<{ added: number; removed: number }>(BASE, body),
};

export const ACCESS_MATRIX_KEYS = {
  all: ['access-matrix'] as const,
  matrix: ['access-matrix', 'matrix'] as const,
  memberships: (q: object) => ['access-matrix', 'memberships', q] as const,
  holders: (id: string) => ['access-matrix', 'holders', id] as const,
};

export const useAccessMatrix = () => useQuery({ queryKey: ACCESS_MATRIX_KEYS.matrix, queryFn: accessMatrixService.get });

export const useMembershipMatrix = (q: { searchTerm?: string; pageNumber?: number; pageSize?: number }, enabled = true) =>
  useQuery({ queryKey: ACCESS_MATRIX_KEYS.memberships(q), queryFn: () => accessMatrixService.memberships(q), enabled, placeholderData: (prev) => prev });

export const usePermissionHolders = (permissionId: string | null) =>
  useQuery({ queryKey: ACCESS_MATRIX_KEYS.holders(permissionId ?? ''), queryFn: () => accessMatrixService.holders(permissionId!), enabled: Boolean(permissionId) });

export function useSaveAccessMatrix() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: accessMatrixService.save,
    onSuccess: (r) => {
      toast.success(`Đã lưu: cấp ${r.added}, thu hồi ${r.removed} quyền. Người dùng cần tải lại trang để thấy menu mới.`);
      qc.invalidateQueries({ queryKey: ACCESS_MATRIX_KEYS.all });
      qc.invalidateQueries({ queryKey: ['user-groups'] });
    },
    onError: (err: Error & { status?: number; traceId?: string }) => {
      if (err.status === 409) return; // trang hiện banner "Tải lại"
      toast.error(`${err.message || 'Không lưu được ma trận.'}${err.traceId ? ` (mã lỗi: ${err.traceId})` : ''}`);
    },
  });
}
