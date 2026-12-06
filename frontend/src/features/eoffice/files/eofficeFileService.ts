import { API_BASE_URL, apiClient } from '@/lib/apiClient';
import type { EOfficeAttachment, EOfficeFileVariant, EOfficeMediaToken, EOfficeUploadSession } from './types';

/** API tệp đính kèm của một lane Văn phòng số (EO-M1). `basePath` vd. `/eoffice/newsfeed`. */
export function eofficeFileService(basePath: string) {
  return {
    createUpload: (payload: { legalEntityId: string; fileName: string; sizeBytes: number }) =>
      apiClient.post<EOfficeUploadSession>(`${basePath}/uploads`, payload),

    getUpload: (uploadId: string) => apiClient.get<EOfficeUploadSession>(`${basePath}/uploads/${uploadId}`),

    /** Gửi một phần tệp dạng byte thô. */
    uploadChunk: (uploadId: string, index: number, chunk: Blob) =>
      apiClient.request<EOfficeUploadSession>(`${basePath}/uploads/${uploadId}/chunks/${index}`, {
        method: 'PUT',
        body: chunk,
        headers: { 'Content-Type': 'application/octet-stream' },
      }),

    completeUpload: (uploadId: string) => apiClient.post<EOfficeAttachment>(`${basePath}/uploads/${uploadId}/complete`),

    cancelUpload: (uploadId: string) => apiClient.delete<void>(`${basePath}/uploads/${uploadId}`),

    mediaTokens: (attachmentIds: string[]) =>
      apiClient.post<EOfficeMediaToken[]>(`${basePath}/attachments/media-tokens`, { attachmentIds }),
  };
}

/** URL xem tệp bằng mã xem (dùng cho thẻ img / video / iframe — không cần header đăng nhập). */
export function eofficeMediaUrl(token: string, variant: EOfficeFileVariant = 'Original', download = false): string {
  const params = new URLSearchParams();
  if (variant !== 'Original') params.set('variant', variant);
  if (download) params.set('download', 'true');
  const query = params.toString();
  return `${API_BASE_URL}/eoffice/media/${encodeURIComponent(token)}${query ? `?${query}` : ''}`;
}
