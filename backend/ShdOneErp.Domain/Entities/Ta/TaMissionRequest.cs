using System.Text.Json;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Loại công tác — khớp CHECK <c>CK_Ta_MissionRequests_Kind</c>.</summary>
public static class TaMissionKinds
{
    public const string Domestic = "Domestic";
    public const string Overseas = "Overseas";
    /// <summary>Làm việc từ xa (work from home).</summary>
    public const string Wfh = "Wfh";

    public static readonly IReadOnlyList<string> All = new[] { Domestic, Overseas, Wfh };
}

/// <summary>Đơn vị của đơn công tác — khớp CHECK <c>CK_Ta_MissionRequests_Unit</c>. Đơn vị nằm trên ĐƠN, không nằm trên từng khoảng.</summary>
public static class TaMissionUnits
{
    public const string Hour = "Hour";
    public const string HalfDay = "HalfDay";
    public const string Day = "Day";
    public const string MultiDay = "MultiDay";

    public static readonly IReadOnlyList<string> All = new[] { Hour, HalfDay, Day, MultiDay };
}

/// <summary>Nội dung của một đơn công tác do người lập nhập.</summary>
public sealed record TaMissionValues(
    string MissionKind,
    string Unit,
    DateOnly FromDate,
    DateOnly ToDate,
    string? Location,
    string? CountryCode,
    string? Purpose,
    decimal? EstimatedCost,
    string? CurrencyCode,
    string? ContactName,
    string? ContactPhone);

/// <summary>Một quy tắc của đơn công tác bị vi phạm (mã lỗi + thông báo cho người dùng).</summary>
public sealed record TaMissionRuleError(string Code, string Message);

/// <summary>
/// Đơn công tác / làm việc từ xa (thay HR_Mission). Engine chỉ đọc đơn <c>Approved</c> và các khoảng của nó (T23).
/// Quy tắc trường: có chi phí thì phải có loại tiền; công tác nước ngoài phải có quốc gia; công tác (trong / ngoài nước)
/// phải có địa điểm; chỉ đơn nhiều ngày mới trải qua nhiều ngày.
/// </summary>
public class TaMissionRequest : TaRequestBase
{
    public const string TypeCode = "Mission";
    public const int MaxAttachments = 10;
    public const decimal MaxEstimatedCost = 9_999_999_999_999.99m;

    private readonly List<TaMissionRequestInterval> _intervals = new();

    public string MissionKind { get; private set; } = TaMissionKinds.Domestic;
    public string Unit { get; private set; } = TaMissionUnits.Day;
    public DateOnly FromDate { get; private set; }
    public DateOnly ToDate { get; private set; }
    public string? Location { get; private set; }
    public string? CountryCode { get; private set; }
    public string? Purpose { get; private set; }
    public decimal? EstimatedCost { get; private set; }
    public string? CurrencyCode { get; private set; }
    public string? ContactName { get; private set; }
    public string? ContactPhone { get; private set; }
    public string? AttachmentDocumentIdsJson { get; private set; }

    public IReadOnlyCollection<TaMissionRequestInterval> Intervals => _intervals;

    public override string RequestType => TypeCode;
    public override DateOnly EffectFromDate => FromDate;
    public override DateOnly EffectToDate => ToDate;

    private TaMissionRequest() { }

    public TaMissionRequest(Guid employeeId, Guid legalEntityId, TaMissionValues values, IReadOnlyCollection<Guid>? attachmentDocumentIds, Guid? userId)
        : base(employeeId, legalEntityId, userId)
    {
        var normalized = Normalize(values);
        if (Check(normalized) is { } error)
            throw new BusinessRuleViolationException($"TA_{error.Code}", error.Message);
        var attachments = (attachmentDocumentIds ?? Array.Empty<Guid>()).Where(id => id != Guid.Empty).Distinct().ToList();
        if (attachments.Count > MaxAttachments)
            throw new BusinessRuleViolationException("TA_TOO_MANY_ATTACHMENTS", $"Mỗi đơn tối đa {MaxAttachments} tệp đính kèm.");

        MissionKind = normalized.MissionKind;
        Unit = normalized.Unit;
        FromDate = normalized.FromDate;
        ToDate = normalized.ToDate;
        Location = normalized.Location;
        CountryCode = normalized.CountryCode;
        Purpose = normalized.Purpose;
        EstimatedCost = normalized.EstimatedCost;
        CurrencyCode = normalized.CurrencyCode;
        ContactName = normalized.ContactName;
        ContactPhone = normalized.ContactPhone;
        AttachmentDocumentIdsJson = attachments.Count == 0 ? null : JsonSerializer.Serialize(attachments);
    }

