using FluentAssertions;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Application.Modules.Ta.Shared;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T06 — xét từng dòng của tệp log chấm công (mã chấm công × thời gian): khớp nhân viên, mã lạ, trùng, ngoài thời gian
/// làm việc, sai định dạng. Dòng không nhận được chỉ bị bỏ qua — không làm hỏng các dòng khác.
/// </summary>
public class TaLogsImportRowEvaluatorTests
{
    private static readonly DateOnly Today = new(2026, 12, 5);
    private static readonly Guid An = Guid.NewGuid();
    private static readonly Guid Binh = Guid.NewGuid();

    private static TaLogImportEmployee Employee(Guid id, string attendanceCode, string? firstStart = "2024-01-01", string? lastEnd = null,
        bool hasEmploymentRows = true, bool resigned = false)
        => new(id, "NV" + attendanceCode, "Nhân viên " + attendanceCode, attendanceCode, hasEmploymentRows,
            firstStart == null ? null : DateOnly.Parse(firstStart), lastEnd == null ? null : DateOnly.Parse(lastEnd), resigned);

    private static TaLogImportRawRow Row(int rowNumber, string code, string timeText)
        => new(rowNumber, code, timeText, TaImportDateTime.TryParse(timeText, out var time) ? time : null);

    private static List<TaLogImportRowDto> Evaluate(IReadOnlyList<TaLogImportRawRow> rows, IReadOnlyCollection<TaLogImportEmployee> employees,
        params (Guid, DateTime)[] existing)
        => TaLogsImportRowEvaluator.Evaluate(rows, employees, existing.ToHashSet(), Today);

    [Fact]
    public void KnownCode_IsAccepted_WithTheMatchedEmployee_AndTheTimeCutToTheMinute()
    {
        var rows = Evaluate(new[] { Row(2, "1001", "01/12/2026 08:03:47") }, new[] { Employee(An, "1001") });

        var row = rows.Should().ContainSingle().Subject;
        row.RowNumber.Should().Be(2);
        row.Result.Should().Be(TaLogImportRowResults.Accepted);
        row.Message.Should().BeNull();
        row.EmployeeId.Should().Be(An);
        row.EmployeeCode.Should().Be("NV1001");
        row.EmployeeName.Should().Be("Nhân viên 1001");
        row.LogTime.Should().Be(new DateTime(2026, 12, 1, 8, 3, 0));
    }

    [Fact]
    public void UnknownCode_IsReportedOnItsRow_AndTheOtherRowsAreStillAccepted()
    {
        var rows = Evaluate(new[] { Row(2, "9999", "01/12/2026 08:00"), Row(3, "1001", "01/12/2026 08:00") }, new[] { Employee(An, "1001") });

        rows[0].Result.Should().Be(TaLogImportRowResults.UnknownCode);
        rows[0].EmployeeId.Should().BeNull();
        rows[0].Message.Should().Contain("9999");
        rows[1].Result.Should().Be(TaLogImportRowResults.Accepted);
    }

    [Fact]
    public void Code_MatchesIgnoringCase_ButTwoProfilesDifferingOnlyByCaseNeedAnExactMatch()
    {
        Evaluate(new[] { Row(2, "a12", "01/12/2026 08:00") }, new[] { Employee(An, "A12") })[0].EmployeeId.Should().Be(An);

        var ambiguous = new[] { Employee(An, "A12"), Employee(Binh, "a12") };
        Evaluate(new[] { Row(2, "a12", "01/12/2026 08:00") }, ambiguous)[0].EmployeeId.Should().Be(Binh);
    }

    [Fact]
    public void SameEmployeeAndMinuteAsAnExistingActiveLog_IsADuplicate()
    {
        var rows = Evaluate(new[] { Row(2, "1001", "01/12/2026 08:03:10"), Row(3, "1001", "01/12/2026 08:04") },
            new[] { Employee(An, "1001") }, (An, new DateTime(2026, 12, 1, 8, 3, 0)));

        rows[0].Result.Should().Be(TaLogImportRowResults.Duplicate);
        rows[0].EmployeeId.Should().Be(An, "dòng trùng vẫn cho biết đã khớp nhân viên nào");
        rows[1].Result.Should().Be(TaLogImportRowResults.Accepted);
    }

