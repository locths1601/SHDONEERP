using System.ComponentModel.DataAnnotations;

namespace ShdOneErp.Application.Modules.StudentDirectory.DTOs;

// ===================================================================
// QUERY
// ===================================================================

/// <summary>Tham số lọc danh sách học viên (đọc qua Stored Procedure).</summary>
public class StudentDirectoryFilterQuery
{
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
    public string? SearchTerm { get; set; }
    public string? Status { get; set; }
    public string? Gender { get; set; }
    public int? AgeMin { get; set; }
    public int? AgeMax { get; set; }
    public Guid? LegalEntityId { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid? SalesOwnerEmployeeId { get; set; }
    public bool? HasSalesOwner { get; set; }
    public DateTime? CreatedFrom { get; set; }
    public DateTime? CreatedTo { get; set; }
    public DateTime? UpdatedFrom { get; set; }
    public DateTime? UpdatedTo { get; set; }
    public string? DataQualityFilter { get; set; }

    // Đợt 1 (migration 0039)
    public Guid? ProcessingStaffEmployeeId { get; set; }
    public bool? HasProcessingStaff { get; set; }
    public Guid? TrainingStatusItemId { get; set; }
    public Guid? DossierMilestoneItemId { get; set; }
    public Guid? IntakeTermItemId { get; set; }
    public Guid? TargetSchoolItemId { get; set; }
    /// <summary>Pending / Granted / Refused / Supplement / None (chưa có kết quả).</summary>
    public string? VisaResult { get; set; }

    public string SortBy { get; set; } = "FullName";
    public string SortOrder { get; set; } = "ASC";
}

/// <summary>Tham số tra cứu nhanh Party để liên kết / chọn trong ô DataGrid.</summary>
public class StudentDirectoryLookupQuery
{
    public string? SearchTerm { get; set; }
    public int Limit { get; set; } = 20;
}

// ===================================================================
// RESPONSE
// ===================================================================

/// <summary>Một dòng danh sách học viên (contract §3.3).</summary>
public class StudentDirectoryListItemDto
{
    public Guid PartyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public DateTime? DateOfBirth { get; set; }
    public int? Age { get; set; }
    public string? Gender { get; set; }
    public string? PrimaryPhone { get; set; }
    public string? PrimaryEmail { get; set; }
    public string? EducationLevelName { get; set; }
    public string? DegreeName { get; set; }
    public string? PermanentProvinceName { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public string? BusinessUnitName { get; set; }
    public string? BranchName { get; set; }
    public DateTime? LastContactDate { get; set; }
    public DateTime? ExpectedDepartureMonth { get; set; }
    public string Status { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? ProcessingStaffEmployeeId { get; set; }
    public string? ProcessingStaffFullName { get; set; }
    public Guid? ProcessingStaffUserId { get; set; }

    public Guid? SalesOwnerEmployeeId { get; set; }
    public string? SalesOwnerEmployeeCode { get; set; }
    public string? SalesOwnerFullName { get; set; }
    public Guid? SalesOwnerUserId { get; set; }

    /// <summary>ID tài liệu ảnh đại diện (nếu có).</summary>
    public Guid? AvatarDocumentId { get; set; }

    /// <summary>URL ảnh đại diện phục vụ hiển thị trên frontend.</summary>
    public string? AvatarUrl => AvatarDocumentId.HasValue ? $"/api/v1/students/{PartyId}/avatar" : null;

    // Enterprise Data Quality & Governance Fields
    public int CompletenessScore { get; set; }
    public string CompletenessLevel { get; set; } = "Incomplete";
    public string? MissingFieldsCsv { get; set; }
    public bool HasDataAnomaly { get; set; }
    public string? AnomalySummary { get; set; }
    public string? DuplicateSeverity { get; set; }
    public int DuplicateCount { get; set; }

    // Tiến độ hồ sơ theo checklist (migration 0038 — fn_Student_Checklist_Progress)
    public string DossierProgressLevel { get; set; } = "NoChecklist";
    public int? DossierProgressPercent { get; set; }
    public int? DossierTotalItems { get; set; }
    public int? DossierPassedItems { get; set; }
    public int? DossierOverdueItems { get; set; }
    public int? DossierNeedsSupplementItems { get; set; }
    public string? DossierCurrentStage { get; set; }
    public DateTime? DossierNextDueDate { get; set; }
    public string? DossierOverdueItemsCsv { get; set; }
    public string? DossierTemplateName { get; set; }

    // Trạng thái học viên / mốc tiến độ / ngày nhập học (migration 0039)
    public DateTime? EnrollmentDate { get; set; }
    public Guid? TrainingStatusItemId { get; set; }
    public string? TrainingStatusCode { get; set; }
    public string? TrainingStatusName { get; set; }
    public Guid? DossierMilestoneItemId { get; set; }
    public string? DossierMilestoneCode { get; set; }
    public string? DossierMilestoneName { get; set; }
    public int? DossierMilestoneOrder { get; set; }
    public DateTime? DossierMilestoneChangedAtUtc { get; set; }
    public string? ProcessingStaffCode { get; set; }
    public int? HighSchoolAbsentDays { get; set; }
    public Guid? IntakeTermItemId { get; set; }
    public string? IntakeTermName { get; set; }
    public Guid? TargetSchoolItemId { get; set; }
    public string? TargetSchoolName { get; set; }
    public string? VisaResult { get; set; }
    public DateTime? VisaResultDate { get; set; }
    public DateTime? DepartureDate { get; set; }
    public DateTime? PassportExpiry { get; set; }
    public int? DossierExpiringItems { get; set; }
    /// <summary>Giấy tờ đã đạt nhưng hết hiệu lực (0 khi học viên đã có visa hoặc đã xuất cảnh) — migration 0062.</summary>
    public int? DossierExpiredItems { get; set; }
    public DateTime? DossierNextExpiryDate { get; set; }

    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public string? UpdatedByName { get; set; }

    /// <summary>Concurrency token - mã hoá Base64 (RowVersion 8 byte).</summary>
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
}

/// <summary>Địa chỉ của học viên trong response chi tiết.</summary>
public class StudentAddressDto
{
    public Guid? ProvinceUnitId { get; set; }
    public string? ProvinceName { get; set; }
    public Guid? WardUnitId { get; set; }
    public string? WardName { get; set; }
    public string? Detail { get; set; }
}

/// <summary>Chi tiết hồ sơ học viên (contract §3.3).</summary>
public class StudentDirectoryDetailDto
{
    public Guid PartyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    public string? FirstName { get; set; }
    public string? LastName { get; set; }
    public string? FullName { get; set; }
    public DateTime? DateOfBirth { get; set; }
    public string? Gender { get; set; }
    public string? Nationality { get; set; }

    public string? PrimaryPhone { get; set; }
    public string? PrimaryEmail { get; set; }

    public Guid? EducationLevelItemId { get; set; }
    public string? EducationLevelName { get; set; }
    public Guid? DegreeItemId { get; set; }
    public string? DegreeName { get; set; }
    public Guid? SchoolItemId { get; set; }
    public string? SchoolName { get; set; }
    public string? AdditionalCertificates { get; set; }

    public Guid? EthnicityItemId { get; set; }
    public string? EthnicityName { get; set; }
    public Guid? MaritalStatusItemId { get; set; }
    public string? MaritalStatusName { get; set; }

    /// <summary>BR07: ngày liên hệ gần nhất (DATE, nhập tay).</summary>
    public DateTime? LastContactDate { get; set; }

    public string? EmergencyContact1Name { get; set; }
    public string? EmergencyContact1Phone { get; set; }
    public string? EmergencyContact2Name { get; set; }
    public string? EmergencyContact2Phone { get; set; }

    public string? Notes { get; set; }

    // Mở rộng thông tin Extension V3
    public string? StudyAbroadAspiration { get; set; }
    public DateTime? EnrollmentDate { get; set; }
    public Guid? TrainingStatusItemId { get; set; }
    public string? TrainingStatusName { get; set; }
    public Guid? DossierMilestoneItemId { get; set; }
    public string? DossierMilestoneName { get; set; }
    public DateTime? DossierMilestoneChangedAtUtc { get; set; }
    public int? HighSchoolAbsentDays { get; set; }
    public Guid? IntakeTermItemId { get; set; }
    public string? IntakeTermName { get; set; }
    public Guid? TargetSchoolItemId { get; set; }
    public string? TargetSchoolName { get; set; }
    public string? VisaResult { get; set; }
    public DateTime? VisaResultDate { get; set; }
    public DateTime? DepartureDate { get; set; }
    public string? PassportNumber { get; set; }
    public DateTime? PassportExpiryDate { get; set; }
    public DateTime? ExpectedDepartureMonth { get; set; }
    public Guid? ProcessingStaffEmployeeId { get; set; }
    public string? ProcessingStaffFullName { get; set; }
    public string? ProcessingStaffCode { get; set; }
    public string? ProcessingStaffJobTitle { get; set; }
    public Guid? ProcessingStaffUserId { get; set; }

    public Guid? SalesOwnerEmployeeId { get; set; }
    public string? SalesOwnerFullName { get; set; }
    public string? SalesOwnerCode { get; set; }
    public string? SalesOwnerJobTitle { get; set; }
    public Guid? SalesOwnerUserId { get; set; }
    public string? InternalNotes { get; set; }
    public int? GraduationYear { get; set; }
    public decimal? HighSchoolGpaGrade10 { get; set; }
    public decimal? HighSchoolGpaGrade11 { get; set; }
    public decimal? HighSchoolGpaGrade12 { get; set; }

    public List<StudentAcademicResultDto> AcademicResults { get; set; } = new();
    public List<StudentFamilyMemberDto> FamilyMembers { get; set; } = new();
    public List<StudentFamilyIncomePeriodDto> FamilyIncomePeriods { get; set; } = new();

    public StudentAddressDto? PermanentAddress { get; set; }
    public StudentAddressDto? TemporaryAddress { get; set; }

    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public string? BusinessUnitName { get; set; }
    public Guid? BranchId { get; set; }
    public string? BranchName { get; set; }

    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }

    /// <summary>ID tài liệu ảnh đại diện (nếu có).</summary>
    public Guid? AvatarDocumentId { get; set; }

    /// <summary>URL ảnh đại diện phục vụ hiển thị trên frontend.</summary>
    public string? AvatarUrl => AvatarDocumentId.HasValue ? $"/api/v1/students/{PartyId}/avatar" : null;

    /// <summary>Giá trị các trường mở rộng động (SYS-FORM-02).</summary>
    public Dictionary<string, object?>? CustomFields { get; set; }
}

/// <summary>Kết quả học tập Đại học / Cao đẳng theo năm.</summary>
public class StudentAcademicResultDto
{
    public Guid? Id { get; set; }
    public string EducationLevel { get; set; } = "Đại học";
    public int AcademicYear { get; set; } = 1;
    public decimal Gpa { get; set; }
    public decimal GradingScale { get; set; } = 10.0m;
    /// <summary>Tên trường CĐ/ĐH (G17).</summary>
    public string? SchoolName { get; set; }
    /// <summary>Ngành học (G17).</summary>
    public string? MajorName { get; set; }
}

/// <summary>Thành viên gia đình học viên.</summary>
public class StudentFamilyMemberDto
{
    public Guid? Id { get; set; }
    public string FullName { get; set; } = string.Empty;
    public Guid RelationshipItemId { get; set; }
    public string? RelationshipName { get; set; }
    public DateTime? DateOfBirth { get; set; }
    public string? Occupation { get; set; }
    public string? PhoneNumber { get; set; }
    public string? Notes { get; set; }
}

/// <summary>Thu nhập gia đình theo giai đoạn.</summary>
public class StudentFamilyIncomePeriodDto
{
    public Guid? Id { get; set; }
    public int IncomeYear { get; set; }
    public DateTime PeriodFromMonth { get; set; }
    public DateTime PeriodToMonth { get; set; }
    public decimal TotalIncome { get; set; }
    public string CurrencyCode { get; set; } = "VND";
}

/// <summary>Thông tin nhân viên cho tra cứu (staff-lookup từ Hrm_Employees).</summary>
public class StaffLookupItemDto
{
    public Guid Id { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? JobTitle { get; set; }
    public string? Department { get; set; }
    public string? BranchName { get; set; }
    public string? Email { get; set; }
    public string? PhoneNumber { get; set; }
    public bool IsSalesman { get; set; }
    public string? EmployeeRoleType { get; set; }
    public Guid? UserId { get; set; }
    public string? Username { get; set; }
}

/// <summary>Kết quả tải lên ảnh đại diện học viên.</summary>
public class StudentAvatarUploadResultDto
{
    public Guid DocumentId { get; set; }
    public string AvatarUrl { get; set; } = string.Empty;
    public string OriginalFileName { get; set; } = string.Empty;
    public long FileSizeBytes { get; set; }
}

/// <summary>Tài liệu đính kèm của học viên (contract §3.3).</summary>
public class StudentDirectoryDocumentDto
{
    public Guid DocumentId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string OriginalFileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long FileSizeBytes { get; set; }
    public string Sha256Checksum { get; set; } = string.Empty;
    public string DocumentCategory { get; set; } = "StudentProfile";
    public Guid LinkedByUserId { get; set; }
    public DateTime LinkedAtUtc { get; set; }
}

/// <summary>Kết quả tra cứu nhanh Party (sp_Student_Directory_Lookup).</summary>
public class StudentDirectoryLookupItemDto
{
    public Guid PartyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public DateTime? DateOfBirth { get; set; }
    public string? Status { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public bool IsAlreadyStudent { get; set; }
}

/// <summary>Kết quả tra cứu nhiều partyId một lần (sp_Student_Directory_GetBatchLookup).</summary>
public class StudentDirectoryBatchLookupItemDto
{
    public Guid PartyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? BranchId { get; set; }
    public string? BranchName { get; set; }
    public Guid? EducationLevelItemId { get; set; }
    public string? EducationLevelName { get; set; }
    public Guid? DegreeItemId { get; set; }
    public string? DegreeName { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
}

// ===================================================================
// COMMAND REQUEST
// ===================================================================

/// <summary>Payload địa chỉ trong request tạo/sửa hồ sơ.</summary>
public class StudentAddressRequest
{
    public Guid? ProvinceUnitId { get; set; }
    public Guid? WardUnitId { get; set; }
    public string? Detail { get; set; }

