import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { workTaskService, type TaskAction } from './service';
import type { SaveRecurrenceRequest, SaveReviewRuleRequest, SaveTaskRequest, TaskQuery } from './types';

export const TASKS_KEY = ['work-tasks'];
export const RECURRENCES_KEY = ['work-task-recurrences'];
export const REVIEW_RULES_KEY = ['work-task-review-rules'];

/** Hiển thị lỗi API chuẩn {code, message} — 403 / 409 có thông điệp riêng (Rule 25). */
export const toastTaskError = (err: any, fallback = 'Thao tác không thành công.') => {
  if (err?.status === 403 || err?.code === 'FORBIDDEN') {
    toast.error(err?.message || 'Bạn không có quyền thực hiện thao tác này.');
    return;
  }
  if (err?.code === 'CONCURRENCY_CONFLICT') {
    toast.error('Dữ liệu đã được người khác cập nhật. Vui lòng tải lại rồi thử lại.');
    return;
  }
  toast.error(err?.message || fallback, err?.traceId ? { description: `Mã tra cứu: ${err.traceId}` } : undefined);
};

// ------------------------------------------------------------------ queries

export const useTasks = (query: TaskQuery) =>
  useQuery({
    queryKey: [...TASKS_KEY, 'list', query],
    queryFn: () => workTaskService.getTasks(query),
    placeholderData: keepPreviousData,
  });

export const useTask = (id: string | null) =>
  useQuery({
    queryKey: [...TASKS_KEY, 'detail', id],
    queryFn: () => workTaskService.getTask(id as string),
    enabled: Boolean(id),
  });

export const useMyDay = (date: string, enabled = true) =>
  useQuery({
    queryKey: [...TASKS_KEY, 'my-day', date],
    queryFn: () => workTaskService.getMyDay(date),
    enabled,
  });

/** Nhắc việc "Cần chú ý" — tự làm mới mỗi 2 phút để không bỏ sót. */
export const useAttention = (enabled = true) =>
  useQuery({
    queryKey: [...TASKS_KEY, 'attention'],
    queryFn: () => workTaskService.getAttention(),
    enabled,
    refetchInterval: 1000 * 120,
  });

export const useRelationTypes = () =>
  useQuery({
    queryKey: ['work-task-relation-types'],
    queryFn: () => workTaskService.getRelationTypes(),
    staleTime: 1000 * 60 * 30,
  });

export const useRelationTargets = (entityType: string | null, q: string, enabled = true) =>
  useQuery({
    queryKey: ['work-task-relation-targets', entityType, q],
    queryFn: () => workTaskService.searchRelationTargets(entityType as string, q || undefined),
    enabled: Boolean(entityType) && enabled,
    staleTime: 1000 * 60,
  });

export const useReviewFlowPreview = (params: { assigneeUserId?: string | null; orgUnitId?: string | null; priority?: string }, enabled: boolean) =>
  useQuery({
    queryKey: [...TASKS_KEY, 'flow-preview', params],
    queryFn: () => workTaskService.previewReviewFlow(params),
    enabled,
  });

export const useRecurrences = (params: { searchTerm?: string; isActive?: boolean }) =>
  useQuery({
    queryKey: [...RECURRENCES_KEY, 'list', params],
    queryFn: () => workTaskService.getRecurrences(params),
  });

export const useRecurrence = (id: string | null) =>
  useQuery({
    queryKey: [...RECURRENCES_KEY, 'detail', id],
    queryFn: () => workTaskService.getRecurrence(id as string),
    enabled: Boolean(id),
  });

export const useReviewRules = (searchTerm?: string) =>
  useQuery({
    queryKey: [...REVIEW_RULES_KEY, searchTerm ?? ''],
    queryFn: () => workTaskService.getReviewRules(searchTerm),
  });

export const useWorkload = (params: { from?: string; to?: string; searchTerm?: string }) =>
  useQuery({
    queryKey: [...TASKS_KEY, 'workload', params],
    queryFn: () => workTaskService.getWorkload(params),
    placeholderData: keepPreviousData,
  });

export const usePeriodReport = (params: { periodType: string; anchorDate?: string; orgUnitId?: string; userId?: string }) =>
  useQuery({
    queryKey: [...TASKS_KEY, 'period-report', params],
    queryFn: () => workTaskService.getPeriodReport(params),
    placeholderData: keepPreviousData,
  });

/** Chuỗi xu hướng của cả nhóm qua N kỳ gần nhất (tab Tổng quan). */
export const usePeriodTrend = (params: { periodType: string; anchorDate?: string; orgUnitId?: string; userId?: string; periods?: number }) =>
  useQuery({
    queryKey: [...TASKS_KEY, 'period-report', 'trend', params],
    queryFn: () => workTaskService.getPeriodTrend(params),
    placeholderData: keepPreviousData,
  });

