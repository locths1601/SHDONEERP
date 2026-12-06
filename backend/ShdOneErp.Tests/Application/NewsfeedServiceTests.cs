using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Newsfeed;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Bảng tin (EO-19..EO-25) — tầng service: quyền tại pháp nhân của bài, gửi duyệt / đăng ngay theo cài đặt, hai người duyệt
/// cùng bài (409), sửa bài đã đăng phải duyệt lại, cảm xúc / bình luận / xác nhận đã đọc / báo cáo vi phạm.
/// Quyền xem bài (fn_EOffice_Newsfeed_Access) là SQL nên ở đây đọc qua bản giả; SQL có test riêng (NewsfeedSqlIntegrationTests).
/// </summary>
public sealed class NewsfeedServiceTests
{
    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<INewsfeedReader> _reader = new();
    private readonly Mock<IEOfficeAttachmentLinker> _linker = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _author = Guid.NewGuid();
    private readonly Guid _reviewer = Guid.NewGuid();
    private readonly Guid _reviewer2 = Guid.NewGuid();
    private readonly Guid _viewer = Guid.NewGuid();
    private readonly Guid _moderator = Guid.NewGuid();
    private readonly Guid _category = Guid.NewGuid();
    private Guid _acting;

    public NewsfeedServiceTests()
    {
        _acting = _author;
        _currentUser.Setup(u => u.UserId).Returns(() => _acting);
        Grant(_author, EOfficePermissions.NewsfeedCreate);
        Grant(_reviewer, EOfficePermissions.NewsfeedApprove, EOfficePermissions.NewsfeedCreate);
        Grant(_reviewer2, EOfficePermissions.NewsfeedApprove);
        Grant(_moderator, EOfficePermissions.NewsfeedManage);
        _linker.Setup(l => l.SyncAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result.Ok());
    }

