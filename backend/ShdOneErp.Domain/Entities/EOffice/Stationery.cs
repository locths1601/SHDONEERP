using System.Text.RegularExpressions;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Domain.Entities.EOffice;

// Hành chính — văn phòng phẩm (EO-13, EO-14; SPEC – Hành chính §3, v0.2).
// Một kho mỗi pháp nhân (PO 13/12/2026). Tồn hiện có (OnHand) chỉ đổi qua phiếu kho: nhập, kiểm kê, cấp phát.

public static class StationeryRequestStatuses
{
    public const string Submitted = "Submitted";
    public const string Issued = "Issued";
    public const string Rejected = "Rejected";
    public const string Cancelled = "Cancelled";
}

public static class StationeryMovementKinds
{
    public const string Receipt = "Receipt";
    public const string Adjustment = "Adjustment";
    public const string Issue = "Issue";
}

public static class StationeryLimits
{
    public const int CodeMaxLength = 30;
    public const int NameMaxLength = 200;
    public const int GroupMaxLength = 100;
    public const int UnitMaxLength = 30;
    public const int NoteMaxLength = 500;
    public const int LineNoteMaxLength = 200;
    public const int MaxQuantity = 100_000;
    public const int MaxStock = 1_000_000;
    public const decimal MaxUnitPrice = 1_000_000_000m;
    public const int MaxLines = 50;

    internal static string? Optional(string? value, int max, string code, string label)
    {
        var text = string.IsNullOrWhiteSpace(value) ? null : value.Trim();
        if (text is { Length: var n } && n > max)
            throw new BusinessRuleViolationException(code, $"{label} tối đa {max} ký tự.");
        return text;
    }
}

public sealed record StationeryItemValues(string Name, string? GroupName, string Unit, decimal UnitPrice, int MinStock, bool IsActive);

public class EOfficeStationeryItem : BaseEntity
{
    private static readonly Regex CodePattern = new("^[A-Z0-9][A-Z0-9._-]*$", RegexOptions.Compiled);

    public Guid LegalEntityId { get; private set; }
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? GroupName { get; private set; }
    public string Unit { get; private set; } = string.Empty;
    public decimal UnitPrice { get; private set; }
    public int MinStock { get; private set; }
    public int OnHand { get; private set; }
    public bool IsActive { get; private set; } = true;
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private EOfficeStationeryItem() { }

    public EOfficeStationeryItem(Guid legalEntityId, string code, StationeryItemValues values, Guid? userId)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("EOFFICE_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        LegalEntityId = legalEntityId;
        Code = NormalizeCode(code);
        CreatedByUserId = userId;
        Apply(values);
    }

    public bool IsLowStock => MinStock > 0 && OnHand < MinStock;

    public static string NormalizeCode(string? code)
    {
        var value = (code ?? string.Empty).Trim().ToUpperInvariant();
        if (value.Length is 0 or > StationeryLimits.CodeMaxLength || !CodePattern.IsMatch(value))
            throw new BusinessRuleViolationException("STATIONERY_INVALID_CODE",
                $"Mã hàng bắt buộc, tối đa {StationeryLimits.CodeMaxLength} ký tự: chữ không dấu, số, \".\", \"-\" hoặc \"_\".");
        return value;
    }

