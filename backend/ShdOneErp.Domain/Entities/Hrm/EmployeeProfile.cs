using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

// =====================================================================================
// HRM-EMP-001 E4 — trang hồ sơ: sửa từng thẻ, lịch sử từng ô, gia đình & người phụ thuộc, trình độ,
// bản nháp tiếp nhận (mục 9.1, 9.2, 9.4 UX-08).
// =====================================================================================

/// <summary>Lý do bắt buộc khi sửa CCCD / họ tên / ngày sinh (mục 9.2).</summary>
public static class ProfileChangeReasons
{
    /// <summary>Nhập sai — sửa đè (CCCD sai được sửa tại chỗ, không giữ số sai).</summary>
    public const string Typo = "TYPO";
    /// <summary>Đổi CCCD mới — CCCD cũ giữ lại ở trạng thái hết hiệu lực.</summary>
    public const string NewId = "NEW_ID";
    /// <summary>Khác — bắt buộc ghi chú; CCCD cũ được giữ lại (an toàn hơn).</summary>
    public const string Other = "OTHER";

    public static readonly IReadOnlyList<string> All = new[] { Typo, NewId, Other };

    public static string Label(string? code) => code switch
    {
        Typo => "Nhập sai",
        NewId => "Đổi CCCD mới",
        Other => "Khác",
        _ => code ?? string.Empty,
    };
}

/// <summary>
/// Một lần sửa một ô trên hồ sơ (🕘 xem lịch sử: giá trị cũ, ai sửa, ngày nào). Ghi tường minh bởi service — không suy ra
/// từ nhật ký kỹ thuật, để có nhãn tiếng Việt, lý do và che giá trị nhạy cảm theo quyền.
/// </summary>
public class EmployeeFieldChange : BaseEntity
{
    public Guid EmployeeId { get; private set; }
    /// <summary>Khóa ô, vd. "personal.citizenId", "contact.phone", "address.PermanentResidence", "dependent", "education".</summary>
    public string FieldKey { get; private set; } = string.Empty;
    public string FieldLabel { get; private set; } = string.Empty;
    public string? OldValue { get; private set; }
    public string? NewValue { get; private set; }
    public string? ReasonCode { get; private set; }
    public string? ReasonNote { get; private set; }
    /// <summary>Giá trị nhạy cảm (CCCD, ngày sinh người thân…) — chỉ người có quyền xem thông tin nhạy cảm mới thấy.</summary>
    public bool IsSensitive { get; private set; }
    public Guid? ChangedByUserId { get; private set; }
    public string? ChangedByName { get; private set; }

    private EmployeeFieldChange() { }

    public EmployeeFieldChange(Guid employeeId, string fieldKey, string fieldLabel, string? oldValue, string? newValue,
        bool isSensitive, string? reasonCode, string? reasonNote, Guid? changedByUserId, string? changedByName)
    {
        EmployeeId = employeeId;
        FieldKey = Trunc(fieldKey, 100)!;
        FieldLabel = Trunc(fieldLabel, 200)!;
        OldValue = Trunc(oldValue, 500);
        NewValue = Trunc(newValue, 500);
        IsSensitive = isSensitive;
        ReasonCode = Trunc(reasonCode, 30);
        ReasonNote = Trunc(reasonNote, 500);
        ChangedByUserId = changedByUserId;
        ChangedByName = Trunc(changedByName, 200);
    }

    private static string? Trunc(string? value, int max)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var v = value.Trim();
        return v.Length > max ? v[..max] : v;
    }
}

/// <summary>Quan hệ gia đình dùng cho thẻ "Gia đình &amp; người phụ thuộc".</summary>
public static class FamilyRelationships
{
    public static readonly IReadOnlyDictionary<string, string> Labels = new Dictionary<string, string>
    {
        ["FATHER"] = "Cha",
        ["MOTHER"] = "Mẹ",
        ["SPOUSE"] = "Vợ / chồng",
        ["CHILD"] = "Con",
        ["SIBLING"] = "Anh / chị / em",
        ["OTHER"] = "Khác",
    };

    public static string Label(string? code) => code != null && Labels.TryGetValue(code, out var l) ? l : code ?? string.Empty;
}