    /// <summary>RowVersion của địa chỉ hiện tại (bắt buộc khi sửa để kiểm soát xung đột - BR10).</summary>
    public string? RowVersion { get; set; }
}

/// <summary>
/// Các thuộc tính dùng chung giữa payload đơn bản ghi và dòng batch.
///
/// Tách riêng để batch có thể khai báo ngày ở dạng chuỗi thô (dung sai với
/// lỗi định dạng) mà vẫn dùng chung toàn bộ logic validate/ghi còn lại.
/// </summary>
public class StudentProfileRequestCommon
{
    public string? Code { get; set; }
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string? Gender { get; set; }
    public string? Nationality { get; set; }

    /// <summary>Số điện thoại - string để giữ số 0 đầu (BR06).</summary>
    public string? PhoneNumber { get; set; }
    public string? Email { get; set; }

    public string? IdentificationType { get; set; }
    public string? IdentificationNumber { get; set; }

    public Guid? EducationLevelItemId { get; set; }
    public Guid? DegreeItemId { get; set; }
    public Guid? SchoolItemId { get; set; }
    public string? AdditionalCertificates { get; set; }
    public Guid? EthnicityItemId { get; set; }
    public Guid? MaritalStatusItemId { get; set; }

    public string? EmergencyContact1Name { get; set; }
    public string? EmergencyContact1Phone { get; set; }
    public string? EmergencyContact2Name { get; set; }
    public string? EmergencyContact2Phone { get; set; }

