/** Đợt 3 hồ sơ học viên (migration 0041): tài chính bảo lãnh (G20/G06), invoice học phí trường (G25). */

export type SponsorshipPurpose = 'School' | 'Visa';

export const SPONSORSHIP_PURPOSE_LABELS: Record<SponsorshipPurpose, string> = {
  School: 'Hồ sơ trường',
  Visa: 'Hồ sơ visa',
};

export interface StudentSponsorshipFile {
  id: string;
  partyId: string;
  purpose: SponsorshipPurpose;
  sponsorFamilyMemberId?: string | null;
  sponsorName?: string | null;
  sponsorRelationshipName?: string | null;
  incomeSource?: string | null;
  documentId?: string | null;
  documentFileName?: string | null;
  preparedDate?: string | null;
  preparedByEmployeeId?: string | null;
  preparedByName?: string | null;
  note?: string | null;
  updatedAtUtc?: string | null;
  isSponsorIdentified: boolean;
}

export interface SaveStudentSponsorshipRequest {
  sponsorFamilyMemberId?: string | null;
  sponsorName?: string | null;
  incomeSource?: string | null;
  preparedDate?: string | null;
  preparedByEmployeeId?: string | null;
  note?: string | null;
}

export type InvoiceStatus = 'NotReceived' | 'Received' | 'AwaitingPayment' | 'Paid' | 'SchoolConfirmed';

/** Trạng thái theo Excel SHD › Danh mục cột G. */
export const INVOICE_STATUS_OPTIONS: { value: InvoiceStatus; label: string; tone: string }[] = [
  { value: 'NotReceived', label: 'Chưa nhận invoice', tone: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  { value: 'Received', label: 'Đã nhận invoice', tone: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300' },
  { value: 'AwaitingPayment', label: 'Chờ thanh toán', tone: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' },
  { value: 'Paid', label: 'Đã thanh toán', tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' },
  { value: 'SchoolConfirmed', label: 'Trường đã xác nhận', tone: 'bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300' },
];

export const isPaymentStatus = (s: InvoiceStatus) => s === 'Paid' || s === 'SchoolConfirmed';

export interface StudentSchoolInvoice {
  id: string;
  partyId: string;
  studentCode?: string | null;
  studentFullName?: string | null;
  targetSchoolItemId?: string | null;
  targetSchoolName?: string | null;
  intakeTermItemId?: string | null;
  intakeTermName?: string | null;
  invoiceNumber?: string | null;
  receivedDate?: string | null;
  dueDate?: string | null;
  currency: string;
  amount?: number | null;
  exchangeRate?: number | null;
  exchangeRateDate?: string | null;
  exchangeRateSource?: string | null;
  amountVnd?: number | null;
  transferDate?: string | null;
  status: InvoiceStatus;
  isOverdue: boolean;
  daysToDue?: number | null;
  invoiceDocumentId?: string | null;
  invoiceDocumentFileName?: string | null;
  paymentProofDocumentId?: string | null;
  paymentProofFileName?: string | null;
  paymentConfirmedByName?: string | null;
  paymentConfirmedAtUtc?: string | null;
  schoolConfirmedByName?: string | null;
  schoolConfirmedAtUtc?: string | null;
  note?: string | null;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
  rowVersion?: string | null;
}

export interface StudentInvoiceSummary {
  totalCount: number;
  notReceivedCount: number;
  receivedCount: number;
  awaitingPaymentCount: number;
  paidCount: number;
  schoolConfirmedCount: number;
  overdueCount: number;
  dueSoonCount: number;
  outstandingVnd: number;
  paidVnd: number;
}

export interface StudentInvoiceListResult {
  summary: StudentInvoiceSummary;
  items: StudentSchoolInvoice[];
  totalCount: number;
  pageNumber: number;
  pageSize: number;
}

export interface StudentInvoiceQuery {
  partyId?: string;
  searchTerm?: string;
  status?: InvoiceStatus | '';
  intakeTermItemId?: string;
  targetSchoolItemId?: string;
  dueFilter?: 'Overdue' | 'DueSoon' | 'Open' | '';
  pageNumber?: number;
  pageSize?: number;
}

export interface SaveStudentInvoiceRequest {
  targetSchoolItemId?: string | null;
  intakeTermItemId?: string | null;
  invoiceNumber?: string | null;
  receivedDate?: string | null;
  dueDate?: string | null;
  currency?: string | null;
  amount?: number | null;
  exchangeRate?: number | null;
  exchangeRateDate?: string | null;
  exchangeRateSource?: string | null;
  note?: string | null;
  status?: InvoiceStatus | null;
  rowVersion?: string | null;
}

export const STUDENT_INVOICE_PERMISSIONS = {
  view: 'student.invoice.view',
  manage: 'student.invoice.manage',
  confirmPayment: 'student.invoice.confirm_payment',
} as const;

export const FINANCE_CATALOGS = {
  intakeTerm: 'STUDENT_INTAKE_TERM',
  targetSchool: 'STUDENT_TARGET_SCHOOL',
} as const;

export const formatMoney = (value?: number | null, currency = 'VND') =>
  value === null || value === undefined
    ? '—'
    : `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: currency === 'VND' ? 0 : 2 }).format(value)} ${currency}`;
