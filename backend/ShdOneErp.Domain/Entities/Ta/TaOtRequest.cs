using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Cách đăng ký làm thêm giờ — khớp CHECK <c>CK_Ta_OtRequests_Mode</c>.</summary>
public static class TaOtModes
{
    /// <summary>Theo khoảng giờ: giờ bắt đầu và giờ kết thúc cụ thể.</summary>
    public const string TimeRange = "TimeRange";
    /// <summary>Theo số giờ: trước / giữa / sau giờ làm bình thường của ca.</summary>
    public const string ByHour = "ByHour";

    public static readonly IReadOnlyList<string> All = new[] { TimeRange, ByHour };
}

/// <summary>Hình thức bù làm thêm giờ — khớp CHECK <c>CK_Ta_OtRequests_Comp</c>.</summary>
public static class TaOtCompensations
{
    public const string Pay = "Pay";
    /// <summary>Nghỉ bù: quy đổi (nhân hệ số OT) sang sổ nghỉ bù ở T25/T26, không vào các cột OT trả lương.</summary>
    public const string CompOff = "CompOff";

    public static readonly IReadOnlyList<string> All = new[] { Pay, CompOff };
}

/// <summary>
/// Nội dung của một đơn OT do người lập nhập. <see cref="StartAt"/> / <see cref="EndAt"/> là giờ địa phương của pháp nhân
/// (chế độ theo khoảng giờ); ba ô số giờ dùng cho chế độ theo số giờ.
/// </summary>
public sealed record TaOtValues(
    DateOnly WorkDate,
    string Mode,
    DateTime? StartAt,
    DateTime? EndAt,
    decimal? BeforeNonOtHours,
    decimal? CenterNonOtHours,
    decimal? AfterNonOtHours,
    string Compensation,
    string? Reason);

/// <summary>Một quy tắc của đơn OT bị vi phạm: mã lỗi, ô nhập liên quan (tên trường của request, camelCase) và thông báo.</summary>
public sealed record TaOtRuleError(string Code, string Field, string Message);

/// <summary>
/// Đơn làm thêm giờ (thay TA_EmployeeOTTheory). Engine chỉ đọc đơn <c>Approved</c> (T25). Đơn không mang chỉ số OT: chỉ số
/// và hệ số lấy từ khoảng OT của ca / bộ hệ số lúc tính công. Thời gian nằm trong khoảng OT của ca mà không có đơn OT đã
/// duyệt KHÔNG được tính là giờ làm (quyết định A1); làm vào ngày lễ có ca chỉ được trả qua đơn OT đã duyệt (Q-HOL-1).
/// <see cref="Check"/> giữ đúng các điều kiện của CHECK <c>CK_Ta_OtRequests_Mode</c> để DB không bao giờ phải từ chối.
/// </summary>
public class TaOtRequest : TaRequestBase
{
    public const string TypeCode = "Ot";
    /// <summary>Một đơn (và mỗi ô số giờ) tối đa một ngày.</summary>
    public const decimal MaxHours = 24m;

    public DateOnly WorkDate { get; private set; }
    public string Mode { get; private set; } = TaOtModes.TimeRange;
    public DateTime? StartAt { get; private set; }
    public DateTime? EndAt { get; private set; }
    public decimal? BeforeNonOtHours { get; private set; }
    public decimal? CenterNonOtHours { get; private set; }
    public decimal? AfterNonOtHours { get; private set; }
    public string Compensation { get; private set; } = TaOtCompensations.Pay;
    /// <summary>Đăng ký sau ngày làm thêm (trong hạn <c>OtLateRegistrationDays</c> của pháp nhân, TA-DEC-09) — vẫn phải duyệt.</summary>
    public bool IsLateRegistration { get; private set; }
    public string? Reason { get; private set; }

    public override string RequestType => TypeCode;
    public override DateOnly EffectFromDate => WorkDate;
    public override DateOnly EffectToDate => WorkDate;

    /// <summary>Số phút xin làm thêm (đăng ký, chưa phải số phút engine công nhận).</summary>
    public int RequestedMinutes => MinutesOf(Mode, StartAt, EndAt, BeforeNonOtHours, CenterNonOtHours, AfterNonOtHours);

    private TaOtRequest() { }

    public TaOtRequest(Guid employeeId, Guid legalEntityId, TaOtValues values, bool isLateRegistration, Guid? userId)
        : base(employeeId, legalEntityId, userId)
    {
        var v = Normalize(values);
        if (Check(v) is { } error)
            throw new BusinessRuleViolationException($"TA_{error.Code}", error.Message);

        WorkDate = v.WorkDate;
        Mode = v.Mode;
        StartAt = v.StartAt;
        EndAt = v.EndAt;
        BeforeNonOtHours = v.BeforeNonOtHours;
        CenterNonOtHours = v.CenterNonOtHours;
        AfterNonOtHours = v.AfterNonOtHours;
        Compensation = v.Compensation;
        Reason = v.Reason;
        IsLateRegistration = isLateRegistration;
    }