    public void Update(StationeryItemValues values, Guid? userId)
    {
        Apply(values);
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Nhập kho (HC-V02): tồn tăng đúng số nhập.</summary>
    public EOfficeStationeryMovement Receive(int quantity, decimal? unitPrice, DateOnly occurredOn, string? note, Guid? userId)
    {
        EnsureQuantity(quantity, "Số lượng nhập");
        if (unitPrice is < 0 or > StationeryLimits.MaxUnitPrice)
            throw new BusinessRuleViolationException("STATIONERY_INVALID_PRICE", "Đơn giá nhập không hợp lệ.");
        if (OnHand + quantity > StationeryLimits.MaxStock)
            throw new BusinessRuleViolationException("STATIONERY_STOCK_TOO_LARGE", $"Tồn kho tối đa {StationeryLimits.MaxStock:N0}.");
        return Move(StationeryMovementKinds.Receipt, quantity, unitPrice, occurredOn, note, null, userId);
    }

    /// <summary>Kiểm kê (HC-V02): đặt tồn về số đếm thực tế, bắt buộc lý do. Không lệch thì không lập phiếu.</summary>
    public EOfficeStationeryMovement Adjust(int countedQuantity, DateOnly occurredOn, string? reason, Guid? userId)
    {
        if (countedQuantity is < 0 or > StationeryLimits.MaxStock)
            throw new BusinessRuleViolationException("STATIONERY_INVALID_QUANTITY", $"Số đếm thực tế từ 0 đến {StationeryLimits.MaxStock:N0}.");
        if (string.IsNullOrWhiteSpace(reason))
            throw new BusinessRuleViolationException("STATIONERY_REASON_REQUIRED", "Kiểm kê cần ghi lý do chênh lệch.");
        if (countedQuantity == OnHand)
            throw new BusinessRuleViolationException("STATIONERY_NO_DIFFERENCE", "Số đếm bằng tồn hiện có, không cần điều chỉnh.");
        return Move(StationeryMovementKinds.Adjustment, countedQuantity - OnHand, null, occurredOn, reason, null, userId);
    }

    /// <summary>Cấp phát theo đề nghị (HC-V04): không cấp quá tồn. Phiếu ghi đơn giá lúc cấp (PO 15/12/2026) để báo cáo không đổi khi sửa giá.</summary>
    public EOfficeStationeryMovement Issue(int quantity, Guid requestId, DateOnly occurredOn, Guid? userId)
    {
        EnsureQuantity(quantity, "Số lượng cấp");
        if (quantity > OnHand)
            throw new BusinessRuleViolationException("STATIONERY_INSUFFICIENT_STOCK", $"{Name}: tồn còn {OnHand} {Unit}, không cấp được {quantity}.");
        return Move(StationeryMovementKinds.Issue, -quantity, UnitPrice, occurredOn, null, requestId, userId);
    }

    private EOfficeStationeryMovement Move(string kind, int delta, decimal? unitPrice, DateOnly occurredOn, string? note, Guid? requestId, Guid? userId)
    {
        OnHand += delta;
        UpdatedByUserId = userId;
        MarkUpdated();
        return new EOfficeStationeryMovement(this, kind, delta, unitPrice, occurredOn,
            StationeryLimits.Optional(note, StationeryLimits.NoteMaxLength, "STATIONERY_INVALID_NOTE", "Ghi chú"), requestId, userId);
    }

    private static void EnsureQuantity(int quantity, string label)
    {
        if (quantity is < 1 or > StationeryLimits.MaxQuantity)
            throw new BusinessRuleViolationException("STATIONERY_INVALID_QUANTITY", $"{label} từ 1 đến {StationeryLimits.MaxQuantity:N0}.");
    }

    private void Apply(StationeryItemValues v)
    {
        var name = (v.Name ?? string.Empty).Trim();
        if (name.Length is 0 or > StationeryLimits.NameMaxLength)
            throw new BusinessRuleViolationException("STATIONERY_INVALID_NAME", $"Tên hàng bắt buộc, tối đa {StationeryLimits.NameMaxLength} ký tự.");
        var unit = (v.Unit ?? string.Empty).Trim();
        if (unit.Length is 0 or > StationeryLimits.UnitMaxLength)
            throw new BusinessRuleViolationException("STATIONERY_INVALID_UNIT", $"Đơn vị tính bắt buộc, tối đa {StationeryLimits.UnitMaxLength} ký tự.");
        if (v.UnitPrice is < 0 or > StationeryLimits.MaxUnitPrice)
            throw new BusinessRuleViolationException("STATIONERY_INVALID_PRICE", "Đơn giá không hợp lệ.");
        if (v.MinStock is < 0 or > StationeryLimits.MaxStock)
            throw new BusinessRuleViolationException("STATIONERY_INVALID_MIN_STOCK", $"Tồn tối thiểu từ 0 đến {StationeryLimits.MaxStock:N0}.");

        Name = name;
        GroupName = StationeryLimits.Optional(v.GroupName, StationeryLimits.GroupMaxLength, "STATIONERY_INVALID_GROUP", "Nhóm hàng");
        Unit = unit;
        UnitPrice = decimal.Round(v.UnitPrice, 2);
        MinStock = v.MinStock;
        IsActive = v.IsActive;
    }
}

/// <summary>Phiếu kho: chỉ thêm, không sửa, không xoá. Ghi tồn sau phiếu để đối soát.</summary>
public class EOfficeStationeryMovement : BaseEntity
{
    public Guid LegalEntityId { get; private set; }
    public Guid ItemId { get; private set; }
    public string Kind { get; private set; } = string.Empty;
    public int Quantity { get; private set; }
    public int BalanceAfter { get; private set; }
    public decimal? UnitPrice { get; private set; }
    public DateOnly OccurredOn { get; private set; }
    public string? Note { get; private set; }
    public Guid? RequestId { get; private set; }
    public Guid? CreatedByUserId { get; private set; }

