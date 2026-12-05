/**
 * Checklist hồ sơ học viên — khớp StudentChecklistDtos.cs (migration 20261112_0038).
 * Ngày (DateOnly phía server) được trao đổi dạng 'yyyy-MM-dd' hoặc ISO.
 */

export const CHECKLIST_PERMISSIONS = {
  templateView: 'student.checklist_template.view',
  templateManage: 'student.checklist_template.manage',
  templateApprove: 'student.checklist_template.approve',
  studentManage: 'student.directory.manage',
} as const;

export type ChecklistTemplateStatus = 'Draft' | 'Published' | 'Retired';
export type RequirementLevel = 'Required' | 'Conditional' | 'Optional';
export type SubmissionTiming = 'AtIntake' | 'Later';
export type ChecklistItemStatus = 'Pending' | 'Submitted' | 'Passed' | 'NeedsSupplement' | 'NotApplicable';
export type DossierProgressLevel = 'NoChecklist' | 'OnTrack' | 'NeedsSupplement' | 'Overdue' | 'Completed';

export const TEMPLATE_STATUS_LABELS: Record<ChecklistTemplateStatus, string> = {
  Draft: 'Bản nháp',
  Published: 'Đang ban hành',
  Retired: 'Ngừng áp dụng',
};

export const REQUIREMENT_LEVEL_LABELS: Record<RequirementLevel, string> = {
  Required: 'Bắt buộc',
  Conditional: 'Nếu có',
  Optional: 'Khuyến khích',
};

export const SUBMISSION_TIMING_LABELS: Record<SubmissionTiming, string> = {
  AtIntake: 'Nộp khi tiếp nhận',
  Later: 'Bổ sung sau',
};

export const ITEM_STATUS_LABELS: Record<ChecklistItemStatus, string> = {
  Pending: 'Chưa nộp',
  Submitted: 'Đã nộp – chờ kiểm tra',
  Passed: 'Đạt',
  NeedsSupplement: 'Cần bổ sung',
  NotApplicable: 'Không áp dụng',
};

export const PROGRESS_LEVEL_LABELS: Record<DossierProgressLevel, string> = {
  NoChecklist: 'Chưa áp checklist',
  OnTrack: 'Đúng tiến độ',
  NeedsSupplement: 'Cần bổ sung',
  Overdue: 'Quá hạn',
  Completed: 'Hoàn tất',
};

export const MARKET_OPTIONS = [
  { value: 'KOREA', label: 'Hàn Quốc' },
  { value: 'JAPAN', label: 'Nhật Bản' },
  { value: 'GERMANY', label: 'Đức' },
  { value: 'TAIWAN', label: 'Đài Loan' },
  { value: 'AUSTRALIA', label: 'Úc' },
  { value: 'OTHER', label: 'Khác' },
];

export interface ChecklistTemplateListItem {
  id: string;
  code: string;
  versionNo: number;
  name: string;
  marketCode: string;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  description?: string | null;
  sourceDocument?: string | null;
  status: ChecklistTemplateStatus;
  effectiveFrom: string;
  effectiveTo?: string | null;
  publishedAtUtc?: string | null;
  publishedByName?: string | null;
  stageCount: number;
  itemCount: number;
  requiredItemCount: number;
  appliedStudentCount: number;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
  rowVersion: string;
}

export interface ChecklistTemplateStage {
  id?: string;
  code: string;
  name: string;
  description?: string | null;
  displayOrder: number;
  startOffsetDays: number;
  dueOffsetDays: number;
}

export interface ChecklistTemplateItem {
  id?: string;
  stageId?: string;
  stageCode: string;
  documentCode: string;
  documentName: string;
  requirement?: string | null;
  requirementLevel: RequirementLevel;
  submissionTiming: SubmissionTiming;
  dueOffsetDays?: number | null;
  effectiveDueOffsetDays?: number;
  validityDays?: number | null;
  fileNamePattern?: string | null;
  displayOrder: number;
}

export interface ChecklistTemplateDetail extends Omit<ChecklistTemplateListItem, 'stageCount' | 'itemCount' | 'requiredItemCount'> {
  stages: ChecklistTemplateStage[];
  items: ChecklistTemplateItem[];
}

export interface SaveChecklistTemplateRequest {
  code: string;
  name: string;
  marketCode: string;
  legalEntityId?: string | null;
  description?: string | null;
  sourceDocument?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  stages: ChecklistTemplateStage[];
  items: ChecklistTemplateItem[];
  rowVersion?: string | null;
}

export interface ApplicableChecklistTemplate {
  id: string;
  code: string;
  versionNo: number;
  name: string;
  marketCode: string;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  baseDate?: string | null;
  isLegalEntitySpecific: boolean;
}