/// <summary>Người thân / người phụ thuộc giảm trừ gia cảnh ⚖️ (thuế TNCN).</summary>
public class EmployeeDependent : BaseEntity
{
    public Guid EmployeeId { get; private set; }
    public string FullName { get; private set; } = string.Empty;
    public string Relationship { get; private set; } = "OTHER";
    public DateTime? DateOfBirth { get; private set; }
    public string? CitizenId { get; private set; }
    public string? PhoneNumber { get; private set; }
    /// <summary>Đăng ký giảm trừ gia cảnh.</summary>
    public bool IsTaxDependent { get; private set; }
    public DateTime? TaxDependentFrom { get; private set; }
    public DateTime? TaxDependentTo { get; private set; }
    public string? Notes { get; private set; }

    private EmployeeDependent() { }

    public EmployeeDependent(Guid employeeId, string fullName, string relationship, DateTime? dateOfBirth, string? citizenId,
        string? phoneNumber, bool isTaxDependent, DateTime? taxDependentFrom, DateTime? taxDependentTo, string? notes)
    {
        EmployeeId = employeeId;
        Set(fullName, relationship, dateOfBirth, citizenId, phoneNumber, isTaxDependent, taxDependentFrom, taxDependentTo, notes);
    }

    public void Update(string fullName, string relationship, DateTime? dateOfBirth, string? citizenId,
        string? phoneNumber, bool isTaxDependent, DateTime? taxDependentFrom, DateTime? taxDependentTo, string? notes)
    {
        Set(fullName, relationship, dateOfBirth, citizenId, phoneNumber, isTaxDependent, taxDependentFrom, taxDependentTo, notes);
        MarkUpdated();
    }

    private void Set(string fullName, string relationship, DateTime? dateOfBirth, string? citizenId,
        string? phoneNumber, bool isTaxDependent, DateTime? taxDependentFrom, DateTime? taxDependentTo, string? notes)
    {
        if (string.IsNullOrWhiteSpace(fullName))
            throw new BusinessRuleViolationException("DEPENDENT_NAME_REQUIRED", "Nhập họ tên người thân.");
        if (string.IsNullOrWhiteSpace(relationship) || !FamilyRelationships.Labels.ContainsKey(relationship.Trim()))
            throw new BusinessRuleViolationException("DEPENDENT_RELATIONSHIP_INVALID", "Chọn quan hệ với nhân sự.");
        if (dateOfBirth.HasValue && dateOfBirth.Value.Date > DateTime.UtcNow.Date)
            throw new BusinessRuleViolationException("DEPENDENT_DOB_IN_FUTURE", "Ngày sinh không được sau hôm nay.");
        if (isTaxDependent && taxDependentFrom.HasValue && taxDependentTo.HasValue && taxDependentTo.Value.Date < taxDependentFrom.Value.Date)
            throw new BusinessRuleViolationException("DEPENDENT_TAX_RANGE_INVALID", "Ngày kết thúc giảm trừ phải sau ngày bắt đầu.");

        FullName = fullName.Trim();
        Relationship = relationship.Trim();
        DateOfBirth = dateOfBirth?.Date;
        CitizenId = string.IsNullOrWhiteSpace(citizenId) ? null : citizenId.Trim();
        PhoneNumber = string.IsNullOrWhiteSpace(phoneNumber) ? null : phoneNumber.Trim();
        IsTaxDependent = isTaxDependent;
        TaxDependentFrom = isTaxDependent ? taxDependentFrom?.Date : null;
        TaxDependentTo = isTaxDependent ? taxDependentTo?.Date : null;
        Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
    }

    public string Summary() => $"{FullName} ({FamilyRelationships.Label(Relationship)}){(IsTaxDependent ? " · giảm trừ gia cảnh" : string.Empty)}";
}

/// <summary>Trình độ học vấn / chuyên môn / chứng chỉ.</summary>
public static class EducationLevels
{
    public static readonly IReadOnlyDictionary<string, string> Labels = new Dictionary<string, string>
    {
        ["HIGH_SCHOOL"] = "THPT",
        ["VOCATIONAL"] = "Trung cấp",
        ["COLLEGE"] = "Cao đẳng",
        ["BACHELOR"] = "Đại học",
        ["MASTER"] = "Thạc sĩ",
        ["DOCTOR"] = "Tiến sĩ",
        ["CERTIFICATE"] = "Chứng chỉ",
    };

    public static string Label(string? code) => code != null && Labels.TryGetValue(code, out var l) ? l : code ?? string.Empty;
}