    private EOfficeStationeryMovement() { }

    internal EOfficeStationeryMovement(EOfficeStationeryItem item, string kind, int quantity, decimal? unitPrice, DateOnly occurredOn, string? note,
        Guid? requestId, Guid? userId)
    {
        LegalEntityId = item.LegalEntityId;
        ItemId = item.Id;
        Kind = kind;
        Quantity = quantity;
        BalanceAfter = item.OnHand;
        UnitPrice = unitPrice is null ? null : decimal.Round(unitPrice.Value, 2);
        OccurredOn = occurredOn;
        Note = note;
        RequestId = requestId;
        CreatedByUserId = userId;
    }
}

public sealed record StationeryRequestLineInput(Guid ItemId, int Quantity, string? Note);

public class EOfficeStationeryRequest : BaseEntity
{
    private readonly List<EOfficeStationeryRequestLine> _lines = new();

    public Guid LegalEntityId { get; private set; }
    public Guid RequesterUserId { get; private set; }
    public string? Note { get; private set; }
    public string Status { get; private set; } = StationeryRequestStatuses.Submitted;
    public Guid? DecidedByUserId { get; private set; }
    public DateTime? DecidedAtUtc { get; private set; }
    public string? DecisionNote { get; private set; }
    public IReadOnlyCollection<EOfficeStationeryRequestLine> Lines => _lines.AsReadOnly();

    private EOfficeStationeryRequest() { }

    /// <summary>Lập đề nghị (HC-V03): chỉ mặt hàng trong danh mục; vượt tồn chỉ là cảnh báo, vẫn gửi được.</summary>
    public EOfficeStationeryRequest(Guid legalEntityId, Guid requesterUserId, string? note, IReadOnlyList<StationeryRequestLineInput> lines)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("EOFFICE_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        if (lines.Count == 0)
            throw new BusinessRuleViolationException("STATIONERY_EMPTY_REQUEST", "Chọn ít nhất một mặt hàng.");
        if (lines.Count > StationeryLimits.MaxLines)
            throw new BusinessRuleViolationException("STATIONERY_TOO_MANY_LINES", $"Một đề nghị tối đa {StationeryLimits.MaxLines} mặt hàng.");
        if (lines.Select(l => l.ItemId).Distinct().Count() != lines.Count)
            throw new BusinessRuleViolationException("STATIONERY_DUPLICATE_ITEM", "Mỗi mặt hàng chỉ một dòng; gộp số lượng vào một dòng.");

        LegalEntityId = legalEntityId;
        RequesterUserId = requesterUserId;
        Note = StationeryLimits.Optional(note, StationeryLimits.NoteMaxLength, "STATIONERY_INVALID_NOTE", "Ghi chú");
        for (var i = 0; i < lines.Count; i++)
            _lines.Add(new EOfficeStationeryRequestLine(Id, lines[i], i));
        AddDomainEvent(new StationeryRequestSubmittedEvent { RequestId = Id, LegalEntityId = legalEntityId, ActorUserId = requesterUserId });
    }

    public bool IsOpen => Status == StationeryRequestStatuses.Submitted;

    /// <summary>Người lập hủy khi đề nghị còn chờ cấp.</summary>
    public void Cancel(Guid userId)
    {
        if (userId != RequesterUserId)
            throw new BusinessRuleViolationException("FORBIDDEN", "Chỉ người lập được hủy đề nghị.");
        EnsureOpen();
        Decide(StationeryRequestStatuses.Cancelled, userId, null);
    }

