using FluentAssertions;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.WorkTasks;
using Xunit;

namespace ShdOneErp.Tests.Domain;

/// <summary>Kiểm thử domain module công việc — docs/task/TASK_MODULE_BUSINESS_ANALYSIS_V1.md.</summary>
public class WorkTaskDomainTests
{
    private static readonly Guid Assignee = Guid.NewGuid();
    private static readonly Guid Reviewer = Guid.NewGuid();
    private static readonly Guid Approver = Guid.NewGuid();
    private static readonly DateOnly Today = new(2026, 11, 16); // Thứ 2

    private static WorkTask NewTask(bool review = false, bool approval = false)
    {
        var t = new WorkTask("TSK-TEST-1", "Gọi lại học viên", Assignee, Today, Assignee);
        t.UpdateDetails("Gọi lại học viên", null, WorkTaskPriority.Normal, WorkTaskSession.Morning,
            Today, Today.AddDays(2), null, null, null, null, Assignee);
        t.SetReviewFlow(review, review ? Reviewer : null, approval, approval ? Approver : null, Assignee);
        return t;
    }

    // ---------------------------------------------------------------- vòng đời

    [Fact]
    public void Submit_without_review_or_approval_completes_task()
    {
        var t = NewTask();
        t.Start(Assignee);
        t.Submit("Đã gọi, học viên đồng ý nộp hồ sơ", Today, Assignee);

        t.Status.Should().Be(WorkTaskStatus.Done);
        t.ProgressPercent.Should().Be(100);
        t.CompletedDate.Should().Be(Today);
    }

    [Fact]
    public void Full_flow_review_then_approval_reaches_done()
    {
        var t = NewTask(review: true, approval: true);
        t.Submit("Kết quả", Today, Assignee);
        t.Status.Should().Be(WorkTaskStatus.InReview);

        t.Review(true, "OK", Today, Reviewer);
        t.Status.Should().Be(WorkTaskStatus.PendingApproval);

        t.Approve(true, null, Today, Approver);
        t.Status.Should().Be(WorkTaskStatus.Done);
        t.Histories.Select(h => h.Action).Should().ContainInOrder(
            WorkTaskHistoryAction.Created, WorkTaskHistoryAction.Submitted, WorkTaskHistoryAction.ReviewPassed, WorkTaskHistoryAction.Approved);
    }

    [Fact]
    public void Review_return_requires_reason_and_increments_return_count()
    {
        var t = NewTask(review: true);
        t.Submit("Kết quả", Today, Assignee);

        var act = () => t.Review(false, "  ", Today, Reviewer);
        act.Should().Throw<BusinessRuleViolationException>();

        t.Review(false, "Thiếu bản scan hộ chiếu", Today, Reviewer);
        t.Status.Should().Be(WorkTaskStatus.InProgress);
        t.ReturnCount.Should().Be(1);
        t.LastReviewNote.Should().Be("Thiếu bản scan hộ chiếu");
    }

    [Fact]
    public void Approval_reject_sends_back_to_in_progress()
    {
        var t = NewTask(approval: true);
        t.Submit("Kết quả", Today, Assignee);
        t.Status.Should().Be(WorkTaskStatus.PendingApproval);

        t.Approve(false, "Số liệu chưa khớp", Today, Approver);
        t.Status.Should().Be(WorkTaskStatus.InProgress);
        t.ReturnCount.Should().Be(1);
    }

    [Fact]
    public void Block_requires_reason_and_unblock_resumes()
    {
        var t = NewTask();
        var act = () => t.Block("", Assignee);
        act.Should().Throw<BusinessRuleViolationException>();

        t.Block("Chờ trường phản hồi", Assignee);
        t.Status.Should().Be(WorkTaskStatus.Blocked);
        t.BlockedReason.Should().Be("Chờ trường phản hồi");

        t.Unblock(null, Assignee);
        t.Status.Should().Be(WorkTaskStatus.InProgress);
        t.BlockedReason.Should().BeNull();
    }

    [Fact]
    public void Closed_task_cannot_be_edited_or_cancelled()
    {
        var t = NewTask();
        t.Submit("Xong", Today, Assignee);

        var edit = () => t.UpdateDetails("X", null, WorkTaskPriority.Low, WorkTaskSession.AllDay, Today, null, null, null, null, null, Assignee);
        edit.Should().Throw<BusinessRuleViolationException>();
        var cancel = () => t.Cancel("lý do", Assignee);
        cancel.Should().Throw<BusinessRuleViolationException>();
    }

