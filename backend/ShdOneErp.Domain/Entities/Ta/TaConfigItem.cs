using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>
/// Cơ sở chung cho danh mục cấu hình chấm công (TA_CORE_SPEC_V1 §3.1–3.2).
/// Phạm vi: <see cref="LegalEntityId"/> = null là mục dùng chung tập đoàn; có giá trị là mục riêng của pháp nhân.
/// Mã và phạm vi bất biến sau khi tạo. Không xóa — chỉ ngừng / kích hoạt.
/// </summary>
public abstract class TaConfigItem : BaseEntity
{
    public Guid? LegalEntityId { get; protected set; }
    public string Code { get; protected set; } = string.Empty;
    public string Name { get; protected set; } = string.Empty;
    public bool IsActive { get; protected set; } = true;
    public Guid? CreatedByUserId { get; protected set; }
    public Guid? UpdatedByUserId { get; protected set; }

    protected TaConfigItem() { }

    protected TaConfigItem(Guid? legalEntityId, string code, string name, Guid? userId)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        LegalEntityId = legalEntityId;
        Code = NormalizeCode(code);
        SetName(name);
        CreatedByUserId = userId;
    }

    public static string NormalizeCode(string code)
    {
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessRuleViolationException("TA_EMPTY_CODE", "Mã không được để trống.");
        var normalized = code.Trim().ToUpperInvariant();
        if (normalized.Length > 50)
            throw new BusinessRuleViolationException("TA_CODE_TOO_LONG", "Mã tối đa 50 ký tự.");
        if (!normalized.All(c => char.IsAsciiLetterOrDigit(c) || c == '_' || c == '-'))
            throw new BusinessRuleViolationException("TA_INVALID_CODE", "Mã chỉ được chứa chữ cái không dấu, số, dấu gạch dưới hoặc gạch ngang.");
        return normalized;
    }

    protected void SetName(string name)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("TA_EMPTY_NAME", "Tên không được để trống.");
        if (name.Trim().Length > 200)
            throw new BusinessRuleViolationException("TA_NAME_TOO_LONG", "Tên tối đa 200 ký tự.");
        Name = name.Trim();
    }

    public void Rename(string name, Guid? userId)
    {
        SetName(name);
        Touch(userId);
    }

    public void Activate(Guid? userId)
    {
        if (IsActive) return;
        IsActive = true;
        Touch(userId);
    }

    public void Deactivate(Guid? userId)
    {
        if (!IsActive) return;
        IsActive = false;
        Touch(userId);
    }

    protected void Touch(Guid? userId)
    {
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>
    /// Mục được tham chiếu (rule, ca, mẫu ngày/tuần) phải dùng chung hoặc cùng pháp nhân với mục tham chiếu đến nó.
    /// </summary>
    public bool IsUsableFrom(Guid? ownerLegalEntityId)
        => LegalEntityId == null || LegalEntityId == ownerLegalEntityId;

    protected static int NonNegative(int value, string label)
    {
        if (value < 0)
            throw new BusinessRuleViolationException("TA_NEGATIVE_VALUE", $"{label} không được âm.");
        return value;
    }
}

/// <summary>Công thức làm tròn: 0 = làm tròn lên, 1 = làm tròn gần nhất, 2 = làm tròn xuống.</summary>
public static class TaRoundingFormulas
{
    public const byte Ceiling = 0;
    public const byte Round = 1;
    public const byte Floor = 2;

    public static bool IsValid(byte value) => value <= Floor;
}
