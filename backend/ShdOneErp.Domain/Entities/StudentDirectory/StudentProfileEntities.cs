using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.StudentDirectory;

/// <summary>
/// Loại địa chỉ của học viên: thường trú / tạm trú.
/// Lưu dưới dạng string trong DB ("Permanent" / "Temporary") theo CK constraint.
/// </summary>
public enum StudentAddressType
{
    Permanent = 1,
    Temporary = 2
}

/// <summary>
/// Hồ sơ học viên (BR01).
/// 1 cá nhân = 1 PartyId. Không sao chép dữ liệu Person sang bảng riêng:
/// thông tin cá nhân nằm ở Party360 (Party_Parties / Party_Persons).
/// Bảng này chỉ giữ phần hồ sơ chuyên biệt của học viên.
/// </summary>
public class StudentProfile : BaseEntity
{
    public Guid PartyId { get; private set; }

    // Học vấn
    public Guid? EducationLevelItemId { get; private set; }
    public Guid? DegreeItemId { get; private set; }
    public Guid? SchoolItemId { get; private set; }
    public string? AdditionalCertificates { get; private set; }

    // Tình trạng cá nhân
    public Guid? EthnicityItemId { get; private set; }
    public Guid? MaritalStatusItemId { get; private set; }

    /// <summary>
    /// BR07: ngày liên hệ gần nhất - nhập thủ công, kiểu DATE (không timezone),
    /// KHÔNG tự cập nhật khi mở/sửa hồ sơ.
    /// </summary>
    public DateTime? LastContactDate { get; private set; }

    /// <summary>Ngày nhập học (migration 0038).</summary>
    public DateOnly? EnrollmentDate { get; private set; }

    /// <summary>Trạng thái học viên (catalog STUDENT_TRAINING_STATUS — migration 0039).</summary>
    public Guid? TrainingStatusItemId { get; private set; }

    /// <summary>Mốc tiến độ hồ sơ hiện tại (catalog STUDENT_DOSSIER_MILESTONE — migration 0039).</summary>
    public Guid? DossierMilestoneItemId { get; private set; }
    public DateTime? DossierMilestoneChangedAtUtc { get; private set; }

    // Đợt 2 (migration 0040)
    /// <summary>Số buổi nghỉ học cấp 3 (US-KR-01: > 5 buổi cần giải trình).</summary>
    public int? HighSchoolAbsentDays { get; private set; }
    /// <summary>Kỳ nhập học tại trường nước ngoài (catalog STUDENT_INTAKE_TERM).</summary>
    public Guid? IntakeTermItemId { get; private set; }
    /// <summary>Trường du học mục tiêu / đã chốt (catalog STUDENT_TARGET_SCHOOL).</summary>
    public Guid? TargetSchoolItemId { get; private set; }
    /// <summary>Kết quả visa: Pending / Granted / Refused / Supplement.</summary>
    public string? VisaResult { get; private set; }
    public DateOnly? VisaResultDate { get; private set; }
    /// <summary>Ngày bay thực tế (xuất cảnh).</summary>
    public DateOnly? DepartureDate { get; private set; }

    public static readonly IReadOnlySet<string> VisaResults = new HashSet<string> { "Pending", "Granted", "Refused", "Supplement" };

    /// <summary>Kế hoạch du học & kết quả visa/xuất cảnh (Excel SHD › DS học viên).</summary>
    public void SetDossierPlanning(
        int? highSchoolAbsentDays,
        Guid? intakeTermItemId,
        Guid? targetSchoolItemId,
        string? visaResult,
        DateOnly? visaResultDate,
        DateOnly? departureDate,
        Guid? updatedByUserId)
    {
        if (highSchoolAbsentDays is < 0 or > 500)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Số buổi nghỉ cấp 3 phải từ 0 đến 500.");
        var visa = string.IsNullOrWhiteSpace(visaResult) ? null : visaResult.Trim();
        if (visa is not null && !VisaResults.Contains(visa))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Kết quả visa '{visa}' không hợp lệ.");
        if (visa is null && visaResultDate.HasValue)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Vui lòng chọn kết quả visa trước khi nhập ngày có kết quả.");

        HighSchoolAbsentDays = highSchoolAbsentDays;
        IntakeTermItemId = intakeTermItemId;
        TargetSchoolItemId = targetSchoolItemId;
        VisaResult = visa;
        VisaResultDate = visaResultDate;
        DepartureDate = departureDate;
        UpdatedByUserId = updatedByUserId;
        MarkUpdated();
    }