    public string? Notes { get; set; }

    public StudentAddressRequest? PermanentAddress { get; set; }
    public StudentAddressRequest? TemporaryAddress { get; set; }

    public Guid LegalEntityId { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public Guid? BranchId { get; set; }

    // Mở rộng thông tin Extension V3
    public string? StudyAbroadAspiration { get; set; }
    /// <summary>Ngày nhập học (migration 0038/0039).</summary>
    public DateTime? EnrollmentDate { get; set; }
    /// <summary>Trạng thái học viên — item thuộc catalog STUDENT_TRAINING_STATUS.</summary>
    public Guid? TrainingStatusItemId { get; set; }
    /// <summary>
    /// true => form hồ sơ gửi đầy đủ các trường kế hoạch/visa/hộ chiếu (cho phép xoá giá trị);
    /// false (batch/import) => chỉ ghi các trường có giá trị.
    /// </summary>
    public bool ReplaceTrackingFields { get; set; }
    public int? HighSchoolAbsentDays { get; set; }
    public Guid? IntakeTermItemId { get; set; }
    public Guid? TargetSchoolItemId { get; set; }
    public string? VisaResult { get; set; }
    public DateTime? VisaResultDate { get; set; }
    public DateTime? DepartureDate { get; set; }
    public string? PassportNumber { get; set; }
    public DateTime? PassportExpiryDate { get; set; }
    public Guid? ProcessingStaffEmployeeId { get; set; }
    public Guid? ProcessingStaffUserId { get; set; }
    public Guid? SalesOwnerEmployeeId { get; set; }
    public Guid? SalesOwnerUserId { get; set; }
    public string? InternalNotes { get; set; }
    public int? GraduationYear { get; set; }
    public decimal? HighSchoolGpaGrade10 { get; set; }
    public decimal? HighSchoolGpaGrade11 { get; set; }
    public decimal? HighSchoolGpaGrade12 { get; set; }

    public List<StudentAcademicResultDto>? AcademicResults { get; set; }
    public List<StudentFamilyMemberDto>? FamilyMembers { get; set; }
    public List<StudentFamilyIncomePeriodDto>? FamilyIncomePeriods { get; set; }

    /// <summary>Giá trị các trường mở rộng động (SYS-FORM-02).</summary>
    public Dictionary<string, object?>? CustomFields { get; set; }
}

/// <summary>
/// Payload dùng chung cho tạo mới và cập nhật hồ sơ học viên (API đơn bản ghi).
///
/// Ngày ở đây là <see cref="DateTime"/>. System.Text.Json ném JsonException khi
/// client gửi ngày sai =&gt; MVC trả 400 bình thường (đúng contract API đơn bản ghi).
/// Batch KHÔNG dùng lớp này: dòng batch dùng <see cref="StudentBatchRowRequest"/>
/// với ngày ở dạng chuỗi thô để một dòng sai không làm hỏng cả body (BR12/BR13).
/// </summary>
public class StudentProfileRequestBase : StudentProfileRequestCommon
{
    public DateTime? DateOfBirth { get; set; }

