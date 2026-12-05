/**
 * STUDENT-DIR-01 - Danh bạ Học viên (Student Directory).
 *
 * Kiểu dữ liệu phía Frontend, bám sát API contract (`/api/v1/students`).
 *
 * Lưu ý về phân trang:
 * - Query string dùng `pageNumber` + `pageSize` (backend bind vào `StudentDirectoryFilterQuery.PageNumber/PageSize`).
 * - Response `PagedResult<T>` serialize camelCase => { items, page, pageSize, totalItems, totalPages }.
 *
 * Lưu ý về RowVersion:
 * - Response: `rowVersion` là `byte[]` -> System.Text.Json serialize thành chuỗi Base64.
 * - Request (PUT /students/{partyId}): bắt buộc gửi key `rowVersion` (string Base64).
 */
import { PagedData } from '../../../types/api';

export const STUDENT_DIRECTORY_PERMISSIONS = {
  view: 'student.directory.view',
  manage: 'student.directory.manage',
  import: 'student.directory.import',
  export: 'student.directory.export',
  piiView: 'party.pii.view',
} as const;

/** Mã lỗi backend của module Student Directory (contract 3.2). */
export const STUDENT_DIRECTORY_ERROR_CODES = {
  notFound: 'NOT_FOUND',
  forbidden: 'FORBIDDEN',
  unauthorizedScope: 'UNAUTHORIZED_SCOPE',
  concurrencyConflict: 'CONCURRENCY_CONFLICT',
  duplicateCode: 'DUPLICATE_CODE',
  duplicateParty: 'DUPLICATE_PARTY',
  duplicateStudentRole: 'DUPLICATE_STUDENT_ROLE',
  duplicateBatchRequest: 'DUPLICATE_BATCH_REQUEST',
  validationError: 'VALIDATION_ERROR',
  invalidReferenceData: 'INVALID_REFERENCE_DATA',
  invalidGeography: 'INVALID_GEOGRAPHY',
  invalidFile: 'INVALID_FILE',
  batchTooLarge: 'BATCH_TOO_LARGE',
} as const;

/** Catalog MasterData dùng cho hồ sơ học viên (migration 0020). */
export const STUDENT_CATALOGS = {
  educationLevel: 'STUDENT_EDUCATION_LEVEL',
  degree: 'STUDENT_DEGREE',
  ethnicity: 'STUDENT_ETHNICITY',
  maritalStatus: 'STUDENT_MARITAL_STATUS',
  school: 'STUDENT_SCHOOL',
  familyRelationship: 'FAMILY_RELATIONSHIP',
  trainingStatus: 'STUDENT_TRAINING_STATUS',
  dossierMilestone: 'STUDENT_DOSSIER_MILESTONE',
  intakeTerm: 'STUDENT_INTAKE_TERM',
  targetSchool: 'STUDENT_TARGET_SCHOOL',
} as const;

