import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { crmSlaService } from './slaService';
import { slaErrorMessage } from './slaHelpers';
import { CRM_KEYS } from './hooks';
import type { CrmSlaPolicyDto, CrmSlaViolationQuery, SaveCrmAssignmentPoolRequest } from './slaTypes';

export const CRM_SLA_KEYS = {
  all: ['crm', 'sla'] as const,
  policies: ['crm', 'sla', 'policies'] as const,
  pools: ['crm', 'sla', 'pools'] as const,
  pool: (id: string) => ['crm', 'sla', 'pools', 'detail', id] as const,
  violations: ['crm', 'sla', 'violations'] as const,
  /** Nằm dưới CRM_KEYS.leads → tự làm mới khi ghi tư vấn / giao lead / đổi trạng thái (các mutation lead invalidate CRM_KEYS.leads). */
  leadSla: (leadId: string) => [...CRM_KEYS.leads, 'sla', leadId] as const,
};

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s === 403 || s === 404) && count < 1;
};

export const toastSlaError = (err: unknown, fallback: string) => {
  const e = (err ?? {}) as { traceId?: string };
  toast.error(slaErrorMessage(err, fallback), e.traceId ? { description: `Mã tra cứu: ${e.traceId}` } : undefined);
};

/** Đồng hồ cho đếm ngược (mặc định 30 giây / lần). */
export const useNowTick = (intervalMs = 30_000) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
};

export const useLeadSla = (leadId: string | null | undefined) =>
  useQuery({
    queryKey: CRM_SLA_KEYS.leadSla(leadId ?? ''),
    queryFn: () => crmSlaService.getLeadSla(leadId as string),
    enabled: Boolean(leadId),
    retry: noRetryOn4xx,
    // Số phút làm việc còn lại do backend tính — làm mới định kỳ khi trang đang mở.
    refetchInterval: 60_000,
  });

export const useSlaPolicies = (enabled = true) =>
  useQuery({ queryKey: CRM_SLA_KEYS.policies, queryFn: () => crmSlaService.getPolicies(), retry: noRetryOn4xx, staleTime: 30_000, enabled });

/** Lưu nhiều mức (Hot / Warm / Cold) tuần tự — mỗi mức là một upsert. Lỗi do drawer xử lý. */
export const useSaveSlaPolicies = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (items: CrmSlaPolicyDto[]) => {
      for (const item of items) await crmSlaService.savePolicy(item);
      return items.length;
    },
    onSuccess: (n) => {
      toast.success(n > 1 ? `Đã lưu ${n} mức SLA` : 'Đã lưu chính sách SLA', { description: 'Áp dụng cho các lần giao lead tiếp theo.' });
    },
    // Lưu dở (một mức lỗi) vẫn làm mới để thấy phần đã lưu + rowVersion mới.
    onSettled: () => void qc.invalidateQueries({ queryKey: CRM_SLA_KEYS.policies }),
  });
};

export const useSlaPools = (businessUnitId?: string | null) =>
  useQuery({
    queryKey: [...CRM_SLA_KEYS.pools, 'list', businessUnitId ?? null],
    queryFn: () => crmSlaService.getPools(businessUnitId),
    retry: noRetryOn4xx,
    staleTime: 30_000,
  });

export const useSlaPool = (id: string | null) =>
  useQuery({
    queryKey: CRM_SLA_KEYS.pool(id ?? ''),
    queryFn: () => crmSlaService.getPool(id as string),
    enabled: Boolean(id),
    retry: noRetryOn4xx,
    staleTime: 0,
  });

/** Lỗi do drawer xử lý (trùng mã / xung đột phiên bản / thành viên thiếu quyền hiện trong form). */
export const useSaveSlaPool = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string | null; payload: SaveCrmAssignmentPoolRequest }) =>
      id ? crmSlaService.updatePool(id, payload) : crmSlaService.createPool(payload),
    onSuccess: (data, v) => {
      toast.success(v.id ? `Đã lưu nhóm ${v.payload.code}` : `Đã tạo nhóm ${v.payload.code}`);
      void qc.invalidateQueries({ queryKey: [...CRM_SLA_KEYS.pools, 'list'] });
      if (data?.id) qc.setQueryData(CRM_SLA_KEYS.pool(data.id), data);
    },
  });
};

export const useSlaViolations = (q: CrmSlaViolationQuery, enabled = true) =>
  useQuery({
    queryKey: [...CRM_SLA_KEYS.violations, q],
    queryFn: () => crmSlaService.getViolations(q),
    retry: noRetryOn4xx,
    enabled,
  });
