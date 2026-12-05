/** Hồ sơ visa theo hồ sơ du học (PO-3 06/12/2026, US-KR-11) — khớp VisaCaseDtos.cs. */
export type VisaAttemptStatus =
  | 'Submitted'
  | 'SupplementRequested'
  | 'Interview'
  | 'Granted'
  | 'Refused'
  | 'Withdrawn';

export interface VisaAttemptDto {
  id: string;
  visaCaseId: string;
  attemptNo: number;
  submissionChannel: string;
  submittedOn: string;
  receiptNumber?: string | null;
  status: VisaAttemptStatus;
  supplementNote?: string | null;
  supplementDueDate?: string | null;
  interviewOn?: string | null;
  resultOn?: string | null;
  resultSource?: string | null;
  notes?: string | null;
  createdByName?: string | null;
  updatedByName?: string | null;
  resultRecordedByName?: string | null;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
  rowVersion?: string | null;
}

export interface VisaCaseDto {
  id: string;
  studentApplicationId: string;
  studentPartyId: string;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
  rowVersion?: string | null;
  attempts: VisaAttemptDto[];
}

export interface CreateVisaAttemptPayload {
  submissionChannel: string;
  /** yyyy-MM-dd */
  submittedOn: string;
  receiptNumber?: string | null;
  notes?: string | null;
}

export interface UpdateVisaAttemptProgressPayload {
  status: Extract<VisaAttemptStatus, 'Submitted' | 'SupplementRequested' | 'Interview' | 'Withdrawn'>;
  receiptNumber?: string | null;
  supplementNote?: string | null;
  supplementDueDate?: string | null;
  interviewOn?: string | null;
  notes?: string | null;
  rowVersion: string;
}

export interface RecordVisaResultPayload {
  status: Extract<VisaAttemptStatus, 'Granted' | 'Refused'>;
  resultOn: string;
  resultSource: string;
  notes?: string | null;
  rowVersion: string;
}

export const VISA_PERMISSIONS = {
  view: 'admission.visa.view',
  manage: 'admission.visa.manage',
  approve: 'admission.visa.approve',
} as const;

export const VISA_CLOSED_STATUSES: ReadonlySet<VisaAttemptStatus> = new Set(['Granted', 'Refused', 'Withdrawn']);
