using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

public class Employee : BaseEntity
{
    public string EmployeeCode { get; private set; } = string.Empty;
    public Guid PartyId { get; private set; }
    public Guid? UserId { get; private set; }
    /// <summary>Email công việc (công ty cấp) — dùng để khớp tài khoản đăng nhập / SSO. Lưu chữ thường.</summary>
    public string? WorkEmail { get; private set; }
    /// <summary>SĐT công việc do HR nhập (thẻ liên hệ nhanh) — khác SĐT cá nhân trong lý lịch. Lưu dạng gọn: chữ số, có thể bắt đầu '+'.</summary>
    public string? WorkPhone { get; private set; }
    public Guid LegalEntityId { get; private set; }
    public Guid? BusinessUnitId { get; private set; }
    public Guid? BranchId { get; private set; }
    public string Department { get; private set; } = string.Empty;
    public Guid? PositionId { get; private set; }
    public string JobTitle { get; private set; } = string.Empty;
    public Guid? JobGradeId { get; private set; }
    public string EmployeeRoleType { get; private set; } = "Salesman"; // Salesman, ProcessingOfficer, Teacher, Accountant, Manager, Other
    public string EmploymentType { get; private set; } = "FullTime";   // FullTime, PartTime, Probation, Contractor
    public Guid? DirectManagerEmployeeId { get; private set; }
    public DateTime? JoinedDate { get; private set; }
    public string Status { get; private set; } = "Active";             // Active, Probation, OnLeave, Resigned
    public bool IsSalesman { get; private set; } = false;
    public int MaxActiveLeads { get; private set; } = 50;
    public bool IsAutoLeadAssigned { get; private set; } = true;
    public string? Notes { get; private set; }
    public bool IsDeleted { get; private set; } = false;
    public DateTime? DeletedAtUtc { get; private set; }

    // Navigation collections
    private readonly List<Employment> _employments = new();
    public IReadOnlyCollection<Employment> Employments => _employments.AsReadOnly();

    private readonly List<EmployeeAddress> _addresses = new();
    public IReadOnlyCollection<EmployeeAddress> Addresses => _addresses.AsReadOnly();

    private readonly List<EmploymentEvent> _events = new();
    public IReadOnlyCollection<EmploymentEvent> Events => _events.AsReadOnly();

    // Private constructor for EF Core
    private Employee() { }

    public void SetWorkEmail(string? email)
    {
        if (string.IsNullOrWhiteSpace(email))
        {
            WorkEmail = null;
            MarkUpdated();
            return;
        }
        var value = email.Trim().ToLowerInvariant();
        var at = value.IndexOf('@');
        if (value.Length > 100 || at <= 0 || at == value.Length - 1 || value.Contains(' '))
            throw new BusinessRuleViolationException("INVALID_WORK_EMAIL", "Email công việc không hợp lệ.");
        WorkEmail = value;
        MarkUpdated();
    }

    /// <summary>Đặt SĐT công việc: bỏ khoảng trắng / . / - / ( ); còn 8–15 chữ số, '+' chỉ ở đầu. Rỗng = xoá.</summary>
    public void SetWorkPhone(string? phone)
    {
        if (string.IsNullOrWhiteSpace(phone))
        {
            WorkPhone = null;
            MarkUpdated();
            return;
        }
        var compact = new string(phone.Trim().Where(c => c is not (' ' or '.' or '-' or '(' or ')')).ToArray());
        var digits = compact.StartsWith('+') ? compact[1..] : compact;
        if (digits.Length is < 8 or > 15 || !digits.All(char.IsAsciiDigit))
            throw new BusinessRuleViolationException("INVALID_WORK_PHONE", "Số điện thoại công việc không hợp lệ (8–15 chữ số, có thể bắt đầu bằng +).");
        WorkPhone = compact;
        MarkUpdated();
    }

    /// <summary>Gắn / bỏ gắn tài khoản đăng nhập (null = bỏ gắn).</summary>
    public void LinkUser(Guid? userId)
    {
        UserId = userId;
        MarkUpdated();
    }