export interface StudentDirectoryListItem {
  /** Khoá dòng cho DataGrid (bằng partyId). */
  id?: string;
  partyId: string;
  code: string;
  fullName: string;
  dateOfBirth?: string | null;
  age?: number | null;
  gender?: string | null;
  primaryPhone?: string | null;
  primaryEmail?: string | null;
  educationLevelName?: string | null;
  degreeName?: string | null;
  permanentProvinceName?: string | null;
  branchName?: string | null;
  businessUnitId?: string | null;
  businessUnitName?: string | null;
  lastContactDate?: string | null;
  status: string;
  legalEntityId: string;
  legalEntityName?: string | null;
  processingStaffEmployeeId?: string | null;
  processingStaffFullName?: string | null;
  processingStaffUserId?: string | null;
  salesOwnerEmployeeId?: string | null;
  salesOwnerEmployeeCode?: string | null;
  salesOwnerFullName?: string | null;
  salesOwnerUserId?: string | null;
  expectedDepartureMonth?: string | null;
  avatarDocumentId?: string | null;
  avatarUrl?: string | null;
  completenessScore?: number;
  completenessLevel?: string;
  missingFieldsCsv?: string | null;
  hasDataAnomaly?: boolean;
  anomalySummary?: string | null;
  duplicateSeverity?: string | null;
  duplicateCount?: number;
  /** Tiến độ hồ sơ theo checklist (migration 0038). */
  dossierProgressLevel?: 'NoChecklist' | 'OnTrack' | 'NeedsSupplement' | 'Overdue' | 'Completed';
  dossierProgressPercent?: number | null;
  dossierTotalItems?: number | null;
  dossierPassedItems?: number | null;
  dossierOverdueItems?: number | null;
  dossierNeedsSupplementItems?: number | null;
  dossierCurrentStage?: string | null;
  dossierNextDueDate?: string | null;
  dossierOverdueItemsCsv?: string | null;
  dossierTemplateName?: string | null;
  /** Ngày nhập học / trạng thái học viên / mốc tiến độ (migration 0039). */
  enrollmentDate?: string | null;
  trainingStatusItemId?: string | null;
  trainingStatusCode?: string | null;
  trainingStatusName?: string | null;
  dossierMilestoneItemId?: string | null;
  dossierMilestoneCode?: string | null;
  dossierMilestoneName?: string | null;
  dossierMilestoneOrder?: number | null;
  dossierMilestoneChangedAtUtc?: string | null;
  processingStaffCode?: string | null;
  /** Đợt 2 (migration 0040). */
  highSchoolAbsentDays?: number | null;
  intakeTermItemId?: string | null;
  intakeTermName?: string | null;
  targetSchoolItemId?: string | null;
  targetSchoolName?: string | null;
  visaResult?: string | null;
  visaResultDate?: string | null;
  departureDate?: string | null;
  passportExpiry?: string | null;
  dossierExpiringItems?: number | null;
  /** Giấy tờ đã đạt nhưng hết hiệu lực (0 khi đã có visa / đã bay). */
  dossierExpiredItems?: number | null;
  dossierNextExpiryDate?: string | null;
  updatedByName?: string | null;
  updatedAtUtc?: string | null;
  createdAtUtc?: string | null;
  /** Base64 của RowVersion 8 byte. */
  rowVersion?: string | null;
}

export interface StudentAddress {
  provinceUnitId?: string | null;
  provinceName?: string | null;
  wardUnitId?: string | null;
  wardName?: string | null;
  detail?: string | null;
}

export interface StudentAcademicResult {
  id?: string;
  educationLevel: string; // 'Đại học' | 'Cao đẳng'
  academicYear: number;
  gpa: number;
  gradingScale: number;
  /** Tên trường CĐ/ĐH (G17). */
  schoolName?: string | null;
  /** Ngành học (G17). */
  majorName?: string | null;
}

export interface StudentFamilyMember {
  id?: string;
  fullName: string;
  relationshipItemId?: string | null;
  relationshipName?: string | null;
  dateOfBirth?: string | null;
  occupation?: string | null;
  phoneNumber?: string | null;
  notes?: string | null;
}

export interface StudentFamilyIncomePeriod {
  id?: string;
  incomeYear: number;
  periodFromMonth: string; // MM/yyyy
  periodToMonth: string;   // MM/yyyy
  totalIncome: number;
  currencyCode: string;    // 'VND'
}

export interface StaffLookupItem {
  id: string;
  employeeCode: string;
  fullName: string;
  jobTitle?: string | null;
  department?: string | null;
  branchName?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  isSalesman: boolean;
  employeeRoleType?: string | null;
  userId?: string | null;
  username?: string | null;
}

export interface StudentDirectoryDetail {
  partyId: string;
  code: string;
  status: string;
  rowVersion?: string | null;

  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  nationality?: string | null;

  primaryPhone?: string | null;
  primaryEmail?: string | null;

  educationLevelItemId?: string | null;
  educationLevelName?: string | null;
  degreeItemId?: string | null;
  degreeName?: string | null;
  schoolItemId?: string | null;
  schoolName?: string | null;
  additionalCertificates?: string | null;

  ethnicityItemId?: string | null;
  ethnicityName?: string | null;
  maritalStatusItemId?: string | null;
  maritalStatusName?: string | null;

  lastContactDate?: string | null;

  emergencyContact1Name?: string | null;
  emergencyContact1Phone?: string | null;
  emergencyContact2Name?: string | null;
  emergencyContact2Phone?: string | null;

