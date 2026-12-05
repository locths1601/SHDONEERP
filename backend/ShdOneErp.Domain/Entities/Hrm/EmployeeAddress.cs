using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Hrm;

public class EmployeeAddress
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid EmployeeId { get; private set; }
    public string AddressType { get; private set; } = "PermanentResidence"; // PermanentResidence, TemporaryResidence, CurrentContact, EmergencyContact
    public Guid? ProvinceUnitId { get; private set; }
    public Guid? WardUnitId { get; private set; }
    public string AddressLine { get; private set; } = string.Empty;
    public string? ContactPersonName { get; private set; }
    public string? ContactPhoneNumber { get; private set; }
    public string? Relationship { get; private set; }
    public bool IsPrimary { get; private set; } = true;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; private set; }

    private EmployeeAddress() { }

    public EmployeeAddress(
        Guid employeeId,
        string addressType,
        Guid? provinceUnitId,
        Guid? wardUnitId,
        string addressLine,
        string? contactPersonName = null,
        string? contactPhoneNumber = null,
        string? relationship = null,
        bool isPrimary = true)
    {
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("EmployeeId không được để trống.");
        if (string.IsNullOrWhiteSpace(addressType))
            throw new BusinessRuleViolationException("Loại địa chỉ/liên hệ không được để trống.");
        if (string.IsNullOrWhiteSpace(addressLine))
            throw new BusinessRuleViolationException("Chi tiết địa chỉ không được để trống.");

        Id = Guid.NewGuid();
        EmployeeId = employeeId;
        AddressType = addressType.Trim();
        ProvinceUnitId = provinceUnitId;
        WardUnitId = wardUnitId;
        AddressLine = addressLine.Trim();
        ContactPersonName = string.IsNullOrWhiteSpace(contactPersonName) ? null : contactPersonName.Trim();
        ContactPhoneNumber = string.IsNullOrWhiteSpace(contactPhoneNumber) ? null : contactPhoneNumber.Trim();
        Relationship = string.IsNullOrWhiteSpace(relationship) ? null : relationship.Trim();
        IsPrimary = isPrimary;
        CreatedAtUtc = DateTime.UtcNow;
    }

    public void Update(
        Guid? provinceUnitId,
        Guid? wardUnitId,
        string addressLine,
        string? contactPersonName,
        string? contactPhoneNumber,
        string? relationship,
        bool isPrimary)
    {
        if (string.IsNullOrWhiteSpace(addressLine))
            throw new BusinessRuleViolationException("Chi tiết địa chỉ không được để trống.");

        ProvinceUnitId = provinceUnitId;
        WardUnitId = wardUnitId;
        AddressLine = addressLine.Trim();
        ContactPersonName = string.IsNullOrWhiteSpace(contactPersonName) ? null : contactPersonName.Trim();
        ContactPhoneNumber = string.IsNullOrWhiteSpace(contactPhoneNumber) ? null : contactPhoneNumber.Trim();
        Relationship = string.IsNullOrWhiteSpace(relationship) ? null : relationship.Trim();
        IsPrimary = isPrimary;
        UpdatedAtUtc = DateTime.UtcNow;
    }
}