    /// <summary>BR07: ngày liên hệ gần nhất - nhập tay, không tự cập nhật.</summary>
    public DateTime? LastContactDate { get; set; }

    /// <summary>Kỳ bay dự kiến (quy ước ngày 01 của tháng, format MM/yyyy).</summary>
    public DateTime? ExpectedDepartureMonth { get; set; }
}

/// <summary>Tạo mới học viên (Party + Person + role Student + Std_StudentProfiles).</summary>
public class CreateStudentDirectoryRequest : StudentProfileRequestBase
{
}

/// <summary>Cập nhật hồ sơ học viên (BR10: RowVersion bắt buộc).</summary>
public class UpdateStudentDirectoryRequest : StudentProfileRequestBase
{
    /// <summary>RowVersion của profile hiện tại (Base64) - bắt buộc.</summary>
    public string? RowVersion { get; set; }
}

/// <summary>Liên kết Party có sẵn thành học viên (BR03).</summary>
public class LinkExistingStudentRequest : StudentProfileRequestBase
{
    public Guid PartyId { get; set; }
}

/// <summary>
/// Một dòng trong batch (contract §3.2).
///
/// Ngày ở dòng batch được khai báo dạng CHUỖI THÔ (string) thay vì DateTime?
/// để System.Text.Json KHÔNG ném JsonException khi client gửi ngày sai định dạng.
/// Nếu dùng DateTime? ở đây, một dòng sai sẽ làm hỏng deserialization của CẢ body
/// => MVC trả 400 trước khi vào controller => vi phạm BR12/BR13 (partial success).
/// Chuỗi thô được parse tường minh trong write service (StudentDateParser) và
/// lỗi được báo riêng theo từng dòng trong `results[]`.
/// </summary>
public class StudentBatchRowRequest : StudentProfileRequestCommon
{
    public int RowIndex { get; set; }