    /// <summary>
    /// PO-3 (06/12/2026): kết quả visa trên hồ sơ học viên đi theo lần nộp mới nhất của hồ sơ visa
    /// (AdmissionVisa gọi qua IStudentVisaOutcomeSync). Chỉ đổi hai trường visa, không đụng kế hoạch du học.
    /// </summary>
    public void SetVisaOutcome(string? visaResult, DateOnly? visaResultDate, Guid? updatedByUserId)
    {
        var visa = string.IsNullOrWhiteSpace(visaResult) ? null : visaResult.Trim();
        if (visa is not null && !VisaResults.Contains(visa))
            throw new BusinessRuleViolationException("VALIDATION_ERROR", $"Kết quả visa '{visa}' không hợp lệ.");
        if (visa is null && visaResultDate.HasValue)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Không có kết quả visa thì không có ngày có kết quả.");

        VisaResult = visa;
        VisaResultDate = visaResultDate;
        UpdatedByUserId = updatedByUserId;
        MarkUpdated();
    }

    // Liên hệ khẩn cấp (BR06): tên và số điện thoại cùng có hoặc cùng trống.
    // Số điện thoại lưu dạng string => giữ nguyên số 0 đầu.
    public string? EmergencyContact1Name { get; private set; }
    public string? EmergencyContact1Phone { get; private set; }
    public string? EmergencyContact2Name { get; private set; }
    public string? EmergencyContact2Phone { get; private set; }

    public string? Notes { get; private set; }

    // Phạm vi dữ liệu (scope) - quyết định ai được nhìn thấy hồ sơ
    public Guid LegalEntityId { get; private set; }
    public Guid? BusinessUnitId { get; private set; }
    public Guid? BranchId { get; private set; }

    // Mở rộng thông tin học vấn, nguyện vọng & phụ trách (Extension V3)
    public string? StudyAbroadAspiration { get; private set; }
    public DateTime? ExpectedDepartureMonth { get; private set; }
    public Guid? ProcessingStaffUserId { get; private set; }
    public Guid? ProcessingStaffEmployeeId { get; private set; }
    public Guid? SalesOwnerUserId { get; private set; }
    public Guid? SalesOwnerEmployeeId { get; private set; }
    public string? InternalNotes { get; private set; }
    public int? GraduationYear { get; private set; }
    public decimal? HighSchoolGpaGrade10 { get; private set; }
    public decimal? HighSchoolGpaGrade11 { get; private set; }
    public decimal? HighSchoolGpaGrade12 { get; private set; }