  notes?: string | null;

  permanentAddress?: StudentAddress | null;
  temporaryAddress?: StudentAddress | null;

  legalEntityId: string;
  legalEntityName?: string | null;
  businessUnitId?: string | null;
  businessUnitName?: string | null;
  branchId?: string | null;
  branchName?: string | null;

  // Extension V3
  studyAbroadAspiration?: string | null;
  expectedDepartureMonth?: string | null;
  enrollmentDate?: string | null;
  trainingStatusItemId?: string | null;
  trainingStatusName?: string | null;
  dossierMilestoneItemId?: string | null;
  dossierMilestoneName?: string | null;
  dossierMilestoneChangedAtUtc?: string | null;
  highSchoolAbsentDays?: number | null;
  intakeTermItemId?: string | null;
  intakeTermName?: string | null;
  targetSchoolItemId?: string | null;
  targetSchoolName?: string | null;
  visaResult?: string | null;
  visaResultDate?: string | null;
  departureDate?: string | null;
  passportNumber?: string | null;
  passportExpiryDate?: string | null;
  processingStaffEmployeeId?: string | null;
  processingStaffFullName?: string | null;
  processingStaffCode?: string | null;
  processingStaffJobTitle?: string | null;
  processingStaffUserId?: string | null;
  processingStaffName?: string | null;
  salesOwnerEmployeeId?: string | null;
  salesOwnerFullName?: string | null;
  salesOwnerCode?: string | null;
  salesOwnerJobTitle?: string | null;
  salesOwnerUserId?: string | null;
  salesOwnerName?: string | null;
  internalNotes?: string | null;
  graduationYear?: number | null;
  highSchoolGpaGrade10?: number | null;
  highSchoolGpaGrade11?: number | null;
  highSchoolGpaGrade12?: number | null;

  academicResults?: StudentAcademicResult[];
  familyMembers?: StudentFamilyMember[];
  familyIncomePeriods?: StudentFamilyIncomePeriod[];

  customFields?: Record<string, any> | null;

  avatarDocumentId?: string | null;
  avatarUrl?: string | null;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
}

export interface StudentAvatarUploadResult {
  documentId: string;
  avatarUrl: string;
  originalFileName: string;
  fileSizeBytes: number;
}

export interface StudentDirectoryDocument {
  documentId: string;
  title: string;
  originalFileName: string;
  contentType: string;
  fileSizeBytes: number;
  sha256Checksum: string;
  documentCategory: string;
  linkedByUserId: string;
  linkedAtUtc: string;
}

export interface StudentDirectoryLookupItem {
  partyId: string;
  code: string;
  fullName: string;
  dateOfBirth?: string | null;
  status?: string | null;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  isAlreadyStudent: boolean;
}

export interface StudentDirectoryFilterQuery {
  pageNumber?: number;
  pageSize?: number;
  searchTerm?: string;
  status?: string;
  legalEntityId?: string;
  businessUnitId?: string;
  branchId?: string;
  gender?: string;
  ageMin?: number;
  ageMax?: number;
  salesOwnerEmployeeId?: string;
  hasSalesOwner?: boolean;
  createdFrom?: string;
  createdTo?: string;
  updatedFrom?: string;
  updatedTo?: string;
  dataQualityFilter?: string;
  processingStaffEmployeeId?: string;
  hasProcessingStaff?: boolean;
  trainingStatusItemId?: string;
  dossierMilestoneItemId?: string;
  intakeTermItemId?: string;
  targetSchoolItemId?: string;
  /** Pending | Granted | Refused | Supplement | None */
  visaResult?: string;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
}

export interface StudentDirectoryLookupQuery {
  searchTerm?: string;
  limit?: number;
}

export interface StudentAddressRequest {
  provinceUnitId?: string | null;
  wardUnitId?: string | null;
  detail?: string | null;
}

