using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Domain.Entities.Party;

public class Party : BaseEntity
{
    public PartyType PartyType { get; private set; }
    public string Code { get; private set; } = string.Empty;
    public string Status { get; private set; } = "Active";
    public bool IsDeleted { get; private set; } = false;
    public DateTime? DeletedAtUtc { get; private set; }

    public Person? Person { get; private set; }
    public OrganizationParty? OrganizationParty { get; private set; }

    public ICollection<PartyRole> Roles { get; private set; } = new List<PartyRole>();
    public ICollection<PartyContactMethod> ContactMethods { get; private set; } = new List<PartyContactMethod>();
    public ICollection<PartyIdentification> Identifications { get; private set; } = new List<PartyIdentification>();
    public ICollection<PartyRelationship> Relationships { get; private set; } = new List<PartyRelationship>();

    private Party() { }

    public Party(PartyType partyType, string code)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("INVALID_PARTY_CODE", "Mã định danh Party không được để trống.");

        PartyType = partyType;
        Code = code.Trim().ToUpperInvariant();
        Status = "Active";
    }

    public void AttachPerson(Person person)
    {
        if (PartyType != PartyType.Person)
            throw new BusinessRuleViolationException("INVALID_PARTY_TYPE", "Chỉ có Party kiểu Person mới có thể gắn thông tin cá nhân.");
        Person = person;
        MarkUpdated();
    }

    public void AttachOrganizationParty(OrganizationParty org)
    {
        if (PartyType != PartyType.Organization)
            throw new BusinessRuleViolationException("INVALID_PARTY_TYPE", "Chỉ có Party kiểu Organization mới có thể gắn thông tin tổ chức.");
        OrganizationParty = org;
        MarkUpdated();
    }

    public void UpdateStatus(string newStatus)
    {
        if (string.IsNullOrWhiteSpace(newStatus))
            throw new BusinessRuleViolationException("INVALID_STATUS", "Trạng thái không được để trống.");

        Status = newStatus.Trim();
        MarkUpdated();
    }

    public void SoftDelete()
    {
        IsDeleted = true;
        DeletedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }

    public void AddRole(string roleType, Guid? legalEntityId = null)
    {
        if (string.IsNullOrWhiteSpace(roleType))
            throw new BusinessRuleViolationException("INVALID_ROLE_TYPE", "Loại vai trò không được để trống.");

        var existing = Roles.FirstOrDefault(r => r.RoleType == roleType.Trim() && r.LegalEntityId == legalEntityId);
        if (existing != null)
        {
            existing.SetActive(true);
        }
        else
        {
            Roles.Add(new PartyRole(Id, roleType.Trim(), legalEntityId));
        }
        MarkUpdated();
    }

    public void AddContactMethod(ContactType contactType, string value, bool isPrimary = false)
    {
        if (string.IsNullOrWhiteSpace(value))
            throw new BusinessRuleViolationException("INVALID_CONTACT_VALUE", "Giá trị thông tin liên hệ không được để trống.");

        if (isPrimary)
        {
            foreach (var cm in ContactMethods.Where(c => c.ContactType == contactType))
            {
                cm.SetPrimary(false);
            }
        }

        ContactMethods.Add(new PartyContactMethod(Id, contactType, value.Trim(), isPrimary));
        MarkUpdated();
    }

    /// <summary>
    /// Đặt liên hệ chính: nếu giá trị đã có thì chỉ chuyển thành liên hệ chính (không thêm dòng trùng),
    /// chưa có thì thêm mới. Liên hệ cũ được giữ lại (không còn là chính). Trả về true nếu có thay đổi.
    /// </summary>
    public bool SetPrimaryContact(ContactType contactType, string value)
    {
        if (string.IsNullOrWhiteSpace(value))
            throw new BusinessRuleViolationException("INVALID_CONTACT_VALUE", "Giá trị thông tin liên hệ không được để trống.");

        var trimmed = value.Trim();
        var existing = ContactMethods.FirstOrDefault(c => c.ContactType == contactType && c.Value.Trim().Equals(trimmed, StringComparison.OrdinalIgnoreCase));
        if (existing == null)
        {
            AddContactMethod(contactType, trimmed, true);
            return true;
        }
        if (existing.IsPrimary && ContactMethods.Count(c => c.ContactType == contactType && c.IsPrimary) == 1)
            return false;

        foreach (var cm in ContactMethods.Where(c => c.ContactType == contactType))
            cm.SetPrimary(ReferenceEquals(cm, existing));
        MarkUpdated();
        return true;
    }

    public void AddIdentification(string identificationType, string identificationNumber, DateTime? issueDate = null, DateTime? expiryDate = null, string? issuingAuthority = null)
    {
        if (string.IsNullOrWhiteSpace(identificationType))
            throw new BusinessRuleViolationException("INVALID_IDENTIFICATION_TYPE", "Loại giấy tờ định danh không được để trống.");
        if (string.IsNullOrWhiteSpace(identificationNumber))
            throw new BusinessRuleViolationException("INVALID_IDENTIFICATION_NUMBER", "Số định danh không được để trống.");

        var existing = Identifications.FirstOrDefault(i => i.IdentificationType.Equals(identificationType.Trim(), StringComparison.OrdinalIgnoreCase) && i.IdentificationNumber.Equals(identificationNumber.Trim(), StringComparison.OrdinalIgnoreCase));
        if (existing == null)
        {
            Identifications.Add(new PartyIdentification(Id, identificationType.Trim(), identificationNumber.Trim(), issueDate, expiryDate, issuingAuthority?.Trim()));
            MarkUpdated();
        }
        else
        {
            // Bổ sung giấy tờ đã có (cùng loại + số): cập nhật ngày cấp / hết hạn / nơi cấp được cung cấp,
            // không âm thầm bỏ qua (BUG-ID-02). Giá trị null giữ nguyên dữ liệu cũ.
            var changed = existing.Supplement(issueDate, expiryDate, issuingAuthority);
            if (!existing.IsActive)
            {
                existing.SetActive(true);
                changed = true;
            }
            if (changed) MarkUpdated();
        }
    }

    /// <summary>
    /// Thay giấy tờ chính cùng loại (HRM-EMP-001 mục 3.3 / lỗi E4): giấy tờ cũ chuyển "hết hiệu lực" (không xóa),
    /// mỗi người chỉ có một giấy tờ đang hiệu lực cho mỗi loại. Trả về true nếu có thay đổi.
    /// </summary>
    public bool ReplaceIdentification(string identificationType, string identificationNumber)
    {
        if (string.IsNullOrWhiteSpace(identificationType))
            throw new BusinessRuleViolationException("INVALID_IDENTIFICATION_TYPE", "Loại giấy tờ định danh không được để trống.");
        if (string.IsNullOrWhiteSpace(identificationNumber))
            throw new BusinessRuleViolationException("INVALID_IDENTIFICATION_NUMBER", "Số định danh không được để trống.");

        var type = identificationType.Trim();
        var number = identificationNumber.Trim();
        var sameType = Identifications.Where(i => i.IdentificationType.Equals(type, StringComparison.OrdinalIgnoreCase)).ToList();
        var current = sameType.FirstOrDefault(i => i.IsActive && i.IdentificationNumber.Equals(number, StringComparison.OrdinalIgnoreCase));
        if (current != null && sameType.Count(i => i.IsActive) == 1)
            return false;

        foreach (var other in sameType.Where(i => i.IsActive && !i.IdentificationNumber.Equals(number, StringComparison.OrdinalIgnoreCase)))
            other.SetActive(false);

        AddIdentification(type, number);
        MarkUpdated();
        return true;
    }

    /// <summary>
    /// Sửa giấy tờ đang hiệu lực tại chỗ (lý do "Nhập sai" — HRM-EMP-001 mục 9.2): không giữ lại số sai.
    /// Chưa có giấy tờ cùng loại thì thêm mới. Trả về true nếu có thay đổi.
    /// </summary>
    public bool CorrectIdentification(string identificationType, string identificationNumber, DateTime? issueDate, string? issuingAuthority)
    {
        if (string.IsNullOrWhiteSpace(identificationNumber))
            throw new BusinessRuleViolationException("INVALID_IDENTIFICATION_NUMBER", "Số định danh không được để trống.");
        var type = identificationType.Trim();
        var current = Identifications.FirstOrDefault(i => i.IsActive && i.IdentificationType.Equals(type, StringComparison.OrdinalIgnoreCase));
        if (current == null)
        {
            AddIdentification(type, identificationNumber, issueDate, null, issuingAuthority);
            return true;
        }
        var changed = current.Correct(identificationNumber, issueDate, issuingAuthority);
        if (changed) MarkUpdated();
        return changed;
    }

    /// <summary>Thay giấy tờ mới (lý do "Đổi CCCD mới"): giấy tờ cũ chuyển hết hiệu lực, giấy tờ mới mang ngày cấp / nơi cấp.</summary>
    public bool ReplaceIdentification(string identificationType, string identificationNumber, DateTime? issueDate, string? issuingAuthority)
    {
        var changed = ReplaceIdentification(identificationType, identificationNumber);
        var current = Identifications.First(i => i.IsActive
            && i.IdentificationType.Equals(identificationType.Trim(), StringComparison.OrdinalIgnoreCase)
            && i.IdentificationNumber.Equals(identificationNumber.Trim(), StringComparison.OrdinalIgnoreCase));
        changed |= current.Correct(current.IdentificationNumber, issueDate, issuingAuthority);
        return changed;
    }

    /// <summary>Bỏ liên hệ chính của một loại (vd. xóa email trên thẻ Liên hệ). Giá trị cũ vẫn giữ trong lịch sử liên hệ.</summary>
    public bool ClearPrimaryContact(ContactType contactType)
    {
        var primaries = ContactMethods.Where(c => c.ContactType == contactType && c.IsPrimary).ToList();
        if (primaries.Count == 0) return false;
        foreach (var cm in primaries) cm.SetPrimary(false);
        MarkUpdated();
        return true;
    }

    public void AddRelationship(Guid toPartyId, string relationshipType)
    {
        if (toPartyId == Guid.Empty || toPartyId == Id)
            throw new BusinessRuleViolationException("INVALID_RELATIONSHIP_TARGET", "Đối tượng liên kết quan hệ không hợp lệ.");
        if (string.IsNullOrWhiteSpace(relationshipType))
            throw new BusinessRuleViolationException("INVALID_RELATIONSHIP_TYPE", "Loại mối quan hệ không được để trống.");

        var existing = Relationships.FirstOrDefault(r => r.ToPartyId == toPartyId && r.RelationshipType.Equals(relationshipType.Trim(), StringComparison.OrdinalIgnoreCase));
        if (existing != null)
        {
            existing.SetActive(true);
        }
        else
        {
            Relationships.Add(new PartyRelationship(Id, toPartyId, relationshipType.Trim()));
        }
        MarkUpdated();
    }

    /// <summary>
    /// Thêm thân nhân / người bảo trợ nhập tự do (chưa có hồ sơ Party riêng) — màn "Thân nhân & Bảo trợ" của học viên.
    /// Cùng loại quan hệ + họ tên (không phân biệt hoa thường) thì cập nhật bản ghi cũ thay vì tạo trùng.
    /// </summary>
    public PartyRelationship AddExternalRelative(PartyRelativeInfo info)
    {
        if (string.IsNullOrWhiteSpace(info.RelationshipType))
            throw new BusinessRuleViolationException("INVALID_RELATIONSHIP_TYPE", "Loại mối quan hệ không được để trống.");
        if (string.IsNullOrWhiteSpace(info.RelatedPersonName))
            throw new BusinessRuleViolationException("INVALID_RELATED_PERSON", "Họ tên thân nhân không được để trống.");

        var type = info.RelationshipType.Trim();
        var name = info.RelatedPersonName.Trim();
        var existing = Relationships.FirstOrDefault(r => r.ToPartyId == null
            && r.RelationshipType.Equals(type, StringComparison.OrdinalIgnoreCase)
            && string.Equals(r.RelatedPersonName, name, StringComparison.OrdinalIgnoreCase));
        if (existing != null)
        {
            existing.UpdateRelativeDetails(info);
            existing.SetActive(true);
        }
        else
        {
            existing = PartyRelationship.ForExternalRelative(Id, info);
            Relationships.Add(existing);
        }
        MarkUpdated();
        return existing;
    }
}