    /// <summary>Null => CREATE, có giá trị => UPDATE.</summary>
    public Guid? PartyId { get; set; }

    /// <summary>Bắt buộc khi UPDATE (BR10).</summary>
    public string? RowVersion { get; set; }

    /// <summary>Ngày sinh dạng chuỗi thô (dd/MM/yyyy hoặc yyyy-MM-dd).</summary>
    public string? DateOfBirth { get; set; }

    /// <summary>Ngày liên hệ gần nhất dạng chuỗi thô.</summary>
    public string? LastContactDate { get; set; }
    public string? ExpectedDepartureMonth { get; set; }
}

/// <summary>Body batch (contract §3.2).</summary>
public class StudentBatchRequest
{
    /// <summary>Khóa idempotency bắt buộc cho batch.</summary>
    public string IdempotencyKey { get; set; } = string.Empty;

    public List<StudentBatchRowRequest> Rows { get; set; } = new();
}

/// <summary>Kết quả từng dòng của batch (contract §3.2).</summary>
public class StudentBatchRowResultDto
{
    public int RowIndex { get; set; }
    public bool Success { get; set; }
    public Guid? PartyId { get; set; }
    public string? Code { get; set; }
    public string? ErrorCode { get; set; }
    public string? Message { get; set; }
    public List<StudentFieldErrorDto> FieldErrors { get; set; } = new();
}

/// <summary>Lỗi theo từng trường (dùng cho fieldErrors của DUPLICATE_PARTY).</summary>
public class StudentFieldErrorDto
{
    public string Field { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
}

/// <summary>Tổng hợp kết quả batch (contract §3.2).</summary>
public class StudentBatchResultDto
{
    public int Total { get; set; }
    public int Succeeded { get; set; }
    public int Failed { get; set; }
    public List<StudentBatchRowResultDto> Results { get; set; } = new();
}

/// <summary>Kết quả tạo học viên (trả về PartyId).</summary>
public class StudentCreatedDto
{
    public Guid PartyId { get; set; }
    public string Code { get; set; } = string.Empty;
}

/// <summary>Payload upload tài liệu hồ sơ học viên (BR08).</summary>
public class UploadStudentDocumentRequest
{
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = "application/octet-stream";
    public long Length { get; set; }
    public string? DocumentCategory { get; set; }
}

// ===================================================================
// ENTERPRISE WORKSPACE: KPI OVERVIEW, ORG FILTERS, QUICK VIEW 360,
// DUPLICATES, SAVED VIEWS, BULK ACTIONS & IMPORT/EXPORT CENTER
// ===================================================================

public class StudentDirectoryStatsDto
{
    public int TotalStudents { get; set; }
    public int ActiveCount { get; set; }
    public int InactiveCount { get; set; }
    public int NewLast30DaysCount { get; set; }

    // KPI 2: Nam / Nữ
    public int MaleCount { get; set; }
    public int FemaleCount { get; set; }
    public int OtherGenderCount { get; set; }
    public int UnspecifiedGenderCount { get; set; }
    public decimal MalePercentage { get; set; }
    public decimal FemalePercentage { get; set; }

    // KPI 3: Tuổi trung bình
    public decimal? AverageAge { get; set; }
    public int ValidDobCount { get; set; }
    public int MissingOrInvalidDobCount { get; set; }
    public DateTime ReferenceDate { get; set; }

    // KPI 4: Top 3 Salesman
    public List<TopSalesmanKpiDto> TopSalesmen { get; set; } = new();