    /// <summary>
    /// Chuẩn hóa: cắt khoảng trắng; chỉ giữ các ô của chế độ đã chọn (giờ cho theo khoảng giờ, số giờ cho theo số giờ) —
    /// ô của chế độ kia còn sót trên form không được lưu, đúng như CHECK yêu cầu.
    /// </summary>
    public static TaOtValues Normalize(TaOtValues v)
    {
        var mode = v.Mode?.Trim() ?? string.Empty;
        var reason = string.IsNullOrWhiteSpace(v.Reason) ? null : v.Reason.Trim();
        var compensation = v.Compensation?.Trim() ?? string.Empty;
        return mode == TaOtModes.ByHour
            ? v with { Mode = mode, StartAt = null, EndAt = null, Compensation = compensation, Reason = reason }
            : v with { Mode = mode, BeforeNonOtHours = null, CenterNonOtHours = null, AfterNonOtHours = null, Compensation = compensation, Reason = reason };
    }

    /// <summary>Quy tắc của đơn OT trên nội dung ĐÃ chuẩn hóa — cùng điều kiện với CHECK của bảng. NULL = hợp lệ.</summary>
    public static TaOtRuleError? Check(TaOtValues v)
    {
        if (!TaOtModes.All.Contains(v.Mode))
            return new("INVALID_OT_MODE", "mode", "Cách đăng ký phải là theo khoảng giờ hoặc theo số giờ.");
        if (!TaOtCompensations.All.Contains(v.Compensation))
            return new("INVALID_COMPENSATION", "compensation", "Hình thức phải là trả lương hoặc nghỉ bù.");

        if (v.Mode == TaOtModes.TimeRange)
        {
            if (v.StartAt is not { } start)
                return new("INVALID_TIME", "startTime", "Phải nhập giờ bắt đầu làm thêm (HH:mm).");
            if (v.EndAt is not { } end)
                return new("INVALID_TIME", "endTime", "Phải nhập giờ kết thúc làm thêm (HH:mm).");
            if (DateOnly.FromDateTime(start) != v.WorkDate)
                return new("INVALID_TIME", "startTime", "Giờ bắt đầu phải thuộc ngày làm thêm.");
            if (end <= start)
                return new("INVALID_TIME_RANGE", "endTime", "Giờ kết thúc phải khác giờ bắt đầu.");
            if ((end - start).TotalHours > (double)MaxHours)
                return new("OT_TOO_LONG", "endTime", "Một đơn làm thêm tối đa 24 giờ.");
        }
        else
        {
            foreach (var (field, hours) in new[] { ("beforeNonOtHours", v.BeforeNonOtHours), ("centerNonOtHours", v.CenterNonOtHours), ("afterNonOtHours", v.AfterNonOtHours) })
            {
                if (hours is { } h && (h < 0 || h > MaxHours || decimal.Round(h, 2) != h))
                    return new("INVALID_OT_HOURS", field, "Số giờ phải từ 0 đến 24, tối đa 2 chữ số thập phân.");
            }
            var total = (v.BeforeNonOtHours ?? 0) + (v.CenterNonOtHours ?? 0) + (v.AfterNonOtHours ?? 0);
            if (total <= 0)
                return new("OT_HOURS_REQUIRED", "afterNonOtHours", "Phải nhập số giờ làm thêm trước, giữa hoặc sau giờ làm.");
            if (total > MaxHours)
                return new("OT_TOO_LONG", "afterNonOtHours", "Tổng số giờ làm thêm của một đơn tối đa 24 giờ.");
        }

        if (v.Reason is { Length: > 1000 })
            return new("REASON_TOO_LONG", "reason", "Lý do tối đa 1000 ký tự.");
        return null;
    }

    /// <summary>Số phút xin làm thêm: độ dài khoảng giờ, hoặc tổng số giờ × 60 (làm tròn tới phút).</summary>
    public static int MinutesOf(string mode, DateTime? startAt, DateTime? endAt, decimal? before, decimal? center, decimal? after)
        => mode == TaOtModes.TimeRange
            ? startAt.HasValue && endAt.HasValue ? (int)(endAt.Value - startAt.Value).TotalMinutes : 0
            : (int)decimal.Round(((before ?? 0) + (center ?? 0) + (after ?? 0)) * 60m, 0, MidpointRounding.AwayFromZero);

    /// <summary>Đánh giá lại cờ đăng ký bổ sung lúc gửi duyệt (đơn nháp có thể được gửi vào ngày khác ngày lập).</summary>
    public void SetLateRegistration(bool isLate, Guid? userId)
    {
        if (Status != TaRequestStatuses.Draft)
            throw new BusinessRuleViolationException("TA_REQUEST_INVALID_STATUS", "Chỉ đơn nháp mới đánh giá lại được đăng ký bổ sung.");
        if (IsLateRegistration == isLate) return;
        IsLateRegistration = isLate;
        Touch(userId);
    }

    /// <summary>
    /// Hai đơn OT của cùng nhân viên chồng nhau: hai đơn theo khoảng giờ khi giờ giao nhau (kể cả qua nửa đêm); có một đơn
    /// theo số giờ (không có giờ cụ thể) khi cùng ngày làm thêm.
    /// </summary>
    public bool Clashes(TaOtRequest other)
        => Mode == TaOtModes.TimeRange && other.Mode == TaOtModes.TimeRange
            ? StartAt < other.EndAt && other.StartAt < EndAt
            : WorkDate == other.WorkDate;
}