/** Chi tiết một người trong hai kỳ — chỉ tải khi dòng được mở. */
export const usePeriodUserDetail = (userId: string | null, params: { periodType: string; anchorDate?: string }) =>
  useQuery({
    queryKey: [...TASKS_KEY, 'period-report', 'user', userId, params],
    queryFn: () => workTaskService.getPeriodUserDetail(userId as string, params),
    enabled: Boolean(userId),
  });

// ------------------------------------------------------------------ mutations

const useInvalidate = () => {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: TASKS_KEY });
    qc.invalidateQueries({ queryKey: RECURRENCES_KEY });
  };
};

export const useSaveTask = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string | null; payload: SaveTaskRequest }) =>
      id ? workTaskService.updateTask(id, payload) : workTaskService.createTask(payload),
    onSuccess: (_d, vars) => {
      invalidate();
      toast.success(vars.id ? 'Đã cập nhật công việc.' : 'Đã tạo công việc.');
    },
    onError: (err) => toastTaskError(err),
  });
};

const ACTION_SUCCESS: Record<TaskAction, string> = {
  start: 'Đã bắt đầu công việc.',
  block: 'Đã ghi nhận khó khăn.',
  unblock: 'Công việc tiếp tục.',
  submit: 'Đã nộp kết quả.',
  cancel: 'Đã huỷ công việc.',
  reopen: 'Đã mở lại công việc.',
  delete: 'Đã xoá công việc.',
};

export const useTaskAction = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, action, note, rowVersion }: { id: string; action: TaskAction; note?: string; rowVersion: string }) =>
      workTaskService.action(id, action, { note, rowVersion }),
    onSuccess: (_d, vars) => {
      invalidate();
      toast.success(ACTION_SUCCESS[vars.action]);
    },
    onError: (err) => toastTaskError(err),
  });
};

export const useTaskDecision = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, kind, accepted, note, rowVersion }: { id: string; kind: 'review' | 'approve'; accepted: boolean; note?: string; rowVersion: string }) =>
      kind === 'review'
        ? workTaskService.review(id, { accepted, note, rowVersion })
        : workTaskService.approve(id, { accepted, note, rowVersion }),
    onSuccess: (_d, vars) => {
      invalidate();
      toast.success(
        vars.kind === 'review'
          ? vars.accepted ? 'Đã xác nhận rà soát đạt.' : 'Đã trả lại công việc.'
          : vars.accepted ? 'Đã phê duyệt kết quả.' : 'Đã từ chối kết quả.'
      );
    },
    onError: (err) => toastTaskError(err),
  });
};

export const useAddWorkLog = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof workTaskService.addWorkLog>[1] }) =>
      workTaskService.addWorkLog(id, payload),
    onSuccess: () => {
      invalidate();
      toast.success('Đã ghi nhật ký tiến độ.');
    },
    onError: (err) => toastTaskError(err),
  });
};

export const useSaveRecurrence = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string | null; payload: SaveRecurrenceRequest }) =>
      id ? workTaskService.updateRecurrence(id, payload) : workTaskService.createRecurrence(payload),
    onSuccess: (_d, vars) => {
      invalidate();
      toast.success(vars.id ? 'Đã cập nhật công việc định kỳ.' : 'Đã tạo công việc định kỳ và sinh các lần sắp tới.');
    },
    onError: (err) => toastTaskError(err),
  });
};

export const useRecurrenceCommand = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, command, rowVersion }: { id: string; command: 'pause' | 'resume' | 'generate' | 'delete'; rowVersion: string }) => {
      if (command === 'generate') {
        const r = await workTaskService.generateRecurrence(id);
        return `Đã sinh ${r.createdCount} công việc.`;
      }
      if (command === 'delete') {
        await workTaskService.deleteRecurrence(id, rowVersion);
        return 'Đã xoá mẫu định kỳ.';
      }
      await workTaskService.setRecurrenceActive(id, command === 'resume', rowVersion);
      return command === 'resume' ? 'Đã tiếp tục công việc định kỳ.' : 'Đã tạm dừng công việc định kỳ.';
    },
    onSuccess: (msg) => {
      invalidate();
      toast.success(msg);
    },
    onError: (err) => toastTaskError(err),
  });
};

export const useSaveReviewRule = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string | null; payload: SaveReviewRuleRequest }) =>
      id ? workTaskService.updateReviewRule(id, payload) : workTaskService.createReviewRule(payload),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: REVIEW_RULES_KEY });
      toast.success(vars.id ? 'Đã cập nhật quy tắc.' : 'Đã tạo quy tắc.');
    },
    onError: (err) => toastTaskError(err),
  });
};

export const useDeleteReviewRule = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, rowVersion }: { id: string; rowVersion: string }) => workTaskService.deleteReviewRule(id, rowVersion),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: REVIEW_RULES_KEY });
      toast.success('Đã xoá quy tắc.');
    },
    onError: (err) => toastTaskError(err),
  });
};