    // Data Quality Summary (đồng bộ theo bộ lọc & scope)
    public StudentDataQualitySummaryDto DataQuality { get; set; } = new();
}

public class TopSalesmanKpiDto
{
    public int Rank { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? JobTitle { get; set; }
    public string? Department { get; set; }
    public int StudentCount { get; set; }
    public decimal SharePercentage { get; set; }
}

public class StudentDataQualitySummaryDto
{
    public int CompleteCount { get; set; }
    public int NeedsAttentionCount { get; set; }
    /// <summary>Chỉ mức Incomplete. Complete + NeedsAttention + Incomplete = TotalStudents.</summary>
    public int IncompleteCount { get; set; }
    /// <summary>"Thiếu thông tin" = NeedsAttention + Incomplete; khớp bộ lọc DataQualityFilter=Incomplete.</summary>
    public int MissingInfoCount { get; set; }
    public int MissingContactCount { get; set; }
    public int UnassignedSalesCount { get; set; }
    public int SuspectedDuplicateCount { get; set; }
    public int ConfirmedDuplicateCount { get; set; }
    public int InvalidDataCount { get; set; }
}

public class OrgFilterNodeDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid? ParentId { get; set; }
}

public class BranchFilterNodeDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public Guid? BusinessUnitId { get; set; }
}

public class StudentOrgFiltersDto
{
    public List<OrgFilterNodeDto> LegalEntities { get; set; } = new();
    public List<OrgFilterNodeDto> BusinessUnits { get; set; } = new();
    public List<BranchFilterNodeDto> Branches { get; set; } = new();
}

public class StudentQuickView360Dto
{
    public StudentDirectoryDetailDto Profile { get; set; } = new();
    public int? Age { get; set; }
    public string? CreatedByName { get; set; }
    public string? UpdatedByName { get; set; }
    public int CompletenessScore { get; set; }
    public string CompletenessLevel { get; set; } = "Incomplete";
    public List<CompletenessCriterionDto> CompletenessCriteria { get; set; } = new();
    public List<string> MissingFields { get; set; } = new();
    public List<string> DataAnomalies { get; set; } = new();
    public List<StudentDuplicateMatchDto> DuplicateMatches { get; set; } = new();
    public List<StudentPartyRoleDto> PartyRoles { get; set; } = new();
    public List<StudentPartyIdentificationDto> Identifications { get; set; } = new();
    public List<StudentPartyRelationshipDto> Relationships { get; set; } = new();
    public List<StudentRelatedApplicationDto> Applications { get; set; } = new();
    public List<StudentDirectoryDocumentDto> Documents { get; set; } = new();
    public List<StudentAuditTimelineItemDto> AuditTimeline { get; set; } = new();
}

public class CompletenessCriterionDto
{
    public string Key { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public int Weight { get; set; }
    public bool Completed { get; set; }
}

public class StudentDuplicateMatchDto
{
    public Guid PartyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public DateTime? DateOfBirth { get; set; }
    public string? PrimaryPhone { get; set; }
    public string? PrimaryEmail { get; set; }
    public string? LegalEntityName { get; set; }
    public string? BranchName { get; set; }
    public string MatchSeverity { get; set; } = "Suspected";
    public string MatchReason { get; set; } = string.Empty;
}

public class StudentDuplicatePairDto
{
    public Guid PrimaryPartyId { get; set; }
    public string PrimaryCode { get; set; } = string.Empty;
    public string PrimaryFullName { get; set; } = string.Empty;
    public DateTime? PrimaryDateOfBirth { get; set; }
    public string? PrimaryPhone { get; set; }
    public string? PrimaryEmail { get; set; }
    public string? PrimaryLegalEntityName { get; set; }
    public string? PrimaryBranchName { get; set; }

    public Guid DuplicatePartyId { get; set; }
    public string DuplicateCode { get; set; } = string.Empty;
    public string DuplicateFullName { get; set; } = string.Empty;
    public DateTime? DuplicateDateOfBirth { get; set; }
    public string? DuplicatePhone { get; set; }
    public string? DuplicateEmail { get; set; }
    public string? DuplicateLegalEntityName { get; set; }
    public string? DuplicateBranchName { get; set; }

