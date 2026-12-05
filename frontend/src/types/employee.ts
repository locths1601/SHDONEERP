export type EmployeeRoleType = 'Salesman' | 'ProcessingOfficer' | 'Teacher' | 'Accountant' | 'Manager' | 'Other';
export type EmploymentType = 'PERMANENT' | 'PART_TIME' | 'SEASONAL' | 'SHORT_TERM' | 'COLLABORATOR' | 'INTERN' | 'FullTime' | 'PartTime' | 'Probation' | 'Contractor' | (string & {});
export type EmployeeStatus = 'Active' | 'Probation' | 'OnLeave' | 'Resigned' | (string & {});

export interface EmployeeItem {
  id: string;
  employeeCode: string;
  partyId: string;
  userId?: string | null;
  username?: string | null;
  isUserActive?: boolean | null;
  firstName: string;
  lastName: string;
  fullName: string;
  dateOfBirth?: string | null;
  gender?: string | null;
  nationality?: string | null;
  legalEntityId: string;
  legalEntityName: string;
  legalEntityCode?: string | null;
  businessUnitId?: string | null;
  businessUnitName?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  branchCode?: string | null;
  orgUnitId?: string | null;
  department: string;
  positionId?: string | null;
  jobTitle: string;
  jobGradeId?: string | null;
  jobGrade?: string | null;
  employeeRoleType: EmployeeRoleType;
  employmentType: EmploymentType;
  employmentTypeName?: string | null;
  directManagerEmployeeId?: string | null;
  directManagerFullName?: string | null;
  joinedDate?: string | null;
  status: EmployeeStatus;
  statusName?: string | null;
  statusTone?: string | null;
  isSalesman: boolean;
  maxActiveLeads: number;
  isAutoLeadAssigned: boolean;
  notes?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  citizenId?: string | null;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
  /** P0 0080: phiên bản hồ sơ (base64) — gửi lại khi ngưng sử dụng để chống ghi đè (409). */
  rowVersion?: string | null;
  /** E4: nhãn nhắc việc trên dòng — ContractExpiring, ProbationEnding, ContractUnsigned, NoContract (cách nhau dấu phẩy). */
  alertKinds?: string | null;
  /** Số ngày còn lại gần nhất của HĐ / thử việc (âm = quá hạn). */
  alertDaysLeft?: number | null;
  pendingActionCount?: number;
  /** Lưới danh sách: MST / số sổ BHXH / CCCD bị che (•) khi không có quyền thông tin nhạy cảm. */
  taxCode?: string | null;
  socialInsuranceNumber?: string | null;
  positionName?: string | null;
  assignmentFrom?: string | null;
  currentContractNumber?: string | null;
  currentContractTypeName?: string | null;
  currentContractFrom?: string | null;
  currentContractTo?: string | null;
  /** E5 — ngày làm việc cuối đã ghi nhận nhưng chưa qua ("Sắp nghỉ"). */
  scheduledLastDay?: string | null;
}

export interface EmployeeLookup {
  id: string;
  employeeCode: string;
  fullName: string;
  jobTitle: string;
  department: string;
  employeeRoleType: EmployeeRoleType;
  isSalesman: boolean;
  maxActiveLeads: number;
  isAutoLeadAssigned: boolean;
  userId?: string | null;
  branchName?: string | null;
  legalEntityName?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
}

export interface EmployeeFilterQuery {
  page?: number;
  pageSize?: number;
  searchTerm?: string;
  legalEntityId?: string;
  branchId?: string;
  department?: string;
  employeeRoleType?: string;
  status?: string;
  isSalesman?: boolean;
  /** E4 — chip lọc nhanh: ContractExpiring | ProbationEnding | ContractIssue | PendingAction. */
  quickFilter?: string;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
}

