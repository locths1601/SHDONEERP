using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Lần chấm công bị thiếu mà đơn giải trình bổ sung — khớp CHECK <c>CK_Ta_AttendanceExplanations_Missing</c>.</summary>
public static class TaExplanationMissingTypes
{
    /// <summary>Thiếu giờ vào.</summary>
    public const string In = "In";
    /// <summary>Thiếu giờ ra.</summary>
    public const string Out = "Out";
    /// <summary>Thiếu cả giờ vào và giờ ra.</summary>
    public const string Both = "Both";

    public static readonly IReadOnlyList<string> All = new[] { In, Out, Both };

    public static bool HasIn(string missingType) => missingType is In or Both;
    public static bool HasOut(string missingType) => missingType is Out or Both;
}

/// <summary>
/// Nội dung một đơn giải trình do người lập nhập. <see cref="ProposedIn"/> / <see cref="ProposedOut"/> là giờ địa phương của
/// pháp nhân (đã cắt về phút); giờ ra có thể thuộc ngày kế tiếp (ca qua đêm).
/// </summary>
public sealed record TaExplanationValues(
    DateOnly WorkDate,
    string MissingType,
    DateTime? ProposedIn,
    DateTime? ProposedOut,
    string? Reason);

/// <summary>Một quy tắc của đơn giải trình bị vi phạm: mã lỗi, ô nhập liên quan (tên trường của request, camelCase) và thông báo.</summary>
public sealed record TaExplanationRuleError(string Code, string Field, string Message);

/// <summary>
/// Đơn giải trình công (spec §3.4, bảng <c>Ta_AttendanceExplanations</c>): nhân viên quên chấm vào / ra / cả hai và đề xuất giờ.
/// Duyệt → mỗi giờ đề xuất thành một log nguồn <c>Explanation</c> gắn với đơn (<see cref="TaAttendanceLog.ExplanationId"/>),
/// cùng transaction với việc đổi trạng thái; hủy đơn đã duyệt → hủy (void) đúng các log đó với lý do tự động.
/// <see cref="Check"/> giữ đúng các điều kiện của CHECK của bảng để DB không bao giờ phải từ chối.
/// </summary>
public class TaAttendanceExplanation : TaRequestBase
{
    public const string TypeCode = "Explanation";
    public const int ReasonMaxLength = 1000;

    public DateOnly WorkDate { get; private set; }
    public string MissingType { get; private set; } = TaExplanationMissingTypes.Both;
    public DateTime? ProposedIn { get; private set; }
    public DateTime? ProposedOut { get; private set; }
    public string Reason { get; private set; } = string.Empty;
    /// <summary>Chưa dùng (đơn giải trình chưa có tệp đính kèm — TBD); giữ để ánh xạ đủ cột của bảng.</summary>
    public string? AttachmentDocumentIdsJson { get; private set; }

    public override string RequestType => TypeCode;
    public override DateOnly EffectFromDate => WorkDate;
    /// <summary>Giờ ra đề xuất của ca qua đêm thuộc ngày kế tiếp: đơn ảnh hưởng tới cả ngày đó.</summary>
    public override DateOnly EffectToDate => ProposedOut is { } o && DateOnly.FromDateTime(o) > WorkDate ? DateOnly.FromDateTime(o) : WorkDate;

    private TaAttendanceExplanation() { }

    public TaAttendanceExplanation(Guid employeeId, Guid legalEntityId, TaExplanationValues values, Guid? userId)
        : base(employeeId, legalEntityId, userId)
    {
        var v = Normalize(values);
        if (Check(v) is { } error)
            throw new BusinessRuleViolationException($"TA_{error.Code}", error.Message);

        WorkDate = v.WorkDate;
        MissingType = v.MissingType;
        ProposedIn = v.ProposedIn;
        ProposedOut = v.ProposedOut;
        Reason = v.Reason!;
    }