public class Person
{
    public Guid PartyId { get; private set; }
    public Party? Party { get; private set; }

    public string FirstName { get; private set; } = string.Empty;
    public string LastName { get; private set; } = string.Empty;
    public DateTime? DateOfBirth { get; private set; }
    public string? Gender { get; private set; }
    public string? Nationality { get; private set; }
    public Guid? ReligionItemId { get; private set; }
    public Guid? MaritalStatusItemId { get; private set; }

    public string FullName => $"{LastName} {FirstName}".Trim();

    private Person() { }

    public Person(
        Guid partyId,
        string firstName,
        string lastName,
        DateTime? dateOfBirth = null,
        string? gender = null,
        string? nationality = null,
        Guid? religionItemId = null,
        Guid? maritalStatusItemId = null)
    {
        if (string.IsNullOrWhiteSpace(firstName))
            throw new BusinessRuleViolationException("INVALID_FIRST_NAME", "Tên không được để trống.");
        if (string.IsNullOrWhiteSpace(lastName))
            throw new BusinessRuleViolationException("INVALID_LAST_NAME", "Họ đệm không được để trống.");

        PartyId = partyId;
        FirstName = firstName.Trim();
        LastName = lastName.Trim();
        DateOfBirth = dateOfBirth;
        Gender = gender?.Trim();
        Nationality = nationality?.Trim();
        ReligionItemId = religionItemId;
        MaritalStatusItemId = maritalStatusItemId;
    }