    [Fact]
    public void Reopen_done_task_returns_to_in_progress()
    {
        var t = NewTask();
        t.Submit("Xong", Today, Assignee);
        t.Reopen("Học viên đổi trường", Approver);

        t.Status.Should().Be(WorkTaskStatus.InProgress);
        t.CompletedDate.Should().BeNull();
    }

    [Fact]
    public void Cannot_set_self_as_reviewer_or_approver()
    {
        var t = NewTask();
        var act = () => t.SetReviewFlow(true, Assignee, false, null, Assignee);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("SELF_REVIEW_NOT_ALLOWED");
    }

    [Fact]
    public void Due_date_before_planned_date_is_rejected()
    {
        var t = NewTask();
        var act = () => t.UpdateDetails("X", null, WorkTaskPriority.Normal, WorkTaskSession.AllDay, Today, Today.AddDays(-1), null, null, null, null, Assignee);
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be("INVALID_DUE_DATE");
    }

    [Fact]
    public void Overdue_is_computed_from_due_date_and_open_status()
    {
        var t = NewTask(); // hạn Today+2
        t.IsOverdue(Today.AddDays(2)).Should().BeFalse();
        t.IsOverdue(Today.AddDays(3)).Should().BeTrue();
        t.Submit("Xong", Today, Assignee);
        t.IsOverdue(Today.AddDays(3)).Should().BeFalse();
    }

    [Fact]
    public void Delete_only_allowed_for_todo_or_cancelled()
    {
        var t = NewTask();
        t.Start(Assignee);
        var act = () => t.SoftDelete(Assignee);
        act.Should().Throw<BusinessRuleViolationException>();

        t.Cancel("Trùng việc", Assignee);
        t.SoftDelete(Assignee);
        t.IsDeleted.Should().BeTrue();
    }

    // ---------------------------------------------------------------- nhật ký

    [Fact]
    public void Work_log_starts_todo_task_and_caps_progress_below_100()
    {
        var t = NewTask();
        t.AddWorkLog(Today, 2, 100, "Đã gọi 5 học viên", "Không liên lạc được 2 người", "Gọi lại chiều mai", Today, 7, Assignee);

        t.Status.Should().Be(WorkTaskStatus.InProgress);
        t.ProgressPercent.Should().Be(99);
        t.WorkLogs.Should().ContainSingle(l => l.Difficulty == "Không liên lạc được 2 người");
    }

    [Theory]
    [InlineData(1, 2)]   // ngày tương lai
    [InlineData(-8, 2)]  // quá hạn ghi bù 7 ngày
    [InlineData(0, 25)]  // > 24h
    public void Work_log_validation(int dayOffset, double hours)
    {
        var t = NewTask();
        var act = () => t.AddWorkLog(Today.AddDays(dayOffset), (decimal)hours, null, "Nội dung", null, null, Today, 7, Assignee);
        act.Should().Throw<BusinessRuleViolationException>();
    }

    // ---------------------------------------------------------------- đầu mối

    [Fact]
    public void Only_one_primary_contact_allowed()
    {
        var t = NewTask();
        var inputs = new List<WorkTaskRelationInput>
        {
            new(WorkTaskRelationRole.PrimaryContact, "STUDENT", Guid.NewGuid(), "Nguyễn Văn A", null, null),
            new(WorkTaskRelationRole.PrimaryContact, "PARTNER", Guid.NewGuid(), "Trường ABC", null, null)
        };
        var act = () => t.ReplaceRelations(inputs, Assignee);
        act.Should().Throw<BusinessRuleViolationException>();
    }

    [Fact]
    public void Replace_relations_keeps_order_and_normalizes_type()
    {
        var t = NewTask();
        t.ReplaceRelations(new List<WorkTaskRelationInput>
        {
            new(WorkTaskRelationRole.PrimaryContact, "student", Guid.NewGuid(), "Nguyễn Văn A", "STU-01", null),
            new(WorkTaskRelationRole.SecondaryContact, "ORG_UNIT", Guid.NewGuid(), "Phòng Hồ sơ", null, null),
            new(WorkTaskRelationRole.Related, "PROJECT", null, "Dự án Hàn Quốc 2027", "PRJ-KR27", null)
        }, Assignee);

        t.Relations.Should().HaveCount(3);
        t.Relations.First().EntityType.Should().Be("STUDENT");
        t.Relations.Select(r => r.DisplayOrder).Should().BeInAscendingOrder();
    }