    public Employee(
        string employeeCode,
        Guid partyId,
        Guid? userId,
        Guid legalEntityId,
        Guid? businessUnitId,
        Guid? branchId,
        string department,
        string jobTitle,
        string employeeRoleType,
        string employmentType,
        Guid? directManagerEmployeeId,
        DateTime? joinedDate,
        string status,
        bool isSalesman,
        int maxActiveLeads,
        bool isAutoLeadAssigned,
        string? notes,
        Guid? positionId = null,
        Guid? jobGradeId = null)
    {
        SetEmployeeCode(employeeCode);
        PartyId = partyId;
        UserId = userId;
        LegalEntityId = legalEntityId;
        BusinessUnitId = businessUnitId;
        BranchId = branchId;
        SetDepartment(department);
        PositionId = positionId;
        SetJobTitle(jobTitle);
        JobGradeId = jobGradeId;
        EmployeeRoleType = string.IsNullOrWhiteSpace(employeeRoleType) ? "Salesman" : employeeRoleType.Trim();
        EmploymentType = string.IsNullOrWhiteSpace(employmentType) ? "FullTime" : employmentType.Trim();
        DirectManagerEmployeeId = directManagerEmployeeId;
        JoinedDate = joinedDate;
        Status = string.IsNullOrWhiteSpace(status) ? "Active" : status.Trim();
        IsSalesman = isSalesman;
        MaxActiveLeads = maxActiveLeads >= 0 ? maxActiveLeads : 50;
        IsAutoLeadAssigned = isAutoLeadAssigned;
        Notes = notes?.Trim();
    }

    public void Update(
        Guid? userId,
        Guid legalEntityId,
        Guid? businessUnitId,
        Guid? branchId,
        string department,
        string jobTitle,
        string employeeRoleType,
        string employmentType,
        Guid? directManagerEmployeeId,
        DateTime? joinedDate,
        string status,
        bool isSalesman,
        int maxActiveLeads,
        bool isAutoLeadAssigned,
        string? notes,
        Guid? positionId = null,
        Guid? jobGradeId = null)
    {
        UserId = userId;
        LegalEntityId = legalEntityId;
        BusinessUnitId = businessUnitId;
        BranchId = branchId;
        SetDepartment(department);
        PositionId = positionId ?? PositionId;
        SetJobTitle(jobTitle);
        JobGradeId = jobGradeId ?? JobGradeId;
        EmployeeRoleType = string.IsNullOrWhiteSpace(employeeRoleType) ? EmployeeRoleType : employeeRoleType.Trim();
        EmploymentType = string.IsNullOrWhiteSpace(employmentType) ? EmploymentType : employmentType.Trim();
        DirectManagerEmployeeId = directManagerEmployeeId;
        JoinedDate = joinedDate;
        Status = string.IsNullOrWhiteSpace(status) ? Status : status.Trim();
        IsSalesman = isSalesman;
        MaxActiveLeads = maxActiveLeads >= 0 ? maxActiveLeads : MaxActiveLeads;
        IsAutoLeadAssigned = isAutoLeadAssigned;
        Notes = notes?.Trim();
        MarkUpdated();
    }

    /// <summary>
    /// Ảnh chụp công tác hiện tại trên hồ sơ — chỉ cập nhật từ quyết định nhân sự đã áp dụng (HRM-EMP-001 E2)
    /// hoặc khi hủy / đính chính quyết định.
    /// </summary>
    public void SyncWorkSnapshot(Guid? businessUnitId, Guid? branchId, string department, string jobTitle, Guid? directManagerEmployeeId)
    {
        if (directManagerEmployeeId.HasValue && directManagerEmployeeId.Value == Id)
            throw new BusinessRuleViolationException("INVALID_MANAGER", "Không thể gán quản lý trực tiếp là chính bản thân nhân viên.");
        BusinessUnitId = businessUnitId;
        BranchId = branchId;
        SetDepartment(department);
        SetJobTitle(jobTitle);
        DirectManagerEmployeeId = directManagerEmployeeId;
        MarkUpdated();
    }

    // ---------------------------------------------------------------- Thông tin thuế, bảo hiểm, ngân hàng (E3 — tab Pháp lý)
    public string? TaxCode { get; private set; }
    public string? SocialInsuranceNumber { get; private set; }
    public string? BankName { get; private set; }
    public string? BankAccountNumber { get; private set; }
    public string? BankAccountHolder { get; private set; }