export interface StudentProfileRequest {
  code?: string | null;
  firstName: string;
  lastName: string;
  dateOfBirth?: string | null;
  gender?: string | null;
  nationality?: string | null;
  phoneNumber?: string | null;
  email?: string | null;
  identificationType?: string | null;
  identificationNumber?: string | null;
  educationLevelItemId?: string | null;
  degreeItemId?: string | null;
  schoolItemId?: string | null;
  additionalCertificates?: string | null;
  ethnicityItemId?: string | null;
  maritalStatusItemId?: string | null;
  lastContactDate?: string | null;
  emergencyContact1Name?: string | null;
  emergencyContact1Phone?: string | null;
  emergencyContact2Name?: string | null;
  emergencyContact2Phone?: string | null;
  notes?: string | null;

  // Extension V3
  studyAbroadAspiration?: string | null;
  expectedDepartureMonth?: string | null;
  enrollmentDate?: string | null;
  trainingStatusItemId?: string | null;
  /** true: form hồ sơ gửi đầy đủ trường kế hoạch/visa/hộ chiếu. */
  replaceTrackingFields?: boolean;
  highSchoolAbsentDays?: number | null;
  intakeTermItemId?: string | null;
  targetSchoolItemId?: string | null;
  visaResult?: string | null;
  visaResultDate?: string | null;
  departureDate?: string | null;
  passportNumber?: string | null;
  passportExpiryDate?: string | null;
  processingStaffEmployeeId?: string | null;
  processingStaffUserId?: string | null;
  salesOwnerEmployeeId?: string | null;
  salesOwnerUserId?: string | null;
  internalNotes?: string | null;
  graduationYear?: number | null;
  highSchoolGpaGrade10?: number | null;
  highSchoolGpaGrade11?: number | null;
  highSchoolGpaGrade12?: number | null;

  academicResults?: StudentAcademicResult[];
  familyMembers?: StudentFamilyMember[];
  familyIncomePeriods?: StudentFamilyIncomePeriod[];

  customFields?: Record<string, any> | null;

  permanentAddress?: StudentAddressRequest | null;
  temporaryAddress?: StudentAddressRequest | null;
  legalEntityId: string;
  businessUnitId?: string | null;
  branchId?: string | null;
}

export interface CreateStudentRequest extends StudentProfileRequest {}

export interface UpdateStudentRequest extends StudentProfileRequest {
  /** Bắt buộc (BR10). Base64 của RowVersion hiện tại. */
  rowVersion: string;
}

export interface LinkExistingStudentRequest extends StudentProfileRequest {
  partyId: string;
}

export interface StudentBatchRowRequest extends StudentProfileRequest {
  rowIndex: number;
  /** null => tạo mới; có giá trị => cập nhật (dùng PUT /students/batch). */
  partyId?: string | null;
  /** Bắt buộc khi cập nhật (BR10). */
  rowVersion?: string | null;
}

export interface StudentBatchRequest {
  idempotencyKey: string;
  rows: StudentBatchRowRequest[];
}

export interface StudentFieldError {
  field: string;
  message: string;
}

export interface StudentBatchRowResult {
  rowIndex: number;
  success: boolean;
  partyId?: string | null;
  code?: string | null;
  errorCode?: string | null;
  message?: string | null;
  fieldErrors: StudentFieldError[];
}

export interface StudentBatchResult {
  total: number;
  succeeded: number;
  failed: number;
  results: StudentBatchRowResult[];
}

export type StudentPagedResult = PagedData<StudentDirectoryListItem>;

/** Options dùng chung cho các Select danh mục / địa lý. */
export interface LookupOption {
  value: string;
  label: string;
}

// ==========================================
// ENTERPRISE WORKSPACE EXTENSIONS
// (Khớp 100% với StudentDirectoryDtos.cs)
// ==========================================

export interface TopSalesmanKpi {
  rank: number;
  employeeId: string;
  employeeCode: string;
  fullName: string;
  jobTitle?: string | null;
  department?: string | null;
  studentCount: number;
  sharePercentage: number;
}

export interface StudentDataQualitySummary {
  completeCount: number;
  needsAttentionCount: number;
  /** Chỉ mức Incomplete (Complete + NeedsAttention + Incomplete = tổng). */
  incompleteCount: number;
  /** "Thiếu thông tin" = NeedsAttention + Incomplete — khớp bộ lọc dataQualityFilter=Incomplete. */
  missingInfoCount: number;
  missingContactCount: number;
  unassignedSalesCount: number;
  suspectedDuplicateCount: number;
  confirmedDuplicateCount: number;
  invalidDataCount: number;
}

