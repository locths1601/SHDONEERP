import type { EOfficeFileKind } from './types';

/**
 * Danh sách định dạng cho phép — bản sao của `EOfficeFilePolicy` ở máy chủ để báo lỗi trước khi tải (BT-F02).
 * Máy chủ vẫn kiểm lại; lệch nhau thì máy chủ thắng.
 */
export const EOFFICE_DOCUMENT_MAX_BYTES = 20 * 1024 * 1024;
export const EOFFICE_VIDEO_MAX_BYTES = 500 * 1024 * 1024;

const KIND_BY_EXTENSION: Record<string, EOfficeFileKind> = {
  jpg: 'Image', jpeg: 'Image', png: 'Image', gif: 'Image', webp: 'Image', heic: 'Image', heif: 'Image',
  mp4: 'Video', webm: 'Video', mov: 'Video', m4v: 'Video', avi: 'Video', mkv: 'Video', wmv: 'Video',
  pdf: 'Pdf',
  doc: 'Office', docx: 'Office', xls: 'Office', xlsx: 'Office', ppt: 'Office', pptx: 'Office', odt: 'Office', ods: 'Office', odp: 'Office',
  zip: 'Other', rar: 'Other', '7z': 'Other', txt: 'Other', csv: 'Other',
};

export const EOFFICE_ACCEPT = Object.keys(KIND_BY_EXTENSION).map((e) => `.${e}`).join(',');

export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot < 0 ? '' : fileName.slice(dot + 1).toLowerCase();
}

export function kindOf(fileName: string): EOfficeFileKind | null {
  return KIND_BY_EXTENSION[extensionOf(fileName)] ?? null;
}

/** Thông điệp lỗi tiếng Việt, hoặc `null` khi tệp hợp lệ. */
export function validateFile(file: { name: string; size: number }): string | null {
  const kind = kindOf(file.name);
  if (!kind) return `Không nhận định dạng tệp "${extensionOf(file.name) || 'không có đuôi'}".`;
  if (file.size <= 0) return 'Tệp rỗng.';
  const max = kind === 'Video' ? EOFFICE_VIDEO_MAX_BYTES : EOFFICE_DOCUMENT_MAX_BYTES;
  if (file.size > max) return `Tệp ${file.name} vượt quá ${max / (1024 * 1024)} MB.`;
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}