    /// <summary>MST cá nhân (10 số, hoặc 10 số + "-" + 3 số), số sổ BHXH (10 số). Bỏ trống = chưa có.</summary>
    public void SetLegalIdentifiers(string? taxCode, string? socialInsuranceNumber, string? bankName, string? bankAccountNumber, string? bankAccountHolder)
    {
        var tax = Clean(taxCode)?.Replace(" ", string.Empty);
        if (tax != null && !global::System.Text.RegularExpressions.Regex.IsMatch(tax, @"^\d{10}(-\d{3})?$"))
            throw new BusinessRuleViolationException("INVALID_TAX_CODE", "Mã số thuế cá nhân gồm 10 chữ số (hoặc 10 số + \"-\" + 3 số).");
        var si = Clean(socialInsuranceNumber)?.Replace(" ", string.Empty);
        if (si != null && !global::System.Text.RegularExpressions.Regex.IsMatch(si, @"^\d{10}$"))
            throw new BusinessRuleViolationException("INVALID_SOCIAL_INSURANCE_NUMBER", "Số sổ BHXH gồm 10 chữ số.");
        var account = Clean(bankAccountNumber)?.Replace(" ", string.Empty);
        if (account != null && !global::System.Text.RegularExpressions.Regex.IsMatch(account, @"^[0-9A-Za-z]{4,30}$"))
            throw new BusinessRuleViolationException("INVALID_BANK_ACCOUNT", "Số tài khoản chỉ gồm chữ và số (4–30 ký tự).");
        var bank = Clean(bankName);
        if (account != null && bank == null)
            throw new BusinessRuleViolationException("BANK_NAME_REQUIRED", "Hãy nhập tên ngân hàng của tài khoản.");

        TaxCode = tax;
        SocialInsuranceNumber = si;
        BankName = bank == null ? null : Cap(bank, 200);
        BankAccountNumber = account;
        BankAccountHolder = Clean(bankAccountHolder) is { } holder ? Cap(holder.ToUpperInvariant(), 200) : null;
        MarkUpdated();
    }

    private static string? Clean(string? v) => string.IsNullOrWhiteSpace(v) ? null : v.Trim();
    private static string Cap(string v, int max) => v.Length > max ? v[..max] : v;

    /// <summary>Thẻ "Nhận lead / tuyển sinh" trên trang hồ sơ (HRM-EMP-001 E4) — không đụng tới thông tin công tác.</summary>
    public void SetSalesSettings(bool isSalesman, int maxActiveLeads, bool isAutoLeadAssigned)
    {
        if (maxActiveLeads < 0 || maxActiveLeads > 10_000)
            throw new BusinessRuleViolationException("MAX_LEADS_INVALID", "Số lead đang xử lý tối đa phải từ 0 đến 10.000.");
        IsSalesman = isSalesman;
        MaxActiveLeads = maxActiveLeads;
        IsAutoLeadAssigned = isSalesman && isAutoLeadAssigned;
        MarkUpdated();
    }

    public void SetNotes(string? notes)
    {
        Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
        MarkUpdated();
    }

    /// <summary>Đánh dấu hồ sơ vừa đổi (đổi RowVersion) khi sửa dữ liệu ở bảng con — chống hai người sửa cùng lúc.</summary>
    public void Touch() => MarkUpdated();

    public void SetStatus(string status)
    {
        if (string.IsNullOrWhiteSpace(status))
            throw new BusinessRuleViolationException("Trạng thái hồ sơ không được để trống.");
        Status = status.Trim();
        MarkUpdated();
    }

    public void SoftDelete()
    {
        if (IsDeleted) return;
        IsDeleted = true;
        DeletedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }

    private void SetEmployeeCode(string code)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("INVALID_EMPLOYEE_CODE", "Mã nhân viên không được để trống.");
        EmployeeCode = code.Trim().ToUpperInvariant();
    }

    private void SetDepartment(string department)
    {
        if (string.IsNullOrWhiteSpace(department))
            throw new BusinessRuleViolationException("INVALID_DEPARTMENT", "Phòng ban không được để trống.");
        Department = department.Trim();
    }

    private void SetJobTitle(string jobTitle)
    {
        if (string.IsNullOrWhiteSpace(jobTitle))
            throw new BusinessRuleViolationException("INVALID_JOB_TITLE", "Chức danh không được để trống.");
        JobTitle = jobTitle.Trim();
    }
}
