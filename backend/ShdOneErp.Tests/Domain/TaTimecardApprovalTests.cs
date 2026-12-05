using FluentAssertions;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Ta;
using Xunit;

namespace ShdOneErp.Tests.Domain;

/// <summary>T35 — đối tượng duyệt bảng công của một đơn vị trong một kỳ: duyệt nhiều bước, từ chối, quay về chờ duyệt khi dữ liệu đổi.</summary>
public class TaTimecardApprovalTests
{
    private static readonly DateTime Now = new(2099, 4, 2, 3, 0, 0, DateTimeKind.Utc);

    private static TaTimecardApproval NewApproval()
    {
        var approval = new TaTimecardApproval(Guid.NewGuid(), Guid.NewGuid());
        approval.AttachWorkflow(Guid.NewGuid(), "PendingApproval");
        return approval;
    }

    [Fact]
    public void ANewApproval_IsPendingAtTheFirstStep_WithNoReset()
    {
        var approval = NewApproval();

        approval.Status.Should().Be(TaTimecardApprovalStatuses.Pending);
        approval.CurrentStep.Should().Be("PendingApproval");
        approval.ResetCount.Should().Be(0);
        approval.IsOpenForDecision.Should().BeTrue();
    }

    [Fact]
    public void AnIntermediateStep_IsInProgress_AndTheLastStep_IsApproved()
    {
        var approval = NewApproval();

        approval.MoveToStep("PendingBlockHead", "Phòng đã soát");
        approval.Status.Should().Be(TaTimecardApprovalStatuses.InProgress);
        approval.CurrentStep.Should().Be("PendingBlockHead");
        approval.IsOpenForDecision.Should().BeTrue();

        approval.Approve("Approved", null, Now);
        approval.Status.Should().Be(TaTimecardApprovalStatuses.Approved);
        approval.ApprovedAtUtc.Should().Be(Now);
        approval.IsOpenForDecision.Should().BeFalse();
    }

    [Fact]
    public void Reject_RequiresAComment()
    {
        var approval = NewApproval();

        var act = () => approval.Reject("Rejected", "  ");

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("COMMENT_REQUIRED");
        approval.Reject("Rejected", "Thiếu công ngày 12");
        approval.Status.Should().Be(TaTimecardApprovalStatuses.Rejected);
        approval.Comment.Should().Be("Thiếu công ngày 12");
    }

    [Fact]
    public void ADecisionOnAClosedApproval_IsRefused()
    {
        var approval = NewApproval();
        approval.Approve("Approved", null, Now);

        var act = () => approval.Reject("Rejected", "đổi ý");

        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("TA_UNIT_APPROVAL_NOT_PENDING");
    }

    [Theory]
    [InlineData("approved")]
    [InlineData("in-progress")]
    [InlineData("rejected")]
    public void Reset_SendsADecidedOrPartlyApprovedUnitBackToTheFirstStep_AndCountsIt(string from)
    {
        var approval = NewApproval();
        switch (from)
        {
            case "approved": approval.Approve("Approved", "ok", Now); break;
            case "in-progress": approval.MoveToStep("PendingBlockHead", null); break;
            default: approval.Reject("Rejected", "sai"); break;
        }

        approval.ResetToPending("PendingApproval").Should().BeTrue();

        approval.Status.Should().Be(TaTimecardApprovalStatuses.Pending);
        approval.CurrentStep.Should().Be("PendingApproval");
        approval.ApprovedAtUtc.Should().BeNull();
        approval.Comment.Should().BeNull();
        approval.ResetCount.Should().Be(1);
    }

    [Fact]
    public void Reset_OfAnApprovalStillAtTheFirstStep_ChangesNothing()
    {
        var approval = NewApproval();

        approval.ResetToPending("PendingApproval").Should().BeFalse();

        approval.ResetCount.Should().Be(0);
    }
}