    public void Update(
        string firstName,
        string lastName,
        DateTime? dateOfBirth = null,
        string? gender = null,
        string? nationality = null,
        Guid? religionItemId = null,
        Guid? maritalStatusItemId = null)
    {
        if (string.IsNullOrWhiteSpace(firstName))
            throw new BusinessRuleViolationException("INVALID_FIRST_NAME", "Tên không được để trống.");
        if (string.IsNullOrWhiteSpace(lastName))
            throw new BusinessRuleViolationException("INVALID_LAST_NAME", "Họ đệm không được để trống.");

        FirstName = firstName.Trim();
        LastName = lastName.Trim();
        DateOfBirth = dateOfBirth;
        Gender = gender?.Trim();
        Nationality = nationality?.Trim();
        ReligionItemId = religionItemId;
        MaritalStatusItemId = maritalStatusItemId;
    }

    public void SetDemographics(Guid? religionItemId, Guid? maritalStatusItemId)
    {
        ReligionItemId = religionItemId;
        MaritalStatusItemId = maritalStatusItemId;
    }
}

public class OrganizationParty
{
    public Guid PartyId { get; private set; }
    public Party? Party { get; private set; }

    public string CompanyName { get; private set; } = string.Empty;
    public string? TradingName { get; private set; }
    public string? TaxId { get; private set; }
    public string? RegistrationNumber { get; private set; }