export interface StudentChecklistItem {
  id: string;
  stageCode: string;
  stageName: string;
  stageOrder: number;
  stageStartDate: string;
  documentCode: string;
  documentName: string;
  requirement?: string | null;
  requirementLevel: RequirementLevel;
  submissionTiming: SubmissionTiming;
  dueDate: string;
  validityDays?: number | null;
  fileNamePattern?: string | null;
  displayOrder: number;
  status: ChecklistItemStatus;
  issuedDate?: string | null;
  expiryDate?: string | null;
  isExpired: boolean;
  isCounted: boolean;
  isOverdue: boolean;
  receivedDate?: string | null;
  receivedByName?: string | null;
  checkedAtUtc?: string | null;
  checkedByName?: string | null;
  note?: string | null;
  documentId?: string | null;
  updatedAtUtc?: string | null;
  rowVersion: string;
}

export interface StudentChecklist {
  partyId: string;
  studentCode: string;
  fullName?: string | null;
  legalEntityId: string;
  profileEnrollmentDate?: string | null;
  profileCreatedAtUtc: string;
  checklistId?: string | null;
  templateId?: string | null;
  templateCode?: string | null;
  templateName?: string | null;
  templateVersionNo?: number | null;
  checklistEnrollmentDate?: string | null;
  appliedAtUtc?: string | null;
  appliedByName?: string | null;
  countedItems?: number | null;
  passedItems?: number | null;
  dueItems?: number | null;
  overdueItems?: number | null;
  needsSupplementItems?: number | null;
  submittedItems?: number | null;
  progressPercent?: number | null;
  currentStageName?: string | null;
  nextDueDate?: string | null;
  progressLevel?: DossierProgressLevel | null;
  overdueItemsCsv?: string | null;
  referenceDate: string;
  rowVersion?: string | null;
  items: StudentChecklistItem[];
}

export interface ApplyStudentChecklistRequest {
  templateId?: string | null;
  enrollmentDate?: string | null;
}

export interface BulkApplyStudentChecklistRequest {
  partyIds: string[];
  templateId?: string | null;
  enrollmentDate?: string | null;
}

export interface UpdateStudentChecklistItemRequest {
  status: ChecklistItemStatus;
  issuedDate?: string | null;
  receivedDate?: string | null;
  note?: string | null;
  rowVersion: string;
}

// ---------------------------------------------------------------------------
// Trạng thái học viên & mốc tiến độ hồ sơ (migration 0039)
// ---------------------------------------------------------------------------

export const TRACKING_CATALOGS = {
  trainingStatus: 'STUDENT_TRAINING_STATUS',
  dossierMilestone: 'STUDENT_DOSSIER_MILESTONE',
} as const;

export interface DossierMilestoneHistory {
  id: string;
  fromItemId?: string | null;
  fromName?: string | null;
  toItemId: string;
  toName?: string | null;
  isBackward: boolean;
  note?: string | null;
  changedByName?: string | null;
  changedAtUtc: string;
}

export interface StudentDossierTracking {
  partyId: string;
  enrollmentDate?: string | null;
  trainingStatusItemId?: string | null;
  trainingStatusCode?: string | null;
  trainingStatusName?: string | null;
  dossierMilestoneItemId?: string | null;
  dossierMilestoneCode?: string | null;
  dossierMilestoneName?: string | null;
  dossierMilestoneOrder?: number | null;
  dossierMilestoneChangedAtUtc?: string | null;
  processingStaffEmployeeId?: string | null;
  processingStaffFullName?: string | null;
  salesOwnerEmployeeId?: string | null;
  salesOwnerFullName?: string | null;
  history: DossierMilestoneHistory[];
}

// ---------------------------------------------------------------------------
// Phễu KPI hồ sơ (migration 0040)
// ---------------------------------------------------------------------------
export interface DossierFunnelSummary {
  totalStudents: number;
  overdueCount: number;
  dueSoonCount: number;
  /** Học viên còn cần giấy tờ có giấy tờ đã đạt nhưng hết hiệu lực. */
  expiredDocsCount?: number;
  expiringSoonCount: number;
  noChecklistCount: number;
  noProcessingStaffCount: number;
  visaGrantedCount: number;
  departedCount: number;
  referenceDate: string;
}

export interface DossierFunnelBucket {
  itemId?: string | null;
  code: string;
  name: string;
  displayOrder: number;
  studentCount: number;
}

export interface DossierFunnel {
  summary: DossierFunnelSummary;
  milestones: DossierFunnelBucket[];
  trainingStatuses: DossierFunnelBucket[];
}

export const VISA_RESULT_LABELS: Record<string, string> = {
  Pending: 'Chờ kết quả',
  Granted: 'Có visa',
  Refused: 'Bị từ chối',
  Supplement: 'Bổ sung hồ sơ',
};