    /// <summary>
    /// Chuẩn hóa nội dung: cắt khoảng trắng, mã quốc gia / loại tiền viết hoa. Quốc gia chỉ giữ cho công tác nước ngoài,
    /// loại tiền chỉ giữ khi có chi phí (ô không áp dụng cho lựa chọn hiện tại thì không lưu).
    /// </summary>
    public static TaMissionValues Normalize(TaMissionValues v)
    {
        var kind = v.MissionKind?.Trim() ?? string.Empty;
        return v with
        {
            MissionKind = kind,
            Unit = v.Unit?.Trim() ?? string.Empty,
            Location = Clean(v.Location),
            CountryCode = kind == TaMissionKinds.Overseas ? Clean(v.CountryCode)?.ToUpperInvariant() : null,
            Purpose = Clean(v.Purpose),
            CurrencyCode = v.EstimatedCost.HasValue ? Clean(v.CurrencyCode)?.ToUpperInvariant() : null,
            ContactName = Clean(v.ContactName),
            ContactPhone = Clean(v.ContactPhone)
        };
    }

    /// <summary>Quy tắc trường của đơn công tác trên nội dung ĐÃ chuẩn hóa. NULL = hợp lệ.</summary>
    public static TaMissionRuleError? Check(TaMissionValues v)
    {
        if (!TaMissionKinds.All.Contains(v.MissionKind))
            return new("INVALID_MISSION_KIND", "Loại công tác phải là trong nước, nước ngoài hoặc làm việc từ xa.");
        if (!TaMissionUnits.All.Contains(v.Unit))
            return new("INVALID_MISSION_UNIT", "Đơn vị phải là theo giờ, nửa ngày, cả ngày hoặc nhiều ngày.");
        if (v.ToDate < v.FromDate)
            return new("INVALID_DATE_RANGE", "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        if (v.Unit != TaMissionUnits.MultiDay && v.ToDate != v.FromDate)
            return new("SINGLE_DAY_REQUIRED", "Công tác theo giờ, nửa ngày hoặc cả ngày chỉ lập cho một ngày; đi nhiều ngày hãy chọn đơn vị \"Nhiều ngày\".");
        if (v.Unit == TaMissionUnits.MultiDay && v.ToDate == v.FromDate)
            return new("MULTI_DAY_REQUIRES_RANGE", "Đơn nhiều ngày phải có ngày kết thúc sau ngày bắt đầu; đi một ngày hãy chọn đơn vị \"Cả ngày\".");

        if (v.MissionKind != TaMissionKinds.Wfh && v.Location == null)
            return new("LOCATION_REQUIRED", "Phải ghi địa điểm công tác.");
        if (v.Location is { Length: > 300 })
            return new("LOCATION_TOO_LONG", "Địa điểm tối đa 300 ký tự.");
        if (v.MissionKind == TaMissionKinds.Overseas)
        {
            if (v.CountryCode == null)
                return new("COUNTRY_REQUIRED", "Công tác nước ngoài phải ghi quốc gia.");
            if (v.CountryCode.Length is < 2 or > 3 || !v.CountryCode.All(c => c is >= 'A' and <= 'Z'))
                return new("INVALID_COUNTRY_CODE", "Mã quốc gia gồm 2 hoặc 3 chữ cái (vd. JP, KOR).");
        }

        if (v.EstimatedCost is { } cost)
        {
            if (cost < 0 || cost > MaxEstimatedCost || decimal.Round(cost, 2) != cost)
                return new("INVALID_COST", "Chi phí dự kiến phải từ 0 trở lên, tối đa 2 chữ số thập phân.");
            if (v.CurrencyCode == null)
                return new("CURRENCY_REQUIRED", "Đã ghi chi phí dự kiến thì phải chọn loại tiền.");
            if (v.CurrencyCode.Length != 3 || !v.CurrencyCode.All(c => c is >= 'A' and <= 'Z'))
                return new("INVALID_CURRENCY_CODE", "Mã loại tiền gồm 3 chữ cái (vd. VND, USD).");
        }

        if (v.Purpose is { Length: > 1000 }) return new("PURPOSE_TOO_LONG", "Mục đích tối đa 1000 ký tự.");
        if (v.ContactName is { Length: > 200 }) return new("CONTACT_NAME_TOO_LONG", "Tên người liên hệ tối đa 200 ký tự.");
        if (v.ContactPhone is { Length: > 50 }) return new("CONTACT_PHONE_TOO_LONG", "Số điện thoại liên hệ tối đa 50 ký tự.");
        return null;
    }

    public IReadOnlyList<Guid> GetAttachmentDocumentIds()
        => string.IsNullOrWhiteSpace(AttachmentDocumentIdsJson)
            ? Array.Empty<Guid>()
            : JsonSerializer.Deserialize<List<Guid>>(AttachmentDocumentIdsJson) ?? new List<Guid>();

    /// <summary>
    /// Thay toàn bộ khoảng công tác bằng kết quả tính (lúc tạo nháp và lần nữa lúc gửi duyệt). Chỉ đơn nháp mới đổi được.
    /// Khoảng theo giờ có thể kết thúc sang ngày kế tiếp (qua nửa đêm) nhưng ngày công luôn nằm trong ngày của đơn.
    /// </summary>
    public void SetIntervals(IReadOnlyCollection<TaRequestIntervalValues> intervals, Guid? userId)
    {
        if (Status != TaRequestStatuses.Draft)
            throw new BusinessRuleViolationException("TA_REQUEST_INVALID_STATUS", "Chỉ đơn nháp mới tính lại được khoảng công tác.");
        if (intervals.Count == 0)
            throw new BusinessRuleViolationException("TA_NO_WORKING_TIME", "Đơn công tác không có khoảng thời gian nào.");
        if (intervals.Any(i => i.WorkDate < FromDate || i.WorkDate > ToDate))
            throw new BusinessRuleViolationException("TA_INTERVAL_OUT_OF_RANGE", "Khoảng công tác nằm ngoài ngày của đơn.");

        var ordered = intervals.OrderBy(i => i.StartAt).ToList();
        var unchanged = _intervals.Count == ordered.Count && _intervals.Zip(ordered).All(p => p.First.Matches(p.Second));
        if (!unchanged)
        {
            _intervals.Clear();
            _intervals.AddRange(ordered.Select(i => new TaMissionRequestInterval(Id, i)));
        }
        Touch(userId);
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}

/// <summary>Khoảng công tác của một ngày công (không có đơn vị / buổi: đơn vị nằm trên đơn; không RowVersion → lớp thường).</summary>
public class TaMissionRequestInterval
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid MissionRequestId { get; private set; }
    public DateOnly WorkDate { get; private set; }
    public DateTime StartAt { get; private set; }
    public DateTime EndAt { get; private set; }
    public int Minutes { get; private set; }

    private TaMissionRequestInterval() { }

    internal TaMissionRequestInterval(Guid missionRequestId, TaRequestIntervalValues v)
    {
        if (v.EndAt <= v.StartAt || v.Minutes <= 0)
            throw new BusinessRuleViolationException("TA_INVALID_INTERVAL", "Khoảng công tác không hợp lệ.");

        MissionRequestId = missionRequestId;
        WorkDate = v.WorkDate;
        StartAt = v.StartAt;
        EndAt = v.EndAt;
        Minutes = v.Minutes;
    }

    internal bool Matches(TaRequestIntervalValues v) => WorkDate == v.WorkDate && StartAt == v.StartAt && EndAt == v.EndAt && Minutes == v.Minutes;

    public bool Overlaps(DateTime startAt, DateTime endAt) => StartAt < endAt && startAt < EndAt;
}
