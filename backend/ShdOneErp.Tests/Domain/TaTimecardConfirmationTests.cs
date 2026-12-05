using FluentAssertions;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Ta;
using Xunit;

namespace ShdOneErp.Tests.Domain;

/// <summary>
/// T34 — xác nhận công của một nhân viên trong một kỳ (TA_CORE_SPEC_V1 §5.1, TA-DEC-07): chờ → xác nhận / khiếu nại ngày cụ thể;
/// quá hạn → tự xác nhận; HR xử lý khiếu nại. Mỗi bước chỉ đi từ đúng trạng thái trước nó.
/// </summary>
public class TaTimecardConfirmationTests
{
    private static readonly Guid Period = Guid.NewGuid();
    private static readonly Guid Employee = Guid.NewGuid();
    private static readonly DateOnly From = new(2099, 3, 1);
    private static readonly DateOnly To = new(2099, 3, 31);
    private static readonly DateTime Now = new(2099, 4, 2, 3, 0, 0, DateTimeKind.Utc);

    private static TaTimecardConfirmation NewRow() => new(Period, Employee);

    [Fact]
    public void New_IsPending_WithNoResponse()
    {
        var row = NewRow();

        row.Status.Should().Be(TaConfirmationStatuses.Pending);
        row.PeriodId.Should().Be(Period);
        row.EmployeeId.Should().Be(Employee);
        row.RespondedAtUtc.Should().BeNull();
        row.DisputedDates.Should().BeEmpty();
    }

    [Fact]
    public void Confirm_FromPending_StampsTheResponse()
    {
        var row = NewRow();

        row.Confirm(Now);

        row.Status.Should().Be(TaConfirmationStatuses.Confirmed);
        row.RespondedAtUtc.Should().Be(Now);
    }

    [Fact]
    public void Dispute_KeepsTheDistinctSortedDates_AndTheComment()
    {
        var row = NewRow();

        row.Dispute(new[] { new DateOnly(2099, 3, 9), new DateOnly(2099, 3, 2), new DateOnly(2099, 3, 9) }, "  Thiếu log chiều ", From, To, Now);

        row.Status.Should().Be(TaConfirmationStatuses.Disputed);
        row.DisputedDates.Should().Equal(new DateOnly(2099, 3, 2), new DateOnly(2099, 3, 9));
        row.DisputedDatesJson.Should().Be("[\"2099-03-02\",\"2099-03-09\"]");
        row.Comment.Should().Be("Thiếu log chiều");
        row.RespondedAtUtc.Should().Be(Now);
    }

    [Fact]
    public void Dispute_NeedsAtLeastOneDate_AComment_AndDatesInsideThePeriod()
    {
        var act = () => NewRow().Dispute(Array.Empty<DateOnly>(), "x", From, To, Now);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_CONFIRMATION_DATES_REQUIRED");

        act = () => NewRow().Dispute(new[] { new DateOnly(2099, 3, 2) }, "  ", From, To, Now);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_CONFIRMATION_COMMENT_REQUIRED");

        act = () => NewRow().Dispute(new[] { new DateOnly(2099, 4, 1) }, "x", From, To, Now);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_CONFIRMATION_DATE_OUTSIDE_PERIOD");

        act = () => NewRow().Dispute(new[] { new DateOnly(2099, 3, 2) }, new string('x', TaTimecardConfirmation.CommentMaxLength + 1), From, To, Now);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_CONFIRMATION_COMMENT_TOO_LONG");
    }

    [Theory]
    [InlineData(TaConfirmationStatuses.Confirmed)]
    [InlineData(TaConfirmationStatuses.Disputed)]
    [InlineData(TaConfirmationStatuses.AutoConfirmed)]
    [InlineData(TaConfirmationStatuses.Resolved)]
    public void AnAnswer_IsGivenOnce_OnlyFromPending(string status)
    {
        var row = RowIn(status);

        var confirm = () => row.Confirm(Now);
        var dispute = () => row.Dispute(new[] { From }, "x", From, To, Now);

        confirm.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_CONFIRMATION_ALREADY_ANSWERED");
        dispute.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_CONFIRMATION_ALREADY_ANSWERED");
    }

    [Fact]
    public void AutoConfirm_TurnsOnlyAPendingRow_AndSaysWhetherItDid()
    {
        var pending = NewRow();
        var confirmed = RowIn(TaConfirmationStatuses.Confirmed);
        var disputed = RowIn(TaConfirmationStatuses.Disputed);

        pending.AutoConfirm(Now).Should().BeTrue();
        confirmed.AutoConfirm(Now.AddDays(1)).Should().BeFalse();
        disputed.AutoConfirm(Now.AddDays(1)).Should().BeFalse();

        pending.Status.Should().Be(TaConfirmationStatuses.AutoConfirmed);
        pending.RespondedAtUtc.Should().Be(Now);
        pending.AutoConfirm(Now.AddDays(1)).Should().BeFalse("tự xác nhận chỉ xảy ra một lần");
        pending.RespondedAtUtc.Should().Be(Now);
        confirmed.Status.Should().Be(TaConfirmationStatuses.Confirmed);
        disputed.Status.Should().Be(TaConfirmationStatuses.Disputed);
    }

    [Fact]
    public void Resolve_OnlyADispute_WithANote_StampsWhoAndWhen()
    {
        var hr = Guid.NewGuid();
        var row = RowIn(TaConfirmationStatuses.Disputed);

        var noNote = () => row.Resolve(" ", hr, Now);
        noNote.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_CONFIRMATION_RESOLUTION_REQUIRED");

        row.Resolve(" Đã bổ sung log ", hr, Now);

        row.Status.Should().Be(TaConfirmationStatuses.Resolved);
        row.ResolutionNote.Should().Be("Đã bổ sung log");
        row.ResolvedByUserId.Should().Be(hr);
        row.ResolvedAtUtc.Should().Be(Now);
        row.DisputedDates.Should().Equal(From);

        var again = () => row.Resolve("x", hr, Now);
        again.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_CONFIRMATION_NOT_DISPUTED");
        var pending = () => NewRow().Resolve("x", hr, Now);
        pending.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_CONFIRMATION_NOT_DISPUTED");
    }

    private static TaTimecardConfirmation RowIn(string status)
    {
        var row = NewRow();
        switch (status)
        {
            case TaConfirmationStatuses.Confirmed: row.Confirm(Now); break;
            case TaConfirmationStatuses.AutoConfirmed: row.AutoConfirm(Now); break;
            case TaConfirmationStatuses.Disputed: row.Dispute(new[] { From }, "Sai", From, To, Now); break;
            case TaConfirmationStatuses.Resolved:
                row.Dispute(new[] { From }, "Sai", From, To, Now);
                row.Resolve("Đã sửa", Guid.NewGuid(), Now);
                break;
        }
        row.Status.Should().Be(status);
        return row;
    }
}
