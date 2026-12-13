using System.Text;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.EOffice;

/// <summary>Trạng thái văn bản đến (SPEC – Văn thư §2.1). "Quá hạn" không phải trạng thái lưu: tính từ hạn xử lý.</summary>
public static class IncomingDocumentStatuses
{
    public const string AwaitingAssignment = "AwaitingAssignment";
    public const string InProgress = "InProgress";
    public const string Completed = "Completed";
    public static readonly IReadOnlyList<string> All = new[] { AwaitingAssignment, InProgress, Completed };
}

/// <summary>Thao tác ghi vào lịch sử văn bản đến.</summary>
public static class IncomingDocumentLogActions
{
    public const string Registered = "Registered";
    public const string Updated = "Updated";
    // EO-04 — phân công và xử lý (VT-I03..I05)
    public const string Assigned = "Assigned";
    public const string Reassigned = "Reassigned";
    public const string DueChanged = "DueChanged";
    public const string Delegated = "Delegated";
    public const string Returned = "Returned";
    public const string Progress = "Progress";
    public const string Opinion = "Opinion";
    public const string Completed = "Completed";
}

/// <summary>
/// Bộ đếm số của một sổ văn bản trong một năm: số tăng liên tục, đánh lại từ 1 mỗi năm (VT-I01).
/// RowVersion chống hai người lấy cùng một số; chỉ mục duy nhất (sổ, năm, số) trên văn bản là chốt chặn cuối.
/// </summary>
public class EOfficeDocumentBookCounter : BaseEntity
{
    public Guid BookId { get; private set; }
    public int Year { get; private set; }
    public int LastNumber { get; private set; }

    private EOfficeDocumentBookCounter() { }

    public EOfficeDocumentBookCounter(Guid bookId, int year)
    {
        if (bookId == Guid.Empty) throw new BusinessRuleViolationException("DOCUMENT_INVALID_BOOK", "Sổ văn bản không hợp lệ.");
        if (year is < 2000 or > 2999) throw new BusinessRuleViolationException("DOCUMENT_INVALID_YEAR", "Năm không hợp lệ.");
        BookId = bookId;
        Year = year;
    }

    public int Next()
    {
        LastNumber++;
        MarkUpdated();
        return LastNumber;
    }
}

/// <summary>Thông tin sổ của văn bản đến mà văn thư nhập và sửa được (VT-I01, VT-I06). Sổ, số đến không thuộc nhóm này.</summary>
public sealed record IncomingDocumentValues(
    DateOnly ReceivedDate,
    Guid DocumentTypeId,
    string Symbol,
    string Summary,
    string IssuingAuthority,
    string? SignerName,
    DateOnly SignedDate,
    DateOnly? DueDate,
    string Urgency,
    string Confidentiality);

/// <summary>
/// Văn bản đến (EO-03). Văn thư vào sổ: số đến cấp theo sổ và năm của ngày đến, không đổi về sau.
/// <see cref="SymbolKey"/> / <see cref="AuthorityKey"/> là dạng chuẩn hoá để cảnh báo trùng (VT-I02).
/// </summary>
public class EOfficeIncomingDocument : BaseEntity
{
    public const int SymbolMaxLength = 50;
    public const int SummaryMaxLength = 1000;
    public const int AuthorityMaxLength = 250;
    public const int SignerMaxLength = 100;

