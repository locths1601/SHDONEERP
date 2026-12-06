using FluentAssertions;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Validators;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>Roster tổng hợp, Task 4 — luật đầu vào của hai endpoint đọc mới (đơn trên trang, tổng hợp theo ngày).</summary>
public class TaRosterOverlayValidatorTests
{
    private static readonly DateTime From = new(2099, 3, 2);

    private static List<Guid> Ids(int count) => Enumerable.Range(0, count).Select(_ => Guid.NewGuid()).ToList();

    private static TaRosterRequestsQuery Requests(List<Guid>? ids = null, int days = 7) => new()
    {
        EmployeeIds = ids ?? Ids(1), FromDate = From, ToDate = From.AddDays(days - 1)
    };

    private static TaRosterSummaryQuery Summary(int days = 7, string? search = null) => new()
    {
        FromDate = From, ToDate = From.AddDays(days - 1), SearchTerm = search
    };

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(100, true)]
    [InlineData(101, false)]
    public void Requests_RequireOneTo100EmployeeIds(int count, bool valid)
        => new TaRosterRequestsQueryValidator().Validate(Requests(Ids(count))).IsValid.Should().Be(valid);

    [Fact]
    public void Requests_EmployeeIdsMissing_IsInvalid()
        => new TaRosterRequestsQueryValidator().Validate(new TaRosterRequestsQuery { FromDate = From, ToDate = From }).IsValid.Should().BeFalse();

    [Theory]
    [InlineData(31, true)]
    [InlineData(32, false)]
    public void Requests_AtMost31Days(int days, bool valid)
        => new TaRosterRequestsQueryValidator().Validate(Requests(days: days)).IsValid.Should().Be(valid);

    [Fact]
    public void Requests_DatesRequired_AndToNotBeforeFrom()
    {
        var validator = new TaRosterRequestsQueryValidator();

        validator.Validate(new TaRosterRequestsQuery { EmployeeIds = Ids(1) }).IsValid.Should().BeFalse("thiếu ngày");
        validator.Validate(new TaRosterRequestsQuery { EmployeeIds = Ids(1), FromDate = From, ToDate = From.AddDays(-1) }).IsValid.Should().BeFalse();
        validator.Validate(new TaRosterRequestsQuery { EmployeeIds = Ids(1), FromDate = From, ToDate = From }).IsValid.Should().BeTrue();
    }

    [Theory]
    [InlineData(31, true)]
    [InlineData(32, false)]
    public void Summary_SameRulesAsRoster(int days, bool valid)
    {
        new TaRosterSummaryQueryValidator().Validate(Summary(days)).IsValid.Should().Be(valid);
        new TaRosterQueryValidator().Validate(new TaRosterQuery { FromDate = From, ToDate = From.AddDays(days - 1) }).IsValid.Should().Be(valid);
    }

    [Fact]
    public void Summary_SearchTermAtMost100Chars_AndEmployeeIdsOptionalUpTo100()
    {
        var validator = new TaRosterSummaryQueryValidator();

        validator.Validate(Summary(search: new string('a', 100))).IsValid.Should().BeTrue();
        validator.Validate(Summary(search: new string('a', 101))).IsValid.Should().BeFalse();
        validator.Validate(new TaRosterSummaryQuery { FromDate = From, ToDate = From, EmployeeIds = Ids(101) }).IsValid.Should().BeFalse();
        validator.Validate(new TaRosterSummaryQuery { FromDate = From, ToDate = From, EmployeeIds = Ids(100) }).IsValid.Should().BeTrue();
        validator.Validate(new TaRosterSummaryQuery()).IsValid.Should().BeFalse("thiếu ngày");
    }
}
