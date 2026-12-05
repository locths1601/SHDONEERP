using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>
/// Máy chấm công (hoặc middleware) đẩy log về hệ thống (spec §3.3 TA-DEC-05, bảng Ta_Devices, ticket T08). Mỗi thiết bị thuộc
/// một pháp nhân: mã chấm công trong log được tra trong hồ sơ chấm công của pháp nhân đó. Thiết bị xác thực bằng khóa API riêng;
/// chỉ hash của khóa được lưu (<see cref="TokenHash"/>). Thiết bị ngừng dùng hoặc chưa có khóa thì không đẩy được log.
/// </summary>
public class TaDevice : BaseEntity
{
    public const int SerialMaxLength = 100;
    public const int NameMaxLength = 200;
    public const int TokenHashMaxLength = 200;
    /// <summary>Index duy nhất có lọc trên hash khóa (migration 20261205_0149) — tra thiết bị theo khóa máy gửi.</summary>
    public const string ApiKeyHashIndexName = "UX_Ta_Devices_ApiKeyHash";

    public Guid LegalEntityId { get; private set; }
    public Guid? BranchId { get; private set; }
    /// <summary>Số sê-ri của máy — không trùng trong một pháp nhân (UQ_Ta_Devices_Serial).</summary>
    public string Serial { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    /// <summary>
    /// Hash của khóa API (cột <c>ApiKeyHash</c>); null = chưa có khóa. Tên thuộc tính là <c>TokenHash</c> để nhật ký thay đổi
    /// tự che giá trị (AuditSaveChangesInterceptor che các thuộc tính tên <c>TokenHash</c>).
    /// </summary>
    public string? TokenHash { get; private set; }
    public DateTime? LastSeenAtUtc { get; private set; }
    public bool IsActive { get; private set; } = true;
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private TaDevice() { }

    public TaDevice(Guid legalEntityId, string serial, string name, Guid? branchId, Guid? userId)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Phải chọn pháp nhân của thiết bị.");
        LegalEntityId = legalEntityId;
        CreatedByUserId = userId;
        Apply(serial, name, branchId);
    }

    public void Update(string serial, string name, Guid? branchId, Guid? userId)
    {
        Apply(serial, name, branchId);
        Touch(userId);
    }

    /// <summary>Gắn hash của một khóa mới; khóa cũ (nếu có) hết hiệu lực ngay khi lưu.</summary>
    public void SetKeyHash(string tokenHash, Guid? userId)
    {
        if (string.IsNullOrWhiteSpace(tokenHash) || tokenHash.Length > TokenHashMaxLength)
            throw new BusinessRuleViolationException("TA_DEVICE_KEY_HASH_INVALID", "Hash khóa thiết bị không hợp lệ.");
        TokenHash = tokenHash;
        Touch(userId);
    }

    public void SetActive(bool isActive, Guid? userId)
    {
        IsActive = isActive;
        Touch(userId);
    }

    /// <summary>
    /// Ghi nhận thiết bị vừa đẩy log. Chỉ ghi khi lần ghi trước cách ít nhất <paramref name="minInterval"/> để máy đẩy liên tục
    /// không sinh một dòng nhật ký cho mỗi lần đẩy; trả true khi có thay đổi.
    /// </summary>
    public bool MarkSeen(DateTime utcNow, TimeSpan minInterval)
    {
        if (LastSeenAtUtc is { } last && utcNow - last < minInterval) return false;
        LastSeenAtUtc = utcNow;
        return true;
    }

    /// <summary>Số sê-ri / tên đã bỏ khoảng trắng hai đầu; rỗng = null.</summary>
    public static string? Normalize(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();

    private void Apply(string serial, string name, Guid? branchId)
    {
        var s = Normalize(serial) ?? throw new BusinessRuleViolationException("TA_DEVICE_SERIAL_REQUIRED", "Phải nhập số sê-ri của thiết bị.");
        var n = Normalize(name) ?? throw new BusinessRuleViolationException("TA_DEVICE_NAME_REQUIRED", "Phải nhập tên thiết bị.");
        if (s.Length > SerialMaxLength)
            throw new BusinessRuleViolationException("TA_DEVICE_SERIAL_TOO_LONG", $"Số sê-ri tối đa {SerialMaxLength} ký tự.");
        if (n.Length > NameMaxLength)
            throw new BusinessRuleViolationException("TA_DEVICE_NAME_TOO_LONG", $"Tên thiết bị tối đa {NameMaxLength} ký tự.");
        Serial = s;
        Name = n;
        BranchId = branchId;
    }

    private void Touch(Guid? userId)
    {
        UpdatedByUserId = userId;
        MarkUpdated();
    }
}