    private OrganizationParty() { }

    public OrganizationParty(Guid partyId, string companyName, string? tradingName = null, string? taxId = null, string? registrationNumber = null)
    {
        if (string.IsNullOrWhiteSpace(companyName))
            throw new BusinessRuleViolationException("INVALID_COMPANY_NAME", "Tên công ty/tổ chức không được để trống.");

        PartyId = partyId;
        CompanyName = companyName.Trim();
        TradingName = tradingName?.Trim();
        TaxId = taxId?.Trim();
        RegistrationNumber = registrationNumber?.Trim();
    }

    public void Update(string companyName, string? tradingName = null, string? taxId = null, string? registrationNumber = null)
    {
        if (string.IsNullOrWhiteSpace(companyName))
            throw new BusinessRuleViolationException("INVALID_COMPANY_NAME", "Tên công ty/tổ chức không được để trống.");

        CompanyName = companyName.Trim();
        TradingName = tradingName?.Trim();
        TaxId = taxId?.Trim();
        RegistrationNumber = registrationNumber?.Trim();
    }
}

public class PartyRole
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid PartyId { get; private set; }
    public Party? Party { get; private set; }

    public string RoleType { get; private set; } = string.Empty; // Student, Parent, PartnerSchool, Agency, Vendor
    public Guid? LegalEntityId { get; private set; }
    public LegalEntity? LegalEntity { get; private set; }

    public bool IsActive { get; private set; } = true;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private PartyRole() { }

    public PartyRole(Guid partyId, string roleType, Guid? legalEntityId = null)
    {
        PartyId = partyId;
        RoleType = roleType.Trim();
        LegalEntityId = legalEntityId;
        IsActive = true;
    }

    public void SetActive(bool isActive)
    {
        IsActive = isActive;
    }
}

