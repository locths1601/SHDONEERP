using System.Globalization;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.EOffice;

/// <summary>Nhóm sổ văn bản (SPEC – Văn thư §2, §3): sổ văn bản đến, đi, nội bộ.</summary>
public static class DocumentBookKinds
{
    public const string Incoming = "Incoming";
    public const string Outgoing = "Outgoing";
    public const string Internal = "Internal";
    public static readonly IReadOnlyList<string> All = new[] { Incoming, Outgoing, Internal };
    public static bool IsValid(string? value) => value is not null && All.Contains(value);
}

/// <summary>Độ khẩn theo NĐ 30/2020: Thường, Khẩn, Thượng khẩn, Hỏa tốc.</summary>
public static class DocumentUrgencies
{
    public const string Normal = "Normal";
    public const string Urgent = "Urgent";
    public const string VeryUrgent = "VeryUrgent";
    public const string Flash = "Flash";
    public static readonly IReadOnlyList<string> All = new[] { Normal, Urgent, VeryUrgent, Flash };
    public static bool IsValid(string? value) => value is not null && All.Contains(value);
}

/// <summary>Độ mật: Thường (không mật), Mật, Tối mật, Tuyệt mật.</summary>
public static class DocumentConfidentialities
{
    public const string Normal = "Normal";
    public const string Confidential = "Confidential";
    public const string Secret = "Secret";
    public const string TopSecret = "TopSecret";
    public static readonly IReadOnlyList<string> All = new[] { Normal, Confidential, Secret, TopSecret };
    public static bool IsValid(string? value) => value is not null && All.Contains(value);
}

public sealed record DocumentTypeValues(string Name, string? Abbreviation, bool ForIncoming, bool ForOutgoing, int SortOrder, bool IsActive);

/// <summary>
/// Loại văn bản (EO-02): danh mục dùng chung toàn SHD. <see cref="Abbreviation"/> là chữ viết tắt trong số ký hiệu văn bản đi
/// (<c>12/QĐ-SHD</c>); loại không có chữ viết tắt (Công văn) ghép số ký hiệu chỉ với mã đơn vị.
/// </summary>
public class EOfficeDocumentType : BaseEntity
{
    public const int CodeMaxLength = 20;
    public const int NameMaxLength = 100;
    public const int AbbreviationMaxLength = 10;

    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? Abbreviation { get; private set; }
    public bool ForIncoming { get; private set; } = true;
    public bool ForOutgoing { get; private set; } = true;
    public int SortOrder { get; private set; }
    public bool IsActive { get; private set; } = true;

    private EOfficeDocumentType() { }

    public EOfficeDocumentType(string code, DocumentTypeValues values)
    {
        Code = NormalizeCode(code, CodeMaxLength, "DOCUMENT_INVALID_TYPE_CODE", "Mã loại");
        Update(values);
    }

    public void Update(DocumentTypeValues v)
    {
        var name = (v.Name ?? string.Empty).Trim();
        if (name.Length is 0 or > NameMaxLength)
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_TYPE_NAME", $"Tên loại bắt buộc, tối đa {NameMaxLength} ký tự.");
        var abbreviation = string.IsNullOrWhiteSpace(v.Abbreviation) ? null : v.Abbreviation.Trim();
        // Chữ viết tắt nằm giữa "/" và "-" của số ký hiệu: chỉ chữ (có dấu) và số.
        if (abbreviation != null && (abbreviation.Length > AbbreviationMaxLength || !abbreviation.All(char.IsLetterOrDigit)))
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_TYPE_ABBREVIATION",
                $"Chữ viết tắt chỉ gồm chữ và số, tối đa {AbbreviationMaxLength} ký tự (VD: QĐ, TTr).");
        if (!v.ForIncoming && !v.ForOutgoing)
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_TYPE_USAGE", "Chọn ít nhất một: dùng cho văn bản đến hoặc văn bản đi.");
        if (v.SortOrder is < 0 or > 9999)
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_SORT", "Thứ tự từ 0 đến 9999.");