    public string MatchSeverity { get; set; } = "Suspected";
    public string MatchReason { get; set; } = string.Empty;
}

public class StudentPartyRoleDto
{
    public Guid Id { get; set; }
    public string RoleType { get; set; } = string.Empty;
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public bool IsActive { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class StudentPartyIdentificationDto
{
    public Guid Id { get; set; }
    public string IdentificationType { get; set; } = string.Empty;
    public string IdentificationNumber { get; set; } = string.Empty;
    public DateTime? IssueDate { get; set; }
    public DateTime? ExpiryDate { get; set; }
    public string? IssuingAuthority { get; set; }
}

public class StudentPartyRelationshipDto
{
    public Guid Id { get; set; }
    public string RelationshipType { get; set; } = string.Empty;
    public string? RelatedPersonName { get; set; }
    public string? PhoneNumber { get; set; }
    public string? Occupation { get; set; }
    public bool IsEmergencyContact { get; set; }
    public bool IsLegalGuardian { get; set; }
    public bool IsFinancialSponsor { get; set; }
    public bool IsActive { get; set; }
}

public class StudentRelatedApplicationDto
{
    public Guid Id { get; set; }
    public string ApplicationCode { get; set; } = string.Empty;
    public string TargetMarket { get; set; } = string.Empty;
    public string IntakeTerm { get; set; } = string.Empty;
    public string ProgramName { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string? LegalEntityName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class StudentAuditTimelineItemDto
{
    public Guid Id { get; set; }
    public string Action { get; set; } = string.Empty;
    public string EntityName { get; set; } = string.Empty;
    public string? UserName { get; set; }
    public string? AffectedColumns { get; set; }
    public string? SummaryJson { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class UserWorkspaceViewDto
{
    public Guid Id { get; set; }
    public string WorkspaceKey { get; set; } = "STUDENT_DIRECTORY";
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Icon { get; set; }
    public bool IsDefault { get; set; }
    public bool IsPinned { get; set; }
    public string ConfigJson { get; set; } = "{}";
    public int DisplayOrder { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}

public class SaveUserWorkspaceViewRequest
{
    public string WorkspaceKey { get; set; } = "STUDENT_DIRECTORY";
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Icon { get; set; }
    public bool IsDefault { get; set; }
    public bool IsPinned { get; set; } = true;
    public string ConfigJson { get; set; } = "{}";
    public int DisplayOrder { get; set; }
    public string? RowVersion { get; set; }
}

public class BulkSelectionTargetItem
{
    public Guid PartyId { get; set; }
    public string? RowVersion { get; set; }
}

public class BulkAssignSalesRequest
{
    public List<BulkSelectionTargetItem> Items { get; set; } = new();
    public bool ApplyFiltered { get; set; }
    public StudentDirectoryFilterQuery? Filter { get; set; }
    public List<Guid> ExcludedPartyIds { get; set; } = new();
    public Guid? SalesOwnerEmployeeId { get; set; }
    public Guid? ProcessingStaffEmployeeId { get; set; }
    public bool UpdateProcessingStaff { get; set; }
    /// <summary>false => chỉ phân công cán bộ xử lý, giữ nguyên Sales hiện tại.</summary>
    public bool UpdateSalesOwner { get; set; } = true;
}

public class BulkUpdateStatusRequest
{
    public List<BulkSelectionTargetItem> Items { get; set; } = new();
    public bool ApplyFiltered { get; set; }
    public StudentDirectoryFilterQuery? Filter { get; set; }
    public List<Guid> ExcludedPartyIds { get; set; } = new();
    public string Status { get; set; } = "Active";
    public string? Reason { get; set; }
}

public class BulkOperationRowResultDto
{
    public Guid PartyId { get; set; }
    public string? Code { get; set; }
    public string? FullName { get; set; }
    public bool Success { get; set; }
    public string? ErrorCode { get; set; }
    public string? Message { get; set; }
}

public class BulkOperationResultDto
{
    public int Total { get; set; }
    public int Succeeded { get; set; }
    public int Failed { get; set; }
    public List<BulkOperationRowResultDto> Results { get; set; } = new();
}

public class StudentExportRequest
{
    public StudentDirectoryFilterQuery? Filter { get; set; }
    public List<Guid>? SelectedPartyIds { get; set; }
    public List<string> Columns { get; set; } = new();
    public string Format { get; set; } = "xlsx"; // "xlsx" | "csv"
}

public class StudentExportRowDto
{
    public Guid PartyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string? LastName { get; set; }
    public string? FirstName { get; set; }
    public string FullName { get; set; } = string.Empty;
    public DateTime? DateOfBirth { get; set; }
    public int? Age { get; set; }
    public string? Gender { get; set; }
    public string? Nationality { get; set; }
    public string? PrimaryPhone { get; set; }
    public string? PrimaryEmail { get; set; }
    public string? IdentificationNumber { get; set; }
    public string? EducationLevelName { get; set; }
    public string? DegreeName { get; set; }
    public string? SchoolName { get; set; }
    public string? PermanentProvinceName { get; set; }
    public string? PermanentWardName { get; set; }
    public string? PermanentAddressDetail { get; set; }
    public string? LegalEntityName { get; set; }
    public string? BusinessUnitName { get; set; }
    public string? BranchName { get; set; }
    public string? SalesOwnerEmployeeCode { get; set; }
    public string? SalesOwnerFullName { get; set; }
    public string? ProcessingStaffFullName { get; set; }
    public DateTime? LastContactDate { get; set; }
    public DateTime? ExpectedDepartureMonth { get; set; }
    public string? StudyAbroadAspiration { get; set; }
    public string Status { get; set; } = string.Empty;
    public int CompletenessScore { get; set; }
    public string CompletenessLevel { get; set; } = string.Empty;
    public string? MissingFieldsCsv { get; set; }
    public string? Notes { get; set; }
    public DateTime? EnrollmentDate { get; set; }
    public string? TrainingStatusName { get; set; }
    public string? DossierMilestoneName { get; set; }
    public string? ProcessingStaffCode { get; set; }
    public int? HighSchoolAbsentDays { get; set; }
    public string? IntakeTermName { get; set; }
    public string? TargetSchoolName { get; set; }
    public string? VisaResult { get; set; }
    public DateTime? VisaResultDate { get; set; }
    public DateTime? DepartureDate { get; set; }
    public int? DossierProgressPercent { get; set; }
    public string? DossierProgressLevel { get; set; }
    public string? DossierCurrentStage { get; set; }
    public DateTime? DossierNextDueDate { get; set; }
    public string? DossierOverdueItemsCsv { get; set; }
    public string? PassportNumber { get; set; }
    public DateTime? PassportExpiryDate { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}

public class StudentImportParseResultDto
{
    public string FileName { get; set; } = string.Empty;
    public List<string> Headers { get; set; } = new();
    public Dictionary<string, string> SuggestedMappings { get; set; } = new();
    public List<Dictionary<string, string>> Rows { get; set; } = new();
    public int TotalRows { get; set; }
}

public class StudentImportPreviewRequest
{
    public Guid LegalEntityId { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public Guid? BranchId { get; set; }
    public Dictionary<string, string> ColumnMappings { get; set; } = new();
    public List<Dictionary<string, string>> Rows { get; set; } = new();
}

public class StudentImportPreviewRowDto
{
    public int RowIndex { get; set; }
    public string? Code { get; set; }
    public string? LastName { get; set; }
    public string? FirstName { get; set; }
    public string? DateOfBirth { get; set; }
    public string? Gender { get; set; }
    public string? PhoneNumber { get; set; }
    public string? Email { get; set; }
    public string? IdentificationNumber { get; set; }
    public string? SalesOwnerCode { get; set; }
    public bool IsValid { get; set; }
    public bool IsDuplicate { get; set; }
    public string? DuplicateSeverity { get; set; }
    public string? DuplicateMessage { get; set; }
    public List<StudentFieldErrorDto> Errors { get; set; } = new();
}

public class StudentImportPreviewResultDto
{
    public int Total { get; set; }
    public int ValidCount { get; set; }
    public int DuplicateCount { get; set; }
    public int ErrorCount { get; set; }
    public List<StudentImportPreviewRowDto> Rows { get; set; } = new();
}

public class StudentImportCommitRequest
{
    public string IdempotencyKey { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public Guid? BranchId { get; set; }
    public bool SkipDuplicates { get; set; } = true;
    public Dictionary<string, string> ColumnMappings { get; set; } = new();
    public List<Dictionary<string, string>> Rows { get; set; } = new();
}

public class BulkQualityCheckRequest
{
    public List<Guid> PartyIds { get; set; } = new();
    public bool ApplyFiltered { get; set; }
    public StudentDirectoryFilterQuery? Filter { get; set; }
}

public class BulkQualityCheckRowDto
{
    public Guid PartyId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public int CompletenessScore { get; set; }
    public string CompletenessLevel { get; set; } = string.Empty;
    public string? MissingFieldsCsv { get; set; }
    public bool HasDataAnomaly { get; set; }
    public string? AnomalySummary { get; set; }
    public string? DuplicateSeverity { get; set; }
}

public class BulkQualityCheckResultDto
{
    public int TotalChecked { get; set; }
    public int CompleteCount { get; set; }
    public int NeedsAttentionCount { get; set; }
    public int IncompleteCount { get; set; }
    public int AnomalyCount { get; set; }
    public int DuplicateCount { get; set; }
    public List<BulkQualityCheckRowDto> Items { get; set; } = new();
}

// =========================================================================
// PHỄU KPI HỒ SƠ (Excel SHD › Dashboard) — migration 0040
// =========================================================================

public class DossierFunnelSummaryDto
{
    public int TotalStudents { get; set; }
    public int OverdueCount { get; set; }
    public int DueSoonCount { get; set; }
    /// <summary>Học viên còn cần giấy tờ (chưa visa, chưa bay) có giấy tờ đã đạt nhưng hết hiệu lực — migration 0062.</summary>
    public int ExpiredDocsCount { get; set; }
    public int ExpiringSoonCount { get; set; }
    public int NoChecklistCount { get; set; }
    public int NoProcessingStaffCount { get; set; }
    public int VisaGrantedCount { get; set; }
    public int DepartedCount { get; set; }
    public DateTime ReferenceDate { get; set; }
}

public class DossierFunnelBucketDto
{
    public Guid? ItemId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int DisplayOrder { get; set; }
    public int StudentCount { get; set; }
}

public class DossierFunnelDto
{
    public DossierFunnelSummaryDto Summary { get; set; } = new();
    public List<DossierFunnelBucketDto> Milestones { get; set; } = new();
    public List<DossierFunnelBucketDto> TrainingStatuses { get; set; } = new();
}