public class PartyContactMethod
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid PartyId { get; private set; }
    public Party? Party { get; private set; }

    public ContactType ContactType { get; private set; }
    public string Value { get; private set; } = string.Empty;
    public bool IsPrimary { get; private set; } = false;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private PartyContactMethod() { }

    public PartyContactMethod(Guid partyId, ContactType contactType, string value, bool isPrimary = false)
    {
        PartyId = partyId;
        ContactType = contactType;
        Value = value.Trim();
        IsPrimary = isPrimary;
    }

    public void SetPrimary(bool isPrimary)
    {
        IsPrimary = isPrimary;
    }

    public void UpdateValue(string value)
    {
        Value = value.Trim();
    }
}

public class PartyIdentification
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid PartyId { get; private set; }
    public Party? Party { get; private set; }

    public string IdentificationType { get; private set; } = string.Empty; // CitizenId, Passport
    public string IdentificationNumber { get; private set; } = string.Empty;
    public DateTime? IssueDate { get; private set; }
    public DateTime? ExpiryDate { get; private set; }
    public string? IssuingAuthority { get; private set; }
    /// <summary>false = giấy tờ cũ đã được thay (vd. đổi số CCCD); giữ lại để tra cứu lịch sử.</summary>
    public bool IsActive { get; private set; } = true;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private PartyIdentification() { }

    public void SetActive(bool isActive) => IsActive = isActive;

    public PartyIdentification(Guid partyId, string identificationType, string identificationNumber, DateTime? issueDate = null, DateTime? expiryDate = null, string? issuingAuthority = null)
    {
        PartyId = partyId;
        IdentificationType = identificationType.Trim();
        IdentificationNumber = identificationNumber.Trim();
        IssueDate = issueDate;
        ExpiryDate = expiryDate;
        IssuingAuthority = issuingAuthority?.Trim();
    }

    /// <summary>Sửa số / ngày cấp / nơi cấp tại chỗ. Trả về true nếu có thay đổi.</summary>
    public bool Correct(string identificationNumber, DateTime? issueDate, string? issuingAuthority)
    {
        if (string.IsNullOrWhiteSpace(identificationNumber))
            throw new BusinessRuleViolationException("INVALID_IDENTIFICATION_NUMBER", "Số định danh không được để trống.");
        var number = identificationNumber.Trim();
        var authority = string.IsNullOrWhiteSpace(issuingAuthority) ? null : issuingAuthority.Trim();
        var date = issueDate?.Date;
        if (IdentificationNumber == number && IssueDate?.Date == date && IssuingAuthority == authority) return false;
        IdentificationNumber = number;
        IssueDate = date;
        IssuingAuthority = authority;
        return true;
    }

    /// <summary>
    /// Bổ sung ngày cấp / ngày hết hạn / nơi cấp cho giấy tờ đã có. Chỉ ghi các giá trị được cung cấp (khác null/rỗng).
    /// Trả về true nếu có thay đổi.
    /// </summary>
    public bool Supplement(DateTime? issueDate, DateTime? expiryDate, string? issuingAuthority)
    {
        var changed = false;
        if (issueDate.HasValue && IssueDate?.Date != issueDate.Value.Date) { IssueDate = issueDate.Value.Date; changed = true; }
        if (expiryDate.HasValue && ExpiryDate?.Date != expiryDate.Value.Date) { ExpiryDate = expiryDate.Value.Date; changed = true; }
        var authority = string.IsNullOrWhiteSpace(issuingAuthority) ? null : issuingAuthority.Trim();
        if (authority is not null && IssuingAuthority != authority) { IssuingAuthority = authority; changed = true; }
        return changed;
    }

    /// <summary>Cập nhật số & ngày hết hạn (dùng cho hộ chiếu — hồ sơ du học).</summary>
    public void UpdateNumberAndExpiry(string identificationNumber, DateTime? expiryDate)
    {
        if (string.IsNullOrWhiteSpace(identificationNumber))
            throw new BusinessRuleViolationException("INVALID_IDENTIFICATION_NUMBER", "Số định danh không được để trống.");
        IdentificationNumber = identificationNumber.Trim();
        ExpiryDate = expiryDate?.Date;
    }
}

