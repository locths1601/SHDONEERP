using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Trạng thái kỳ công (CK_Ta_TimecardPeriods_Status, TA_CORE_SPEC_V1 §5.1).</summary>
public static class TaPeriodStatuses
{
    public const string Open = "Open";
    public const string EmployeeConfirming = "EmployeeConfirming";
    public const string ManagerApproving = "ManagerApproving";
    public const string Locked = "Locked";

    /// <summary>Theo thứ tự của vòng đời.</summary>
    public static readonly IReadOnlyList<string> All = new[] { Open, EmployeeConfirming, ManagerApproving, Locked };
}

/// <summary>
/// Kỳ công của một pháp nhân (<c>Ta_TimecardPeriods</c>, ticket T30). Vòng đời (spec §5.1):
/// <c>Open → EmployeeConfirming → ManagerApproving → Locked</c>, và <c>Locked → Open</c> khi HR mở lại kèm lý do.
/// Không có chuyển trạng thái nào khác (kể cả lùi bước hay "đứng yên").
/// Các kỳ của cùng một pháp nhân không được chồng lấn nhau — kiểm ở tầng ứng dụng (<see cref="Overlaps"/>), DB không ràng buộc.
/// </summary>
public class TaTimecardPeriod : BaseEntity
{
    public const int CodeMaxLength = 20;
    public const int ReopenReasonMaxLength = 1000;
    /// <summary>Một kỳ tối đa 62 ngày tính cả hai đầu — bằng giới hạn một lần tính công và một lần xem lưới bảng công.</summary>
    public const int MaxDays = 62;

    public Guid LegalEntityId { get; private set; }
    public string Code { get; private set; } = string.Empty;
    public DateOnly FromDate { get; private set; }
    public DateOnly ToDate { get; private set; }
    public string Status { get; private set; } = TaPeriodStatuses.Open;
    /// <summary>Hạn nhân viên xác nhận công — đặt khi mở xác nhận (T34).</summary>
    public DateOnly? ConfirmationDueDate { get; private set; }
    public DateTime? LockedAtUtc { get; private set; }
    public Guid? LockedByUserId { get; private set; }
    /// <summary>Lý do của lần mở lại gần nhất (lịch sử đầy đủ nằm ở nhật ký thay đổi).</summary>
    public string? ReopenReason { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    public bool IsLocked => Status == TaPeriodStatuses.Locked;

    private TaTimecardPeriod() { }

    public TaTimecardPeriod(Guid legalEntityId, string code, DateOnly fromDate, DateOnly toDate, Guid? userId)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Kỳ công phải thuộc về một pháp nhân.");
        if (RangeError(fromDate, toDate) is { } range)
            throw new BusinessRuleViolationException(range.Code, range.Message);
        var trimmed = (code ?? string.Empty).Trim();
        if (trimmed.Length == 0 || trimmed.Length > CodeMaxLength)
            throw new BusinessRuleViolationException("TA_PERIOD_CODE_INVALID", $"Mã kỳ công bắt buộc, tối đa {CodeMaxLength} ký tự.");

        LegalEntityId = legalEntityId;
        Code = trimmed;
        FromDate = fromDate;
        ToDate = toDate;
        CreatedByUserId = userId;
    }

    /// <summary>Lỗi của khoảng ngày (NULL = hợp lệ): ngày cuối không trước ngày đầu, tối đa <see cref="MaxDays"/> ngày tính cả hai đầu.</summary>
    public static (string Code, string Message)? RangeError(DateOnly fromDate, DateOnly toDate)
    {
        if (toDate < fromDate) return ("TA_PERIOD_INVALID_RANGE", "Ngày kết thúc kỳ phải sau hoặc bằng ngày bắt đầu.");
        if (toDate.DayNumber - fromDate.DayNumber + 1 > MaxDays)
            return ("TA_PERIOD_RANGE_TOO_LONG", $"Một kỳ công tối đa {MaxDays} ngày.");
        return null;
    }

    /// <summary>Khoảng [from, to] có chung ít nhất một ngày với kỳ này (tính cả hai đầu).</summary>
    public bool Overlaps(DateOnly from, DateOnly to) => FromDate <= to && ToDate >= from;

    /// <summary>Đặt hạn nhân viên xác nhận công (T34) — chỉ khi kỳ đang ở bước nhân viên xác nhận.</summary>
    public void SetConfirmationDueDate(DateOnly dueDate)
    {
        if (Status != TaPeriodStatuses.EmployeeConfirming)
            throw new BusinessRuleViolationException("TA_PERIOD_INVALID_TRANSITION",
                $"Kỳ công đang ở trạng thái {Status}, chỉ đặt hạn xác nhận khi kỳ ở bước nhân viên xác nhận.");
        ConfirmationDueDate = dueDate;
        MarkUpdated();
    }

    /// <summary>Chuyển trạng thái được phép theo vòng đời (spec §5.1).</summary>
    public static bool CanTransition(string from, string to) => (from, to) switch
    {
        (TaPeriodStatuses.Open, TaPeriodStatuses.EmployeeConfirming) => true,
        (TaPeriodStatuses.EmployeeConfirming, TaPeriodStatuses.ManagerApproving) => true,
        (TaPeriodStatuses.ManagerApproving, TaPeriodStatuses.Locked) => true,
        (TaPeriodStatuses.Locked, TaPeriodStatuses.Open) => true,
        _ => false,
    };

    /// <summary>
    /// Chuyển sang <paramref name="target"/>. Khóa thì ghi người khóa + thời điểm; mở lại (<c>Locked → Open</c>) bắt buộc lý do
    /// và xoá dấu khóa. Điều kiện nghiệp vụ ngoài kỳ (đơn vị đã duyệt, không còn khiếu nại) do tầng ứng dụng kiểm trước khi gọi.
    /// </summary>
    public void TransitionTo(string target, string? reason, Guid? userId, DateTime nowUtc)
    {
        if (!CanTransition(Status, target))
            throw new BusinessRuleViolationException("TA_PERIOD_INVALID_TRANSITION",
                $"Kỳ công đang ở trạng thái {Status}, không chuyển sang {target} được.");

        if (target == TaPeriodStatuses.Open)
        {
            var text = reason?.Trim();
            if (string.IsNullOrEmpty(text))
                throw new BusinessRuleViolationException("TA_PERIOD_REOPEN_REASON_REQUIRED", "Mở lại kỳ công đã khóa phải nêu lý do.");
            if (text.Length > ReopenReasonMaxLength)
                throw new BusinessRuleViolationException("TA_PERIOD_REOPEN_REASON_TOO_LONG", $"Lý do mở lại tối đa {ReopenReasonMaxLength} ký tự.");
            ReopenReason = text;
            LockedAtUtc = null;
            LockedByUserId = null;
        }
        else if (target == TaPeriodStatuses.Locked)
        {
            LockedAtUtc = nowUtc;
            LockedByUserId = userId;
        }

        Status = target;
        UpdatedByUserId = userId;
        MarkUpdated();
    }
}