    public bool IsDeleted { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private StudentProfile() { }

    public StudentProfile(
        Guid partyId,
        Guid legalEntityId,
        Guid? businessUnitId = null,
        Guid? branchId = null,
        Guid? createdByUserId = null)
    {
        if (partyId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_PARTY_ID", "Định danh Party của học viên không hợp lệ.");
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_LEGAL_ENTITY", "Pháp nhân quản lý hồ sơ học viên không hợp lệ.");

        PartyId = partyId;
        LegalEntityId = legalEntityId;
        BusinessUnitId = businessUnitId;
        BranchId = branchId;
        CreatedByUserId = createdByUserId;
        IsDeleted = false;
    }

    /// <summary>
    /// Cập nhật thông tin hồ sơ học viên. BR07: LastContactDate chỉ được gán khi
    /// người dùng chủ động gửi giá trị mới - không bao giờ tự động ghi đè.
    /// </summary>
    public void Update(
        Guid? educationLevelItemId,
        Guid? degreeItemId,
        Guid? schoolItemId,
        string? additionalCertificates,
        Guid? ethnicityItemId,
        Guid? maritalStatusItemId,
        DateTime? lastContactDate,
        string? emergencyContact1Name,
        string? emergencyContact1Phone,
        string? emergencyContact2Name,
        string? emergencyContact2Phone,
        string? notes,
        Guid? businessUnitId,
        Guid? branchId,
        Guid? updatedByUserId)
    {
        ValidateEmergencyContact(1, emergencyContact1Name, emergencyContact1Phone);
        ValidateEmergencyContact(2, emergencyContact2Name, emergencyContact2Phone);

        EducationLevelItemId = educationLevelItemId;
        DegreeItemId = degreeItemId;
        SchoolItemId = schoolItemId;
        AdditionalCertificates = Normalize(additionalCertificates);
        EthnicityItemId = ethnicityItemId;
        MaritalStatusItemId = maritalStatusItemId;
        LastContactDate = lastContactDate?.Date;
        EmergencyContact1Name = Normalize(emergencyContact1Name);
        EmergencyContact1Phone = NormalizePhone(emergencyContact1Phone);
        EmergencyContact2Name = Normalize(emergencyContact2Name);
        EmergencyContact2Phone = NormalizePhone(emergencyContact2Phone);
        Notes = Normalize(notes);
        BusinessUnitId = businessUnitId;
        BranchId = branchId;
        UpdatedByUserId = updatedByUserId;

        MarkUpdated();
    }

    /// <summary>
    /// Cập nhật thông tin mở rộng (nguyện vọng, nhân sự phụ trách, GPA THPT, năm tốt nghiệp).
    /// </summary>
    public void UpdateExtendedInfo(
        string? studyAbroadAspiration,
        DateTime? expectedDepartureMonth,
        Guid? processingStaffUserId,
        Guid? salesOwnerUserId,
        string? internalNotes,
        int? graduationYear,
        decimal? highSchoolGpaGrade10,
        decimal? highSchoolGpaGrade11,
        decimal? highSchoolGpaGrade12,
        Guid? processingStaffEmployeeId = null,
        Guid? salesOwnerEmployeeId = null)
    {
        StudyAbroadAspiration = Normalize(studyAbroadAspiration);
        ExpectedDepartureMonth = expectedDepartureMonth.HasValue
            ? new DateTime(expectedDepartureMonth.Value.Year, expectedDepartureMonth.Value.Month, 1)
            : null;
        ProcessingStaffUserId = processingStaffUserId;
        SalesOwnerUserId = salesOwnerUserId;
        ProcessingStaffEmployeeId = processingStaffEmployeeId;
        SalesOwnerEmployeeId = salesOwnerEmployeeId;
        InternalNotes = Normalize(internalNotes);
        GraduationYear = graduationYear;
        HighSchoolGpaGrade10 = highSchoolGpaGrade10;
        HighSchoolGpaGrade11 = highSchoolGpaGrade11;
        HighSchoolGpaGrade12 = highSchoolGpaGrade12;

        MarkUpdated();
    }

    /// <summary>
    /// Phân công lại Sales phụ trách cho hồ sơ học viên (dùng cho thao tác hàng loạt an toàn).
    /// </summary>
    public void AssignSalesOwner(Guid? salesOwnerEmployeeId, Guid? salesOwnerUserId, Guid? updatedByUserId)
    {
        SalesOwnerEmployeeId = salesOwnerEmployeeId;
        SalesOwnerUserId = salesOwnerUserId;
        UpdatedByUserId = updatedByUserId;
        MarkUpdated();
    }

    /// <summary>
    /// Phân công lại Cán bộ xử lý hồ sơ cho học viên.
    /// </summary>
    public void AssignProcessingStaff(Guid? processingStaffEmployeeId, Guid? processingStaffUserId, Guid? updatedByUserId)
    {
        ProcessingStaffEmployeeId = processingStaffEmployeeId;
        ProcessingStaffUserId = processingStaffUserId;
        UpdatedByUserId = updatedByUserId;
        MarkUpdated();
    }

    /// <summary>
    /// Ghi nhận dấu mốc cập nhật từ các thao tác đồng bộ trạng thái Party.
    /// </summary>
    public void MarkUpdatedBy(Guid? updatedByUserId)
    {
        UpdatedByUserId = updatedByUserId;
        MarkUpdated();
    }

    /// <summary>
    /// Gán ngày liên hệ gần nhất (BR07) - dùng khi người dùng nhập tay.
    /// </summary>
    public void SetLastContactDate(DateTime? lastContactDate)
    {
        LastContactDate = lastContactDate?.Date;
        MarkUpdated();
    }

    /// <summary>
    /// Ngày nhập học — mốc tính hạn các giai đoạn checklist hồ sơ và chọn bộ checklist đang hiệu lực.
    /// </summary>
    public void SetTrainingStatus(Guid? trainingStatusItemId, Guid? updatedByUserId)
    {
        if (TrainingStatusItemId == trainingStatusItemId)
            return;
        TrainingStatusItemId = trainingStatusItemId;
        UpdatedByUserId = updatedByUserId;
        MarkUpdated();
    }

    /// <summary>
    /// Chuyển mốc tiến độ hồ sơ, tiến hoặc lùi tự do; ghi chú không bắt buộc
    /// (chủ sản phẩm bỏ ràng buộc "lùi mốc phải ghi lý do" ngày 05/12/2026).
    /// Trả về bản ghi lịch sử bất biến để lưu kèm; lịch sử vẫn đánh dấu lần lùi mốc.
    /// </summary>
    public StudentDossierMilestoneHistory ChangeDossierMilestone(
        Guid toItemId, int toOrder, int? fromOrder, string? note, Guid? changedByUserId)
    {
        if (toItemId == Guid.Empty)
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Vui lòng chọn mốc tiến độ.");
        if (DossierMilestoneItemId == toItemId)
            throw new BusinessRuleViolationException("MILESTONE_UNCHANGED", "Học viên đang ở mốc này.");

        var isBackward = fromOrder.HasValue && toOrder < fromOrder.Value;

        var history = new StudentDossierMilestoneHistory(PartyId, DossierMilestoneItemId, toItemId, isBackward, note, changedByUserId);
        DossierMilestoneItemId = toItemId;
        DossierMilestoneChangedAtUtc = history.ChangedAtUtc;
        UpdatedByUserId = changedByUserId;
        MarkUpdated();
        return history;
    }

    public void SetEnrollmentDate(DateOnly? enrollmentDate, Guid? updatedByUserId)
    {
        EnrollmentDate = enrollmentDate;
        UpdatedByUserId = updatedByUserId;
        MarkUpdated();
    }

    public void SoftDelete()
    {
        IsDeleted = true;
        MarkUpdated();
    }

    /// <summary>
    /// BR06: tên và số điện thoại của liên hệ khẩn cấp phải cùng có hoặc cùng trống.
    /// </summary>
    private static void ValidateEmergencyContact(int index, string? name, string? phone)
    {
        var hasName = !string.IsNullOrWhiteSpace(name);
        var hasPhone = !string.IsNullOrWhiteSpace(phone);

        if (hasName != hasPhone)
        {
            throw new BusinessRuleViolationException(
                "INVALID_EMERGENCY_CONTACT",
                $"Liên hệ khẩn cấp {index}: phải nhập cả tên và số điện thoại, hoặc để trống cả hai.");
        }
    }

    private static string? Normalize(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    /// <summary>
    /// BR06: số điện thoại luôn lưu dạng string, chỉ cắt khoảng trắng thừa,
    /// tuyệt đối không chuyển sang số để giữ nguyên các số 0 đầu.
    /// </summary>
    private static string? NormalizePhone(string? phone) =>
        string.IsNullOrWhiteSpace(phone) ? null : phone.Trim();
}

/// <summary>
/// Kết quả học tập Đại học / Cao đẳng theo năm.
/// </summary>
public class StudentAcademicResult : BaseEntity
{
    public Guid PartyId { get; private set; }
    public string EducationLevel { get; private set; } = string.Empty;
    public int AcademicYear { get; private set; }
    public decimal Gpa { get; private set; }
    public decimal GradingScale { get; private set; } = 10.0m;
    /// <summary>Tên trường CĐ/ĐH (G17 — migration 0041).</summary>
    public string? SchoolName { get; private set; }
    /// <summary>Ngành học (G17 — migration 0041).</summary>
    public string? MajorName { get; private set; }
    public bool IsDeleted { get; private set; }

    private StudentAcademicResult() { }

    /// <summary>Ghi nhận tên trường / ngành học (tuỳ chọn, tối đa 200 ký tự).</summary>
    public void SetInstitution(string? schoolName, string? majorName)
    {
        static string? Clean(string? v, string label)
        {
            if (string.IsNullOrWhiteSpace(v)) return null;
            var t = v.Trim();
            if (t.Length > 200)
                throw new BusinessRuleViolationException("VALUE_TOO_LONG", $"{label} tối đa 200 ký tự.");
            return t;
        }

        SchoolName = Clean(schoolName, "Tên trường");
        MajorName = Clean(majorName, "Ngành học");
    }

    public StudentAcademicResult(
        Guid partyId,
        string educationLevel,
        int academicYear,
        decimal gpa,
        decimal gradingScale = 10.0m)
    {
        if (partyId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_PARTY_ID", "PartyId không hợp lệ.");
        if (string.IsNullOrWhiteSpace(educationLevel))
            throw new BusinessRuleViolationException("INVALID_EDUCATION_LEVEL", "Bậc học không được để trống.");
        if (academicYear < 1 || academicYear > 10)
            throw new BusinessRuleViolationException("INVALID_ACADEMIC_YEAR", "Năm học không hợp lệ (1-10).");
        if (gpa < 0 || gpa > gradingScale)
            throw new BusinessRuleViolationException("INVALID_GPA", $"Điểm GPA ({gpa}) phải nằm trong thang điểm (0 - {gradingScale}).");

        PartyId = partyId;
        EducationLevel = educationLevel.Trim();
        AcademicYear = academicYear;
        Gpa = gpa;
        GradingScale = gradingScale > 0 ? gradingScale : 10.0m;
        IsDeleted = false;
    }

    public void Update(string educationLevel, int academicYear, decimal gpa, decimal gradingScale)
    {
        if (string.IsNullOrWhiteSpace(educationLevel))
            throw new BusinessRuleViolationException("INVALID_EDUCATION_LEVEL", "Bậc học không được để trống.");
        if (academicYear < 1 || academicYear > 10)
            throw new BusinessRuleViolationException("INVALID_ACADEMIC_YEAR", "Năm học không hợp lệ (1-10).");
        if (gpa < 0 || gpa > gradingScale)
            throw new BusinessRuleViolationException("INVALID_GPA", $"Điểm GPA ({gpa}) phải nằm trong thang điểm (0 - {gradingScale}).");

        EducationLevel = educationLevel.Trim();
        AcademicYear = academicYear;
        Gpa = gpa;
        GradingScale = gradingScale > 0 ? gradingScale : 10.0m;
        MarkUpdated();
    }

    public void SoftDelete()
    {
        IsDeleted = true;
        MarkUpdated();
    }
}

/// <summary>
/// Thành viên gia đình học viên.
/// </summary>
public class StudentFamilyMember : BaseEntity
{
    public Guid PartyId { get; private set; }
    public string FullName { get; private set; } = string.Empty;
    public Guid RelationshipItemId { get; private set; }
    public DateTime? DateOfBirth { get; private set; }
    public string? Occupation { get; private set; }
    /// <summary>SĐT thành viên gia đình (Excel SHD › SĐT bố / SĐT mẹ) — migration 0040.</summary>
    public string? PhoneNumber { get; private set; }
    public string? Notes { get; private set; }
    public bool IsDeleted { get; private set; }

    private StudentFamilyMember() { }

    public StudentFamilyMember(
        Guid partyId,
        string fullName,
        Guid relationshipItemId,
        DateTime? dateOfBirth = null,
        string? occupation = null,
        string? notes = null)
    {
        if (partyId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_PARTY_ID", "PartyId không hợp lệ.");
        if (string.IsNullOrWhiteSpace(fullName))
            throw new BusinessRuleViolationException("INVALID_FULL_NAME", "Họ tên thành viên không được để trống.");
        if (relationshipItemId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_RELATIONSHIP", "Mối quan hệ không được để trống.");

        PartyId = partyId;
        FullName = fullName.Trim();
        RelationshipItemId = relationshipItemId;
        DateOfBirth = dateOfBirth?.Date;
        Occupation = string.IsNullOrWhiteSpace(occupation) ? null : occupation.Trim();
        Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
        IsDeleted = false;
    }

    public void Update(string fullName, Guid relationshipItemId, DateTime? dateOfBirth, string? occupation, string? notes)
    {
        if (string.IsNullOrWhiteSpace(fullName))
            throw new BusinessRuleViolationException("INVALID_FULL_NAME", "Họ tên thành viên không được để trống.");
        if (relationshipItemId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_RELATIONSHIP", "Mối quan hệ không được để trống.");

        FullName = fullName.Trim();
        RelationshipItemId = relationshipItemId;
        DateOfBirth = dateOfBirth?.Date;
        Occupation = string.IsNullOrWhiteSpace(occupation) ? null : occupation.Trim();
        Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
        MarkUpdated();
    }

    public void SetPhoneNumber(string? phoneNumber)
    {
        var value = string.IsNullOrWhiteSpace(phoneNumber) ? null : phoneNumber.Trim();
        if (value is { Length: > 50 })
            throw new BusinessRuleViolationException("VALIDATION_ERROR", "Số điện thoại thành viên gia đình tối đa 50 ký tự.");
        PhoneNumber = value;
        MarkUpdated();
    }

    public void SoftDelete()
    {
        IsDeleted = true;
        MarkUpdated();
    }
}

/// <summary>
/// Thu nhập gia đình theo giai đoạn.
/// </summary>
public class StudentFamilyIncomePeriod : BaseEntity
{
    public Guid PartyId { get; private set; }
    public int IncomeYear { get; private set; }
    public DateTime PeriodFromMonth { get; private set; }
    public DateTime PeriodToMonth { get; private set; }
    public decimal TotalIncome { get; private set; }
    public string CurrencyCode { get; private set; } = "VND";
    public bool IsDeleted { get; private set; }

    private StudentFamilyIncomePeriod() { }

    public StudentFamilyIncomePeriod(
        Guid partyId,
        int incomeYear,
        DateTime periodFromMonth,
        DateTime periodToMonth,
        decimal totalIncome,
        string currencyCode = "VND")
    {
        if (partyId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_PARTY_ID", "PartyId không hợp lệ.");
        if (totalIncome < 0)
            throw new BusinessRuleViolationException("INVALID_INCOME", "Tổng thu nhập không được âm.");

        var from = new DateTime(periodFromMonth.Year, periodFromMonth.Month, 1);
        var to = new DateTime(periodToMonth.Year, periodToMonth.Month, 1);
        if (from > to)
            throw new BusinessRuleViolationException("INVALID_PERIOD", "Thời gian bắt đầu không được lớn hơn thời gian kết thúc.");

        PartyId = partyId;
        IncomeYear = incomeYear;
        PeriodFromMonth = from;
        PeriodToMonth = to;
        TotalIncome = totalIncome;
        CurrencyCode = string.IsNullOrWhiteSpace(currencyCode) ? "VND" : currencyCode.Trim().ToUpperInvariant();
        IsDeleted = false;
    }

    public void Update(int incomeYear, DateTime periodFromMonth, DateTime periodToMonth, decimal totalIncome, string currencyCode)
    {
        if (totalIncome < 0)
            throw new BusinessRuleViolationException("INVALID_INCOME", "Tổng thu nhập không được âm.");

        var from = new DateTime(periodFromMonth.Year, periodFromMonth.Month, 1);
        var to = new DateTime(periodToMonth.Year, periodToMonth.Month, 1);
        if (from > to)
            throw new BusinessRuleViolationException("INVALID_PERIOD", "Thời gian bắt đầu không được lớn hơn thời gian kết thúc.");

        IncomeYear = incomeYear;
        PeriodFromMonth = from;
        PeriodToMonth = to;
        TotalIncome = totalIncome;
        CurrencyCode = string.IsNullOrWhiteSpace(currencyCode) ? "VND" : currencyCode.Trim().ToUpperInvariant();
        MarkUpdated();
    }

    public void SoftDelete()
    {
        IsDeleted = true;
        MarkUpdated();
    }
}

/// <summary>
/// Địa chỉ của học viên: thường trú / tạm trú.
/// Lưu snapshot phiên bản địa lý (ProvinceUnitVersionId / WardUnitVersionId) để
/// giữ đúng tên địa lý tại thời điểm ghi nhận - không tự cập nhật khi Geography có version mới.
/// </summary>
public class StudentAddress : BaseEntity
{
    public Guid PartyId { get; private set; }

    /// <summary>Loại địa chỉ: Permanent | Temporary.</summary>
    public StudentAddressType AddressType { get; private set; }

    public Guid? ProvinceUnitId { get; private set; }
    public Guid? ProvinceUnitVersionId { get; private set; }
    public Guid? WardUnitId { get; private set; }
    public Guid? WardUnitVersionId { get; private set; }
    public string? Detail { get; private set; }

    public bool IsDeleted { get; private set; }

    private StudentAddress() { }

    public StudentAddress(
        Guid partyId,
        StudentAddressType addressType,
        Guid? provinceUnitId = null,
        Guid? provinceUnitVersionId = null,
        Guid? wardUnitId = null,
        Guid? wardUnitVersionId = null,
        string? detail = null)
    {
        if (partyId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_PARTY_ID", "Định danh Party của học viên không hợp lệ.");
        if (!Enum.IsDefined(addressType))
            throw new BusinessRuleViolationException("INVALID_ADDRESS_TYPE", "Loại địa chỉ không hợp lệ.");

        PartyId = partyId;
        AddressType = addressType;
        ProvinceUnitId = provinceUnitId;
        ProvinceUnitVersionId = provinceUnitVersionId;
        WardUnitId = wardUnitId;
        WardUnitVersionId = wardUnitVersionId;
        Detail = string.IsNullOrWhiteSpace(detail) ? null : detail.Trim();
        IsDeleted = false;
    }

    public void Update(
        Guid? provinceUnitId,
        Guid? provinceUnitVersionId,
        Guid? wardUnitId,
        Guid? wardUnitVersionId,
        string? detail)
    {
        ProvinceUnitId = provinceUnitId;
        ProvinceUnitVersionId = provinceUnitVersionId;
        WardUnitId = wardUnitId;
        WardUnitVersionId = wardUnitVersionId;
        Detail = string.IsNullOrWhiteSpace(detail) ? null : detail.Trim();
        MarkUpdated();
    }

    /// <summary>
    /// Gán PartyId sau khi Party đã được tạo (địa chỉ được dựng trước khi có Id Party).
    /// </summary>
    public void AssignPartyId(Guid partyId)
    {
        if (partyId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_PARTY_ID", "Định danh Party của học viên không hợp lệ.");

        PartyId = partyId;
    }

    public void SoftDelete()
    {
        IsDeleted = true;
        MarkUpdated();
    }
}

/// <summary>
/// Liên kết tài liệu (Doc_Documents của Document Foundation) với hồ sơ học viên.
/// Không sở hữu binary - binary thuộc Document Foundation.
/// </summary>
public class StudentDocumentLink
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid PartyId { get; private set; }
    public Guid DocumentId { get; private set; }

    /// <summary>Nhóm tài liệu, ví dụ: StudentProfile.</summary>
    public string DocumentCategory { get; private set; } = "StudentProfile";

    public Guid LinkedByUserId { get; private set; }
    public DateTime LinkedAtUtc { get; private set; } = DateTime.UtcNow;
    public bool IsActive { get; private set; } = true;

    private StudentDocumentLink() { }

    public StudentDocumentLink(
        Guid partyId,
        Guid documentId,
        Guid linkedByUserId,
        string documentCategory = "StudentProfile")
    {
        if (partyId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_PARTY_ID", "Định danh Party của học viên không hợp lệ.");
        if (documentId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_DOCUMENT_ID", "Định danh tài liệu không hợp lệ.");
        if (linkedByUserId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_USER_ID", "Định danh người liên kết tài liệu không hợp lệ.");

        PartyId = partyId;
        DocumentId = documentId;
        LinkedByUserId = linkedByUserId;
        DocumentCategory = string.IsNullOrWhiteSpace(documentCategory) ? "StudentProfile" : documentCategory.Trim();
        LinkedAtUtc = DateTime.UtcNow;
        IsActive = true;
    }

    public void Deactivate()
    {
        IsActive = false;
    }
}

/// <summary>Lịch sử chuyển mốc tiến độ hồ sơ (append-only) — Std_StudentDossierMilestoneHistory.</summary>
public class StudentDossierMilestoneHistory : BaseEntity
{
    public Guid PartyId { get; private set; }
    public Guid? FromItemId { get; private set; }
    public Guid ToItemId { get; private set; }
    public bool IsBackward { get; private set; }
    public string? Note { get; private set; }
    public Guid? ChangedByUserId { get; private set; }
    public DateTime ChangedAtUtc { get; private set; }

    private StudentDossierMilestoneHistory() { }

    internal StudentDossierMilestoneHistory(Guid partyId, Guid? fromItemId, Guid toItemId, bool isBackward, string? note, Guid? changedByUserId)
    {
        PartyId = partyId;
        FromItemId = fromItemId;
        ToItemId = toItemId;
        IsBackward = isBackward;
        Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        ChangedByUserId = changedByUserId;
        ChangedAtUtc = DateTime.UtcNow;
    }
}