    // ---------------------------------------------------------------- định kỳ

    private static WorkTaskRecurrence NewRecurrence(string freq, IReadOnlyCollection<string> sessions,
        int[]? dow = null, int[]? dom = null, bool workingDaysOnly = false, DateOnly? start = null, DateOnly? end = null)
    {
        var r = new WorkTaskRecurrence(Assignee, Assignee);
        r.Update("Kiểm tra inbox", null, WorkTaskPriority.Normal, null, null, Assignee, null, null, Assignee);
        r.SetSchedule(freq, sessions, dow, dom, workingDaysOnly, start ?? new DateOnly(2026, 11, 1), end, 7, Assignee);
        return r;
    }

    [Fact]
    public void Daily_morning_and_afternoon_generates_two_per_day()
    {
        var r = NewRecurrence(RecurrenceFrequency.Daily, new[] { WorkTaskSession.Afternoon, WorkTaskSession.Morning });
        var occ = r.GetOccurrences(Today, Today.AddDays(2));

        occ.Should().HaveCount(6);
        occ.Take(2).Select(o => o.Session).Should().Equal(WorkTaskSession.Morning, WorkTaskSession.Afternoon);
    }

    [Fact]
    public void Daily_working_days_only_skips_weekend()
    {
        var r = NewRecurrence(RecurrenceFrequency.Daily, new[] { WorkTaskSession.AllDay }, workingDaysOnly: true);
        var occ = r.GetOccurrences(Today, Today.AddDays(6)); // T2..CN

        occ.Should().HaveCount(5);
        occ.Should().OnlyContain(o => o.Date.DayOfWeek != DayOfWeek.Saturday && o.Date.DayOfWeek != DayOfWeek.Sunday);
    }

    [Fact]
    public void Weekly_selected_days_of_week()
    {
        // Thứ 2, 4, 6
        var r = NewRecurrence(RecurrenceFrequency.Weekly, new[] { WorkTaskSession.Morning }, dow: new[] { 1, 3, 5 });
        var occ = r.GetOccurrences(Today, Today.AddDays(13));

        occ.Should().HaveCount(6);
        occ.Select(o => o.Date.DayOfWeek).Distinct().Should().BeEquivalentTo(new[] { DayOfWeek.Monday, DayOfWeek.Wednesday, DayOfWeek.Friday });
    }

    [Fact]
    public void Weekly_sunday_is_seven()
    {
        var r = NewRecurrence(RecurrenceFrequency.Weekly, new[] { WorkTaskSession.AllDay }, dow: new[] { 7 });
        var occ = r.GetOccurrences(Today, Today.AddDays(6));
        occ.Should().ContainSingle().Which.Date.DayOfWeek.Should().Be(DayOfWeek.Sunday);
    }

    [Fact]
    public void Monthly_days_and_last_day_of_month()
    {
        // ngày 5, 31 và ngày cuối tháng — tháng 2/2027 không có 31 (R-REC-03) nhưng có "cuối tháng" = 28
        var r = NewRecurrence(RecurrenceFrequency.Monthly, new[] { WorkTaskSession.AllDay }, dom: new[] { 5, 31, -1 });
        var occ = r.GetOccurrences(new DateOnly(2027, 2, 1), new DateOnly(2027, 3, 31));

        occ.Select(o => o.Date).Should().Equal(
            new DateOnly(2027, 2, 5), new DateOnly(2027, 2, 28),
            new DateOnly(2027, 3, 5), new DateOnly(2027, 3, 31)); // 31/3 vừa là ngày 31 vừa là cuối tháng → 1 lần
    }

    [Fact]
    public void Occurrences_respect_start_and_end_date()
    {
        var r = NewRecurrence(RecurrenceFrequency.Daily, new[] { WorkTaskSession.AllDay },
            start: Today.AddDays(2), end: Today.AddDays(4));
        var occ = r.GetOccurrences(Today, Today.AddDays(10));
        occ.Select(o => o.Date).Should().Equal(Today.AddDays(2), Today.AddDays(3), Today.AddDays(4));
    }

    [Theory]
    [InlineData(RecurrenceFrequency.Weekly)]
    [InlineData(RecurrenceFrequency.Monthly)]
    public void Weekly_or_monthly_require_days(string freq)
    {
        var r = new WorkTaskRecurrence(Assignee, Assignee);
        var act = () => r.SetSchedule(freq, new[] { WorkTaskSession.AllDay }, null, null, false, Today, null, 7, Assignee);
        act.Should().Throw<BusinessRuleViolationException>();
    }

