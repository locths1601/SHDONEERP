import { apiClient } from '../../lib/apiClient';
import type {
  InvoiceStatus,
  SaveStudentInvoiceRequest,
  SaveStudentSponsorshipRequest,
  SponsorshipPurpose,
  StudentInvoiceListResult,
  StudentInvoiceQuery,
  StudentSponsorshipFile,
} from './types';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3110/api/v1';

/** Lấy tên file từ Content-Disposition (ưu tiên filename*=UTF-8''...). */
const fileNameFromHeader = (header: string | null, fallback: string) => {
  if (!header) return fallback;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].replace(/"/g, ''));
    } catch {
      /* dùng giá trị thường */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1] : fallback;
};

/** Tải file nhị phân từ API (kèm token), giữ tên file chuẩn do máy chủ đặt. */
export const downloadFromApi = async (path: string, fallbackName: string): Promise<{ fileName: string; fileCount?: number }> => {
  const token = localStorage.getItem('shd_access_token');
  const response = await fetch(`${BASE_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : undefined });
  if (!response.ok) {
    let message = 'Không tải được tệp.';
    let code: string | undefined;
    try {
      const body = await response.json();
      message = body?.message || body?.error?.message || message;
      code = body?.code || body?.error?.code;
    } catch {
      /* body không phải JSON */
    }
    const err = new Error(message) as Error & { status?: number; code?: string };
    err.status = response.status;
    err.code = code;
    throw err;
  }
  const fileName = fileNameFromHeader(response.headers.get('content-disposition'), fallbackName);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  const count = response.headers.get('x-file-count');
  return { fileName, fileCount: count ? Number(count) : undefined };
};

const upload = (path: string, file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  return apiClient.upload<string>(path, formData);
};

export const studentFinanceService = {
  // ---------------- Tài chính bảo lãnh ----------------
  getSponsorships: (partyId: string) => apiClient.get<StudentSponsorshipFile[]>(`/students/${partyId}/sponsorships`),

  saveSponsorship: (partyId: string, purpose: SponsorshipPurpose, payload: SaveStudentSponsorshipRequest) =>
    apiClient.put<string>(`/students/${partyId}/sponsorships/${purpose}`, payload),

  deleteSponsorship: (partyId: string, purpose: SponsorshipPurpose) =>
    apiClient.delete<string>(`/students/${partyId}/sponsorships/${purpose}`),

  attachSponsorshipDocument: (partyId: string, purpose: SponsorshipPurpose, file: File) =>
    upload(`/students/${partyId}/sponsorships/${purpose}/document`, file),

  // ---------------- Invoice ----------------
  getInvoices: (query: StudentInvoiceQuery) => {
    const params: Record<string, string | number> = {};
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') params[k] = v as string | number;
    });
    return apiClient.get<StudentInvoiceListResult>('/students/invoices', params);
  },

  getStudentInvoices: (partyId: string) => apiClient.get<StudentInvoiceListResult>(`/students/${partyId}/invoices`),

  createInvoice: (partyId: string, payload: SaveStudentInvoiceRequest) =>
    apiClient.post<string>(`/students/${partyId}/invoices`, payload),

  updateInvoice: (invoiceId: string, payload: SaveStudentInvoiceRequest) =>
    apiClient.put<string>(`/students/invoices/${invoiceId}`, payload),

  changeInvoiceStatus: (invoiceId: string, status: InvoiceStatus, transferDate?: string | null, rowVersion?: string | null) =>
    apiClient.post<string>(`/students/invoices/${invoiceId}/status`, { status, transferDate: transferDate || null, rowVersion: rowVersion || null }),

  deleteInvoice: (invoiceId: string) => apiClient.delete<string>(`/students/invoices/${invoiceId}`),

  attachInvoiceDocument: (invoiceId: string, kind: 'invoice' | 'payment-proof', file: File) =>
    upload(`/students/invoices/${invoiceId}/documents/${kind}`, file),

  // ---------------- Tên file chuẩn & ZIP (G21) ----------------
  downloadChecklistItem: (itemId: string, fallbackName: string) =>
    downloadFromApi(`/students/checklist-items/${itemId}/document/download`, fallbackName),

  exportChecklistZip: (partyId: string, options: { stageCode?: string; passedOnly?: boolean }) => {
    const qs = new URLSearchParams();
    if (options.stageCode) qs.set('stageCode', options.stageCode);
    if (options.passedOnly) qs.set('passedOnly', 'true');
    const q = qs.toString();
    return downloadFromApi(`/students/${partyId}/checklist/export-zip${q ? `?${q}` : ''}`, 'HoSo.zip');
  },
};
