import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiClient } from '@/lib/apiClient';

/**
 * S3 — Chức vụ theo bộ phận, bộ chức vụ mẫu, thang cấp bậc (HRM-SETUP-001 mục 4, 5).
 * Khớp với backend: api/v1/hrm/org-structure
 */

export interface OrgUnitPosition {
  id: string;
  legalEntityId: string;
  orgUnitId: string;
  orgUnitCode: string;
  orgUnitName: string;
  positionTypeId: string;
  positionTypeCode: string;
  positionTypeName: string;
  authorityLevel: number;
  isManagerial: boolean;
  code: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  isHead: boolean;
  reportsToOrgUnitPositionId?: string | null;
  effectiveReportsToId?: string | null;
  effectiveReportsToName?: string | null;
  reportsToIsDefault: boolean;
  headcountQuota?: number | null;
  defaultJobId?: string | null;
  defaultJobName?: string | null;
  minGradeId?: string | null;
  minGradeName?: string | null;
  maxGradeId?: string | null;
  maxGradeName?: string | null;
  allowConcurrent: boolean;
  occupiedCount: number;
  concurrentCount: number;
  holderNames?: string | null;
  isOverQuota: boolean;
  isFull: boolean;
  rowVersionBase64: string | null;
}

export interface PositionTemplate {
  id: string;
  orgUnitType: string;
  positionTypeId: string;
  positionTypeCode: string;
  positionTypeName: string;
  positionCode: string;
  defaultName: string;
  isHead: boolean;
  headcountQuota?: number | null;
  sortOrder: number;
  isActive: boolean;
  rowVersionBase64: string | null;
}

export type GradeScaleScope = 'Group' | 'LegalEntity' | 'OrgUnit';

export interface GradeScale {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  isSystem: boolean;
  scopeType: GradeScaleScope;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  orgUnitId?: string | null;
  orgUnitName?: string | null;
  activeGradeCount: number;
  rowVersionBase64: string | null;
}

export interface Grade {
  id: string;
  gradeScaleId: string;
  code: string;
  name: string;
  description?: string | null;
  rank: number;
  isActive: boolean;
  salaryMin?: number | null;
  salaryMid?: number | null;
  salaryMax?: number | null;
  salaryVisible: boolean;
  activeHolderCount: number;
  rowVersionBase64: string | null;
}

export interface ResolvedGradeScale {
  id: string;
  code: string;
  name: string;
  scopeType: GradeScaleScope;
  orgUnitName?: string | null;
  grades: Grade[];
}

export interface SuggestedManager {
  reportsToPositionId?: string | null;
  reportsToPositionName?: string | null;
  employeeId?: string | null;
  employeeCode?: string | null;
  fullName?: string | null;
}

export const ORG_UNIT_TYPE_LABELS: Record<string, string> = {
  Division: 'Khối',
  Department: 'Phòng',
  Section: 'Bộ phận',
  Team: 'Nhóm / Team',
  Unit: 'Đơn vị khác',
};

export const SCALE_SCOPE_LABELS: Record<GradeScaleScope, string> = {
  Group: 'Tập đoàn',
  LegalEntity: 'Pháp nhân',
  OrgUnit: 'Bộ phận',
};

export const POSITION_PERMISSION = 'hrm.setup.position';
export const GRADE_PERMISSION = 'hrm.setup.grade';

const BASE = '/hrm/org-structure';
export const ORG_STRUCTURE_QUERY_KEY = ['hrm-org-structure'] as const;