/// <summary>Thông tin thân nhân / người bảo trợ nhập tự do (không liên kết Party).</summary>
public sealed record PartyRelativeInfo(
    string RelationshipType,
    string RelatedPersonName,
    string? PhoneNumber,
    string? Email,
    string? NationalId,
    string? Occupation,
    string? Address,
    bool IsEmergencyContact,
    bool IsLegalGuardian,
    bool IsFinancialSponsor,
    string? Notes);

public class PartyRelationship
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid FromPartyId { get; private set; }
    public Party? FromParty { get; private set; }

    /// <summary>Party được liên kết; null khi thân nhân nhập tự do (chỉ có thông tin mô tả bên dưới).</summary>
    public Guid? ToPartyId { get; private set; }
    public Party? ToParty { get; private set; }

    public string RelationshipType { get; private set; } = string.Empty; // Father, Mother, Guardian, Sponsor, Spouse, Other
    public string? RelatedPersonName { get; private set; }
    public string? PhoneNumber { get; private set; }
    public string? Email { get; private set; }
    public string? NationalId { get; private set; }
    public string? Occupation { get; private set; }
    public string? Address { get; private set; }
    public bool IsEmergencyContact { get; private set; }
    public bool IsLegalGuardian { get; private set; }
    public bool IsFinancialSponsor { get; private set; }
    public string? Notes { get; private set; }
    public bool IsActive { get; private set; } = true;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    private PartyRelationship() { }

    internal static PartyRelationship ForExternalRelative(Guid fromPartyId, PartyRelativeInfo info)
    {
        var rel = new PartyRelationship { FromPartyId = fromPartyId, RelationshipType = info.RelationshipType.Trim(), IsActive = true };
        rel.UpdateRelativeDetails(info);
        rel.UpdatedAtUtc = null;
        return rel;
    }

    internal void UpdateRelativeDetails(PartyRelativeInfo info)
    {
        static string? Clean(string? v) => string.IsNullOrWhiteSpace(v) ? null : v.Trim();
        RelatedPersonName = Clean(info.RelatedPersonName);
        PhoneNumber = Clean(info.PhoneNumber);
        Email = Clean(info.Email);
        NationalId = Clean(info.NationalId);
        Occupation = Clean(info.Occupation);
        Address = Clean(info.Address);
        IsEmergencyContact = info.IsEmergencyContact;
        IsLegalGuardian = info.IsLegalGuardian;
        IsFinancialSponsor = info.IsFinancialSponsor;
        Notes = Clean(info.Notes);
        UpdatedAtUtc = DateTime.UtcNow;
    }

    public PartyRelationship(Guid fromPartyId, Guid toPartyId, string relationshipType)
    {
        FromPartyId = fromPartyId;
        ToPartyId = toPartyId;
        RelationshipType = relationshipType.Trim();
        IsActive = true;
    }

    public void SetActive(bool isActive)
    {
        IsActive = isActive;
    }

    /// <summary>Vai trò hỗ trợ của người thân (CRM FEAT-23: giám hộ hợp pháp, người chi trả).</summary>
    public void SetSupportRoles(bool isLegalGuardian, bool isFinancialSponsor)
    {
        IsLegalGuardian = isLegalGuardian;
        IsFinancialSponsor = isFinancialSponsor;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}