export interface StudentDirectoryStats {
  totalStudents: number;
  activeCount: number;
  inactiveCount: number;
  newLast30DaysCount: number;
  maleCount: number;
  femaleCount: number;
  otherGenderCount: number;
  unspecifiedGenderCount: number;
  malePercentage: number;
  femalePercentage: number;
  averageAge: number | null;
  validDobCount: number;
  missingOrInvalidDobCount: number;
  referenceDate: string;
  topSalesmen: TopSalesmanKpi[];
  dataQuality: StudentDataQualitySummary;
}

export interface OrgFilterNode {
  id: string;
  code: string;
  name: string;
  parentId?: string | null;
}

export interface BranchFilterNode {
  id: string;
  code: string;
  name: string;
  legalEntityId: string;
  businessUnitId?: string | null;
}

export interface StudentOrgFilters {
  legalEntities: OrgFilterNode[];
  businessUnits: OrgFilterNode[];
  branches: BranchFilterNode[];
}

export interface CompletenessCriterion {
  key: string;
  label: string;
  weight: number;
  completed: boolean;
}

export interface StudentDuplicateMatch {
  partyId: string;
  code: string;
  fullName: string;
  dateOfBirth?: string | null;
  primaryPhone?: string | null;
  primaryEmail?: string | null;
  legalEntityName?: string | null;
  branchName?: string | null;
  matchSeverity: string;
  matchReason: string;
}

export interface StudentPartyRole {
  id: string;
  roleType: string;
  legalEntityId?: string | null;
  legalEntityName?: string | null;
  isActive: boolean;
  createdAtUtc: string;
}

export interface StudentPartyIdentification {
  id: string;
  identificationType: string;
  identificationNumber: string;
  issueDate?: string | null;
  expiryDate?: string | null;
  issuingAuthority?: string | null;
}

export interface StudentPartyRelationship {
  id: string;
  relationshipType: string;
  relatedPersonName?: string | null;
  phoneNumber?: string | null;
  occupation?: string | null;
  isEmergencyContact: boolean;
  isLegalGuardian: boolean;
  isFinancialSponsor: boolean;
  isActive: boolean;
}

export interface StudentRelatedApplication {
  id: string;
  applicationCode: string;
  targetMarket: string;
  intakeTerm: string;
  programName: string;
  status: string;
  legalEntityName?: string | null;
  createdAtUtc: string;
}

export interface StudentAuditTimelineItem {
  id: string;
  action: string;
  entityName: string;
  userName?: string | null;
  affectedColumns?: string | null;
  summaryJson?: string | null;
  createdAtUtc: string;
}

export interface StudentQuickView360 {
  profile: StudentDirectoryDetail;
  age?: number | null;
  createdByName?: string | null;
  updatedByName?: string | null;
  completenessScore: number;
  completenessLevel: string;
  completenessCriteria: CompletenessCriterion[];
  missingFields: string[];
  dataAnomalies: string[];
  duplicateMatches: StudentDuplicateMatch[];
  partyRoles: StudentPartyRole[];
  identifications: StudentPartyIdentification[];
  relationships: StudentPartyRelationship[];
  applications: StudentRelatedApplication[];
  documents: StudentDirectoryDocument[];
  auditTimeline: StudentAuditTimelineItem[];
}

export interface StudentDuplicatePair {
  primaryPartyId: string;
  primaryCode: string;
  primaryFullName: string;
  primaryDateOfBirth?: string | null;
  primaryPhone?: string | null;
  primaryEmail?: string | null;
  primaryLegalEntityName?: string | null;
  primaryBranchName?: string | null;
  duplicatePartyId: string;
  duplicateCode: string;
  duplicateFullName: string;
  duplicateDateOfBirth?: string | null;
  duplicatePhone?: string | null;
  duplicateEmail?: string | null;
  duplicateLegalEntityName?: string | null;
  duplicateBranchName?: string | null;
  matchSeverity: string;
  matchReason: string;
}

