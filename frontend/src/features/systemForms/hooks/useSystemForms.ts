import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { systemFormsService } from '../services/systemFormsService';

export const SYSTEM_FORMS_KEYS = {
  all: ['system-forms'] as const,
  screens: () => [...SYSTEM_FORMS_KEYS.all, 'screens'] as const,
  definition: (code: string) => [...SYSTEM_FORMS_KEYS.all, 'definition', code] as const,
  draft: (code: string) => [...SYSTEM_FORMS_KEYS.all, 'draft', code] as const,
  publishedSchema: (code: string) => [...SYSTEM_FORMS_KEYS.all, 'published-schema', code] as const,
  gridSchema: (code: string, gridKey: string) => [...SYSTEM_FORMS_KEYS.all, 'grid-schema', code, gridKey] as const,
  recordValues: (code: string, recordId: string) => [...SYSTEM_FORMS_KEYS.all, 'values', code, recordId] as const,
  bulkGridValues: (code: string, recordIds: string[]) => [...SYSTEM_FORMS_KEYS.all, 'bulk-values', code, recordIds.sort().join(',')] as const,
  collectionRows: (code: string, recordId: string, groupCode: string) => [...SYSTEM_FORMS_KEYS.all, 'collection-rows', code, recordId, groupCode] as const,
  collectionSummaries: (code: string, groupCode: string, recordIds: string[]) => [...SYSTEM_FORMS_KEYS.all, 'collection-summaries', code, groupCode, recordIds.sort().join(',')] as const,
};

export const useConfigurableScreens = () => {
  return useQuery({
    queryKey: SYSTEM_FORMS_KEYS.screens(),
    queryFn: () => systemFormsService.getConfigurableScreens(),
  });
};

export const useFormDefinition = (formCode: string) => {
  return useQuery({
    queryKey: SYSTEM_FORMS_KEYS.definition(formCode),
    queryFn: () => systemFormsService.getDefinition(formCode),
    enabled: !!formCode,
  });
};

export const useFormDraft = (formCode: string) => {
  return useQuery({
    queryKey: SYSTEM_FORMS_KEYS.draft(formCode),
    queryFn: () => systemFormsService.getDraft(formCode),
    enabled: !!formCode,
  });
};

export const useFormPublishedSchema = (formCode: string) => {
  return useQuery({
    queryKey: SYSTEM_FORMS_KEYS.publishedSchema(formCode),
    queryFn: () => systemFormsService.getPublishedSchema(formCode),
    enabled: !!formCode,
    staleTime: 5 * 60 * 1000, // cache 5 phút
  });
};

export const useFormGridSchema = (formCode: string, gridKey: string = 'STUDENT_QUICK_ENTRY') => {
  return useQuery({
    queryKey: SYSTEM_FORMS_KEYS.gridSchema(formCode, gridKey),
    queryFn: () => systemFormsService.getGridPublishedSchema(formCode, gridKey),
    enabled: !!formCode,
    staleTime: 5 * 60 * 1000,
  });
};

export const useCreateDraft = (formCode: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => systemFormsService.createDraft(formCode),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SYSTEM_FORMS_KEYS.draft(formCode) });
      toast.success('Khởi tạo bản nháp thành công.');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Không thể tạo bản nháp.');
    },
  });
};

export const useUpdateDraft = (formCode: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: any) => systemFormsService.updateDraft(formCode, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SYSTEM_FORMS_KEYS.draft(formCode) });
      toast.success('Đã lưu bản nháp cấu hình.');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Lỗi khi cập nhật bản nháp.');
    },
  });
};

export const usePublishDraft = (formCode: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => systemFormsService.publishDraft(formCode),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SYSTEM_FORMS_KEYS.all });
      toast.success('Xuất bản cấu hình biểu mẫu thành công!');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Không thể xuất bản cấu hình.');
    },
  });
};

export const useRollbackVersion = (formCode: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (targetVersion: number) => systemFormsService.rollback(formCode, targetVersion),
    onSuccess: (_, targetVersion) => {
      queryClient.invalidateQueries({ queryKey: SYSTEM_FORMS_KEYS.all });
      toast.success(`Đã hoàn nguyên về phiên bản #${targetVersion}`);
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Không thể hoàn nguyên phiên bản.');
    },
  });
};

export const useRecordCustomValues = (formCode: string, recordId?: string) => {
  return useQuery({
    queryKey: SYSTEM_FORMS_KEYS.recordValues(formCode, recordId || ''),
    queryFn: () => systemFormsService.getRecordValues(formCode, recordId!),
    enabled: !!formCode && !!recordId,
  });
};

export const useBulkGridValues = (formCode: string, recordIds: string[]) => {
  return useQuery({
    queryKey: SYSTEM_FORMS_KEYS.bulkGridValues(formCode, recordIds),
    queryFn: () => systemFormsService.queryGridValues(formCode, recordIds),
    enabled: !!formCode && recordIds.length > 0,
  });
};

export const useCustomCollectionRows = (formCode: string, recordId?: string, groupCode?: string) => {
  return useQuery({
    queryKey: SYSTEM_FORMS_KEYS.collectionRows(formCode, recordId || '', groupCode || ''),
    queryFn: () => systemFormsService.getCustomCollectionRows(formCode, recordId!, groupCode!),
    enabled: !!formCode && !!recordId && !!groupCode,
  });
};

export const useCollectionSummaries = (formCode: string, groupCode: string, recordIds: string[]) => {
  return useQuery({
    queryKey: SYSTEM_FORMS_KEYS.collectionSummaries(formCode, groupCode, recordIds),
    queryFn: () => systemFormsService.queryCollectionSummaries(formCode, groupCode, recordIds),
    enabled: !!formCode && !!groupCode && recordIds.length > 0,
  });
};