export interface CreateEmployeeRequest {
  employeeCode: string;
  firstName: string;
  lastName: string;
  email?: string;
  phoneNumber?: string;
  citizenId?: string;
  citizenIdIssueDate?: string;
  citizenIdIssuingAuthority?: string;
  nationality?: string;
  religionItemId?: string;
  maritalStatusItemId?: string;
  dateOfBirth?: string;
  gender?: string;
  legalEntityId: string;
  businessUnitId?: string;
  branchId?: string;
  orgUnitId?: string;
  userId?: string;
  department: string;
  positionId?: string;
  jobTitle: string;
  jobGradeId?: string;
  jobGrade?: string;
  /** Danh mục S3: chức vụ theo bộ phận (bắt buộc chọn đơn vị trước). */
  orgUnitPositionId?: string;
  /** Chức danh; bỏ trống = chức danh gợi ý của chức vụ. */
  jobId?: string;
  /** Bậc trong thang áp dụng cho đơn vị. */
  gradeId?: string;
  /** Lý do khi chức vụ đã đủ định biên (DEC-ORG-04). */
  overQuotaReason?: string;
  employeeRoleType: EmployeeRoleType;
  employmentType: EmploymentType;
  directManagerEmployeeId?: string;
  joinedDate?: string;
  status: EmployeeStatus;
  isSalesman: boolean;
  maxActiveLeads: number;
  isAutoLeadAssigned: boolean;
  notes?: string;
}

export interface UpdateEmployeeRequest {
  /** Xử lý kết quả trùng khi đổi CCCD / SĐT / email / họ tên / ngày sinh. */
  duplicateResolution?: { ignoredPartyIds: string[]; reason?: string };
  firstName: string;
  lastName: string;
  email?: string;
  phoneNumber?: string;
  citizenId?: string;
  dateOfBirth?: string;
  gender?: string;
  legalEntityId: string;
  businessUnitId?: string;
  branchId?: string;
  orgUnitId?: string;
  userId?: string;
  department: string;
  positionId?: string;
  jobTitle: string;
  jobGradeId?: string;
  jobGrade?: string;
  employeeRoleType: EmployeeRoleType;
  employmentType: EmploymentType;
  directManagerEmployeeId?: string;
  joinedDate?: string;
  status: EmployeeStatus;
  isSalesman: boolean;
  maxActiveLeads: number;
  isAutoLeadAssigned: boolean;
  notes?: string;
}

// -------------------------------------------------------------
// HRM 360° & Lifecycle Types
// -------------------------------------------------------------
export interface EmployeeMaster360 {
  id: string;
  employeeCode: string;
  partyId: string;
  userId?: string | null;
  username?: string | null;
  isUserActive?: boolean | null;
  partyCode: string;
  firstName: string;
  lastName: string;
  fullName: string;
  dateOfBirth?: string | null;
  gender?: string | null;
  nationality?: string | null;
  religionItemId?: string | null;
  religionName?: string | null;
  maritalStatusItemId?: string | null;
  maritalStatusName?: string | null;
  citizenId?: string | null;
  citizenIdIssueDate?: string | null;
  citizenIdIssuingAuthority?: string | null;

  currentEmploymentId?: string | null;
  legalEntityId: string;
  legalEntityName: string;
  legalEntityCode?: string | null;

  currentAssignmentId?: string | null;
  businessUnitId?: string | null;
  businessUnitName?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  departmentName: string;
  teamName?: string | null;
  positionId?: string | null;
  positionTitle: string;
  jobGradeId?: string | null;
  jobGrade?: string | null;
  reportingManagerEmployeeId?: string | null;
  directManagerFullName?: string | null;

  employmentType: EmploymentType;
  employmentTypeName?: string | null;
  employmentStatus: string;
  hireDate?: string | null;
  employeeStatus: EmployeeStatus;
  employeeStatusName?: string | null;
  employeeStatusTone?: string | null;
  isSalesman: boolean;
  maxActiveLeads: number;
  isAutoLeadAssigned: boolean;
  notes?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  createdAtUtc: string;
  updatedAtUtc?: string | null;
}

export interface EmployeeAddress {
  id: string;
  employeeId: string;
  addressType: 'PermanentResidence' | 'TemporaryResidence' | 'CurrentContact' | 'EmergencyContact';
  provinceUnitId?: string | null;
  provinceName?: string | null;
  wardUnitId?: string | null;
  wardName?: string | null;
  addressLine: string;
  contactPersonName?: string | null;
  contactPhoneNumber?: string | null;
  relationship?: string | null;
  isPrimary: boolean;
  createdAtUtc: string;
}

export interface EmploymentContract {
  id: string;
  employmentId: string;
  contractNumber: string;
  contractType: string;
  signDate: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  signerRepresentativeName?: string | null;
  documentId?: string | null;
  documentFileName?: string | null;
  status: string;
  notes?: string | null;
  amendmentCount: number;
  createdAtUtc: string;
}

