import { apiClient } from '@/lib/apiClient';
import type { AttachmentDto } from '@/types/attachment';

/** Endpoint gốc của Document Foundation. */
const BASE_URL = '/documents';

/** Đọc access token từ localStorage (cùng khoá với `apiClient`). */
function readAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem('shd_access_token');
}

/** Trích thông điệp lỗi từ envelope chuẩn của backend `{ success, error: { message } }`. */
function extractErrorMessage(responseText: string, status: number): string {
  try {
    const parsed = JSON.parse(responseText) as {
      error?: { message?: string };
      message?: string;
    };
    return parsed.error?.message ?? parsed.message ?? `Tải lên thất bại (HTTP ${status}).`;
  } catch {
    return `Tải lên thất bại (HTTP ${status}).`;
  }
}

export const attachmentService = {
  /**
   * Danh sách tài liệu của một entity.
   */
  list: (entityType: string, entityId: number): Promise<AttachmentDto[]> => {
    return apiClient.get<AttachmentDto[]>(BASE_URL, { entityType, entityId });
  },

  /**
   * Tải lên nhiều tệp cho một entity.
   *
   * @param files Danh sách tệp cần tải lên.
   * @param entityType Loại entity sở hữu, ví dụ `StudentProfile`.
   * @param entityId Id của entity (bỏ trống nếu đang tạo mới).
   * @param _documentCategory Danh mục tài liệu (giữ cho tương thích; backend tự xử lý).
   * @param onProgress Callback tiến trình tải lên (0-100).
   * @param entityVersionId Phiên bản của entity (nếu entity có optimistic concurrency).
   */
  uploadMultiple: async (
    files: File[],
    entityType: string,
    entityId?: number,
    _documentCategory?: string,
    onProgress?: (percent: number) => void,
    entityVersionId?: number,
  ): Promise<AttachmentDto[]> => {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));
    formData.append('entityType', entityType);
    if (entityId !== undefined && entityId !== null) {
      formData.append('entityId', String(entityId));
    }
    if (entityVersionId !== undefined && entityVersionId !== null) {
      formData.append('entityVersionId', String(entityVersionId));
    }

    // Upload multipart dùng XMLHttpRequest để có tiến trình (fetch không hỗ trợ).
    // Cơ chế auth giống `apiClient`: Bearer token trong header Authorization.
    const token = readAccessToken();

    return new Promise<AttachmentDto[]>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${apiClientBaseUrl()}${BASE_URL}/upload`);

      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const payload = JSON.parse(xhr.responseText) as
              | { data?: AttachmentDto[] }
              | AttachmentDto[];
            const data = Array.isArray(payload) ? payload : (payload.data ?? []);
            onProgress?.(100);
            resolve(data);
          } catch {
            reject(new Error('Phản hồi tải lên không hợp lệ.'));
          }
          return;
        }
        reject(new Error(extractErrorMessage(xhr.responseText, xhr.status)));
      };

      xhr.onerror = () => reject(new Error('Lỗi mạng khi tải lên tệp.'));
      xhr.onabort = () => reject(new Error('Đã hủy tải lên tệp.'));

      xhr.send(formData);
    });
  },

  /**
   * Xóa (soft delete) tài liệu.
   */
  delete: (id: number, entityType?: string, entityId?: number): Promise<void> => {
    const params = new URLSearchParams();
    if (entityType) params.append('entityType', entityType);
    if (entityId !== undefined && entityId !== null) params.append('entityId', String(entityId));

    const query = params.toString();
    return apiClient.delete<void>(`${BASE_URL}/${id}${query ? `?${query}` : ''}`);
  },

  /**
   * Tải tệp xuống máy người dùng.
   */
  download: async (id: number, fileName: string): Promise<void> => {
    const blob = await downloadBlob(`${BASE_URL}/${id}/download`);
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = fileName || `document-${id}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  /**
   * Mở tài liệu trong tab mới để xem trực tiếp.
   */
  openViewerInNewTab: (id: number): void => {
    const token = readAccessToken();
    const url = new URL(`${apiClientBaseUrl()}${BASE_URL}/${id}/download`, window.location.origin);
    if (token) {
      url.searchParams.set('access_token', token);
    }
    window.open(url.toString(), '_blank', 'noopener,noreferrer');
  },
};

/** Base URL của API, khớp với `apiClient`. */
function apiClientBaseUrl(): string {
  return import.meta.env.VITE_API_BASE_URL || 'http://localhost:3110/api/v1';
}

/** Tải nội dung file dạng Blob (không đi qua envelope JSON của backend). */
async function downloadBlob(path: string): Promise<Blob> {
  const token = readAccessToken();
  const response = await fetch(`${apiClientBaseUrl()}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    throw new Error(`Tải tệp thất bại (HTTP ${response.status}).`);
  }

  return response.blob();
}
