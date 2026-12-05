import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { attachmentService } from '@/services/attachmentService';
import type { AttachmentDto } from '@/types/attachment';

/** Khoá cache React Query cho danh sách tài liệu của một entity. */
export const attachmentsQueryKey = (entityType: string, entityId?: number | null) =>
  ['attachments', entityType, entityId ?? null] as const;

/**
 * Danh sách tài liệu đính kèm của một entity.
 *
 * @param entityType Loại entity sở hữu, ví dụ `StudentProfile`.
 * @param entityId Id của entity. Khi `null`/`undefined` thì không gọi API
 *   (dùng cho form tạo mới, nơi tài liệu được staged cục bộ).
 */
export function useEntityAttachments(entityType: string, entityId?: number | null) {
  return useQuery<AttachmentDto[]>({
    queryKey: attachmentsQueryKey(entityType, entityId),
    queryFn: () => attachmentService.list(entityType, entityId as number),
    enabled: entityId !== undefined && entityId !== null && entityId > 0,
  });
}

/**
 * Mutation xóa tài liệu đính kèm.
 *
 * @param entityType Loại entity sở hữu.
 * @param entityId Id của entity (nếu có).
 */
export function useDeleteAttachment(entityType: string, entityId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (attachmentId: number) =>
      attachmentService.delete(attachmentId, entityType, entityId ?? undefined),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: attachmentsQueryKey(entityType, entityId),
      });
    },
  });
}

/**
 * Mutation tải lên nhiều tài liệu.
 */
export function useUploadAttachments(entityType: string, entityId?: number | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      files,
      onProgress,
    }: {
      files: File[];
      onProgress?: (percent: number) => void;
    }) =>
      attachmentService.uploadMultiple(
        files,
        entityType,
        entityId ?? undefined,
        undefined,
        onProgress,
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: attachmentsQueryKey(entityType, entityId),
      });
    },
  });
}