        Name = name;
        Abbreviation = abbreviation;
        ForIncoming = v.ForIncoming;
        ForOutgoing = v.ForOutgoing;
        SortOrder = v.SortOrder;
        IsActive = v.IsActive;
        MarkUpdated();
    }

    internal static string NormalizeCode(string? code, int maxLength, string errorCode, string label)
    {
        var normalized = (code ?? string.Empty).Trim().ToUpperInvariant();
        if (normalized.Length == 0 || normalized.Length > maxLength || !normalized.All(ch => char.IsAsciiLetterOrDigit(ch) || ch is '_' or '-'))
            throw new BusinessRuleViolationException(errorCode,
                string.Create(CultureInfo.InvariantCulture, $"{label} chỉ gồm chữ không dấu, số, \"-\" hoặc \"_\", tối đa {maxLength} ký tự."));
        return normalized;
    }
}

public sealed record DocumentBookValues(string Name, int SortOrder, bool IsActive);

/// <summary>
/// Sổ văn bản (EO-02) của một pháp nhân. Mỗi nhóm (đến / đi / nội bộ) có đúng một sổ mặc định khi đã có sổ:
/// muốn bỏ mặc định thì đặt sổ khác làm mặc định; sổ mặc định không ngừng dùng được. Nhóm không đổi sau khi tạo.
/// </summary>
public class EOfficeDocumentBook : BaseEntity
{
    public const int CodeMaxLength = 30;
    public const int NameMaxLength = 150;

    public Guid LegalEntityId { get; private set; }
    public string Kind { get; private set; } = DocumentBookKinds.Incoming;
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public bool IsDefault { get; private set; }
    public int SortOrder { get; private set; }
    public bool IsActive { get; private set; } = true;
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private EOfficeDocumentBook() { }

    public EOfficeDocumentBook(Guid legalEntityId, string kind, string code, DocumentBookValues values, Guid? userId)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("EOFFICE_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        if (!DocumentBookKinds.IsValid(kind))
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_BOOK_KIND", "Nhóm sổ không hợp lệ.");
        LegalEntityId = legalEntityId;
        Kind = kind;
        Code = EOfficeDocumentType.NormalizeCode(code, CodeMaxLength, "DOCUMENT_INVALID_BOOK_CODE", "Mã sổ");
        CreatedByUserId = userId;
        Apply(values);
    }

    public void Update(DocumentBookValues values, Guid? userId)
    {
        if (IsDefault && !values.IsActive)
            throw new BusinessRuleViolationException("DOCUMENT_DEFAULT_BOOK_INACTIVE",
                "Sổ mặc định không ngừng dùng được. Đặt sổ khác của nhóm này làm mặc định trước.");
        Apply(values);
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Đặt làm sổ mặc định của nhóm; service bỏ cờ mặc định của sổ cũ cùng nhóm, cùng pháp nhân trong cùng lần lưu.</summary>
    public void MakeDefault(Guid? userId)
    {
        if (!IsActive)
            throw new BusinessRuleViolationException("DOCUMENT_DEFAULT_BOOK_INACTIVE", "Sổ đang ngừng dùng không đặt làm mặc định được.");
        IsDefault = true;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    public void ClearDefault(Guid? userId)
    {
        IsDefault = false;
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    private void Apply(DocumentBookValues v)
    {
        var name = (v.Name ?? string.Empty).Trim();
        if (name.Length is 0 or > NameMaxLength)
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_BOOK_NAME", $"Tên sổ bắt buộc, tối đa {NameMaxLength} ký tự.");
        if (v.SortOrder is < 0 or > 9999)
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_SORT", "Thứ tự từ 0 đến 9999.");
        Name = name;
        SortOrder = v.SortOrder;
        IsActive = v.IsActive;
    }

    /// <summary>Ba sổ mặc định của một pháp nhân (như seed ở migration 0210).</summary>
    public static readonly IReadOnlyList<(string Kind, string Code, string Name, int SortOrder)> Defaults = new[]
    {
        (DocumentBookKinds.Incoming, "VBDEN", "Sổ văn bản đến", 10),
        (DocumentBookKinds.Outgoing, "VBDI", "Sổ văn bản đi", 20),
        (DocumentBookKinds.Internal, "VBNB", "Sổ văn bản nội bộ", 30),
    };
}