    /// <summary>
    /// Chuẩn hóa: cắt khoảng trắng, cắt giờ về phút, chỉ giữ giờ của phía bị thiếu (giờ của phía kia còn sót trên form không
    /// được lưu và không sinh log).
    /// </summary>
    public static TaExplanationValues Normalize(TaExplanationValues v)
    {
        var type = v.MissingType?.Trim() ?? string.Empty;
        var reason = string.IsNullOrWhiteSpace(v.Reason) ? null : v.Reason.Trim();
        return v with
        {
            MissingType = type,
            ProposedIn = TaExplanationMissingTypes.HasIn(type) && v.ProposedIn is { } i ? TaAttendanceLog.TruncateToMinute(i) : null,
            ProposedOut = TaExplanationMissingTypes.HasOut(type) && v.ProposedOut is { } o ? TaAttendanceLog.TruncateToMinute(o) : null,
            Reason = reason
        };
    }

    /// <summary>Quy tắc của đơn giải trình trên nội dung ĐÃ chuẩn hóa — cùng điều kiện với CHECK của bảng. NULL = hợp lệ.</summary>
    public static TaExplanationRuleError? Check(TaExplanationValues v)
    {
        if (!TaExplanationMissingTypes.All.Contains(v.MissingType))
            return new("INVALID_MISSING_TYPE", "missingType", "Phải chọn thiếu giờ vào, thiếu giờ ra hoặc thiếu cả hai.");

        if (TaExplanationMissingTypes.HasIn(v.MissingType))
        {
            if (v.ProposedIn is not { } inAt)
                return new("INVALID_TIME", "proposedInTime", "Phải nhập giờ vào đề xuất (HH:mm).");
            if (DateOnly.FromDateTime(inAt) != v.WorkDate)
                return new("INVALID_TIME", "proposedInTime", "Giờ vào đề xuất phải thuộc ngày giải trình.");
        }

        if (TaExplanationMissingTypes.HasOut(v.MissingType))
        {
            if (v.ProposedOut is not { } outAt)
                return new("INVALID_TIME", "proposedOutTime", "Phải nhập giờ ra đề xuất (HH:mm).");
            var outDate = DateOnly.FromDateTime(outAt);
            if (outDate != v.WorkDate && outDate != v.WorkDate.AddDays(1))
                return new("INVALID_TIME", "proposedOutTime", "Giờ ra đề xuất phải thuộc ngày giải trình hoặc ngày kế tiếp (ca qua đêm).");
            if (v.ProposedIn is { } inAt && outAt <= inAt)
                return new("INVALID_TIME_RANGE", "proposedOutTime", "Giờ ra phải sau giờ vào. Ca qua đêm: chọn \"ra ngày hôm sau\".");
        }

        if (v.Reason == null)
            return new("REASON_REQUIRED", "reason", "Phải nhập lý do giải trình.");
        if (v.Reason.Length > ReasonMaxLength)
            return new("REASON_TOO_LONG", "reason", $"Lý do tối đa {ReasonMaxLength} ký tự.");
        return null;
    }

    /// <summary>Các giờ đề xuất theo thứ tự vào → ra: mỗi giờ thành một log khi đơn được duyệt.</summary>
    public IReadOnlyList<DateTime> ProposedTimes()
    {
        var times = new List<DateTime>(2);
        if (ProposedIn is { } i) times.Add(i);
        if (ProposedOut is { } o) times.Add(o);
        return times;
    }

    /// <summary>Lý do ghi lên log khi đơn đã duyệt bị hủy (log do đơn tạo bị hủy tự động).</summary>
    public string AutoVoidReason()
        => $"Tự động hủy: đơn giải trình công ngày {WorkDate:dd/MM/yyyy} đã bị hủy.";

    /// <summary>Hai đơn giải trình của cùng nhân viên trùng nhau: cùng ngày giải trình và cùng bổ sung giờ vào hoặc cùng giờ ra.</summary>
    public bool Clashes(TaAttendanceExplanation other)
        => WorkDate == other.WorkDate
           && ((TaExplanationMissingTypes.HasIn(MissingType) && TaExplanationMissingTypes.HasIn(other.MissingType))
               || (TaExplanationMissingTypes.HasOut(MissingType) && TaExplanationMissingTypes.HasOut(other.MissingType)));
}