    /// <summary>Hành chính từ chối, bắt buộc lý do.</summary>
    public void Reject(Guid userId, string? reason)
    {
        EnsureOpen();
        if (string.IsNullOrWhiteSpace(reason))
            throw new BusinessRuleViolationException("STATIONERY_REASON_REQUIRED", "Ghi lý do từ chối.");
        Decide(StationeryRequestStatuses.Rejected, userId, reason);
        AddDomainEvent(new StationeryRequestDecidedEvent
        {
            RequestId = Id, LegalEntityId = LegalEntityId, ActorUserId = userId, RequesterUserId = RequesterUserId, Status = Status,
        });
    }

    /// <summary>
    /// Ghi số thực cấp từng dòng (HC-V04): 0..số xin; ít nhất một dòng &gt; 0 (cấp 0 cả đề nghị thì dùng Từ chối).
    /// Trừ tồn do tầng ứng dụng gọi <see cref="EOfficeStationeryItem.Issue"/> cho từng dòng.
    /// </summary>
    public void MarkIssued(Guid userId, IReadOnlyDictionary<Guid, int> issuedByLineId, string? note)
    {
        EnsureOpen();
        foreach (var line in _lines)
        {
            if (!issuedByLineId.TryGetValue(line.Id, out var qty))
                throw new BusinessRuleViolationException("STATIONERY_ISSUE_INCOMPLETE", "Nhập số thực cấp cho mọi dòng.");
            if (qty < 0 || qty > line.RequestedQuantity)
                throw new BusinessRuleViolationException("STATIONERY_INVALID_QUANTITY", "Số thực cấp từ 0 đến số đề nghị.");
        }
        if (issuedByLineId.Keys.Any(id => _lines.All(l => l.Id != id)))
            throw new BusinessRuleViolationException("STATIONERY_ISSUE_INCOMPLETE", "Dòng cấp phát không thuộc đề nghị này.");
        if (_lines.All(l => issuedByLineId[l.Id] == 0))
            throw new BusinessRuleViolationException("STATIONERY_NOTHING_ISSUED", "Chưa cấp mặt hàng nào. Không cấp được thì dùng Từ chối.");

        foreach (var line in _lines) line.SetIssued(issuedByLineId[line.Id]);
        Decide(StationeryRequestStatuses.Issued, userId, note);
        AddDomainEvent(new StationeryRequestDecidedEvent
        {
            RequestId = Id, LegalEntityId = LegalEntityId, ActorUserId = userId, RequesterUserId = RequesterUserId, Status = Status,
        });
    }

    private void EnsureOpen()
    {
        if (!IsOpen)
            throw new BusinessRuleViolationException("STATIONERY_REQUEST_CLOSED", "Đề nghị đã được xử lý, không thay đổi được nữa.");
    }

    private void Decide(string status, Guid userId, string? note)
    {
        Status = status;
        DecidedByUserId = userId;
        DecidedAtUtc = DateTime.UtcNow;
        DecisionNote = StationeryLimits.Optional(note, StationeryLimits.NoteMaxLength, "STATIONERY_INVALID_NOTE", "Ghi chú");
        MarkUpdated();
    }
}

public class EOfficeStationeryRequestLine : BaseEntity
{
    public Guid RequestId { get; private set; }
    public Guid ItemId { get; private set; }
    public int RequestedQuantity { get; private set; }
    public int? IssuedQuantity { get; private set; }
    public string? Note { get; private set; }
    public int SortOrder { get; private set; }

    private EOfficeStationeryRequestLine() { }

    internal EOfficeStationeryRequestLine(Guid requestId, StationeryRequestLineInput input, int sortOrder)
    {
        if (input.ItemId == Guid.Empty)
            throw new BusinessRuleViolationException("STATIONERY_ITEM_NOT_FOUND", "Chọn mặt hàng trong danh mục.");
        if (input.Quantity is < 1 or > StationeryLimits.MaxQuantity)
            throw new BusinessRuleViolationException("STATIONERY_INVALID_QUANTITY", $"Số lượng từ 1 đến {StationeryLimits.MaxQuantity:N0}.");
        RequestId = requestId;
        ItemId = input.ItemId;
        RequestedQuantity = input.Quantity;
        Note = StationeryLimits.Optional(input.Note, StationeryLimits.LineNoteMaxLength, "STATIONERY_INVALID_NOTE", "Ghi chú dòng");
        SortOrder = sortOrder;
    }

    internal void SetIssued(int quantity)
    {
        IssuedQuantity = quantity;
        MarkUpdated();
    }
}