    [Fact]
    public void AllDay_cannot_be_combined_with_morning()
    {
        var r = new WorkTaskRecurrence(Assignee, Assignee);
        var act = () => r.SetSchedule(RecurrenceFrequency.Daily, new[] { WorkTaskSession.AllDay, WorkTaskSession.Morning }, null, null, false, Today, null, 7, Assignee);
        act.Should().Throw<BusinessRuleViolationException>();
    }

    // ---------------------------------------------------------------- giải quy tắc rà soát/duyệt

    private static WorkTaskReviewRule Rule(string target, Guid? userId, Guid? orgUnitId, string reviewMode, Guid? reviewer,
        string approvalMode, Guid? approver, string? minPriority = null, Guid? legalEntityId = null)
    {
        var r = new WorkTaskReviewRule(null);
        r.Update("Rule", target, userId, orgUnitId, legalEntityId, reviewMode, reviewer, approvalMode, approver, minPriority, true, null, null);
        return r;
    }

    [Fact]
    public void Resolver_prefers_user_over_orgunit_over_default()
    {
        var org = Guid.NewGuid();
        var specific = Guid.NewGuid();
        var rules = new[]
        {
            Rule(ReviewRuleTargetType.Default, null, null, ReviewerMode.None, null, ReviewerMode.DirectManager, null),
            Rule(ReviewRuleTargetType.OrgUnit, null, org, ReviewerMode.SpecificUser, Reviewer, ReviewerMode.None, null),
            Rule(ReviewRuleTargetType.User, Assignee, null, ReviewerMode.SpecificUser, specific, ReviewerMode.None, null)
        };

        var flow = ReviewRuleResolver.Resolve(rules, Assignee, org, null, WorkTaskPriority.Normal, Approver);
        flow.ReviewerUserId.Should().Be(specific);
        flow.RequiresApproval.Should().BeFalse();

        var other = ReviewRuleResolver.Resolve(rules, Guid.NewGuid(), org, null, WorkTaskPriority.Normal, Approver);
        other.ReviewerUserId.Should().Be(Reviewer);

        var fallback = ReviewRuleResolver.Resolve(rules, Guid.NewGuid(), Guid.NewGuid(), null, WorkTaskPriority.Normal, Approver);
        fallback.RequiresReview.Should().BeFalse();
        fallback.ApproverUserId.Should().Be(Approver);
    }

    [Fact]
    public void Resolver_skips_self_and_missing_manager_with_notes()
    {
        var rules = new[] { Rule(ReviewRuleTargetType.Default, null, null, ReviewerMode.SpecificUser, Assignee, ReviewerMode.DirectManager, null) };
        var flow = ReviewRuleResolver.Resolve(rules, Assignee, null, null, WorkTaskPriority.Normal, null);

        flow.RequiresReview.Should().BeFalse();
        flow.RequiresApproval.Should().BeFalse();
        flow.Notes.Should().HaveCount(2);
    }

    [Fact]
    public void Resolver_min_priority_applies_only_to_higher_priority()
    {
        var rules = new[] { Rule(ReviewRuleTargetType.Default, null, null, ReviewerMode.None, null, ReviewerMode.SpecificUser, Approver, WorkTaskPriority.High) };

        ReviewRuleResolver.Resolve(rules, Assignee, null, null, WorkTaskPriority.Normal, null).RequiresApproval.Should().BeFalse();
        ReviewRuleResolver.Resolve(rules, Assignee, null, null, WorkTaskPriority.Urgent, null).ApproverUserId.Should().Be(Approver);
    }

    [Fact]
    public void Resolver_ignores_rules_of_other_legal_entity()
    {
        var le = Guid.NewGuid();
        var rules = new[] { Rule(ReviewRuleTargetType.Default, null, null, ReviewerMode.SpecificUser, Reviewer, ReviewerMode.None, null, legalEntityId: le) };

        ReviewRuleResolver.Resolve(rules, Assignee, null, Guid.NewGuid(), WorkTaskPriority.Normal, null).RequiresReview.Should().BeFalse();
        ReviewRuleResolver.Resolve(rules, Assignee, null, le, WorkTaskPriority.Normal, null).RequiresReview.Should().BeTrue();
    }
}
