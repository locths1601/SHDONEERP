import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { asApiError, isConflictError } from '@/components/common/QueryState';
import { STUDENT_DIRECTORY_QUERY_KEY } from '../studentDirectory/hooks/useStudentDirectory';
import { STUDENT_CHECKLIST_KEY } from '../studentChecklist/hooks';
import { studentFinanceService } from './service';
import type {
  InvoiceStatus,
  SaveStudentInvoiceRequest,
  SaveStudentSponsorshipRequest,
  SponsorshipPurpose,
  StudentInvoiceQuery,
} from './types';

export const STUDENT_FINANCE_KEY = ['student-finance'];

/** Hiển thị lỗi API; giữ thông điệp nghiệp vụ của máy chủ (kể cả 403 có giải thích). */
export const toastFinanceError = (err: unknown, fallback: string) => {
  const e = asApiError(err);
  if (isConflictError(err)) {
    toast.error('Dữ liệu đã được người khác cập nhật. Vui lòng tải lại rồi thử lại.');
    return;
  }
  if ((e.status === 403 || e.code === 'FORBIDDEN') && !e.message) {
    toast.error('Bạn không có quyền thực hiện thao tác này.');
    return;
  }
  toast.error(e.message || fallback);
};

const useInvalidateFinance = () => {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: STUDENT_FINANCE_KEY });
    // Danh bạ/phễu/tiến độ có thể phụ thuộc (cổng tài chính bảo lãnh).
    qc.invalidateQueries({ queryKey: STUDENT_CHECKLIST_KEY });
    qc.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
  };
};

/** Tải lại dữ liệu tài chính mới nhất (dùng cho nút "Tải lại mới nhất" khi gặp 409). */
export const useReloadFinance = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: STUDENT_FINANCE_KEY });
};

// ---------------- Tài chính bảo lãnh ----------------

export const useSponsorships = (partyId: string | null) =>
  useQuery({
    queryKey: [...STUDENT_FINANCE_KEY, 'sponsorships', partyId],
    queryFn: () => studentFinanceService.getSponsorships(partyId as string),
    enabled: Boolean(partyId),
  });

export const useSaveSponsorship = () => {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ partyId, purpose, payload }: { partyId: string; purpose: SponsorshipPurpose; payload: SaveStudentSponsorshipRequest }) =>
      studentFinanceService.saveSponsorship(partyId, purpose, payload),
    onSuccess: () => {
      invalidate();
      toast.success('Đã lưu hồ sơ tài chính bảo lãnh.');
    },
    onError: (err: unknown) => toastFinanceError(err, 'Không lưu được hồ sơ tài chính bảo lãnh.'),
  });
};

export const useDeleteSponsorship = () => {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ partyId, purpose }: { partyId: string; purpose: SponsorshipPurpose }) =>
      studentFinanceService.deleteSponsorship(partyId, purpose),
    onSuccess: () => {
      invalidate();
      toast.success('Đã xoá hồ sơ tài chính bảo lãnh.');
    },
    onError: (err: unknown) => toastFinanceError(err, 'Không xoá được.'),
  });
};

export const useAttachSponsorshipDocument = () => {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ partyId, purpose, file }: { partyId: string; purpose: SponsorshipPurpose; file: File }) =>
      studentFinanceService.attachSponsorshipDocument(partyId, purpose, file),
    onSuccess: () => {
      invalidate();
      toast.success('Đã đính kèm file dựng thu nhập – cam kết bảo lãnh.');
    },
    onError: (err: unknown) => toastFinanceError(err, 'Không tải được tệp.'),
  });
};

// ---------------- Invoice ----------------

export const useStudentInvoices = (partyId: string | null) =>
  useQuery({
    queryKey: [...STUDENT_FINANCE_KEY, 'student-invoices', partyId],
    queryFn: () => studentFinanceService.getStudentInvoices(partyId as string),
    enabled: Boolean(partyId),
  });

export const useInvoiceList = (query: StudentInvoiceQuery) =>
  useQuery({
    queryKey: [...STUDENT_FINANCE_KEY, 'invoices', query],
    queryFn: () => studentFinanceService.getInvoices(query),
    placeholderData: (prev) => prev,
  });

export const useSaveInvoice = () => {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ partyId, invoiceId, payload }: { partyId: string; invoiceId?: string | null; payload: SaveStudentInvoiceRequest }) =>
      invoiceId ? studentFinanceService.updateInvoice(invoiceId, payload) : studentFinanceService.createInvoice(partyId, payload),
    onSuccess: (_d, vars) => {
      invalidate();
      toast.success(vars.invoiceId ? 'Đã cập nhật invoice.' : 'Đã ghi nhận invoice.');
    },
    onError: (err: unknown) => toastFinanceError(err, 'Không lưu được invoice.'),
  });
};

export const useChangeInvoiceStatus = () => {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ invoiceId, status, transferDate, rowVersion }: { invoiceId: string; status: InvoiceStatus; transferDate?: string | null; rowVersion?: string | null }) =>
      studentFinanceService.changeInvoiceStatus(invoiceId, status, transferDate, rowVersion),
    onSuccess: () => {
      invalidate();
      toast.success('Đã cập nhật trạng thái invoice.');
    },
    onError: (err: unknown) => toastFinanceError(err, 'Không đổi được trạng thái invoice.'),
  });
};

export const useDeleteInvoice = () => {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: (invoiceId: string) => studentFinanceService.deleteInvoice(invoiceId),
    onSuccess: () => {
      invalidate();
      toast.success('Đã xoá invoice.');
    },
    onError: (err: unknown) => toastFinanceError(err, 'Không xoá được invoice.'),
  });
};

export const useAttachInvoiceDocument = () => {
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: ({ invoiceId, kind, file }: { invoiceId: string; kind: 'invoice' | 'payment-proof'; file: File }) =>
      studentFinanceService.attachInvoiceDocument(invoiceId, kind, file),
    onSuccess: (_d, vars) => {
      invalidate();
      toast.success(vars.kind === 'invoice' ? 'Đã đính kèm file invoice.' : 'Đã đính kèm chứng từ chuyển tiền.');
    },
    onError: (err: unknown) => toastFinanceError(err, 'Không tải được tệp.'),
  });
};
