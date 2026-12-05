using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>Phút nghỉ bù một đơn OT sinh ra trong một ngày công (đã quy đổi theo hệ số, đã làm tròn).</summary>
public sealed record TaCompOffEarning(Guid EmployeeId, DateOnly WorkDate, Guid OtRequestId, int Minutes);

/// <summary>
/// Quy đổi OT nghỉ bù thành phút sổ nghỉ bù (T26). Nguồn: result set 2 của engine (T25) — mỗi dòng một (period, đơn, mức) mang mức
/// và hệ số mà phút OT nghỉ bù ĐÁNG RA rơi vào. Quyết định chủ sản phẩm Q-COMP-1 / A4: mỗi phút nhân với hệ số của mức đó
/// (90 phút ở 150 % = 135), OT trả tiền không vào sổ.
/// TBD – default applied: tích của một (nhân viên, ngày, đơn) được cộng chính xác rồi làm tròn nửa lên đến phút một lần;
/// dòng thiếu hệ số (không có mức) tính 1 : 1 — engine không duyệt phút nào cho dòng như vậy nên thực tế không xảy ra.
/// </summary>
public static class TaCompOffConversion
{
    public static IReadOnlyList<TaCompOffEarning> Earnings(IEnumerable<TaTimecardEngineOtRow> otRows)
        => otRows
            .Where(r => r.OtRequestId.HasValue && r.ApprovedMinutes > 0
                        && string.Equals(r.Compensation, TaOtCompensations.CompOff, StringComparison.OrdinalIgnoreCase))
            .GroupBy(r => (r.EmployeeId, WorkDate: DateOnly.FromDateTime(r.WorkDate), RequestId: r.OtRequestId!.Value))
            .Select(g => new TaCompOffEarning(g.Key.EmployeeId, g.Key.WorkDate, g.Key.RequestId,
                RoundHalfUp(g.Sum(r => r.ApprovedMinutes * (r.RatePercent ?? 100m) / 100m))))
            .Where(e => e.Minutes != 0)
            .ToList();

    private static int RoundHalfUp(decimal minutes) => (int)decimal.Round(minutes, 0, MidpointRounding.AwayFromZero);
}
