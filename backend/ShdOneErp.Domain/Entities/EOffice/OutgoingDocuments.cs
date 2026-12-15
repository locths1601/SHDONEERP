using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.EOffice;

/// <summary>Trạng thái văn bản đi / nội bộ (SPEC – Văn thư §3.1).</summary>
public static class OutgoingDocumentStatuses
{
    public const string Draft = "Draft";
    public const string Returned = "Returned";
    public const string PendingApproval = "PendingApproval";
    public const string AwaitingIssue = "AwaitingIssue";
    /// <summary>Văn thư đã cấp số (PO 14/12/2026), chờ bản đã ký để phát hành. Số đã chiếm trong sổ.</summary>
    public const string Numbered = "Numbered";
    public const string Issued = "Issued";
    public static readonly IReadOnlyList<string> All = new[] { Draft, Returned, PendingApproval, AwaitingIssue, Numbered, Issued };
}

/// <summary>Trạng thái một người duyệt trong một vòng.</summary>
public static class OutgoingApproverStatuses
{
    /// <summary>Chưa tới lượt (người duyệt phía trước chưa duyệt).</summary>
    public const string Waiting = "Waiting";
    /// <summary>Đến lượt — mỗi văn bản chỉ một người ở trạng thái này.</summary>
    public const string Pending = "Pending";
    public const string Approved = "Approved";
    public const string Returned = "Returned";
    /// <summary>Người soạn thu hồi dự thảo trước khi người này xử lý.</summary>
    public const string Recalled = "Recalled";
}

public static class OutgoingDocumentLogActions
{
    public const string Created = "Created";
    public const string Updated = "Updated";
    public const string Submitted = "Submitted";
    public const string Approved = "Approved";
    public const string Returned = "Returned";
    public const string Recalled = "Recalled";
    /// <summary>EO-06: văn thư cấp số và phát hành.</summary>
    public const string Numbered = "Numbered";
    public const string Issued = "Issued";
    /// <summary>EO-06: văn thư trả lại người soạn (thiếu / sai thông tin) trước khi cấp số.</summary>
    public const string ClerkReturned = "ClerkReturned";
}

/// <summary>Thông tin dự thảo người soạn nhập và sửa được (VT-O01). Sổ không đổi sau khi tạo.</summary>
public sealed record OutgoingDocumentValues(
    Guid DocumentTypeId,
    string Summary,
    string? Content,
    string? ExternalRecipients,
    Guid SignerUserId,
    string Urgency,
    string Confidentiality);

/// <summary>
/// Văn bản đi hoặc nội bộ (EO-05). Người soạn tạo dự thảo, chọn người duyệt theo thứ tự; mỗi lần gửi duyệt là một vòng.
/// Duyệt hết (hoặc không có người duyệt, đã xác nhận) → "Chờ phát hành" để văn thư cấp số (EO-06).
/// </summary>
public class EOfficeOutgoingDocument : BaseEntity
{
    public const int SummaryMaxLength = 1000;
    public const int ContentMaxLength = 4000;
    public const int ExternalRecipientsMaxLength = 1000;
    public const int SymbolMaxLength = 50;
    public const int MaxApprovers = 10;
    public const int MaxRecipients = 200;
    public const int MaxRecipientUnits = 50;

    public Guid LegalEntityId { get; private set; }
    public Guid BookId { get; private set; }
    public Guid DocumentTypeId { get; private set; }
    public string Summary { get; private set; } = string.Empty;
    public string? Content { get; private set; }
    public string? ExternalRecipients { get; private set; }
    public Guid SignerUserId { get; private set; }
    public string Urgency { get; private set; } = DocumentUrgencies.Normal;
    public string Confidentiality { get; private set; } = DocumentConfidentialities.Normal;
    public string Status { get; private set; } = OutgoingDocumentStatuses.Draft;
    /// <summary>Vòng duyệt hiện tại (0 = chưa gửi lần nào).</summary>
    public int Round { get; private set; }
    /// <summary>Lần gửi gần nhất không có người duyệt và người soạn đã xác nhận (VT-O03).</summary>
    public bool NoApproverConfirmed { get; private set; }
    // EO-06
    public int? Year { get; private set; }
    public int? OutgoingNumber { get; private set; }
    public string? Symbol { get; private set; }
    public DateOnly? IssuedDate { get; private set; }
    public DateTime? IssuedAtUtc { get; private set; }
    public Guid? IssuedByUserId { get; private set; }
    public Guid CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private EOfficeOutgoingDocument() { }

