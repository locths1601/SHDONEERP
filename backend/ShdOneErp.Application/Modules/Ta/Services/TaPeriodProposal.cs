namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Kỳ đề xuất cho form tạo kỳ (Q-PERIOD-1: HR tạo kỳ, ngày điền sẵn theo ngày bắt đầu kỳ của pháp nhân).
///  - Pháp nhân đã có kỳ: kỳ mới bắt đầu ngay sau ngày cuối của kỳ muộn nhất; chưa có: kỳ chứa hôm nay.
///  - Kết thúc ngay trước lần kế tiếp của ngày bắt đầu kỳ (ngày 1 → hết tháng; ngày 26 → ngày 25 tháng sau). Kỳ trước lệch
///    ngày thì kỳ đề xuất ngắn lại để về đúng nhịp.
///  - Mã = năm-tháng của ngày cuối kỳ ("2026-12" cho 26/11–25/12).
/// </summary>
public static class TaPeriodProposal
{
    public static (DateOnly From, DateOnly To, string Code) Propose(int periodStartDay, DateOnly? latestToDate, DateOnly today)
    {
        var day = periodStartDay is >= 1 and <= 28 ? periodStartDay : 1;   // CK_Ta_LegalEntitySettings_PeriodStart: 1–28

        DateOnly from;
        if (latestToDate is { } latest)
        {
            from = latest.AddDays(1);
        }
        else
        {
            var startThisMonth = new DateOnly(today.Year, today.Month, day);
            from = today.Day >= day ? startThisMonth : startThisMonth.AddMonths(-1);
        }

        var startInFromMonth = new DateOnly(from.Year, from.Month, day);
        var nextStart = from.Day < day ? startInFromMonth : startInFromMonth.AddMonths(1);
        var to = nextStart.AddDays(-1);
        return (from, to, to.ToString("yyyy-MM"));
    }
}