public class EmployeeEducation : BaseEntity
{
    public Guid EmployeeId { get; private set; }
    public string Level { get; private set; } = "BACHELOR";
    /// <summary>Tên bằng / chứng chỉ, vd. "TOPIK 5", "Cử nhân Ngôn ngữ Hàn".</summary>
    public string? Title { get; private set; }
    public string? Major { get; private set; }
    public string? School { get; private set; }
    public int? GraduationYear { get; private set; }
    public string? Classification { get; private set; }
    /// <summary>Trình độ cao nhất (hiện trên đầu thẻ).</summary>
    public bool IsHighest { get; private set; }
    public string? Notes { get; private set; }

    private EmployeeEducation() { }

    public EmployeeEducation(Guid employeeId, string level, string? title, string? major, string? school, int? graduationYear,
        string? classification, bool isHighest, string? notes)
    {
        EmployeeId = employeeId;
        Set(level, title, major, school, graduationYear, classification, isHighest, notes);
    }

    public void Update(string level, string? title, string? major, string? school, int? graduationYear,
        string? classification, bool isHighest, string? notes)
    {
        Set(level, title, major, school, graduationYear, classification, isHighest, notes);
        MarkUpdated();
    }

    public void SetHighest(bool isHighest)
    {
        if (IsHighest == isHighest) return;
        IsHighest = isHighest;
        MarkUpdated();
    }

    private void Set(string level, string? title, string? major, string? school, int? graduationYear,
        string? classification, bool isHighest, string? notes)
    {
        if (string.IsNullOrWhiteSpace(level) || !EducationLevels.Labels.ContainsKey(level.Trim()))
            throw new BusinessRuleViolationException("EDUCATION_LEVEL_INVALID", "Chọn trình độ.");
        if (graduationYear.HasValue && (graduationYear < 1950 || graduationYear > DateTime.UtcNow.Year + 1))
            throw new BusinessRuleViolationException("EDUCATION_YEAR_INVALID", "Năm tốt nghiệp không hợp lệ.");
        if (string.IsNullOrWhiteSpace(title) && string.IsNullOrWhiteSpace(major) && string.IsNullOrWhiteSpace(school))
            throw new BusinessRuleViolationException("EDUCATION_DETAIL_REQUIRED", "Nhập tên bằng / chứng chỉ, chuyên ngành hoặc nơi đào tạo.");

        Level = level.Trim();
        Title = Clean(title);
        Major = Clean(major);
        School = Clean(school);
        GraduationYear = graduationYear;
        Classification = Clean(classification);
        IsHighest = isHighest;
        Notes = Clean(notes);
    }

    private static string? Clean(string? v) => string.IsNullOrWhiteSpace(v) ? null : v.Trim();

    public string Summary()
    {
        var parts = new[] { EducationLevels.Label(Level), Title, Major, School, GraduationYear?.ToString() }
            .Where(p => !string.IsNullOrWhiteSpace(p));
        return string.Join(" · ", parts);
    }
}

/// <summary>
/// Bản nháp tiếp nhận (UX-08): HR bấm "Lưu nháp" hoặc hệ thống tự lưu khi đang nhập; mở lại để làm tiếp.
/// Lưu ở máy chủ (không lưu CCCD / SĐT trong trình duyệt), chỉ người tạo thấy.
/// </summary>
public class OnboardingDraft : BaseEntity
{
    public Guid OwnerUserId { get; private set; }
    public Guid? LegalEntityId { get; private set; }
    /// <summary>Tên hiển thị trong danh sách nháp, vd. "Nguyễn Văn An · 0912 345 678".</summary>
    public string DisplayName { get; private set; } = string.Empty;
    public string PayloadJson { get; private set; } = "{}";

    private OnboardingDraft() { }

    public OnboardingDraft(Guid ownerUserId, Guid? legalEntityId, string displayName, string payloadJson)
    {
        OwnerUserId = ownerUserId;
        Set(legalEntityId, displayName, payloadJson);
    }

    public void Update(Guid? legalEntityId, string displayName, string payloadJson)
    {
        Set(legalEntityId, displayName, payloadJson);
        MarkUpdated();
    }

    private void Set(Guid? legalEntityId, string displayName, string payloadJson)
    {
        if (string.IsNullOrWhiteSpace(payloadJson))
            throw new BusinessRuleViolationException("DRAFT_EMPTY", "Bản nháp trống.");
        if (payloadJson.Length > 200_000)
            throw new BusinessRuleViolationException("DRAFT_TOO_LARGE", "Bản nháp quá lớn.");
        LegalEntityId = legalEntityId;
        var name = string.IsNullOrWhiteSpace(displayName) ? "Nhân sự chưa đặt tên" : displayName.Trim();
        DisplayName = name.Length > 200 ? name[..200] : name;
        PayloadJson = payloadJson;
    }
}