    [Fact]
    public void SameEmployeeAndMinuteTwiceInTheFile_KeepsTheFirstRow_AndPointsTheSecondAtIt()
    {
        var rows = Evaluate(new[] { Row(2, "1001", "01/12/2026 08:03:05"), Row(3, "1001", "01/12/2026 08:03:55"), Row(4, "1002", "01/12/2026 08:03") },
            new[] { Employee(An, "1001"), Employee(Binh, "1002") });

        rows.Select(r => r.Result).Should().Equal(TaLogImportRowResults.Accepted, TaLogImportRowResults.Duplicate, TaLogImportRowResults.Accepted);
        rows[1].Message.Should().Contain("dòng 2");
    }

    [Theory]
    [InlineData("31/12/2023 08:00", "Trước ngày vào làm")]
    [InlineData("01/07/2026 08:00", "Sau ngày làm việc cuối")]
    public void LogOutsideTheEmploymentDates_IsRejectedAsOutsideEmployment(string time, string expectedReason)
    {
        var rows = Evaluate(new[] { Row(2, "1001", time) }, new[] { Employee(An, "1001", firstStart: "2024-01-01", lastEnd: "2026-06-30") });

        rows[0].Result.Should().Be(TaLogImportRowResults.OutsideEmployment);
        rows[0].Message.Should().StartWith(expectedReason);
    }

    [Theory]
    [InlineData("01/01/2024 00:00")] // ngày vào làm
    [InlineData("30/06/2026 23:59")] // ngày làm việc cuối
    public void LogOnTheFirstOrLastEmploymentDay_IsAccepted(string time)
        => Evaluate(new[] { Row(2, "1001", time) }, new[] { Employee(An, "1001", firstStart: "2024-01-01", lastEnd: "2026-06-30") })[0]
            .Result.Should().Be(TaLogImportRowResults.Accepted);

    [Fact]
    public void EmployeeWithoutEmploymentRows_IsAcceptedUnlessResigned()
    {
        var active = Employee(An, "1001", firstStart: null, hasEmploymentRows: false);
        var resigned = Employee(Binh, "1002", firstStart: null, hasEmploymentRows: false, resigned: true);

        var rows = Evaluate(new[] { Row(2, "1001", "01/12/2026 08:00"), Row(3, "1002", "01/12/2026 08:00") }, new[] { active, resigned });

        rows[0].Result.Should().Be(TaLogImportRowResults.Accepted);
        rows[1].Result.Should().Be(TaLogImportRowResults.OutsideEmployment);
    }

    [Theory]
    [InlineData("", "01/12/2026 08:00", "Thiếu mã chấm công")]
    [InlineData("1001", "", "Thiếu thời gian")]
    [InlineData("1001", "01/12/2026", "không đúng định dạng")]
    [InlineData("1001", "32/12/2026 08:00", "không đúng định dạng")]
    [InlineData("1001", "2026-12-01T08:00:00+07:00", "không đúng định dạng")]
    [InlineData("1001", "06/12/2026 08:00", "chưa tới")]
    public void MissingOrUnreadableCells_AndFutureDates_AreInvalid(string code, string time, string expectedReason)
    {
        var row = Evaluate(new[] { Row(2, code, time) }, new[] { Employee(An, "1001") })[0];

        row.Result.Should().Be(TaLogImportRowResults.Invalid);
        row.Message.Should().Contain(expectedReason);
        row.TimeText.Should().Be(time, "nội dung ô được giữ nguyên để người nhập đối chiếu");
    }

    [Theory]
    [InlineData("01/12/2026 08:03", 2026, 12, 1, 8, 3, 0)]
    [InlineData("1/12/2026 8:03:59", 2026, 12, 1, 8, 3, 59)]
    [InlineData("2026-12-01 17:30", 2026, 12, 1, 17, 30, 0)]
    [InlineData("2026-12-01T17:30:15", 2026, 12, 1, 17, 30, 15)]
    [InlineData("  01/12/2026   08:03 ", 2026, 12, 1, 8, 3, 0)]
    [InlineData("46357.335416666669", 2026, 12, 1, 8, 3, 0)] // ô ngày giờ của Excel chưa định dạng
    public void DateTimeCell_AcceptsTheTemplateFormats_AndExcelSerials(string text, int y, int mo, int d, int h, int mi, int s)
    {
        TaImportDateTime.TryParse(text, out var time).Should().BeTrue();
        time.Should().Be(new DateTime(y, mo, d, h, mi, s));
        time.Kind.Should().Be(DateTimeKind.Unspecified, "giờ địa phương, không gắn múi giờ");
    }
}