    public EOfficeOutgoingDocument(Guid legalEntityId, Guid bookId, OutgoingDocumentValues values, Guid userId)
    {
        if (legalEntityId == Guid.Empty) throw new BusinessRuleViolationException("EOFFICE_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        if (bookId == Guid.Empty) throw new BusinessRuleViolationException("DOCUMENT_INVALID_BOOK", "Sổ văn bản không hợp lệ.");
        LegalEntityId = legalEntityId;
        BookId = bookId;
        CreatedByUserId = userId;
        Apply(values);
    }

    public bool IsEditable => Status is OutgoingDocumentStatuses.Draft or OutgoingDocumentStatuses.Returned;

    public void Update(OutgoingDocumentValues values, Guid userId)
    {
        EnsureEditable();
        Apply(values);
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Gửi duyệt: mở vòng mới. Không có người duyệt thì đi thẳng tới "Chờ phát hành" (đã xác nhận ở tầng dịch vụ).</summary>
    public int Submit(bool hasApprovers)
    {
        EnsureEditable();
        Round++;
        NoApproverConfirmed = !hasApprovers;
        Status = hasApprovers ? OutgoingDocumentStatuses.PendingApproval : OutgoingDocumentStatuses.AwaitingIssue;
        MarkUpdated();
        return Round;
    }

    /// <summary>Người duyệt cuối cùng duyệt → chờ phát hành.</summary>
    public void FinishApproval()
    {
        EnsurePending();
        Status = OutgoingDocumentStatuses.AwaitingIssue;
        MarkUpdated();
    }

    /// <summary>Người duyệt trả lại (kèm ý kiến) → người soạn sửa và gửi lại.</summary>
    public void ReturnToDrafter()
    {
        EnsurePending();
        Status = OutgoingDocumentStatuses.Returned;
        MarkUpdated();
    }

    /// <summary>Người soạn thu hồi khi chưa ai trong vòng xử lý (VT-O06) → về "Dự thảo".</summary>
    public void Recall()
    {
        EnsurePending();
        Status = OutgoingDocumentStatuses.Draft;
        MarkUpdated();
    }

    /// <summary>
    /// Văn thư cấp số và phát hành (EO-06, VT-O04): số theo sổ và năm của ngày ban hành, số ký hiệu dựng ở tầng dịch vụ.
    /// Sau khi phát hành không sửa, không thu hồi được.
    /// </summary>
    public void Issue(int year, int number, string symbol, DateOnly issuedDate, Guid userId)
    {
        AssignNumber(year, number, symbol, issuedDate);
        Publish(userId);
    }

    /// <summary>Cấp số trước, chưa phát hành (PO 14/12/2026): văn thư lấy số để ghi lên bản trình ký → "Đã cấp số".</summary>
    public void AssignNumber(int year, int number, string symbol, DateOnly issuedDate)
    {
        EnsureAwaitingIssue();
        if (number <= 0) throw new BusinessRuleViolationException("DOCUMENT_INVALID_NUMBER", "Số văn bản không hợp lệ.");
        if (issuedDate.Year != year) throw new BusinessRuleViolationException("DOCUMENT_INVALID_ISSUED_DATE", "Ngày ban hành phải thuộc năm của số.");
        var s = (symbol ?? string.Empty).Trim();
        if (s.Length is 0 or > SymbolMaxLength)
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_SYMBOL", $"Số ký hiệu tối đa {SymbolMaxLength} ký tự.");
        Year = year;
        OutgoingNumber = number;
        Symbol = s;
        IssuedDate = issuedDate;
        Status = OutgoingDocumentStatuses.Numbered;
        MarkUpdated();
    }

    /// <summary>Phát hành văn bản đã cấp số (đã có bản ký) → "Đã phát hành".</summary>
    public void Publish(Guid userId)
    {
        if (Status != OutgoingDocumentStatuses.Numbered || OutgoingNumber is null)
            throw new BusinessRuleViolationException("DOCUMENT_NOT_NUMBERED", "Văn bản chưa được cấp số.");
        IssuedAtUtc = DateTime.UtcNow;
        IssuedByUserId = userId;
        Status = OutgoingDocumentStatuses.Issued;
        MarkUpdated();
    }

    /// <summary>Văn thư trả lại người soạn trước khi cấp số (EO-06) → "Bị trả lại"; người soạn sửa và gửi duyệt lại.</summary>
    public void ReturnFromClerk()
    {
        EnsureAwaitingIssue();
        Status = OutgoingDocumentStatuses.Returned;
        MarkUpdated();
    }

    private void EnsureAwaitingIssue()
    {
        if (Status != OutgoingDocumentStatuses.AwaitingIssue)
            throw new BusinessRuleViolationException("DOCUMENT_NOT_AWAITING_ISSUE", "Văn bản không ở trạng thái Chờ phát hành.");
    }

    /// <summary>Thao tác không đổi trường nào của văn bản (duyệt một bước): tăng RowVersion để hai người không cùng qua.</summary>
    public void Touch() => MarkUpdated();

    public void EnsureEditable()
    {
        if (!IsEditable)
            throw new BusinessRuleViolationException("DOCUMENT_NOT_EDITABLE", "Chỉ sửa và gửi duyệt được dự thảo đang ở trạng thái Dự thảo hoặc Bị trả lại.");
    }

    private void EnsurePending()
    {
        if (Status != OutgoingDocumentStatuses.PendingApproval)
            throw new BusinessRuleViolationException("DOCUMENT_NOT_PENDING", "Dự thảo không ở trạng thái Chờ duyệt.");
    }

    private void Apply(OutgoingDocumentValues v)
    {
        if (v.DocumentTypeId == Guid.Empty)
            throw new BusinessRuleViolationException("DOCUMENT_TYPE_REQUIRED", "Chọn loại văn bản.");
        var summary = (v.Summary ?? string.Empty).Trim();
        if (summary.Length is 0 or > SummaryMaxLength)
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_SUMMARY", $"Trích yếu bắt buộc, tối đa {SummaryMaxLength} ký tự.");
        var content = string.IsNullOrWhiteSpace(v.Content) ? null : v.Content.Trim();
        if (content is { Length: > ContentMaxLength })
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_CONTENT", $"Nội dung tối đa {ContentMaxLength} ký tự; dài hơn thì đính kèm tệp dự thảo.");
        var external = string.IsNullOrWhiteSpace(v.ExternalRecipients) ? null : v.ExternalRecipients.Trim();
        if (external is { Length: > ExternalRecipientsMaxLength })
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_RECIPIENTS", $"Nơi nhận bên ngoài tối đa {ExternalRecipientsMaxLength} ký tự.");
        if (v.SignerUserId == Guid.Empty)
            throw new BusinessRuleViolationException("DOCUMENT_SIGNER_REQUIRED", "Chọn người ký.");
        if (!DocumentUrgencies.IsValid(v.Urgency))
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_URGENCY", "Độ khẩn không hợp lệ.");
        if (!DocumentConfidentialities.IsValid(v.Confidentiality))
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_CONFIDENTIALITY", "Độ mật không hợp lệ.");

        DocumentTypeId = v.DocumentTypeId;
        Summary = summary;
        Content = content;
        ExternalRecipients = external;
        SignerUserId = v.SignerUserId;
        Urgency = v.Urgency;
        Confidentiality = v.Confidentiality;
    }
}

/// <summary>Một người duyệt ở một bước của một vòng (VT-O02).</summary>
public class EOfficeOutgoingDocumentApprover : BaseEntity
{
    public const int CommentMaxLength = 1000;

    public Guid DocumentId { get; private set; }
    public int Round { get; private set; }
    public int StepOrder { get; private set; }
    public Guid UserId { get; private set; }
    public string Status { get; private set; } = OutgoingApproverStatuses.Waiting;
    public DateTime? ActedAtUtc { get; private set; }
    public string? Comment { get; private set; }

    private EOfficeOutgoingDocumentApprover() { }

    public EOfficeOutgoingDocumentApprover(Guid documentId, int round, int stepOrder, Guid userId)
    {
        if (stepOrder is < 1 or > EOfficeOutgoingDocument.MaxApprovers)
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_APPROVERS", $"Tối đa {EOfficeOutgoingDocument.MaxApprovers} người duyệt.");
        DocumentId = documentId;
        Round = round;
        StepOrder = stepOrder;
        UserId = userId;
        Status = stepOrder == 1 ? OutgoingApproverStatuses.Pending : OutgoingApproverStatuses.Waiting;
    }

    public void Approve(string? comment) => Act(OutgoingApproverStatuses.Approved, comment);

    public void ReturnBack(string comment)
    {
        if (string.IsNullOrWhiteSpace(comment))
            throw new BusinessRuleViolationException("DOCUMENT_RETURN_REASON_REQUIRED", "Ghi ý kiến khi trả lại dự thảo.");
        Act(OutgoingApproverStatuses.Returned, comment);
    }

    /// <summary>Đến lượt người này (người trước vừa duyệt).</summary>
    public void Activate()
    {
        if (Status != OutgoingApproverStatuses.Waiting)
            throw new BusinessRuleViolationException("DOCUMENT_APPROVER_STATE", "Bước duyệt không ở trạng thái chờ tới lượt.");
        Status = OutgoingApproverStatuses.Pending;
        MarkUpdated();
    }

    /// <summary>Vòng đóng trước khi người này xử lý (người soạn thu hồi, hoặc người trước trả lại).</summary>
    public void Cancel()
    {
        if (Status is OutgoingApproverStatuses.Waiting or OutgoingApproverStatuses.Pending)
        {
            Status = OutgoingApproverStatuses.Recalled;
            MarkUpdated();
        }
    }

    private void Act(string status, string? comment)
    {
        if (Status != OutgoingApproverStatuses.Pending)
            throw new BusinessRuleViolationException("DOCUMENT_NOT_YOUR_TURN", "Chưa tới lượt bạn duyệt hoặc bạn đã xử lý.");
        var c = string.IsNullOrWhiteSpace(comment) ? null : comment.Trim();
        if (c is { Length: > CommentMaxLength })
            throw new BusinessRuleViolationException("DOCUMENT_INVALID_COMMENT", $"Ý kiến tối đa {CommentMaxLength} ký tự.");
        Status = status;
        Comment = c;
        ActedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }
}

/// <summary>
/// Nơi nhận nội bộ: người dùng nhận văn bản khi phát hành (EO-06). <see cref="SourceOrgUnitId"/> khác null: người này có mặt vì thuộc
/// phòng ban nơi nhận tại ngày phát hành (thêm khi phát hành); null: người soạn chọn đích danh.
/// </summary>
public class EOfficeOutgoingDocumentRecipient : BaseEntity
{
    public Guid DocumentId { get; private set; }
    public Guid UserId { get; private set; }
    public Guid? SourceOrgUnitId { get; private set; }

    private EOfficeOutgoingDocumentRecipient() { }

    public EOfficeOutgoingDocumentRecipient(Guid documentId, Guid userId, Guid? sourceOrgUnitId = null)
    {
        DocumentId = documentId;
        UserId = userId;
        SourceOrgUnitId = sourceOrgUnitId;
    }
}

/// <summary>
/// Phòng ban nơi nhận nội bộ (PO 14/12/2026). Khi phát hành, mọi người đang thuộc phòng ban (gồm phòng con) và có quyền xem văn bản đi
/// của pháp nhân được thêm vào <see cref="EOfficeOutgoingDocumentRecipient"/>: người vào phòng sau ngày phát hành không tự nhận.
/// </summary>
public class EOfficeOutgoingDocumentRecipientUnit : BaseEntity
{
    public Guid DocumentId { get; private set; }
    public Guid OrgUnitId { get; private set; }

    private EOfficeOutgoingDocumentRecipientUnit() { }

    public EOfficeOutgoingDocumentRecipientUnit(Guid documentId, Guid orgUnitId)
    {
        if (orgUnitId == Guid.Empty) throw new BusinessRuleViolationException("DOCUMENT_INVALID_RECIPIENTS", "Phòng ban nơi nhận không hợp lệ.");
        DocumentId = documentId;
        OrgUnitId = orgUnitId;
    }
}

/// <summary>Phiên bản dự thảo tại một lần gửi duyệt: ảnh chụp JSON các trường, nơi nhận, người duyệt và danh sách tệp (VT-O02).</summary>
public class EOfficeOutgoingDocumentVersion : BaseEntity
{
    public Guid DocumentId { get; private set; }
    public int Round { get; private set; }
    public string SnapshotJson { get; private set; } = "{}";
    public Guid SubmittedByUserId { get; private set; }

    private EOfficeOutgoingDocumentVersion() { }

    public EOfficeOutgoingDocumentVersion(Guid documentId, int round, string snapshotJson, Guid submittedByUserId)
    {
        DocumentId = documentId;
        Round = round;
        SnapshotJson = snapshotJson;
        SubmittedByUserId = submittedByUserId;
    }
}

public class EOfficeOutgoingDocumentLog : BaseEntity
{
    public const int NoteMaxLength = 1000;

    public Guid DocumentId { get; private set; }
    public string Action { get; private set; } = OutgoingDocumentLogActions.Created;
    public Guid ActorUserId { get; private set; }
    public int? Round { get; private set; }
    public string? Note { get; private set; }

    private EOfficeOutgoingDocumentLog() { }

    public EOfficeOutgoingDocumentLog(Guid documentId, string action, Guid actorUserId, int? round = null, string? note = null)
    {
        DocumentId = documentId;
        Action = action;
        ActorUserId = actorUserId;
        Round = round;
        var trimmed = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        Note = trimmed is { Length: > NoteMaxLength } ? trimmed[..NoteMaxLength] : trimmed;
    }
}