    public Guid LegalEntityId { get; private set; }
    public Guid BookId { get; private set; }
    public int Year { get; private set; }
    public int IncomingNumber { get; private set; }
    public DateOnly ReceivedDate { get; private set; }
    public Guid DocumentTypeId { get; private set; }
    public string Symbol { get; private set; } = string.Empty;
    public string SymbolKey { get; private set; } = string.Empty;
    public string Summary { get; private set; } = string.Empty;
    public string IssuingAuthority { get; private set; } = string.Empty;
    public string AuthorityKey { get; private set; } = string.Empty;
    public string? SignerName { get; private set; }
    public DateOnly SignedDate { get; private set; }
    public DateOnly? DueDate { get; private set; }
    public string Urgency { get; private set; } = DocumentUrgencies.Normal;
    public string Confidentiality { get; private set; } = DocumentConfidentialities.Normal;
    public string Status { get; private set; } = IncomingDocumentStatuses.AwaitingAssignment;
    public Guid CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }
    public DateTime? CompletedAtUtc { get; private set; }
    public Guid? CompletedByUserId { get; private set; }
    /// <summary>Kết quả xử lý người chủ trì ghi khi bấm Hoàn thành (VT-I04).</summary>
    public string? ResultNote { get; private set; }

    public const int ResultNoteMaxLength = 2000;

    private EOfficeIncomingDocument() { }

    public EOfficeIncomingDocument(Guid legalEntityId, Guid bookId, int incomingNumber, IncomingDocumentValues values, Guid userId)
    {
        if (legalEntityId == Guid.Empty) throw new BusinessRuleViolationException("EOFFICE_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        if (bookId == Guid.Empty) throw new BusinessRuleViolationException("DOCUMENT_INVALID_BOOK", "Sổ văn bản không hợp lệ.");
        if (incomingNumber < 1) throw new BusinessRuleViolationException("DOCUMENT_INVALID_NUMBER", "Số đến không hợp lệ.");
        LegalEntityId = legalEntityId;
        BookId = bookId;
        IncomingNumber = incomingNumber;
        CreatedByUserId = userId;
        Apply(values);
        Year = ReceivedDate.Year;
    }

    /// <summary>Sửa thông tin sổ (VT-I06). Ngày đến chỉ đổi trong cùng năm: số đến thuộc dãy của năm đó.</summary>
    public void Update(IncomingDocumentValues values, Guid userId)
    {
        if (values.ReceivedDate.Year != Year)
            throw new BusinessRuleViolationException("DOCUMENT_RECEIVED_YEAR_LOCKED",
                $"Số đến {IncomingNumber} thuộc sổ năm {Year}: ngày đến phải trong năm {Year}.");
        Apply(values);
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Lãnh đạo phân công (VT-I03): văn bản chuyển "Đang xử lý"; hạn của lượt giao (nếu có) thành hạn xử lý của văn bản.</summary>
    public void StartProcessing(DateOnly? dueDate)
    {
        if (Status != IncomingDocumentStatuses.AwaitingAssignment)
            throw new BusinessRuleViolationException("DOCUMENT_NOT_AWAITING", "Văn bản không ở trạng thái Chờ phân công.");
        if (dueDate is { } due) ChangeDue(due);
        Status = IncomingDocumentStatuses.InProgress;
        MarkUpdated();
    }

    /// <summary>Đổi hạn xử lý (gia hạn hoặc đặt khi đổi phân công). Không trước ngày đến.</summary>
    public void ChangeDue(DateOnly dueDate)
    {
        if (dueDate < ReceivedDate)
            throw new BusinessRuleViolationException("DOCUMENT_DUE_BEFORE_RECEIVED", "Hạn xử lý không được trước ngày đến.");
        DueDate = dueDate;
        MarkUpdated();
    }

    /// <summary>Người chủ trì cấp 1 chuyển lại (VT-I05): văn bản quay về "Chờ phân công".</summary>
    public void BackToAwaiting()
    {
        EnsureInProgress();
        Status = IncomingDocumentStatuses.AwaitingAssignment;
        MarkUpdated();
    }

    /// <summary>Người chủ trì bấm Hoàn thành, kèm kết quả xử lý (VT-I04).</summary>
    public void Complete(Guid userId, string resultNote)
    {
        EnsureInProgress();
        var note = (resultNote ?? string.Empty).Trim();
        if (note.Length is 0 or > ResultNoteMaxLength)
            throw new BusinessRuleViolationException("DOCUMENT_RESULT_REQUIRED", $"Ghi kết quả xử lý (tối đa {ResultNoteMaxLength} ký tự).");
        Status = IncomingDocumentStatuses.Completed;
        CompletedAtUtc = DateTime.UtcNow;
        CompletedByUserId = userId;
        ResultNote = note;
        MarkUpdated();
    }

    /// <summary>Đánh dấu văn bản đã đổi (thao tác xử lý không đổi trường nào) để RowVersion tăng: hai thao tác đồng thời không cùng qua.</summary>
    public void Touch() => MarkUpdated();

    public void EnsureInProgress()
    {
        if (Status != IncomingDocumentStatuses.InProgress)
            throw new BusinessRuleViolationException("DOCUMENT_NOT_IN_PROGRESS",
                Status == IncomingDocumentStatuses.Completed ? "Văn bản đã hoàn thành." : "Văn bản chưa được phân công.");
    }

    private void Apply(IncomingDocumentValues v)
    {
        if (v.DocumentTypeId == Guid.Empty)
            throw new BusinessRuleViolationException("DOCUMENT_TYPE_REQUIRED", "Chọn loại văn bản.");
        var symbol = Clean(v.Symbol);
        if (symbol.Length is 0 or > SymbolMaxLength)
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_SYMBOL", $"Số ký hiệu bắt buộc, tối đa {SymbolMaxLength} ký tự.");
        var summary = (v.Summary ?? string.Empty).Trim();
        if (summary.Length is 0 or > SummaryMaxLength)
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_SUMMARY", $"Trích yếu bắt buộc, tối đa {SummaryMaxLength} ký tự.");
        var authority = Clean(v.IssuingAuthority);
        if (authority.Length is 0 or > AuthorityMaxLength)
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_AUTHORITY", $"Cơ quan ban hành bắt buộc, tối đa {AuthorityMaxLength} ký tự.");
        var signer = string.IsNullOrWhiteSpace(v.SignerName) ? null : Clean(v.SignerName);
        if (signer is { Length: > SignerMaxLength })
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_SIGNER", $"Người ký tối đa {SignerMaxLength} ký tự.");
        if (v.SignedDate > v.ReceivedDate)
            throw new BusinessRuleViolationException("DOCUMENT_SIGNED_AFTER_RECEIVED", "Ngày ký không được sau ngày đến.");
        if (v.DueDate is { } due && due < v.ReceivedDate)
            throw new BusinessRuleViolationException("DOCUMENT_DUE_BEFORE_RECEIVED", "Hạn xử lý không được trước ngày đến.");
        if (!DocumentUrgencies.IsValid(v.Urgency))
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_URGENCY", "Độ khẩn không hợp lệ.");
        if (!DocumentConfidentialities.IsValid(v.Confidentiality))
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_CONFIDENTIALITY", "Độ mật không hợp lệ.");

        ReceivedDate = v.ReceivedDate;
        DocumentTypeId = v.DocumentTypeId;
        Symbol = symbol;
        SymbolKey = MatchKey(symbol);
        Summary = summary;
        IssuingAuthority = authority;
        AuthorityKey = MatchKey(authority);
        SignerName = signer;
        SignedDate = v.SignedDate;
        DueDate = v.DueDate;
        Urgency = v.Urgency;
        Confidentiality = v.Confidentiality;
    }

    /// <summary>Gọn khoảng trắng: bỏ đầu/cuối, gộp nhiều khoảng trắng thành một.</summary>
    private static string Clean(string? value)
        => string.Join(' ', (value ?? string.Empty).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    /// <summary>
    /// Khoá so trùng: viết hoa, bỏ mọi khoảng trắng (<c>12 /QĐ-UBND</c> = <c>12/qđ-ubnd</c>). Giữ dấu tiếng Việt:
    /// "Bộ Tài chính" và "Bo Tai chinh" là hai cách ghi khác nhau, văn thư tự nhận ra khi xem danh sách trùng.
    /// </summary>
    public static string MatchKey(string? value)
    {
        var sb = new StringBuilder();
        foreach (var ch in (value ?? string.Empty).Normalize(NormalizationForm.FormC))
            if (!char.IsWhiteSpace(ch)) sb.Append(char.ToUpperInvariant(ch));
        return sb.ToString();
    }
}

/// <summary>Một dòng lịch sử văn bản đến: ai, lúc nào, làm gì; sửa sổ thì kèm giá trị trước/sau (VT-I05, VT-I06).</summary>
public class EOfficeIncomingDocumentLog : BaseEntity
{
    public const int NoteMaxLength = 1000;

    public Guid DocumentId { get; private set; }
    public string Action { get; private set; } = IncomingDocumentLogActions.Registered;
    public Guid ActorUserId { get; private set; }
    public string? Note { get; private set; }
    /// <summary>JSON mảng <c>[{ field, before, after }]</c> khi sửa thông tin sổ.</summary>
    public string? ChangesJson { get; private set; }

    private EOfficeIncomingDocumentLog() { }

    public EOfficeIncomingDocumentLog(Guid documentId, string action, Guid actorUserId, string? note = null, string? changesJson = null)
    {
        if (string.IsNullOrWhiteSpace(action) || action.Length > 30)
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_LOG", "Thao tác không hợp lệ.");
        DocumentId = documentId;
        Action = action;
        ActorUserId = actorUserId;
        var trimmed = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        Note = trimmed is { Length: > NoteMaxLength } ? trimmed[..NoteMaxLength] : trimmed;
        ChangesJson = changesJson;
    }
}