export interface CompensationComponent {
  id: string;
  packageId: string;
  componentType: string;
  componentName: string;
  amount: number;
  frequency: string;
  isTaxable: boolean;
  notes?: string | null;
}

export interface CompensationPackage {
  id: string;
  employmentId: string;
  packageName: string;
  currency: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  status: string;
  approvalDate?: string | null;
  changeReason?: string | null;
  totalGrossAmount: number;
  components?: CompensationComponent[];
}

export interface EmploymentEvent {
  id: string;
  eventCode: string;
  effectiveDate: string;
  decisionNumber?: string | null;
  reason?: string | null;
  createdAtUtc: string;
  actorUsername?: string | null;
}

export interface EmployeeDetail360Response {
  master: EmployeeMaster360;
  addresses: EmployeeAddress[];
  contracts: EmploymentContract[];
  compensationPackages: CompensationPackage[];
  events: EmploymentEvent[];
}

export interface CreateEmployeeAddressRequest {
  addressType: string;
  provinceUnitId?: string;
  wardUnitId?: string;
  addressLine: string;
  contactPersonName?: string;
  contactPhoneNumber?: string;
  relationship?: string;
  isPrimary: boolean;
}

export interface CreateWorkAssignmentRequest {
  employmentId?: string;
  orgUnitId?: string;
  businessUnitId?: string;
  branchId?: string;
  departmentName: string;
  teamName?: string;
  positionId?: string;
  positionTitle: string;
  jobGradeId?: string;
  jobGrade?: string;
  reportingManagerEmployeeId?: string;
  isPrimary: boolean;
  effectiveFrom: string;
  changeReason?: string;
}

export interface CreateEmploymentContractRequest {
  employmentId?: string;
  contractNumber: string;
  contractType: string;
  signDate: string;
  effectiveFrom: string;
  effectiveTo?: string;
  signerRepresentativeName?: string;
  documentId?: string;
  status: string;
  notes?: string;
}

export interface CreateContractAmendmentRequest {
  amendmentNumber: string;
  signDate: string;
  effectiveFrom: string;
  contentSummary: string;
  documentId?: string;
}

export interface CreateCompensationPackageRequest {
  employmentId?: string;
  packageName: string;
  currency: string;
  effectiveFrom: string;
  effectiveTo?: string;
  changeReason?: string;
  components: Array<{
    /** Khoản trong danh mục khoản lương / phụ cấp (E3). */
    payComponentTypeId?: string | null;
    /** % lương cơ bản (khoản tính theo %). */
    percent?: number | null;
    componentType: string;
    componentName: string;
    amount: number;
    frequency?: string;
    isTaxable?: boolean;
    notes?: string;
  }>;
  /** Lương đóng BHXH do HR sửa; bỏ trống = tự tính (DEC-EMP-08). */
  insuranceSalary?: number | null;
  insuranceSalaryReason?: string | null;
}

export interface TerminateEmploymentRequest {
  /** Quan hệ lao động cần chấm dứt; bắt buộc khi nhân sự có nhiều quan hệ lao động đang hiệu lực. */
  employmentId?: string;
  endDate: string;
  reason: string;
  revokeUserAccessImmediately: boolean;
}

export interface WorkAssignmentItem {
  id: string;
  employmentId: string;
  legalEntityName: string;
  businessUnitName?: string | null;
  branchName?: string | null;
  departmentName: string;
  teamName?: string | null;
  positionId?: string | null;
  positionTitle: string;
  jobGradeId?: string | null;
  jobGrade?: string | null;
  reportingManagerEmployeeId?: string | null;
  reportingManagerFullName?: string | null;
  isPrimary: boolean;
  effectiveFrom: string;
  effectiveTo?: string | null;
  changeReason?: string | null;
  createdAtUtc: string;
}

export interface EmployeeAsOfDateDto {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  legalEntityId: string;
  legalEntityName: string;
  departmentName: string;
  positionTitle: string;
  employmentType: string;
  employmentStatus: string;
  /** Loại HĐ có hiệu lực tại ngày tra cứu. */
  contractTypeName?: string | null;
  reportingManagerFullName?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  teamName?: string | null;
  jobGrade?: string | null;
}

