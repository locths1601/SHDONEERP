import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import type { SelectOption } from '@/components/common';
import { apiClient } from '@/lib/apiClient';
import { employeeService } from '@/services/employeeService';
import { hrmSetupService } from '@/features/hrm-setup/services/hrmSetupService';
import { useOrgUnitPositions, useResolvedGradeScale, useSuggestedManager } from '@/features/hrm-setup/orgStructure';
import { usePayComponents } from '@/features/hrm-legal/api';
import type { ContractTypeInfo, WorkForm } from './onboardingForm';

interface LegalEntityOption { id: string; name: string; code: string }
interface BranchOption { id: string; name: string; code: string; legalEntityId: string }
interface ManagerOption { id: string; fullName: string; employeeCode: string; jobTitle: string }

/** Danh mục cho màn tiếp nhận — theo pháp nhân / đơn vị / chức vụ đang chọn. */
export function useOnboardingLookups(work: WorkForm, enabled: boolean, rehireEmployeeId?: string) {
  const le = work.legalEntityId || undefined;

  const { data: legalEntities = [] } = useQuery<LegalEntityOption[]>({
    queryKey: ['lookup-legal-entities'],
    queryFn: async () => (await apiClient.get<LegalEntityOption[]>('/organization/legal-entities/lookup')) || [],
    enabled,
  });
  const { data: branches = [] } = useQuery<BranchOption[]>({
    queryKey: ['lookup-branches', le],
    queryFn: async () => (await apiClient.get<BranchOption[]>(`/organization/branches/lookup?legalEntityId=${le}`)) || [],
    enabled: enabled && Boolean(le),
  });
  const { data: managers = [] } = useQuery<ManagerOption[]>({
    queryKey: ['lookup-managers'],
    queryFn: async () => (await apiClient.get<ManagerOption[]>('/hrm/employees/lookup?onlyActive=true')) || [],
    enabled,
  });
  const { data: codePreview } = useQuery({
    queryKey: ['employee-code-preview', le, work.branchId, work.joinedDate],
    queryFn: () => employeeService.getCodePreview({ legalEntityId: work.legalEntityId, branchId: work.branchId, hireDate: work.joinedDate }),
    enabled: enabled && Boolean(le),
  });

  // Danh mục chức vụ / chức danh / bậc theo đơn vị (HRM-SETUP-001 mục 11)
  const { data: unitPositions = [], isLoading: positionsLoading } = useOrgUnitPositions(
    { orgUnitId: work.orgUnitId || undefined, asOfDate: work.joinedDate || undefined },
    enabled && Boolean(work.orgUnitId)
  );
  const { data: jobs = [] } = useQuery({
    queryKey: ['hrm-setup', 'jobs', 'active-options', le],
    queryFn: () => hrmSetupService.list('jobs', { includeInactive: false, legalEntityId: le }),
    enabled: enabled && Boolean(le),
    staleTime: 60_000,
  });
  const { data: gradeScale } = useResolvedGradeScale(work.orgUnitId || undefined);
  const { data: suggestedManager } = useSuggestedManager(
    work.orgUnitPositionId || undefined,
    work.joinedDate || undefined,
    rehireEmployeeId
  );
  const { data: payComponents = [] } = usePayComponents(le, enabled && Boolean(le));
  const { data: contractTypeRows = [] } = useQuery({
    queryKey: ['hrm-setup', 'contract-types', 'active-options', le],
    queryFn: () => hrmSetupService.list('contract-types', { includeInactive: false, legalEntityId: le }),
    enabled: enabled && Boolean(le),
    staleTime: 60_000,
  });
  const { data: employeeStatusRows = [], isLoading: statusesLoading, isError: statusesError } = useQuery({
    queryKey: ['hrm-setup', 'employee-statuses', 'active-options'],
    queryFn: () => hrmSetupService.list('employee-statuses', { includeInactive: false }),
    enabled,
    staleTime: 60_000,
  });
  const { data: employmentTypeRows = [], isLoading: employmentTypesLoading, isError: employmentTypesError } = useQuery({
    queryKey: ['hrm-setup', 'employment-types', 'active-options', le],
    queryFn: () => hrmSetupService.list('employment-types', { includeInactive: false, legalEntityId: le }),
    enabled: enabled && Boolean(le),
    staleTime: 60_000,
  });

  const STATUS_CODE_TO_VALUE: Record<string, string> = {
    ACTIVE: 'Active',
    PROBATION: 'Probation',
    ON_LEAVE: 'OnLeave',
    RESIGNED: 'Resigned',
  };

  const contractTypes: ContractTypeInfo[] = useMemo(
    () =>
      (contractTypeRows as any[]).map((t) => ({
        code: String(t.code), name: String(t.name), isProbation: Boolean(t.isProbation),
        hasFixedTerm: t.hasFixedTerm !== false, minMonths: t.minMonths ?? null, maxProbationDays: t.maxProbationDays ?? null,
      })),
    [contractTypeRows]
  );

  const employeeStatusOptions: { value: string; label: string; badgeTone?: string }[] = useMemo(() => {
    const onboardingItems = (employeeStatusRows as any[]).filter((s) => s.allowedOnOnboarding !== false);
    if (onboardingItems.length > 0) {
      return onboardingItems.map((s) => {
        const code = String(s.code ?? '');
        return {
          value: STATUS_CODE_TO_VALUE[code.toUpperCase()] ?? code,
          label: String(s.name ?? code),
          badgeTone: s.badgeTone ? String(s.badgeTone) : undefined,
        };
      });
    }
    return [];
  }, [employeeStatusRows]);

  const employmentTypeOptions: SelectOption[] = useMemo(
    () =>
      (employmentTypeRows as any[]).map((t) => ({
        value: String(t.code),
        label: String(t.name),
        sublabel: t.requiresLaborContract === false ? 'Không bắt buộc HĐLĐ' : String(t.code),
      })),
    [employmentTypeRows]
  );

  const selectedPosition = unitPositions.find((p) => p.id === work.orgUnitPositionId);
  const positionIsFull = Boolean(
    selectedPosition?.headcountQuota != null && selectedPosition.occupiedCount >= selectedPosition.headcountQuota
  );
  const allowedGrades = useMemo(() => {
    const grades = gradeScale?.grades ?? [];
    const min = grades.find((g) => g.id === selectedPosition?.minGradeId)?.rank;
    const max = grades.find((g) => g.id === selectedPosition?.maxGradeId)?.rank;
    return grades.filter((g) => (min == null || g.rank >= min) && (max == null || g.rank <= max));
  }, [gradeScale, selectedPosition]);

  const options = useMemo(() => {
    const legalEntityOptions: SelectOption[] = legalEntities.map((x) => ({ value: x.id, label: x.name, sublabel: x.code }));
    const branchOptions: SelectOption[] = [
      { value: '', label: 'Trụ sở chính' },
      ...branches.map((b) => ({ value: b.id, label: b.name, sublabel: b.code })),
    ];
    const managerOptions: SelectOption[] = [
      { value: '', label: 'Chưa chỉ định' },
      ...managers.map((m) => ({ value: m.id, label: `${m.fullName} (${m.employeeCode})`, sublabel: m.jobTitle })),
    ];
    const positionOptions: SelectOption[] = unitPositions
      .filter((p) => p.isActive)
      .map((p) => {
        const full = p.headcountQuota != null && p.occupiedCount >= p.headcountQuota;
        return {
          value: p.id,
          label: p.name,
          sublabel:
            p.headcountQuota == null
              ? `${p.positionTypeName}${p.occupiedCount ? ` · ${p.occupiedCount} người` : ''}`
              : `${p.positionTypeName} · ${p.occupiedCount}/${p.headcountQuota}${full ? ' · đã đủ định biên' : ''}`,
        };
      });
    const jobOptions: SelectOption[] = jobs.map((j) => ({ value: j.id, label: j.name, sublabel: (j.jobFamilyName as string) || undefined }));
    const gradeOptions: SelectOption[] = allowedGrades.map((g) => ({ value: g.id, label: g.name }));
    const contractTypeOptions: SelectOption[] = contractTypes.map((t) => ({ value: t.code, label: t.name }));
    return {
      legalEntityOptions,
      branchOptions,
      managerOptions,
      positionOptions,
      jobOptions,
      gradeOptions,
      contractTypeOptions,
      employeeStatusOptions,
      employmentTypeOptions,
    };
  }, [legalEntities, branches, managers, unitPositions, jobs, allowedGrades, contractTypes, employeeStatusOptions, employmentTypeOptions]);

  return {
    legalEntities,
    codePreview,
    unitPositions,
    positionsLoading,
    jobs,
    gradeScale,
    suggestedManager,
    payComponents,
    contractTypes,
    employeeStatusOptions,
    employmentTypeOptions,
    statusesLoading,
    statusesError,
    employmentTypesLoading,
    employmentTypesError,
    selectedPosition,
    positionIsFull,
    options,
  };
}

export type OnboardingLookups = ReturnType<typeof useOnboardingLookups>;