export const orgStructureService = {
  positions: (params: { orgUnitId?: string; legalEntityId?: string; includeInactive?: boolean; asOfDate?: string }) =>
    apiClient.get<OrgUnitPosition[]>(`${BASE}/positions`, {
      orgUnitId: params.orgUnitId || undefined,
      legalEntityId: params.legalEntityId || undefined,
      includeInactive: params.includeInactive ?? false,
      asOfDate: params.asOfDate || undefined,
    }),
  createPosition: (payload: Record<string, unknown>) => apiClient.post<{ id: string }>(`${BASE}/positions`, payload),
  updatePosition: (id: string, payload: Record<string, unknown>) => apiClient.put<void>(`${BASE}/positions/${id}`, payload),
  setPositionActive: (id: string, activate: boolean, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${BASE}/positions/${id}/${activate ? 'activate' : 'deactivate'}`, { rowVersionBase64: rowVersionBase64 ?? '' }),
  generatePositions: (orgUnitId: string) =>
    apiClient.post<{ createdCount: number; createdNames: string[] }>(`${BASE}/org-units/${orgUnitId}/positions/generate`, {}),
  suggestedManager: (positionId: string, asOfDate?: string, excludeEmployeeId?: string) =>
    apiClient.get<SuggestedManager>(`${BASE}/positions/${positionId}/suggested-manager`, {
      asOfDate: asOfDate || undefined,
      excludeEmployeeId: excludeEmployeeId || undefined,
    }),

  templates: (includeInactive: boolean) => apiClient.get<PositionTemplate[]>(`${BASE}/position-templates`, { includeInactive }),
  createTemplate: (payload: Record<string, unknown>) => apiClient.post<{ id: string }>(`${BASE}/position-templates`, payload),
  updateTemplate: (id: string, payload: Record<string, unknown>) => apiClient.put<void>(`${BASE}/position-templates/${id}`, payload),
  setTemplateActive: (id: string, activate: boolean, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${BASE}/position-templates/${id}/${activate ? 'activate' : 'deactivate'}`, { rowVersionBase64: rowVersionBase64 ?? '' }),

  scales: (includeInactive: boolean) => apiClient.get<GradeScale[]>(`${BASE}/grade-scales`, { includeInactive }),
  createScale: (payload: Record<string, unknown>) => apiClient.post<{ id: string }>(`${BASE}/grade-scales`, payload),
  updateScale: (id: string, payload: Record<string, unknown>) => apiClient.put<void>(`${BASE}/grade-scales/${id}`, payload),
  setScaleActive: (id: string, activate: boolean, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${BASE}/grade-scales/${id}/${activate ? 'activate' : 'deactivate'}`, { rowVersionBase64: rowVersionBase64 ?? '' }),
  grades: (scaleId: string, includeInactive: boolean) => apiClient.get<Grade[]>(`${BASE}/grade-scales/${scaleId}/grades`, { includeInactive }),
  createGrade: (scaleId: string, payload: Record<string, unknown>) => apiClient.post<{ id: string }>(`${BASE}/grade-scales/${scaleId}/grades`, payload),
  updateGrade: (id: string, payload: Record<string, unknown>) => apiClient.put<void>(`${BASE}/grades/${id}`, payload),
  setGradeActive: (id: string, activate: boolean, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${BASE}/grades/${id}/${activate ? 'activate' : 'deactivate'}`, { rowVersionBase64: rowVersionBase64 ?? '' }),
  resolveScale: (orgUnitId: string) => apiClient.get<ResolvedGradeScale | null>(`${BASE}/org-units/${orgUnitId}/grade-scale`),
};

// ---------------------------------------------------------------- Hooks

export const useOrgUnitPositions = (params: { orgUnitId?: string; legalEntityId?: string; includeInactive?: boolean; asOfDate?: string }, enabled = true) =>
  useQuery({
    queryKey: [...ORG_STRUCTURE_QUERY_KEY, 'positions', params],
    queryFn: () => orgStructureService.positions(params),
    enabled,
  });

export const usePositionTemplates = (includeInactive: boolean, enabled = true) =>
  useQuery({
    queryKey: [...ORG_STRUCTURE_QUERY_KEY, 'templates', includeInactive],
    queryFn: () => orgStructureService.templates(includeInactive),
    enabled,
  });

export const useGradeScales = (includeInactive: boolean) =>
  useQuery({
    queryKey: [...ORG_STRUCTURE_QUERY_KEY, 'scales', includeInactive],
    queryFn: () => orgStructureService.scales(includeInactive),
  });

export const useGrades = (scaleId: string | undefined, includeInactive: boolean) =>
  useQuery({
    queryKey: [...ORG_STRUCTURE_QUERY_KEY, 'grades', scaleId, includeInactive],
    queryFn: () => orgStructureService.grades(scaleId!, includeInactive),
    enabled: Boolean(scaleId),
  });

/** Thang cấp bậc áp dụng cho đơn vị (đơn vị gần nhất → pháp nhân → tập đoàn) kèm các bậc đang dùng. */
export const useResolvedGradeScale = (orgUnitId: string | undefined) =>
  useQuery({
    queryKey: [...ORG_STRUCTURE_QUERY_KEY, 'resolved-scale', orgUnitId],
    queryFn: () => orgStructureService.resolveScale(orgUnitId!),
    enabled: Boolean(orgUnitId),
    staleTime: 60 * 1000,
  });

export const useSuggestedManager = (positionId: string | undefined, asOfDate?: string, excludeEmployeeId?: string) =>
  useQuery({
    queryKey: [...ORG_STRUCTURE_QUERY_KEY, 'suggested-manager', positionId, asOfDate, excludeEmployeeId],
    queryFn: () => orgStructureService.suggestedManager(positionId!, asOfDate, excludeEmployeeId),
    enabled: Boolean(positionId),
    staleTime: 30 * 1000,
  });

/** Mutation dùng chung: báo thành công / lỗi bằng toast, tải lại mọi dữ liệu S3. */
export const useOrgStructureMutation = <TVars,>(
  fn: (vars: TVars) => Promise<unknown>,
  successMessage: string | ((vars: TVars) => string),
  /** Mã lỗi form tự hiển thị dưới ô — không bật toast. */
  fieldErrorCodes?: ReadonlySet<string>
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: TVars): Promise<void> => {
      await fn(vars);
    },
    onSuccess: (_data, vars) => toast.success(typeof successMessage === 'function' ? successMessage(vars) : successMessage),
    onError: (err: any) => {
      if (fieldErrorCodes?.has(err?.code)) return;
      if (err?.status === 409 && err?.code === 'CONCURRENCY_CONFLICT') {
        toast.error('Dữ liệu đã bị người khác thay đổi. Danh sách đã được tải lại, vui lòng thao tác lại.');
        return;
      }
      toast.error(err?.message || 'Không lưu được thay đổi.');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ORG_STRUCTURE_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['hrm-setup'] });
    },
  });
};