export interface EnterpriseContractItem {
  id: string;
  employmentId: string;
  employeeId: string;
  employeeCode: string;
  employeeFullName: string;
  legalEntityName: string;
  department: string;
  contractNumber: string;
  contractType: string;
  /** Tên loại HĐ theo danh mục (mã cũ đã được dịch). */
  contractTypeName?: string | null;
  /** Nhóm thống kê: Probation | FixedTerm | Indefinite | Other. */
  contractCategory?: 'Probation' | 'FixedTerm' | 'Indefinite' | 'Other';
  signDate: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  signerRepresentativeName?: string | null;
  status: string;
  notes?: string | null;
  amendmentCount: number;
  createdAtUtc: string;
  jobTitle?: string | null;
  branchName?: string | null;
  hasSignedFile?: boolean;
  decisionNumber?: string | null;
  decisionTypeName?: string | null;
  latestAmendmentNumber?: string | null;
  latestAmendmentFrom?: string | null;
  updatedAtUtc?: string | null;
}

export interface EnterpriseCompensationItem {
  id: string;
  employmentId: string;
  employeeId: string;
  employeeCode: string;
  employeeFullName: string;
  legalEntityName: string;
  department: string;
  packageName: string;
  currency: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  status: string;
  approvalDate?: string | null;
  changeReason?: string | null;
  totalGrossAmount: number;
  createdAtUtc: string;
  jobTitle?: string | null;
  baseSalary?: number | null;
  monthlyAllowance?: number | null;
  insuranceSalary?: number | null;
  insuranceSalaryOverridden?: boolean | null;
  componentCount?: number | null;
  sourceContractNumber?: string | null;
  sourceAmendmentNumber?: string | null;
  decisionNumber?: string | null;
  decisionTypeName?: string | null;
  approvedByName?: string | null;
}

export interface EnterpriseLifecycleEventItem {
  id: string;
  employmentId: string;
  employeeId: string;
  employeeCode: string;
  employeeFullName: string;
  legalEntityName: string;
  eventCode: string;
  effectiveDate: string;
  decisionNumber?: string | null;
  reason?: string | null;
  actorUsername?: string | null;
  createdAtUtc: string;
  department?: string | null;
  jobTitle?: string | null;
  actorFullName?: string | null;
  decisionTypeName?: string | null;
  actionStatus?: string | null;
  actionSummary?: string | null;
}



export interface OnboardLegalIdentifiersRequest {
  taxCode?: string;
  socialInsuranceNumber?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountHolder?: string;
}

export interface OnboardDependentRequest {
  fullName: string;
  relationship: string;
  dateOfBirth?: string;
  citizenId?: string;
  phoneNumber?: string;
  isTaxDependent: boolean;
  taxDependentFrom?: string;
  taxDependentTo?: string;
  notes?: string;
}

export interface OnboardEducationRequest {
  level: string;
  title?: string;
  major?: string;
  school?: string;
  graduationYear?: number;
  classification?: string;
  isHighest: boolean;
  notes?: string;
}

/** Tiếp nhận nhân sự trọn gói trong một lần lưu (POST /hrm/employees/onboarding). */
export interface OnboardEmployeeRequest {
  employee: CreateEmployeeRequest;
  addresses: CreateEmployeeAddressRequest[];
  workEmail?: string;
  workPhone?: string;
  legalIdentifiers?: OnboardLegalIdentifiersRequest;
  dependents?: OnboardDependentRequest[];
  educations?: OnboardEducationRequest[];
  contract?: CreateEmploymentContractRequest;
  compensation?: CreateCompensationPackageRequest;
  /** "Dùng thông tin người này": dùng lại hồ sơ người đã có (học viên, người thân...). */
  existingPartyId?: string;
  /** "Tái tuyển dụng": nhân sự cũ đã nghỉ, giữ mã nhân viên cũ. */
  rehireEmployeeId?: string;
  duplicateResolution?: { ignoredPartyIds: string[]; reason?: string };
}

/** Mã nhân viên dự kiến theo công thức cấu hình (DEC-EMP-01). */
export interface EmployeeCodePreview {
  hasRule: boolean;
  ruleId?: string | null;
  ruleName?: string | null;
  pattern?: string | null;
  allowEditOnCreate: boolean;
  nextCode?: string | null;
  nextCodes: string[];
  problem?: string | null;
}
