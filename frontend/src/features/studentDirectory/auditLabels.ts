/**
 * Nhãn tiếng Việt cho Nhật ký hoạt động của hồ sơ học viên (drawer 360°).
 * Máy chủ trả tên kỹ thuật (thao tác EF, tên entity, tên cột); người dùng chỉ thấy nhãn nghiệp vụ.
 * UI-AUDIT 05/12/2026 #2.
 */

const ACTION_LABELS: Record<string, string> = {
  Insert: 'Tạo mới',
  Update: 'Cập nhật',
  SoftDelete: 'Xoá',
  Delete: 'Xoá',
  HardDelete: 'Xoá vĩnh viễn',
  Restore: 'Khôi phục',
};

const ENTITY_LABELS: Record<string, string> = {
  Party: 'Thông tin chung',
  Person: 'Thông tin cá nhân',
  StudentProfile: 'Hồ sơ học viên',
  StudentAddress: 'Địa chỉ',
  StudentEducation: 'Học vấn',
  StudentFamilyMember: 'Người thân',
  StudentDocument: 'Tài liệu',
  StudentChecklist: 'Checklist hồ sơ',
  StudentChecklistItem: 'Hạng mục checklist',
  StudentSponsorship: 'Người bảo lãnh',
  StudentInvoice: 'Hoá đơn',
  StudentPayment: 'Thanh toán',
};

const FIELD_LABELS: Record<string, string> = {
  AdditionalCertificates: 'Chứng chỉ khác',
  AddressType: 'Loại địa chỉ',
  Code: 'Mã học viên',
  DateOfBirth: 'Ngày sinh',
  DegreeItemId: 'Bằng cấp',
  DepartureDate: 'Ngày xuất cảnh',
  Detail: 'Địa chỉ chi tiết',
  DossierMilestoneItemId: 'Mốc hồ sơ',
  EducationLevelItemId: 'Trình độ học vấn',
  EmergencyContact1Name: 'Người liên hệ khẩn cấp 1',
  EmergencyContact1Phone: 'SĐT liên hệ khẩn cấp 1',
  EmergencyContact2Name: 'Người liên hệ khẩn cấp 2',
  EmergencyContact2Phone: 'SĐT liên hệ khẩn cấp 2',
  EnrollmentDate: 'Ngày nhập học',
  EthnicityItemId: 'Dân tộc',
  ExpectedDepartureMonth: 'Tháng dự kiến xuất cảnh',
  FirstName: 'Tên',
  LastName: 'Họ',
  Gender: 'Giới tính',
  GraduationYear: 'Năm tốt nghiệp',
  HighSchoolAbsentDays: 'Số ngày nghỉ THPT',
  HighSchoolGpaGrade10: 'Điểm TB lớp 10',
  HighSchoolGpaGrade11: 'Điểm TB lớp 11',
  HighSchoolGpaGrade12: 'Điểm TB lớp 12',
  IntakeTermItemId: 'Kỳ nhập học',
  InternalNotes: 'Ghi chú nội bộ',
  LastContactDate: 'Ngày liên hệ gần nhất',
  MaritalStatusItemId: 'Tình trạng hôn nhân',
  Nationality: 'Quốc tịch',
  Notes: 'Ghi chú',
  ProcessingStaffEmployeeId: 'Nhân viên xử lý',
  ProcessingStaffUserId: 'Nhân viên xử lý',
  ProvinceUnitId: 'Tỉnh/thành',
  SalesOwnerEmployeeId: 'Nhân viên tư vấn',
  SalesOwnerUserId: 'Nhân viên tư vấn',
  SchoolItemId: 'Trường',
  Status: 'Trạng thái',
  StudyAbroadAspiration: 'Nguyện vọng du học',
  TargetSchoolItemId: 'Trường mục tiêu',
  TrainingStatusItemId: 'Tình trạng đào tạo',
  VisaResult: 'Kết quả visa',
  VisaResultDate: 'Ngày có kết quả visa',
  WardUnitId: 'Phường/xã',
  LegalEntityId: 'Pháp nhân',
  BusinessUnitId: 'Đơn vị kinh doanh',
  BranchId: 'Chi nhánh',
};

/** Cột kỹ thuật, không có ý nghĩa với người dùng: khoá, dấu thời gian, cờ xoá, phiên bản. */
const TECHNICAL_FIELDS = new Set([
  'Id',
  'PartyId',
  'PartyType',
  'IsDeleted',
  'RowVersion',
  'CreatedAtUtc',
  'CreatedByUserId',
  'UpdatedAtUtc',
  'UpdatedByUserId',
  'DeletedAtUtc',
  'DeletedByUserId',
  'DossierMilestoneChangedAtUtc',
  'ProvinceUnitVersionId',
  'WardUnitVersionId',
]);

export const auditActionLabel = (action: string) => ACTION_LABELS[action] ?? action;

export const auditEntityLabel = (entityName: string) => ENTITY_LABELS[entityName] ?? entityName;

/**
 * Nhãn các trường đã đổi, bỏ cột kỹ thuật và nhãn trùng (vd. `SalesOwnerUserId` + `SalesOwnerEmployeeId`).
 * Cột chưa có nhãn bị ẩn chứ không hiện tên tiếng Anh; mảng rỗng khi không còn trường nghiệp vụ nào.
 */
export const auditFieldLabels = (affectedColumns?: string | null): string[] => {
  if (!affectedColumns) return [];
  const labels = affectedColumns
    .split(',')
    .map((c) => c.trim())
    .filter((c) => c && !TECHNICAL_FIELDS.has(c))
    .map((c) => FIELD_LABELS[c])
    .filter((l): l is string => Boolean(l));
  return [...new Set(labels)];
};