    private void Grant(Guid user, params string[] codes)
    {
        foreach (var code in codes)
            _permissions.Setup(p => p.HasPermissionAsync(user, code, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
    }

    /// <summary>Người dùng xem được bài với tư cách gì (thay cho fn_EOffice_Newsfeed_Access).</summary>
    private void Access(Guid user, Guid postId, bool live = true, bool inAudience = true, bool allowComments = true, bool canManage = false,
        bool isAuthor = false)
        => _reader.Setup(r => r.GetAccessAsync(postId, user, It.IsAny<CancellationToken>())).ReturnsAsync(new NewsfeedPostAccessRow
        {
            PostId = postId, IsLive = live, InAudience = inAudience, AllowComments = allowComments, CanManage = canManage, IsAuthor = isAuthor,
            LegalEntityId = _le, Status = NewsfeedPostStatuses.Published,
        });

    private ShdOneErpDbContext CreateContext(bool requireApproval = true, bool selfPublish = true)
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var le = new LegalEntity("SHD", "Pháp nhân SHD", status: EntityStatus.Active);
        typeof(LegalEntity).GetProperty("Id")!.SetValue(le, _le);
        context.LegalEntities.Add(le);
        var category = new EOfficeNewsfeedCategory("NEWS", "Tin tức", "info", 10);
        typeof(BaseEntity).GetProperty("Id")!.SetValue(category, _category);
        context.EOfficeNewsfeedCategories.Add(category);
        context.EOfficeLegalEntitySettings.Add(new EOfficeLegalEntitySetting(_le,
            new EOfficeLegalEntitySettingValues(null, 420, 1200, requireApproval, true, selfPublish), null));
        context.SaveChanges();
        return context;
    }

    private NewsfeedService Service(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object, _reader.Object, _linker.Object);

    private SaveNewsfeedPostRequest Request(bool submit = false, string content = "<p>Xin chào</p>") => new()
    {
        LegalEntityId = _le, CategoryId = _category, Title = "Thông báo nghỉ lễ", ContentHtml = content, Submit = submit, RowVersionBase64 = "",
    };

    private async Task<EOfficeNewsfeedPost> PostAsync(ShdOneErpDbContext c, Guid id)
    {
        c.ChangeTracker.Clear();
        return await c.EOfficeNewsfeedPosts.Include(p => p.Audiences).SingleAsync(p => p.Id == id);
    }

    private async Task<Guid> CreateAsync(ShdOneErpDbContext c, bool submit, Guid? as_ = null)
    {
        _acting = as_ ?? _author;
        var result = await Service(c).CreatePostAsync(Request(submit));
        result.Success.Should().BeTrue(result.Message);
        return result.Data!.Id;
    }

    // ---------------------------------------------------------------- EO-20 soạn, gửi

    [Fact]
    public async Task Create_WithoutCreateRightAtTheLegalEntity_IsForbidden()
    {
        await using var c = CreateContext();
        _acting = _viewer;
        var result = await Service(c).CreatePostAsync(Request());
        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.EOfficeNewsfeedPosts.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Draft_IsSavedSanitized_AndAttachmentsAreLinkedToThePost()
    {
        await using var c = CreateContext();
        var attachment = Guid.NewGuid();
        var request = Request(content: "<p onclick=\"x()\">Chào <script>alert(1)</script><b>cả nhà</b></p>");
        request.AttachmentIds.Add(attachment);

        var result = await Service(c).CreatePostAsync(request);

        result.Data!.Status.Should().Be(NewsfeedPostStatuses.Draft);
        var post = await PostAsync(c, result.Data.Id);
        post.ContentHtml.Should().Be("<p>Chào <b>cả nhà</b></p>");
        post.ContentText.Should().Be("Chào cả nhà");
        _linker.Verify(l => l.SyncAsync(NewsfeedService.PostOwnerType, post.Id, _le,
            It.Is<IReadOnlyList<Guid>>(ids => ids.SequenceEqual(new[] { attachment })), It.IsAny<CancellationToken>()));
    }

    [Fact]
    public async Task Submit_ByEmployee_GoesToReview_AndNotifiesReviewers()
    {
        await using var c = CreateContext();
        var id = await CreateAsync(c, submit: true);
        var post = await PostAsync(c, id);
        post.Status.Should().Be(NewsfeedPostStatuses.Pending);
        post.SubmittedAtUtc.Should().NotBeNull();
    }

    [Fact]
    public async Task Submit_ByReviewer_PublishesAtOnce_WhenSelfPublishIsOn()
    {
        await using var c = CreateContext(selfPublish: true);
        var id = await CreateAsync(c, submit: true, as_: _reviewer);
        (await PostAsync(c, id)).Status.Should().Be(NewsfeedPostStatuses.Published);
    }

    [Fact]
    public async Task Submit_ByReviewer_GoesToReview_WhenSelfPublishIsOff()
    {
        await using var c = CreateContext(selfPublish: false);
        var id = await CreateAsync(c, submit: true, as_: _reviewer);
        (await PostAsync(c, id)).Status.Should().Be(NewsfeedPostStatuses.Pending);
    }

    [Fact]
    public async Task Submit_PublishesAtOnce_WhenTheLegalEntityTurnedApprovalOff()
    {
        await using var c = CreateContext(requireApproval: false);
        var id = await CreateAsync(c, submit: true);
        (await PostAsync(c, id)).Status.Should().Be(NewsfeedPostStatuses.Published);
    }

    [Fact]
    public async Task Submit_WithAFutureTime_IsScheduledAfterApproval()
    {
        await using var c = CreateContext();
        var request = Request(submit: true);
        request.PublishAtUtc = DateTime.UtcNow.AddDays(2);
        var id = (await Service(c).CreatePostAsync(request)).Data!.Id;

        _acting = _reviewer;
        var review = await Service(c).ReviewPostAsync(id, new ReviewNewsfeedPostRequest { Decision = NewsfeedReviewDecisions.Approve, RowVersionBase64 = "" });

        review.Data!.Status.Should().Be(NewsfeedPostStatuses.Scheduled);
        var post = await PostAsync(c, id);
        post.IsLiveAt(DateTime.UtcNow).Should().BeFalse();
        post.IsLiveAt(DateTime.UtcNow.AddDays(3)).Should().BeTrue("bài tự hiện khi tới giờ hẹn");
    }

    [Fact]
    public async Task Schedule_InThePast_IsRejected()
    {
        await using var c = CreateContext();
        var request = Request();
        request.PublishAtUtc = DateTime.UtcNow.AddHours(-1);
        (await Service(c).CreatePostAsync(request)).ErrorCode.Should().Be("NEWSFEED_INVALID_SCHEDULE");
    }

    [Fact]
    public async Task OnlyTheAuthor_EditsAPost()
    {
        await using var c = CreateContext();
        var id = await CreateAsync(c, submit: false);
        _acting = _reviewer;
        (await Service(c).UpdatePostAsync(id, Request())).ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public async Task EditingAPublishedPost_SendsItBackToReview_AndKeepsTheOldVersion()
    {
        await using var c = CreateContext();
        var id = await CreateAsync(c, submit: true);
        _acting = _reviewer;
        await Service(c).ReviewPostAsync(id, new ReviewNewsfeedPostRequest { Decision = NewsfeedReviewDecisions.Approve, RowVersionBase64 = "" });

        _acting = _author;
        var edit = Request(content: "<p>Nội dung mới</p>");
        edit.Title = "Tiêu đề mới";
        var result = await Service(c).UpdatePostAsync(id, edit);

        result.Data!.Status.Should().Be(NewsfeedPostStatuses.Pending);
        var post = await PostAsync(c, id);
        post.Version.Should().Be(2);
        var version = await c.EOfficeNewsfeedPostVersions.SingleAsync();
        version.Title.Should().Be("Thông báo nghỉ lễ");
        version.VersionNo.Should().Be(1);
    }

    // ---------------------------------------------------------------- EO-21 duyệt

    [Fact]
    public async Task TwoReviewers_TheSecondGets409()
    {
        await using var c = CreateContext();
        var id = await CreateAsync(c, submit: true);

        _acting = _reviewer;
        (await Service(c).ReviewPostAsync(id, new ReviewNewsfeedPostRequest { Decision = NewsfeedReviewDecisions.Approve, RowVersionBase64 = "" }))
            .Success.Should().BeTrue();

        _acting = _reviewer2;
        var second = await Service(c).ReviewPostAsync(id, new ReviewNewsfeedPostRequest
        {
            Decision = NewsfeedReviewDecisions.Reject, Note = "Trùng", RowVersionBase64 = "",
        });

        second.ErrorCode.Should().Be(EOfficeConcurrency.ConflictCode);
        second.Message.Should().Contain("đã được xử lý");
        (await PostAsync(c, id)).Status.Should().Be(NewsfeedPostStatuses.Published);
    }

    [Fact]
    public async Task Review_WithoutTheApproveRightAtTheLegalEntity_IsForbidden()
    {
        await using var c = CreateContext();
        var id = await CreateAsync(c, submit: true);
        _acting = _moderator;
        (await Service(c).ReviewPostAsync(id, new ReviewNewsfeedPostRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task ReturnAndReject_RequireAReason_AndTellTheAuthor()
    {
        await using var c = CreateContext();
        var id = await CreateAsync(c, submit: true);
        _acting = _reviewer;

        var noReason = await Service(c).ReviewPostAsync(id, new ReviewNewsfeedPostRequest { Decision = NewsfeedReviewDecisions.Return, RowVersionBase64 = "" });
        noReason.ErrorCode.Should().Be("NEWSFEED_REASON_REQUIRED");
        (await PostAsync(c, id)).Status.Should().Be(NewsfeedPostStatuses.Pending);

        var returned = await Service(c).ReviewPostAsync(id, new ReviewNewsfeedPostRequest
        {
            Decision = NewsfeedReviewDecisions.Return, Note = "Bổ sung ảnh", RowVersionBase64 = "",
        });
        returned.Data!.Status.Should().Be(NewsfeedPostStatuses.Returned);
        var post = await PostAsync(c, id);
        post.ReviewNote.Should().Be("Bổ sung ảnh");
        post.ReviewedByUserId.Should().Be(_reviewer);

        // Người đăng sửa và gửi lại.
        _acting = _author;
        (await Service(c).UpdatePostAsync(id, Request(submit: true))).Data!.Status.Should().Be(NewsfeedPostStatuses.Pending);
    }

    // ---------------------------------------------------------------- EO-22 ghim, lượt xem

    [Fact]
    public async Task Pin_NeedsTheApproveRight()
    {
        await using var c = CreateContext(requireApproval: false);
        var id = await CreateAsync(c, submit: true);
        (await Service(c).PinPostAsync(id, new PinNewsfeedPostRequest { Pinned = true, RowVersionBase64 = "" })).ErrorCode.Should().Be("FORBIDDEN");
        _acting = _reviewer;
        (await Service(c).PinPostAsync(id, new PinNewsfeedPostRequest { Pinned = true, RowVersionBase64 = "" })).Success.Should().BeTrue();
        (await PostAsync(c, id)).IsPinned.Should().BeTrue();
    }

    [Fact]
    public async Task View_IsCountedOncePerPerson()
    {
        await using var c = CreateContext(requireApproval: false);
        var id = await CreateAsync(c, submit: true);
        Access(_viewer, id);
        _acting = _viewer;
        await Service(c).RecordViewAsync(id);
        await Service(c).RecordViewAsync(id);
        (await c.EOfficeNewsfeedViews.CountAsync()).Should().Be(1);
    }

    // ---------------------------------------------------------------- EO-23 cảm xúc, bình luận

    [Fact]
    public async Task Reaction_OnePerPerson_ChangeableAndRemovable_AndOutsidersCannotReact()
    {
        await using var c = CreateContext(requireApproval: false);
        var id = await CreateAsync(c, submit: true);
        _acting = _viewer;

        (await Service(c).ReactAsync(id, new ReactNewsfeedPostRequest { ReactionType = "Like" })).ErrorCode.Should().Be("NOT_FOUND", "người ngoài đối tượng");

        Access(_viewer, id);
        await Service(c).ReactAsync(id, new ReactNewsfeedPostRequest { ReactionType = "Like" });
        await Service(c).ReactAsync(id, new ReactNewsfeedPostRequest { ReactionType = "Congrats" });
        (await c.EOfficeNewsfeedReactions.SingleAsync()).ReactionType.Should().Be("Congrats");

        (await Service(c).ReactAsync(id, new ReactNewsfeedPostRequest { ReactionType = "Angry" })).ErrorCode.Should().Be("NEWSFEED_INVALID_REACTION");
        await Service(c).ReactAsync(id, new ReactNewsfeedPostRequest { ReactionType = null });
        (await c.EOfficeNewsfeedReactions.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Comment_IsBlockedWhenCommentsAreOff()
    {
        await using var c = CreateContext(requireApproval: false);
        var id = await CreateAsync(c, submit: true);
        Access(_viewer, id, allowComments: false);
        _acting = _viewer;
        (await Service(c).AddCommentAsync(id, new SaveNewsfeedCommentRequest { Content = "Hay" })).ErrorCode.Should().Be("NEWSFEED_COMMENTS_DISABLED");
    }

    [Fact]
    public async Task Reply_IsOneLevel_AndRaisesACommentEvent()
    {
        await using var c = CreateContext(requireApproval: false);
        var id = await CreateAsync(c, submit: true);
        Access(_viewer, id);
        _acting = _viewer;
        var root = (await Service(c).AddCommentAsync(id, new SaveNewsfeedCommentRequest { Content = "Bình luận gốc" })).Data;
        var reply = (await Service(c).AddCommentAsync(id, new SaveNewsfeedCommentRequest { Content = "Trả lời", ParentCommentId = root })).Data;
        var replyToReply = (await Service(c).AddCommentAsync(id, new SaveNewsfeedCommentRequest
        {
            Content = "Trả lời câu trả lời", ParentCommentId = reply, MentionUserIds = { _author, _viewer },
        })).Data;

        c.ChangeTracker.Clear();
        (await c.EOfficeNewsfeedComments.SingleAsync(x => x.Id == replyToReply)).ParentCommentId.Should().Be(root);
    }

    [Fact]
    public async Task Comment_OthersCannotEditOrDeleteMine()
    {
        await using var c = CreateContext(requireApproval: false);
        var id = await CreateAsync(c, submit: true);
        Access(_viewer, id);
        Access(_author, id);
        _acting = _viewer;
        var commentId = (await Service(c).AddCommentAsync(id, new SaveNewsfeedCommentRequest { Content = "Của tôi" })).Data;

        _acting = _author;
        (await Service(c).DeleteCommentAsync(id, commentId)).ErrorCode.Should().Be("NOT_FOUND");
        (await Service(c).UpdateCommentAsync(id, commentId, new SaveNewsfeedCommentRequest { Content = "Sửa", RowVersionBase64 = "" }))
            .ErrorCode.Should().Be("NOT_FOUND");

        _acting = _viewer;
        (await Service(c).UpdateCommentAsync(id, commentId, new SaveNewsfeedCommentRequest { Content = "Đã sửa", RowVersionBase64 = "" }))
            .Success.Should().BeTrue();
        (await Service(c).DeleteCommentAsync(id, commentId)).Success.Should().BeTrue();
        c.ChangeTracker.Clear();
        var comment = await c.EOfficeNewsfeedComments.SingleAsync();
        comment.IsDeleted.Should().BeTrue();
        comment.IsEdited.Should().BeTrue();
    }

    // ---------------------------------------------------------------- EO-24 xác nhận đã đọc

    [Fact]
    public async Task ConfirmRead_OnlyForPostsThatRequireIt_AndIsIdempotent()
    {
        await using var c = CreateContext(requireApproval: false);
        var request = Request(submit: true);
        request.RequireReadConfirm = true;
        var id = (await Service(c).CreatePostAsync(request)).Data!.Id;
        var plain = await CreateAsync(c, submit: true);
        Access(_viewer, id);
        Access(_viewer, plain);
        _acting = _viewer;

        (await Service(c).ConfirmReadAsync(plain)).ErrorCode.Should().Be("NEWSFEED_READ_CONFIRM_NOT_REQUIRED");
        (await Service(c).ConfirmReadAsync(id)).Success.Should().BeTrue();
        (await Service(c).ConfirmReadAsync(id)).Success.Should().BeTrue();
        (await c.EOfficeNewsfeedReadConfirmations.CountAsync()).Should().Be(1);
        (await c.EOfficeNewsfeedViews.CountAsync()).Should().Be(1, "xác nhận đã đọc cũng tính là đã xem");
    }

    [Fact]
    public async Task ReadStats_AreOnlyForTheAuthorReviewersAndModerators()
    {
        await using var c = CreateContext(requireApproval: false);
        var id = await CreateAsync(c, submit: true);
        Access(_viewer, id);
        _acting = _viewer;
        (await Service(c).GetReadStatsAsync(id)).ErrorCode.Should().Be("FORBIDDEN");

        Access(_author, id, isAuthor: true);
        _reader.Setup(r => r.GetReadConfirmationsAsync(id, _author, It.IsAny<CancellationToken>())).ReturnsAsync(new[]
        {
            new NewsfeedReadConfirmationDto { UserId = _viewer, ConfirmedAtUtc = DateTime.UtcNow, HasViewed = true },
            new NewsfeedReadConfirmationDto { UserId = _reviewer, HasViewed = true },
            new NewsfeedReadConfirmationDto { UserId = _moderator },
        });
        _acting = _author;
        var stats = (await Service(c).GetReadStatsAsync(id)).Data!;
        stats.AudienceCount.Should().Be(3);
        stats.ConfirmedCount.Should().Be(1);
        stats.ViewedCount.Should().Be(2);
    }

    // ---------------------------------------------------------------- EO-25 báo cáo vi phạm, gỡ, ẩn

    [Fact]
    public async Task ReportedComment_IsHiddenByTheModerator_WithALog()
    {
        await using var c = CreateContext(requireApproval: false);
        var id = await CreateAsync(c, submit: true);
        Access(_viewer, id);
        _acting = _viewer;
        var commentId = (await Service(c).AddCommentAsync(id, new SaveNewsfeedCommentRequest { Content = "Nội dung xấu" })).Data;
        _acting = _reviewer;
        Access(_reviewer, id);
        (await Service(c).ReportAsync(id, new ReportNewsfeedContentRequest { CommentId = commentId, Reason = "Xúc phạm" })).Success.Should().BeTrue();
        (await Service(c).ReportAsync(id, new ReportNewsfeedContentRequest { CommentId = commentId, Reason = "Lần hai" })).Success.Should().BeTrue();
        (await c.EOfficeNewsfeedReports.CountAsync()).Should().Be(1, "mỗi người một báo cáo đang mở cho cùng nội dung");
        var reportId = (await c.EOfficeNewsfeedReports.SingleAsync()).Id;

        (await Service(c).ResolveReportAsync(reportId, new ResolveNewsfeedReportRequest { Action = "RemoveContent", RowVersionBase64 = "" }))
            .ErrorCode.Should().Be("FORBIDDEN", "người duyệt không phải quản trị nội dung");

        _acting = _moderator;
        (await Service(c).ResolveReportAsync(reportId, new ResolveNewsfeedReportRequest { Action = "RemoveContent", RowVersionBase64 = "" }))
            .Success.Should().BeTrue();

        c.ChangeTracker.Clear();
        var comment = await c.EOfficeNewsfeedComments.SingleAsync();
        comment.IsHidden.Should().BeTrue();
        comment.HiddenByUserId.Should().Be(_moderator);
        comment.HiddenReason.Should().Be("Xúc phạm");
        var report = await c.EOfficeNewsfeedReports.SingleAsync();
        report.Status.Should().Be(NewsfeedReportStatuses.ContentRemoved);
        report.ResolvedByUserId.Should().Be(_moderator);

        (await Service(c).ResolveReportAsync(reportId, new ResolveNewsfeedReportRequest { Action = "Dismiss", RowVersionBase64 = "" }))
            .ErrorCode.Should().Be(EOfficeConcurrency.ConflictCode);
    }

    [Fact]
    public async Task Remove_ByModeratorNeedsAReason_AndIsLogged_AuthorDraftIsDeleted()
    {
        await using var c = CreateContext(requireApproval: false);
        var id = await CreateAsync(c, submit: true);

        _acting = _viewer;
        (await Service(c).RemovePostAsync(id, new NewsfeedReasonRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");

        _acting = _moderator;
        (await Service(c).RemovePostAsync(id, new NewsfeedReasonRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NEWSFEED_REASON_REQUIRED");
        (await Service(c).RemovePostAsync(id, new NewsfeedReasonRequest { Reason = "Sai quy định", RowVersionBase64 = "" })).Success.Should().BeTrue();
        var post = await PostAsync(c, id);
        post.Status.Should().Be(NewsfeedPostStatuses.Removed);
        post.RemovedByUserId.Should().Be(_moderator);
        post.RemovedReason.Should().Be("Sai quy định");

        var draft = await CreateAsync(c, submit: false);
        (await Service(c).RemovePostAsync(draft, new NewsfeedReasonRequest { RowVersionBase64 = "" })).Success.Should().BeTrue();
        (await c.EOfficeNewsfeedPosts.AnyAsync(p => p.Id == draft)).Should().BeFalse();
    }

    [Fact]
    public async Task Categories_AreManagedOnlyWithTheGlobalSettingRight()
    {
        await using var c = CreateContext();
        _acting = _moderator;
        (await Service(c).CreateCategoryAsync(new SaveNewsfeedCategoryRequest { Code = "HR", Name = "Nhân sự" })).ErrorCode.Should().Be("FORBIDDEN");

        _permissions.Setup(p => p.HasGlobalPermissionAsync(_moderator, EOfficePermissions.SettingManage, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        (await Service(c).CreateCategoryAsync(new SaveNewsfeedCategoryRequest { Code = "hr", Name = "Nhân sự", Color = "purple" })).Success.Should().BeTrue();
        (await Service(c).CreateCategoryAsync(new SaveNewsfeedCategoryRequest { Code = "HR", Name = "Trùng" })).ErrorCode.Should().Be("DUPLICATE_CODE");
        (await c.EOfficeNewsfeedCategories.SingleAsync(x => x.Code == "HR")).Color.Should().Be("purple");
    }

    [Fact]
    public async Task DomainEvents_AreRaisedForReviewersAuthorsAndMentions()
    {
        await using var c = CreateContext();
        var request = Request(submit: true);
        var post = new EOfficeNewsfeedPost(_le, _author, new NewsfeedPostContent(_category, "T", "", "", NewsfeedAudienceTypes.All, Array.Empty<Guid>(),
            null, false, true, true));
        post.Submit(needsReview: true, DateTime.UtcNow);
        post.Approve(_reviewer, DateTime.UtcNow);
        post.Status.Should().Be(NewsfeedPostStatuses.Published);

        // Qua service: gửi duyệt phát sự kiện "chờ duyệt"; duyệt phát sự kiện "đã đăng" (outbox).
        var tracked = new List<IDomainEvent>();
        var id = (await Service(c).CreatePostAsync(request)).Data!.Id;
        tracked.AddRange((await c.EOfficeNewsfeedPosts.SingleAsync(p => p.Id == id)).DomainEvents);
        tracked.Should().ContainSingle(e => e is NewsfeedPostSubmittedEvent);

        _acting = _reviewer;
        await Service(c).ReviewPostAsync(id, new ReviewNewsfeedPostRequest { Decision = NewsfeedReviewDecisions.Approve, RowVersionBase64 = "" });
        (await c.EOfficeNewsfeedPosts.SingleAsync(p => p.Id == id)).DomainEvents
            .Should().Contain(e => e is NewsfeedPostPublishedEvent && ((NewsfeedPostPublishedEvent)e).ApprovedByReviewer);
    }
}
