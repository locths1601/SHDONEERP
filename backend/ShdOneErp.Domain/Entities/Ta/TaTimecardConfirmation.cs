using System.Globalization;
using System.Text.Json;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Trạng thái xác nhận công của nhân viên (CK_Ta_TimecardConfirmations_Status, notes 02 S12).</summary>
public static class TaConfirmationStatuses
{
    public const string Pending = "Pending";
    public const string Confirmed = "Confirmed";
    /// <summary>Quá hạn mà nhân viên chưa trả lời: hệ thống tự xác nhận (TA-DEC-07) — đây là dấu "tự động" trên dòng.</summary>
    public const string AutoConfirmed = "AutoConfirmed";
    public const string Disputed = "Disputed";
    /// <summary>HR đã xử lý khiếu nại.</summary>
    public const string Resolved = "Resolved";

    public static readonly IReadOnlyList<string> All = new[] { Pending, Confirmed, AutoConfirmed, Disputed, Resolved };
}

/// <summary>
/// Xác nhận bảng công của MỘT nhân viên trong MỘT kỳ (<c>Ta_TimecardConfirmations</c>, spec §5.1, TA-DEC-07, ticket T34).
/// Tạo ở <see cref="TaConfirmationStatuses.Pending"/> khi HR mở xác nhận; nhân viên trả lời MỘT lần (xác nhận, hoặc khiếu nại các
/// ngày cụ thể kèm ý kiến); quá hạn mà chưa trả lời thì hệ thống tự xác nhận; khiếu nại do HR xử lý (ghi chú bắt buộc).
/// </summary>
public class TaTimecardConfirmation : BaseEntity
{
    public const int CommentMaxLength = 1000;
    public const int ResolutionNoteMaxLength = 1000;

    public Guid PeriodId { get; private set; }
    public Guid EmployeeId { get; private set; }
    public string Status { get; private set; } = TaConfirmationStatuses.Pending;
    /// <summary>Mảng JSON các ngày bị khiếu nại, dạng <c>["yyyy-MM-dd", …]</c>, tăng dần, không trùng.</summary>
    public string? DisputedDatesJson { get; private set; }
    public string? Comment { get; private set; }
    /// <summary>Lúc nhân viên trả lời, hoặc lúc hệ thống tự xác nhận.</summary>
    public DateTime? RespondedAtUtc { get; private set; }
    public Guid? ResolvedByUserId { get; private set; }
    public DateTime? ResolvedAtUtc { get; private set; }
    public string? ResolutionNote { get; private set; }

    private TaTimecardConfirmation() { }

    public TaTimecardConfirmation(Guid periodId, Guid employeeId)
    {
        if (periodId == Guid.Empty || employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_CONFIRMATION_INVALID", "Xác nhận công phải thuộc một kỳ và một nhân viên.");
        PeriodId = periodId;
        EmployeeId = employeeId;
    }

    public IReadOnlyList<DateOnly> DisputedDates => string.IsNullOrEmpty(DisputedDatesJson)
        ? Array.Empty<DateOnly>()
        : (JsonSerializer.Deserialize<List<string>>(DisputedDatesJson) ?? new List<string>())
            .Select(d => DateOnly.ParseExact(d, "yyyy-MM-dd", CultureInfo.InvariantCulture)).ToList();

    public void Confirm(DateTime nowUtc)
    {
        EnsurePending();
        Status = TaConfirmationStatuses.Confirmed;
        RespondedAtUtc = nowUtc;
        MarkUpdated();
    }

    /// <summary>Khiếu nại các ngày <paramref name="dates"/> (trong [<paramref name="periodFrom"/>, <paramref name="periodTo"/>]) kèm ý kiến.</summary>
    public void Dispute(IEnumerable<DateOnly> dates, string? comment, DateOnly periodFrom, DateOnly periodTo, DateTime nowUtc)
    {
        EnsurePending();
        var distinct = (dates ?? Array.Empty<DateOnly>()).Distinct().OrderBy(d => d).ToList();
        if (distinct.Count == 0)
            throw new BusinessRuleViolationException("TA_CONFIRMATION_DATES_REQUIRED", "Hãy chọn ít nhất một ngày công bạn không đồng ý.");
        if (distinct.Any(d => d < periodFrom || d > periodTo))
            throw new BusinessRuleViolationException("TA_CONFIRMATION_DATE_OUTSIDE_PERIOD",
                $"Ngày khiếu nại phải nằm trong kỳ ({periodFrom:dd/MM/yyyy} – {periodTo:dd/MM/yyyy}).");
        var text = comment?.Trim();
        if (string.IsNullOrEmpty(text))
            throw new BusinessRuleViolationException("TA_CONFIRMATION_COMMENT_REQUIRED", "Hãy ghi rõ lý do khiếu nại.");
        if (text.Length > CommentMaxLength)
            throw new BusinessRuleViolationException("TA_CONFIRMATION_COMMENT_TOO_LONG", $"Lý do khiếu nại tối đa {CommentMaxLength} ký tự.");

        Status = TaConfirmationStatuses.Disputed;
        DisputedDatesJson = JsonSerializer.Serialize(distinct.Select(d => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)));
        Comment = text;
        RespondedAtUtc = nowUtc;
        MarkUpdated();
    }

    /// <summary>Tự xác nhận khi quá hạn. Chỉ dòng còn chờ; trả false (không đổi gì) với mọi trạng thái khác.</summary>
    public bool AutoConfirm(DateTime nowUtc)
    {
        if (Status != TaConfirmationStatuses.Pending) return false;
        Status = TaConfirmationStatuses.AutoConfirmed;
        RespondedAtUtc = nowUtc;
        MarkUpdated();
        return true;
    }

    /// <summary>HR xử lý khiếu nại — ghi chú bắt buộc. Ngày khiếu nại và ý kiến của nhân viên được giữ.</summary>
    public void Resolve(string? note, Guid userId, DateTime nowUtc)
    {
        if (Status != TaConfirmationStatuses.Disputed)
            throw new BusinessRuleViolationException("TA_CONFIRMATION_NOT_DISPUTED", "Chỉ xử lý được khiếu nại đang chờ HR.");
        var text = note?.Trim();
        if (string.IsNullOrEmpty(text))
            throw new BusinessRuleViolationException("TA_CONFIRMATION_RESOLUTION_REQUIRED", "Hãy ghi cách đã xử lý khiếu nại.");
        if (text.Length > ResolutionNoteMaxLength)
            throw new BusinessRuleViolationException("TA_CONFIRMATION_RESOLUTION_TOO_LONG", $"Ghi chú xử lý tối đa {ResolutionNoteMaxLength} ký tự.");

        Status = TaConfirmationStatuses.Resolved;
        ResolutionNote = text;
        ResolvedByUserId = userId;
        ResolvedAtUtc = nowUtc;
        MarkUpdated();
    }

    private void EnsurePending()
    {
        if (Status != TaConfirmationStatuses.Pending)
            throw new BusinessRuleViolationException("TA_CONFIRMATION_ALREADY_ANSWERED", "Bạn đã trả lời xác nhận công của kỳ này.");
    }
}