export interface WorkspaceViewConfig {
  filters?: StudentDirectoryFilterQuery;
  visibleColumns?: Record<string, boolean>;
  density?: 'compact' | 'comfortable';
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  pageSize?: number;
}

export interface UserWorkspaceView {
  id: string;
  workspaceKey: string;
  name: string;
  description?: string | null;
  icon?: string | null;
  isDefault: boolean;
  isPinned: boolean;
  configJson: string;
  displayOrder: number;
  rowVersion?: string | null;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
}

export interface SaveUserWorkspaceViewRequest {
  workspaceKey?: string;
  name: string;
  description?: string | null;
  icon?: string | null;
  isDefault: boolean;
  isPinned: boolean;
  configJson: string;
  displayOrder?: number;
  rowVersion?: string | null;
}

export interface BulkSelectionTargetItem {
  partyId: string;
  rowVersion?: string | null;
}

export interface BulkAssignSalesRequest {
  items: BulkSelectionTargetItem[];
  applyFiltered?: boolean;
  filter?: StudentDirectoryFilterQuery;
  excludedPartyIds?: string[];
  salesOwnerEmployeeId?: string | null;
  processingStaffEmployeeId?: string | null;
  updateProcessingStaff?: boolean;
  /** false => chỉ phân công cán bộ xử lý, giữ nguyên Sales. */
  updateSalesOwner?: boolean;
}

export interface BulkUpdateStatusRequest {
  items: BulkSelectionTargetItem[];
  applyFiltered?: boolean;
  filter?: StudentDirectoryFilterQuery;
  excludedPartyIds?: string[];
  status: string;
  reason?: string | null;
}

export interface BulkOperationRowResult {
  partyId: string;
  code?: string | null;
  fullName?: string | null;
  success: boolean;
  errorCode?: string | null;
  message?: string | null;
}

export interface BulkOperationResult {
  total: number;
  succeeded: number;
  failed: number;
  results: BulkOperationRowResult[];
}

export interface BulkQualityCheckRequest {
  partyIds: string[];
  applyFiltered?: boolean;
  filter?: StudentDirectoryFilterQuery;
}

export interface BulkQualityCheckRow {
  partyId: string;
  code: string;
  fullName: string;
  completenessScore: number;
  completenessLevel: string;
  missingFieldsCsv?: string | null;
  hasDataAnomaly: boolean;
  anomalySummary?: string | null;
  duplicateSeverity?: string | null;
}

export interface BulkQualityCheckResult {
  totalChecked: number;
  completeCount: number;
  needsAttentionCount: number;
  incompleteCount: number;
  anomalyCount: number;
  duplicateCount: number;
  items: BulkQualityCheckRow[];
}

export interface StudentExportRequest {
  filter?: StudentDirectoryFilterQuery;
  selectedPartyIds?: string[];
  columns?: string[];
  format?: 'xlsx' | 'csv';
}

export interface StudentImportParseResult {
  fileName: string;
  headers: string[];
  suggestedMappings: Record<string, string>;
  rows: Record<string, string>[];
  totalRows: number;
}

export interface StudentImportPreviewRequest {
  legalEntityId: string;
  businessUnitId?: string | null;
  branchId?: string | null;
  columnMappings: Record<string, string>;
  rows: Record<string, string>[];
}

export interface StudentImportPreviewRow {
  rowIndex: number;
  code?: string | null;
  lastName?: string | null;
  firstName?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  phoneNumber?: string | null;
  email?: string | null;
  identificationNumber?: string | null;
  salesOwnerCode?: string | null;
  isValid: boolean;
  isDuplicate: boolean;
  duplicateSeverity?: string | null;
  duplicateMessage?: string | null;
  errors: StudentFieldError[];
}

export interface StudentImportPreviewResult {
  total: number;
  validCount: number;
  duplicateCount: number;
  errorCount: number;
  rows: StudentImportPreviewRow[];
}

export interface StudentImportCommitRequest {
  idempotencyKey: string;
  legalEntityId: string;
  businessUnitId?: string | null;
  branchId?: string | null;
  skipDuplicates: boolean;
  columnMappings: Record<string, string>;
  rows: Record<string, string>[];
}
